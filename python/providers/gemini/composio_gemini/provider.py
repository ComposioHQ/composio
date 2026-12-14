"""Native Google GenAI declarations with explicit, source-validated execution."""

import threading
import typing as t

from composio.client.types import Tool
from composio.core.provider import (
    AgenticProvider,
    ToolCallExecutionTarget,
    ToolCallSession,
    get_execution_target,
)
from composio.core.provider.agentic import AgenticProviderExecuteFn
from composio.exceptions import InvalidParams
from composio.utils.shared import (
    ToolSchemaAliases,
    alias_tool_input_schema,
    json_schema_to_model,
    normalize_tool_arguments,
    validate_and_serialize_tool_arguments,
)
from pydantic import BaseModel, PrivateAttr, ValidationError

# google-genai is only needed for handle_response (backward compat)
if t.TYPE_CHECKING:
    from composio.core.provider.base import AsyncToolCallSession
    from google.genai import types as genai_types

    HAS_GENAI = True
else:
    try:
        from google.genai import types as genai_types

        HAS_GENAI = True
    except ImportError:
        genai_types = None
        HAS_GENAI = False

_USE_CLIENT_PROVIDER = (
    "AsyncComposio binds its own copy of the provider you pass in, so call "
    "this method on `composio.provider` instead."
)


def _to_serializable(value: t.Any) -> t.Any:
    """Recursively convert Pydantic models (and other non-JSON types) to plain dicts/lists.

    The google-genai SDK's AFC pipeline calls ``convert_if_exist_pydantic_model``
    on function arguments, turning nested dicts into dynamically-generated
    Pydantic ``GeneratedModel`` instances.  These are not JSON-serializable, so
    the Composio ``execute_tool`` call fails.  This helper normalises them back
    to plain Python primitives before handing off to the API.
    """
    # Only fields the model returned: AFC fills omitted optional fields with
    # ``None``, which the tool schema may not allow. Aliases restore reserved
    # names such as ``from``.
    # Pydantic v2 BaseModel
    if hasattr(value, "model_dump"):
        return value.model_dump(exclude_unset=True, by_alias=True)
    # Pydantic v1 BaseModel
    if hasattr(value, "dict") and hasattr(value, "__fields__"):
        return value.dict(exclude_unset=True, by_alias=True)
    if isinstance(value, dict):
        return {k: _to_serializable(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_to_serializable(v) for v in value]
    return value


def _execution_context(execute_tool: AgenticProviderExecuteFn) -> object:
    """Identify who a wrapped tool executes as.

    ``tools.get(user_id=...)`` and ``session.tools()`` record their user ID or
    session on the execute function, so two fetches for the same user share a
    context. Any other execute function is its own context.
    """
    target = get_execution_target(execute_tool)
    return execute_tool if target is None else target


class _WrappedTool(t.NamedTuple):
    """How one fetch wrapped a tool: the argument schema it built and the
    execute function of the user or session it was fetched for.

    They are stored together because schema modifiers can differ per fetch, so
    a call must be validated with the schema of the fetch whose executor runs it.
    """

    execute_tool: AgenticProviderExecuteFn
    aliases: ToolSchemaAliases
    args_schema: t.Type[BaseModel]


def _native_tool(
    tool: Tool, snapshot: _WrappedTool, context: object, owner: object
) -> "genai_types.Tool":
    from google.genai import types

    class _NativeTool(types.Tool):
        _composio_snapshot: _WrappedTool = PrivateAttr()
        _composio_context: object = PrivateAttr()
        _composio_owner: object = PrivateAttr()
        _composio_slug: str = PrivateAttr()

    native = _NativeTool(
        function_declarations=[
            types.FunctionDeclaration(
                name=tool.slug,
                description=tool.description or f"Execute {tool.slug}",
                parameters_json_schema=snapshot.args_schema.model_json_schema(),
            )
        ]
    )
    native._composio_snapshot = snapshot
    native._composio_context = context
    native._composio_owner = owner
    native._composio_slug = tool.slug
    return native


def _process_execution_result(result: t.Any) -> t.Dict:
    """Process a tool execution result into a dict suitable for Gemini function responses."""
    if not isinstance(result, dict):
        return {"result": result}

    if result.get("successful", True) and "data" in result:
        data = result["data"]
        return data if isinstance(data, dict) else {"result": data}

    if not result.get("successful", True):
        return {
            "error": result.get("error", "Tool execution failed"),
            "details": result,
        }

    return result


def _response_part(fc: t.Any, payload: dict) -> "genai_types.Part":
    from google.genai import types

    return types.Part(
        function_response=types.FunctionResponse(
            name=fc.name, id=getattr(fc, "id", None), response=payload
        )
    )


class GeminiProvider(
    AgenticProvider["genai_types.Tool", list["genai_types.Tool"]], name="gemini"
):
    """Native declarations with explicit, source-validated function responses.

    Pass fetched tools to ``GenerateContentConfig`` and route each response
    through ``handle_response(..., tools=fetched_tools)`` to retain raw arguments
    and the schema/executor snapshot that declared them.
    """

    async_tool_execution = "native"
    __schema_skip_defaults__ = False

    def __init__(self, **kwargs: t.Any):
        super().__init__(**kwargs)
        # Guards the registries below: tools can be fetched on one thread while
        # ``handle_response`` reads them on another.
        self._lock = threading.Lock()
        self._snapshot_owner = object()
        # Wrapped tool per slug, for each user ID or session the tools were
        # fetched for, so ``handle_response`` runs a call as the caller's user,
        # with the caller's schema, rather than whoever fetched the tool last.
        self._wrapped_tools: t.Dict[object, t.Dict[str, t.Optional[_WrappedTool]]] = {}

    def _for_async_client(self) -> "GeminiProvider":
        bound = super()._for_async_client()
        bound._lock = threading.Lock()
        bound._snapshot_owner = object()
        bound._wrapped_tools = {}
        return bound

    def wrap_tool(
        self,
        tool: Tool,
        execute_tool: AgenticProviderExecuteFn,
    ) -> "genai_types.Tool":
        """Declare the complete input schema; execute calls with ``handle_response``."""
        if not HAS_GENAI:
            raise ImportError("GeminiProvider requires the google-genai package.")
        aliases = alias_tool_input_schema(schema=tool.input_parameters)
        args_schema = json_schema_to_model(
            aliases.schema, skip_default=self.skip_default
        )
        context = _execution_context(execute_tool)
        snapshot = _WrappedTool(execute_tool, aliases, args_schema)
        with self._lock:
            wrapped = self._wrapped_tools.setdefault(context, {})
            if tool.slug in wrapped:
                # Repeated fetches require the explicit native-tool snapshot.
                # A bounded marker avoids retaining old schemas or executors.
                wrapped[tool.slug] = None
            else:
                wrapped[tool.slug] = snapshot
        return _native_tool(tool, snapshot, context, self._snapshot_owner)

    def wrap_tools(
        self,
        tools: t.Sequence[Tool],
        execute_tool: AgenticProviderExecuteFn,
    ) -> list["genai_types.Tool"]:
        """Wrap multiple tools as native Google GenAI JSON Schema declarations."""
        return [self.wrap_tool(tool, execute_tool) for tool in tools]

    def handle_response(
        self,
        response: t.Any,
        *,
        user_id: t.Optional[str] = None,
        session: t.Optional[ToolCallSession] = None,
        tools: t.Optional[t.Sequence["genai_types.Tool"]] = None,
    ) -> tuple[list, bool]:
        """Validate and execute the raw function calls in a Gemini response.

        Pass the native tools from ``wrap_tools()`` to ``GenerateContentConfig``
        and feed each response here. Native declarations avoid google-genai's
        callable argument filter, which discards undeclared keys before validation.

        A Gemini response does not say which user it belongs to. Pass the
        ``user_id`` given to ``tools.get()``, or the Tool Router ``session``
        whose ``tools()`` produced the tools, and each call runs exactly as
        the matching wrapped tool would, with the same modifiers and session
        routing. Without either, the provider must have wrapped tools for a
        single user or session only; otherwise this raises ``ValueError``.

        Returns:
            tuple: ``(function_responses, executed)`` where *function_responses*
            are ``genai_types.Part`` objects ready to send back, and *executed*
            is ``True`` if any functions were executed.
        """
        parts = []
        for fc, execute_tool, arguments in self._response_calls(
            response, user_id=user_id, session=session, tools=tools
        ):
            if isinstance(arguments, dict):
                result = execute_tool(slug=fc.name, arguments=arguments)
                parts.append(_response_part(fc, _process_execution_result(result)))
            else:
                parts.append(arguments)
        return parts, bool(parts)

    async def ahandle_response(
        self,
        response: t.Any,
        *,
        user_id: t.Optional[str] = None,
        session: t.Optional["AsyncToolCallSession"] = None,
        tools: t.Optional[t.Sequence["genai_types.Tool"]] = None,
    ) -> tuple[list, bool]:
        """Execute a Gemini response using the tools fetched from AsyncComposio.

        Call this on ``composio.provider``. AsyncComposio binds its own copy of
        the provider you pass in, so the original never sees the fetched tools.
        """
        parts = []
        for fc, execute_tool, arguments in self._response_calls(
            response,
            user_id=user_id,
            session=session,
            tools=tools,
            # AsyncComposio sets ``aexecute_tool`` on the copy it binds.
            connected="aexecute_tool" in vars(self),
        ):
            if isinstance(arguments, dict):
                async_execute = getattr(type(execute_tool), "aexecute", None)
                if async_execute is None:
                    raise RuntimeError(
                        "Fetch tools with AsyncComposio before calling ahandle_response()."
                    )
                result = await async_execute(
                    execute_tool, slug=fc.name, arguments=arguments
                )
                parts.append(_response_part(fc, _process_execution_result(result)))
            else:
                parts.append(arguments)
        return parts, bool(parts)

    def _response_calls(
        self,
        response: t.Any,
        *,
        user_id: t.Optional[str],
        session: t.Optional[ToolCallSession],
        tools: t.Optional[t.Sequence["genai_types.Tool"]],
        connected: bool = True,
    ) -> t.Iterator[
        tuple[t.Any, AgenticProviderExecuteFn, t.Union[dict, "genai_types.Part"]]
    ]:
        target = (
            None
            if user_id is None and session is None
            else self.resolve_tool_call_execution_target(
                user_id=user_id, session=session
            )
        )

        if not HAS_GENAI:
            return

        if not (hasattr(response, "candidates") and response.candidates):
            return

        candidate = response.candidates[0]
        if not (hasattr(candidate, "content") and candidate.content.parts):
            return

        function_calls = [
            part.function_call
            for part in candidate.content.parts
            if hasattr(part, "function_call") and part.function_call
        ]

        # Pick every wrapped tool before running any call, so a concurrent
        # fetch cannot change who a later call in this response runs as, or
        # which schema checks it.
        with self._lock:
            if tools is None and not any(
                fc.name in wrapped
                for fc in function_calls
                for wrapped in self._wrapped_tools.values()
            ):
                if function_calls and not connected:
                    raise RuntimeError(
                        "This GeminiProvider is not connected to an AsyncComposio "
                        "client, so it cannot execute the response's function "
                        f"calls. {_USE_CLIENT_PROVIDER}"
                    )
                return
            wrapped_tools = self._wrapped_tools_for(target, tools)
            calls = []
            for fc in function_calls:
                if fc.name not in wrapped_tools:
                    continue
                snapshot = wrapped_tools[fc.name]
                if snapshot is None:
                    raise ValueError(
                        "More than one fetch defines this tool; pass tools=fetched_tools to handle_response."
                    )
                calls.append((fc, *snapshot))

        for fc, execute_tool, aliases, args_schema in calls:
            # Validate raw arguments before any framework signature filtering can lose keys.
            try:
                arguments = validate_and_serialize_tool_arguments(
                    args_schema,
                    normalize_tool_arguments(_to_serializable(fc.args)),
                )
            except (ValidationError, InvalidParams) as error:
                # Return a native tool error so the model can repair its call.
                yield (
                    fc,
                    execute_tool,
                    _response_part(
                        fc, {"error": "Invalid tool arguments", "details": str(error)}
                    ),
                )
            else:
                yield fc, execute_tool, aliases.restore_arguments(arguments)

    def _wrapped_tools_for(
        self,
        target: t.Optional[ToolCallExecutionTarget],
        tools: t.Optional[t.Sequence["genai_types.Tool"]] = None,
    ) -> t.Dict[str, t.Optional[_WrappedTool]]:
        """Return snapshots for the selected fetch or an unambiguous legacy context."""
        if tools is not None:
            selected: t.Dict[str, t.Optional[_WrappedTool]] = {}
            context = target
            for tool in tools:
                snapshot = getattr(tool, "_composio_snapshot", None)
                owner = getattr(tool, "_composio_context", None)
                if (
                    snapshot is None
                    or owner is None
                    or getattr(tool, "_composio_owner", None)
                    is not self._snapshot_owner
                ):
                    raise ValueError(
                        "tools must contain declarations fetched from this "
                        f"GeminiProvider. {_USE_CLIENT_PROVIDER}"
                    )
                if context is None:
                    context = owner
                if context != owner:
                    raise ValueError(
                        "Selected tools do not belong to this user or session."
                    )
                declarations = tool.function_declarations or []
                slug = getattr(tool, "_composio_slug", None)
                if (
                    not isinstance(slug, str)
                    or len(declarations) != 1
                    or declarations[0].name != slug
                ):
                    raise ValueError(
                        "Tool declaration no longer matches its fetched snapshot."
                    )
                if slug in selected:
                    raise ValueError("Selected tools must have unique function names.")
                selected[slug] = snapshot
            return selected
        if target is None:
            if len(self._wrapped_tools) > 1:
                raise ValueError(
                    "This provider has wrapped tools for more than one user or "
                    "session, so the user to execute the response as is "
                    "ambiguous. Pass the user the response belongs to: "
                    "handle_response(response, user_id=...) or "
                    "handle_response(response, session=...)."
                )
            return next(iter(self._wrapped_tools.values()), {})

        wrapped_tools = self._wrapped_tools.get(target)
        if wrapped_tools is None:
            source = (
                "composio.tools.get() for this user_id"
                if isinstance(target, str)
                else "this session's tools()"
            )
            raise ValueError(f"This provider has not wrapped any tools from {source}.")
        return wrapped_tools
