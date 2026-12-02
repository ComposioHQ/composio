"""Test Gemini provider functionality.

Verifies:
- Provider initialization and attributes
- wrap_tool returns Python callables with correct metadata
- wrap_tools returns list of callables
- Callables are AFC-compatible (work with google-genai's function map)
- handle_response dispatches function calls via stored executors (backward compat)
  and runs each call for the user or session the caller passes
- _process_execution_result helper
"""

import asyncio
import inspect
from unittest.mock import MagicMock, Mock, PropertyMock, patch

import pytest

from composio.client.types import Tool, tool_list_response
from composio.core.models.base import allow_tracking
from composio.core.provider import AgenticProvider

try:
    import composio_gemini as _composio_gemini  # noqa: F401

    HAS_COMPOSIO_GEMINI = True
except ImportError:
    HAS_COMPOSIO_GEMINI = False

try:
    from google.genai import types as genai_types

    HAS_GENAI = True
except ImportError:
    genai_types = None  # type: ignore[assignment]
    HAS_GENAI = False

pytestmark = [
    pytest.mark.gemini,
    pytest.mark.skipif(
        not HAS_COMPOSIO_GEMINI, reason="composio_gemini package not installed"
    ),
]

requires_genai = pytest.mark.skipif(
    not HAS_GENAI, reason="google-genai package not installed"
)


@pytest.fixture(autouse=True)
def disable_telemetry():
    """Disable telemetry for all tests to prevent thread issues."""
    token = allow_tracking.set(False)
    yield
    allow_tracking.reset(token)


def create_mock_tool(
    slug: str,
    toolkit_slug: str,
    version: str = "12012025_00",
    input_parameters: dict | None = None,
    description: str = "Test tool for provider testing",
) -> Tool:
    """Create a mock tool for testing."""
    return Tool(
        name=f"Test {slug}",
        slug=slug,
        description=description,
        input_parameters=input_parameters
        or {"type": "object", "properties": {}, "required": []},
        output_parameters={},
        available_versions=[version],
        version=version,
        scopes=[],
        toolkit=tool_list_response.ItemToolkit(
            name=toolkit_slug.title(), slug=toolkit_slug, logo=""
        ),
        deprecated=tool_list_response.ItemDeprecated(
            available_versions=[version],
            displayName=f"Test {slug}",
            version=version,
            toolkit=tool_list_response.ItemDeprecatedToolkit(logo=""),
            is_deprecated=False,
        ),
        is_deprecated=False,
        no_auth=False,
        tags=[],
    )


def create_mock_execute_tool():
    """Create a mock execute_tool function matching AgenticProviderExecuteFn."""
    mock_fn = Mock()
    mock_fn.return_value = {
        "data": {"result": "success"},
        "error": None,
        "successful": True,
    }
    return mock_fn


# ---------------------------------------------------------------------------
# Initialization
# ---------------------------------------------------------------------------


class TestGeminiProviderInitialization:
    def test_initialization(self):
        from composio_gemini import GeminiProvider

        provider = GeminiProvider()
        assert provider is not None
        assert provider.name == "gemini"
        assert isinstance(provider, AgenticProvider)

    def test_has_no_wrapped_tools_on_init(self):
        from composio_gemini import GeminiProvider

        provider = GeminiProvider()
        assert provider._wrapped_tools == {}


# ---------------------------------------------------------------------------
# wrap_tool – callable creation
# ---------------------------------------------------------------------------


class TestWrapTool:
    def test_returns_callable(self):
        from composio_gemini import GeminiProvider

        provider = GeminiProvider()
        tool = create_mock_tool("GITHUB_STAR_REPO", "github")
        result = provider.wrap_tool(tool, create_mock_execute_tool())
        assert callable(result)
        assert inspect.isfunction(result)

    def test_callable_has_correct_name(self):
        from composio_gemini import GeminiProvider

        provider = GeminiProvider()
        tool = create_mock_tool("GITHUB_STAR_REPO", "github")
        result = provider.wrap_tool(tool, create_mock_execute_tool())
        assert result.__name__ == "GITHUB_STAR_REPO"

    def test_callable_has_correct_doc(self):
        from composio_gemini import GeminiProvider

        provider = GeminiProvider()
        tool = create_mock_tool(
            "GITHUB_STAR_REPO", "github", description="Star a GitHub repository"
        )
        result = provider.wrap_tool(tool, create_mock_execute_tool())
        assert result.__doc__ == "Star a GitHub repository"

    def test_callable_has_typed_signature(self):
        from composio_gemini import GeminiProvider

        provider = GeminiProvider()
        tool = create_mock_tool(
            "GITHUB_CREATE_ISSUE",
            "github",
            input_parameters={
                "type": "object",
                "properties": {
                    "title": {"type": "string"},
                    "body": {"type": "string"},
                },
                "required": ["title"],
            },
        )
        result = provider.wrap_tool(tool, create_mock_execute_tool())

        sig = inspect.signature(result)
        assert "title" in sig.parameters
        assert "body" in sig.parameters
        assert sig.parameters["title"].annotation is str
        # Optional properties keep their non-nullable type with default=None so
        # Gemini omits them from ``required`` without advertising ``null``.
        assert sig.parameters["body"].annotation is str
        assert sig.parameters["body"].default is None

    def test_callable_has_typed_free_form_object_argument(self):
        from composio_gemini import GeminiProvider

        provider = GeminiProvider()
        tool = create_mock_tool(
            "PROCESS_PAYLOAD",
            "test",
            input_parameters={
                "type": "object",
                "properties": {"payload": {"type": "object"}},
                "required": ["payload"],
            },
        )

        result = provider.wrap_tool(tool, create_mock_execute_tool())
        parameter = inspect.signature(result).parameters["payload"]

        # Plain `dict`: AFC calls `isinstance` with each value's annotation, and
        # `Dict[str, Any]` makes that raise for every nested value.
        assert parameter.annotation is dict
        assert result.__annotations__["payload"] is dict

    def test_callable_has_annotations(self):
        from composio_gemini import GeminiProvider

        provider = GeminiProvider()
        tool = create_mock_tool(
            "TEST_TOOL",
            "test",
            input_parameters={
                "type": "object",
                "properties": {"name": {"type": "string"}},
                "required": ["name"],
            },
        )
        result = provider.wrap_tool(tool, create_mock_execute_tool())

        assert "name" in result.__annotations__
        assert result.__annotations__["name"] is str
        assert result.__annotations__["return"] is dict

    def test_stores_executor(self):
        from composio_gemini import GeminiProvider

        provider = GeminiProvider()
        tool = create_mock_tool("GITHUB_STAR_REPO", "github")
        execute_tool = create_mock_execute_tool()
        provider.wrap_tool(tool, execute_tool)

        assert list(provider._wrapped_tools) == [execute_tool]
        wrapped = provider._wrapped_tools[execute_tool]["GITHUB_STAR_REPO"]
        assert wrapped.execute_tool is execute_tool

    def test_callable_executes_correctly(self):
        from composio_gemini import GeminiProvider

        provider = GeminiProvider()
        tool = create_mock_tool(
            "MY_TOOL",
            "test",
            input_parameters={
                "type": "object",
                "properties": {"query": {"type": "string"}},
                "required": ["query"],
            },
        )
        execute_tool = create_mock_execute_tool()
        func = provider.wrap_tool(tool, execute_tool)

        result = func(query="hello")
        execute_tool.assert_called_once_with("MY_TOOL", {"query": "hello"})
        # _process_execution_result extracts data when successful
        assert result == {"result": "success"}

    def test_callable_processes_error_result(self):
        from composio_gemini import GeminiProvider

        provider = GeminiProvider()
        tool = create_mock_tool(
            "MY_TOOL",
            "test",
            input_parameters={
                "type": "object",
                "properties": {"q": {"type": "string"}},
                "required": [],
            },
        )
        execute_tool = Mock()
        execute_tool.return_value = {
            "data": {},
            "error": "Auth failed",
            "successful": False,
        }
        func = provider.wrap_tool(tool, execute_tool)
        result = func(q="test")
        assert result["error"] == "Auth failed"

    def test_callable_converts_pydantic_args_to_dicts(self):
        """AFC may pass Pydantic GeneratedModel instances as kwargs; they must be
        converted to plain dicts before reaching execute_tool so the Composio
        API can JSON-serialize them.
        """
        from composio_gemini import GeminiProvider
        from pydantic import BaseModel

        class FakeQuery(BaseModel):
            use_case: str = ""
            known_fields: str = ""

        provider = GeminiProvider()
        tool = create_mock_tool(
            "COMPOSIO_SEARCH_TOOLS",
            "composio",
            input_parameters={
                "type": "object",
                "properties": {
                    "queries": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "title": "Query",
                            "properties": {
                                "use_case": {"type": "string"},
                                "known_fields": {"type": "string"},
                            },
                        },
                    },
                },
                "required": [],
            },
        )
        execute_tool = create_mock_execute_tool()
        func = provider.wrap_tool(tool, execute_tool)

        # Simulate what the SDK does: pass Pydantic model instances
        func(queries=[FakeQuery(use_case="summarize email")])

        call_args = execute_tool.call_args[0][1]
        # The queries value must be a plain list of dicts, not Pydantic models
        assert isinstance(call_args["queries"], list)
        assert isinstance(call_args["queries"][0], dict)
        assert call_args["queries"][0]["use_case"] == "summarize email"

    @pytest.mark.parametrize(
        ("property_schema", "invalid", "valid"),
        [
            (
                {"minLength": 2, "required": ["x"]},
                {},
                {"x": 1},
            ),
            (
                {"type": "array", "contains": {"const": 1}},
                [2],
                [1, 2],
            ),
            (
                {
                    "type": "number",
                    "if": {"minimum": 0},
                    "then": {"maximum": 10},
                },
                20,
                5,
            ),
        ],
        ids=["typeless-object", "contains", "conditional"],
    )
    def test_callable_validates_assertions_missing_from_function_declaration(
        self,
        property_schema,
        invalid,
        valid,
    ):
        """AFC type generation is lossy, so the callable validates the source schema."""
        from composio_gemini import GeminiProvider
        from pydantic import ValidationError

        provider = GeminiProvider()
        tool = create_mock_tool(
            "VALIDATE_SOURCE_SCHEMA",
            "test",
            input_parameters={
                "type": "object",
                "properties": {"value": property_schema},
                "required": ["value"],
            },
        )
        execute_tool = create_mock_execute_tool()
        func = provider.wrap_tool(tool, execute_tool)

        with pytest.raises(ValidationError):
            func(value=invalid)
        execute_tool.assert_not_called()

        func(value=valid)
        assert execute_tool.call_args.args[1] == {"value": valid}

    def test_array_param_has_parameterized_type(self):
        """Array parameters must produce List[X], not bare List.

        The google-genai SDK rejects bare List because it generates
        {"type": "ARRAY"} without "items".
        """
        import typing

        from composio_gemini import GeminiProvider

        provider = GeminiProvider()
        tool = create_mock_tool(
            "TOOL_WITH_ARRAY",
            "test",
            input_parameters={
                "type": "object",
                "properties": {
                    "tags": {"type": "array", "items": {"type": "string"}},
                    "name": {"type": "string"},
                },
                "required": ["name"],
            },
        )
        func = provider.wrap_tool(tool, create_mock_execute_tool())

        sig = inspect.signature(func)
        tags_annotation = sig.parameters["tags"].annotation
        # Must be a parameterized generic like List[str], not bare list
        assert typing.get_origin(tags_annotation) is list
        assert typing.get_args(tags_annotation) != ()

    def test_reserved_keyword_handling(self):
        """Parameters named 'for' or 'async' are substituted and reinstated."""
        from composio_gemini import GeminiProvider

        provider = GeminiProvider()
        tool = create_mock_tool(
            "TOOL_WITH_RESERVED",
            "test",
            input_parameters={
                "type": "object",
                "properties": {
                    "for": {"type": "string"},
                    "name": {"type": "string"},
                },
                "required": [],
            },
        )
        execute_tool = create_mock_execute_tool()
        func = provider.wrap_tool(tool, execute_tool)

        # The callable's signature should use the cleaned name
        sig = inspect.signature(func)
        assert "for_rs" in sig.parameters
        assert "for" not in sig.parameters

        # When called with the cleaned name, it reinstates the original
        func(for_rs="test_value", name="hello")
        call_args = execute_tool.call_args
        assert call_args[0][1]["for"] == "test_value"
        assert call_args[0][1]["name"] == "hello"

    def test_wrap_same_tool_twice_does_not_corrupt_schema(self):
        """Wrapping the same Tool object twice must not corrupt the schema."""
        from composio_gemini import GeminiProvider

        provider = GeminiProvider()
        tool = create_mock_tool(
            "TOOL_RESERVED",
            "test",
            input_parameters={
                "type": "object",
                "properties": {
                    "for": {"type": "string"},
                    "name": {"type": "string"},
                },
                "required": ["for"],
            },
        )
        execute_tool = create_mock_execute_tool()

        func1 = provider.wrap_tool(tool, execute_tool)
        func2 = provider.wrap_tool(tool, execute_tool)

        # Both callables must have the cleaned parameter
        sig1 = inspect.signature(func1)
        sig2 = inspect.signature(func2)
        assert "for_rs" in sig1.parameters
        assert "for_rs" in sig2.parameters

        # Original tool schema must be unchanged
        assert "for" in tool.input_parameters["properties"]
        assert "for_rs" not in tool.input_parameters["properties"]

    def test_reserved_keyword_stays_required(self):
        """A reserved keyword listed in 'required' must remain required after renaming."""
        from composio_gemini import GeminiProvider

        provider = GeminiProvider()
        tool = create_mock_tool(
            "TOOL_REQUIRED_RESERVED",
            "test",
            input_parameters={
                "type": "object",
                "properties": {
                    "for": {"type": "string"},
                    "name": {"type": "string"},
                },
                "required": ["for", "name"],
            },
        )
        func = provider.wrap_tool(tool, create_mock_execute_tool())

        sig = inspect.signature(func)
        # Both params should be required (no default value)
        assert sig.parameters["for_rs"].default is inspect.Parameter.empty
        assert sig.parameters["name"].default is inspect.Parameter.empty


# ---------------------------------------------------------------------------
# wrap_tools
# ---------------------------------------------------------------------------


class TestWrapTools:
    def test_returns_list_of_callables(self):
        from composio_gemini import GeminiProvider

        provider = GeminiProvider()
        tools = [
            create_mock_tool("GITHUB_STAR_REPO", "github"),
            create_mock_tool("GMAIL_SEND_EMAIL", "gmail"),
        ]
        result = provider.wrap_tools(tools, create_mock_execute_tool())

        assert len(result) == 2
        assert all(inspect.isfunction(f) for f in result)

    def test_stores_all_executors(self):
        from composio_gemini import GeminiProvider

        provider = GeminiProvider()
        tools = [
            create_mock_tool("GITHUB_STAR_REPO", "github"),
            create_mock_tool("GMAIL_SEND_EMAIL", "gmail"),
        ]
        execute_tool = create_mock_execute_tool()
        provider.wrap_tools(tools, execute_tool)

        assert set(provider._wrapped_tools[execute_tool]) == {
            "GITHUB_STAR_REPO",
            "GMAIL_SEND_EMAIL",
        }

    def test_empty_list(self):
        from composio_gemini import GeminiProvider

        provider = GeminiProvider()
        result = provider.wrap_tools([], create_mock_execute_tool())
        assert result == []


# ---------------------------------------------------------------------------
# Optional parameters stay optional in the declaration
# ---------------------------------------------------------------------------


def _declare_like_the_sdk(func):
    """The declaration google-genai sends for a callable passed as a tool."""
    from google import genai
    from google.genai import _transformers

    client = genai.Client(api_key="test")._api_client
    tool = _transformers.t_tool(client, func)
    return tool.function_declarations[0].parameters_json_schema


@pytest.mark.skipif(not HAS_GENAI, reason="google-genai package not installed")
def test_reserved_validate_property_stays_required_and_executes():
    from composio_gemini import GeminiProvider

    calls: list = []
    tool = Tool.model_construct(
        slug="CHECK",
        description="Check",
        input_parameters={
            "type": "object",
            "properties": {
                "validate": {"type": "boolean", "description": "Run checks"},
                "note": {"type": "string"},
            },
            "required": ["validate"],
        },
    )
    fn = GeminiProvider().wrap_tool(
        tool, lambda slug, arguments: calls.append(arguments) or {"data": {}}
    )

    declared = _declare_like_the_sdk(fn)
    assert declared["required"] == ["validate_"]
    assert declared["properties"]["validate_"]["description"] == "Run checks"
    fn(validate_=True)
    assert calls == [{"validate": True}]


@pytest.mark.skipif(not HAS_GENAI, reason="google-genai package not installed")
def test_declaration_keeps_schema_metadata_and_optional_params():
    from composio_gemini import GeminiProvider
    from google.genai import _extra_utils

    tool = Tool.model_construct(
        slug="GET_WEATHER",
        description="Get weather",
        input_parameters={
            "type": "object",
            "properties": {
                "city": {"type": "string", "description": "City name"},
                "units": {"type": "string", "enum": ["c", "f"]},
                "limit": {"type": "integer", "minimum": 1, "maximum": 50},
                "mode": {"const": "fast"},
                "note": {"type": "string"},
                "nullable_note": {"anyOf": [{"type": "string"}, {"type": "null"}]},
                "filters": {
                    "type": "object",
                    "description": "Filter criteria",
                    "properties": {"tag": {"type": "string"}},
                    "required": ["tag"],
                },
            },
            "required": ["city"],
        },
    )
    fn = GeminiProvider().wrap_tool(tool, lambda slug, arguments: {"data": arguments})

    declared = _declare_like_the_sdk(fn)
    properties = declared["properties"]
    assert declared["required"] == ["city"]
    assert properties["city"]["description"] == "City name"
    assert properties["units"]["enum"] == ["c", "f"]
    assert properties["units"]["type"] == "string"
    assert properties["limit"]["type"] == "integer"
    assert (properties["limit"]["minimum"], properties["limit"]["maximum"]) == (1, 50)
    assert properties["mode"]["enum"] == ["fast"]
    # Non-nullable optional properties must not advertise ``null``.
    assert properties["note"]["type"] == "string"
    assert "anyOf" not in properties["note"]
    assert "enum" not in properties["note"]
    # Explicitly nullable properties stay nullable.
    assert any(
        variant.get("type") == "null"
        for variant in properties["nullable_note"]["anyOf"]
    )
    # Nested object models with descriptions must not fail TypeAdapter config checks.
    assert properties["filters"]["type"] == "object"
    assert properties["filters"]["description"] == "Filter criteria"
    # The model's arguments still convert and invoke cleanly.
    arguments = {
        "city": "Rome",
        "units": "c",
        "limit": 3,
        "mode": "fast",
        "filters": {"tag": "rain"},
    }
    converted = _extra_utils.convert_argument_from_function(arguments, fn)
    assert {k: v for k, v in converted.items() if k != "filters"} == {
        k: v for k, v in arguments.items() if k != "filters"
    }
    assert converted["filters"].model_dump() == {"tag": "rain"}
    assert _extra_utils.invoke_function_from_dict_args(arguments, fn) == arguments


# ---------------------------------------------------------------------------
# AFC compatibility (requires google-genai)
# ---------------------------------------------------------------------------


AFC_CASES = [
    pytest.param(
        {"query": {"type": "string"}, "max_results": {"type": "integer"}},
        ["query"],
        {"query": "is:unread"},
        {"query": {"type": "STRING"}, "max_results": {"type": "INTEGER"}},
        id="omitted-optional",
    ),
    pytest.param(
        {"order": {"type": "string", "enum": ["asc", "desc"]}},
        ["order"],
        {"order": "asc"},
        {"order": {"type": "STRING"}},
        id="enum",
    ),
    pytest.param(
        {"order": {"enum": ["asc", "desc"]}},
        ["order"],
        {"order": "asc"},
        {"order": {"type": "STRING"}},
        id="typeless-enum",
    ),
    pytest.param(
        {"slug": {"type": "string", "pattern": "^[a-z_]+$"}},
        ["slug"],
        {"slug": "a_b"},
        {"slug": {"type": "STRING"}},
        id="pattern",
    ),
    pytest.param(
        {"n": {"type": "integer", "minimum": 1}},
        ["n"],
        {"n": 3},
        {"n": {"type": "INTEGER"}},
        id="minimum",
    ),
    pytest.param(
        {"v": {"anyOf": [{"type": "integer"}, {"type": "string"}]}},
        ["v"],
        {"v": "x"},
        {"v": {"any_of": [{"type": "INTEGER"}, {"type": "STRING"}], "type": "OBJECT"}},
        id="any-of",
    ),
    pytest.param(
        {"meta": {"type": "object"}},
        ["meta"],
        {"meta": {"x": {"y": 1}}},
        {"meta": {"type": "OBJECT"}},
        id="free-form-object",
    ),
    pytest.param(
        {"meta": {"description": "Anything"}},
        ["meta"],
        {"meta": {"x": 1}},
        {"meta": {}},
        id="typeless-free-form",
    ),
    pytest.param(
        {"c": {"const": "fixed"}},
        ["c"],
        {"c": "fixed"},
        {"c": {"type": "STRING"}},
        id="const",
    ),
    pytest.param(
        {"version": {"const": 2}},
        ["version"],
        {"version": 2},
        {"version": {"type": "INTEGER"}},
        id="integer-const",
    ),
    pytest.param(
        {
            "body": {
                "type": "object",
                "properties": {"a": {"type": "string"}, "b": {"type": "integer"}},
                "required": ["a"],
            }
        },
        ["body"],
        {"body": {"a": "x"}},
        {
            "body": {
                "type": "OBJECT",
                "properties": {"a": {"type": "STRING"}, "b": {"type": "INTEGER"}},
                "required": ["a", "b"],
            }
        },
        id="nested-omitted-optional",
    ),
    pytest.param(
        {
            "items": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {"k": {"type": "string"}, "v": {"type": "string"}},
                    "required": ["k"],
                },
            }
        },
        ["items"],
        {"items": [{"k": "a"}, {"k": "b", "v": "c"}]},
        {
            "items": {
                "type": "ARRAY",
                "items": {
                    "type": "OBJECT",
                    "properties": {"k": {"type": "STRING"}, "v": {"type": "STRING"}},
                    "required": ["k", "v"],
                },
            }
        },
        id="array-of-objects",
    ),
]
"""AFC round-trip cases: source properties and required names, the arguments
the model returns, and the ``properties`` Gemini is declared. The declarations
match the ones from before #4316, except that a typeless ``const``/``enum`` of
integers is declared as an integer and a typeless free-form property declares
no type, instead of both being declared as strings the conversion then
refused."""


def _wrap_afc_tool(properties, required):
    from composio_gemini import GeminiProvider

    tool = create_mock_tool(
        "AFC_TOOL",
        "test",
        input_parameters={
            "type": "object",
            "properties": properties,
            "required": required,
        },
    )
    execute_tool = create_mock_execute_tool()
    return GeminiProvider().wrap_tool(tool, execute_tool), execute_tool


@requires_genai
class TestAFCCompatibility:
    """Verify callables work with google-genai's AFC pipeline."""

    def _wrap_one_tool(self):
        from composio_gemini import GeminiProvider

        provider = GeminiProvider()
        tool = create_mock_tool(
            "GITHUB_STAR_REPO",
            "github",
            input_parameters={
                "type": "object",
                "properties": {
                    "owner": {"type": "string"},
                    "repo": {"type": "string"},
                },
                "required": ["owner", "repo"],
            },
            description="Star a GitHub repository",
        )
        func = provider.wrap_tool(tool, create_mock_execute_tool())
        return func

    def test_callable_is_function(self):
        """inspect.isfunction must be True for t_tool() to call from_callable."""
        func = self._wrap_one_tool()
        assert inspect.isfunction(func)

    def test_callable_not_afc_incompatible(self):
        """Callables should not be flagged as AFC-incompatible."""
        func = self._wrap_one_tool()
        # The SDK checks: isinstance(tool, types.Tool) and tool.function_declarations
        # A callable is not a types.Tool, so it should not be flagged.
        assert not isinstance(func, genai_types.Tool)

    def test_callable_enters_function_map(self):
        """The callable should appear in the function map built by the SDK."""
        func = self._wrap_one_tool()
        # Simulate what get_function_map does: callable(tool) -> function_map[tool.__name__]
        assert callable(func)
        function_map = {}
        if callable(func):
            function_map[func.__name__] = func
        assert "GITHUB_STAR_REPO" in function_map

    @pytest.mark.parametrize(
        ("properties", "required", "arguments", "declared"),
        AFC_CASES,
    )
    def test_afc_executes_arguments_as_returned(
        self, properties, required, arguments, declared
    ):
        """AFC converts each argument with its annotation before calling the tool."""
        from google.genai import _extra_utils

        func, execute_tool = _wrap_afc_tool(properties, required)

        _extra_utils.invoke_function_from_dict_args(arguments, func)

        execute_tool.assert_called_once_with("AFC_TOOL", arguments)

    @pytest.mark.parametrize(
        ("properties", "required", "arguments", "declared"),
        AFC_CASES,
    )
    def test_afc_declares_the_argument_schema(
        self, properties, required, arguments, declared
    ):
        """Gemini receives the same declaration as before the signature carried
        validators, and a typeless ``enum``/``const`` keeps its values' type."""
        from google import genai

        func, _ = _wrap_afc_tool(properties, required)

        declaration = genai_types.FunctionDeclaration.from_callable(
            client=genai.Client(api_key="test")._api_client, callable=func
        )

        assert declaration.parameters is not None
        parameters = declaration.parameters.model_dump(exclude_none=True, mode="json")
        assert parameters["properties"] == declared
        assert set(required) <= set(parameters["required"])

    def test_afc_still_validates_the_source_schema(self):
        from composio_gemini import GeminiProvider
        from google.genai import _extra_utils, errors

        provider = GeminiProvider()
        tool = create_mock_tool(
            "AFC_TOOL",
            "test",
            input_parameters={
                "type": "object",
                "properties": {"slug": {"type": "string", "pattern": "^[a-z_]+$"}},
                "required": ["slug"],
            },
        )
        execute_tool = create_mock_execute_tool()
        func = provider.wrap_tool(tool, execute_tool)

        with pytest.raises(errors.FunctionInvocationError):
            _extra_utils.invoke_function_from_dict_args({"slug": "Not Valid"}, func)
        execute_tool.assert_not_called()

    def test_callables_in_generate_content_config(self):
        """Wrapped callables can be passed to GenerateContentConfig without error."""
        from composio_gemini import GeminiProvider

        provider = GeminiProvider()
        tools = [
            create_mock_tool(
                "GITHUB_STAR_REPO",
                "github",
                input_parameters={
                    "type": "object",
                    "properties": {
                        "owner": {"type": "string"},
                        "repo": {"type": "string"},
                    },
                    "required": ["owner", "repo"],
                },
            ),
        ]
        wrapped = provider.wrap_tools(tools, create_mock_execute_tool())

        # This should not raise
        config = genai_types.GenerateContentConfig(tools=wrapped)
        assert config.tools is not None
        assert len(config.tools) == 1


# ---------------------------------------------------------------------------
# handle_response (backward compat)
# ---------------------------------------------------------------------------


@requires_genai
class TestHandleResponse:
    def _create_mock_response(self, function_calls: list[tuple[str, dict]]):
        parts = []
        for name, args in function_calls:
            part = MagicMock()
            part.function_call = MagicMock()
            part.function_call.name = name
            part.function_call.args = args
            parts.append(part)

        response = MagicMock()
        response.candidates = [MagicMock()]
        response.candidates[0].content = MagicMock()
        response.candidates[0].content.parts = parts
        return response

    def test_executes_function_call(self):
        from composio_gemini import GeminiProvider

        provider = GeminiProvider()
        tool = create_mock_tool("GITHUB_STAR_REPO", "github")
        execute_tool = create_mock_execute_tool()
        provider.wrap_tools([tool], execute_tool)

        response = self._create_mock_response(
            [("GITHUB_STAR_REPO", {"repo": "composio/composio"})]
        )
        function_responses, executed = provider.handle_response(response)

        assert executed is True
        assert len(function_responses) == 1
        execute_tool.assert_called_once_with(
            slug="GITHUB_STAR_REPO",
            arguments={"repo": "composio/composio"},
        )

    def test_restores_reserved_validate_name(self):
        from composio_gemini import GeminiProvider

        provider = GeminiProvider()
        tool = create_mock_tool(
            "CHECK",
            "test",
            input_parameters={
                "type": "object",
                "properties": {"validate": {"type": "boolean"}},
                "required": ["validate"],
            },
        )
        execute_tool = create_mock_execute_tool()
        provider.wrap_tools([tool], execute_tool)

        provider.handle_response(
            self._create_mock_response([("CHECK", {"validate_": True})])
        )

        execute_tool.assert_called_once_with(slug="CHECK", arguments={"validate": True})

    def test_rejects_invalid_arguments_like_afc(self):
        """Manual function calling validates the source schema like the AFC callable."""
        from composio_gemini import GeminiProvider
        from pydantic import ValidationError

        provider = GeminiProvider()
        tool = create_mock_tool(
            "VALIDATE_SOURCE_SCHEMA",
            "test",
            input_parameters={
                "type": "object",
                "properties": {"value": {"type": "integer", "minimum": 1}},
                "required": ["value"],
            },
        )
        execute_tool = create_mock_execute_tool()
        provider.wrap_tools([tool], execute_tool)

        response = self._create_mock_response(
            [("VALIDATE_SOURCE_SCHEMA", {"value": 0})]
        )
        with pytest.raises(ValidationError):
            provider.handle_response(response)
        execute_tool.assert_not_called()

        response = self._create_mock_response(
            [("VALIDATE_SOURCE_SCHEMA", {"value": 3})]
        )
        _responses, executed = provider.handle_response(response)
        assert executed is True
        execute_tool.assert_called_once_with(
            slug="VALIDATE_SOURCE_SCHEMA", arguments={"value": 3}
        )

    def test_no_function_calls(self):
        from composio_gemini import GeminiProvider

        provider = GeminiProvider()
        response = MagicMock()
        response.candidates = [MagicMock()]
        text_part = MagicMock()
        text_part.function_call = None
        response.candidates[0].content = MagicMock()
        response.candidates[0].content.parts = [text_part]

        function_responses, executed = provider.handle_response(response)
        assert executed is False
        assert function_responses == []

    def test_unknown_function_name(self):
        from composio_gemini import GeminiProvider

        provider = GeminiProvider()
        response = self._create_mock_response([("UNKNOWN_TOOL", {"param": "value"})])
        function_responses, executed = provider.handle_response(response)
        assert executed is False
        assert function_responses == []

    def test_no_candidates(self):
        from composio_gemini import GeminiProvider

        provider = GeminiProvider()
        response = MagicMock()
        response.candidates = []
        function_responses, executed = provider.handle_response(response)
        assert executed is False
        assert function_responses == []


@requires_genai
class TestHandleResponseUser:
    """A function call runs for the user its tools were fetched for (#5112).

    These go through ``Composio.tools.get()`` so the execute function each
    fetch binds is the one the SDK really builds.
    """

    GMAIL = "GMAIL_FETCH_EMAILS"
    NOTION = "NOTION_CREATE_PAGE"
    SCHEMA = {
        "type": "object",
        "properties": {"query": {"type": "string"}},
        "required": ["query"],
    }

    def _tool(self, slug: str) -> Tool:
        return create_mock_tool(
            slug, slug.split("_")[0].lower(), input_parameters=self.SCHEMA
        )

    @pytest.fixture
    def composio(self):
        from composio import Composio
        from composio_gemini import GeminiProvider

        composio = Composio(
            provider=GeminiProvider(), api_key="test-key", allow_tracking=False
        )
        tools = {slug: self._tool(slug) for slug in (self.GMAIL, self.NOTION)}

        def execute(*, tool_slug, arguments, user_id, **_kwargs):
            return MagicMock(
                **{
                    "model_dump.return_value": {
                        "data": {"user_id": user_id},
                        "error": None,
                        "successful": True,
                    }
                }
            )

        with (
            patch.object(
                composio.tools,
                "get_raw_composio_tools",
                side_effect=lambda **kwargs: [tools[s] for s in kwargs["tools"]],
            ),
            patch.object(
                type(composio.tools._client),
                "without_retries",
                new_callable=PropertyMock,
            ) as without_retries,
        ):
            without_retries.return_value.tools.execute.side_effect = execute
            yield composio

    @staticmethod
    def _response(*slugs: str):
        return genai_types.GenerateContentResponse(
            candidates=[
                genai_types.Candidate(
                    content=genai_types.Content(
                        role="model",
                        parts=[
                            genai_types.Part(
                                function_call=genai_types.FunctionCall(
                                    name=slug, args={"query": "is:unread"}
                                )
                            )
                            for slug in slugs
                        ],
                    )
                )
            ]
        )

    def _executed_for(self, composio, *slugs: str, **kwargs) -> list[str]:
        parts, executed = composio.provider.handle_response(
            self._response(*slugs), **kwargs
        )
        assert executed is True
        return [part.function_response.response["user_id"] for part in parts]

    def test_async_manual_execution_uses_selected_fetch_and_schema(self):
        from composio import AsyncComposio
        from composio_gemini import GeminiProvider
        from pydantic import ValidationError

        async def run():
            async with AsyncComposio(
                provider=GeminiProvider(), api_key="test-key", allow_tracking=False
            ) as composio:
                with (
                    patch.object(
                        composio.tools,
                        "get_raw_composio_tools",
                        return_value=[self._tool(self.GMAIL)],
                    ),
                    patch.object(composio.tools, "execute") as execute,
                ):
                    execute.return_value = {"data": {"ok": True}, "successful": True}
                    await composio.tools.get("alice", tools=[self.GMAIL])
                    await composio.tools.get("bob", tools=[self.GMAIL])
                    response = self._response(self.GMAIL)

                    with pytest.raises(ValueError, match="ambiguous"):
                        await composio.provider.ahandle_response(response)
                    invalid = self._response(self.GMAIL)
                    invalid.candidates[0].content.parts[0].function_call.args = {}
                    with pytest.raises(ValidationError):
                        await composio.provider.ahandle_response(
                            invalid, user_id="alice"
                        )
                    execute.assert_not_awaited()

                    parts, ran = await composio.provider.ahandle_response(
                        response, user_id="alice"
                    )
                    assert ran and parts[0].function_response.response == {"ok": True}
                    execute.assert_awaited_once_with(
                        slug=self.GMAIL,
                        arguments={"query": "is:unread"},
                        modifiers=None,
                        user_id="alice",
                        dangerously_skip_version_check=True,
                    )

        asyncio.run(run())

    def test_explicit_user_wins_over_last_fetch(self, composio):
        composio.tools.get(user_id="alice", tools=[self.GMAIL])
        composio.tools.get(user_id="bob", tools=[self.GMAIL])

        assert self._executed_for(composio, self.GMAIL, user_id="alice") == ["alice"]
        assert self._executed_for(composio, self.GMAIL, user_id="bob") == ["bob"]

    @pytest.mark.parametrize(
        "bob_slug",
        [GMAIL, NOTION],
        ids=["same-slug", "disjoint-slugs"],
    )
    def test_rejects_call_without_user_once_two_users_fetched(self, composio, bob_slug):
        composio.tools.get(user_id="alice", tools=[self.GMAIL])
        composio.tools.get(user_id="bob", tools=[bob_slug])
        execute = composio.tools._client.without_retries.tools.execute

        with pytest.raises(ValueError, match="user_id="):
            composio.provider.handle_response(self._response(self.GMAIL))
        execute.assert_not_called()

    def test_single_user_without_user_still_works(self, composio):
        composio.tools.get(user_id="alice", tools=[self.GMAIL])
        composio.tools.get(user_id="alice", tools=[self.NOTION])

        assert self._executed_for(composio, self.GMAIL, self.NOTION) == [
            "alice",
            "alice",
        ]

    def test_rejects_user_with_no_fetched_tools(self, composio):
        composio.tools.get(user_id="alice", tools=[self.GMAIL])

        with pytest.raises(ValueError, match="user_id"):
            composio.provider.handle_response(
                self._response(self.GMAIL), user_id="carol"
            )

    def test_fetch_during_execution_does_not_switch_user(self, composio):
        """Executors are picked before any call runs (review of #5120)."""
        composio.tools.get(user_id="alice", tools=[self.GMAIL, self.NOTION])
        execute = composio.tools._client.without_retries.tools.execute
        alice_execute = execute.side_effect

        def fetch_for_bob_then_execute(**kwargs):
            execute.side_effect = alice_execute
            composio.tools.get(user_id="bob", tools=[self.NOTION])
            return alice_execute(**kwargs)

        execute.side_effect = fetch_for_bob_then_execute

        # Without a user: Bob's fetch mid-response would make a later lookup
        # ambiguous, but the response was resolved before it.
        assert self._executed_for(composio, self.GMAIL, self.NOTION) == [
            "alice",
            "alice",
        ]
        with pytest.raises(ValueError, match="user_id="):
            composio.provider.handle_response(self._response(self.GMAIL))

    def test_call_is_validated_with_its_own_users_schema(self, composio):
        """Each user's schema modifiers check that user's calls (review of #5120)."""
        from composio import schema_modifier

        @schema_modifier(tools=[self.GMAIL])
        def starred_only(tool: str, toolkit: str, schema: Tool) -> Tool:
            schema.input_parameters = {
                **self.SCHEMA,
                "properties": {"query": {"type": "string", "enum": ["is:starred"]}},
            }
            return schema

        composio.tools.get(user_id="alice", tools=[self.GMAIL])
        composio.tools.get(user_id="bob", tools=[self.GMAIL], modifiers=[starred_only])

        assert self._executed_for(composio, self.GMAIL, user_id="alice") == ["alice"]
        with pytest.raises(ValueError, match="is:starred"):
            composio.provider.handle_response(self._response(self.GMAIL), user_id="bob")

    def test_session_runs_through_its_own_executor(self, composio):
        """``session=`` keeps the routing ``session.tools()`` installed, which
        runs local custom tools in a batch in process."""
        from composio.core.provider import bind_execution_target

        composio.tools.get(user_id="alice", tools=[self.GMAIL])
        session = Mock()
        routing_execute = bind_execution_target(
            Mock(return_value={"data": {"user_id": "session"}, "successful": True}),
            session,
        )
        composio.provider.wrap_tools([self._tool(self.GMAIL)], routing_execute)

        assert self._executed_for(composio, self.GMAIL, session=session) == ["session"]
        routing_execute.assert_called_once_with(
            slug=self.GMAIL, arguments={"query": "is:unread"}
        )
        session.execute.assert_not_called()


# ---------------------------------------------------------------------------
# _process_execution_result
# ---------------------------------------------------------------------------


class TestProcessExecutionResult:
    def test_non_dict_result(self):
        from composio_gemini.provider import _process_execution_result

        assert _process_execution_result("hello") == {"result": "hello"}
        assert _process_execution_result(42) == {"result": 42}

    def test_successful_with_dict_data(self):
        from composio_gemini.provider import _process_execution_result

        result = _process_execution_result(
            {"data": {"key": "value"}, "error": None, "successful": True}
        )
        assert result == {"key": "value"}

    def test_successful_with_non_dict_data(self):
        from composio_gemini.provider import _process_execution_result

        result = _process_execution_result(
            {"data": "plain text", "error": None, "successful": True}
        )
        assert result == {"result": "plain text"}

    def test_failed_result(self):
        from composio_gemini.provider import _process_execution_result

        result = _process_execution_result(
            {"data": {}, "error": "Something went wrong", "successful": False}
        )
        assert result["error"] == "Something went wrong"

    def test_passthrough_dict(self):
        from composio_gemini.provider import _process_execution_result

        result = _process_execution_result({"custom": "response"})
        assert result == {"custom": "response"}
