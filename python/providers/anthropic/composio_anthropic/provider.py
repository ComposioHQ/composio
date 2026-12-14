from __future__ import annotations

import typing as t

if t.TYPE_CHECKING:
    from composio.core.provider.base import AsyncToolCallSession

from anthropic.types.beta.beta_tool_use_block import BetaToolUseBlock
from anthropic.types.cache_control_ephemeral_param import CacheControlEphemeralParam
from anthropic.types.message import Message as ToolsBetaMessage
from anthropic.types.tool_param import ToolParam
from anthropic.types.tool_use_block import ToolUseBlock
from composio.core.provider import NonAgenticProvider, ToolCallSession
from composio.types import Modifiers, Tool, ToolExecutionResponse
from composio.utils.shared import (
    ToolSchemaAliases,
    alias_tool_input_schema,
    normalize_tool_arguments,
)


class AnthropicToolExecutionResponse(ToolExecutionResponse):
    """Execution dictionary correlated with the originating Anthropic tool use.

    Not a ``tool_result`` block. Use ``tool_use_id`` for the block's ID,
    ``json.dumps(result)`` for its content, and ``not result["successful"]``
    for ``is_error``. Session execution also retains ``result_type``,
    ``log_id``, and any returned ``instant_charge``.
    """

    tool_use_id: str


class AnthropicProvider(
    NonAgenticProvider[ToolParam, list[ToolParam]],
    name="anthropic",
):
    """
    Composio toolset for Anthropic Claude platform.
    """

    def __init__(self, cache_tools: bool = False, **kwargs: t.Any) -> None:
        """
        :param cache_tools: Attach Anthropic's ephemeral cache_control to the
            tool definitions so Claude can reuse the cached tool schemas
            across requests. Anthropic allows at most 4 cache_control
            breakpoints per request, shared across the system prompt, tools,
            and messages, and a breakpoint caches everything up to and
            including it — so :meth:`wrap_tools` places a single breakpoint
            on the last tool, covering the whole tool list with one
            breakpoint. Mirrors the TypeScript
            ``AnthropicProvider({ cacheTools: true })`` option. Defaults to
            ``False``.
        """
        super().__init__(**kwargs)
        self.cache_tools = cache_tools
        self._aliases: dict[str, ToolSchemaAliases] = {}

    # Set on an instance passed to AsyncComposio: the client's copy records
    # the aliases of the tools it wraps, so this instance never sees them.
    _replaced_by_async_copy = False

    def _for_async_client(self) -> "AnthropicProvider":
        bound = super()._for_async_client()
        bound._aliases = {}
        bound._replaced_by_async_copy = False
        self._replaced_by_async_copy = True
        return bound

    def wrap_tool(self, tool: Tool) -> ToolParam:
        """
        Wrap a single tool.

        With ``cache_tools`` enabled the returned tool carries its own
        ``cache_control`` breakpoint. If you build a tool list yourself from
        several calls, keep the number of breakpoints within Anthropic's
        limit, or use :meth:`wrap_tools`, which marks only the last tool.
        """
        aliases = alias_tool_input_schema(tool.input_parameters or {})
        self._aliases[tool.slug] = aliases
        wrapped = ToolParam(
            input_schema=aliases.schema,
            name=tool.slug,
            description=tool.description,
        )
        if self.cache_tools:
            wrapped["cache_control"] = CacheControlEphemeralParam(type="ephemeral")
        return wrapped

    def wrap_tools(self, tools: t.Sequence[Tool]) -> list[ToolParam]:
        """
        Wrap a list of tools.

        With ``cache_tools`` enabled only the last tool in the list carries a
        ``cache_control`` breakpoint. The limit of 4 applies to the whole
        request, not to one call, so if you concatenate the lists from several
        calls, each list's last tool keeps its breakpoint.
        """
        wrapped = [self.wrap_tool(tool) for tool in tools]
        # A cache_control breakpoint caches every block up to and including
        # it, so one breakpoint on the last tool covers the entire tool list.
        # Anthropic caps breakpoints at 4 per request (shared with the system
        # prompt and messages); a breakpoint on every tool would exceed that
        # limit as soon as a caller passes 5+ tools.
        if self.cache_tools:
            for tool_param in wrapped[:-1]:
                tool_param.pop("cache_control", None)
        return wrapped

    @t.overload
    def execute_tool_call(
        self,
        user_id: str,
        tool_call: ToolUseBlock,
        modifiers: t.Optional[Modifiers] = None,
    ) -> AnthropicToolExecutionResponse: ...

    @t.overload
    def execute_tool_call(
        self,
        *,
        session: ToolCallSession,
        tool_call: ToolUseBlock,
    ) -> AnthropicToolExecutionResponse: ...

    def execute_tool_call(
        self,
        user_id: t.Optional[str] = None,
        tool_call: t.Optional[ToolUseBlock] = None,
        modifiers: t.Optional[Modifiers] = None,
        *,
        session: t.Optional[ToolCallSession] = None,
    ) -> AnthropicToolExecutionResponse:
        """
        Execute one tool use and retain its ID with the execution result.

        :param user_id: User ID for direct tool execution.
        :param session: Tool Router session that produced session tools.
        :param tool_call: Tool call metadata.
        :param modifiers: Modifiers to use for executing function calls.
        :return: A dictionary with ``tool_use_id``, ``data``, ``error``, and
            ``successful``. Session calls also retain ``result_type``,
            ``log_id``, and any returned ``instant_charge``. Check
            ``successful`` explicitly, even if ``error`` is empty.
            Transport/auth/input exceptions propagate, rather than becoming
            returned tool failures.
        """
        if tool_call is None:
            raise TypeError("tool_call is required")
        target = self.resolve_tool_call_execution_target(
            user_id=user_id, session=session
        )

        arguments = self._arguments(tool_call)
        result = self.execute_tool_for_target(
            target=target,
            slug=tool_call.name,
            arguments=arguments,
            modifiers=modifiers,
        )
        return {**result, "tool_use_id": tool_call.id}

    @t.overload
    def handle_tool_calls(
        self,
        user_id: str,
        response: t.Union[dict, ToolsBetaMessage],
        modifiers: t.Optional[Modifiers] = None,
    ) -> t.List[AnthropicToolExecutionResponse]: ...

    @t.overload
    def handle_tool_calls(
        self,
        *,
        session: ToolCallSession,
        response: t.Union[dict, ToolsBetaMessage],
    ) -> t.List[AnthropicToolExecutionResponse]: ...

    def handle_tool_calls(
        self,
        user_id: t.Optional[str] = None,
        response: t.Optional[t.Union[dict, ToolsBetaMessage]] = None,
        modifiers: t.Optional[Modifiers] = None,
        *,
        session: t.Optional[ToolCallSession] = None,
    ) -> t.List[AnthropicToolExecutionResponse]:
        """
        Handle tool calls from Anthropic Claude chat completion object.

        :param response: Message returned by ``anthropic.Anthropic.messages.create``.
        :param user_id: User ID for direct tool execution.
        :param session: Tool Router session that produced session tools.
        :param modifiers: Modifiers to use for executing function calls.
        :return: Execution dictionaries in tool-use order, each retaining the
            matching ``tool_use_id``. These are not Anthropic content blocks.
            Build each block with ``type="tool_result"``, the result's
            ``tool_use_id``, ``content=json.dumps(result)``, and
            ``is_error=not result["successful"]``. Unlike the TypeScript
            helper, this method does not return ready-to-append messages.
            Exceptions stop the batch; earlier calls may already have run.
        """
        if response is None:
            raise TypeError("response is required")
        self.resolve_tool_call_execution_target(user_id=user_id, session=session)
        if session is not None and modifiers is not None:
            raise ValueError(
                "Direct execution modifiers cannot be used with a Tool Router session"
            )
        outputs = []
        for tool_call in self._function_calls(response):
            result = (
                self.execute_tool_call(session=session, tool_call=tool_call)
                if session is not None
                else self.execute_tool_call(
                    user_id=t.cast(str, user_id),
                    tool_call=tool_call,
                    modifiers=modifiers,
                )
            )
            outputs.append(result)
        return outputs

    @staticmethod
    def _function_calls(response: dict | ToolsBetaMessage) -> t.Iterator[ToolUseBlock]:
        if isinstance(response, dict):
            response = ToolsBetaMessage(**response)
        for content in response.content:
            if isinstance(content, (ToolUseBlock, BetaToolUseBlock)):
                yield t.cast(ToolUseBlock, content)

    def _arguments(self, tool_call: ToolUseBlock) -> dict[str, t.Any]:
        # Models occasionally emit tool input as a JSON string rather than a dict (issue #2406).
        arguments = normalize_tool_arguments(tool_call.input)
        slug = tool_call.name
        if self._replaced_by_async_copy and slug not in self._aliases:
            raise RuntimeError(
                f"This AnthropicProvider was passed to AsyncComposio, which wraps tools "
                f"with its own copy, and it did not wrap {slug!r} itself, so it "
                "cannot restore the tool's parameter names. Call this method on "
                "`composio.provider` instead."
            )
        aliases = self._aliases.get(slug)
        if aliases is not None:
            arguments = aliases.restore_arguments(arguments)
        return arguments

    @t.overload
    async def aexecute_tool_call(
        self, user_id: str, tool_call: ToolUseBlock, modifiers: Modifiers | None = None
    ) -> AnthropicToolExecutionResponse: ...

    @t.overload
    async def aexecute_tool_call(
        self, *, session: AsyncToolCallSession, tool_call: ToolUseBlock
    ) -> AnthropicToolExecutionResponse: ...

    async def aexecute_tool_call(
        self,
        user_id: str | None = None,
        tool_call: ToolUseBlock | None = None,
        modifiers: Modifiers | None = None,
        *,
        session: AsyncToolCallSession | None = None,
    ) -> AnthropicToolExecutionResponse:
        if tool_call is None:
            raise TypeError("tool_call is required")
        result = await self.aexecute_tool_for_target(
            user_id=user_id,
            session=session,
            slug=tool_call.name,
            arguments=self._arguments(tool_call),
            modifiers=modifiers,
        )
        return {**result, "tool_use_id": tool_call.id}

    @t.overload
    async def ahandle_tool_calls(
        self,
        user_id: str,
        response: dict | ToolsBetaMessage,
        modifiers: Modifiers | None = None,
    ) -> list[AnthropicToolExecutionResponse]: ...

    @t.overload
    async def ahandle_tool_calls(
        self, *, session: AsyncToolCallSession, response: dict | ToolsBetaMessage
    ) -> list[AnthropicToolExecutionResponse]: ...

    async def ahandle_tool_calls(
        self,
        user_id: str | None = None,
        response: dict | ToolsBetaMessage | None = None,
        modifiers: Modifiers | None = None,
        *,
        session: AsyncToolCallSession | None = None,
    ) -> list[AnthropicToolExecutionResponse]:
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
                await self.aexecute_tool_call(session=session, tool_call=call)
                if session is not None
                else await self.aexecute_tool_call(
                    user_id=t.cast(str, user_id), tool_call=call, modifiers=modifiers
                )
            )
            outputs.append(result)
        return outputs
