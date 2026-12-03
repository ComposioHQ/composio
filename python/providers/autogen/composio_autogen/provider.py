import asyncio
import copy
import functools
import hashlib
import logging
import types
import typing as t
from inspect import Parameter, Signature

import pydantic
from autogen.agentchat.conversable_agent import ConversableAgent
from autogen.runtime_logging import log_function_use, logging_enabled
from autogen.tools import serialize_to_str
from autogen_core import EVENT_LOGGER_NAME, CancellationToken, trace_tool_span
from autogen_core.logging import ToolCallEvent
from autogen_core.tools import FunctionTool, ToolSchema
from composio.client.types import Tool
from composio.core.provider import AgenticProvider
from composio.core.provider.agentic import AgenticProviderExecuteFn
from composio.utils.pydantic import parse_pydantic_error
from composio.utils.shared import (
    alias_tool_input_schema,
    json_schema_to_model,
    normalize_tool_arguments,
    validate_and_serialize_tool_arguments,
)

_event_logger = logging.getLogger(EVENT_LOGGER_NAME)


class ComposioFunctionTool(FunctionTool):
    """A ``FunctionTool`` that runs a Composio tool on the model's raw arguments.

    ``FunctionTool.run_json`` validates the arguments against a model built
    from the function signature, which drops every key the signature does not
    name and fills omitted ones with fallback defaults. This tool hands the
    raw mapping to the wrapped function instead, which validates it against
    the source schema, and advertises the source root's openness so the model
    can send the keys that schema admits.
    """

    def __init__(
        self,
        func: t.Callable[..., t.Any],
        description: str,
        name: str,
        root_schema: dict[str, t.Any],
        async_callback: bool = False,
    ) -> None:
        super().__init__(func=func, description=description, name=name)
        self._root_schema = root_schema
        self._async_callback = async_callback

    @property
    def schema(self) -> ToolSchema:
        return {
            "name": self.name,
            "description": self.description,
            "parameters": t.cast(t.Any, copy.deepcopy(self._root_schema)),
            "strict": False,
        }

    async def run_json(
        self,
        args: t.Mapping[str, t.Any],
        cancellation_token: CancellationToken,
        call_id: str | None = None,
    ) -> t.Any:
        arguments = normalize_tool_arguments(args)
        # Same span and event as `BaseTool.run_json`, which this does not call
        # because it re-runs the signature model that drops keys.
        with trace_tool_span(
            tool_name=self._name,
            tool_description=self._description,
            tool_call_id=call_id,
        ):
            future = asyncio.get_running_loop().run_in_executor(
                None, functools.partial(self._func, **arguments)
            )
            cancellation_token.link_future(future)
            result = await future
        _event_logger.info(
            ToolCallEvent(
                tool_name=self.name,
                arguments=arguments,
                result=self.return_value_as_string(result),
            )
        )
        return result


class AutogenProvider(
    AgenticProvider[FunctionTool, list[FunctionTool]],
    name="autogen",
):
    """
    Composio toolset for Autogen framework.
    """

    async_tool_execution = "worker_thread"

    def _process_function_name_for_registration(
        self,
        input_string: str,
        max_allowed_length: int = 64,
        num_hash_char: int = 10,
    ):
        """
        Process function name for proxy registration under given character length limitation.
        """
        hash_hex = hashlib.sha256(input_string.encode(encoding="utf-8")).hexdigest()
        hash_chars_to_attach = hash_hex[:10]
        num_input_str_char = max_allowed_length - (num_hash_char + 1)
        input_str_to_attach = input_string[-num_input_str_char:]
        processed_name = input_str_to_attach + "_" + hash_chars_to_attach
        return processed_name

    def register_tools(
        self,
        caller: ConversableAgent,
        executor: ConversableAgent,
        tools: list[FunctionTool],
    ) -> None:
        """
        Register tools to the proxy agents.

        :param executor: Executor agent.
        :param caller: Caller agent.
        :param tools: List of tools to register.
        """
        for tool in tools:
            # AG2's signature decorator drops root assertions and annotations.
            # Register the complete declaration through its public schema API.
            caller.update_tool_signature(
                {"type": "function", "function": tool.schema}, is_remove=False
            )
            # Execution bypasses AG2's signature-based parameter injection,
            # which drops keys the signature does not name, so the wrapped
            # function validates the model's raw arguments itself.
            executor.register_function({tool.name: self._ag2_executor(executor, tool)})

    @staticmethod
    def _ag2_executor(
        executor: ConversableAgent, tool: FunctionTool
    ) -> t.Callable[..., t.Any]:
        func = tool._func

        def execute(**arguments: t.Any) -> str:
            result = func(**arguments)
            if logging_enabled():
                log_function_use(executor, func, arguments, result)
            return serialize_to_str(result)

        if not getattr(tool, "_async_callback", False):
            return execute

        # AG2's async chat calls a synchronous function on the event loop,
        # where an AsyncComposio callback cannot wait for its own loop.
        async def aexecute(**arguments: t.Any) -> str:
            return await asyncio.to_thread(execute, **arguments)

        return aexecute

    def wrap_tool(
        self,
        tool: Tool,
        execute_tool: AgenticProviderExecuteFn,
    ) -> FunctionTool:
        """Wraps a composio tool as an Autogen FunctionTool."""
        aliases = alias_tool_input_schema(schema=tool.input_parameters)
        args_schema = json_schema_to_model(
            aliases.schema, skip_default=self.skip_default
        )

        def execute_action(**kwargs: t.Any) -> dict:
            """Validate the model's arguments and execute the tool."""
            try:
                arguments = validate_and_serialize_tool_arguments(
                    args_schema, normalize_tool_arguments(kwargs)
                )
            except pydantic.ValidationError as e:
                return {
                    "successful": False,
                    "error": parse_pydantic_error(e),
                    "data": None,
                }
            return execute_tool(
                slug=tool.slug, arguments=aliases.restore_arguments(arguments)
            )

        # Create function with proper signature
        function = types.FunctionType(
            code=execute_action.__code__,
            globals=globals(),
            closure=execute_action.__closure__,
            name=self._process_function_name_for_registration(input_string=tool.slug),
        )

        # Autogen interprets the first Annotated metadata item as a description,
        # which is incompatible with Pydantic's validation/source metadata.
        # These signature fields only initialize the native tool; the complete
        # owned declaration and raw-argument source validator supply its contract.
        required = aliases.schema.get("required", [])
        params = [
            Parameter(
                name=name,
                kind=Parameter.KEYWORD_ONLY,
                annotation=t.Any,
                default=Parameter.empty if name in required else None,
            )
            for name in aliases.schema.get("properties", {})
        ]
        function.__doc__ = tool.description
        t.cast(t.Any, function).__signature__ = Signature(parameters=params)
        function.__annotations__ = {p.name: p.annotation for p in params} | {
            "return": dict[str, t.Any]
        }
        return ComposioFunctionTool(
            func=function,
            description=tool.description,
            name=self._process_function_name_for_registration(input_string=tool.slug),
            root_schema=args_schema.model_json_schema(),
            async_callback=getattr(type(execute_tool), "aexecute", None) is not None,
        )

    def wrap_tools(
        self,
        tools: t.Sequence[Tool],
        execute_tool: AgenticProviderExecuteFn,
    ) -> list[FunctionTool]:
        """Wraps array of composio tools as an Autogen FunctionTool."""
        return [self.wrap_tool(tool=tool, execute_tool=execute_tool) for tool in tools]
