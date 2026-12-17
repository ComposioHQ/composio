"""Test ToolRouter functionality."""

import json
import logging
import os
import traceback
import typing as t
import warnings
from copy import deepcopy
from unittest.mock import MagicMock, patch

import httpx
import pytest
from composio_client import (
    Auth,
    AutoAuth,
    ConflictError,
    NoAuth,
    ProjectAuth,
    Scope,
    UserAuth,
    omit,
)
from composio_client import ComposioError as ClientComposioError
from composio_client.types.tool_router.session_execute_response import (
    SessionExecuteResponse,
)
from composio_client.types.tool_router.session_search_response import (
    SessionSearchResponse,
)
from pydantic import BaseModel, Field

from composio.client import HttpClient
from composio.core.models.experimental import ExperimentalAPI
from composio.core.models.session_context import SessionContextImpl
from composio.core.models.tool_router import (
    SESSION_PRESET_DIRECT_TOOLS,
    ToolkitConnectionsDetails,
    ToolkitConnectionState,
    ToolRouter,
    ToolRouterExperimentalConfig,
    ToolRouterManageConnectionsConfig,
    ToolRouterMCPServerConfig,
    ToolRouterMCPServerType,
    ToolRouterSessionExperimental,
    ToolRouterToolkitsDisableConfig,
    ToolRouterToolkitsEnableConfig,
)
from composio.core.models.tool_router_session import (
    DIRECT_CUSTOM_TOOL_DESCRIPTION_PREFIX,
    ToolRouterHook,
    ToolRouterSession,
    ToolRouterSessionExecuteResponse,
    ToolRouterSessionMetaToolSlug,
    ToolRouterSessionWithMcp,
)
from composio.core.provider import get_execution_target
from composio.exceptions import (
    ComposioDeprecationWarning,
    InvalidParams,
    MCPDestinationError,
    SessionConfigConflictError,
    ToolInputRequiredError,
    ValidationError,
)
from tests.conftest import mock_http_client

experimental_api = ExperimentalAPI()


class GrepInput(BaseModel):
    pattern: str = Field(description="Pattern to search for")


@pytest.fixture
def mock_client():
    """Create a mock HTTP client."""
    client = mock_http_client(MagicMock)
    client.sdk_auth = ProjectAuth("test-api-key")
    client.scope = None
    client.base_url = httpx.URL("https://backend.composio.dev")
    client.default_headers = {}

    # Mock session responses
    mock_session_response = MagicMock()
    mock_session_response.session_id = "session_123"
    mock_session_response.config_version = 7
    mock_session_response.mcp = MagicMock()
    mock_session_response.mcp.type = "http"
    mock_session_response.mcp.url = (
        "https://backend.composio.dev/api/v3/tool_router/session/session_123"
    )
    mock_session_response.tool_router_tools = [
        "GMAIL_FETCH_EMAILS",
        "SLACK_SEND_MESSAGE",
        "GITHUB_CREATE_ISSUE",
    ]
    mock_session_response.config = MagicMock()
    mock_session_response.config.user_id = "user_123"
    mock_session_response.config.preload = MagicMock()
    mock_session_response.config.preload.tools = []
    mock_session_response.experimental = None  # Default to None

    client.tool_router.session.create.return_value = mock_session_response
    client.tool_router.session.retrieve.return_value = mock_session_response
    client.tool_router.session.attach.return_value = mock_session_response
    client.tool_router.session.search.return_value = (
        SessionSearchResponse.model_validate(_search_json())
    )

    # Mock link response
    mock_link_response = MagicMock()
    mock_link_response.connected_account_id = "conn_456"
    mock_link_response.redirect_url = "https://composio.dev/auth/redirect"
    client.tool_router.session.link.return_value = mock_link_response

    # Mock toolkits response
    mock_toolkit_item_active = MagicMock()
    mock_toolkit_item_active.slug = "gmail"
    mock_toolkit_item_active.name = "Gmail"
    mock_toolkit_item_active.meta.logo = "https://example.com/gmail-logo.png"
    mock_toolkit_item_active.is_no_auth = False
    mock_toolkit_item_active.connected_account = MagicMock()
    mock_toolkit_item_active.connected_account.id = "conn_123"
    mock_toolkit_item_active.connected_account.status = "ACTIVE"
    mock_toolkit_item_active.connected_account.auth_config = MagicMock()
    mock_toolkit_item_active.connected_account.auth_config.id = "auth_config_123"
    mock_toolkit_item_active.connected_account.auth_config.auth_scheme = "OAUTH2"
    mock_toolkit_item_active.connected_account.auth_config.is_composio_managed = True

    mock_toolkit_item_inactive = MagicMock()
    mock_toolkit_item_inactive.slug = "github"
    mock_toolkit_item_inactive.name = "GitHub"
    mock_toolkit_item_inactive.meta.logo = "https://example.com/github-logo.png"
    mock_toolkit_item_inactive.is_no_auth = False
    mock_toolkit_item_inactive.connected_account = None

    mock_toolkits_response = MagicMock()
    mock_toolkits_response.items = [
        mock_toolkit_item_active,
        mock_toolkit_item_inactive,
    ]
    mock_toolkits_response.next_cursor = "cursor_789"
    mock_toolkits_response.total_pages = 2
    client.tool_router.session.toolkits.return_value = mock_toolkits_response

    return client


@pytest.fixture
def mock_provider():
    """Create a mock provider."""
    provider = MagicMock()
    return provider


@pytest.fixture
def tool_router(mock_client, mock_provider):
    """Create a ToolRouter instance with mocked client."""
    return ToolRouter(client=mock_client, provider=mock_provider)


class TestToolRouter:
    """Test cases for ToolRouter class."""

    def test_constructor(self, tool_router, mock_client, mock_provider):
        """Test that ToolRouter initializes correctly."""
        assert tool_router._client == mock_client
        assert tool_router._provider == mock_provider

    def test_session_list_config_history(self, tool_router, mock_client):
        """``session.list_config_history`` passes the session id and pagination."""
        session = tool_router.create(user_id="user_123")
        mock_client.tool_router.session.config_history.return_value = "history"

        assert session.list_config_history() == "history"
        mock_client.tool_router.session.config_history.assert_called_once_with(
            session_id="session_123"
        )

        mock_client.tool_router.session.config_history.reset_mock()
        session.list_config_history(limit=10, cursor="c1")
        mock_client.tool_router.session.config_history.assert_called_once_with(
            session_id="session_123", limit=10, cursor="c1"
        )

    def test_create_basic_session(self, tool_router, mock_client):
        """Test creating a basic session with minimal configuration."""
        session = tool_router.create(user_id="user_123")

        # Verify session properties
        assert session.session_id == "session_123"
        assert session.mcp.type == ToolRouterMCPServerType.HTTP
        assert (
            session.mcp.url
            == "https://backend.composio.dev/api/v3/tool_router/session/session_123"
        )
        assert session.mcp.headers == {"x-api-key": "test-api-key"}
        assert callable(session.tools)
        assert callable(session.authorize)
        assert callable(session.toolkits)

        # Verify API was called
        mock_client.tool_router.session.create.assert_called_once()

    @pytest.mark.parametrize(
        ("proxy_execute", "expected"),
        [
            ({"enable": True}, {"enable": True}),
            ({"enable": False}, {"enable": False}),
            (True, {"enable": True}),
            (False, {"enable": False}),
        ],
    )
    def test_create_sends_proxy_execute_block(
        self, tool_router, mock_client, proxy_execute, expected
    ):
        tool_router.create(user_id="user_123", proxy_execute=proxy_execute)
        kwargs = mock_client.tool_router.session.create.call_args.kwargs
        assert kwargs["proxy_execute"] == expected

    def test_create_omits_proxy_execute_by_default(self, tool_router, mock_client):
        tool_router.create(user_id="user_123")
        kwargs = mock_client.tool_router.session.create.call_args.kwargs
        assert "proxy_execute" not in kwargs

    def test_create_with_instant_policy(self, tool_router, mock_client):
        policy = {"toolkits": {"enable": ["exa"]}, "return_instant_charge": True}
        tool_router.create(user_id="user_123", instant=policy)
        kwargs = mock_client.tool_router.session.create.call_args.kwargs
        assert kwargs["instant"] == policy

        mock_client.tool_router.session.create.reset_mock()
        tool_router.create(user_id="user_123")
        assert "instant" not in mock_client.tool_router.session.create.call_args.kwargs
        assert (
            "extra_body" not in mock_client.tool_router.session.create.call_args.kwargs
        )

        tool_router.create(user_id="user_123", instant=False)
        assert (
            mock_client.tool_router.session.create.call_args.kwargs["instant"] is False
        )

    def test_create_session_default_returns_base_session(self, tool_router):
        """Default create() (mcp omitted) returns the base ToolRouterSession.

        MCP is opt-in: the type must NOT be the mcp-surfacing subclass.
        """
        session = tool_router.create(user_id="user_123")

        assert type(session) is ToolRouterSession
        assert not isinstance(session, ToolRouterSessionWithMcp)

    def test_create_session_with_mcp_true_returns_with_mcp(self, tool_router):
        """create(..., mcp=True) returns ToolRouterSessionWithMcp with mcp surfaced."""
        session = tool_router.create(user_id="user_123", mcp=True)

        assert isinstance(session, ToolRouterSessionWithMcp)
        # The MCP endpoint is populated on the runtime object either way.
        assert session.mcp.type == ToolRouterMCPServerType.HTTP
        assert (
            session.mcp.url
            == "https://backend.composio.dev/api/v3/tool_router/session/session_123"
        )

    def test_use_session_default_returns_base_session(self, tool_router):
        """Default use() (mcp omitted) returns the base ToolRouterSession."""
        session = tool_router.use("session_123")

        assert type(session) is ToolRouterSession
        assert not isinstance(session, ToolRouterSessionWithMcp)

    def test_use_session_with_mcp_true_returns_with_mcp(self, tool_router):
        """use(..., mcp=True) returns ToolRouterSessionWithMcp."""
        session = tool_router.use("session_123", mcp=True)

        assert isinstance(session, ToolRouterSessionWithMcp)
        assert (
            session.mcp.url
            == "https://backend.composio.dev/api/v3/tool_router/session/session_123"
        )

    def test_delete_session_by_id(self, tool_router, mock_client):
        """delete() removes a session by ID."""
        mock_client.tool_router.session.delete.return_value = MagicMock(
            session_id="session_123", deleted=True
        )

        result = tool_router.delete("session_123")

        mock_client.tool_router.session.delete.assert_called_once_with("session_123")
        assert result == {
            "session_id": "session_123",
            "deleted": True,
        }

    def test_delete_session_by_id_rejects_unconfirmed_response(
        self, tool_router, mock_client
    ):
        """delete() raises when the response does not confirm the deletion."""
        mock_client.tool_router.session.delete.return_value = MagicMock(
            session_id="session_123", deleted=False
        )

        with pytest.raises(ValidationError):
            tool_router.delete("session_123")

    def test_delete_session_by_id_calls_http_endpoint(self):
        """delete() sends one DELETE with the session ID URL-encoded."""
        requests: t.List[httpx.Request] = []

        def handler(request: httpx.Request) -> httpx.Response:
            requests.append(request)
            return httpx.Response(
                200,
                json={
                    "session_id": "session/with spaces",
                    "deleted": True,
                },
            )

        client = HttpClient(
            provider="test",
            auth=ProjectAuth("sk-test"),
            base_url="https://backend.invalid",
            http_client=httpx.Client(transport=httpx.MockTransport(handler)),
        )
        tool_router = ToolRouter(client=client, provider=MagicMock())

        result = tool_router.delete("session/with spaces")

        assert result == {
            "session_id": "session/with spaces",
            "deleted": True,
        }
        assert len(requests) == 1
        assert requests[0].method == "DELETE"
        assert (
            str(requests[0].url)
            == "https://backend.invalid/api/v3.1/tool_router/session/session%2Fwith%20spaces"
        )

    def test_create_session_with_toolkits_list(self, tool_router, mock_client):
        """Test creating a session with toolkits as a list."""
        session = tool_router.create(user_id="user_123", toolkits=["github", "slack"])

        assert session.session_id == "session_123"

        # Verify the API was called with correct parameters
        call_args = mock_client.tool_router.session.create.call_args
        assert call_args is not None
        kwargs = call_args.kwargs
        assert "toolkits" in kwargs
        assert kwargs["toolkits"] == {"enable": ["github", "slack"]}

    def test_create_session_with_disable_toolkits(self, tool_router, mock_client):
        """Test creating a session with disable toolkits."""
        session = tool_router.create(
            user_id="user_123", toolkits={"disable": ["linear", "notion"]}
        )

        assert session.session_id == "session_123"

        # Verify the API was called with correct parameters
        call_args = mock_client.tool_router.session.create.call_args
        kwargs = call_args.kwargs
        assert kwargs["toolkits"] == {"disable": ["linear", "notion"]}

    def test_create_session_with_tools_config(self, tool_router, mock_client):
        """Test creating a session with per-toolkit tool configuration."""
        session = tool_router.create(
            user_id="user_123",
            tools={
                "gmail": ["GMAIL_SEND_EMAIL", "GMAIL_SEARCH"],
                "github": {"enable": ["GITHUB_CREATE_ISSUE"]},
            },
        )

        assert session.session_id == "session_123"

        # Verify the API was called with tools config
        call_args = mock_client.tool_router.session.create.call_args
        kwargs = call_args.kwargs
        assert "tools" in kwargs
        assert "gmail" in kwargs["tools"]
        assert kwargs["tools"]["gmail"] == {
            "enable": ["GMAIL_SEND_EMAIL", "GMAIL_SEARCH"]
        }
        assert kwargs["tools"]["github"] == {"enable": ["GITHUB_CREATE_ISSUE"]}

    def test_create_session_with_global_tags(self, tool_router, mock_client):
        """Test creating a session with global tag filtering (array format)."""
        session = tool_router.create(
            user_id="user_123", tags=["readOnlyHint", "idempotentHint"]
        )

        assert session.session_id == "session_123"

        # Verify the API was called with tags transformed to enable format
        call_args = mock_client.tool_router.session.create.call_args
        kwargs = call_args.kwargs
        assert "tags" in kwargs
        assert kwargs["tags"] == {"enable": ["readOnlyHint", "idempotentHint"]}

    def test_create_session_with_global_tags_object_enable(
        self, tool_router, mock_client
    ):
        """Test creating a session with global tags using object format with enable."""
        session = tool_router.create(
            user_id="user_123", tags={"enable": ["readOnlyHint", "idempotentHint"]}
        )

        assert session.session_id == "session_123"

        call_args = mock_client.tool_router.session.create.call_args
        kwargs = call_args.kwargs
        assert "tags" in kwargs
        assert kwargs["tags"] == {"enable": ["readOnlyHint", "idempotentHint"]}

    def test_create_session_with_global_tags_object_disable(
        self, tool_router, mock_client
    ):
        """Test creating a session with global tags using object format with disable."""
        session = tool_router.create(
            user_id="user_123", tags={"disable": ["destructiveHint"]}
        )

        assert session.session_id == "session_123"

        call_args = mock_client.tool_router.session.create.call_args
        kwargs = call_args.kwargs
        assert "tags" in kwargs
        assert kwargs["tags"] == {"disable": ["destructiveHint"]}

    def test_create_session_with_global_tags_object_both(
        self, tool_router, mock_client
    ):
        """Test creating a session with global tags using object format with both enable and disable."""
        session = tool_router.create(
            user_id="user_123",
            tags={
                "enable": ["readOnlyHint", "idempotentHint"],
                "disable": ["destructiveHint"],
            },
        )

        assert session.session_id == "session_123"

        call_args = mock_client.tool_router.session.create.call_args
        kwargs = call_args.kwargs
        assert "tags" in kwargs
        assert kwargs["tags"] == {
            "enable": ["readOnlyHint", "idempotentHint"],
            "disable": ["destructiveHint"],
        }

    def test_create_session_with_toolkit_specific_tags(self, tool_router, mock_client):
        """Test creating a session with per-toolkit tag filtering (array format)."""
        session = tool_router.create(
            user_id="user_123",
            tools={
                "gmail": {"tags": ["readOnlyHint"]},
                "github": {"tags": ["readOnlyHint", "idempotentHint"]},
            },
        )

        assert session.session_id == "session_123"

        call_args = mock_client.tool_router.session.create.call_args
        kwargs = call_args.kwargs
        assert "tools" in kwargs
        assert kwargs["tools"]["gmail"] == {"tags": {"enable": ["readOnlyHint"]}}
        assert kwargs["tools"]["github"] == {
            "tags": {"enable": ["readOnlyHint", "idempotentHint"]}
        }

    def test_create_session_with_toolkit_specific_tags_object_enable(
        self, tool_router, mock_client
    ):
        """Test creating a session with per-toolkit tags using object format with enable."""
        session = tool_router.create(
            user_id="user_123",
            tools={
                "gmail": {"tags": {"enable": ["readOnlyHint", "idempotentHint"]}},
            },
        )

        assert session.session_id == "session_123"

        call_args = mock_client.tool_router.session.create.call_args
        kwargs = call_args.kwargs
        assert "tools" in kwargs
        assert kwargs["tools"]["gmail"] == {
            "tags": {"enable": ["readOnlyHint", "idempotentHint"]}
        }

    def test_create_session_with_toolkit_specific_tags_object_disable(
        self, tool_router, mock_client
    ):
        """Test creating a session with per-toolkit tags using object format with disable."""
        session = tool_router.create(
            user_id="user_123",
            tools={
                "gmail": {"tags": {"disable": ["destructiveHint"]}},
            },
        )

        assert session.session_id == "session_123"

        call_args = mock_client.tool_router.session.create.call_args
        kwargs = call_args.kwargs
        assert "tools" in kwargs
        assert kwargs["tools"]["gmail"] == {"tags": {"disable": ["destructiveHint"]}}

    def test_create_session_with_toolkit_specific_tags_object_both(
        self, tool_router, mock_client
    ):
        """Test creating a session with per-toolkit tags using object format with both enable and disable."""
        session = tool_router.create(
            user_id="user_123",
            tools={
                "gmail": {
                    "tags": {
                        "enable": ["readOnlyHint", "idempotentHint"],
                        "disable": ["destructiveHint"],
                    }
                },
            },
        )

        assert session.session_id == "session_123"

        call_args = mock_client.tool_router.session.create.call_args
        kwargs = call_args.kwargs
        assert "tools" in kwargs
        assert kwargs["tools"]["gmail"] == {
            "tags": {
                "enable": ["readOnlyHint", "idempotentHint"],
                "disable": ["destructiveHint"],
            }
        }

    def test_create_session_with_open_world_hint_tag(self, tool_router, mock_client):
        """Test creating a session with openWorldHint tag."""
        session = tool_router.create(
            user_id="user_123",
            tags=["openWorldHint", "readOnlyHint"],
        )

        assert session.session_id == "session_123"

        call_args = mock_client.tool_router.session.create.call_args
        kwargs = call_args.kwargs
        assert "tags" in kwargs
        assert kwargs["tags"] == {"enable": ["openWorldHint", "readOnlyHint"]}

    def test_create_session_with_mixed_tools_config(self, tool_router, mock_client):
        """Test creating a session with mixed tool configuration (enable, disable, tags)."""
        session = tool_router.create(
            user_id="user_123",
            tools={
                "gmail": ["GMAIL_SEND_EMAIL"],  # List shorthand
                "slack": {"disable": ["SLACK_DELETE_MESSAGE"]},
                "github": {"tags": ["readOnlyHint"]},
            },
        )

        assert session.session_id == "session_123"

        call_args = mock_client.tool_router.session.create.call_args
        kwargs = call_args.kwargs
        assert kwargs["tools"]["gmail"] == {"enable": ["GMAIL_SEND_EMAIL"]}
        assert kwargs["tools"]["slack"] == {"disable": ["SLACK_DELETE_MESSAGE"]}
        assert kwargs["tools"]["github"] == {"tags": {"enable": ["readOnlyHint"]}}

    def test_create_session_with_global_and_toolkit_tags(
        self, tool_router, mock_client
    ):
        """Test creating a session with both global tags and toolkit-specific tags."""
        session = tool_router.create(
            user_id="user_123",
            tags=["readOnlyHint"],  # Global tags
            tools={
                "gmail": {
                    "tags": {
                        "enable": ["idempotentHint"],
                        "disable": ["destructiveHint"],
                    }
                },
            },
        )

        assert session.session_id == "session_123"

        call_args = mock_client.tool_router.session.create.call_args
        kwargs = call_args.kwargs
        assert kwargs["tags"] == {"enable": ["readOnlyHint"]}
        assert kwargs["tools"]["gmail"] == {
            "tags": {"enable": ["idempotentHint"], "disable": ["destructiveHint"]}
        }

    def test_create_session_with_empty_tags_array(self, tool_router, mock_client):
        """Test creating a session with empty tags array."""
        session = tool_router.create(
            user_id="user_123",
            tags=[],
        )

        assert session.session_id == "session_123"

        call_args = mock_client.tool_router.session.create.call_args
        kwargs = call_args.kwargs
        assert kwargs["tags"] == {"enable": []}

    def test_create_session_with_all_tag_types(self, tool_router, mock_client):
        """Test creating a session with all available tag types."""
        session = tool_router.create(
            user_id="user_123",
            tags=[
                "readOnlyHint",
                "destructiveHint",
                "idempotentHint",
                "openWorldHint",
            ],
        )

        assert session.session_id == "session_123"

        call_args = mock_client.tool_router.session.create.call_args
        kwargs = call_args.kwargs
        assert kwargs["tags"] == {
            "enable": [
                "readOnlyHint",
                "destructiveHint",
                "idempotentHint",
                "openWorldHint",
            ]
        }

    def test_create_session_with_manage_connections_boolean(
        self, tool_router, mock_client
    ):
        """Test creating a session with manage_connections as boolean."""
        session = tool_router.create(user_id="user_123", manage_connections=True)

        assert session.session_id == "session_123"

        call_args = mock_client.tool_router.session.create.call_args
        kwargs = call_args.kwargs
        assert kwargs["manage_connections"]["enable"] is True

    def test_create_session_with_manage_connections_config(
        self, tool_router, mock_client
    ):
        """Test creating a session with manage_connections as config object."""
        session = tool_router.create(
            user_id="user_123",
            manage_connections={
                "enable": True,
                "callback_url": "https://example.com/callback",
            },
        )

        assert session.session_id == "session_123"

        call_args = mock_client.tool_router.session.create.call_args
        kwargs = call_args.kwargs
        assert kwargs["manage_connections"]["enable"] is True
        assert (
            kwargs["manage_connections"]["callback_url"]
            == "https://example.com/callback"
        )

    def test_create_session_with_wait_for_connections(self, tool_router, mock_client):
        """Test creating a session with wait_for_connections in manage_connections config."""
        session = tool_router.create(
            user_id="user_123",
            manage_connections={
                "enable": True,
                "callback_url": "https://example.com/callback",
                "wait_for_connections": True,
            },
        )

        assert session.session_id == "session_123"

        call_args = mock_client.tool_router.session.create.call_args
        kwargs = call_args.kwargs
        assert kwargs["manage_connections"]["enable"] is True
        assert (
            kwargs["manage_connections"]["callback_url"]
            == "https://example.com/callback"
        )
        assert kwargs["manage_connections"]["enable_wait_for_connections"] is True

    def test_create_session_with_auth_configs(self, tool_router, mock_client):
        """Test creating a session with auth configs."""
        session = tool_router.create(
            user_id="user_123", auth_configs={"github": "ac_xxx", "slack": "ac_yyy"}
        )

        assert session.session_id == "session_123"

        call_args = mock_client.tool_router.session.create.call_args
        kwargs = call_args.kwargs
        assert kwargs["auth_configs"] == {"github": "ac_xxx", "slack": "ac_yyy"}

    def test_create_session_with_connected_accounts(self, tool_router, mock_client):
        """Test creating a session with connected accounts."""
        session = tool_router.create(
            user_id="user_123",
            connected_accounts={"github": "ca_xxx", "slack": "ca_yyy"},
        )

        assert session.session_id == "session_123"

        call_args = mock_client.tool_router.session.create.call_args
        kwargs = call_args.kwargs
        assert kwargs["connected_accounts"] == {
            "github": ["ca_xxx"],
            "slack": ["ca_yyy"],
        }

    def test_create_session_with_sandbox_config(self, tool_router, mock_client):
        """Test creating a session with preferred sandbox configuration."""
        session = tool_router.create(
            user_id="user_123",
            sandbox={
                "enable_proxy_execution": False,
                "auto_offload_threshold": 300,
                "sandbox_size": "large",
            },
        )

        assert session.session_id == "session_123"

        call_args = mock_client.tool_router.session.create.call_args
        kwargs = call_args.kwargs
        assert "workbench" in kwargs
        assert kwargs["workbench"] == {
            "enable": True,
            "enable_proxy_execution": False,
            "auto_offload_threshold": 300,
            "sandbox_size": "large",
        }

    def test_create_session_rejects_sandbox_and_workbench(
        self, tool_router, mock_client
    ):
        """Test creating a session rejects both sandbox and workbench."""
        with pytest.raises(InvalidParams):
            tool_router.create(
                user_id="user_123",
                sandbox={"enable": True},
                workbench={"enable": True},
            )

        mock_client.tool_router.session.create.assert_not_called()

    def test_create_session_with_workbench_config(self, tool_router, mock_client):
        """Test creating a session with backwards-compatible workbench configuration."""
        session = tool_router.create(
            user_id="user_123",
            workbench={"enable_proxy_execution": False, "auto_offload_threshold": 300},
        )

        assert session.session_id == "session_123"

        call_args = mock_client.tool_router.session.create.call_args
        kwargs = call_args.kwargs
        assert "workbench" in kwargs
        assert kwargs["workbench"]["enable"] is True
        assert kwargs["workbench"]["enable_proxy_execution"] is False
        assert kwargs["workbench"]["auto_offload_threshold"] == 300

    def test_create_session_with_workbench_disabled(self, tool_router, mock_client):
        """Test creating a session with workbench entirely disabled."""
        session = tool_router.create(
            user_id="user_123",
            workbench={"enable": False},
        )

        assert session.session_id == "session_123"

        call_args = mock_client.tool_router.session.create.call_args
        kwargs = call_args.kwargs
        assert "workbench" in kwargs
        assert kwargs["workbench"]["enable"] is False

    def test_create_session_with_workbench_enabled_and_configured(
        self, tool_router, mock_client
    ):
        """Test creating a session with workbench explicitly enabled and configured."""
        session = tool_router.create(
            user_id="user_123",
            workbench={
                "enable": True,
                "enable_proxy_execution": False,
                "auto_offload_threshold": 20000,
            },
        )

        assert session.session_id == "session_123"

        call_args = mock_client.tool_router.session.create.call_args
        kwargs = call_args.kwargs
        assert "workbench" in kwargs
        assert kwargs["workbench"]["enable"] is True
        assert kwargs["workbench"]["enable_proxy_execution"] is False
        assert kwargs["workbench"]["auto_offload_threshold"] == 20000

    def test_create_session_with_workbench_sandbox_size(self, tool_router, mock_client):
        """sandbox_size is forwarded on the wire when set, omitted otherwise."""
        tool_router.create(
            user_id="user_123",
            workbench={"sandbox_size": "large"},
        )
        kwargs = mock_client.tool_router.session.create.call_args.kwargs
        assert kwargs["workbench"]["sandbox_size"] == "large"

        tool_router.create(
            user_id="user_123",
            workbench={"enable_proxy_execution": True},
        )
        kwargs = mock_client.tool_router.session.create.call_args.kwargs
        assert "sandbox_size" not in kwargs["workbench"]

    def test_create_session_with_multi_account(self, tool_router, mock_client):
        """multi_account is forwarded on the wire when set, omitted otherwise."""
        # Forwarded as-is when provided (TypedDict already uses snake_case keys).
        tool_router.create(
            user_id="user_123",
            multi_account={
                "enable": True,
                "max_accounts_per_toolkit": 3,
                "require_explicit_selection": True,
            },
        )
        kwargs = mock_client.tool_router.session.create.call_args.kwargs
        assert kwargs["multi_account"] == {
            "enable": True,
            "max_accounts_per_toolkit": 3,
            "require_explicit_selection": True,
        }

        # Omitted entirely when not provided.
        tool_router.create(user_id="user_123")
        kwargs = mock_client.tool_router.session.create.call_args.kwargs
        assert "multi_account" not in kwargs

    def test_create_session_with_preload(self, tool_router, mock_client):
        """preload is forwarded and exposed on the session."""
        mock_client.tool_router.session.create.return_value.config.preload.tools = [
            "GMAIL_FETCH_EMAILS"
        ]

        session = tool_router.create(
            user_id="user_123",
            preload={"tools": ["GMAIL_FETCH_EMAILS"]},
        )

        kwargs = mock_client.tool_router.session.create.call_args.kwargs
        assert kwargs["preload"] == {"tools": ["GMAIL_FETCH_EMAILS"]}
        assert session.preload.tools == ["GMAIL_FETCH_EMAILS"]

    def test_create_session_with_preload_all(self, tool_router, mock_client):
        """preload tools='all' is forwarded and exposed on the session."""
        mock_client.tool_router.session.create.return_value.config.preload.tools = "all"

        session = tool_router.create(
            user_id="user_123",
            preload={"tools": "all"},
        )

        kwargs = mock_client.tool_router.session.create.call_args.kwargs
        assert kwargs["preload"] == {"tools": "all"}
        assert session.preload.tools == "all"

    def test_create_session_rejects_custom_slug_in_top_level_preload(
        self, tool_router, mock_client
    ):
        @experimental_api.tool(
            slug="GREP",
            name="Grep",
            description="Search local text",
        )
        def grep(input: GrepInput, ctx):
            return {"matches": []}

        with pytest.raises(
            ValidationError,
            match="Set preload=True on the SDK custom tool",
        ):
            tool_router.create(
                user_id="user_123",
                preload={"tools": ["GREP"]},
                experimental={"local_tools": [grep]},
            )

        mock_client.tool_router.session.create.assert_not_called()

    def test_create_session_rejects_bare_string_preload_tools(
        self, tool_router, mock_client
    ):
        with pytest.raises(
            ValidationError,
            match='preload.tools must be a list of Composio tool slugs or "all"',
        ):
            tool_router.create(
                user_id="user_123",
                preload={"tools": "GMAIL_FETCH_EMAILS"},
            )

        mock_client.tool_router.session.create.assert_not_called()

    def test_create_session_with_direct_tools_preset(self, tool_router, mock_client):
        """direct_tools applies SDK-side defaults for direct tool exposure."""
        mock_client.tool_router.session.create.return_value.config.preload.tools = "all"

        session = tool_router.create(
            user_id="user_123",
            session_preset=SESSION_PRESET_DIRECT_TOOLS,
            toolkits=["github"],
        )

        kwargs = mock_client.tool_router.session.create.call_args.kwargs
        assert kwargs["toolkits"] == {"enable": ["github"]}
        assert kwargs["manage_connections"] == {"enable": False}
        assert kwargs["workbench"] == {"enable": False}
        assert kwargs["preload"] == {"tools": "all"}
        assert kwargs["search"] == {"enable": False}
        assert kwargs["execute"] == {"enable_multi_execute": False}
        assert session.preload.tools == "all"

    def test_create_session_with_direct_tools_preset_overrides(
        self, tool_router, mock_client
    ):
        """Explicit user fields override direct_tools defaults."""
        mock_client.tool_router.session.create.return_value.config.preload.tools = [
            "GITHUB_CREATE_ISSUE"
        ]

        session = tool_router.create(
            user_id="user_123",
            session_preset=SESSION_PRESET_DIRECT_TOOLS,
            toolkits=["github"],
            manage_connections=True,
            workbench={"enable": True},
            preload={"tools": ["GITHUB_CREATE_ISSUE"]},
        )

        kwargs = mock_client.tool_router.session.create.call_args.kwargs
        assert kwargs["manage_connections"] == {"enable": True}
        assert kwargs["workbench"] == {"enable": True}
        assert kwargs["preload"] == {"tools": ["GITHUB_CREATE_ISSUE"]}
        assert kwargs["search"] == {"enable": False}
        assert kwargs["execute"] == {"enable_multi_execute": False}
        assert session.preload.tools == ["GITHUB_CREATE_ISSUE"]

    def test_direct_tools_does_not_default_custom_preload_when_preload_overridden(
        self, tool_router, mock_client
    ):
        """Explicit preload config also overrides the custom-tool preload default."""

        @experimental_api.tool(
            slug="GREP",
            name="Grep",
            description="Search local text",
        )
        def grep(input: GrepInput, ctx):
            return {"matches": []}

        mock_response = mock_client.tool_router.session.create.return_value
        mock_response.config.preload.tools = ["GITHUB_CREATE_ISSUE"]
        mock_response.experimental = MagicMock()
        mock_response.experimental.assistive_prompt = None
        mock_response.experimental.custom_toolkits = []
        mock_custom_tool = MagicMock()
        mock_custom_tool.slug = "SERVER_GREP"
        mock_custom_tool.original_slug = "GREP"
        mock_custom_tool.extends_toolkit = None
        mock_response.experimental.custom_tools = [mock_custom_tool]

        tool_router.create(
            user_id="user_123",
            session_preset=SESSION_PRESET_DIRECT_TOOLS,
            toolkits=["github"],
            preload={"tools": ["GITHUB_CREATE_ISSUE"]},
            experimental={"local_tools": [grep]},
        )

        kwargs = mock_client.tool_router.session.create.call_args.kwargs
        assert kwargs["preload"] == {"tools": ["GITHUB_CREATE_ISSUE"]}
        assert "preload" not in kwargs["experimental"]["custom_tools"][0]

    def test_create_session_complex_config(self, tool_router, mock_client):
        """Test creating a session with complex configuration."""
        session = tool_router.create(
            user_id="user_123",
            toolkits=["github", "slack"],
            tools={
                "gmail": ["GMAIL_SEND_EMAIL"],
            },
            tags=["readOnlyHint", "idempotentHint"],
            manage_connections={
                "enable": True,
                "callback_url": "https://example.com/callback",
            },
            auth_configs={"github": "ac_xxx"},
            connected_accounts={"slack": "ca_yyy"},
            workbench={"enable_proxy_execution": True, "auto_offload_threshold": 600},
            multi_account={"enable": True, "max_accounts_per_toolkit": 5},
        )

        assert session.session_id == "session_123"
        assert session.mcp.type == ToolRouterMCPServerType.HTTP

        # Verify all parameters were passed correctly
        call_args = mock_client.tool_router.session.create.call_args
        kwargs = call_args.kwargs
        assert kwargs["user_id"] == "user_123"
        assert "toolkits" in kwargs
        assert "tools" in kwargs
        assert "tags" in kwargs
        assert "manage_connections" in kwargs
        assert "auth_configs" in kwargs
        assert "connected_accounts" in kwargs
        assert "workbench" in kwargs
        assert kwargs["multi_account"] == {
            "enable": True,
            "max_accounts_per_toolkit": 5,
            "require_explicit_selection": True,
        }

    def test_create_session_with_experimental_config(self, tool_router, mock_client):
        """Test creating a session with experimental configuration."""
        session = tool_router.create(
            user_id="user_123",
            experimental={
                "assistive_prompt": {
                    "user_timezone": "America/New_York",
                }
            },
        )

        assert session.session_id == "session_123"

        # Verify the API was called with experimental config transformed correctly
        call_args = mock_client.tool_router.session.create.call_args
        kwargs = call_args.kwargs
        assert "experimental" in kwargs
        assert kwargs["experimental"] == {
            "assistive_prompt_config": {
                "user_timezone": "America/New_York",
            }
        }

    def test_create_session_with_experimental_empty_config(
        self, tool_router, mock_client
    ):
        """Test creating a session with empty experimental configuration."""
        session = tool_router.create(
            user_id="user_123",
            experimental={},
        )

        assert session.session_id == "session_123"

        # Verify experimental is not included when empty
        call_args = mock_client.tool_router.session.create.call_args
        kwargs = call_args.kwargs
        assert "experimental" not in kwargs

    def test_create_session_with_experimental_no_timezone(
        self, tool_router, mock_client
    ):
        """Test creating a session with experimental config but no timezone."""
        session = tool_router.create(
            user_id="user_123",
            experimental={
                "assistive_prompt": {},
            },
        )

        assert session.session_id == "session_123"

        # Verify experimental is not included when timezone is not set
        call_args = mock_client.tool_router.session.create.call_args
        kwargs = call_args.kwargs
        assert "experimental" not in kwargs

    def test_create_session_with_experimental_empty_string_timezone(
        self, tool_router, mock_client
    ):
        """Test creating a session with empty string timezone is excluded.

        This ensures consistency with TypeScript SDK which uses truthy check.
        """
        session = tool_router.create(
            user_id="user_123",
            experimental={
                "assistive_prompt": {
                    "user_timezone": "",  # Empty string should be excluded
                },
            },
        )

        assert session.session_id == "session_123"

        # Verify experimental is not included when timezone is empty string
        call_args = mock_client.tool_router.session.create.call_args
        kwargs = call_args.kwargs
        assert "experimental" not in kwargs

    def test_create_session_experimental_response_transformation(
        self, tool_router, mock_client
    ):
        """Test that experimental response is transformed correctly."""
        # Setup mock response with experimental
        mock_response_with_experimental = MagicMock()
        mock_response_with_experimental.session_id = "session_exp"
        mock_response_with_experimental.mcp = MagicMock()
        mock_response_with_experimental.mcp.type = "http"
        mock_response_with_experimental.mcp.url = (
            "https://backend.composio.dev/api/v3/tool_router/session/session_exp"
        )
        mock_response_with_experimental.tool_router_tools = ["TOOL_1"]
        mock_response_with_experimental.experimental = MagicMock()
        mock_response_with_experimental.experimental.assistive_prompt = (
            "You are a helpful assistant working in the America/New_York timezone."
        )

        mock_client.tool_router.session.create.return_value = (
            mock_response_with_experimental
        )

        session = tool_router.create(
            user_id="user_123",
            experimental={
                "assistive_prompt": {
                    "user_timezone": "America/New_York",
                }
            },
        )

        # Verify experimental response is transformed correctly
        assert session.experimental is not None
        assert isinstance(session.experimental, ToolRouterSessionExperimental)
        assert (
            session.experimental.assistive_prompt
            == "You are a helpful assistant working in the America/New_York timezone."
        )
        assert session.experimental.files is not None

    def test_create_session_without_experimental_response(
        self, tool_router, mock_client
    ):
        """Test that session without experimental response has experimental with files only."""
        session = tool_router.create(user_id="user_123")

        # Verify experimental is present with files, assistive_prompt is None
        assert session.experimental is not None
        assert session.experimental.assistive_prompt is None
        assert session.experimental.files is not None

    def test_create_session_raises_error_without_provider(self, mock_client):
        """Test that creating a session without provider raises an error when calling tools()."""
        tool_router = ToolRouter(client=mock_client, provider=None)

        # The error is raised during create() because it calls _create_tools_fn
        with pytest.raises(ValueError, match="Provider is required for tool router"):
            tool_router.create(user_id="user_123")

    def test_use_session_raises_error_without_provider(self, mock_client):
        """Test that use() raises when provider is None."""
        tool_router = ToolRouter(client=mock_client, provider=None)

        with pytest.raises(ValueError, match="Provider is required for tool router"):
            tool_router.use(session_id="session_123")

    def test_use_session(self, tool_router, mock_client):
        """Test retrieving an existing session."""
        mock_client.tool_router.session.retrieve.return_value.config.preload.tools = [
            "GMAIL_FETCH_EMAILS"
        ]

        session = tool_router.use(session_id="session_123")

        # Verify session properties
        assert session.session_id == "session_123"
        assert session.mcp.type == ToolRouterMCPServerType.HTTP
        assert (
            session.mcp.url
            == "https://backend.composio.dev/api/v3/tool_router/session/session_123"
        )
        assert session.mcp.headers == {"x-api-key": "test-api-key"}
        assert session.experimental.files is not None
        assert hasattr(session.experimental.files, "list")
        assert hasattr(session.experimental.files, "upload")
        assert hasattr(session.experimental.files, "download")
        assert hasattr(session.experimental.files, "delete")
        assert callable(session.search)
        assert callable(session.execute)
        assert callable(session.tools)
        assert callable(session.authorize)
        assert callable(session.toolkits)
        assert callable(session.delete)
        assert session.preload.tools == ["GMAIL_FETCH_EMAILS"]
        assert (
            session.config
            is mock_client.tool_router.session.retrieve.return_value.config
        )

        mock_client.tool_router.session.retrieve.assert_called_once_with("session_123")
        mock_client.tool_router.session.attach.assert_not_called()
        mock_client.post.assert_not_called()

    def test_create_session_exposes_config(self, tool_router, mock_client):
        """create() exposes the server-side session config on the session."""
        create_config = mock_client.tool_router.session.create.return_value.config
        create_config.toolkits = {"enabled": ["gmail"]}

        session = tool_router.create(user_id="user_123", toolkits=["gmail"])

        assert session.config is create_config
        assert session.config.toolkits == {"enabled": ["gmail"]}

    def test_update_session_returns_config(self, tool_router, mock_client):
        """update() returns the patched config and refreshes it on the session."""
        patched = MagicMock()
        patched.toolkits = {"enabled": ["gmail"]}
        patched.preload = MagicMock()
        patched.preload.tools = ["GMAIL_FETCH_EMAILS", "GMAIL_SEND_EMAIL"]
        mock_client.tool_router.session.patch.return_value.config = patched

        session = tool_router.use(session_id="session_123")
        before = session.config

        config = session.update(toolkits={"enable": ["gmail"]})

        mock_client.tool_router.session.patch.assert_called_once()
        assert config is patched
        assert session.config is patched
        assert session.config is not before
        assert session.preload.tools == ["GMAIL_FETCH_EMAILS", "GMAIL_SEND_EMAIL"]

    def test_session_delete(self, tool_router, mock_client):
        """Session delete removes the current session."""
        mock_client.tool_router.session.delete.return_value = MagicMock(
            session_id="session_123", deleted=True
        )
        session = tool_router.use(session_id="session_123")

        result = session.delete()

        mock_client.tool_router.session.delete.assert_called_once_with("session_123")
        assert result == {
            "session_id": "session_123",
            "deleted": True,
        }

    def test_use_session_with_custom_tools(self, tool_router, mock_client):
        """Test attaching custom tools when reusing a session."""

        @experimental_api.tool(
            slug="GREP",
            name="Grep",
            description="Search local text",
        )
        def grep(input: GrepInput, ctx):
            return {"matches": []}

        mock_response = mock_client.tool_router.session.attach.return_value
        mock_response.experimental = MagicMock()
        mock_response.experimental.assistive_prompt = None
        mock_response.experimental.custom_toolkits = []
        mock_custom_tool = MagicMock()
        mock_custom_tool.slug = "SERVER_GREP"
        mock_custom_tool.original_slug = "GREP"
        mock_custom_tool.extends_toolkit = None
        mock_response.experimental.custom_tools = [mock_custom_tool]

        session = tool_router.use(session_id="session_123", local_tools=[grep])

        mock_client.tool_router.session.attach.assert_called_once()
        kwargs = mock_client.tool_router.session.attach.call_args.kwargs
        assert kwargs["experimental"]["custom_tools"][0]["slug"] == "GREP"
        assert "custom_toolkits" not in kwargs["experimental"]
        mock_client.tool_router.session.retrieve.assert_not_called()
        mock_client.post.assert_not_called()
        assert session.local_tools()[0].slug == "SERVER_GREP"
        assert session.local_tools()[0].name == "Grep"

    @patch("composio.core.models.tools.Tools")
    def test_use_session_attaches_preloaded_custom_tools(
        self,
        mock_tools_class,
        tool_router,
        mock_client,
        mock_provider,
    ):
        """use() attaches customs and exposes SDK-preloaded schemas locally."""

        @experimental_api.tool(
            slug="GREP",
            name="Grep",
            description="Search local text",
            preload=True,
        )
        def grep(input: GrepInput, ctx):
            return {"matches": [input.pattern]}

        attach_response = mock_client.tool_router.session.attach.return_value
        attach_response.tool_router_tools = ["COMPOSIO_SEARCH_TOOLS"]
        attach_response.config.preload.tools = []
        attach_response.experimental = MagicMock()
        attach_response.experimental.assistive_prompt = None
        attach_response.experimental.custom_toolkits = []
        mock_custom_tool = MagicMock()
        mock_custom_tool.slug = "LOCAL_GREP"
        mock_custom_tool.original_slug = "GREP"
        mock_custom_tool.extends_toolkit = None
        attach_response.experimental.custom_tools = [mock_custom_tool]

        mock_tools_instance = MagicMock()
        mock_tool = MagicMock()
        mock_tool.slug = "COMPOSIO_SEARCH_TOOLS"
        mock_tool.toolkit.slug = "composio"
        mock_tool.input_parameters = {}
        mock_tools_instance.get_raw_tool_router_meta_tools.return_value = [mock_tool]
        mock_tools_instance._file_helper.enhance_schema_descriptions.return_value = {}
        mock_tools_class.return_value = mock_tools_instance
        mock_provider.wrap_tools.return_value = "mocked-custom-tools"

        session = tool_router.use(session_id="session_123", local_tools=[grep])
        session.tools()

        mock_client.tool_router.session.attach.assert_called_once()
        attach_kwargs = mock_client.tool_router.session.attach.call_args.kwargs
        assert attach_kwargs["experimental"]["custom_tools"][0]["slug"] == "GREP"
        assert attach_kwargs["experimental"]["custom_tools"][0]["preload"] is True
        mock_client.post.assert_not_called()
        mock_client.tool_router.session.retrieve.assert_not_called()

        wrapped_tools = mock_provider.wrap_tools.call_args.kwargs["tools"]
        assert [tool.slug for tool in wrapped_tools] == [
            "COMPOSIO_SEARCH_TOOLS",
            "LOCAL_GREP",
        ]

    @patch("composio.core.models.tools.Tools")
    def test_use_session_applies_preload_all_to_custom_tools(
        self,
        mock_tools_class,
        tool_router,
        mock_client,
        mock_provider,
    ):
        """preload.tools='all' on an existing session selects attached customs."""

        @experimental_api.tool(
            slug="GREP",
            name="Grep",
            description="Search local text",
        )
        def grep(input: GrepInput, ctx):
            return {"matches": [input.pattern]}

        attach_response = mock_client.tool_router.session.attach.return_value
        attach_response.tool_router_tools = ["COMPOSIO_SEARCH_TOOLS"]
        attach_response.config.preload.tools = "all"
        attach_response.experimental = MagicMock()
        attach_response.experimental.assistive_prompt = None
        attach_response.experimental.custom_toolkits = []
        mock_custom_tool = MagicMock()
        mock_custom_tool.slug = "LOCAL_GREP"
        mock_custom_tool.original_slug = "GREP"
        mock_custom_tool.extends_toolkit = None
        attach_response.experimental.custom_tools = [mock_custom_tool]

        mock_tools_instance = MagicMock()
        mock_tool = MagicMock()
        mock_tool.slug = "COMPOSIO_SEARCH_TOOLS"
        mock_tool.toolkit.slug = "composio"
        mock_tool.input_parameters = {}
        mock_tools_instance.get_raw_tool_router_meta_tools.return_value = [mock_tool]
        mock_tools_instance._file_helper.enhance_schema_descriptions.return_value = {}
        mock_tools_class.return_value = mock_tools_instance
        mock_provider.wrap_tools.return_value = "mocked-custom-tools"

        session = tool_router.use(session_id="session_123", local_tools=[grep])
        session.tools()
        session.search(query="search local text")

        wrapped_tools = mock_provider.wrap_tools.call_args.kwargs["tools"]
        assert [tool.slug for tool in wrapped_tools] == [
            "COMPOSIO_SEARCH_TOOLS",
            "LOCAL_GREP",
        ]
        mock_client.tool_router.session.search.assert_called_once()
        search_kwargs = mock_client.tool_router.session.search.call_args.kwargs
        assert search_kwargs["experimental"]["custom_tools"][0]["slug"] == "GREP"
        assert search_kwargs["experimental"]["custom_tools"][0]["preload"] is True

    def test_use_session_with_different_user(self, tool_router, mock_client):
        """Test that use() extracts user_id from session config."""
        mock_attach_response = MagicMock()
        mock_attach_response.session_id = "session_456"
        mock_attach_response.mcp = MagicMock()
        mock_attach_response.mcp.type = "http"
        mock_attach_response.mcp.url = (
            "https://backend.composio.dev/api/v3/tool_router/session/session_456"
        )
        mock_attach_response.tool_router_tools = ["TOOL_1"]
        mock_attach_response.config = MagicMock()
        mock_attach_response.config.user_id = "custom_user_789"
        mock_attach_response.config.preload = MagicMock()
        mock_attach_response.config.preload.tools = []
        mock_attach_response.experimental = None

        mock_client.tool_router.session.retrieve.return_value = mock_attach_response

        session = tool_router.use(session_id="session_456")

        assert session.session_id == "session_456"
        assert session.mcp.type == ToolRouterMCPServerType.HTTP

    def test_use_session_throws_error_on_failure(self, tool_router, mock_client):
        """Test that use() throws error if retrieve fails."""
        mock_client.tool_router.session.retrieve.side_effect = Exception(
            "Session not found"
        )

        with pytest.raises(Exception, match="Session not found"):
            tool_router.use(session_id="invalid_session")

    def test_session_execute_with_account(self, tool_router, mock_client):
        """session.execute forwards account for direct app tool execution."""
        mock_execute_response = MagicMock()
        mock_execute_response.data = {"ok": True}
        mock_execute_response.error = None
        mock_execute_response.result_type = "completed"
        mock_execute_response.log_id = "log_123"
        mock_client.tool_router.session.execute.return_value = mock_execute_response

        session = tool_router.create(user_id="user_123")
        session.execute(
            "GMAIL_FETCH_EMAILS",
            arguments={"max_results": 1},
            account="work",
        )

        mock_client.tool_router.session.execute.assert_called_once_with(
            session_id="session_123",
            tool_slug="GMAIL_FETCH_EMAILS",
            arguments={"max_results": 1},
            account="work",
            input_responses=omit,
            request_state=omit,
            experimental=omit,
        )

    def test_authorize_function(self, tool_router, mock_client):
        """Test the authorize function returned by session."""
        session = tool_router.create(user_id="user_123")

        session.authorize("github")

        # Verify link was called
        mock_client.tool_router.session.link.assert_called_once()
        call_args = mock_client.tool_router.session.link.call_args
        assert call_args.kwargs["session_id"] == "session_123"
        assert call_args.kwargs["toolkit"] == "github"

    def test_authorize_function_with_callback_url(self, tool_router, mock_client):
        """Test the authorize function with callback URL."""
        session = tool_router.create(user_id="user_123")

        session.authorize("github", callback_url="https://myapp.com/callback")

        # Verify link was called with callback_url
        call_args = mock_client.tool_router.session.link.call_args
        assert call_args.kwargs.get("callback_url") == "https://myapp.com/callback"

    def test_authorize_forwards_experimental_block(self, tool_router, mock_client):
        """authorize() should pass the experimental options through verbatim."""
        session = tool_router.create(user_id="user_123")

        session.authorize(
            "github",
            experimental={
                "account_type": "SHARED",
                "acl_config_for_shared": {
                    "allow_all_users": True,
                    "not_allowed_user_ids": ["user_bob"],
                },
            },
        )

        call_kwargs = mock_client.tool_router.session.link.call_args.kwargs
        assert call_kwargs["experimental"] == {
            "account_type": "SHARED",
            "acl_config_for_shared": {
                "allow_all_users": True,
                "not_allowed_user_ids": ["user_bob"],
            },
        }

    def test_toolkits_function(self, tool_router, mock_client):
        """Test the toolkits function returned by session."""
        session = tool_router.create(user_id="user_123")

        toolkits_result = session.toolkits()

        # Verify toolkits was called
        mock_client.tool_router.session.toolkits.assert_called_once_with(
            session_id="session_123"
        )

        # Verify result structure
        assert isinstance(toolkits_result, ToolkitConnectionsDetails)
        assert len(toolkits_result.items) == 2
        assert toolkits_result.next_cursor == "cursor_789"
        assert toolkits_result.total_pages == 2

    def test_toolkits_function_with_pagination(self, tool_router, mock_client):
        """Test the toolkits function with pagination options."""
        session = tool_router.create(user_id="user_123")

        session.toolkits(next_cursor="cursor_abc", limit=10)

        # Verify toolkits was called with pagination params
        call_args = mock_client.tool_router.session.toolkits.call_args
        assert call_args.kwargs.get("cursor") == "cursor_abc"
        assert call_args.kwargs.get("limit") == 10

    def test_toolkits_transform_active_connection(self, tool_router, mock_client):
        """Test that toolkits function correctly transforms active connections."""
        session = tool_router.create(user_id="user_123")

        toolkits_result = session.toolkits()

        gmail_toolkit = toolkits_result.items[0]
        assert gmail_toolkit.slug == "gmail"
        assert gmail_toolkit.name == "Gmail"
        assert gmail_toolkit.logo == "https://example.com/gmail-logo.png"
        assert gmail_toolkit.is_no_auth is False
        assert gmail_toolkit.connection.is_active is True
        assert gmail_toolkit.connection.auth_config is not None
        assert gmail_toolkit.connection.auth_config.id == "auth_config_123"
        assert gmail_toolkit.connection.auth_config.mode == "OAUTH2"
        assert gmail_toolkit.connection.auth_config.is_composio_managed is True
        assert gmail_toolkit.connection.connected_account is not None
        assert gmail_toolkit.connection.connected_account.id == "conn_123"
        assert gmail_toolkit.connection.connected_account.status == "ACTIVE"

    def test_toolkits_transform_no_connection(self, tool_router, mock_client):
        """Test that toolkits function correctly transforms toolkits with no connection."""
        session = tool_router.create(user_id="user_123")

        toolkits_result = session.toolkits()

        github_toolkit = toolkits_result.items[1]
        assert github_toolkit.slug == "github"
        assert github_toolkit.name == "GitHub"
        assert github_toolkit.connection.is_active is False
        assert github_toolkit.connection.auth_config is None
        assert github_toolkit.connection.connected_account is None

    def test_toolkits_function_with_search(self, tool_router, mock_client):
        """Test the toolkits function with search parameter."""
        session = tool_router.create(user_id="user_123")

        session.toolkits(search="gmail")

        # Verify toolkits was called with search param
        call_args = mock_client.tool_router.session.toolkits.call_args
        assert call_args.kwargs.get("search") == "gmail"
        assert call_args.kwargs["session_id"] == "session_123"

    def test_toolkits_function_with_search_and_toolkits_filter(
        self, tool_router, mock_client
    ):
        """Test the toolkits function with search and toolkits filter together."""
        session = tool_router.create(user_id="user_123")

        session.toolkits(search="github", toolkits=["github", "slack"])

        # Verify toolkits was called with both search and toolkits params
        call_args = mock_client.tool_router.session.toolkits.call_args
        assert call_args.kwargs.get("search") == "github"
        assert call_args.kwargs.get("toolkits") == ["github", "slack"]
        assert call_args.kwargs["session_id"] == "session_123"

    def test_toolkits_function_with_search_and_is_connected(
        self, tool_router, mock_client
    ):
        """Test the toolkits function with search and is_connected filter."""
        session = tool_router.create(user_id="user_123")

        session.toolkits(search="mail", is_connected=True)

        # Verify toolkits was called with search and is_connected params
        call_args = mock_client.tool_router.session.toolkits.call_args
        assert call_args.kwargs.get("search") == "mail"
        assert call_args.kwargs.get("is_connected") is True
        assert call_args.kwargs["session_id"] == "session_123"

    def test_toolkits_function_with_search_and_pagination(
        self, tool_router, mock_client
    ):
        """Test the toolkits function with search and pagination parameters."""
        session = tool_router.create(user_id="user_123")

        session.toolkits(search="slack", next_cursor="cursor_xyz", limit=5)

        # Verify toolkits was called with search and pagination params
        call_args = mock_client.tool_router.session.toolkits.call_args
        assert call_args.kwargs.get("search") == "slack"
        assert call_args.kwargs.get("cursor") == "cursor_xyz"
        assert call_args.kwargs.get("limit") == 5
        assert call_args.kwargs["session_id"] == "session_123"

    def test_toolkits_function_with_search_all_params(self, tool_router, mock_client):
        """Test the toolkits function with search and all other parameters."""
        session = tool_router.create(user_id="user_123")

        session.toolkits(
            search="gmail",
            toolkits=["gmail", "github"],
            next_cursor="cursor_123",
            limit=20,
            is_connected=False,
        )

        # Verify toolkits was called with all params including search
        call_args = mock_client.tool_router.session.toolkits.call_args
        assert call_args.kwargs.get("search") == "gmail"
        assert call_args.kwargs.get("toolkits") == ["gmail", "github"]
        assert call_args.kwargs.get("cursor") == "cursor_123"
        assert call_args.kwargs.get("limit") == 20
        assert call_args.kwargs.get("is_connected") is False
        assert call_args.kwargs["session_id"] == "session_123"

    def test_toolkits_function_with_empty_search(self, tool_router, mock_client):
        """Test the toolkits function with empty search string."""
        session = tool_router.create(user_id="user_123")

        session.toolkits(search="")

        # Verify toolkits was called with empty search string
        call_args = mock_client.tool_router.session.toolkits.call_args
        assert call_args.kwargs.get("search") == ""
        assert call_args.kwargs["session_id"] == "session_123"

    @patch("composio.core.models.tools.Tools")
    def test_tools_function(
        self, mock_tools_class, tool_router, mock_client, mock_provider
    ):
        """Test the tools function returned by session."""
        # Setup mock Tools instance
        mock_tools_instance = MagicMock()
        mock_tool = MagicMock()
        mock_tool.slug = "GMAIL_FETCH_EMAILS"
        mock_tool.toolkit.slug = "gmail"
        mock_tool.input_parameters = {}
        mock_tools_instance.get_raw_tool_router_meta_tools.return_value = [mock_tool]
        mock_tools_instance._file_helper.enhance_schema_descriptions.return_value = {}
        mock_tools_instance._file_helper.process_file_uploadable_schema.return_value = {}
        mock_tools_class.return_value = mock_tools_instance

        # Setup provider mock
        mock_provider.wrap_tools.return_value = "mocked-wrapped-tools"

        session = tool_router.create(user_id="user_123")
        result = session.tools()

        # Verify Tools was instantiated (resolved flag; default ToolRouter is off)
        mock_tools_class.assert_called_once_with(
            client=mock_client,
            provider=mock_provider,
            dangerously_allow_auto_upload_download_files=False,
            sensitive_file_upload_protection=True,
            file_upload_path_deny_segments=None,
            file_upload_dirs=None,
        )

        # Verify get_raw_tool_router_meta_tools was called
        mock_tools_instance.get_raw_tool_router_meta_tools.assert_called_once()

        # Verify provider's wrap_tools was called
        mock_provider.wrap_tools.assert_called_once()
        wrapped_tools = mock_provider.wrap_tools.call_args.kwargs["tools"]
        assert [tool.slug for tool in wrapped_tools] == ["GMAIL_FETCH_EMAILS"]
        assert result == "mocked-wrapped-tools"

    @patch("composio.core.models.tools.Tools")
    def test_tools_function_includes_preloaded_custom_tools(
        self,
        mock_tools_class,
        tool_router,
        mock_client,
        mock_provider,
    ):
        """Custom tools with SDK preload enabled are exposed locally."""

        @experimental_api.tool(
            slug="GREP",
            name="Grep",
            description="Search local text",
            preload=True,
        )
        def grep(input: GrepInput, ctx):
            return {"matches": [input.pattern]}

        mock_response = mock_client.tool_router.session.create.return_value
        mock_response.tool_router_tools = ["COMPOSIO_SEARCH_TOOLS"]
        mock_response.experimental = MagicMock()
        mock_response.experimental.assistive_prompt = None
        mock_response.experimental.custom_toolkits = []
        mock_custom_tool = MagicMock()
        mock_custom_tool.slug = "SERVER_GREP"
        mock_custom_tool.original_slug = "GREP"
        mock_custom_tool.extends_toolkit = None
        mock_response.experimental.custom_tools = [mock_custom_tool]

        mock_tools_instance = MagicMock()
        mock_tool = MagicMock()
        mock_tool.slug = "COMPOSIO_SEARCH_TOOLS"
        mock_tool.toolkit.slug = "composio"
        mock_tool.input_parameters = {}
        mock_tools_instance.get_raw_tool_router_meta_tools.return_value = [mock_tool]
        mock_tools_instance._file_helper.enhance_schema_descriptions.return_value = {}
        mock_tools_class.return_value = mock_tools_instance
        mock_provider.wrap_tools.return_value = "mocked-custom-tools"

        session = tool_router.create(
            user_id="user_123",
            experimental={"local_tools": [grep]},
        )
        result = session.tools()

        wrapped_tools = mock_provider.wrap_tools.call_args.kwargs["tools"]
        assert [tool.slug for tool in wrapped_tools] == [
            "COMPOSIO_SEARCH_TOOLS",
            "SERVER_GREP",
        ]
        assert DIRECT_CUSTOM_TOOL_DESCRIPTION_PREFIX in wrapped_tools[1].description
        assert wrapped_tools[1].toolkit.slug == "custom"
        assert result == "mocked-custom-tools"

        execute_tool = mock_provider.wrap_tools.call_args.kwargs["execute_tool"]
        # Gemini's manual handle_response(session=...) finds this routing
        # executor by the session recorded on it.
        assert get_execution_target(execute_tool) is session
        local_result = execute_tool(slug="SERVER_GREP", arguments={"pattern": "needle"})
        assert local_result == {
            "data": {"matches": ["needle"]},
            "error": None,
            "successful": True,
        }
        mock_client.tool_router.session.execute.assert_not_called()

    @patch("composio.core.models.tools.Tools")
    def test_tools_function_with_modifiers(
        self,
        mock_tools_class,
        tool_router,
        mock_client,
        mock_provider,
    ):
        """Test the tools function with modifiers."""
        mock_tools_instance = MagicMock()
        mock_tool = MagicMock()
        mock_tool.slug = "GMAIL_FETCH_EMAILS"
        mock_tool.toolkit.slug = "gmail"
        mock_tool.input_parameters = {}
        mock_tools_instance.get_raw_tool_router_meta_tools.return_value = [mock_tool]
        mock_tools_instance._file_helper.enhance_schema_descriptions.return_value = {}
        mock_tools_instance._file_helper.process_file_uploadable_schema.return_value = {}
        mock_tools_class.return_value = mock_tools_instance

        # Setup provider mock
        mock_provider.wrap_tools.return_value = "mocked-wrapped-tools"

        session = tool_router.create(user_id="user_123")

        # Create a proper modifier structure
        from composio.core.models._modifiers import Modifier

        modifier = Modifier(modifier=None, type_="schema", tools=[], toolkits=[])
        modifiers = [modifier]
        result = session.tools(modifiers=modifiers)

        # Verify provider's wrap_tools was called
        mock_provider.wrap_tools.assert_called_once()
        # Verify get_raw_tool_router_meta_tools was called with modifiers
        call_args = mock_tools_instance.get_raw_tool_router_meta_tools.call_args
        assert call_args.kwargs.get("modifiers") == modifiers
        assert result == "mocked-wrapped-tools"

    def test_session_mcp_type_http(self, tool_router, mock_client):
        """Test that MCP type is correctly set to HTTP enum."""
        session = tool_router.create(user_id="user_123")

        assert session.mcp.type == ToolRouterMCPServerType.HTTP
        assert session.mcp.type.value == "http"

    def test_session_mcp_sse_type(self, tool_router, mock_client):
        """Test that SSE MCP type is handled correctly."""
        mock_sse_response = MagicMock()
        mock_sse_response.session_id = "session_sse"
        mock_sse_response.mcp = MagicMock()
        mock_sse_response.mcp.type = "sse"
        mock_sse_response.mcp.url = (
            "https://backend.composio.dev/api/v3/tool_router/session/sse/session_sse"
        )
        mock_sse_response.tool_router_tools = ["TOOL_1"]

        mock_client.tool_router.session.create.return_value = mock_sse_response

        session = tool_router.create(user_id="user_123")

        assert session.mcp.type == ToolRouterMCPServerType.SSE
        assert session.mcp.type.value == "sse"
        assert (
            session.mcp.url
            == "https://backend.composio.dev/api/v3/tool_router/session/sse/session_sse"
        )

    def test_multiple_sessions_independently(self, tool_router, mock_client):
        """Test that multiple sessions can be created independently."""
        mock_session_1 = MagicMock()
        mock_session_1.session_id = "session_1"
        mock_session_1.mcp = MagicMock()
        mock_session_1.mcp.type = "http"
        mock_session_1.mcp.url = (
            "https://backend.composio.dev/api/v3/tool_router/session/session_1"
        )
        mock_session_1.tool_router_tools = ["TOOL_1"]

        mock_session_2 = MagicMock()
        mock_session_2.session_id = "session_2"
        mock_session_2.mcp = MagicMock()
        mock_session_2.mcp.type = "http"
        mock_session_2.mcp.url = (
            "https://backend.composio.dev/api/v3/tool_router/session/session_2"
        )
        mock_session_2.tool_router_tools = ["TOOL_2"]

        mock_client.tool_router.session.create.side_effect = [
            mock_session_1,
            mock_session_2,
        ]

        session1 = tool_router.create(user_id="user_1")
        session2 = tool_router.create(user_id="user_2")

        assert session1.session_id == "session_1"
        assert session2.session_id == "session_2"
        assert mock_client.tool_router.session.create.call_count == 2

    def test_use_vs_create_independence(self, tool_router, mock_client):
        """Test that use() and create() are independent."""
        # Setup different responses for create and attach
        mock_create_response = MagicMock()
        mock_create_response.session_id = "created_session"
        mock_create_response.mcp = MagicMock()
        mock_create_response.mcp.type = "http"
        mock_create_response.mcp.url = (
            "https://backend.composio.dev/api/v3/tool_router/session/created"
        )
        mock_create_response.tool_router_tools = ["TOOL_1"]

        mock_attach_response = MagicMock()
        mock_attach_response.session_id = "retrieved_session"
        mock_attach_response.mcp = MagicMock()
        mock_attach_response.mcp.type = "http"
        mock_attach_response.mcp.url = (
            "https://backend.composio.dev/api/v3/tool_router/session/retrieved"
        )
        mock_attach_response.tool_router_tools = ["TOOL_2"]
        mock_attach_response.config = MagicMock()
        mock_attach_response.config.user_id = "user_456"
        mock_attach_response.config.preload = MagicMock()
        mock_attach_response.config.preload.tools = []
        mock_attach_response.experimental = None

        mock_client.tool_router.session.create.return_value = mock_create_response
        mock_client.tool_router.session.retrieve.return_value = mock_attach_response

        # Create a new session
        created_session = tool_router.create(user_id="user_123")
        assert created_session.session_id == "created_session"

        # Use an existing session
        retrieved_session = tool_router.use(session_id="retrieved_session")
        assert retrieved_session.session_id == "retrieved_session"

        # Verify both methods were called
        mock_client.tool_router.session.create.assert_called_once()
        mock_client.tool_router.session.retrieve.assert_called_once_with(
            "retrieved_session"
        )
        mock_client.post.assert_not_called()


def _local_grep_tool():
    @experimental_api.tool(slug="GREP", name="Grep", description="Search local text")
    def grep(input: GrepInput, ctx):
        return {"matches": []}

    return grep


def _local_role_toolkit():
    toolkit = experimental_api.Toolkit(
        slug="ROLES", name="Roles", description="Manage roles"
    )

    @toolkit.tool(slug="SET_ROLE")
    def set_role(input: GrepInput, ctx):
        """Set a role."""
        return {"ok": True}

    return toolkit


def _mock_local_tools_response(response):
    response.experimental = MagicMock()
    response.experimental.assistive_prompt = None
    server_tool = MagicMock()
    server_tool.slug = "LOCAL_GREP"
    server_tool.original_slug = "GREP"
    server_tool.extends_toolkit = None
    response.experimental.custom_tools = [server_tool]
    server_toolkit = MagicMock()
    server_toolkit.slug = "ROLES"
    server_toolkit.tools = [
        MagicMock(slug="LOCAL_ROLES_SET_ROLE", original_slug="SET_ROLE")
    ]
    response.experimental.custom_toolkits = [server_toolkit]


class TestSessionConfigCreate:
    def test_create_forwards_session_config_id_with_inline_filters(self):
        client, requests = _transport_client(
            auth=ProjectAuth("ak_test"), base_url="https://backend.composio.dev"
        )
        ToolRouter(client=client, provider=MagicMock()).create(
            user_id="user_123",
            toolkits=["github"],
            experimental={"session_config_id": "sc_1"},
        )

        body = json.loads(requests[0].content)
        assert body["experimental"]["session_config_id"] == "sc_1"
        assert body["toolkits"] == {"enable": ["github"]}

    @pytest.mark.parametrize(
        "local",
        [
            pytest.param({"local_tools": []}, id="empty-tools"),
            pytest.param({"local_tools": [_local_grep_tool()]}, id="tools"),
            pytest.param({"local_toolkits": [_local_role_toolkit()]}, id="toolkits"),
        ],
    )
    def test_create_rejects_local_definitions_with_session_config_id(
        self, tool_router, mock_client, local
    ):
        with pytest.raises(InvalidParams, match="session_config_id"):
            tool_router.create(
                user_id="user_123",
                experimental={"session_config_id": "sc_1", **local},
            )
        mock_client.tool_router.session.create.assert_not_called()


class TestLocalToolsOptions:
    """`local_tools`/`local_toolkits` and their deprecated `custom_*` aliases."""

    def test_create_with_local_tools_sends_custom_wire_fields(
        self, tool_router, mock_client
    ):
        _mock_local_tools_response(mock_client.tool_router.session.create.return_value)
        tool = _local_grep_tool()
        toolkit = _local_role_toolkit()

        with warnings.catch_warnings():
            warnings.simplefilter("error")
            session = tool_router.create(
                user_id="user_123",
                experimental={
                    "local_tools": [tool],
                    "local_toolkits": [toolkit],
                },
            )

        experimental = mock_client.tool_router.session.create.call_args.kwargs[
            "experimental"
        ]
        assert set(experimental) == {"custom_tools", "custom_toolkits"}
        assert experimental["custom_tools"][0]["slug"] == "GREP"
        assert experimental["custom_toolkits"][0]["slug"] == "ROLES"
        assert [tool.slug for tool in session.local_tools()] == [
            "LOCAL_GREP",
            "LOCAL_ROLES_SET_ROLE",
        ]
        assert [tk.slug for tk in session.local_toolkits()] == ["ROLES"]

    def test_create_with_deprecated_custom_names_warns(self, tool_router, mock_client):
        _mock_local_tools_response(mock_client.tool_router.session.create.return_value)
        tool = _local_grep_tool()
        toolkit = _local_role_toolkit()

        with pytest.warns(ComposioDeprecationWarning) as record:
            session = tool_router.create(
                user_id="user_123",
                experimental={
                    "custom_tools": [tool],
                    "custom_toolkits": [toolkit],
                },
            )

        assert [str(w.message) for w in record] == [
            "`custom_tools` is deprecated; use `local_tools`",
            "`custom_toolkits` is deprecated; use `local_toolkits`",
        ]
        assert record[0].filename == __file__
        experimental = mock_client.tool_router.session.create.call_args.kwargs[
            "experimental"
        ]
        assert experimental["custom_tools"][0]["slug"] == "GREP"
        assert experimental["custom_toolkits"][0]["slug"] == "ROLES"
        assert session.local_tools()[0].slug == "LOCAL_GREP"

    @pytest.mark.parametrize(
        ("new_name", "old_name", "value"),
        [
            ("local_tools", "custom_tools", _local_grep_tool),
            ("local_toolkits", "custom_toolkits", _local_role_toolkit),
        ],
    )
    def test_create_rejects_new_and_deprecated_names_together(
        self, tool_router, mock_client, new_name, old_name, value
    ):
        with pytest.raises(
            InvalidParams,
            match=f"^Pass either `{new_name}` or `{old_name}`, not both",
        ):
            tool_router.create(
                user_id="user_123",
                experimental=t.cast(
                    ToolRouterExperimentalConfig,
                    {new_name: [value()], old_name: [value()]},
                ),
            )

        mock_client.tool_router.session.create.assert_not_called()

    def test_use_with_local_tools_sends_custom_wire_fields(
        self, tool_router, mock_client
    ):
        _mock_local_tools_response(mock_client.tool_router.session.attach.return_value)
        tool = _local_grep_tool()
        toolkit = _local_role_toolkit()

        with warnings.catch_warnings():
            warnings.simplefilter("error")
            session = tool_router.use(
                "session_123",
                local_tools=[tool],
                local_toolkits=[toolkit],
            )

        experimental = mock_client.tool_router.session.attach.call_args.kwargs[
            "experimental"
        ]
        assert set(experimental) == {"custom_tools", "custom_toolkits"}
        assert [tool.slug for tool in session.local_tools()] == [
            "LOCAL_GREP",
            "LOCAL_ROLES_SET_ROLE",
        ]

    def test_use_with_deprecated_custom_names_warns(self, tool_router, mock_client):
        _mock_local_tools_response(mock_client.tool_router.session.attach.return_value)
        tool = _local_grep_tool()
        toolkit = _local_role_toolkit()

        with pytest.warns(ComposioDeprecationWarning) as record:
            session = tool_router.use(
                "session_123",
                custom_tools=[tool],
                custom_toolkits=[toolkit],
            )

        assert [str(w.message) for w in record] == [
            "`custom_tools` is deprecated; use `local_tools`",
            "`custom_toolkits` is deprecated; use `local_toolkits`",
        ]
        assert record[0].filename == __file__
        experimental = mock_client.tool_router.session.attach.call_args.kwargs[
            "experimental"
        ]
        assert experimental["custom_tools"][0]["slug"] == "GREP"
        assert session.local_toolkits()[0].slug == "ROLES"

    @pytest.mark.parametrize(
        ("new_name", "old_name", "value"),
        [
            ("local_tools", "custom_tools", _local_grep_tool),
            ("local_toolkits", "custom_toolkits", _local_role_toolkit),
        ],
    )
    def test_use_rejects_new_and_deprecated_names_together(
        self, tool_router, mock_client, new_name, old_name, value
    ):
        with pytest.raises(
            InvalidParams,
            match=f"^Pass either `{new_name}` or `{old_name}`, not both",
        ):
            tool_router.use("session_123", **{new_name: [value()], old_name: [value()]})

        mock_client.tool_router.session.attach.assert_not_called()
        mock_client.tool_router.session.retrieve.assert_not_called()


class TestToolRouterTypes:
    """Test type definitions for ToolRouter."""

    def test_toolkit_enable_config_type(self):
        """Test ToolRouterToolkitsEnableConfig type."""
        config: ToolRouterToolkitsEnableConfig = {"enable": ["github", "slack"]}
        assert "enable" in config
        assert config["enable"] == ["github", "slack"]

    def test_toolkit_disable_config_type(self):
        """Test ToolRouterToolkitsDisableConfig type."""
        config: ToolRouterToolkitsDisableConfig = {"disable": ["linear"]}
        assert "disable" in config

    def test_manage_connections_config_type(self):
        """Test ToolRouterManageConnectionsConfig type."""
        config: ToolRouterManageConnectionsConfig = {
            "enable": True,
            "callback_url": "https://example.com/callback",
        }
        assert config["enable"] is True
        assert config["callback_url"] == "https://example.com/callback"

    def test_experimental_config_type(self):
        """Test ToolRouterExperimentalConfig type."""
        config: ToolRouterExperimentalConfig = {
            "assistive_prompt": {
                "user_timezone": "America/New_York",
            }
        }
        assert "assistive_prompt" in config
        assert config["assistive_prompt"]["user_timezone"] == "America/New_York"

    def test_session_experimental_dataclass(self):
        """Test ToolRouterSessionExperimental dataclass."""
        mock_files = MagicMock()
        experimental = ToolRouterSessionExperimental(
            files=mock_files,
            assistive_prompt="You are a helpful assistant.",
        )
        assert experimental.assistive_prompt == "You are a helpful assistant."
        assert experimental.files is mock_files

        # Test with None assistive_prompt
        mock_files_none = MagicMock()
        experimental_none = ToolRouterSessionExperimental(
            files=mock_files_none,
            assistive_prompt=None,
        )
        assert experimental_none.assistive_prompt is None
        assert experimental_none.files is mock_files_none

    def test_mcp_server_config(self):
        """Test ToolRouterMCPServerConfig dataclass."""
        mcp = ToolRouterMCPServerConfig(
            type=ToolRouterMCPServerType.HTTP, url="https://mcp.example.com"
        )
        assert mcp.type == ToolRouterMCPServerType.HTTP
        assert mcp.type.value == "http"
        assert mcp.url == "https://mcp.example.com"
        assert mcp.headers is None  # Headers are optional

    def test_mcp_server_config_with_headers(self):
        """Test ToolRouterMCPServerConfig dataclass with headers."""
        mcp = ToolRouterMCPServerConfig(
            type=ToolRouterMCPServerType.HTTP,
            url="https://mcp.example.com",
            headers={"x-api-key": "test-api-key"},
        )
        assert mcp.type == ToolRouterMCPServerType.HTTP
        assert mcp.url == "https://mcp.example.com"
        assert mcp.headers == {"x-api-key": "test-api-key"}

    def test_toolkit_connection_state(self):
        """Test ToolkitConnectionState dataclass."""
        from composio.core.models.tool_router import (
            ToolkitConnectedAccount,
            ToolkitConnection,
            ToolkitConnectionAuthConfig,
        )

        connection = ToolkitConnection(
            is_active=True,
            auth_config=ToolkitConnectionAuthConfig(
                id="ac_123", mode="OAUTH2", is_composio_managed=True
            ),
            connected_account=ToolkitConnectedAccount(id="ca_123", status="ACTIVE"),
        )

        state = ToolkitConnectionState(
            slug="github",
            name="GitHub",
            is_no_auth=False,
            connection=connection,
            logo="https://example.com/logo.png",
        )

        assert state.slug == "github"
        assert state.name == "GitHub"
        assert state.connection.is_active is True  # ty: ignore[missing-union-attribute]
        assert state.connection.auth_config is not None  # ty: ignore[missing-union-attribute]
        assert state.connection.auth_config.id == "ac_123"  # ty: ignore[missing-union-attribute]


class TestToolRouterExecution:
    """Tests for tool router execution functionality."""

    @patch("composio.core.models.tools.Tools")
    def test_wrap_execute_tool_for_tool_router_called(
        self, mock_tools_class, tool_router, mock_client, mock_provider
    ):
        """Test that _wrap_execute_tool_for_tool_router is called when creating tools."""
        # Setup
        mock_tools_instance = MagicMock()
        mock_tool = MagicMock()
        mock_tool.slug = "GMAIL_SEND_EMAIL"
        mock_tool.toolkit.slug = "gmail"
        mock_tool.input_parameters = {}
        mock_tools_instance.get_raw_tool_router_meta_tools.return_value = [mock_tool]
        mock_tools_instance._file_helper.enhance_schema_descriptions.return_value = {}
        mock_tools_instance._file_helper.process_file_uploadable_schema.return_value = {}
        mock_tools_instance._wrap_execute_tool_for_tool_router = MagicMock(
            return_value=lambda slug, args: {
                "data": {},
                "error": None,
                "successful": True,
            }
        )
        mock_tools_class.return_value = mock_tools_instance

        # Setup provider mock
        mock_provider.wrap_tools.return_value = ["wrapped_tool"]

        # Create session and get tools
        session = tool_router.create(user_id="user_123")
        session.tools()

        # Verify _wrap_execute_tool_for_tool_router was called with correct session_id
        mock_tools_instance._wrap_execute_tool_for_tool_router.assert_called_once()
        call_args = mock_tools_instance._wrap_execute_tool_for_tool_router.call_args
        assert call_args.kwargs["session_id"] == "session_123"

    def test_execute_endpoint_called_with_auto_offload_opt_in(
        self, tool_router, mock_client, mock_provider
    ):
        """Test that session execute is called for agentic tool execution."""
        mock_client.tool_router.session.execute.return_value = (
            SessionExecuteResponse.model_validate(
                {
                    "result_type": "completed",
                    "data": {"result": "success"},
                    "error": None,
                    "log_id": "log_123",
                }
            )
        )

        # Create a real Tools instance to test the execute function
        from composio.core.models.tools import Tools as RealTools

        real_tools = RealTools(
            client=mock_client,
            provider=mock_provider,
            dangerously_allow_auto_upload_download_files=False,
        )
        execute_fn = real_tools._wrap_execute_tool_for_tool_router(
            session_id="session_123"
        )

        # Execute the tool
        result = execute_fn("GMAIL_SEND_EMAIL", {"to": "test@example.com"})

        # Verify execute was called with direct offload opt-in for agentic calls
        mock_client.tool_router.session.execute.assert_called_once_with(
            session_id="session_123",
            tool_slug="GMAIL_SEND_EMAIL",
            arguments={"to": "test@example.com"},
            enable_auto_workbench_offload=True,
            experimental=omit,
        )

        # Verify result format
        assert result["data"] == {"result": "success"}
        assert result["error"] is None
        assert result["successful"] is True
        assert "instant_charge" not in result

    def test_execute_endpoint_preserves_instant_charge(
        self, tool_router, mock_client, mock_provider
    ):
        """Provider-wrapped session tools keep the reported Instant charge."""
        from composio_client.types.tool_router.session_execute_response import (
            SessionExecuteResponse,
        )

        from composio.core.models.tools import Tools as RealTools

        charge = {"amount": "0.01", "currency": "USD", "charged_by": "composio"}
        mock_client.tool_router.session.execute.return_value = (
            SessionExecuteResponse.model_validate(
                {
                    "result_type": "completed",
                    "data": {"result": "success"},
                    "error": None,
                    "log_id": "log_123",
                    "instant_charge": charge,
                }
            )
        )
        real_tools = RealTools(
            client=mock_client,
            provider=mock_provider,
            dangerously_allow_auto_upload_download_files=False,
        )
        execute_fn = real_tools._wrap_execute_tool_for_tool_router(
            session_id="session_123"
        )

        result = execute_fn("GMAIL_SEND_EMAIL", {"to": "test@example.com"})

        assert result["instant_charge"] == charge

    def test_execute_endpoint_passes_inline_custom_tools(
        self, tool_router, mock_client, mock_provider
    ):
        """Provider-wrapped session tools pass inline custom definitions."""
        mock_client.tool_router.session.execute.return_value = SessionExecuteResponse(
            data={"result": "success"},
            error=None,
            result_type="completed",
            log_id="log-inline",
        )

        from composio.core.models.tools import Tools as RealTools

        inline_payload = {
            "custom_tools": [
                {
                    "slug": "GREP",
                    "name": "Grep",
                    "description": "Search local text",
                    "input_schema": {"type": "object", "properties": {}},
                }
            ]
        }
        real_tools = RealTools(
            client=mock_client,
            provider=mock_provider,
            dangerously_allow_auto_upload_download_files=False,
        )
        execute_fn = real_tools._wrap_execute_tool_for_tool_router(
            session_id="session_123",
            inline_custom_tools_payload=inline_payload,  # ty: ignore[invalid-argument-type]
        )

        execute_fn("GMAIL_SEND_EMAIL", {"to": "test@example.com"})

        mock_client.tool_router.session.execute.assert_called_once_with(
            session_id="session_123",
            tool_slug="GMAIL_SEND_EMAIL",
            arguments={"to": "test@example.com"},
            enable_auto_workbench_offload=True,
            experimental=inline_payload,
        )

    def test_modifiers_applied_in_tool_router_execution(
        self, tool_router, mock_client, mock_provider
    ):
        """Test that modifiers are applied before and after tool execution."""
        mock_client.tool_router.session.execute.return_value = SessionExecuteResponse(
            data={"result": "success"},
            error=None,
            result_type="completed",
            log_id="log-modified",
        )

        # Create modifier functions
        def before_modifier(tool, toolkit, params):
            """Modifier to change arguments before execution."""
            params["arguments"] = {"to": "modified@example.com"}
            return params

        def after_modifier(tool, toolkit, response):
            """Modifier to change response after execution."""
            response["data"] = {"modified": True}
            return response

        # Create a real execute function with modifiers
        from composio.core.models._modifiers import Modifier
        from composio.core.models.tools import Tools as RealTools

        real_tools = RealTools(
            client=mock_client,
            provider=mock_provider,
            dangerously_allow_auto_upload_download_files=False,
        )

        modifiers = [
            Modifier(
                modifier=before_modifier, type_="before_execute", tools=[], toolkits=[]
            ),
            Modifier(
                modifier=after_modifier, type_="after_execute", tools=[], toolkits=[]
            ),
        ]

        execute_fn = real_tools._wrap_execute_tool_for_tool_router(
            session_id="session_123", modifiers=modifiers
        )

        # Execute the tool
        result = execute_fn("GMAIL_SEND_EMAIL", {"to": "test@example.com"})

        # Verify execute was called with modified arguments
        mock_client.tool_router.session.execute.assert_called_once()
        call_args = mock_client.tool_router.session.execute.call_args
        assert call_args.kwargs["arguments"] == {"to": "modified@example.com"}
        assert call_args.kwargs["enable_auto_workbench_offload"] is True

        # Verify result was modified by after_execute
        assert result["data"] == {"modified": True}

    def test_execute_tool_error_handling(self, tool_router, mock_client, mock_provider):
        """Test that tool execution errors are handled correctly."""
        mock_client.tool_router.session.execute.return_value = (
            SessionExecuteResponse.model_validate(
                {
                    "result_type": "failed",
                    "data": {},
                    "error": "Authentication failed",
                    "log_id": "log_123",
                }
            )
        )

        # Create a real execute function
        from composio.core.models.tools import Tools as RealTools

        real_tools = RealTools(
            client=mock_client,
            provider=mock_provider,
            dangerously_allow_auto_upload_download_files=False,
        )
        execute_fn = real_tools._wrap_execute_tool_for_tool_router(
            session_id="session_123"
        )

        # Execute the tool
        result = execute_fn("GMAIL_SEND_EMAIL", {"to": "test@example.com"})

        # Verify error is returned correctly
        assert result["error"] == "Authentication failed"
        assert result["successful"] is False
        assert result["data"] == {}


class TestToolRouterIntegration:
    """Integration tests for ToolRouter."""

    @patch("composio.core.models.tools.Tools")
    def test_full_session_workflow(
        self, mock_tools_class, tool_router, mock_client, mock_provider
    ):
        """Test a complete session workflow."""
        # Setup
        mock_tools_instance = MagicMock()
        mock_tool = MagicMock()
        mock_tool.slug = "TOOL1"
        mock_tool.toolkit.slug = "github"
        mock_tool.input_parameters = {}
        mock_tools_instance.get_raw_tool_router_meta_tools.return_value = [mock_tool]
        mock_tools_instance._file_helper.enhance_schema_descriptions.return_value = {}
        mock_tools_instance._file_helper.process_file_uploadable_schema.return_value = {}
        mock_tools_class.return_value = mock_tools_instance

        # Setup provider mock
        mock_provider.wrap_tools.return_value = ["tool1", "tool2"]

        # Create session
        session = tool_router.create(
            user_id="user_123", toolkits=["github", "slack"], manage_connections=True
        )

        assert session.session_id == "session_123"

        # Use authorize
        session.authorize("github")
        assert mock_client.tool_router.session.link.called

        # Use toolkits
        toolkits = session.toolkits()
        assert len(toolkits.items) == 2

        # Use tools
        tools = session.tools()
        assert tools == ["tool1", "tool2"]

    def test_create_and_use_same_session(self, tool_router, mock_client):
        """Test creating a session and then attaching it."""
        # Create session
        created_session = tool_router.create(user_id="user_123")
        created_session_id = created_session.session_id

        # Setup retrieve to return the same session
        mock_client.tool_router.session.retrieve.return_value = (
            mock_client.tool_router.session.create.return_value
        )

        # Use the session
        retrieved_session = tool_router.use(session_id=created_session_id)

        assert created_session.session_id == retrieved_session.session_id
        assert created_session.mcp.url == retrieved_session.mcp.url


MCP_SAME_ORIGIN_URL = (
    "https://backend.composio.dev/api/v3/tool_router/session/session_123/mcp"
)


def _session_json(mcp_url: str) -> t.Dict[str, t.Any]:
    return {
        "session_id": "session_123",
        "mcp": {"type": "http", "url": mcp_url},
        "config": {
            "user_id": "user_123",
            "instant": {
                "return_instant_charge": True,
                "return_prices_in_search": True,
            },
            "execute": {},
            "search": {},
            "preload": {"tools": []},
        },
        "config_version": 3,
        "warnings": [],
    }


def _search_json() -> t.Dict[str, t.Any]:
    return {
        "success": True,
        "error": None,
        "results": [],
        "tool_schemas": {},
        "toolkit_connection_statuses": [
            {
                "toolkit": "exa",
                "description": "Search",
                "has_active_connection": True,
                "status_message": "Instant account available",
                "instant_account": {
                    "allowed_tool_slugs": ["EXA_SEARCH"],
                    "prices": {"EXA_SEARCH": {"description": "$0.01 per call"}},
                },
            }
        ],
        "next_steps_guidance": [],
        "session": {"id": "session_123", "generate_id": False, "instructions": ""},
        "time_info": {
            "current_time_utc": "2026-09-29T12:00:00Z",
            "current_time_utc_epoch_seconds": 1790683200,
            "message": "UTC",
        },
    }


class TestInstantContractTransport:
    """Exercise new wire fields through the pinned generated client."""

    @pytest.mark.parametrize(
        "policy",
        [
            False,
            {},
            {"return_instant_charge": True},
            {"return_prices_in_search": True},
            None,
        ],
    )
    def test_create_and_patch_send_new_policy(self, policy):
        client, requests = _transport_client(
            auth=ProjectAuth("ak_test"), base_url="https://backend.composio.dev"
        )
        router = ToolRouter(client=client, provider=MagicMock())
        session = router.create(user_id="user_123", instant=policy)
        body = json.loads(requests[0].content)
        if policy is None:
            assert "instant" not in body
        else:
            assert body["instant"] == policy
        assert not isinstance(session.config.instant, bool)
        assert session.config.instant.return_instant_charge is True
        assert session.config.instant.return_prices_in_search is True

        if policy is None:
            session.update(expected_config_version=3)
        else:
            session.update(instant=policy, expected_config_version=3)
        body = json.loads(requests[-1].content)
        assert body["expected_config_version"] == 3
        if policy is None:
            assert "instant" not in body
        else:
            assert body["instant"] == policy
        assert not isinstance(session.config.instant, bool)
        assert session.config.instant.return_instant_charge is True
        assert session.config.instant.return_prices_in_search is True

        attached = router.use(session_id="session_123")
        assert not isinstance(attached.config.instant, bool)
        assert attached.config.instant.return_instant_charge is True

    def test_execute_selector_charge_and_search_coverage(self):
        requests: t.List[httpx.Request] = []
        charge = {"amount": "0.012", "currency": "USD", "charged_by": "composio"}

        def handler(request):
            requests.append(request)
            if request.url.path.endswith("/execute"):
                return httpx.Response(
                    200,
                    json={
                        "result_type": "completed",
                        "data": {},
                        "error": None,
                        "log_id": "log_123",
                        "instant_charge": charge,
                    },
                )
            if request.url.path.endswith("/search"):
                return httpx.Response(200, json=_search_json())
            return httpx.Response(200, json=_session_json(MCP_SAME_ORIGIN_URL))

        client = HttpClient(
            provider="test",
            auth=ProjectAuth("ak_test"),
            base_url="https://backend.composio.dev",
            http_client=httpx.Client(transport=httpx.MockTransport(handler)),
        )
        session = ToolRouter(client=client, provider=MagicMock()).create(
            user_id="user_123"
        )
        result = session.execute("EXA_SEARCH", arguments={}, account="instant_account")
        assert json.loads(requests[-1].content)["account"] == "instant_account"
        assert result.instant_charge is not None
        assert result.instant_charge.amount == "0.012"
        assert result.instant_charge.model_dump() == charge
        status = session.search(query="search").toolkit_connection_statuses[0]
        assert status.instant_account is not None
        assert status.instant_account.allowed_tool_slugs == ["EXA_SEARCH"]
        assert status.instant_account.prices is not None
        assert status.instant_account.prices["EXA_SEARCH"].description == (
            "$0.01 per call"
        )
        assert "hosted_account" not in status.model_dump()

    def test_search_keeps_lenient_generated_response(self):
        payload = _search_json()
        payload["toolkit_connection_statuses"][0]["account_type"] = "INSTANT"
        del payload["time_info"]

        def handler(request):
            if request.url.path.endswith("/search"):
                return httpx.Response(200, json=payload)
            return httpx.Response(200, json=_session_json(MCP_SAME_ORIGIN_URL))

        client = HttpClient(
            provider="test",
            auth=ProjectAuth("ak_test"),
            base_url="https://backend.composio.dev",
            http_client=httpx.Client(transport=httpx.MockTransport(handler)),
        )
        session = ToolRouter(client=client, provider=MagicMock()).create(
            user_id="user_123"
        )
        result = session.search(query="search")

        assert isinstance(result, SessionSearchResponse)
        status = result.toolkit_connection_statuses[0]
        assert status.account_type == "INSTANT"
        assert status.instant_account is not None
        assert status.instant_account.allowed_tool_slugs == ["EXA_SEARCH"]
        assert result.to_dict() == payload


_INPUT_REQUIRED_JSON: t.Dict[str, t.Any] = {
    "result_type": "input_required",
    "input_requests": {
        "approval_1": {
            "type": "elicitation",
            "mode": "form",
            "message": "Allow GMAIL_SEND_EMAIL to send this email?",
            "requested_schema": {
                "type": "object",
                "properties": {"approved": {"type": "boolean"}},
                "required": ["approved"],
            },
        }
    },
    "request_state": "opaque-state-token",
}

_PROXY_PARAMS: t.Dict[str, t.Any] = {
    "toolkit": "github",
    "endpoint": "https://api.github.com/user/repos?token=secret",
    "method": "POST",
    "body": {"name": "repo"},
}


def _answering_client(
    body: t.Dict[str, t.Any],
) -> t.Tuple[HttpClient, t.List[httpx.Request]]:
    """A real client whose execute and proxy calls are answered with ``body``."""
    requests: t.List[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith(("/execute", "/execute_meta", "/proxy_execute")):
            requests.append(request)
            return httpx.Response(200, json=body)
        return httpx.Response(200, json=_session_json(MCP_SAME_ORIGIN_URL))

    client = HttpClient(
        provider="test",
        auth=ProjectAuth("ak_test"),
        base_url="https://backend.composio.dev",
        http_client=httpx.Client(transport=httpx.MockTransport(handler)),
    )
    return client, requests


def _created_session(client: HttpClient) -> ToolRouterSession:
    return ToolRouter(client=client, provider=MagicMock()).create(user_id="user_123")


_APPROVAL_ANSWERS: t.Dict[str, t.Any] = {
    "approval_1": {"action": "accept", "content": {"decision": "approve"}},
}

_COMPLETED_JSON: t.Dict[str, t.Any] = {
    "result_type": "completed",
    "data": {"id": "msg_1"},
    "error": None,
    "log_id": "log_1",
}


class TestAnsweringInputRequired:
    """The answers to an ``input_required`` call travel on the repeated call
    as ``input_responses``, with the ``request_state`` it returned."""

    @pytest.mark.parametrize(
        "run",
        [
            pytest.param(
                lambda session: session.execute(
                    "GMAIL_SEND_EMAIL",
                    arguments={"to": "test@test.com"},
                    input_responses=_APPROVAL_ANSWERS,
                    request_state="opaque-state-token",
                ),
                id="session.execute",
            ),
            pytest.param(
                lambda session: session.execute_meta(
                    "COMPOSIO_MULTI_EXECUTE_TOOL",
                    arguments={"tools": []},
                    input_responses=_APPROVAL_ANSWERS,
                    request_state="opaque-state-token",
                ),
                id="session.execute_meta",
            ),
        ],
    )
    def test_sends_the_answers_and_the_request_state(self, run):
        client, requests = _answering_client(_COMPLETED_JSON)

        run(_created_session(client))

        body = json.loads(requests[0].content)
        assert body["input_responses"] == _APPROVAL_ANSWERS
        assert body["request_state"] == "opaque-state-token"

    def test_sends_neither_field_without_answers(self):
        client, requests = _answering_client(_COMPLETED_JSON)

        _created_session(client).execute("GMAIL_SEND_EMAIL")

        body = json.loads(requests[0].content)
        assert "input_responses" not in body
        assert "request_state" not in body


class TestApprovalRules:
    """``require_approval`` lists and the no-elicitation fallback reach the
    API next to the filters they belong to."""

    def test_create_sends_approval_lists_and_fallback(self):
        client, requests = _transport_client(
            auth=ProjectAuth("ak_test"), base_url="https://backend.composio.dev"
        )

        ToolRouter(client=client, provider=MagicMock()).create(
            user_id="user_123",
            toolkits={"enable": ["gmail", "github"], "require_approval": ["github"]},
            tools={
                "gmail": {"require_approval": ["GMAIL_SEND_EMAIL"]},
                "notion": {
                    "enable": ["NOTION_CREATE_PAGE"],
                    "require_approval": ["NOTION_CREATE_PAGE"],
                },
                "slack": {"tags": {"require_approval": ["destructiveHint"]}},
            },
            tags={
                "disable": ["openWorldHint"],
                "require_approval": ["destructiveHint"],
            },
            experimental={"no_elicitation_support_fallback": "allow"},
        )

        body = json.loads(requests[0].content)
        assert body["toolkits"] == {
            "enable": ["gmail", "github"],
            "require_approval": ["github"],
        }
        assert body["tools"] == {
            "gmail": {"require_approval": ["GMAIL_SEND_EMAIL"]},
            "notion": {
                "enable": ["NOTION_CREATE_PAGE"],
                "require_approval": ["NOTION_CREATE_PAGE"],
            },
            "slack": {"tags": {"require_approval": ["destructiveHint"]}},
        }
        assert body["tags"] == {
            "disable": ["openWorldHint"],
            "require_approval": ["destructiveHint"],
        }
        assert body["experimental"] == {"no_elicitation_support_fallback": "allow"}

    def test_update_sends_approval_lists_and_fallback(self):
        client, requests = _transport_client(
            auth=ProjectAuth("ak_test"), base_url="https://backend.composio.dev"
        )
        session = ToolRouter(client=client, provider=MagicMock()).create(
            user_id="user_123"
        )

        session.update(
            toolkits={"require_approval": ["gmail"]},
            experimental={"no_elicitation_support_fallback": "deny"},
        )

        body = json.loads(requests[-1].content)
        assert body["toolkits"] == {"require_approval": ["gmail"]}
        assert body["experimental"] == {"no_elicitation_support_fallback": "deny"}


class TestExecutionRequiresUserInput:
    """``result_type: "input_required"`` carries no data, log ID or HTTP status,
    so every execution path raises it instead of returning it as a result.

    The cases run a real client over a stub transport so they cover the wire
    shape the generated client hands to the SDK.
    """

    @pytest.mark.parametrize(
        ("run", "subject"),
        [
            pytest.param(
                lambda client: _created_session(client).execute(
                    "GMAIL_SEND_EMAIL", arguments={"to": "test@test.com"}
                ),
                "Tool GMAIL_SEND_EMAIL",
                id="session.execute",
            ),
            pytest.param(
                lambda client: _created_session(client).execute_meta(
                    "COMPOSIO_MULTI_EXECUTE_TOOL",
                    arguments={"tools": [{"tool_slug": "GMAIL_SEND_EMAIL"}]},
                ),
                "Tool COMPOSIO_MULTI_EXECUTE_TOOL",
                id="session.execute_meta",
            ),
            pytest.param(
                lambda client: _created_session(client).proxy_execute(**_PROXY_PARAMS),
                "POST proxy call for toolkit github",
                id="session.proxy_execute",
            ),
            pytest.param(
                lambda client: SessionContextImpl(
                    client, "user_123", "session_123"
                ).execute("GMAIL_SEND_EMAIL", {"to": "test@test.com"}),
                "Tool GMAIL_SEND_EMAIL",
                id="custom tool context execute",
            ),
            pytest.param(
                lambda client: SessionContextImpl(
                    client, "user_123", "session_123"
                ).proxy_execute(**_PROXY_PARAMS),
                "POST proxy call for toolkit github",
                id="custom tool context proxy_execute",
            ),
            pytest.param(
                lambda client: _session_tool_execute_fn(client)(
                    "GMAIL_SEND_EMAIL", {"to": "test@test.com"}
                ),
                "Tool GMAIL_SEND_EMAIL",
                id="provider-wrapped session tool",
            ),
        ],
    )
    def test_raises_tool_input_required_error(self, run, subject):
        client, requests = _answering_client(_INPUT_REQUIRED_JSON)

        with pytest.raises(ToolInputRequiredError) as raised:
            run(client)

        error = raised.value
        assert f"{subject} requires user input" in error.message
        assert "request_state" in error.message
        # The opaque state and the proxied URL stay out of the message.
        assert "opaque-state-token" not in error.message
        assert "secret" not in error.message
        assert error.request_state == "opaque-state-token"
        assert error.input_requests == {
            "approval_1": {
                "type": "elicitation",
                "mode": "form",
                "message": "Allow GMAIL_SEND_EMAIL to send this email?",
                "requested_schema": {
                    "type": "object",
                    "properties": {"approved": {"type": "boolean"}},
                    "required": ["approved"],
                },
            }
        }
        # The call is not repeated: answering needs the user.
        assert len(requests) == 1

    def test_request_state_stays_out_of_str_repr_and_args(self):
        """``request_state`` is continuation state: readable as an attribute
        for the code that answers the request, absent from what an exception
        is routinely logged as."""
        client, _ = _answering_client(_INPUT_REQUIRED_JSON)

        with pytest.raises(ToolInputRequiredError) as raised:
            _created_session(client).execute("GMAIL_SEND_EMAIL")

        error = raised.value
        assert error.request_state == "opaque-state-token"
        assert "opaque-state-token" not in str(error)
        assert "opaque-state-token" not in repr(error)
        assert "opaque-state-token" not in repr(error.args)
        assert error.args == (error.message,)
        formatted = "".join(
            traceback.format_exception(type(error), error, error.__traceback__)
        )
        assert "ToolInputRequiredError" in formatted
        assert "opaque-state-token" not in formatted

    def test_request_state_is_none_when_the_api_returns_none(self):
        body = {k: v for k, v in _INPUT_REQUIRED_JSON.items() if k != "request_state"}
        client, _ = _answering_client(body)

        with pytest.raises(ToolInputRequiredError) as raised:
            _created_session(client).execute("GMAIL_SEND_EMAIL")

        assert raised.value.request_state is None

    @pytest.mark.parametrize(
        ("result_type", "error"),
        [("completed", None), ("failed", "Connection not found")],
    )
    def test_execute_still_returns_a_result(self, result_type, error):
        client, _ = _answering_client(
            {
                "result_type": result_type,
                "data": {"id": "msg_1"},
                "error": error,
                "log_id": "log_1",
            }
        )

        result = _created_session(client).execute("GMAIL_SEND_EMAIL")

        assert result.result_type == result_type
        assert result.data == {"id": "msg_1"}
        assert result.error == error
        assert result.log_id == "log_1"

    def test_proxy_execute_still_returns_a_completed_result(self):
        client, _ = _answering_client(
            {
                "result_type": "completed",
                "status": 201,
                "data": {"id": 1},
                "headers": {"x-request-id": "req_1"},
            }
        )

        result = _created_session(client).proxy_execute(**_PROXY_PARAMS)

        assert result == {
            "result_type": "completed",
            "status": 201,
            "data": {"id": 1},
            "headers": {"x-request-id": "req_1"},
        }


_BLOCKED_CALL_JSON: t.Dict[str, t.Any] = {
    "result_type": "blocked",
    "reason": {"type": "request_blocked", "hook_id": "no_external_email"},
    "message": "Blocked by session policy: No external email",
    "log_id": "",
    "hook_results": [
        {"id": "no_external_email", "status": "evaluated", "outcome": "block"}
    ],
}


class TestSessionHooks:
    """A session hook can block a call before it runs, or block its result
    before the agent sees it. The API answers ``result_type: "blocked"``,
    which has no data and no HTTP response.

    The cases run a real client over a stub transport so they cover the wire
    shape the generated client hands to the SDK.
    """

    _HOOKS: list[ToolRouterHook] = [
        {
            "type": "before_execute",
            "id": "no_external_email",
            "name": "No external email",
            "applies_to": {"toolkits": ["gmail"]},
            "handler": {
                "type": "condition_check",
                "condition": "Sending email to anyone outside example.org",
                "action": "block",
            },
        },
        {
            "type": "after_execute",
            "id": "block_injection",
            "applies_to": "all",
            "handler": {"type": "prompt_injection_check", "action": "block"},
        },
    ]

    _WEBHOOK_HOOKS: list[ToolRouterHook] = [
        {
            "type": "before_execute",
            "id": "check_outgoing_email",
            "applies_to": {"toolkits": ["gmail"]},
            "handler": {
                "type": "webhook",
                "fallback_action": "block",
                "timeout_ms": 2000,
            },
        },
        {
            "type": "after_execute",
            "id": "redact_results",
            "applies_to": "all",
            "handler": {"type": "webhook", "fallback_action": "continue"},
        },
    ]

    @pytest.mark.parametrize(
        "hooks",
        [
            pytest.param(_HOOKS, id="built-in"),
            pytest.param(_WEBHOOK_HOOKS, id="webhook"),
        ],
    )
    def test_create_sends_hooks(self, tool_router, mock_client, hooks):
        tool_router.create(user_id="user_123", hooks=deepcopy(hooks))

        kwargs = mock_client.tool_router.session.create.call_args.kwargs
        assert kwargs["hooks"] == hooks

    def test_create_omits_hooks_by_default(self, tool_router, mock_client):
        tool_router.create(user_id="user_123")

        kwargs = mock_client.tool_router.session.create.call_args.kwargs
        assert "hooks" not in kwargs

    @pytest.mark.parametrize(
        "hooks",
        [
            pytest.param(_HOOKS, id="replace"),
            pytest.param(_WEBHOOK_HOOKS, id="webhook"),
            pytest.param(None, id="remove"),
        ],
    )
    def test_update_sends_hooks(self, hooks):
        client, requests = _transport_client(
            auth=ProjectAuth("ak_test"), base_url="https://backend.composio.dev"
        )
        session = _created_session(client)

        session.update(hooks=deepcopy(hooks))

        body = json.loads(requests[-1].content)
        assert body["hooks"] == hooks

    @pytest.mark.parametrize(
        "hooks",
        [
            pytest.param(_HOOKS, id="replace"),
            pytest.param(None, id="remove"),
        ],
    )
    def test_update_rejects_hooks_with_session_config_id(self, hooks):
        client, requests = _transport_client(
            auth=ProjectAuth("ak_test"), base_url="https://backend.composio.dev"
        )
        session = _created_session(client)
        requests.clear()

        with pytest.raises(InvalidParams):
            session.update(hooks=hooks, experimental={"session_config_id": "sc_1"})

        assert requests == []

    def test_create_rejects_hooks_with_session_config_id(
        self, tool_router, mock_client
    ):
        with pytest.raises(InvalidParams):
            tool_router.create(
                user_id="user_123",
                hooks=self._HOOKS,
                experimental={"session_config_id": "sc_1"},
            )

        mock_client.tool_router.session.create.assert_not_called()

    @pytest.mark.parametrize(
        "run",
        [
            pytest.param(
                lambda client: _created_session(client).execute(
                    "GMAIL_SEND_EMAIL", arguments={"to": "ceo@rival.com"}
                ),
                id="session.execute",
            ),
            pytest.param(
                lambda client: SessionContextImpl(
                    client, "user_123", "session_123"
                ).execute("GMAIL_SEND_EMAIL", {"to": "ceo@rival.com"}),
                id="custom tool context execute",
            ),
        ],
    )
    def test_execute_returns_a_blocked_result(self, run):
        client, _ = _answering_client(_BLOCKED_CALL_JSON)

        result = run(client)

        assert result.result_type == "blocked"
        assert result.data == {}
        assert result.error == "Blocked by session policy: No external email"
        assert result.log_id == ""
        assert result.block_reason == {
            "type": "request_blocked",
            "hook_id": "no_external_email",
        }
        assert result.hook_results == [
            {"id": "no_external_email", "status": "evaluated", "outcome": "block"}
        ]
        assert (
            ToolRouterSessionExecuteResponse.model_validate(result.model_dump())
            == result
        )

    @pytest.mark.parametrize(
        "body",
        [
            pytest.param(_BLOCKED_CALL_JSON, id="blocked"),
            pytest.param(
                {
                    "data": {"sent": True},
                    "error": None,
                    "log_id": "log_1",
                    "result_type": "completed",
                    "hook_results": [
                        {"id": "block_injection", "status": "unavailable"}
                    ],
                },
                id="completed",
            ),
        ],
    )
    def test_a_result_dumps_its_hook_results_as_the_dicts_it_holds(self, body):
        """The client types ``hook_results`` as models and the SDK's result
        holds them as its own dicts, so dumping it must not warn."""
        client, _ = _answering_client(body)
        result = _created_session(client).execute(
            "GMAIL_SEND_EMAIL", arguments={"to": "ceo@rival.com"}
        )

        with warnings.catch_warnings():
            warnings.simplefilter("error")
            dumped = result.model_dump()

        assert dumped["hook_results"] == body["hook_results"]

    def test_blocked_call_reaches_the_agent_as_a_failed_call(self):
        """Every provider hands the agent ``data``, ``error`` and
        ``successful``, so this is what the agent sees in any framework."""
        client, _ = _answering_client(_BLOCKED_CALL_JSON)

        result = _session_tool_execute_fn(client)(
            "GMAIL_SEND_EMAIL", {"to": "ceo@rival.com"}
        )

        assert result["successful"] is False
        assert result["data"] == {}
        assert result["error"] == "Blocked by session policy: No external email"

    def test_blocked_response_keeps_its_charge_for_the_agent(self):
        """The tool ran before an ``after_execute`` hook blocked its result, so
        the provider result still reports the charge."""
        client, _ = _answering_client(
            {
                **_BLOCKED_CALL_JSON,
                "reason": {"type": "response_blocked", "hook_id": "no_outside_data"},
                "log_id": "log_456",
                "instant_charge": {
                    "amount": "0.01",
                    "currency": "USD",
                    "charged_by": "composio",
                },
            }
        )

        result = _session_tool_execute_fn(client)("GMAIL_SEND_EMAIL", {})

        assert result["successful"] is False
        assert result["instant_charge"] == {
            "amount": "0.01",
            "currency": "USD",
            "charged_by": "composio",
        }

    def test_unavailable_hook_does_not_block(self):
        """A hook that could not be evaluated is reported, and the call still
        returns its normal result."""
        client, _ = _answering_client(
            {
                **_COMPLETED_JSON,
                "hook_results": [{"id": "block_injection", "status": "unavailable"}],
            }
        )

        result = _created_session(client).execute("GMAIL_SEND_EMAIL", arguments={})

        assert result.result_type == "completed"
        assert result.data == {"id": "msg_1"}
        assert result.hook_results == [
            {"id": "block_injection", "status": "unavailable"}
        ]

    def test_unavailable_webhook_hook_says_why(self):
        unavailable = {
            "id": "check_outgoing_email",
            "status": "unavailable",
            "detail": "The webhook endpoint timed out",
        }
        client, _ = _answering_client(
            {
                **_BLOCKED_CALL_JSON,
                "reason": {
                    "type": "request_blocked",
                    "hook_id": "check_outgoing_email",
                },
                "hook_results": [unavailable],
            }
        )

        result = _created_session(client).execute("GMAIL_SEND_EMAIL", arguments={})

        assert result.result_type == "blocked"
        assert result.hook_results == [unavailable]

    @pytest.mark.parametrize(
        "run",
        [
            pytest.param(
                lambda client: _created_session(client).proxy_execute(**_PROXY_PARAMS),
                id="session.proxy_execute",
            ),
            pytest.param(
                lambda client: SessionContextImpl(
                    client, "user_123", "session_123"
                ).proxy_execute(**_PROXY_PARAMS),
                id="custom tool context proxy_execute",
            ),
        ],
    )
    def test_proxy_execute_returns_a_blocked_result(self, run):
        client, _ = _answering_client(
            {k: v for k, v in _BLOCKED_CALL_JSON.items() if k != "log_id"}
        )

        assert run(client) == {
            "result_type": "blocked",
            "block_reason": {"type": "request_blocked", "hook_id": "no_external_email"},
            "message": "Blocked by session policy: No external email",
            "hook_results": [
                {"id": "no_external_email", "status": "evaluated", "outcome": "block"}
            ],
        }

    def test_proxy_execute_returns_the_hook_results_of_a_sent_request(self):
        client, _ = _answering_client(
            {
                "result_type": "completed",
                "status": 200,
                "data": {"id": 1},
                "headers": {},
                "hook_results": [
                    {
                        "id": "no_external_email",
                        "status": "evaluated",
                        "outcome": "continue",
                    },
                    {"id": "block_injection", "status": "unavailable"},
                ],
            }
        )

        result = _created_session(client).proxy_execute(**_PROXY_PARAMS)

        assert result["result_type"] == "completed"
        assert result.get("hook_results") == [
            {"id": "no_external_email", "status": "evaluated", "outcome": "continue"},
            {"id": "block_injection", "status": "unavailable"},
        ]


class _NoInput(BaseModel):
    pass


def _custom_tool_calling(call: t.Callable[[t.Any], t.Any]) -> t.Any:
    """A custom tools map with one local tool whose body runs ``call(ctx)``."""
    from composio.core.models.custom_tool import build_custom_tools_map

    @experimental_api.tool()
    def send_welcome_email(input: _NoInput, ctx: t.Any) -> t.Dict[str, t.Any]:
        """Sends the welcome email through a session helper."""
        return {"sent": call(ctx)}

    return build_custom_tools_map([send_welcome_email])


def _session_with_custom_tools(
    client: HttpClient, custom_tools_map: t.Any
) -> ToolRouterSession:
    return ToolRouterSession(
        client=client,
        provider=MagicMock(),
        dangerously_allow_auto_upload_download_files=False,
        session_id="session_123",
        mcp=MagicMock(),
        experimental=MagicMock(),
        custom_tools_map=custom_tools_map,
        user_id="user_123",
    )


def _raise_boom(ctx: t.Any) -> t.Any:
    raise RuntimeError("boom")


class TestCustomToolBodyRequiresUserInput:
    """A local custom tool reaches the API through ``ctx.execute()`` and
    ``ctx.proxy_execute()``. The wrapper that runs the tool turns whatever it
    raises into a failed result, which must not happen to an input request: the
    caller needs the questions and the request state, not a message.
    """

    _BODIES = [
        pytest.param(
            lambda ctx: ctx.execute("GMAIL_SEND_EMAIL", {"to": "test@test.com"}),
            "Tool GMAIL_SEND_EMAIL",
            id="ctx.execute",
        ),
        pytest.param(
            lambda ctx: ctx.proxy_execute(**_PROXY_PARAMS),
            "POST proxy call for toolkit github",
            id="ctx.proxy_execute",
        ),
    ]

    @pytest.mark.parametrize(("call", "subject"), _BODIES)
    def test_session_execute_of_a_custom_tool_raises(self, call, subject):
        client, requests = _answering_client(_INPUT_REQUIRED_JSON)
        session = _session_with_custom_tools(client, _custom_tool_calling(call))

        with pytest.raises(ToolInputRequiredError) as raised:
            session.execute("SEND_WELCOME_EMAIL", arguments={})

        error = raised.value
        assert f"{subject} requires user input" in error.message
        assert error.request_state == "opaque-state-token"
        assert list(error.input_requests) == ["approval_1"]
        assert len(requests) == 1

    @pytest.mark.parametrize(("call", "subject"), _BODIES)
    def test_sibling_custom_tool_raises_through_ctx_execute(self, call, subject):
        client, _ = _answering_client(_INPUT_REQUIRED_JSON)
        context = SessionContextImpl(
            client, "user_123", "session_123", _custom_tool_calling(call)
        )

        with pytest.raises(ToolInputRequiredError) as raised:
            context.execute("SEND_WELCOME_EMAIL", {})

        assert raised.value.request_state == "opaque-state-token"

    def test_any_other_error_is_still_a_failed_result(self):
        client, _ = _answering_client(_INPUT_REQUIRED_JSON)
        session = _session_with_custom_tools(client, _custom_tool_calling(_raise_boom))

        result = session.execute("SEND_WELCOME_EMAIL", arguments={})

        assert result.error == "boom"
        assert result.result_type == "failed"


class TestMixedMultiExecuteRequiresUserInput:
    """A ``COMPOSIO_MULTI_EXECUTE_TOOL`` batch that mixes local and remote
    tools turns a raised backend error into per-tool failures. An input request
    is not one: the caller needs the questions and the request state, and the
    local half must not run before the caller approves the remote half.
    """

    def test_remote_half_input_required_raises(self):
        from composio.core.models.tools import Tools

        client, requests = _answering_client(_INPUT_REQUIRED_JSON)
        local_calls: t.List[bool] = []
        session = _session_with_custom_tools(
            client, _custom_tool_calling(lambda ctx: local_calls.append(True))
        )
        tools = Tools(
            client=client,
            provider=MagicMock(),
            dangerously_allow_auto_upload_download_files=False,
        )
        # Keep the (read) tool-schema lookup off the transport.
        tools._tool_schemas["COMPOSIO_MULTI_EXECUTE_TOOL"] = MagicMock()

        with pytest.raises(ToolInputRequiredError) as raised:
            session._route_multi_execute(
                {
                    "tools": [
                        {"tool_slug": "SEND_WELCOME_EMAIL", "arguments": {}},
                        {"tool_slug": "GMAIL_SEND_EMAIL", "arguments": {}},
                    ]
                },
                tools,
            )

        error = raised.value
        assert "Tool COMPOSIO_MULTI_EXECUTE_TOOL requires user input" in error.message
        assert list(error.input_requests) == ["approval_1"]
        assert error.request_state == "opaque-state-token"
        # Only the remote half reached the API, once.
        assert len(requests) == 1
        assert [
            tool["tool_slug"]
            for tool in json.loads(requests[0].content)["arguments"]["tools"]
        ] == ["GMAIL_SEND_EMAIL"]
        # The remote half settles before any local invocation, so the unapproved
        # write never happened.
        assert local_calls == []


_EXECUTED_ANSWERS = [
    pytest.param("failed", None, False, id="failed with a null error"),
    pytest.param("failed", "", False, id="failed with an empty error"),
    pytest.param("failed", "Boom", False, id="failed with a message"),
    pytest.param("completed", None, True, id="completed"),
]


def _executed_json(result_type: str, error: t.Optional[str]) -> t.Dict[str, t.Any]:
    return {"result_type": result_type, "data": {}, "error": error, "log_id": "log"}


class TestSessionExecutionSuccess:
    """``result_type`` says whether a tool that ran succeeded. A failed
    execution can carry a ``None`` or empty ``error``, so success is read from
    ``result_type`` alone.
    """

    @pytest.mark.parametrize(("result_type", "error", "successful"), _EXECUTED_ANSWERS)
    def test_provider_wrapped_session_tool(self, result_type, error, successful):
        client, _ = _answering_client(_executed_json(result_type, error))

        result = _session_tool_execute_fn(client)("GMAIL_SEND_EMAIL", {})

        # The error is passed through as the API sent it.
        assert result == {
            "data": {},
            "error": error,
            "successful": successful,
            "log_id": "log",
            "result_type": result_type,
        }

    @pytest.mark.parametrize(("result_type", "error", "successful"), _EXECUTED_ANSWERS)
    def test_provider_tool_call_bound_to_a_session(
        self, result_type, error, successful
    ):
        from composio.core.provider._openai import OpenAIProvider

        client, _ = _answering_client(_executed_json(result_type, error))

        result = OpenAIProvider().execute_tool_for_target(
            target=_created_session(client), slug="GMAIL_SEND_EMAIL", arguments={}
        )

        assert result == {
            "data": {},
            "error": error,
            "successful": successful,
            "log_id": "log",
            "result_type": result_type,
        }

    @pytest.mark.parametrize(("result_type", "error", "successful"), _EXECUTED_ANSWERS)
    def test_session_execute_exposes_result_type(self, result_type, error, successful):
        client, _ = _answering_client(_executed_json(result_type, error))

        result = _created_session(client).execute("GMAIL_SEND_EMAIL")

        assert result.result_type == result_type
        assert result.error == error

    @pytest.mark.parametrize(("result_type", "error", "successful"), _EXECUTED_ANSWERS)
    def test_custom_tool_context_execute_exposes_result_type(
        self, result_type, error, successful
    ):
        client, _ = _answering_client(_executed_json(result_type, error))

        result = SessionContextImpl(client, "user_123", "session_123").execute(
            "GMAIL_SEND_EMAIL", {}
        )

        assert result.result_type == result_type
        assert result.error == error


_INVALID_ANSWERS = [
    pytest.param({"data": {}, "error": None, "log_id": "log"}, id="no result_type"),
    pytest.param(
        {"result_type": "deferred", "data": {}, "error": None, "log_id": "log"},
        id="an unknown result_type",
    ),
]


@pytest.mark.parametrize("body", _INVALID_ANSWERS)
class TestSessionExecuteAnswerWithoutAKnownResultType:
    """Every session execute answer carries a ``result_type``. One without it,
    or with a value this SDK does not know, is not a result: reading it as a
    success or as a failure would be a guess, so each path raises instead.
    """

    _MESSAGE = (
        "Tool GMAIL_SEND_EMAIL returned an execute response without a known result_type"
    )

    def test_provider_wrapped_session_tool_raises(self, body):
        client, requests = _answering_client(body)

        with pytest.raises(ValidationError, match=self._MESSAGE):
            _session_tool_execute_fn(client)("GMAIL_SEND_EMAIL", {})

        assert len(requests) == 1

    def test_provider_tool_call_bound_to_a_session_raises(self, body):
        from composio.core.provider._openai import OpenAIProvider

        client, _ = _answering_client(body)

        with pytest.raises(ValidationError, match=self._MESSAGE):
            OpenAIProvider().execute_tool_for_target(
                target=_created_session(client), slug="GMAIL_SEND_EMAIL", arguments={}
            )

    def test_session_execute_raises(self, body):
        client, _ = _answering_client(body)

        with pytest.raises(ValidationError, match=self._MESSAGE):
            _created_session(client).execute("GMAIL_SEND_EMAIL")

    def test_custom_tool_context_execute_raises(self, body):
        client, _ = _answering_client(body)

        with pytest.raises(ValidationError, match=self._MESSAGE):
            SessionContextImpl(client, "user_123", "session_123").execute(
                "GMAIL_SEND_EMAIL", {}
            )


def _session_tool_execute_fn(client: HttpClient) -> t.Callable[..., t.Any]:
    """The execute function providers wrap session tools with."""
    from composio.core.models.tools import Tools

    tools = Tools(
        client=client,
        provider=MagicMock(),
        dangerously_allow_auto_upload_download_files=False,
    )
    # Keep the (read) tool-schema lookup off the transport.
    tools._tool_schemas["GMAIL_SEND_EMAIL"] = MagicMock()
    return tools._wrap_execute_tool_for_tool_router(session_id="session_123")


def _transport_client(
    *,
    auth: Auth,
    base_url: str,
    scope: t.Optional[Scope] = None,
    default_headers: t.Optional[t.Dict[str, str]] = None,
    mcp_url: str = MCP_SAME_ORIGIN_URL,
) -> t.Tuple[HttpClient, t.List[httpx.Request]]:
    requests: t.List[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return httpx.Response(200, json=_session_json(mcp_url))

    client = HttpClient(
        provider="test",
        auth=auth,
        scope=scope,
        base_url=base_url,
        default_headers=default_headers,
        http_client=httpx.Client(transport=httpx.MockTransport(handler)),
    )
    return client, requests


class TestMcpAuthContext:
    """The exported MCP headers match the effective session auth context."""

    def test_project_key_session_exports_only_the_project_key(self):
        with patch.dict(os.environ, {"COMPOSIO_API_KEY": "ak_foreign_env_key"}):
            client, requests = _transport_client(
                auth=ProjectAuth("ak_project_key"),
                base_url="https://backend.composio.dev",
                default_headers={"x-request-id": "req-1"},
            )
            session = ToolRouter(client=client, provider=MagicMock()).create(
                user_id="user_123", mcp=True
            )

        assert requests[0].headers["x-api-key"] == "ak_project_key"
        assert session.mcp.headers == {"x-api-key": "ak_project_key"}

    def test_user_key_option_session_exports_only_the_user_key(self):
        with patch.dict(os.environ, {"COMPOSIO_API_KEY": "ak_foreign_env_key"}):
            client, requests = _transport_client(
                auth=UserAuth("uak_user_key"),
                base_url="https://backend.composio.dev",
                default_headers={"x-request-id": "r"},
            )
            session = ToolRouter(client=client, provider=MagicMock()).create(
                user_id="user_123", mcp=True
            )

        assert "x-api-key" not in requests[0].headers
        assert requests[0].headers["x-user-api-key"] == "uak_user_key"
        assert session.mcp.headers == {"x-user-api-key": "uak_user_key"}

    def test_user_key_header_session_exports_only_the_user_key(self):
        """Under ``NoAuth`` a caller-placed user key header is the credential."""
        with patch.dict(os.environ, {"COMPOSIO_API_KEY": "ak_foreign_env_key"}):
            client, requests = _transport_client(
                auth=NoAuth(),
                base_url="https://backend.composio.dev",
                default_headers={"x-user-api-key": "uak_user_key", "x-request-id": "r"},
            )
            session = ToolRouter(client=client, provider=MagicMock()).create(
                user_id="user_123", mcp=True
            )

        assert "x-api-key" not in requests[0].headers
        assert requests[0].headers["x-user-api-key"] == "uak_user_key"
        assert session.mcp.headers == {"x-user-api-key": "uak_user_key"}

    def test_scope_headers_are_exported_with_the_user_key(self):
        client, requests = _transport_client(
            auth=UserAuth("uak_user_key"),
            scope=Scope(organization_id="org_nano_abc", project_id="proj_nano_xyz"),
            base_url="https://backend.composio.dev",
            default_headers={"x-request-id": "r"},
        )
        session = ToolRouter(client=client, provider=MagicMock()).use(
            "session_123", mcp=True
        )

        assert requests[0].headers["x-org-id"] == "org_nano_abc"
        assert requests[0].headers["x-project-id"] == "proj_nano_xyz"
        assert session.mcp.headers == {
            "x-user-api-key": "uak_user_key",
            "x-org-id": "org_nano_abc",
            "x-project-id": "proj_nano_xyz",
        }

    def test_retrieve_preserves_the_user_key_after_environment_changes(self):
        with patch.dict(os.environ, {}, clear=True):
            client, requests = _transport_client(
                auth=NoAuth(),
                base_url="https://backend.composio.dev",
                default_headers={"X-User-Api-Key": "uak_user_key"},
            )
        with patch.dict(os.environ, {"COMPOSIO_API_KEY": "ak_later_env_key"}):
            session = ToolRouter(client=client, provider=MagicMock()).use(
                "session_123", mcp=True
            )

        assert "x-api-key" not in requests[0].headers
        assert session.mcp.headers == {"x-user-api-key": "uak_user_key"}

    def test_no_credential_exports_no_headers_without_reading_the_environment(
        self, tool_router, mock_client
    ):
        mock_client.sdk_auth = NoAuth()
        with patch.dict(os.environ, {"COMPOSIO_API_KEY": "ak_ambient"}):
            session = tool_router.create(user_id="user_123", mcp=True)

        assert session.mcp.headers == {}

    def test_cross_origin_mcp_url_raises_without_leaking_the_key(
        self, tool_router, mock_client
    ):
        response = mock_client.tool_router.session.create.return_value
        response.mcp.url = "https://mcp.example.com/session_123"

        with pytest.raises(MCPDestinationError) as excinfo:
            tool_router.create(user_id="user_123", mcp=True)

        message = str(excinfo.value)
        assert message == (
            "The session MCP endpoint origin https://mcp.example.com does not match the API origin https://backend.composio.dev; the session credential was not attached"
        )
        assert "test-api-key" not in message
        assert excinfo.value.mcp_origin == "https://mcp.example.com"
        assert excinfo.value.api_origin == "https://backend.composio.dev"

    def test_cross_origin_mcp_url_raises_on_use_when_mcp_is_requested(
        self, tool_router, mock_client
    ):
        response = mock_client.tool_router.session.retrieve.return_value
        response.mcp.url = "https://mcp.example.com/session_123"

        with pytest.raises(MCPDestinationError) as excinfo:
            tool_router.use("session_123", mcp=True)

        message = str(excinfo.value)
        assert message == (
            "The session MCP endpoint origin https://mcp.example.com does not match the API origin https://backend.composio.dev; the session credential was not attached"
        )
        assert "test-api-key" not in message

    def test_cross_origin_mcp_url_without_mcp_flag_exports_no_headers_and_warns(
        self, tool_router, mock_client, caplog
    ):
        for response in (
            mock_client.tool_router.session.create.return_value,
            mock_client.tool_router.session.retrieve.return_value,
        ):
            response.mcp.url = "https://mcp.example.com/session_123"

        with caplog.at_level(logging.WARNING):
            created = tool_router.create(user_id="user_123")
            used = tool_router.use("session_123")

        assert created.mcp.url == "https://mcp.example.com/session_123"
        assert created.mcp.headers == {}
        assert used.mcp.headers == {}
        warnings = [r for r in caplog.records if r.levelno == logging.WARNING]
        assert len(warnings) == 2
        message = warnings[0].getMessage()
        assert message == (
            "The session MCP endpoint origin https://mcp.example.com does not match the API origin https://backend.composio.dev; the session credential was not attached"
            ". session.mcp.headers was left empty; pass mcp=True to make this an error"
        )
        assert "test-api-key" not in caplog.text

    def test_opaque_origin_mcp_url_is_rejected_before_comparison(
        self, tool_router, mock_client, caplog
    ):
        response = mock_client.tool_router.session.create.return_value
        response.mcp.url = "data:text/plain,session_123"

        with pytest.raises(MCPDestinationError) as excinfo:
            tool_router.create(user_id="user_123", mcp=True)
        assert str(excinfo.value) == "The MCP URL has an opaque origin"
        assert excinfo.value.mcp_origin == ""

        with caplog.at_level(logging.WARNING):
            session = tool_router.create(user_id="user_123")
        assert session.mcp.headers == {}
        assert "The MCP URL has an opaque origin" in caplog.text
        assert "test-api-key" not in caplog.text

    def test_user_key_default_header_beside_a_project_key_is_refused(self):
        """A second credential next to ``auth`` cannot be configured at all, so
        the request and the MCP export can never disagree about it."""
        with pytest.raises(ClientComposioError, match="`x-user-api-key`"):
            _transport_client(
                auth=ProjectAuth("ak_project_key"),
                base_url="https://backend.composio.dev",
                default_headers={"x-user-api-key": "uak_header_key"},
            )

    def test_project_key_beside_a_user_key_exports_the_project_key(self):
        client, requests = _transport_client(
            auth=AutoAuth(project="ak_project_key", user="uak_user_key"),
            base_url="https://backend.composio.dev",
        )
        session = ToolRouter(client=client, provider=MagicMock()).create(
            user_id="user_123", mcp=True
        )

        assert requests[0].headers["x-api-key"] == "ak_project_key"
        assert "x-user-api-key" not in requests[0].headers
        assert session.mcp.headers == {"x-api-key": "ak_project_key"}

    def test_scope_without_an_organization_exports_only_the_project_id(self):
        client, requests = _transport_client(
            auth=UserAuth("uak_user_key"),
            scope=Scope(project_id="proj_nano_xyz"),
            base_url="https://backend.composio.dev",
        )
        session = ToolRouter(client=client, provider=MagicMock()).create(
            user_id="user_123", mcp=True
        )

        assert "x-org-id" not in requests[0].headers
        assert requests[0].headers["x-project-id"] == "proj_nano_xyz"
        assert session.mcp.headers == {
            "x-user-api-key": "uak_user_key",
            "x-project-id": "proj_nano_xyz",
        }

    def test_invalid_port_in_mcp_url_raises_the_typed_error(self):
        client, _ = _transport_client(
            auth=ProjectAuth("ak_project_key"),
            base_url="https://backend.composio.dev",
            mcp_url="https://backend.composio.dev:bad/mcp",
        )
        with pytest.raises(MCPDestinationError) as excinfo:
            ToolRouter(client=client, provider=MagicMock()).create(
                user_id="user_123", mcp=True
            )

        assert str(excinfo.value) == "The MCP URL is not a valid absolute URL"

    def test_malformed_mcp_url_is_not_echoed_in_the_error(self):
        client, _ = _transport_client(
            auth=ProjectAuth("ak_project_key"),
            base_url="https://backend.composio.dev",
            mcp_url="not-a-url?token=secret_value",
        )
        with pytest.raises(MCPDestinationError) as excinfo:
            ToolRouter(client=client, provider=MagicMock()).create(
                user_id="user_123", mcp=True
            )

        assert str(excinfo.value) == "The MCP URL is not a valid absolute URL"
        assert "secret_value" not in str(excinfo.value)

    def test_same_origin_mcp_url_does_not_warn(self, tool_router, caplog):
        with caplog.at_level(logging.WARNING):
            session = tool_router.create(user_id="user_123")

        assert session.mcp.headers == {"x-api-key": "test-api-key"}
        assert not [r for r in caplog.records if r.levelno == logging.WARNING]

    def test_same_origin_plain_http_base_url_exports_credentials(self):
        client, requests = _transport_client(
            auth=ProjectAuth("ak_project_key"),
            base_url="http://localhost:3000",
            mcp_url="http://localhost:3000/api/v3/tool_router/session/session_123/mcp",
        )
        session = ToolRouter(client=client, provider=MagicMock()).create(
            user_id="user_123", mcp=True
        )

        assert requests[0].headers["x-api-key"] == "ak_project_key"
        assert session.mcp.headers == {"x-api-key": "ak_project_key"}

    def test_same_origin_https_mcp_url_behaves_as_before(self, tool_router):
        session = tool_router.create(user_id="user_123", mcp=True)

        assert session.mcp.url == (
            "https://backend.composio.dev/api/v3/tool_router/session/session_123"
        )
        assert session.mcp.headers == {"x-api-key": "test-api-key"}


class TestSessionUpdateContract:
    """update() nullable fields, empty allowlists, and version preconditions."""

    @pytest.fixture
    def session(self, tool_router, mock_client):
        patched = MagicMock()
        patched.preload = MagicMock()
        patched.preload.tools = ["SLACK_SEND_MESSAGE"]
        mock_client.tool_router.session.patch.return_value.config = patched
        mock_client.tool_router.session.patch.return_value.config_version = 8
        return tool_router.use(session_id="session_123")

    @staticmethod
    def _conflict() -> ConflictError:
        response = httpx.Response(
            409,
            request=httpx.Request("PATCH", "https://backend.composio.dev/patch"),
            json={"error": "version conflict"},
        )
        return ConflictError(
            "Conflict", response=response, body={"error": "version conflict"}
        )

    def test_session_tracks_config_version(self, session):
        assert session.config_version == 7

    def test_session_config_id_none_is_sent_as_null(self):
        client, requests = _transport_client(
            auth=ProjectAuth("ak_test"), base_url="https://backend.composio.dev"
        )
        session = _created_session(client)

        session.update(experimental={"session_config_id": None})

        body = json.loads(requests[-1].content)
        assert body["experimental"] == {"session_config_id": None}

    @pytest.mark.parametrize(
        ("proxy_execute", "expected"),
        [
            ({"enable": True}, {"enable": True}),
            ({"enable": False}, {"enable": False}),
            (True, {"enable": True}),
            (False, {"enable": False}),
            (None, None),
        ],
    )
    def test_proxy_execute_is_sent_as_block(
        self, session, mock_client, proxy_execute, expected
    ):
        session.update(proxy_execute=proxy_execute)
        kwargs = mock_client.tool_router.session.patch.call_args.kwargs
        assert kwargs["proxy_execute"] == expected

    def test_proxy_execute_is_omitted_by_default(self, session, mock_client):
        session.update(toolkits={"enable": ["gmail"]})
        kwargs = mock_client.tool_router.session.patch.call_args.kwargs
        assert kwargs["proxy_execute"] is omit

    def test_instant_policy_is_sent(self, session, mock_client):
        session.update(
            instant={
                "toolkits": {"enable": ["exa"]},
                "return_instant_charge": True,
            }
        )
        kwargs = mock_client.tool_router.session.patch.call_args.kwargs
        assert kwargs["instant"] == {
            "toolkits": {"enable": ["exa"]},
            "return_instant_charge": True,
        }

    def test_instant_can_be_disabled(self, session, mock_client):
        session.update(instant=False)
        assert (
            mock_client.tool_router.session.patch.call_args.kwargs["instant"] is False
        )

    def test_instant_rejects_none(self, session, mock_client):
        with pytest.raises(InvalidParams, match="instant"):
            session.update(instant=None)  # type: ignore[arg-type]
        mock_client.tool_router.session.patch.assert_not_called()

    def test_update_sends_no_precondition_by_default_without_retries(
        self, session, mock_client
    ):
        session.update(toolkits={"enable": ["gmail"]})

        kwargs = mock_client.tool_router.session.patch.call_args.kwargs
        assert kwargs["extra_body"] is None
        assert kwargs["request_options"] == {"max_retries": 0}
        assert session.config_version == 8
        assert session.preload.tools == ["SLACK_SEND_MESSAGE"]

    def test_update_opt_out_sends_no_precondition(self, session, mock_client):
        session.update(toolkits={"enable": ["gmail"]}, expected_config_version=False)

        kwargs = mock_client.tool_router.session.patch.call_args.kwargs
        assert kwargs["extra_body"] is None

    def test_update_sends_an_explicit_expected_version(self, session, mock_client):
        session.update(toolkits={"enable": ["gmail"]}, expected_config_version=9)

        kwargs = mock_client.tool_router.session.patch.call_args.kwargs
        assert kwargs["extra_body"] == {"expected_config_version": 9}

    def test_update_rejects_non_positive_expected_version(self, session, mock_client):
        with pytest.raises(InvalidParams):
            session.update(toolkits={"enable": ["gmail"]}, expected_config_version=0)
        mock_client.tool_router.session.patch.assert_not_called()

    def test_update_passes_null_callback_url_through(self, session, mock_client):
        session.update(manage_connections={"callback_url": None})

        kwargs = mock_client.tool_router.session.patch.call_args.kwargs
        assert kwargs["manage_connections"] == {"callback_url": None}

    @pytest.mark.parametrize("slugs", [["github", "gmail"], []])
    def test_update_sends_toolkit_lists_as_allowlists(self, slugs):
        client, requests = _transport_client(
            auth=ProjectAuth("ak_test"), base_url="https://backend.composio.dev"
        )
        session = _created_session(client)
        session.update(toolkits=slugs)

        assert requests[-1].method == "PATCH"
        assert json.loads(requests[-1].content) == {"toolkits": {"enable": slugs}}

    def test_update_distinguishes_omitted_and_cleared_toolkits(self):
        client, requests = _transport_client(
            auth=ProjectAuth("ak_test"), base_url="https://backend.composio.dev"
        )
        session = _created_session(client)
        session.update(proxy_execute=False)
        assert "toolkits" not in json.loads(requests[-1].content)

        session.update(toolkits=None)
        assert json.loads(requests[-1].content) == {"toolkits": None}

    def test_update_preserves_empty_toolkit_allowlist(self, session, mock_client):
        session.update(toolkits={"enable": []})

        kwargs = mock_client.tool_router.session.patch.call_args.kwargs
        assert kwargs["toolkits"] == {"enable": []}

    def test_update_sends_none_for_cleared_blocks(self, session, mock_client):
        session.update(
            toolkits=None,
            tools=None,
            tags=None,
            auth_configs=None,
            connected_accounts=None,
            preload=None,
            multi_account=None,
            search=None,
            execute=None,
            experimental=None,
        )

        kwargs = mock_client.tool_router.session.patch.call_args.kwargs
        for name in (
            "toolkits",
            "tools",
            "tags",
            "auth_configs",
            "connected_accounts",
            "preload",
            "multi_account",
            "search",
            "execute",
            "experimental",
        ):
            assert kwargs[name] is None, name
        assert kwargs["manage_connections"] is omit
        assert kwargs["workbench"] is omit

    def test_update_conflict_is_typed_and_keeps_local_state(self, session, mock_client):
        preload_before = session.preload
        mock_client.tool_router.session.patch.side_effect = self._conflict()

        with pytest.raises(SessionConfigConflictError) as excinfo:
            session.update(
                toolkits={"enable": ["gmail"]},
                expected_config_version=session.config_version,
            )

        assert "re-fetch" in str(excinfo.value).lower()
        assert "retry" in str(excinfo.value).lower()
        assert excinfo.value.status_code == 409
        assert excinfo.value.session_id == "session_123"
        assert excinfo.value.expected_config_version == 7
        assert session.preload is preload_before
        assert session.config_version == 7

    @pytest.mark.parametrize("opt_out", [{}, {"expected_config_version": False}])
    def test_update_conflict_without_precondition_reports_in_flight_change(
        self, session, mock_client, opt_out
    ):
        config_before = session.config
        mock_client.tool_router.session.patch.side_effect = self._conflict()

        with pytest.raises(SessionConfigConflictError) as excinfo:
            session.update(toolkits={"enable": ["gmail"]}, **opt_out)

        message = str(excinfo.value)
        assert "changed while this update was in flight" in message
        assert "no longer at version" not in message
        assert excinfo.value.expected_config_version is None
        assert session.config is config_before
        assert session.config_version == 7

    def test_two_handles_at_the_same_version(self, tool_router, mock_client):
        mock_client.tool_router.session.patch.return_value.config_version = 8
        first = tool_router.use(session_id="session_123")
        second = tool_router.use(session_id="session_123")
        assert first.config_version == second.config_version == 7

        first.update(
            toolkits={"enable": ["gmail"]},
            expected_config_version=first.config_version,
        )
        assert mock_client.tool_router.session.patch.call_args.kwargs["extra_body"] == {
            "expected_config_version": 7
        }
        assert first.config_version == 8

        mock_client.tool_router.session.patch.side_effect = self._conflict()
        with pytest.raises(SessionConfigConflictError):
            second.update(
                toolkits={"enable": ["slack"]},
                expected_config_version=second.config_version,
            )
        assert second.config_version == 7

        mock_client.tool_router.session.patch.side_effect = None
        mock_client.tool_router.session.retrieve.return_value.config_version = 8
        mock_client.tool_router.session.patch.return_value.config_version = 9
        reread = tool_router.use(session_id="session_123")
        assert reread.config_version == 8
        reread.update(
            toolkits={"enable": ["slack"]},
            expected_config_version=reread.config_version,
        )
        assert mock_client.tool_router.session.patch.call_args.kwargs["extra_body"] == {
            "expected_config_version": 8
        }
        assert reread.config_version == 9


class TestSessionExecuteMeta:
    """``session.execute_meta`` runs a Composio meta tool through the meta
    endpoint and answers in the same shape as ``session.execute``.
    """

    def test_sends_the_slug_and_arguments_to_the_meta_endpoint(self):
        client, requests = _answering_client(_executed_json("completed", None))

        _created_session(client).execute_meta(
            "COMPOSIO_SEARCH_TOOLS",
            arguments={"queries": [{"use_case": "send an email"}]},
        )

        assert len(requests) == 1
        assert requests[0].url.path == (
            "/api/v3.1/tool_router/session/session_123/execute_meta"
        )
        assert json.loads(requests[0].content) == {
            "slug": "COMPOSIO_SEARCH_TOOLS",
            "arguments": {"queries": [{"use_case": "send an email"}]},
        }

    def test_omits_arguments_when_not_passed(self):
        client, requests = _answering_client(_executed_json("completed", None))

        _created_session(client).execute_meta("COMPOSIO_MANAGE_CONNECTIONS")

        assert json.loads(requests[0].content) == {
            "slug": "COMPOSIO_MANAGE_CONNECTIONS"
        }

    @pytest.mark.parametrize(("result_type", "error", "successful"), _EXECUTED_ANSWERS)
    def test_returns_the_session_execute_response(self, result_type, error, successful):
        client, _ = _answering_client(
            {
                **_executed_json(result_type, error),
                "data": {"results": []},
                "instant_charge": {
                    "amount": "0.01",
                    "currency": "USD",
                    "charged_by": "composio",
                },
            }
        )

        result = _created_session(client).execute_meta("COMPOSIO_SEARCH_TOOLS")

        assert isinstance(result, ToolRouterSessionExecuteResponse)
        assert result.result_type == result_type
        assert result.error == error
        assert result.data == {"results": []}
        assert result.log_id == "log"
        assert result.instant_charge is not None
        assert result.instant_charge.amount == "0.01"

    @pytest.mark.parametrize("body", _INVALID_ANSWERS)
    def test_raises_without_a_known_result_type(self, body):
        client, requests = _answering_client(body)

        with pytest.raises(
            ValidationError,
            match="Tool COMPOSIO_SEARCH_TOOLS returned an execute response "
            "without a known result_type",
        ):
            _created_session(client).execute_meta("COMPOSIO_SEARCH_TOOLS")

        assert len(requests) == 1

    def test_slugs_match_the_generated_client(self):
        from composio_client.resources.tool_router.session import SessionResource

        slug_hint = t.get_type_hints(SessionResource.execute_meta)["slug"]
        client_slugs = {
            slug
            for member in t.get_args(slug_hint)
            for slug in t.get_args(member)
            if isinstance(slug, str)
        }

        assert client_slugs
        assert set(t.get_args(ToolRouterSessionMetaToolSlug)) == client_slugs


@pytest.mark.parametrize(
    ("call", "subject"), TestCustomToolBodyRequiresUserInput._BODIES
)
def test_async_local_tool_preserves_approval_request(call, subject):
    import asyncio
    from composio.client._async import AsyncHttpClient
    from composio.core.models._async_sessions import AsyncToolRouterSession

    async def scenario():
        requests_seen = []

        async def respond(request):
            requests_seen.append(request)
            return httpx.Response(200, json=_INPUT_REQUIRED_JSON)

        async with AsyncHttpClient(
            auth=ProjectAuth("test"),
            provider="test",
            http_client=httpx.AsyncClient(transport=httpx.MockTransport(respond)),
            base_url="https://backend.invalid",
        ) as client:
            session = AsyncToolRouterSession(
                client=client,
                provider=None,
                dangerously_allow_auto_upload_download_files=False,
                session_id="session_123",
                mcp=MagicMock(),
                experimental=MagicMock(),
                custom_tools_map=_custom_tool_calling(call),
                user_id="user_123",
            )
            with pytest.raises(ToolInputRequiredError) as raised:
                await session.execute("SEND_WELCOME_EMAIL", arguments={})

            assert f"{subject} requires user input" in raised.value.message
            assert raised.value.request_state == "opaque-state-token"
            assert list(raised.value.input_requests) == ["approval_1"]
            assert len(requests_seen) == 1

    asyncio.run(scenario())
