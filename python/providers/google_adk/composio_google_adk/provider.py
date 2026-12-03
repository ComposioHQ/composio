import copy
import typing as t

import pydantic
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
from google.adk.tools import FunctionTool
from google.genai import types as genai_types

if t.TYPE_CHECKING:
    from google.adk.tools.tool_context import ToolContext


class _ComposioFunctionTool(FunctionTool):
    """`FunctionTool` that hands the wrapped function every root argument.

    ADK keeps only the arguments named in the function signature, so root keys
    the tool schema admits through `additionalProperties` or
    `patternProperties` never reach the function. The function body validates
    the full mapping against the tool schema instead.

    ADK reserves its context parameter and `input_stream` for objects it
    injects. Those names are never forwarded: neither a value the model sent
    under them nor ADK's own objects reach the tool backend.
    """

    def __init__(self, func: t.Callable, schema: dict[str, t.Any]) -> None:
        super().__init__(func)
        self._composio_schema = copy.deepcopy(schema)

    def _get_declaration(self) -> genai_types.FunctionDeclaration:
        return genai_types.FunctionDeclaration(
            name=self.name,
            description=self.description,
            parameters_json_schema=copy.deepcopy(self._composio_schema),
        )

    def _prepare_invocation_args(
        self,
        args: dict[str, t.Any],
        tool_context: "ToolContext",
    ) -> dict[str, t.Any]:
        prepared = super()._prepare_invocation_args(args, tool_context)
        reserved = getattr(self, "_ignore_params", ("tool_context", "input_stream"))
        return {
            key: value
            for key, value in {**args, **prepared}.items()
            if key not in reserved
        }


class GoogleAdkProvider(
    AgenticProvider[FunctionTool, list[FunctionTool]], name="google_adk"
):
    """
    Composio toolset for Google ADK framework.
    """

    async_tool_execution = "native"

    __schema_skip_defaults__ = True

    def wrap_tool(
        self,
        tool: Tool,
        execute_tool: AgenticProviderExecuteFn,
    ) -> FunctionTool:
        """Wraps composio tool as Google Genai SDK compatible function calling object."""

        input_parameters = t.cast(
            dict[str, t.Any],
            tool.input_parameters
            or {
                "type": "object",
                "properties": {},
                "required": [],
            },
        )
        aliases = alias_tool_input_schema(schema=input_parameters)

        # The declaration and runtime use the same selected default profile.
        args_schema = json_schema_to_model(
            aliases.schema, skip_default=self.skip_default
        )

        def arguments_for(kwargs: dict[str, t.Any]) -> dict[str, t.Any]:
            arguments = validate_and_serialize_tool_arguments(
                args_schema, normalize_tool_arguments(kwargs)
            )
            return aliases.restore_arguments(arguments)

        def _execute(**kwargs: t.Any) -> dict:
            try:
                arguments = arguments_for(kwargs)
            except pydantic.ValidationError as exc:
                return {
                    "successful": False,
                    "error": parse_pydantic_error(exc),
                    "data": None,
                }

            return execute_tool(slug=tool.slug, arguments=arguments)

        async_execute = getattr(type(execute_tool), "aexecute", None)

        async def _execute_async(**kwargs: t.Any) -> t.Dict:
            assert async_execute is not None
            try:
                arguments = arguments_for(kwargs)
            except pydantic.ValidationError as exc:
                return {
                    "successful": False,
                    "error": parse_pydantic_error(exc),
                    "data": None,
                }

            return await async_execute(
                execute_tool, slug=tool.slug, arguments=arguments
            )

        function = _execute_async if async_execute is not None else _execute
        function.__name__ = tool.slug
        function.__doc__ = tool.description or f"Execute {tool.slug}"
        return _ComposioFunctionTool(function, args_schema.model_json_schema())

    def wrap_tools(
        self,
        tools: t.Sequence[Tool],
        execute_tool: AgenticProviderExecuteFn,
    ) -> list[FunctionTool]:
        """Get composio tools wrapped as Google Genai SDK compatible function calling object."""
        return [self.wrap_tool(tool, execute_tool) for tool in tools]
