"""Test native Gemini declarations and raw function-call response execution.

Verifies:
- Provider initialization and attributes
- wrap_tool returns native tools with complete metadata
- wrap_tools returns native tool collections
- handle_response dispatches raw function calls via stored executors
  and runs each call for the user or session the caller passes
- _process_execution_result helper
"""

import asyncio
from typing import TYPE_CHECKING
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

if TYPE_CHECKING:
    from google.genai import types as genai_types

    HAS_GENAI = True
else:
    try:
        from google.genai import types as genai_types

        HAS_GENAI = True
    except ImportError:
        genai_types = None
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


def _native_response(name, arguments):
    return genai_types.GenerateContentResponse(
        candidates=[
            genai_types.Candidate(
                content=genai_types.Content(
                    parts=[
                        genai_types.Part(
                            function_call=genai_types.FunctionCall.model_construct(
                                name=name, args=arguments
                            )
                        )
                    ]
                )
            )
        ]
    )


def _invoke_native(provider, wrapped, arguments):
    declaration = wrapped.function_declarations[0]
    parts, handled = provider.handle_response(
        _native_response(declaration.name, arguments), tools=[wrapped]
    )
    assert handled
    return parts[0].function_response.response


@requires_genai
class TestWrapTool:
    def test_returns_native_declaration_with_name_description_and_complete_schema(self):
        from composio_gemini import GeminiProvider

        provider = GeminiProvider()
        tool = create_mock_tool(
            "MY_TOOL",
            "test",
            description="Native description",
            input_parameters={
                "type": "object",
                "properties": {"items": {"type": "array", "items": {"type": "string"}}},
                "required": ["items"],
            },
        )
        wrapped = provider.wrap_tool(tool, create_mock_execute_tool())
        assert isinstance(wrapped, genai_types.Tool)
        assert not callable(wrapped)
        declaration = wrapped.function_declarations[0]
        assert declaration.name == "MY_TOOL"
        assert declaration.description == "Native description"
        # Contract §10: the declaration is the source document (closed by §4),
        # not a Pydantic round trip, so no generated model title appears.
        assert declaration.parameters_json_schema == {
            **tool.input_parameters,
            "additionalProperties": False,
        }

    def test_executes_raw_arguments_and_processes_backend_errors(self):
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
        execute = create_mock_execute_tool()
        wrapped = provider.wrap_tool(tool, execute)
        assert _invoke_native(provider, wrapped, {"query": "hello"}) == {
            "result": "success"
        }
        execute.assert_called_once_with(slug="MY_TOOL", arguments={"query": "hello"})
        execute.return_value = {"data": {}, "error": "Auth failed", "successful": False}
        assert (
            _invoke_native(provider, wrapped, {"query": "hello"})["error"]
            == "Auth failed"
        )

    def test_serializes_nested_pydantic_arguments_without_inventing_omitted_fields(
        self,
    ):
        from composio_gemini import GeminiProvider
        from pydantic import BaseModel

        class Query(BaseModel):
            use_case: str
            optional: str | None = None

        provider = GeminiProvider()
        tool = create_mock_tool(
            "QUERIES",
            "test",
            input_parameters={
                "type": "object",
                "properties": {
                    "queries": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "use_case": {"type": "string"},
                                "optional": {"type": "string"},
                            },
                            "required": ["use_case"],
                        },
                    }
                },
                "required": ["queries"],
            },
        )
        execute = create_mock_execute_tool()
        wrapped = provider.wrap_tool(tool, execute)
        _invoke_native(
            provider, wrapped, {"queries": [Query(use_case="summarize email")]}
        )
        assert execute.call_args.kwargs["arguments"] == {
            "queries": [{"use_case": "summarize email"}]
        }

    @pytest.mark.parametrize(
        ("property_schema", "invalid", "valid"),
        [
            ({"required": ["x"]}, {}, {"x": 1}),
            ({"type": "array", "contains": {"const": 1}}, [2], [1, 2]),
            ({"type": "number", "if": {"minimum": 0}, "then": {"maximum": 10}}, 20, 5),
        ],
        ids=["typeless-object", "contains", "conditional"],
    )
    def test_validates_every_source_assertion_before_execution(
        self, property_schema, invalid, valid
    ):
        from composio_gemini import GeminiProvider

        provider = GeminiProvider()
        execute = create_mock_execute_tool()
        tool = create_mock_tool(
            "VALIDATE",
            "test",
            input_parameters={
                "type": "object",
                "properties": {"value": property_schema},
                "required": ["value"],
            },
        )
        wrapped = provider.wrap_tool(tool, execute)
        assert (
            _invoke_native(provider, wrapped, {"value": invalid})["error"]
            == "Invalid tool arguments"
        )
        execute.assert_not_called()
        _invoke_native(provider, wrapped, {"value": valid})
        assert execute.call_args.kwargs["arguments"] == {"value": valid}

    def test_reserved_names_stay_required_and_restore_before_execution(self):
        from composio_gemini import GeminiProvider

        provider = GeminiProvider()
        execute = create_mock_execute_tool()
        tool = create_mock_tool(
            "KEYWORDS",
            "test",
            input_parameters={
                "type": "object",
                "properties": {"from": {"type": "string"}, "name": {"type": "string"}},
                "required": ["from", "name"],
            },
        )
        wrapped = provider.wrap_tool(tool, execute)
        schema = wrapped.function_declarations[0].parameters_json_schema
        assert schema["required"] == ["from_rs", "name"]
        _invoke_native(provider, wrapped, {"from_rs": "source", "name": "target"})
        assert execute.call_args.kwargs["arguments"] == {
            "from": "source",
            "name": "target",
        }

    def test_pydantic_reserved_property_names_restore_before_execution(self):
        from composio_gemini import GeminiProvider

        provider = GeminiProvider()
        execute = create_mock_execute_tool()
        tool = create_mock_tool(
            "CHECK",
            "test",
            input_parameters={
                "type": "object",
                "properties": {
                    "validate": {"type": "boolean", "description": "Run checks"},
                    "note": {"type": "string"},
                },
                "required": ["validate"],
            },
        )
        wrapped = provider.wrap_tool(tool, execute)
        schema = wrapped.function_declarations[0].parameters_json_schema
        (declared,) = schema["required"]
        assert schema["properties"][declared]["description"] == "Run checks"
        _invoke_native(provider, wrapped, {declared: True})
        assert execute.call_args.kwargs["arguments"] == {"validate": True}

    def test_repeated_wrap_does_not_mutate_source_and_each_fetch_remains_usable(self):
        import copy

        from composio_gemini import GeminiProvider

        provider = GeminiProvider()
        execute = create_mock_execute_tool()
        tool = create_mock_tool(
            "REPEATED",
            "test",
            input_parameters={
                "type": "object",
                "properties": {"from": {"type": "string"}},
                "required": ["from"],
            },
        )
        original = copy.deepcopy(tool.input_parameters)
        first = provider.wrap_tool(tool, execute)
        second = provider.wrap_tool(tool, execute)
        assert first.model_dump() == second.model_dump()
        assert tool.input_parameters == original
        _invoke_native(provider, first, {"from_rs": "a"})
        _invoke_native(provider, second, {"from_rs": "b"})
        assert execute.call_count == 2


# ---------------------------------------------------------------------------
# wrap_tools
# ---------------------------------------------------------------------------


class TestWrapTools:
    def test_returns_list_of_native_tools(self):
        from composio_gemini import GeminiProvider

        provider = GeminiProvider()
        tools = [
            create_mock_tool("GITHUB_STAR_REPO", "github"),
            create_mock_tool("GMAIL_SEND_EMAIL", "gmail"),
        ]
        result = provider.wrap_tools(tools, create_mock_execute_tool())

        assert len(result) == 2
        assert all(
            isinstance(item, genai_types.Tool) and not callable(item) for item in result
        )

    def test_empty_list(self):
        from composio_gemini import GeminiProvider

        provider = GeminiProvider()
        result = provider.wrap_tools([], create_mock_execute_tool())
        assert result == []


# ---------------------------------------------------------------------------
# handle_response (backward compat)
# ---------------------------------------------------------------------------


@requires_genai
class TestHandleResponse:
    def _create_mock_response(
        self, function_calls: list[tuple[str, dict]], call_id: str | None = None
    ):
        # Real google-genai types: a mocked FunctionCall would hand the provider
        # a MagicMock `id`, which no Gemini response can contain.
        return genai_types.GenerateContentResponse(
            candidates=[
                genai_types.Candidate(
                    content=genai_types.Content(
                        parts=[
                            genai_types.Part(
                                function_call=genai_types.FunctionCall(
                                    id=call_id, name=name, args=args
                                )
                            )
                            for name, args in function_calls
                        ]
                    )
                )
            ]
        )

    def test_executes_function_call(self):
        from composio_gemini import GeminiProvider

        provider = GeminiProvider()
        tool = create_mock_tool("GITHUB_STAR_REPO", "github")
        execute_tool = create_mock_execute_tool()
        provider.wrap_tools([tool], execute_tool)

        response = self._create_mock_response(
            [("GITHUB_STAR_REPO", {"repo": "composio/composio"})], call_id="call-1"
        )
        function_responses, executed = provider.handle_response(response)

        assert executed is True
        assert len(function_responses) == 1
        # The response echoes the call id so Gemini can pair them.
        assert function_responses[0].function_response.id == "call-1"
        execute_tool.assert_called_once_with(
            slug="GITHUB_STAR_REPO",
            arguments={"repo": "composio/composio"},
        )

    def test_rejects_invalid_arguments_like_afc(self):
        """Manual function calling validates the source schema like the AFC callable."""
        from composio_gemini import GeminiProvider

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
        errors, handled = provider.handle_response(response)
        assert (
            handled
            and errors[0].function_response.response["error"]
            == "Invalid tool arguments"
        )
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

    @pytest.mark.parametrize(
        "candidate",
        [{}, {"content": {}}, {"content": {"parts": []}}],
        ids=["no-content", "no-parts", "empty-parts"],
    )
    @pytest.mark.parametrize("use_async", [False, True], ids=["sync", "async"])
    def test_candidate_without_parts(self, candidate, use_async):
        """``Candidate.content`` and ``Content.parts`` are optional (#5840)."""
        from composio_gemini import GeminiProvider

        provider = GeminiProvider()
        execute_tool = create_mock_execute_tool()
        tools = provider.wrap_tools([create_mock_tool("MY_TOOL", "test")], execute_tool)
        response = genai_types.GenerateContentResponse.model_validate(
            {"candidates": [candidate]}
        )

        if use_async:
            result = asyncio.run(provider.ahandle_response(response, tools=tools))
        else:
            result = provider.handle_response(response, tools=tools)

        assert result == ([], False)
        execute_tool.assert_not_called()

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

        async def run():
            async with AsyncComposio(
                provider=GeminiProvider(), api_key="test-key", allow_tracking=False
            ) as composio:
                assert isinstance(composio.provider, GeminiProvider)
                with (
                    patch.object(
                        composio.tools,
                        "get_raw_composio_tools",
                        return_value=[self._tool(self.GMAIL)],
                    ),
                    patch.object(composio.tools, "execute") as execute,
                ):
                    execute.return_value = {"data": {"ok": True}, "successful": True}
                    tools = await composio.tools.get("alice", tools=[self.GMAIL])
                    await composio.tools.get("bob", tools=[self.GMAIL])
                    response = self._response(self.GMAIL)

                    with pytest.raises(ValueError, match="ambiguous"):
                        await composio.provider.ahandle_response(response)
                    invalid = self._response(self.GMAIL)
                    invalid.candidates[0].content.parts[0].function_call.args = {}
                    parts, ran = await composio.provider.ahandle_response(
                        invalid, user_id="alice", tools=tools
                    )
                    assert (
                        ran
                        and parts[0].function_response.response["error"]
                        == "Invalid tool arguments"
                    )
                    execute.assert_not_awaited()

                    parts, ran = await composio.provider.ahandle_response(
                        response, user_id="alice", tools=tools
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

    def test_async_execution_on_the_original_provider_fails_clearly(self):
        from composio import AsyncComposio
        from composio_gemini import GeminiProvider

        async def run():
            provider = GeminiProvider()
            async with AsyncComposio(
                provider=provider, api_key="test-key", allow_tracking=False
            ) as composio:
                with patch.object(
                    composio.tools,
                    "get_raw_composio_tools",
                    return_value=[self._tool(self.GMAIL)],
                ):
                    tools = await composio.tools.get("alice", tools=[self.GMAIL])
                response = self._response(self.GMAIL)

                for kwargs in ({}, {"user_id": "alice"}):
                    with pytest.raises(RuntimeError, match="`composio.provider`"):
                        await provider.ahandle_response(response, **kwargs)
                with pytest.raises(ValueError, match="`composio.provider`"):
                    await provider.ahandle_response(response, tools=tools)

                # Text replies and the caller's own functions still pass through.
                assert await provider.ahandle_response(self._response()) == ([], False)
                assert isinstance(composio.provider, GeminiProvider)
                own_function = self._response("get_current_time")
                assert await composio.provider.ahandle_response(own_function) == (
                    [],
                    False,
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
        errors, handled = composio.provider.handle_response(
            self._response(self.GMAIL), user_id="bob"
        )
        assert handled
        assert "is:starred" in errors[0].function_response.response["details"]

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
