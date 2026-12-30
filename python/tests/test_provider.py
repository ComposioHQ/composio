"""Test provider functionality.

This test module verifies provider functionality including:
- Provider initialization
- execute_tool function setup and usage
- Provider helper methods
- Both agentic and non-agentic provider behavior
"""

import importlib.util
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, call

import pytest
from composio.client.types import Tool, tool_list_response
from composio.core.models.base import allow_tracking
from composio.core.models.tools import Tools
from composio.core.provider import AgenticProvider, NonAgenticProvider
from pydantic import ValidationError

from tests.conftest import mock_http_client
from tests.fixtures.json_schema_conversion_corpus import find_case


@pytest.fixture(autouse=True)
def disable_telemetry():
    """Disable telemetry for all tests to prevent thread issues."""
    token = allow_tracking.set(False)
    yield
    allow_tracking.reset(token)


def create_mock_tool(
    slug: str, toolkit_slug: str, version: str = "12012025_00"
) -> Tool:
    """Create a mock tool for testing."""
    return Tool(
        name=f"Test {slug}",
        slug=slug,
        description="Test tool for provider testing",
        input_parameters={"type": "object", "properties": {}},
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


class TestProviderInitialization:
    """Test cases for provider initialization."""

    def test_non_agentic_provider_initialization(self):
        """Test that non-agentic providers initialize correctly."""
        from composio.core.provider._openai import OpenAIProvider

        provider = OpenAIProvider()

        assert provider is not None
        assert provider.name == "openai"
        assert isinstance(provider, NonAgenticProvider)

    def test_agentic_provider_initialization(self):
        """Test that agentic providers initialize correctly."""

        class TestAgenticProvider(AgenticProvider, name="test_agentic"):
            def wrap_tool(self, tool, execute_tool):
                return {"slug": tool.slug, "execute": execute_tool}

            def wrap_tools(self, tools, execute_tool):
                return [self.wrap_tool(tool, execute_tool) for tool in tools]

        provider = TestAgenticProvider()

        assert provider is not None
        assert provider.name == "test_agentic"
        assert isinstance(provider, AgenticProvider)


class TestProviderExecuteToolSetup:
    """Test cases for execute_tool setup during initialization."""

    def test_execute_tool_signature_matches_protocol(self):
        """Test that execute_tool has the correct signature matching ExecuteToolFn protocol."""
        mock_client = mock_http_client()
        from composio.core.provider._openai import OpenAIProvider

        provider = OpenAIProvider()

        Tools(
            client=mock_client,
            provider=provider,
            toolkit_versions={"github": "12012025_00"},
        )

        # Verify it's callable
        assert callable(provider.execute_tool)

        # Try calling it with the protocol signature
        github_tool = create_mock_tool("GITHUB_STAR_REPO", "github", "12012025_00")
        mock_client.tools.retrieve.return_value = github_tool

        mock_execute_response = Mock()
        mock_execute_response.model_dump.return_value = {
            "data": {"success": True},
            "error": None,
            "successful": True,
        }
        mock_client.tools.execute.return_value = mock_execute_response

        # Should accept slug, arguments, and keyword-only modifiers/user_id
        result = provider.execute_tool(
            slug="GITHUB_STAR_REPO",
            arguments={"repo": "composio/composio"},
            modifiers=None,
            user_id="test-user",
        )

        assert result["successful"] is True


class TestProviderExecuteToolFunctionality:
    """Test cases for execute_tool functionality."""

    def test_execute_tool_executes_composio_tool(self):
        """Test that provider.execute_tool executes Composio tools correctly."""
        mock_client = mock_http_client()
        from composio.core.provider._openai import OpenAIProvider

        provider = OpenAIProvider()

        Tools(
            client=mock_client,
            provider=provider,
            toolkit_versions={"github": "12012025_00"},
        )

        github_tool = create_mock_tool("GITHUB_STAR_REPO", "github", "12012025_00")
        mock_client.tools.retrieve.return_value = github_tool

        mock_execute_response = Mock()
        mock_execute_response.model_dump.return_value = {
            "data": {"starred": True, "repo": "composio/composio"},
            "error": None,
            "successful": True,
        }
        mock_client.tools.execute.return_value = mock_execute_response

        result = provider.execute_tool(
            slug="GITHUB_STAR_REPO",
            arguments={"repo": "composio/composio"},
        )

        assert result["successful"] is True
        assert result["data"]["starred"] is True
        assert result["data"]["repo"] == "composio/composio"
        mock_client.tools.execute.assert_called_once()

    def test_execute_tool_uses_dangerously_skip_version_check(self):
        """Test that execute_tool automatically sets dangerously_skip_version_check=True."""
        mock_client = mock_http_client()
        from composio.core.provider._openai import OpenAIProvider

        provider = OpenAIProvider()

        # Create Tools without explicit toolkit versions (defaults to 'latest')
        Tools(
            client=mock_client,
            provider=provider,
        )

        github_tool = create_mock_tool("GITHUB_STAR_REPO", "github", "latest")
        mock_client.tools.retrieve.return_value = github_tool

        mock_execute_response = Mock()
        mock_execute_response.model_dump.return_value = {
            "data": {"starred": True},
            "error": None,
            "successful": True,
        }
        mock_client.tools.execute.return_value = mock_execute_response

        # Should NOT raise ToolVersionRequiredError even with 'latest'
        # because dangerously_skip_version_check=True is set automatically
        result = provider.execute_tool(
            slug="GITHUB_STAR_REPO",
            arguments={"repo": "composio/composio"},
        )

        assert result["successful"] is True

    def test_execute_tool_passes_user_id(self):
        """Test that execute_tool correctly passes user_id parameter."""
        mock_client = mock_http_client()
        from composio.core.provider._openai import OpenAIProvider

        provider = OpenAIProvider()

        Tools(
            client=mock_client,
            provider=provider,
            toolkit_versions={"github": "12012025_00"},
        )

        github_tool = create_mock_tool("GITHUB_STAR_REPO", "github", "12012025_00")
        mock_client.tools.retrieve.return_value = github_tool

        mock_execute_response = Mock()
        mock_execute_response.model_dump.return_value = {
            "data": {"success": True},
            "error": None,
            "successful": True,
        }
        mock_client.tools.execute.return_value = mock_execute_response

        result = provider.execute_tool(
            slug="GITHUB_STAR_REPO",
            arguments={"repo": "composio/composio"},
            user_id="user-123",
        )

        assert result["successful"] is True

        call_args = mock_client.tools.execute.call_args
        assert call_args.kwargs["user_id"] == "user-123"

    def test_execute_tool_passes_modifiers(self):
        """Test that execute_tool correctly passes modifiers."""
        from composio.core.models._modifiers import before_execute

        mock_client = mock_http_client()
        from composio.core.provider._openai import OpenAIProvider

        provider = OpenAIProvider()

        Tools(
            client=mock_client,
            provider=provider,
            toolkit_versions={"github": "12012025_00"},
        )

        github_tool = create_mock_tool("GITHUB_STAR_REPO", "github", "12012025_00")
        mock_client.tools.retrieve.return_value = github_tool

        mock_execute_response = Mock()
        mock_execute_response.model_dump.return_value = {
            "data": {"success": True},
            "error": None,
            "successful": True,
        }
        mock_client.tools.execute.return_value = mock_execute_response

        def modify_arguments(tool, toolkit, params):
            params["arguments"]["modified"] = True
            return params

        modifier = before_execute(modify_arguments)

        result = provider.execute_tool(
            slug="GITHUB_STAR_REPO",
            arguments={"repo": "composio/composio"},
            modifiers=[modifier],
        )

        assert result["successful"] is True

        call_args = mock_client.tools.execute.call_args
        assert call_args.kwargs["arguments"]["modified"] is True

    def test_execute_tool_with_toolkit_versions(self):
        """Test that execute_tool uses configured toolkit versions."""
        mock_client = mock_http_client()
        from composio.core.provider._openai import OpenAIProvider

        provider = OpenAIProvider()

        Tools(
            client=mock_client,
            provider=provider,
            toolkit_versions={"github": "12012025_00", "slack": "12012025_01"},
        )

        github_tool = create_mock_tool("GITHUB_STAR_REPO", "github", "12012025_00")
        mock_client.tools.retrieve.return_value = github_tool

        mock_execute_response = Mock()
        mock_execute_response.model_dump.return_value = {
            "data": {"success": True},
            "error": None,
            "successful": True,
        }
        mock_client.tools.execute.return_value = mock_execute_response

        result = provider.execute_tool(
            slug="GITHUB_STAR_REPO",
            arguments={"repo": "composio/composio"},
        )

        assert result["successful"] is True

        call_args = mock_client.tools.execute.call_args
        assert call_args.kwargs["version"] == "12012025_00"


def _openai_completion(*choices):
    from openai.types.chat import ChatCompletion
    from openai.types.chat.chat_completion import Choice

    response = ChatCompletion(
        id="chatcmpl-test",
        object="chat.completion",
        created=1,
        model="gpt-5",
        choices=[],
    )
    for index, types in enumerate(choices):
        calls = types and [
            {
                "id": f"call_{index}_{i}",
                "type": kind,
                kind: (
                    {"name": f"TOOL_{i}", "arguments": "{}"}
                    if kind == "function"
                    else {"name": "CUSTOM", "input": "raw input"}
                ),
            }
            for i, kind in enumerate(types)
        ]
        response.choices.append(
            Choice.model_validate(
                {
                    "index": index,
                    "finish_reason": "tool_calls" if calls else "stop",
                    "message": {"role": "assistant", "tool_calls": calls},
                }
            )
        )
    return response


class TestNonAgenticProviderHelperMethods:
    """Test cases for non-agentic provider helper methods."""

    def test_openai_provider_execute_tool_call(self):
        """Test that OpenAIProvider.execute_tool_call uses provider.execute_tool."""
        from openai.types.chat.chat_completion_message_tool_call import (
            ChatCompletionMessageToolCall,
            Function,
        )

        mock_client = mock_http_client()
        from composio.core.provider._openai import OpenAIProvider

        provider = OpenAIProvider()

        Tools(
            client=mock_client,
            provider=provider,
            toolkit_versions={"github": "12012025_00"},
        )

        github_tool = create_mock_tool("GITHUB_STAR_REPO", "github", "12012025_00")
        mock_client.tools.retrieve.return_value = github_tool

        mock_execute_response = Mock()
        mock_execute_response.model_dump.return_value = {
            "data": {"starred": True},
            "error": None,
            "successful": True,
        }
        mock_client.tools.execute.return_value = mock_execute_response

        tool_call = ChatCompletionMessageToolCall(
            id="call_123",
            function=Function(
                name="GITHUB_STAR_REPO",
                arguments='{"repo": "composio/composio"}',
            ),
            type="function",
        )

        result = provider.execute_tool_call(
            user_id="test-user",
            tool_call=tool_call,
        )

        assert result["successful"] is True
        assert result["data"]["starred"] is True

    def test_openai_provider_handle_tool_calls(self):
        """Test that OpenAIProvider.handle_tool_calls processes multiple tool calls."""
        from openai.types.chat import ChatCompletion
        from openai.types.chat.chat_completion import Choice
        from openai.types.chat.chat_completion_message import ChatCompletionMessage
        from openai.types.chat.chat_completion_message_tool_call import (
            ChatCompletionMessageToolCall,
            Function,
        )

        mock_client = mock_http_client()
        from composio.core.provider._openai import OpenAIProvider

        provider = OpenAIProvider()

        Tools(
            client=mock_client,
            provider=provider,
            toolkit_versions={"github": "12012025_00"},
        )

        github_tool = create_mock_tool("GITHUB_STAR_REPO", "github", "12012025_00")
        mock_client.tools.retrieve.return_value = github_tool

        mock_execute_response = Mock()
        mock_execute_response.model_dump.return_value = {
            "data": {"starred": True},
            "error": None,
            "successful": True,
        }
        mock_client.tools.execute.return_value = mock_execute_response

        tool_call = ChatCompletionMessageToolCall(
            id="call_123",
            function=Function(
                name="GITHUB_STAR_REPO",
                arguments='{"repo": "composio/composio"}',
            ),
            type="function",
        )

        message = ChatCompletionMessage(
            role="assistant",
            content=None,
            tool_calls=[tool_call],
        )

        choice = Choice(
            finish_reason="tool_calls",
            index=0,
            message=message,
        )

        completion = ChatCompletion(
            id="chatcmpl-123",
            choices=[choice],
            created=1234567890,
            model="gpt-4",
            object="chat.completion",
        )

        results = provider.handle_tool_calls(
            user_id="test-user",
            response=completion,
        )

        assert len(results) == 1
        assert results[0]["successful"] is True
        assert results[0]["data"]["starred"] is True

    @pytest.mark.parametrize("choices", [(), (None,), ([],)])
    def test_openai_no_tool_calls(self, choices):
        from composio.core.provider._openai import OpenAIProvider

        provider = OpenAIProvider()
        execute = Mock()
        provider.set_execute_tool_fn(execute)
        response = _openai_completion(*choices)
        assert provider.handle_tool_calls(user_id="test-user", response=response) == []
        execute.assert_not_called()

    @pytest.mark.parametrize("tool_type", [None, ""])
    def test_openai_runs_function_calls_without_a_type(self, tool_type):
        """OpenAI-compatible backends can omit ``type`` on a function call."""
        from composio.core.provider._openai import OpenAIProvider

        provider = OpenAIProvider()
        execute = Mock(return_value={"data": {}})
        provider.set_execute_tool_fn(execute)
        response = _openai_completion(["function"])
        response.choices[0].message.tool_calls[0].type = tool_type
        provider.handle_tool_calls(user_id="test-user", response=response)
        assert [c.kwargs["slug"] for c in execute.call_args_list] == ["TOOL_0"]

    def test_openai_rejects_a_custom_call_that_carries_a_function(self):
        from composio.core.provider._openai import OpenAIProvider

        provider = OpenAIProvider()
        execute = Mock()
        provider.set_execute_tool_fn(execute)
        response = _openai_completion(["function", "custom"])
        response.choices[0].message.tool_calls[1].function = {
            "name": "EXTRA",
            "arguments": "{}",
        }
        with pytest.raises(ValueError, match="custom"):
            provider.handle_tool_calls(user_id="test-user", response=response)
        execute.assert_not_called()

    def test_openai_error_omits_untrusted_call_type(self):
        from composio.core.provider._openai import OpenAIProvider

        response = _openai_completion(["custom"])
        response.choices[0].message.tool_calls[0].type = "other\nforged\x1b[31m"
        with pytest.raises(ValueError, match="function") as exc:
            OpenAIProvider().handle_tool_calls(user_id="test-user", response=response)
        assert "forged" not in str(exc.value)

    def test_openai_preserves_order_and_ignores_custom_calls_in_other_choices(self):
        from composio.core.provider._openai import OpenAIProvider

        provider = OpenAIProvider()
        execute = Mock(side_effect=lambda **kwargs: {"data": {"name": kwargs["slug"]}})
        provider.set_execute_tool_fn(execute)
        response = _openai_completion(["function", "function"], ["custom"])
        results = provider.handle_tool_calls(user_id="test-user", response=response)
        assert [result["data"]["name"] for result in results] == ["TOOL_0", "TOOL_1"]
        assert [c.kwargs["slug"] for c in execute.call_args_list] == [
            "TOOL_0",
            "TOOL_1",
        ]

    @pytest.mark.parametrize("asynchronous", [False, True], ids=["sync", "async"])
    @pytest.mark.parametrize("use_session", [False, True], ids=["direct", "session"])
    @pytest.mark.parametrize(
        "types, override_type",
        [
            pytest.param(("custom",), None, id="custom"),
            pytest.param(("function", "custom"), None, id="last"),
            pytest.param(("custom", "function"), None, id="first"),
            pytest.param(("custom", "custom"), None, id="multiple"),
            pytest.param(("function", "custom", "function"), None, id="middle"),
            pytest.param(("function", "custom"), "function", id="missing-payload"),
            pytest.param(("function", "function"), "other", id="unknown"),
        ],
    )
    def test_openai_rejects_unsupported_calls_before_execution(
        self, types, override_type, use_session, asynchronous
    ):
        import asyncio

        from composio.core.provider._openai import OpenAIProvider

        response = _openai_completion(types)
        if override_type is not None:
            response.choices[0].message.tool_calls[1].type = override_type
        provider = OpenAIProvider()
        execute = AsyncMock() if asynchronous else Mock()
        provider.set_execute_tool_fn(execute)
        provider.aexecute_tool = execute
        session = Mock(execute=execute)

        for _ in range(2):
            with pytest.raises(ValueError, match="function"):
                if asynchronous:
                    asyncio.run(
                        provider.ahandle_tool_calls(response=response, session=session)
                        if use_session
                        else provider.ahandle_tool_calls(
                            response=response, user_id="test-user"
                        )
                    )
                elif use_session:
                    provider.handle_tool_calls(response=response, session=session)
                else:
                    provider.handle_tool_calls(response=response, user_id="test-user")
            execute.assert_not_called()

    def test_openai_provider_routes_tool_calls_through_session(self):
        """Session tools execute through their Tool Router session, not tools.execute."""
        mock_client = mock_http_client()
        from composio.core.provider._openai import OpenAIProvider

        provider = OpenAIProvider()
        Tools(client=mock_client, provider=provider)
        session = Mock()
        session.execute.return_value = SimpleNamespace(
            data={"tools": ["GMAIL_SEND_EMAIL"]},
            error=None,
            log_id="log-session",
            result_type="completed",
        )
        completion = SimpleNamespace(
            choices=[
                SimpleNamespace(
                    message=SimpleNamespace(
                        tool_calls=[
                            SimpleNamespace(
                                id="call-search",
                                type="function",
                                function=SimpleNamespace(
                                    name="COMPOSIO_SEARCH_TOOLS",
                                    arguments='{"queries":[{"use_case":"send email"}]}',
                                ),
                            )
                        ],
                    ),
                )
            ],
        )

        results = provider.handle_tool_calls(response=completion, session=session)  # ty: ignore[invalid-argument-type]

        session.execute.assert_called_once_with(
            tool_slug="COMPOSIO_SEARCH_TOOLS",
            arguments={"queries": [{"use_case": "send email"}]},
        )
        mock_client.tools.execute.assert_not_called()
        assert results == [
            {
                "data": {"tools": ["GMAIL_SEND_EMAIL"]},
                "error": None,
                "successful": True,
                "log_id": "log-session",
                "result_type": "completed",
            }
        ]

    def test_openai_responses_provider_preserves_session_result_order(self):
        """Responses helpers keep provider order and result shape for session calls."""
        from composio.core.provider._openai_responses import OpenAIResponsesProvider
        from openai.types.responses.response import Response
        from openai.types.responses.response_function_tool_call import (
            ResponseFunctionToolCall,
        )

        mock_client = mock_http_client()
        provider = OpenAIResponsesProvider()
        Tools(client=mock_client, provider=provider)
        session = Mock()
        session.execute.side_effect = [
            SimpleNamespace(
                data={"index": 1}, error=None, log_id="log-1", result_type="completed"
            ),
            SimpleNamespace(
                data={"index": 2}, error="failed", log_id="log-2", result_type="failed"
            ),
        ]
        response = Response.model_construct(
            output=[
                ResponseFunctionToolCall(
                    arguments='{"queries":[{"use_case":"first"}]}',
                    call_id="call-1",
                    name="COMPOSIO_SEARCH_TOOLS",
                    type="function_call",
                ),
                ResponseFunctionToolCall(
                    arguments='{"queries":[{"use_case":"second"}]}',
                    call_id="call-2",
                    name="COMPOSIO_SEARCH_TOOLS",
                    type="function_call",
                ),
            ]
        )

        results = provider.handle_tool_calls(response=response, session=session)

        assert session.execute.call_args_list == [
            call(
                tool_slug="COMPOSIO_SEARCH_TOOLS",
                arguments={"queries": [{"use_case": "first"}]},
            ),
            call(
                tool_slug="COMPOSIO_SEARCH_TOOLS",
                arguments={"queries": [{"use_case": "second"}]},
            ),
        ]
        mock_client.tools.execute.assert_not_called()
        assert results == [
            {
                "data": {"index": 1},
                "error": None,
                "successful": True,
                "log_id": "log-1",
                "result_type": "completed",
            },
            {
                "data": {"index": 2},
                "error": "failed",
                "successful": False,
                "log_id": "log-2",
                "result_type": "failed",
            },
        ]

    def test_openai_responses_provider_propagates_session_exceptions(self):
        """Responses helpers preserve their existing exception propagation behavior."""
        from composio.core.provider._openai_responses import OpenAIResponsesProvider
        from openai.types.responses.response import Response
        from openai.types.responses.response_function_tool_call import (
            ResponseFunctionToolCall,
        )

        provider = OpenAIResponsesProvider()
        session = Mock()
        session.execute.side_effect = RuntimeError("session execution failed")
        response = Response.model_construct(
            output=[
                ResponseFunctionToolCall(
                    arguments="{}",
                    call_id="call-1",
                    name="COMPOSIO_SEARCH_TOOLS",
                    type="function_call",
                )
            ]
        )

        with pytest.raises(RuntimeError, match="session execution failed"):
            provider.handle_tool_calls(response=response, session=session)

    def test_openai_provider_handle_tool_calls_only_first_choice(self):
        """Only the first choice runs; n > 1 alternatives would orphan tool_call_ids."""
        from openai.types.chat import ChatCompletion
        from openai.types.chat.chat_completion import Choice
        from openai.types.chat.chat_completion_message import ChatCompletionMessage
        from openai.types.chat.chat_completion_message_tool_call import (
            ChatCompletionMessageToolCall,
            Function,
        )

        mock_client = mock_http_client()
        from composio.core.provider._openai import OpenAIProvider

        provider = OpenAIProvider()

        Tools(
            client=mock_client,
            provider=provider,
            toolkit_versions={"github": "12012025_00"},
        )

        github_tool = create_mock_tool("GITHUB_STAR_REPO", "github", "12012025_00")
        mock_client.tools.retrieve.return_value = github_tool

        mock_execute_response = Mock()
        mock_execute_response.model_dump.return_value = {
            "data": {"starred": True},
            "error": None,
            "successful": True,
        }
        mock_client.tools.execute.return_value = mock_execute_response

        def make_choice(index: int, call_id: str) -> Choice:
            return Choice(
                finish_reason="tool_calls",
                index=index,
                message=ChatCompletionMessage(
                    role="assistant",
                    content=None,
                    tool_calls=[
                        ChatCompletionMessageToolCall(
                            id=call_id,
                            function=Function(
                                name="GITHUB_STAR_REPO",
                                arguments='{"repo": "composio/composio"}',
                            ),
                            type="function",
                        )
                    ],
                ),
            )

        completion = ChatCompletion(
            id="chatcmpl-123",
            choices=[make_choice(0, "call_first"), make_choice(1, "call_second")],
            created=1234567890,
            model="gpt-4",
            object="chat.completion",
        )

        results = provider.handle_tool_calls(
            user_id="test-user",
            response=completion,
        )

        assert len(results) == 1
        assert mock_client.tools.execute.call_count == 1

    def test_openai_provider_wrap_tools(self):
        """Test that OpenAIProvider.wrap_tools creates proper tool definitions."""
        from composio.core.provider._openai import OpenAIProvider

        provider = OpenAIProvider()

        tools_list = [
            create_mock_tool("GITHUB_STAR_REPO", "github", "12012025_00"),
            create_mock_tool("SLACK_SEND_MESSAGE", "slack", "12012025_01"),
        ]

        wrapped = provider.wrap_tools(tools_list)

        assert len(wrapped) == 2
        assert all(tool["type"] == "function" for tool in wrapped)
        assert wrapped[0]["function"]["name"] == "GITHUB_STAR_REPO"
        assert wrapped[1]["function"]["name"] == "SLACK_SEND_MESSAGE"


class TestAgenticProviderFunctionality:
    """Test cases for agentic providers."""

    def test_agentic_provider_execute_tool_works(self):
        """Test that agentic provider's execute_tool executes tools correctly."""
        mock_client = mock_http_client()

        class TestAgenticProvider(AgenticProvider, name="test_agentic"):
            def wrap_tool(self, tool, execute_tool):
                return {"slug": tool.slug, "execute": execute_tool}

            def wrap_tools(self, tools, execute_tool):
                return [self.wrap_tool(tool, execute_tool) for tool in tools]

        provider = TestAgenticProvider()

        Tools(
            client=mock_client,
            provider=provider,
            toolkit_versions={"github": "12012025_00"},
        )

        github_tool = create_mock_tool("GITHUB_STAR_REPO", "github", "12012025_00")
        mock_client.tools.retrieve.return_value = github_tool

        mock_execute_response = Mock()
        mock_execute_response.model_dump.return_value = {
            "data": {"starred": True},
            "error": None,
            "successful": True,
        }
        mock_client.tools.execute.return_value = mock_execute_response

        result = provider.execute_tool(
            slug="GITHUB_STAR_REPO",
            arguments={"repo": "composio/composio"},
        )

        assert result["successful"] is True
        assert result["data"]["starred"] is True

    def test_agentic_provider_wrapped_tools_receive_execute_function(self):
        """Test that wrapped tools from agentic providers receive the execute function."""
        mock_client = mock_http_client()

        class TestAgenticProvider(AgenticProvider, name="test_agentic"):
            def wrap_tool(self, tool, execute_tool):
                return {
                    "name": tool.slug,
                    "description": tool.description,
                    "executor": execute_tool,
                }

            def wrap_tools(self, tools, execute_tool):
                return [self.wrap_tool(tool, execute_tool) for tool in tools]

        provider = TestAgenticProvider()

        tools = Tools(
            client=mock_client,
            provider=provider,
            toolkit_versions={"github": "12012025_00"},
        )

        github_tool = create_mock_tool("GITHUB_STAR_REPO", "github", "12012025_00")
        mock_client.tools.retrieve.return_value = github_tool

        mock_list_response = Mock()
        mock_list_response.items = [github_tool]
        mock_client.tools.list.return_value = mock_list_response

        mock_execute_response = Mock()
        mock_execute_response.model_dump.return_value = {
            "data": {"starred": True},
            "error": None,
            "successful": True,
        }
        mock_client.tools.execute.return_value = mock_execute_response

        wrapped_tools = tools.get(
            user_id="test-user",
            slug="GITHUB_STAR_REPO",
        )

        assert len(wrapped_tools) == 1
        wrapped_tool = wrapped_tools[0]
        assert "executor" in wrapped_tool
        assert callable(wrapped_tool["executor"])

        # Call the executor
        result = wrapped_tool["executor"](
            slug="GITHUB_STAR_REPO",
            arguments={"repo": "composio/composio"},
        )

        assert result["successful"] is True
        assert result["data"]["starred"] is True

    def test_agentic_provider_wrap_tools_receives_execute_function(self):
        """Test that wrap_tools method receives the execute_tool function."""
        mock_client = mock_http_client()

        class TestAgenticProvider(AgenticProvider, name="test_agentic"):
            def wrap_tool(self, tool, execute_tool):
                return {"slug": tool.slug, "has_executor": callable(execute_tool)}

            def wrap_tools(self, tools, execute_tool):
                # Verify execute_tool is callable
                assert callable(execute_tool)
                return [self.wrap_tool(tool, execute_tool) for tool in tools]

        provider = TestAgenticProvider()

        tools = Tools(
            client=mock_client,
            provider=provider,
            toolkit_versions={"github": "12012025_00"},
        )

        github_tool = create_mock_tool("GITHUB_STAR_REPO", "github", "12012025_00")

        mock_list_response = Mock()
        mock_list_response.items = [github_tool]
        mock_client.tools.list.return_value = mock_list_response

        wrapped = tools.get(user_id="test-user", slug="GITHUB_STAR_REPO")

        assert len(wrapped) == 1
        assert wrapped[0]["has_executor"] is True


@pytest.mark.skipif(
    importlib.util.find_spec("composio_langchain") is None,
    reason="LangChain provider package is not installed",
)
class TestLangchainReservedKeywords:
    """Regression tests for PLEN-1671: ValueError when tool schema has Python reserved keywords as parameter names.

    Tools from some toolkits (e.g. Intercom) have parameters named 'from',
    which is a Python reserved keyword. The LangchainProvider must substitute
    these names before building function signatures and reinstate them when
    executing the tool.
    """

    def _make_tool_with_params(self, properties: dict, required: list | None = None):
        """Helper: create a mock Tool whose input_parameters use the given properties."""
        return Tool(
            name="Test Tool",
            slug="TEST_TOOL",
            description="A tool for testing reserved keyword handling",
            input_parameters={
                "type": "object",
                "title": "TestToolRequest",
                "properties": properties,
                "required": required or [],
            },
            output_parameters={},
            available_versions=["12012025_00"],
            version="12012025_00",
            scopes=[],
            toolkit=tool_list_response.ItemToolkit(name="Test", slug="test", logo=""),
            deprecated=tool_list_response.ItemDeprecated(
                available_versions=["12012025_00"],
                displayName="Test Tool",
                version="12012025_00",
                toolkit=tool_list_response.ItemDeprecatedToolkit(logo=""),
                is_deprecated=False,
            ),
            is_deprecated=False,
            no_auth=False,
            tags=[],
        )

    def test_wrap_tool_with_from_parameter(self):
        """PLEN-1671: 'from' parameter must not raise ValueError."""
        from composio_langchain import LangchainProvider

        provider = LangchainProvider()
        tool = self._make_tool_with_params(
            properties={
                "from": {
                    "type": "string",
                    "description": "Starting point for listing",
                },
                "limit": {
                    "type": "integer",
                    "description": "Max results",
                    "default": 20,
                },
            },
        )

        captured = {}

        def mock_execute(slug, arguments):
            captured.update(arguments)
            return {"data": {}, "error": None, "successful": True}

        # Must not raise ValueError: 'from' is not a valid parameter name
        wrapped = provider.wrap_tool(tool, mock_execute)

        assert wrapped.name == "TEST_TOOL"

        # Invoke the tool and verify 'from' is reinstated in the arguments
        wrapped.run({"from_rs": "2024-01-01", "limit": 10})
        assert captured == {"from": "2024-01-01", "limit": 10}

    def test_wrap_tool_with_multiple_reserved_keywords(self):
        """All Python reserved keywords used as parameter names must be handled."""
        from composio_langchain import LangchainProvider

        provider = LangchainProvider()
        tool = self._make_tool_with_params(
            properties={
                "from": {
                    "type": "string",
                    "description": "Start date",
                },
                "for": {
                    "type": "string",
                    "description": "Recipient",
                },
                "import": {
                    "type": "string",
                    "description": "Import source",
                },
                "class": {
                    "type": "string",
                    "description": "CSS class",
                },
                "async": {
                    "type": "boolean",
                    "description": "Async flag",
                    "default": False,
                },
                "normal_param": {
                    "type": "string",
                    "description": "A normal parameter",
                },
            },
        )

        captured = {}

        def mock_execute(slug, arguments):
            captured.update(arguments)
            return {"data": {}, "error": None, "successful": True}

        wrapped = provider.wrap_tool(tool, mock_execute)
        assert wrapped.name == "TEST_TOOL"

        # Invoke with renamed parameters and verify originals are reinstated
        wrapped.run(
            {
                "from_rs": "2024-01-01",
                "for_rs": "user@example.com",
                "import_rs": "csv",
                "class_rs": "primary",
                "async_rs": True,
                "normal_param": "hello",
            }
        )
        assert captured == {
            "from": "2024-01-01",
            "for": "user@example.com",
            "import": "csv",
            "class": "primary",
            "async": True,
            "normal_param": "hello",
        }

    def test_wrap_tool_with_required_reserved_keyword_param(self):
        """Reserved keywords that are also required params must work."""
        from composio_langchain import LangchainProvider

        provider = LangchainProvider()
        tool = self._make_tool_with_params(
            properties={
                "from": {
                    "type": "string",
                    "description": "Required start date",
                },
            },
            required=["from"],
        )

        captured = {}

        def mock_execute(slug, arguments):
            captured.update(arguments)
            return {"data": {}, "error": None, "successful": True}

        wrapped = provider.wrap_tool(tool, mock_execute)
        wrapped.run({"from_rs": "2024-01-01"})
        assert captured == {"from": "2024-01-01"}


@pytest.mark.skipif(
    importlib.util.find_spec("composio_langchain") is None,
    reason="LangChain provider package is not installed",
)
class TestLangchainFreeFormObjectArguments:
    """Regression for issue #4064 at the Python provider boundary.

    `LangchainProvider.wrap_tool` builds its `args_schema` from
    `json_schema_to_model` and re-reads each argument with `getattr`, so a
    property-less object that validates but drops its content never reaches
    execution.
    """

    def _make_tool(self, properties: dict):
        return Tool(
            name="Metabase Create Card",
            slug="METABASE_POST_API_CARD",
            description="A tool with a free-form object argument",
            input_parameters={
                "type": "object",
                "title": "MetabaseCreateCardRequest",
                "properties": properties,
                "required": list(properties),
            },
            output_parameters={},
            available_versions=["12012025_00"],
            version="12012025_00",
            scopes=[],
            toolkit=tool_list_response.ItemToolkit(
                name="Metabase", slug="metabase", logo=""
            ),
            deprecated=tool_list_response.ItemDeprecated(
                available_versions=["12012025_00"],
                displayName="Metabase Create Card",
                version="12012025_00",
                toolkit=tool_list_response.ItemDeprecatedToolkit(logo=""),
                is_deprecated=False,
            ),
            is_deprecated=False,
            no_auth=False,
            tags=[],
        )

    def test_free_form_object_reaches_execution_intact(self):
        from composio_langchain import LangchainProvider

        case = find_case("nested-free-form-object")
        payload = case.instances[0].input

        captured = {}

        def mock_execute(slug, arguments):
            captured.update(arguments)
            return {"data": {}, "error": None, "successful": True}

        wrapped = LangchainProvider().wrap_tool(
            self._make_tool(case.schema_["properties"]), mock_execute
        )
        wrapped.run(payload)

        assert captured == payload

    def test_unknown_keys_are_still_rejected_before_execution(self):
        from composio_langchain import LangchainProvider

        executed = []

        def mock_execute(slug, arguments):
            executed.append(arguments)
            return {"data": {}, "error": None, "successful": True}

        wrapped = LangchainProvider().wrap_tool(
            self._make_tool({"name": {"type": "string"}}), mock_execute
        )

        with pytest.raises(ValidationError):
            wrapped.args_schema.model_validate({"name": "a", "typo": 1})
        assert executed == []


class TestProviderEdgeCases:
    """Test edge cases and error handling for providers."""

    def test_execute_tool_with_none_parameters(self):
        """Test that execute_tool works when optional parameters are None."""
        mock_client = mock_http_client()
        from composio.core.provider._openai import OpenAIProvider

        provider = OpenAIProvider()

        Tools(
            client=mock_client,
            provider=provider,
            toolkit_versions={"github": "12012025_00"},
        )

        github_tool = create_mock_tool("GITHUB_STAR_REPO", "github", "12012025_00")
        mock_client.tools.retrieve.return_value = github_tool

        mock_execute_response = Mock()
        mock_execute_response.model_dump.return_value = {
            "data": {"success": True},
            "error": None,
            "successful": True,
        }
        mock_client.tools.execute.return_value = mock_execute_response

        result = provider.execute_tool(
            slug="GITHUB_STAR_REPO",
            arguments={"repo": "composio/composio"},
            modifiers=None,
            user_id=None,
        )

        assert result["successful"] is True

    def test_execute_tool_with_multiple_toolkit_versions(self):
        """Test execute_tool with multiple configured toolkit versions."""
        mock_client = mock_http_client()
        from composio.core.provider._openai import OpenAIProvider

        provider = OpenAIProvider()

        toolkit_versions = {
            "github": "12012025_00",
            "slack": "12012025_01",
            "notion": "12012025_02",
        }

        Tools(
            client=mock_client,
            provider=provider,
            toolkit_versions=toolkit_versions,
        )

        # Test each toolkit uses its configured version
        for toolkit, version in toolkit_versions.items():
            tool = create_mock_tool(f"{toolkit.upper()}_TEST", toolkit, version)
            mock_client.tools.retrieve.return_value = tool

            mock_execute_response = Mock()
            mock_execute_response.model_dump.return_value = {
                "data": {"success": True},
                "error": None,
                "successful": True,
            }
            mock_client.tools.execute.return_value = mock_execute_response

            result = provider.execute_tool(
                slug=f"{toolkit.upper()}_TEST",
                arguments={"test": "data"},
            )

            assert result["successful"] is True

            call_args = mock_client.tools.execute.call_args
            assert call_args.kwargs["version"] == version


class TestProviderIntegration:
    """Integration tests for provider functionality."""

    def test_provider_workflow_non_agentic(self):
        """Test complete workflow with non-agentic provider."""
        mock_client = mock_http_client()
        from composio.core.provider._openai import OpenAIProvider

        provider = OpenAIProvider()

        # Initialize Tools
        tools = Tools(
            client=mock_client,
            provider=provider,
            toolkit_versions={"github": "12012025_00"},
        )

        # Verify provider has execute_tool
        assert hasattr(provider, "execute_tool")

        # Mock tool and response
        github_tool = create_mock_tool("GITHUB_STAR_REPO", "github", "12012025_00")
        mock_client.tools.retrieve.return_value = github_tool

        mock_list_response = Mock()
        mock_list_response.items = [github_tool]
        mock_client.tools.list.return_value = mock_list_response

        mock_execute_response = Mock()
        mock_execute_response.model_dump.return_value = {
            "data": {"starred": True},
            "error": None,
            "successful": True,
        }
        mock_client.tools.execute.return_value = mock_execute_response

        # Get wrapped tools
        wrapped_tools = tools.get(user_id="test-user", slug="GITHUB_STAR_REPO")

        # Verify wrapped tools are in OpenAI format
        assert len(wrapped_tools) == 1
        wrapped_tool = wrapped_tools[0]
        assert wrapped_tool["type"] == "function"
        assert wrapped_tool["function"]["name"] == "GITHUB_STAR_REPO"

        # Execute tool directly via provider
        result = provider.execute_tool(
            slug="GITHUB_STAR_REPO",
            arguments={"repo": "composio/composio"},
            user_id="test-user",
        )

        assert result["successful"] is True
        assert result["data"]["starred"] is True

    def test_provider_workflow_agentic(self):
        """Test complete workflow with agentic provider."""
        mock_client = mock_http_client()

        class TestAgenticProvider(AgenticProvider, name="test_agentic"):
            def wrap_tool(self, tool, execute_tool):
                return {
                    "name": tool.slug,
                    "description": tool.description,
                    "parameters": tool.input_parameters,
                    "executor": execute_tool,
                }

            def wrap_tools(self, tools, execute_tool):
                return [self.wrap_tool(tool, execute_tool) for tool in tools]

        provider = TestAgenticProvider()

        # Initialize Tools
        tools = Tools(
            client=mock_client,
            provider=provider,
            toolkit_versions={"github": "12012025_00"},
        )

        # Verify provider has execute_tool
        assert hasattr(provider, "execute_tool")

        # Mock tool and response
        github_tool = create_mock_tool("GITHUB_STAR_REPO", "github", "12012025_00")
        mock_client.tools.retrieve.return_value = github_tool

        mock_list_response = Mock()
        mock_list_response.items = [github_tool]
        mock_client.tools.list.return_value = mock_list_response

        mock_execute_response = Mock()
        mock_execute_response.model_dump.return_value = {
            "data": {"starred": True},
            "error": None,
            "successful": True,
        }
        mock_client.tools.execute.return_value = mock_execute_response

        # Get wrapped tools
        wrapped_tools = tools.get(user_id="test-user", slug="GITHUB_STAR_REPO")

        # Verify wrapped tools have executor
        assert len(wrapped_tools) == 1
        wrapped_tool = wrapped_tools[0]
        assert "executor" in wrapped_tool
        assert callable(wrapped_tool["executor"])

        # Execute via wrapped tool executor
        result = wrapped_tool["executor"](
            slug="GITHUB_STAR_REPO",
            arguments={"repo": "composio/composio"},
        )

        assert result["successful"] is True
        assert result["data"]["starred"] is True

        # Also test direct execution via provider
        result2 = provider.execute_tool(
            slug="GITHUB_STAR_REPO",
            arguments={"repo": "composio/composio"},
            user_id="test-user",
        )

        assert result2["successful"] is True
        assert result2["data"]["starred"] is True


class TestAgenticSkipDefaultsParity:
    """Default profiles preserve optionality through native tool invocation.

    LangChain/Graph run in the shared unit job; Autogen has an isolated CI
    environment. Each installed provider must publish and deliver the selected
    profile without turning an optional source property into a required field.
    """

    def _make_tool_with_default(self):
        return Tool(
            name="Test Tool",
            slug="TEST_TOOL",
            description="A tool with a defaulted optional param",
            input_parameters={
                "type": "object",
                "title": "TestToolRequest",
                "properties": {
                    "limit": {
                        "type": "integer",
                        "description": "Max results",
                        "default": 5,
                    },
                },
                "required": [],
            },
            output_parameters={},
            available_versions=["12012025_00"],
            version="12012025_00",
            scopes=[],
            toolkit=tool_list_response.ItemToolkit(name="Test", slug="test", logo=""),
            deprecated=tool_list_response.ItemDeprecated(
                available_versions=["12012025_00"],
                displayName="Test Tool",
                version="12012025_00",
                toolkit=tool_list_response.ItemDeprecatedToolkit(logo=""),
                is_deprecated=False,
            ),
            is_deprecated=False,
            no_auth=False,
            tags=[],
        )

    def _provider(self, name, schema_config=None):
        module = pytest.importorskip(f"composio_{name}")
        provider_cls = getattr(module, f"{name.capitalize()}Provider")
        return (
            provider_cls(schema_config=schema_config)
            if schema_config
            else provider_cls()
        )

    def _wrap_default_tool(self, name, schema_config=None):
        received = []

        def execute(slug, arguments):
            received.append((slug, arguments))
            return {"successful": True, "data": arguments, "error": None}

        provider = self._provider(name, schema_config)
        return provider.wrap_tool(self._make_tool_with_default(), execute), received

    @pytest.mark.parametrize("name", ["langchain", "langgraph"])
    def test_skip_defaults_signature_matches_args_schema(self, name):
        wrapped, received = self._wrap_default_tool(name, {"skip_defaults": True})

        assert not wrapped.args_schema.model_fields["limit"].is_required()
        declaration = wrapped.args_schema.model_json_schema()
        assert "default" not in declaration["properties"]["limit"]
        assert "limit" not in declaration.get("required", [])
        wrapped.invoke({})
        assert received == [("TEST_TOOL", {})]

    @pytest.mark.parametrize("name", ["langchain", "langgraph"])
    def test_default_preserved_without_skip_defaults(self, name):
        wrapped, received = self._wrap_default_tool(name)

        assert not wrapped.args_schema.model_fields["limit"].is_required()
        declaration = wrapped.args_schema.model_json_schema()
        assert declaration["properties"]["limit"]["default"] == 5
        assert "limit" not in declaration.get("required", [])
        wrapped.invoke({})
        assert received == [("TEST_TOOL", {"limit": 5})]

    def test_autogen_signature_honors_skip_defaults(self):
        import asyncio

        wrapped, received = self._wrap_default_tool("autogen", {"skip_defaults": True})
        from autogen_core import CancellationToken

        declaration = wrapped.schema["parameters"]
        assert "default" not in declaration["properties"]["limit"]
        assert "limit" not in declaration.get("required", [])
        asyncio.run(wrapped.run_json({}, CancellationToken()))
        assert received == [("TEST_TOOL", {})]

    def test_autogen_signature_preserves_default(self):
        import asyncio

        wrapped, received = self._wrap_default_tool("autogen")
        from autogen_core import CancellationToken

        declaration = wrapped.schema["parameters"]
        assert declaration["properties"]["limit"]["default"] == 5
        assert "limit" not in declaration.get("required", [])
        asyncio.run(wrapped.run_json({}, CancellationToken()))
        assert received == [("TEST_TOOL", {"limit": 5})]


def test_async_openai_handle_tool_calls_dispatches_to_the_selected_user():
    import asyncio
    import json

    import httpx

    from composio import AsyncComposio
    from composio.core.provider._openai import OpenAIProvider

    slug = "GITHUB_STAR_REPO"
    tool = create_mock_tool(slug, "github")
    request_bodies = []

    def respond(request):
        if request.method == "GET":
            assert request.url.path.endswith(f"/tools/{slug}")
            return httpx.Response(200, json=tool.model_dump(mode="json"))
        assert request.url.path.endswith(f"/tools/execute/{slug}")
        request_bodies.append(json.loads(request.content))
        return httpx.Response(200, json={"successful": True, "data": {}, "error": None})

    async def scenario():
        async with AsyncComposio(
            api_key="test",
            provider=OpenAIProvider(),
            base_url="https://backend.invalid",
            allow_tracking=False,
            http_client=httpx.AsyncClient(transport=httpx.MockTransport(respond)),
        ) as sdk:
            assert isinstance(sdk.provider, OpenAIProvider)
            function = SimpleNamespace(name=slug, arguments='{"repo":"test"}')
            message = SimpleNamespace(tool_calls=[SimpleNamespace(function=function)])
            completion = Mock(choices=[SimpleNamespace(message=message)])
            output = await sdk.provider.ahandle_tool_calls(
                user_id="user-1", response=completion
            )
            assert [result["successful"] for result in output] == [True]

    asyncio.run(scenario())
    assert len(request_bodies) == 1
    assert request_bodies[0]["user_id"] == "user-1"
    assert request_bodies[0]["arguments"] == {"repo": "test"}
