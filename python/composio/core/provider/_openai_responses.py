"""
OpenAI Responses API provider implementation.
"""

from __future__ import annotations

import copy
import threading
import typing as t
from enum import Enum

import typing_extensions as te
from openai.types.responses.response import Response
from openai.types.responses.response_output_item import ResponseFunctionToolCall
from pydantic import BaseModel

from composio.core.provider import NonAgenticProvider, ToolCallSession
from composio.core.provider.base import AsyncToolCallSession, BaseProviderConfig
from composio.types import Modifiers, Tool, ToolExecutionResponse
from composio.utils.logging import get as get_logger
from composio.utils.schema_policy import prepare_json_schema_object_policy
from composio.utils.schema_positions import json_values_equal
from composio.utils.shared import (
    json_schema_to_model,
    normalize_tool_arguments,
    validate_and_serialize_tool_arguments,
)
from composio.utils.strict_schema import omit_null_tool_arguments, to_strict_json_schema

logger = get_logger(__name__)

# Responses API uses a flattened tool structure
ResponsesTool = dict[str, t.Any]
ResponsesToolCollection = list[ResponsesTool]

# Parameters emitted for a tool without input parameters under strict mode.
_EMPTY_OBJECT_SCHEMA: dict[str, t.Any] = {
    "type": "object",
    "properties": {},
    "required": [],
    "additionalProperties": False,
}


class _StrictArguments(t.NamedTuple):
    schema: dict[str, t.Any]
    model: type[BaseModel]
    skip_defaults: bool


class _LegacySelection(Enum):
    AMBIGUOUS = "ambiguous"


class _ResponsesDeclaration(dict[str, t.Any]):
    """Keep execution metadata separate from the JSON declaration."""

    __slots__ = ("_slug", "_owner", "_arguments")

    def __init__(
        self,
        declaration: ResponsesTool,
        slug: str,
        owner: object,
    ) -> None:
        super().__init__(declaration)
        self._slug = slug
        self._owner = owner
        self._arguments: _StrictArguments | None = None


class OpenAIResponsesProvider(
    NonAgenticProvider[ResponsesTool, ResponsesToolCollection], name="openai_responses"
):
    """OpenAI Responses API Provider class definition."""

    def __init__(
        self, strict: bool = False, **kwargs: te.Unpack[BaseProviderConfig]
    ) -> None:
        """
        :param strict: Emit wrapped tools with ``strict: true`` and normalize
            their parameter schemas for OpenAI structured outputs (every object
            fully required and closed, optional properties widened to accept
            ``null``, local ``$ref``/``$defs`` kept). Mirrors the TypeScript
            ``OpenAIResponsesProvider({ strict })`` option. Defaults to
            ``False``.
        """
        super().__init__(**kwargs)
        self.strict = strict
        self._declaration_owner = object()
        self._arguments_lock = threading.Lock()
        # Keep at most one binding per name for existing callers without tools=.
        self._legacy_arguments: dict[
            str, _StrictArguments | _LegacySelection | None
        ] = {}

    def _for_async_client(self) -> "OpenAIResponsesProvider":
        bound = super()._for_async_client()
        bound._declaration_owner = object()
        bound._arguments_lock = threading.Lock()
        bound._legacy_arguments = {}
        return bound

    def _remember_arguments(self, slug: str, binding: _StrictArguments | None) -> None:
        with self._arguments_lock:
            previous = self._legacy_arguments.setdefault(slug, binding)
            if previous is _LegacySelection.AMBIGUOUS or previous is binding:
                return
            if (
                isinstance(previous, _StrictArguments)
                and binding is not None
                and previous.skip_defaults == binding.skip_defaults
                and json_values_equal(previous.schema, binding.schema)
            ):
                return
            self._legacy_arguments[slug] = _LegacySelection.AMBIGUOUS

    def _arguments_for(
        self, slug: str, tools: t.Sequence[ResponsesTool] | None
    ) -> _StrictArguments | None:
        if tools is not None:
            matches = [
                tool
                for tool in tools
                if tool.get("type") == "function" and tool.get("name") == slug
            ]
            if len(matches) != 1:
                raise ValueError(
                    f"tools= must contain exactly one declaration for {slug!r}."
                )
            declaration = matches[0]
            if (
                not isinstance(declaration, _ResponsesDeclaration)
                or declaration._owner is not self._declaration_owner
                or declaration._slug != slug
            ):
                raise ValueError(
                    f"Pass the original tool declaration for {slug!r} in tools=. "
                    "AsyncComposio binds its own copy of the provider you pass "
                    "in, so use `composio.provider` with tools it fetched."
                )
            return declaration._arguments

        with self._arguments_lock:
            binding = self._legacy_arguments.get(slug)
        if binding is _LegacySelection.AMBIGUOUS:
            raise ValueError(
                f"More than one schema was fetched for {slug!r}. "
                "Pass tools= with the original tool declarations."
            )
        return binding

    def wrap_tool(self, tool: Tool) -> ResponsesTool:
        """Wrap a tool for the Responses API format."""
        parameters: t.Any = prepare_json_schema_object_policy(
            tool.input_parameters if tool.input_parameters is not None else {}
        )
        wrapped = _ResponsesDeclaration(
            {
                "type": "function",
                "name": tool.slug,
                "description": tool.description,
                "parameters": parameters,
                "strict": self.strict,
            },
            tool.slug,
            self._declaration_owner,
        )
        if not self.strict:
            self._remember_arguments(tool.slug, None)
            return wrapped

        # Structured outputs enforce their contract at every depth: all
        # properties required, closed objects, no annotation keywords. The
        # strict rewrite keeps every parameter (optional ones become nullable)
        # and reports constructs it cannot express; such a tool is sent
        # without strict mode rather than with a narrower schema.
        source = (
            tool.input_parameters
            if tool.input_parameters is not None
            else dict(_EMPTY_OBJECT_SCHEMA)
        )
        strict = to_strict_json_schema(source)
        if strict.unsupported:
            reasons = "; ".join(
                f"{entry.path or '<root>'}: {entry.keyword} ({entry.detail})"
                for entry in strict.unsupported
            )
            logger.warning(
                'OpenAIResponsesProvider: tool "%s" is sent without strict mode '
                "because its schema cannot be expressed as strict structured "
                "outputs: %s",
                tool.slug,
                reasons,
            )
            self._remember_arguments(tool.slug, None)
            wrapped["parameters"] = parameters
            wrapped["strict"] = False
            return wrapped
        if strict.total_changes:
            logger.debug(
                'OpenAIResponsesProvider: strict mode rewrote %d node(s) of tool "%s": %s',
                strict.total_changes,
                tool.slug,
                "; ".join(f"{c.path}: {c.reason}" for c in strict.changes),
            )
        original = copy.deepcopy(strict.source)
        skip_defaults = self.skip_default
        binding = _StrictArguments(
            original,
            json_schema_to_model(original, skip_default=skip_defaults),
            skip_defaults,
        )
        self._remember_arguments(tool.slug, binding)
        wrapped["parameters"] = strict.schema
        wrapped["strict"] = True
        wrapped._arguments = binding
        return wrapped

    def wrap_tools(self, tools: t.Sequence[Tool]) -> ResponsesToolCollection:
        """Wrap multiple tools for the Responses API format."""
        return [self.wrap_tool(tool) for tool in tools]

    def _tool_call_arguments(
        self,
        tool_call: ResponseFunctionToolCall,
        tools: t.Sequence[ResponsesTool] | None,
    ) -> tuple[str, dict[str, t.Any]]:
        # OpenAI always serializes tool arguments as a JSON string; normalize
        # tolerates empty / object-shaped payloads too (issue #2406).
        slug = tool_call.name
        arguments = normalize_tool_arguments(tool_call.arguments)
        binding = self._arguments_for(slug, tools)
        if binding is not None:
            # Under strict mode optional parameters are emitted as
            # required-nullable, so a ``null`` the tool's own schema does not
            # accept means "omitted".
            arguments = omit_null_tool_arguments(arguments, binding.schema)
            arguments = validate_and_serialize_tool_arguments(binding.model, arguments)

        return slug, arguments

    @t.overload
    def execute_tool_call(
        self,
        user_id: str,
        tool_call: ResponseFunctionToolCall,
        modifiers: Modifiers | None = None,
        *,
        tools: t.Sequence[ResponsesTool] | None = None,
    ) -> ToolExecutionResponse: ...

    @t.overload
    def execute_tool_call(
        self,
        *,
        session: ToolCallSession,
        tool_call: ResponseFunctionToolCall,
        tools: t.Sequence[ResponsesTool] | None = None,
    ) -> ToolExecutionResponse: ...

    def execute_tool_call(
        self,
        user_id: str | None = None,
        tool_call: ResponseFunctionToolCall | None = None,
        modifiers: Modifiers | None = None,
        *,
        session: ToolCallSession | None = None,
        tools: t.Sequence[ResponsesTool] | None = None,
    ) -> ToolExecutionResponse:
        """Execute a tool call from the Responses API.

        :param tool_call: Tool call metadata from Responses API.
        :param user_id: User ID for direct tool execution.
        :param session: Tool Router session that produced session tools.
        :param modifiers: Optional modifiers for tool execution.
        :param tools: The original declarations sent to OpenAI for this call.
            Required when different schemas have been fetched for the same tool.
        :return: Object containing output data from the tool call.
        """
        if tool_call is None:
            raise TypeError("tool_call is required")
        target = self.resolve_tool_call_execution_target(
            user_id=user_id, session=session
        )

        slug, arguments = self._tool_call_arguments(tool_call, tools)

        return self.execute_tool_for_target(
            target=target,
            slug=slug,
            arguments=arguments,
            modifiers=modifiers,
        )

    @t.overload
    def handle_tool_calls(
        self,
        user_id: str,
        response: Response,
        modifiers: Modifiers | None = None,
        *,
        tools: t.Sequence[ResponsesTool] | None = None,
    ) -> list[ToolExecutionResponse]: ...

    @t.overload
    def handle_tool_calls(
        self,
        *,
        session: ToolCallSession,
        response: Response,
        tools: t.Sequence[ResponsesTool] | None = None,
    ) -> list[ToolExecutionResponse]: ...

    def handle_tool_calls(
        self,
        user_id: str | None = None,
        response: Response | None = None,
        modifiers: Modifiers | None = None,
        *,
        session: ToolCallSession | None = None,
        tools: t.Sequence[ResponsesTool] | None = None,
    ) -> list[ToolExecutionResponse]:
        """
        Handle tool calls from OpenAI Responses API.

        :param response: Response object from openai.OpenAI.beta.responses.create
        :param user_id: User ID for direct tool execution.
        :param session: Tool Router session that produced session tools.
        :param modifiers: Optional modifiers for tool execution.
        :param tools: The original declarations sent to OpenAI for this response.
            Required when different schemas have been fetched for the same tool.
        :return: List[ToolExecutionResponse] with tool execution results
        """
        if response is None:
            raise TypeError("response is required")
        self.resolve_tool_call_execution_target(user_id=user_id, session=session)
        if session is not None and modifiers is not None:
            raise ValueError(
                "Direct execution modifiers cannot be used with a Tool Router session"
            )
        outputs = []

        if response.output:
            for item in response.output:
                if isinstance(item, ResponseFunctionToolCall):
                    result = (
                        self.execute_tool_call(
                            session=session,
                            tool_call=item,
                            tools=tools,
                        )
                        if session is not None
                        else self.execute_tool_call(
                            user_id=t.cast(str, user_id),
                            tool_call=item,
                            modifiers=modifiers,
                            tools=tools,
                        )
                    )
                    outputs.append(result)

        return outputs

    @t.overload
    async def aexecute_tool_call(
        self,
        user_id: str,
        tool_call: ResponseFunctionToolCall,
        modifiers: Modifiers | None = None,
        *,
        tools: t.Sequence[ResponsesTool] | None = None,
    ) -> ToolExecutionResponse: ...

    @t.overload
    async def aexecute_tool_call(
        self,
        *,
        session: AsyncToolCallSession,
        tool_call: ResponseFunctionToolCall,
        tools: t.Sequence[ResponsesTool] | None = None,
    ) -> ToolExecutionResponse: ...

    async def aexecute_tool_call(
        self,
        user_id: str | None = None,
        tool_call: ResponseFunctionToolCall | None = None,
        modifiers: Modifiers | None = None,
        *,
        session: AsyncToolCallSession | None = None,
        tools: t.Sequence[ResponsesTool] | None = None,
    ) -> ToolExecutionResponse:
        """Execute a tool call from the Responses API.

        :param tool_call: Tool call metadata from Responses API.
        :param user_id: User ID for direct tool execution.
        :param session: Tool Router session that produced session tools.
        :param modifiers: Optional modifiers for tool execution.
        :return: Object containing output data from the tool call.
        """
        if tool_call is None:
            raise TypeError("tool_call is required")
        # AsyncComposio wraps tools with its own copy of the provider, so the
        # instance passed to it never records their strict schemas.
        if self.strict and tools is None and "aexecute_tool" not in vars(self):
            with self._arguments_lock:
                wrapped = tool_call.name in self._legacy_arguments
            if not wrapped:
                raise RuntimeError(
                    f"This OpenAIResponsesProvider did not wrap {tool_call.name!r} "
                    "and is not connected to an AsyncComposio client, so it cannot "
                    "remove strict-mode null placeholders. AsyncComposio binds its "
                    "own copy of the provider you pass in, so call this method on "
                    "`composio.provider` instead."
                )

        slug, arguments = self._tool_call_arguments(tool_call, tools)

        return await self.aexecute_tool_for_target(
            user_id=user_id,
            session=session,
            slug=slug,
            arguments=arguments,
            modifiers=modifiers,
        )

    @t.overload
    async def ahandle_tool_calls(
        self,
        user_id: str,
        response: Response,
        modifiers: Modifiers | None = None,
        *,
        tools: t.Sequence[ResponsesTool] | None = None,
    ) -> list[ToolExecutionResponse]: ...

    @t.overload
    async def ahandle_tool_calls(
        self,
        *,
        session: AsyncToolCallSession,
        response: Response,
        tools: t.Sequence[ResponsesTool] | None = None,
    ) -> list[ToolExecutionResponse]: ...

    async def ahandle_tool_calls(
        self,
        user_id: str | None = None,
        response: Response | None = None,
        modifiers: Modifiers | None = None,
        *,
        session: AsyncToolCallSession | None = None,
        tools: t.Sequence[ResponsesTool] | None = None,
    ) -> list[ToolExecutionResponse]:
        """
        Handle tool calls from OpenAI Responses API.

        :param response: Response object from openai.OpenAI.beta.responses.create
        :param user_id: User ID for direct tool execution.
        :param session: Tool Router session that produced session tools.
        :param modifiers: Optional modifiers for tool execution
        :return: List[ToolExecutionResponse] with tool execution results
        """
        if response is None:
            raise TypeError("response is required")
        if (user_id is None) == (session is None):
            raise ValueError("Provide exactly one of user_id or session")
        if session is not None and modifiers is not None:
            raise ValueError(
                "Direct execution modifiers cannot be used with a Tool Router session"
            )
        outputs = []

        if response.output:
            for item in response.output:
                if isinstance(item, ResponseFunctionToolCall):
                    result = (
                        await self.aexecute_tool_call(
                            session=session,
                            tool_call=item,
                            tools=tools,
                        )
                        if session is not None
                        else await self.aexecute_tool_call(
                            user_id=t.cast(str, user_id),
                            tool_call=item,
                            modifiers=modifiers,
                            tools=tools,
                        )
                    )
                    outputs.append(result)

        return outputs
