"""
Google AI Python Gemini tool spec.
"""

from __future__ import annotations

import json
import typing as t
import warnings

if t.TYPE_CHECKING:
    from composio.core.provider.base import AsyncToolCallSession

from proto.marshal.collections.maps import MapComposite
from vertexai.generative_models import (
    Content,
    FunctionDeclaration,
    GenerationResponse,
    Part,
)

from composio.core.provider import NonAgenticProvider, ToolCallSession
from composio.types import Modifiers, Tool, ToolExecutionResponse
from composio.utils.json_schema import dereference_json_schema
from composio.utils.shared import normalize_tool_arguments

# Fields of the Vertex AI ``Schema`` message. ``FunctionDeclaration`` raises a
# ``ParseError`` for any other keyword, and Composio schemas carry several, such
# as ``examples``, ``const``, and ``human_parameter_name``.
_VERTEX_SCHEMA_FIELDS = frozenset(
    "type format title description nullable default items minItems maxItems enum"
    " properties propertyOrdering required minProperties maxProperties minimum"
    " maximum minLength maxLength pattern example anyOf additionalProperties".split()
)


def _merge(base: t.Dict[str, t.Any], over: t.Dict[str, t.Any]) -> t.Dict[str, t.Any]:
    """Merge two schema nodes; ``over`` wins, but property maps and required lists combine."""
    merged = {**base, **over}
    if isinstance(base.get("properties"), dict) and isinstance(
        over.get("properties"), dict
    ):
        merged["properties"] = {**base["properties"], **over["properties"]}
    if isinstance(base.get("required"), list) and isinstance(
        over.get("required"), list
    ):
        names = base["required"] + over["required"]
        merged["required"] = list(dict.fromkeys(n for n in names if isinstance(n, str)))
    return merged


def _to_vertex_schema(schema: t.Any) -> t.Any:
    """Reduce a JSON Schema node to the subset the Vertex AI ``Schema`` accepts.

    Unsupported keywords are dropped, ``oneOf`` becomes ``anyOf``, a string
    ``const`` becomes a one-value ``enum``, ``null`` in ``type`` or ``enum`` becomes
    ``nullable``, several types become ``anyOf``, and the values of a
    non-string ``enum`` move into the description because Vertex only accepts
    string enums. ``anyOf`` is left as the only field of its node, as Vertex
    requires. Property names are kept as-is.

    Explicit loops keep each nesting level to one stack frame, so the depth cap
    in ``dereference_json_schema`` stays the binding limit.
    """
    if isinstance(schema, list):
        items = []
        for item in schema:
            items.append(_to_vertex_schema(item))
        return items
    if isinstance(schema, bool):
        # A boolean schema node (``items: true``, which MCP toolkits emit) has no
        # Vertex equivalent. ``{}`` keeps ``true``; ``false`` loosens to it too,
        # since Vertex cannot express "no value is valid".
        return {}
    if not isinstance(schema, dict):
        return schema
    node = dict(schema)
    if "oneOf" in node and "anyOf" not in node:
        node["anyOf"] = node.pop("oneOf")
    if isinstance(node.get("const"), str) and "enum" not in node:
        node["enum"] = [node["const"]]
    if "type" in node:
        types = node.pop("type")
        types = types if isinstance(types, list) else [types]
        non_null = [name for name in types if name != "null"]
        if len(non_null) < len(types):
            node["nullable"] = True
        if "anyOf" in node:
            # Vertex has no allOf: drop the branches whose single type the list
            # rules out, and keep the rest as they are.
            node["anyOf"] = [
                branch
                for branch in node["anyOf"]
                if not isinstance(branch, dict)
                or not isinstance(branch.get("type"), str)
                or branch["type"] in types
            ] or node["anyOf"]
        if len(non_null) == 1:
            node["type"] = non_null[0]
        elif non_null and "anyOf" not in node:
            node["anyOf"] = [{"type": name} for name in non_null]
    enum = node.get("enum")
    if isinstance(enum, list) and None in enum:
        node["nullable"] = True
        enum = node["enum"] = [v for v in enum if v is not None]
    if isinstance(enum, list) and not all(isinstance(v, str) for v in enum):
        del node["enum"]
        allowed = ", ".join(json.dumps(v) for v in enum)
        node["description"] = (
            f"{node.get('description', '')} Allowed values: {allowed}.".strip()
        )
    if "anyOf" in node:
        # Vertex rejects anyOf next to any other field: fold a single option
        # into the node, or copy the node's other fields into each option.
        options = []
        for option in node.pop("anyOf"):
            if isinstance(option, dict) and option.get("type") == "null":
                node["nullable"] = True
            elif isinstance(option, dict):
                options.append(option)
        if len(options) == 1:
            return _to_vertex_schema(_merge(options[0], node))
        if options:
            rest = _to_vertex_schema(node)
            flat = []  # a converted option may itself be a lone anyOf: inline it
            for option in _to_vertex_schema(options):
                flat.extend(option.get("anyOf", [option]))
            return {"anyOf": [_merge(rest, option) for option in flat]}

    result: t.Dict[str, t.Any] = {}
    for key, value in node.items():
        if key not in _VERTEX_SCHEMA_FIELDS:
            continue
        if key == "properties" and isinstance(value, dict):
            properties = {}
            for name, prop in value.items():
                properties[name] = _to_vertex_schema(prop)
            value = properties
        elif key in ("items", "anyOf") or (
            key == "additionalProperties" and not isinstance(value, bool)
        ):
            value = _to_vertex_schema(value)
        result[key] = value
    return result


def _convert_map_composite(obj):
    if isinstance(obj, MapComposite):
        return {k: _convert_map_composite(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [_convert_map_composite(item) for item in obj]
    return obj


class GoogleProvider(
    NonAgenticProvider[FunctionDeclaration, list[FunctionDeclaration]],
    name="google",
):
    """
    Composio toolset for Google AI Python Gemini framework.

    .. deprecated::
        Targets ``vertexai.generative_models``, which Google is removing from
        the Vertex AI SDK. Use ``composio-gemini`` (``google-genai``) instead.
    """

    def __init__(self, *args: t.Any, **kwargs: t.Any) -> None:
        warnings.warn(
            "composio-google is deprecated: it targets vertexai.generative_models, "
            "which Google is removing from the Vertex AI SDK. "
            "It will be removed in an SDK release on or after 2026-12-08. "
            "Migrate to composio-gemini (google-genai): "
            "https://github.com/ComposioHQ/composio/issues/5642",
            DeprecationWarning,
            stacklevel=2,
        )
        super().__init__(*args, **kwargs)

    def wrap_tool(self, tool: Tool) -> FunctionDeclaration:
        """Wraps composio tool as Google AI Python Gemini FunctionDeclaration object."""
        input_parameters = dereference_json_schema(
            tool.input_parameters,
            on_unresolved="sentinel",
        )
        return FunctionDeclaration(
            name=tool.slug,
            description=tool.description,
            parameters=_to_vertex_schema(
                {
                    "type": "object",
                    "properties": input_parameters.get("properties", {}),
                    "required": input_parameters.get("required", []),
                }
            ),
        )

    def wrap_tools(self, tools: t.Sequence[Tool]) -> list[FunctionDeclaration]:
        return [self.wrap_tool(tool) for tool in tools]

    @t.overload
    def execute_tool_call(
        self,
        user_id: str,
        function_call: t.Any,
        modifiers: t.Optional[Modifiers] = None,
    ) -> ToolExecutionResponse: ...

    @t.overload
    def execute_tool_call(
        self,
        *,
        session: ToolCallSession,
        function_call: t.Any,
    ) -> ToolExecutionResponse: ...

    def execute_tool_call(
        self,
        user_id: t.Optional[str] = None,
        function_call: t.Any = None,
        modifiers: t.Optional[Modifiers] = None,
        *,
        session: t.Optional[ToolCallSession] = None,
    ) -> ToolExecutionResponse:
        """
        Execute a function call.

        :param function_call: Function call metadata from Gemini model response.
        :param user_id: User ID for direct tool execution.
        :param session: Tool Router session that produced session tools.
        :param modifiers: Modifiers to use for direct execution.
        :return: Object containing output data from the function call.
        """
        if function_call is None:
            raise TypeError("function_call is required")
        # Gemini returns args as a MapComposite; normalize after converting to a
        # plain dict so a stringified payload is handled uniformly too (issue #2406).
        arguments = normalize_tool_arguments(_convert_map_composite(function_call.args))
        return self.execute_tool_for_target(
            target=self.resolve_tool_call_execution_target(
                user_id=user_id, session=session
            ),
            slug=function_call.name,
            arguments=arguments,
            modifiers=modifiers,
        )

    @t.overload
    def handle_response(
        self,
        user_id: str,
        response: GenerationResponse,
        modifiers: t.Optional[Modifiers] = None,
    ) -> t.List[ToolExecutionResponse]: ...

    @t.overload
    def handle_response(
        self,
        *,
        session: ToolCallSession,
        response: GenerationResponse,
    ) -> t.List[ToolExecutionResponse]: ...

    def handle_response(
        self,
        user_id: t.Optional[str] = None,
        response: t.Optional[GenerationResponse] = None,
        modifiers: t.Optional[Modifiers] = None,
        *,
        session: t.Optional[ToolCallSession] = None,
    ) -> t.List[ToolExecutionResponse]:
        """
        Handle response from Google AI Python Gemini model.

        :param response: Generation response from the Gemini model.
        :param user_id: User ID for direct tool execution.
        :param session: Tool Router session that produced session tools.
        :param modifiers: Modifiers to use for direct execution.
        :return: A list of output objects from the function calls.
        """
        if response is None:
            raise TypeError("response is required")
        self.resolve_tool_call_execution_target(user_id=user_id, session=session)
        if session is not None and modifiers is not None:
            raise ValueError(
                "Direct execution modifiers cannot be used with a Tool Router session"
            )
        outputs = []
        for function_call in self._function_calls(response):
            result = (
                self.execute_tool_call(session=session, function_call=function_call)
                if session is not None
                else self.execute_tool_call(
                    user_id=t.cast(str, user_id),
                    function_call=function_call,
                    modifiers=modifiers,
                )
            )
            outputs.append(result)
        return outputs

    @staticmethod
    def _function_calls(response: GenerationResponse) -> t.Iterator[t.Any]:
        for candidate in response.candidates:
            if isinstance(candidate.content, Content) and candidate.content.parts:
                for part in candidate.content.parts:
                    if isinstance(part, Part) and part.function_call:
                        yield part.function_call

    @t.overload
    async def aexecute_tool_call(
        self, user_id: str, function_call: t.Any, modifiers: Modifiers | None = None
    ) -> ToolExecutionResponse: ...

    @t.overload
    async def aexecute_tool_call(
        self, *, session: AsyncToolCallSession, function_call: t.Any
    ) -> ToolExecutionResponse: ...

    async def aexecute_tool_call(
        self,
        user_id: str | None = None,
        function_call: t.Any | None = None,
        modifiers: Modifiers | None = None,
        *,
        session: AsyncToolCallSession | None = None,
    ) -> ToolExecutionResponse:
        if function_call is None:
            raise TypeError("function_call is required")
        return await self.aexecute_tool_for_target(
            user_id=user_id,
            session=session,
            slug=function_call.name,
            arguments=normalize_tool_arguments(
                _convert_map_composite(function_call.args)
            ),
            modifiers=modifiers,
        )

    @t.overload
    async def ahandle_response(
        self,
        user_id: str,
        response: GenerationResponse,
        modifiers: Modifiers | None = None,
    ) -> list[ToolExecutionResponse]: ...

    @t.overload
    async def ahandle_response(
        self, *, session: AsyncToolCallSession, response: GenerationResponse
    ) -> list[ToolExecutionResponse]: ...

    async def ahandle_response(
        self,
        user_id: str | None = None,
        response: GenerationResponse | None = None,
        modifiers: Modifiers | None = None,
        *,
        session: AsyncToolCallSession | None = None,
    ) -> list[ToolExecutionResponse]:
        if response is None:
            raise TypeError("response is required")
        if (user_id is None) == (session is None):
            raise ValueError("Provide exactly one of user_id or session")
        if session is not None and modifiers is not None:
            raise ValueError(
                "Direct execution modifiers cannot be used with a Tool Router session"
            )
        outputs = []
        for call in self._function_calls(response):
            result = (
                await self.aexecute_tool_call(session=session, function_call=call)
                if session is not None
                else await self.aexecute_tool_call(
                    user_id=t.cast(str, user_id),
                    function_call=call,
                    modifiers=modifiers,
                )
            )
            outputs.append(result)
        return outputs
