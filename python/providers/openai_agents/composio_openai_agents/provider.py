import asyncio
import json
import typing as t

import pydantic
import typing_extensions as te
from agents import FunctionTool
from composio.core.provider import AgenticProvider
from composio.core.provider.agentic import AgenticProviderExecuteFn
from composio.core.provider.base import BaseProviderConfig
from composio.types import Tool
from composio.utils.logging import get as get_logger
from composio.utils.pydantic import parse_pydantic_error
from composio.utils.shared import (
    json_schema_to_model,
    normalize_tool_arguments,
    prepare_json_schema_object_policy,
    validate_and_serialize_tool_arguments,
)
from composio.utils.strict_schema import (
    StrictJsonSchemaResult,
    omit_null_tool_arguments,
    to_strict_json_schema,
)

logger = get_logger(__name__)

# Parameters registered for a tool without input parameters under strict mode.
_EMPTY_OBJECT_SCHEMA: t.Dict[str, t.Any] = {
    "type": "object",
    "properties": {},
    "required": [],
    "additionalProperties": False,
}


class OpenAIAgentsProvider(
    AgenticProvider[FunctionTool, list[FunctionTool]],
    name="openai_agents",
):
    """
    Composio toolset for OpenAI Agents framework.
    """

    async_tool_execution = "native"

    def __init__(
        self, strict: bool = False, **kwargs: te.Unpack[BaseProviderConfig]
    ) -> None:
        """
        :param strict: Emit wrapped tools with ``strict: true`` and normalize
            their parameter schemas for OpenAI structured outputs (every
            object fully required and closed, optional properties widened to
            accept ``null``, local ``$ref``/``$defs`` kept). Mirrors the
            TypeScript ``OpenAIAgentsProvider({ strict })`` option and this
            package's own ``OpenAIResponsesProvider({ strict })``. Tools
            whose schema strict mode cannot express are registered without
            strict mode instead. Defaults to ``False``.
        """
        super().__init__(**kwargs)
        self.strict = strict

    def wrap_tool(
        self,
        tool: Tool,
        execute_tool: AgenticProviderExecuteFn,
    ) -> FunctionTool:
        """Wrap a tool as a FunctionTool."""

        # Under strict mode optional parameters are emitted as
        # required-nullable, so a ``null`` the tool's own schema does not
        # accept means "omitted". ``strict_result`` is the strict rewrite, or
        # ``None`` when this tool isn't registered under strict mode.
        strict_result: t.Optional[StrictJsonSchemaResult] = None
        source = prepare_json_schema_object_policy(
            tool.input_parameters
            if tool.input_parameters is not None
            else _EMPTY_OBJECT_SCHEMA
        )
        args_schema = json_schema_to_model(source, skip_default=self.skip_default)

        # Create a function that accepts explicit JSON string for parameters
        # This avoids the issue with **kwargs in schema validation
        async def execute_tool_wrapper(_ctx, payload):
            """Execute Composio action with the given arguments."""
            try:
                # Models occasionally emit arguments as a JSON string (issue #2406).
                arguments = normalize_tool_arguments(payload)
                if strict_result is not None:
                    arguments = omit_null_tool_arguments(
                        arguments, strict_result.source, strict_result.placeholders
                    )
                arguments = validate_and_serialize_tool_arguments(
                    args_schema, arguments
                )
                async_execute = getattr(type(execute_tool), "aexecute", None)
                if async_execute is None:
                    result = await asyncio.to_thread(
                        execute_tool, slug=tool.slug, arguments=arguments
                    )
                else:
                    result = await async_execute(
                        execute_tool, slug=tool.slug, arguments=arguments
                    )
                return json.dumps(result)
            except pydantic.ValidationError as e:
                return json.dumps(
                    {
                        "successful": False,
                        "error": parse_pydantic_error(e),
                        "data": None,
                    }
                )
            except Exception as e:
                return json.dumps(
                    {
                        "successful": False,
                        "error": str(e),
                        "data": None,
                    }
                )

        if self.strict:
            strict = to_strict_json_schema(
                tool.input_parameters
                if tool.input_parameters is not None
                else dict(_EMPTY_OBJECT_SCHEMA)
            )
            if not strict.unsupported:
                if strict.total_changes:
                    logger.debug(
                        'OpenAIAgentsProvider: strict mode rewrote %d node(s) of tool "%s": %s',
                        strict.total_changes,
                        tool.slug,
                        "; ".join(f"{c.path}: {c.reason}" for c in strict.changes),
                    )
                strict_result = strict
                wrapped = FunctionTool(
                    name=tool.slug,
                    description=tool.description,
                    params_json_schema=strict.schema,
                    on_invoke_tool=execute_tool_wrapper,
                    strict_json_schema=False,
                )
                # The shared projection already satisfies the strict contract.
                # A second SDK rewrite inlines and changes reference siblings.
                wrapped.strict_json_schema = True
                return wrapped
            reasons = "; ".join(
                f"{entry.path or '<root>'}: {entry.keyword} ({entry.detail})"
                for entry in strict.unsupported
            )
            logger.warning(
                'OpenAIAgentsProvider: tool "%s" is registered without strict '
                "mode because its schema cannot be expressed as strict "
                "structured outputs: %s",
                tool.slug,
                reasons,
            )

        # Create a custom FunctionTool with the appropriate schema
        return FunctionTool(
            name=tool.slug,
            description=tool.description,
            params_json_schema=args_schema.model_json_schema(),
            on_invoke_tool=execute_tool_wrapper,
            # To avoid schema errors due to required flags. Composio tools
            # already process to have optimal schemas.
            strict_json_schema=False,
        )

    def wrap_tools(
        self,
        tools: t.Sequence[Tool],
        execute_tool: AgenticProviderExecuteFn,
    ) -> list[FunctionTool]:
        """Wrap a list of tools as a list of FunctionTools."""
        return [self.wrap_tool(tool, execute_tool) for tool in tools]
