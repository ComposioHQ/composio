"""ComposioLangChain class definition"""

import types
import typing as t
from inspect import Signature

import pydantic
from composio.core.provider import AgenticProvider, AgenticProviderExecuteFn
from composio.types import Tool
from composio.utils.json_schema import dereference_json_schema
from composio.utils.pydantic import parse_pydantic_error
from composio.utils.schema_positions import child_schema_position
from composio.utils.shared import (
    get_signature_format_from_schema_params,
    json_schema_to_model,
    normalize_tool_arguments,
    reinstate_reserved_python_keywords,
    substitute_reserved_python_keywords,
    validate_and_serialize_tool_arguments,
)
from langchain_core.tools import StructuredTool as BaseStructuredTool
from langchain_core.utils.function_calling import convert_to_openai_tool


class StructuredTool(BaseStructuredTool):  # type: ignore[misc]
    @property
    def tool_call_schema(self):
        """Export the complete owned source instead of LangChain's field subset."""
        if isinstance(self.args_schema, type) and issubclass(
            self.args_schema, pydantic.BaseModel
        ):
            return dereference_json_schema(
                self.args_schema.model_json_schema(), on_cycle="throw"
            )
        return super().tool_call_schema

    def _to_args_and_kwargs(
        self,
        tool_input: t.Union[str, t.Dict[str, t.Any]],
        tool_call_id: t.Optional[str],
    ) -> t.Tuple[t.Tuple[str, ...], t.Dict[str, t.Any]]:
        """Validate dynamic-only schemas before LangChain's no-field shortcut."""
        args_schema = self.args_schema
        if (
            isinstance(tool_input, dict)
            and isinstance(args_schema, type)
            and issubclass(args_schema, pydantic.BaseModel)
        ):
            arguments = validate_and_serialize_tool_arguments(args_schema, tool_input)
            return (), arguments
        return super()._to_args_and_kwargs(tool_input, tool_call_id)

    def run(self, *args, **kwargs):
        try:
            return super().run(*args, **kwargs)
        except pydantic.ValidationError as e:
            return {"successful": False, "error": parse_pydantic_error(e), "data": None}


class LanggraphProvider(
    AgenticProvider[StructuredTool, t.List[StructuredTool]],
    name="langgraph",
):
    """
    Composio toolset for Langchain framework.
    """

    async_tool_execution = "native"

    def _wrap_action(
        self,
        tool: str,
        description: str,
        schema_params: t.Dict,
        keywords: t.Dict,
        execute_tool: AgenticProviderExecuteFn,
    ):
        def function(**kwargs: t.Any) -> t.Dict:
            """Wrapper function for composio action."""
            kwargs = reinstate_reserved_python_keywords(
                request=kwargs, keywords=keywords
            )
            # Normalize defensively so a stringified payload is coerced to a dict (issue #2406).
            return execute_tool(tool, normalize_tool_arguments(kwargs))

        action_func = types.FunctionType(
            function.__code__,
            globals=globals(),
            name=tool,
            closure=function.__closure__,
        )
        action_func.__signature__ = Signature(  # type: ignore
            parameters=get_signature_format_from_schema_params(
                schema_params=schema_params,
                skip_default=self.skip_default,
            )
        )
        action_func.__doc__ = description
        return action_func

    def wrap_tool(
        self, tool: Tool, execute_tool: AgenticProviderExecuteFn
    ) -> StructuredTool:
        """Wraps composio tool as Langchain StructuredTool object."""
        schema_params, keywords = substitute_reserved_python_keywords(
            schema=tool.input_parameters
        )
        async_execute = getattr(type(execute_tool), "aexecute", None)

        async def async_action(**kwargs: t.Any) -> t.Dict:
            assert async_execute is not None
            arguments = reinstate_reserved_python_keywords(
                request=kwargs, keywords=keywords
            )
            return await async_execute(
                execute_tool, tool.slug, normalize_tool_arguments(arguments)
            )

        wrapped = t.cast(
            StructuredTool,
            StructuredTool.from_function(
                name=tool.slug,
                description=tool.description,
                args_schema=json_schema_to_model(
                    json_schema=schema_params,
                    skip_default=self.skip_default,
                ),
                return_schema=True,
                coroutine=async_action if async_execute is not None else None,
                func=self._wrap_action(
                    tool=tool.slug,
                    description=tool.description,
                    schema_params=schema_params,
                    keywords=keywords,
                    execute_tool=execute_tool,
                ),
                handle_tool_error=True,
                handle_validation_error=True,
            ),
        )

        expected = _without_schema_titles(wrapped.tool_call_schema)
        expected.pop("description", None)
        try:
            emitted = convert_to_openai_tool(wrapped)["function"]["parameters"]
        except (ValueError, KeyError, TypeError) as error:
            raise ValueError(
                "Unsupported JSON Schema in LangChain's tool serializer"
            ) from error
        if emitted != expected:
            raise ValueError(
                "Unsupported JSON Schema: LangChain's tool serializer changes source assertions or literal data"
            )
        return wrapped

    def wrap_tools(
        self,
        tools: t.Sequence[Tool],
        execute_tool: AgenticProviderExecuteFn,
    ) -> t.List[StructuredTool]:
        """
        Get composio tools wrapped as Langchain StructuredTool objects.
        """
        return [self.wrap_tool(tool=tool, execute_tool=execute_tool) for tool in tools]


def _without_schema_titles(value, position="schema"):
    """Ignore display annotations only at schema positions, preserving literal JSON."""
    if position == "value":
        return value
    if isinstance(value, list):
        return [_without_schema_titles(item, "schema") for item in value]
    if not isinstance(value, dict):
        return value
    return {
        key: _without_schema_titles(child, child_schema_position(position, key, child))
        for key, child in value.items()
        if position != "schema" or key != "title"
    }
