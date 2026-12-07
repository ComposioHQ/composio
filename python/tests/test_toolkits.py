"""Tests for ``composio.toolkits``."""

import asyncio
import json
from unittest.mock import Mock

import httpx
import pytest
from composio_client import ProjectAuth, omit

from composio.client import HttpClient
from composio.client._async import AsyncHttpClient
from composio.core.models._async_resources import AsyncToolkits
from composio.core.models.base import allow_tracking
from composio.core.models.toolkits import Toolkits
from tests.conftest import mock_http_client


@pytest.fixture
def mock_client() -> Mock:
    client = mock_http_client()
    client.toolkits = Mock()
    client.connected_accounts = Mock()
    return client


@pytest.fixture
def toolkits(mock_client: Mock) -> Toolkits:
    return Toolkits(client=mock_client)


class TestToolkitsGetMany:
    def test_get_many_by_slugs(self, toolkits, mock_client):
        mock_client.toolkits.retrieve_multi.return_value = Mock(items=["gh", "sl"])

        result = toolkits.get_many(("github", "slack"))

        assert result == ["gh", "sl"]
        mock_client.toolkits.retrieve_multi.assert_called_once_with(
            toolkits=["github", "slack"],
            category=omit,
            managed_by=omit,
            sort_by=omit,
            limit=omit,
            cursor=omit,
        )

    def test_get_many_forwards_filters(self, toolkits, mock_client):
        toolkits.get_many(
            ["github"],
            category="developer-tools",
            managed_by="composio",
            sort_by="usage",
            limit=10,
            cursor="c1",
        )

        mock_client.toolkits.retrieve_multi.assert_called_once_with(
            toolkits=["github"],
            category="developer-tools",
            managed_by="composio",
            sort_by="usage",
            limit=10,
            cursor="c1",
        )


class TestToolkitsChangelog:
    def test_changelog(self, toolkits, mock_client):
        mock_client.toolkits.retrieve_changelog.return_value = "changelog"

        assert toolkits.changelog() == "changelog"
        mock_client.toolkits.retrieve_changelog.assert_called_once_with()


class TestToolkitsScopes:
    def test_recommend_scopes_passes_params_through(self, toolkits, mock_client):
        mock_client.toolkits.recommend_scopes.return_value = "recommendation"

        result = toolkits.recommend_scopes(
            "gmail",
            tools=["GMAIL_SEND_EMAIL"],
            auth_scheme="OAUTH2",
            grant_context={"account_type": "Google Workspace"},
            available_scopes=["openid"],
        )

        assert result == "recommendation"
        mock_client.toolkits.recommend_scopes.assert_called_once_with(
            "gmail",
            tools=["GMAIL_SEND_EMAIL"],
            auth_scheme="OAUTH2",
            grant_context={"account_type": "Google Workspace"},
            available_scopes=["openid"],
        )

    def test_list_grant_contexts_passes_params_through(self, toolkits, mock_client):
        mock_client.toolkits.retrieve_scopes_grant_context.return_value = "contexts"

        result = toolkits.list_grant_contexts(
            "gmail", auth_scheme="OAUTH2", toolkit_version="20250909_00"
        )

        assert result == "contexts"
        mock_client.toolkits.retrieve_scopes_grant_context.assert_called_once_with(
            "gmail", auth_scheme="OAUTH2", toolkit_version="20250909_00"
        )

    def test_list_grant_contexts_without_params(self, toolkits, mock_client):
        toolkits.list_grant_contexts("gmail")

        mock_client.toolkits.retrieve_scopes_grant_context.assert_called_once_with(
            "gmail"
        )


class TestToolkitsAuthorize:
    """The backend retired ``POST /connected_accounts`` for Composio-managed
    OAuth auth configs, so ``authorize()`` must start the connection through
    the link endpoint."""

    @pytest.fixture(autouse=True)
    def disable_tracking(self):
        token = allow_tracking.set(False)
        yield
        allow_tracking.reset(token)

    @staticmethod
    def _backend(requests: list, *, managed: bool = True):
        def respond(request: httpx.Request) -> httpx.Response:
            route = f"{request.method} {request.url.path.split('/', 3)[-1]}"
            requests.append(route)
            if route == "GET auth_configs":
                return httpx.Response(
                    200,
                    json={
                        "items": [
                            {
                                "id": "ac_managed",
                                "created_at": "2026-01-01T00:00:00Z",
                                "auth_scheme": "OAUTH2" if managed else "S2S_OAUTH2",
                                "is_composio_managed": managed,
                            }
                        ],
                        "next_cursor": None,
                        "total_pages": 1,
                        "current_page": 1,
                        "total_items": 1,
                    },
                )
            if route == "GET connected_accounts":
                return httpx.Response(
                    200,
                    json={
                        "items": [],
                        "next_cursor": None,
                        "total_pages": 0,
                        "current_page": 1,
                        "total_items": 0,
                    },
                )
            if route == "POST connected_accounts/link":
                assert json.loads(request.content) == {
                    "user_id": "user_1",
                    "auth_config_id": "ac_managed",
                }
                return httpx.Response(
                    201,
                    json={
                        "link_token": "lt_1",
                        "redirect_url": "https://connect.composio.dev/link/lt_1",
                        "expires_at": "2026-12-05T00:10:00Z",
                        "connected_account_id": "ca_new",
                    },
                )
            if route == "POST connected_accounts" and not managed:
                return httpx.Response(
                    201,
                    json={
                        "id": "ca_new",
                        "connection_data": {"val": {"status": "ACTIVE"}},
                    },
                )
            return httpx.Response(
                400, json={"error": {"message": f"retired: {route}", "status": 400}}
            )

        return respond

    @staticmethod
    def _assert_request(request, requests, managed):
        assert request.id == "ca_new"
        if managed:
            assert request.redirect_url == "https://connect.composio.dev/link/lt_1"
            assert "POST connected_accounts/link" in requests
            assert "POST connected_accounts" not in requests
        else:
            assert request.status == "ACTIVE"
            assert request.redirect_url is None
            assert "POST connected_accounts" in requests
            assert "POST connected_accounts/link" not in requests

    @pytest.mark.parametrize("managed", [True, False], ids=["managed_oauth", "s2s"])
    def test_authorize_routes_connection(self, managed):
        requests: list = []
        client = HttpClient(
            provider="test",
            auth=ProjectAuth("test-api-key"),
            base_url="https://backend.invalid",
            http_client=httpx.Client(
                transport=httpx.MockTransport(self._backend(requests, managed=managed))
            ),
            max_retries=0,
        )

        request = Toolkits(client=client).authorize(user_id="user_1", toolkit="github")

        self._assert_request(request, requests, managed)

    @pytest.mark.parametrize("managed", [True, False], ids=["managed_oauth", "s2s"])
    def test_async_authorize_routes_connection(self, managed):
        requests: list = []

        async def exercise():
            http = httpx.AsyncClient(
                transport=httpx.MockTransport(self._backend(requests, managed=managed))
            )
            async with AsyncHttpClient(
                provider="test",
                auth=ProjectAuth("test-api-key"),
                base_url="https://backend.invalid",
                http_client=http,
                max_retries=0,
            ) as client:
                return await AsyncToolkits(client).authorize(
                    user_id="user_1", toolkit="github"
                )

        request = asyncio.run(exercise())

        self._assert_request(request, requests, managed)
