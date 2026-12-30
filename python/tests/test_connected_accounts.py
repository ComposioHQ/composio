import logging
import time
import typing as t
import warnings
from unittest.mock import Mock, patch

import httpx
import pytest
from composio_client import (
    BadRequestError,
    ConflictError,
    ProjectAuth,
    RateLimitError,
    omit,
)

from composio import exceptions
from composio.client import HttpClient
from composio.core.models.connected_accounts import (
    AuthScheme,
    ConnectedAccounts,
    ConnectionRequest,
)


def _set_initiate_response(mock_client, body, headers=None):
    """SEC-339: route an `initiate()` mock response through the
    ``with_raw_response.create`` surface that the SDK consumes for
    deprecation-header gating.

    ``headers`` defaults to ``None`` (no Deprecation header → no warning,
    matching custom-auth-config / non-OAuth-scheme behavior). Pass
    ``{"Deprecation": "@..."}`` to simulate the apollo retiring branch.
    """
    raw = Mock()
    raw.parse.return_value = body
    raw.headers = headers or {}
    mock_client.connected_accounts.with_raw_response.create.return_value = raw
    return raw


class TestAuthScheme:
    def test_oauth2_with_access_token_sets_active_status(self):
        scheme = AuthScheme()
        options = {"access_token": "test_token", "refresh_token": "test_refresh"}

        state = scheme.oauth2(options)  # ty: ignore[invalid-argument-type]

        assert state["auth_scheme"] == "OAUTH2"
        assert state["val"]["access_token"] == "test_token"  # ty: ignore[invalid-typed-dict-key]
        assert state["val"]["refresh_token"] == "test_refresh"  # ty: ignore[invalid-typed-dict-key]
        assert state["val"]["status"] == "ACTIVE"

    def test_oauth2_without_access_token_sets_initializing_status(self):
        scheme = AuthScheme()
        options = {"client_id": "id", "client_secret": "secret"}

        state = scheme.oauth2(options)  # ty: ignore[invalid-argument-type]

        assert state["auth_scheme"] == "OAUTH2"
        assert state["val"]["client_id"] == "id"  # ty: ignore[invalid-typed-dict-key]
        assert state["val"]["client_secret"] == "secret"  # ty: ignore[invalid-typed-dict-key]
        assert state["val"]["status"] == "INITIALIZING"

    def test_oauth2_with_empty_access_token_sets_initializing_status(self):
        scheme = AuthScheme()
        state = scheme.oauth2({"access_token": ""})  # ty: ignore[invalid-argument-type]

        assert state["val"]["status"] == "INITIALIZING"

    def test_oauth2_honors_explicit_status_override(self):
        scheme = AuthScheme()
        state = scheme.oauth2({"access_token": "test_token", "status": "INITIALIZING"})  # ty: ignore[invalid-argument-type]

        assert state["val"]["status"] == "INITIALIZING"

    def test_oauth1_with_both_tokens_sets_active_status(self):
        scheme = AuthScheme()
        state = scheme.oauth1({"oauth_token": "tok", "oauth_token_secret": "secret"})  # ty: ignore[invalid-argument-type]

        assert state["auth_scheme"] == "OAUTH1"
        assert state["val"]["oauth_token"] == "tok"  # ty: ignore[invalid-typed-dict-key]
        assert state["val"]["oauth_token_secret"] == "secret"  # ty: ignore[invalid-typed-dict-key]
        assert state["val"]["status"] == "ACTIVE"

    def test_oauth1_without_secret_sets_initializing_status(self):
        scheme = AuthScheme()
        state = scheme.oauth1({"oauth_token": "tok"})  # ty: ignore[invalid-argument-type]

        assert state["auth_scheme"] == "OAUTH1"
        assert state["val"]["status"] == "INITIALIZING"

    def test_oauth1_with_empty_token_sets_initializing_status(self):
        scheme = AuthScheme()
        state = scheme.oauth1({"oauth_token": "", "oauth_token_secret": "secret"})  # ty: ignore[invalid-argument-type]

        assert state["val"]["status"] == "INITIALIZING"

    def test_oauth1_honors_explicit_status_override(self):
        scheme = AuthScheme()
        state = scheme.oauth1(
            {
                "oauth_token": "tok",
                "oauth_token_secret": "secret",
                "status": "INITIALIZING",
            }  # ty: ignore[invalid-argument-type]
        )

        assert state["val"]["status"] == "INITIALIZING"

    @pytest.mark.parametrize(
        "method_name, expected_auth_scheme, expected_status",
        [
            ("api_key", "API_KEY", "ACTIVE"),
            ("basic", "BASIC", "ACTIVE"),
            ("bearer_token", "BEARER_TOKEN", "ACTIVE"),
            ("google_service_account", "GOOGLE_SERVICE_ACCOUNT", "ACTIVE"),
            ("no_auth", "NO_AUTH", "ACTIVE"),
            ("calcom_auth", "CALCOM_AUTH", "ACTIVE"),
            ("billcom_auth", "BILLCOM_AUTH", "ACTIVE"),
            ("basic_with_jwt", "BASIC_WITH_JWT", "ACTIVE"),
        ],
    )
    def test_auth_scheme_helpers_set_expected_auth_scheme_and_status(
        self, method_name, expected_auth_scheme, expected_status
    ):
        scheme = AuthScheme()
        method = getattr(scheme, method_name)
        options = {"foo": "bar"}

        state = method(options)  # type: ignore[misc]

        assert state["auth_scheme"] == expected_auth_scheme
        assert state["val"]["foo"] == "bar"
        assert state["val"]["status"] == expected_status


class TestConnectionRequestPolling:
    """Backoff and 429 handling, on a fake clock that only ``sleep`` moves."""

    @staticmethod
    def _clock(monkeypatch):
        clock = {"now": 0.0, "wall_offset": 0.0}
        monkeypatch.setattr(time, "monotonic", lambda: clock["now"])
        monkeypatch.setattr(time, "time", lambda: clock["now"] + clock["wall_offset"])
        monkeypatch.setattr(
            time, "sleep", lambda s: clock.__setitem__("now", clock["now"] + s)
        )
        return clock

    @staticmethod
    def _rate_limited(retry_after=None):
        headers = {} if retry_after is None else {"retry-after": retry_after}
        request = httpx.Request("GET", "https://backend.invalid")
        response = httpx.Response(429, headers=headers, request=request)
        return RateLimitError("slow down", response=response, body=None)

    @staticmethod
    def _request(client):
        return ConnectionRequest(
            id="conn-1", status="PENDING", redirect_url=None, client=client
        )

    def _poll_times(self, monkeypatch, timeout):
        clock = self._clock(monkeypatch)
        times = []
        pending = Mock(status="PENDING")

        def retrieve(nanoid):
            times.append(clock["now"])
            return pending

        client = Mock()
        client.connected_accounts.retrieve.side_effect = retrieve
        with pytest.raises(exceptions.ComposioSDKTimeoutError):
            self._request(client).wait_for_connection(timeout=timeout)
        return times

    def test_backs_off_from_1s_to_a_5s_cap(self, monkeypatch):
        times = self._poll_times(monkeypatch, 30.0)
        assert times[:7] == [0.0, 1.0, 2.5, 4.75, 8.125, 13.125, 18.125]

    def test_sends_about_16_requests_in_the_default_wait(self, monkeypatch):
        assert len(self._poll_times(monkeypatch, 60.0)) == 16

    def test_polls_one_last_time_at_the_deadline(self, monkeypatch):
        assert self._poll_times(monkeypatch, 3.0) == [0.0, 1.0, 2.5, 3.0]

    @pytest.mark.parametrize("jump", [-60.0, 60.0])
    def test_a_system_clock_jump_does_not_change_the_timeout(self, monkeypatch, jump):
        clock = self._clock(monkeypatch)
        client = Mock()

        def retrieve(nanoid):
            if clock["now"] > 0:
                clock["wall_offset"] = jump
            return Mock(status="PENDING")

        client.connected_accounts.retrieve.side_effect = retrieve
        with pytest.raises(exceptions.ComposioSDKTimeoutError):
            self._request(client).wait_for_connection(timeout=3.0)

        assert clock["now"] == 3.0

    def test_waits_as_long_as_a_429_asks_then_keeps_polling(self, monkeypatch):
        clock = self._clock(monkeypatch)
        active = Mock(status="ACTIVE")
        client = Mock()
        client.connected_accounts.retrieve.side_effect = [
            self._rate_limited("10"),
            active,
        ]

        assert self._request(client).wait_for_connection(timeout=60.0) is active
        assert clock["now"] == 10.0

    @pytest.mark.parametrize(
        "timeout,retry_after,elapsed", [(1.0, "3", 6.0), (25.0, "10", 25.0)]
    )
    def test_does_not_restart_client_retries_after_timeout(
        self, monkeypatch, timeout, retry_after, elapsed
    ):
        clock = self._clock(monkeypatch)
        requests = []

        def handler(request):
            requests.append(request)
            return httpx.Response(
                429,
                headers={"retry-after": retry_after},
                json={"error": {"message": "x"}},
            )

        client = HttpClient(
            provider="test",
            auth=ProjectAuth("test-api-key"),
            base_url="https://backend.invalid",
            http_client=httpx.Client(transport=httpx.MockTransport(handler)),
        )

        with pytest.raises(exceptions.ComposioSDKTimeoutError):
            self._request(client).wait_for_connection(timeout=timeout)

        assert clock["now"] == elapsed
        assert len(requests) == 3

    def test_waiting_by_id_survives_a_429_on_its_first_request(self, monkeypatch):
        clock = self._clock(monkeypatch)
        active = Mock(status="ACTIVE")
        client = Mock()
        client.connected_accounts.retrieve.side_effect = [
            self._rate_limited("10"),
            active,
        ]

        result = ConnectedAccounts(client=client).wait_for_connection(
            id="conn-1", timeout=60.0
        )

        assert result is active
        assert clock["now"] == 10.0
        client.connected_accounts.retrieve.assert_called_with(nanoid="conn-1")

    def test_waiting_by_id_sends_one_request_when_already_active(self, monkeypatch):
        self._clock(monkeypatch)
        client = Mock()
        client.connected_accounts.retrieve.return_value = Mock(status="ACTIVE")

        ConnectedAccounts(client=client).wait_for_connection(id="conn-1", timeout=60.0)

        assert client.connected_accounts.retrieve.call_count == 1

    def test_a_nan_timeout_times_out_after_one_poll(self, monkeypatch):
        clock = self._clock(monkeypatch)
        client = Mock()
        client.connected_accounts.retrieve.return_value = Mock(status="PENDING")

        with pytest.raises(exceptions.ComposioSDKTimeoutError):
            self._request(client).wait_for_connection(timeout=float("nan"))

        assert clock["now"] == 0.0
        assert client.connected_accounts.retrieve.call_count == 1

    @pytest.mark.parametrize("retry_after", ["5", "60"])
    def test_does_not_repoll_at_the_deadline_after_a_429(
        self, monkeypatch, retry_after
    ):
        clock = self._clock(monkeypatch)
        client = Mock()
        client.connected_accounts.retrieve.side_effect = self._rate_limited(retry_after)

        with pytest.raises(exceptions.ComposioSDKTimeoutError):
            self._request(client).wait_for_connection(timeout=5.0)

        assert clock["now"] == 5.0
        assert client.connected_accounts.retrieve.call_count == 1

    def test_reads_a_date_format_retry_after(self, monkeypatch):
        clock = self._clock(monkeypatch)
        # 1,000,000 seconds after the epoch, which is where the clock starts here.
        clock["now"] = 1_000_000.0
        client = Mock()
        client.connected_accounts.retrieve.side_effect = [
            self._rate_limited("Mon, 12 Jan 1970 13:47:00 GMT"),
            Mock(status="ACTIVE"),
        ]

        self._request(client).wait_for_connection(timeout=60.0)

        assert clock["now"] == 1_000_020.0

    @pytest.mark.parametrize(
        "retry_after", [None, "soon", "nan", "inf", "Thu, 01 Jan 1970 00:00:00 GMT"]
    )
    def test_keeps_its_usual_delay_without_a_usable_retry_after(
        self, monkeypatch, retry_after
    ):
        clock = self._clock(monkeypatch)
        client = Mock()
        client.connected_accounts.retrieve.side_effect = [
            self._rate_limited(retry_after),
            Mock(status="ACTIVE"),
        ]

        self._request(client).wait_for_connection(timeout=60.0)

        assert clock["now"] == 1.0


class TestConnectionRequest:
    def test_wait_for_connection_returns_when_active(self, monkeypatch):
        mock_client = Mock()
        pending = Mock()
        pending.status = "PENDING"
        active = Mock()
        active.status = "ACTIVE"
        mock_client.connected_accounts.retrieve.side_effect = [pending, active]

        req = ConnectionRequest(
            id="conn-123",
            status="PENDING",
            redirect_url=None,
            client=mock_client,
        )

        # Control time to avoid real sleep. Use a monotonic counter instead of a
        # finite list, because other code (e.g. tracing) may also call time.monotonic().
        current_time = {"value": 0.0}

        def fake_time():
            value = current_time["value"]
            current_time["value"] += 0.1
            return value

        monkeypatch.setattr(time, "monotonic", fake_time)
        monkeypatch.setattr(time, "sleep", lambda *_args, **_kwargs: None)

        result = req.wait_for_connection(timeout=1.0)

        assert result is active
        assert req.status == "ACTIVE"
        assert mock_client.connected_accounts.retrieve.call_count == 2
        mock_client.connected_accounts.retrieve.assert_called_with(nanoid="conn-123")

    def test_wait_for_connection_times_out(self, monkeypatch):
        mock_client = Mock()
        pending = Mock()
        pending.status = "PENDING"
        mock_client.connected_accounts.retrieve.return_value = pending

        req = ConnectionRequest(
            id="conn-timeout",
            status="PENDING",
            redirect_url=None,
            client=mock_client,
        )

        # Simulate time moving forward until the timeout is exceeded. Again, use
        # a monotonic counter so extra calls to time.monotonic() do not exhaust test
        # data.
        current_time = {"value": 0.0}

        def fake_time():
            value = current_time["value"]
            current_time["value"] += 0.6
            return value

        monkeypatch.setattr(time, "monotonic", fake_time)
        monkeypatch.setattr(time, "sleep", lambda *_args, **_kwargs: None)

        with pytest.raises(exceptions.ComposioSDKTimeoutError) as excinfo:
            req.wait_for_connection(timeout=1.0)

        assert "Timeout while waiting for connection conn-timeout" in str(excinfo.value)

    @pytest.mark.parametrize("terminal_status", ["FAILED", "EXPIRED", "REVOKED"])
    def test_wait_for_connection_fails_fast_on_terminal_status(
        self, monkeypatch, terminal_status
    ):
        mock_client = Mock()
        terminal = Mock()
        terminal.status = terminal_status
        mock_client.connected_accounts.retrieve.return_value = terminal

        req = ConnectionRequest(
            id="conn-terminal",
            status="PENDING",
            redirect_url=None,
            client=mock_client,
        )

        # Patch `time.monotonic` defensively — matches sibling tests.
        current_time = {"value": 0.0}

        def fake_time():
            value = current_time["value"]
            current_time["value"] += 0.1
            return value

        monkeypatch.setattr(time, "monotonic", fake_time)
        monkeypatch.setattr(time, "sleep", lambda *_args, **_kwargs: None)

        with pytest.raises(exceptions.SDKError) as excinfo:
            req.wait_for_connection(timeout=10.0)

        assert "conn-terminal" in str(excinfo.value)
        assert terminal_status in str(excinfo.value)
        # One retrieve call only — no polling once we hit a terminal state.
        assert mock_client.connected_accounts.retrieve.call_count == 1

    def test_wait_for_connection_does_not_treat_inactive_as_terminal(self, monkeypatch):
        mock_client = Mock()
        inactive = Mock()
        inactive.status = "INACTIVE"
        active = Mock()
        active.status = "ACTIVE"
        mock_client.connected_accounts.retrieve.side_effect = [inactive, active]

        req = ConnectionRequest(
            id="conn-inactive-recover",
            status="PENDING",
            redirect_url=None,
            client=mock_client,
        )

        current_time = {"value": 0.0}

        def fake_time():
            value = current_time["value"]
            current_time["value"] += 0.1
            return value

        monkeypatch.setattr(time, "monotonic", fake_time)
        monkeypatch.setattr(time, "sleep", lambda *_args, **_kwargs: None)

        result = req.wait_for_connection(timeout=1.0)

        assert result is active
        assert req.status == "ACTIVE"
        assert mock_client.connected_accounts.retrieve.call_count == 2

    def test_from_id_uses_client_retrieve(self):
        mock_client = Mock()
        retrieved = Mock()
        retrieved.status = "PENDING"
        mock_client.connected_accounts.retrieve.return_value = retrieved

        req = ConnectionRequest.from_id("conn-from-id", client=mock_client)

        mock_client.connected_accounts.retrieve.assert_called_once_with(
            nanoid="conn-from-id"
        )
        assert req.id == "conn-from-id"
        assert req.status == "PENDING"
        assert req.redirect_url is None


class TestConnectedAccounts:
    @pytest.fixture
    def mock_client(self):
        client = Mock()
        client.connected_accounts.retrieve = Mock()
        client.connected_accounts.list = Mock()
        client.connected_accounts.delete = Mock()
        client.connected_accounts.update_status = Mock()
        client.connected_accounts.refresh = Mock()
        client.connected_accounts.create = Mock()
        client.connected_accounts.patch = Mock()
        client.link.create = Mock()
        return client

    @pytest.fixture
    def connected_accounts(self, mock_client):
        return ConnectedAccounts(client=mock_client)

    def test_methods_delegate_to_client(self, connected_accounts, mock_client):
        connected_accounts.get("ca_1")
        connected_accounts.list(user_ids=["user-1"])
        connected_accounts.delete("ca_2", revoke_on_delete=True)
        connected_accounts.update_status("ca_3", enabled=False)

        mock_client.connected_accounts.retrieve.assert_called_once_with("ca_1")
        mock_client.connected_accounts.list.assert_called_once_with(user_ids=["user-1"])
        mock_client.connected_accounts.delete.assert_called_once_with(
            "ca_2", revoke_on_delete=True
        )
        mock_client.connected_accounts.update_status.assert_called_once_with(
            "ca_3", enabled=False
        )

    def test_refresh_is_deprecated_and_delegates(self, connected_accounts, mock_client):
        mock_client.connected_accounts.refresh.return_value = {"status": "ok"}

        with pytest.warns(
            exceptions.ComposioDeprecationWarning, match="refresh\\(\\) is deprecated"
        ):
            result = connected_accounts.refresh(
                "conn-1", query_redirect_url="https://example.com/callback"
            )

        assert result == {"status": "ok"}
        mock_client.connected_accounts.refresh.assert_called_once_with(
            "conn-1", query_redirect_url="https://example.com/callback"
        )

    def test_refresh_forwards_request_options(self, connected_accounts, mock_client):
        with pytest.warns(exceptions.ComposioDeprecationWarning):
            connected_accounts.refresh("conn-1", timeout=3)  # type: ignore[call-arg]

        mock_client.connected_accounts.refresh.assert_called_once_with(
            "conn-1", timeout=3
        )

    def test_refresh_ignores_removed_validate_credentials(
        self, connected_accounts, mock_client
    ):
        with pytest.warns(exceptions.ComposioDeprecationWarning) as record:
            connected_accounts.refresh("conn-1", validate_credentials=True)

        assert any("validate_credentials" in str(w.message) for w in record)
        mock_client.connected_accounts.refresh.assert_called_once_with("conn-1")

    def test_revoke_delegates_to_client(self, connected_accounts, mock_client):
        mock_client.connected_accounts.revoke.return_value = {"revoked_tokens": []}

        result = connected_accounts.revoke("conn-1")

        assert result == {"revoked_tokens": []}
        mock_client.connected_accounts.revoke.assert_called_once_with("conn-1")

    def test_revoke_maps_400_to_not_supported(self, connected_accounts, mock_client):
        mock_client.connected_accounts.revoke.side_effect = _make_status_error(
            BadRequestError, "toolkit does not support revocation"
        )

        with pytest.raises(
            exceptions.ComposioConnectedAccountRevocationNotSupportedError
        ) as info:
            connected_accounts.revoke("conn-1")

        assert "conn-1" in str(info.value)
        assert "toolkit does not support revocation" in str(info.value)
        assert isinstance(info.value.__cause__, BadRequestError)

    def test_revoke_maps_409_to_not_revokable(self, connected_accounts, mock_client):
        mock_client.connected_accounts.revoke.side_effect = _make_status_error(
            ConflictError, "connection is not ACTIVE"
        )

        with pytest.raises(
            exceptions.ComposioConnectedAccountNotRevokableError
        ) as info:
            connected_accounts.revoke("conn-1")

        assert "not in a revokable state" in str(info.value)
        assert isinstance(info.value.__cause__, ConflictError)

    def test_revoke_does_not_swallow_other_errors(
        self, connected_accounts, mock_client
    ):
        mock_client.connected_accounts.revoke.side_effect = RuntimeError("boom")

        with pytest.raises(RuntimeError):
            connected_accounts.revoke("conn-1")

    def test_complete_auth_delegates_to_client(self, connected_accounts, mock_client):
        mock_client.connected_accounts.complete_auth.return_value = {
            "connected_account_id": "ca_1",
            "toolkit_slug": "github",
        }

        result = connected_accounts.complete_auth(
            user_id="user-1", session_uri="session-abc"
        )

        assert result == {"connected_account_id": "ca_1", "toolkit_slug": "github"}
        mock_client.connected_accounts.complete_auth.assert_called_once_with(
            user_id="user-1", session_uri="session-abc"
        )

    def test_enable_and_disable_partials(self, connected_accounts, mock_client):
        connected_accounts.enable("conn-1")
        connected_accounts.disable("conn-2")

        mock_client.connected_accounts.update_status.assert_any_call(
            "conn-1", enabled=True
        )
        mock_client.connected_accounts.update_status.assert_any_call(
            "conn-2", enabled=False
        )

    def test_initiate_raises_when_multiple_accounts_and_not_allow_multiple(
        self, connected_accounts, mock_client
    ):
        mock_accounts = Mock()
        mock_accounts.items = [Mock(), Mock()]
        mock_client.connected_accounts.list.return_value = mock_accounts

        with pytest.raises(exceptions.ComposioMultipleConnectedAccountsError):
            connected_accounts.initiate(
                user_id="user-1", auth_config_id="auth-1", allow_multiple=False
            )

    def test_initiate_filters_by_active_status_when_checking_existing_accounts(
        self, connected_accounts, mock_client
    ):
        """
        Test that initiate only considers ACTIVE accounts when checking for duplicates.
        This ensures expired or inactive accounts don't block new connection creation.
        """
        mock_accounts = Mock()
        mock_accounts.items = []
        mock_client.connected_accounts.list.return_value = mock_accounts

        mock_response = Mock()
        mock_response.id = "conn-123"
        mock_response.connection_data.val.status = "PENDING"
        mock_response.connection_data.val.redirect_url = "https://redirect"
        _set_initiate_response(mock_client, mock_response)

        connected_accounts.initiate(user_id="user-1", auth_config_id="auth-1")

        # Verify that list is called with statuses=["ACTIVE"] to filter only active accounts
        mock_client.connected_accounts.list.assert_called_once_with(
            user_ids=["user-1"], auth_config_ids=["auth-1"], statuses=["ACTIVE"]
        )

    def test_initiate_warns_and_creates_when_allow_multiple(
        self, connected_accounts, mock_client, caplog
    ):
        mock_accounts = Mock()
        mock_accounts.items = [Mock(), Mock()]
        mock_client.connected_accounts.list.return_value = mock_accounts

        mock_response = Mock()
        mock_response.id = "conn-123"
        mock_response.connection_data.val.status = "PENDING"
        mock_response.connection_data.val.redirect_url = "https://redirect"
        _set_initiate_response(mock_client, mock_response)

        config = {
            "auth_scheme": "API_KEY",
            "val": {"key": "secret", "status": "ACTIVE"},
        }

        with caplog.at_level(logging.WARNING):
            result = connected_accounts.initiate(
                user_id="user-1",
                auth_config_id="auth-1",
                callback_url="https://cb",
                allow_multiple=True,
                config=config,
            )

        mock_client.connected_accounts.list.assert_called_once_with(
            user_ids=["user-1"], auth_config_ids=["auth-1"], statuses=["ACTIVE"]
        )
        call_kwargs = (
            mock_client.connected_accounts.with_raw_response.create.call_args.kwargs
        )
        assert call_kwargs["auth_config"] == {"id": "auth-1"}
        assert call_kwargs["connection"]["user_id"] == "user-1"
        assert call_kwargs["connection"]["callback_url"] == "https://cb"
        assert call_kwargs["connection"]["state"] == config

        assert isinstance(result, ConnectionRequest)
        assert result.id == "conn-123"
        assert result.status == "PENDING"
        assert result.redirect_url == "https://redirect"
        assert "[Warn:AllowMultiple] Multiple connected accounts found" in caplog.text

    def test_link_builds_payload_and_returns_connection_request(
        self, connected_accounts, mock_client
    ):
        # link() now mirrors initiate() and pre-flights list() to enforce the
        # allow_multiple guard; default to no existing connections here.
        no_accounts = Mock()
        no_accounts.items = []
        mock_client.connected_accounts.list.return_value = no_accounts

        mock_response = Mock()
        mock_response.connected_account_id = "conn-999"
        mock_response.redirect_url = "https://redirect"
        mock_client.link.create.return_value = mock_response

        result = connected_accounts.link(
            user_id="user-1",
            auth_config_id="auth-1",
            callback_url="https://cb",
        )

        call_kwargs = mock_client.link.create.call_args.kwargs
        assert call_kwargs["auth_config_id"] == "auth-1"
        assert call_kwargs["user_id"] == "user-1"
        assert call_kwargs["callback_url"] == "https://cb"

        assert isinstance(result, ConnectionRequest)
        assert result.id == "conn-999"
        assert result.status == "INITIATED"
        assert result.redirect_url == "https://redirect"

    def test_link_omits_callback_url_when_not_provided(
        self, connected_accounts, mock_client
    ):
        no_accounts = Mock()
        no_accounts.items = []
        mock_client.connected_accounts.list.return_value = no_accounts

        mock_response = Mock()
        mock_response.connected_account_id = "conn-000"
        mock_response.redirect_url = None
        mock_client.link.create.return_value = mock_response

        connected_accounts.link(user_id="user-1", auth_config_id="auth-1")

        call_kwargs = mock_client.link.create.call_args.kwargs
        assert call_kwargs["auth_config_id"] == "auth-1"
        assert call_kwargs["user_id"] == "user-1"
        assert call_kwargs["callback_url"] is omit

    def test_link_raises_when_active_connection_exists_and_not_allow_multiple(
        self, connected_accounts, mock_client
    ):
        """link() guards against duplicate connections, mirroring initiate()."""
        existing = Mock()
        existing.items = [Mock()]
        mock_client.connected_accounts.list.return_value = existing

        with pytest.raises(exceptions.ComposioMultipleConnectedAccountsError):
            connected_accounts.link(user_id="user-1", auth_config_id="auth-1")

        mock_client.connected_accounts.list.assert_called_once_with(
            user_ids=["user-1"], auth_config_ids=["auth-1"], statuses=["ACTIVE"]
        )
        mock_client.link.create.assert_not_called()

    def test_link_skips_guard_when_allow_multiple_is_true(
        self, connected_accounts, mock_client
    ):
        """allow_multiple=True bypasses the guard and proceeds with link.create."""
        existing = Mock()
        existing.items = [Mock()]
        mock_client.connected_accounts.list.return_value = existing

        mock_response = Mock()
        mock_response.connected_account_id = "conn-new"
        mock_response.redirect_url = "https://redirect"
        mock_client.link.create.return_value = mock_response

        result = connected_accounts.link(
            user_id="user-1",
            auth_config_id="auth-1",
            alias="work",
            allow_multiple=True,
        )

        call_kwargs = mock_client.link.create.call_args.kwargs
        assert call_kwargs["alias"] == "work"
        assert result.id == "conn-new"

    def test_initiate_with_oauth2_tokens_returns_active_connection_request(
        self, connected_accounts, mock_client
    ):
        mock_accounts = Mock()
        mock_accounts.items = []
        mock_client.connected_accounts.list.return_value = mock_accounts

        mock_response = Mock()
        mock_response.id = "conn-active"
        mock_response.connection_data.val.status = "ACTIVE"
        mock_response.connection_data.val.redirect_url = None
        _set_initiate_response(mock_client, mock_response)

        scheme = AuthScheme()
        config = scheme.oauth2(
            {"access_token": "tok", "refresh_token": "ref", "expires_in": 3600}  # ty: ignore[invalid-argument-type]
        )

        result = connected_accounts.initiate(
            user_id="user-1", auth_config_id="auth-1", config=config
        )

        assert isinstance(result, ConnectionRequest)
        assert result.id == "conn-active"
        assert result.status == "ACTIVE"
        assert result.redirect_url is None

    def test_wait_for_connection_delegates_to_connection_request(self, mock_client):
        connected_accounts = ConnectedAccounts(client=mock_client)

        with patch(
            "composio.core.models.connected_accounts.ConnectionRequest.wait_for_connection",
            return_value="connected",
        ) as mock_wait:
            result = connected_accounts.wait_for_connection(id="conn-123", timeout=42.0)

        mock_wait.assert_called_once_with(timeout=42.0)
        assert result == "connected"
        # The wait does all the fetching, so its 429 handling covers every request.
        mock_client.connected_accounts.retrieve.assert_not_called()


def _make_status_error(error_type: t.Type[Exception], message: str):
    """Build an ``APIStatusError`` subclass instance for testing error mappers.

    The composio_client error constructor signatures are internal — rather
    than depend on them, we stub a minimal object that ``str(error)``
    surfaces the message and which is recognized as the given type by
    ``isinstance``. This mirrors how production responses arrive: the error
    class with a message body.
    """
    error = error_type.__new__(error_type)
    Exception.__init__(error, message)
    return error


def _make_bad_request_error(message: str):
    """Build a BadRequestError instance for testing the error mapper."""
    from composio_client import BadRequestError

    return _make_status_error(BadRequestError, message)


class TestConnectedAccountsAcl:
    """Tests for SHARED accounts surface on ``link()`` and
    ``composio.experimental.update_acl()``."""

    @pytest.fixture
    def mock_client(self):
        client = Mock()
        client.connected_accounts.retrieve = Mock()
        client.connected_accounts.list = Mock()
        client.connected_accounts.delete = Mock()
        client.connected_accounts.update_status = Mock()
        client.connected_accounts.refresh = Mock()
        client.connected_accounts.create = Mock()
        client.connected_accounts.patch = Mock()
        client.link.create = Mock()
        # Default: no existing connections, so link() doesn't trip the guard.
        no_accounts = Mock()
        no_accounts.items = []
        client.connected_accounts.list.return_value = no_accounts
        # Default link.create response — overridden per test where the
        # response shape matters.
        default_link = Mock()
        default_link.connected_account_id = "ca_test_shared"
        default_link.redirect_url = "https://redirect"
        client.link.create.return_value = default_link
        return client

    @pytest.fixture
    def connected_accounts(self, mock_client):
        return ConnectedAccounts(client=mock_client)

    @pytest.fixture
    def experimental(self, mock_client):
        from composio.core.models.experimental import ExperimentalAPI

        return ExperimentalAPI(client=mock_client)

    # -- link() forwards the experimental block -----------------------------

    def test_link_forwards_experimental_block(self, connected_accounts, mock_client):
        connected_accounts.link(
            user_id="user_creator",
            auth_config_id="auth_config_123",
            experimental={
                "account_type": "SHARED",
                "acl_config_for_shared": {
                    "allow_all_users": True,
                    "not_allowed_user_ids": ["user_bob"],
                },
            },
        )

        call_kwargs = mock_client.link.create.call_args.kwargs
        assert call_kwargs["experimental"] == {
            "account_type": "SHARED",
            "acl_config_for_shared": {
                "allow_all_users": True,
                "not_allowed_user_ids": ["user_bob"],
            },
        }

    def test_link_omits_experimental_when_not_provided(
        self, connected_accounts, mock_client
    ):
        connected_accounts.link(
            user_id="user_creator",
            auth_config_id="auth_config_123",
        )

        call_kwargs = mock_client.link.create.call_args.kwargs
        assert call_kwargs["experimental"] is omit

    def test_link_preserves_explicit_empty_lists(self, connected_accounts, mock_client):
        """An empty list is meaningful (clear the allow/deny list)."""
        connected_accounts.link(
            user_id="user_creator",
            auth_config_id="auth_config_123",
            experimental={
                "account_type": "SHARED",
                "acl_config_for_shared": {
                    "allowed_user_ids": [],
                    "not_allowed_user_ids": [],
                },
            },
        )

        call_kwargs = mock_client.link.create.call_args.kwargs
        assert call_kwargs["experimental"]["acl_config_for_shared"] == {
            "allowed_user_ids": [],
            "not_allowed_user_ids": [],
        }

    def test_link_maps_acl_only_for_shared_to_typed_error(
        self, connected_accounts, mock_client
    ):
        mock_client.link.create.side_effect = _make_bad_request_error(
            "acl_config_for_shared is only valid on SHARED connections."
        )

        with pytest.raises(exceptions.ComposioAclOnlyForSharedError):
            connected_accounts.link(
                user_id="user_creator",
                auth_config_id="auth_config_123",
                experimental={
                    "account_type": "PRIVATE",
                    "acl_config_for_shared": {"allow_all_users": True},
                },
            )

    def test_link_rethrows_non_acl_bad_request_errors(
        self, connected_accounts, mock_client
    ):
        unrelated = _make_bad_request_error("auth_config_id is required")
        mock_client.link.create.side_effect = unrelated

        from composio_client import BadRequestError

        with pytest.raises(BadRequestError):
            connected_accounts.link(
                user_id="user_creator", auth_config_id="auth_config_123"
            )

    # -- experimental.update_acl() body construction + mapper ---------------

    def test_update_acl_serializes_nested_body(self, experimental, mock_client):
        response = Mock()
        response.id = "ca_abc"
        response.status = "ACTIVE"
        response.success = True
        mock_client.connected_accounts.patch.return_value = response

        result = experimental.update_acl(
            "ca_abc",
            allow_all_users=True,
            not_allowed_user_ids=["user_bob"],
        )

        mock_client.connected_accounts.patch.assert_called_once_with(
            "ca_abc",
            experimental={
                "acl_config_for_shared": {
                    "allow_all_users": True,
                    "not_allowed_user_ids": ["user_bob"],
                }
            },
        )
        assert result is response

    def test_update_acl_omits_absent_fields(self, experimental, mock_client):
        experimental.update_acl("ca_abc", allowed_user_ids=["user_alice"])

        mock_client.connected_accounts.patch.assert_called_once_with(
            "ca_abc",
            experimental={
                "acl_config_for_shared": {"allowed_user_ids": ["user_alice"]}
            },
        )

    def test_update_acl_preserves_empty_array(self, experimental, mock_client):
        experimental.update_acl("ca_abc", allowed_user_ids=[])

        mock_client.connected_accounts.patch.assert_called_once_with(
            "ca_abc",
            experimental={"acl_config_for_shared": {"allowed_user_ids": []}},
        )

    def test_update_acl_rejects_all_none(self, experimental, mock_client):
        with pytest.raises(exceptions.ValidationError):
            experimental.update_acl("ca_abc")
        mock_client.connected_accounts.patch.assert_not_called()

    def test_update_acl_maps_acl_only_for_shared_to_typed_error(
        self, experimental, mock_client
    ):
        mock_client.connected_accounts.patch.side_effect = _make_bad_request_error(
            "acl_config_for_shared is only valid on SHARED connections."
        )

        with pytest.raises(exceptions.ComposioAclOnlyForSharedError):
            experimental.update_acl("ca_abc", allow_all_users=True)

    def test_update_acl_rethrows_non_acl_bad_request_errors(
        self, experimental, mock_client
    ):
        unrelated = _make_bad_request_error("some other 400")
        mock_client.connected_accounts.patch.side_effect = unrelated

        from composio_client import BadRequestError

        with pytest.raises(BadRequestError):
            experimental.update_acl("ca_abc", allow_all_users=True)

    def test_update_acl_requires_client(self):
        from composio.core.models.experimental import ExperimentalAPI

        with pytest.raises(exceptions.ValidationError):
            ExperimentalAPI().update_acl("ca_abc", allow_all_users=True)

    # -- list(account_type=...) — flat experimental filter -----------------

    def test_list_forwards_account_type_filter(self, connected_accounts, mock_client):
        connected_accounts.list(account_type="SHARED", user_ids=["user_creator"])
        mock_client.connected_accounts.list.assert_called_once_with(
            account_type="SHARED", user_ids=["user_creator"]
        )


# SEC-339: initiate() must gate its ComposioDeprecationWarning on the response
# `Deprecation` HTTP header (RFC 9745) that apollo emits only on the
# retiring branch (Composio-managed + redirectable OAuth). These tests pin
# that contract so the previous false-positive behavior — warning purely
# off auth_scheme, which over-fired for custom auth configs — can't come
# back. See https://docs.composio.dev/docs/changelog/2026/04/24
class TestInitiateDeprecationHeaderGate:
    @pytest.fixture
    def mock_client(self):
        client = Mock()
        client.connected_accounts.list = Mock()
        return client

    @pytest.fixture(autouse=True)
    def _reset_warning_flag(self):
        """Reset the module-level one-time warning guard before each test
        so warning emission is deterministic regardless of test order."""
        import composio.core.models.connected_accounts as ca_mod

        ca_mod._legacy_initiate_warning_emitted = False
        yield
        ca_mod._legacy_initiate_warning_emitted = False

    @staticmethod
    def _no_existing_accounts(mock_client):
        empty = Mock()
        empty.items = []
        mock_client.connected_accounts.list.return_value = empty

    @staticmethod
    def _make_response():
        body = Mock()
        body.id = "conn-dep"
        body.connection_data.val.status = "INITIATED"
        body.connection_data.val.redirect_url = "https://redirect"
        return body

    def test_warns_once_when_response_carries_deprecation_header(self, mock_client):
        """Managed + redirectable-OAuth path: apollo sets `Deprecation`,
        SDK emits a `ComposioDeprecationWarning` pointing callers at link()."""
        self._no_existing_accounts(mock_client)
        body = self._make_response()
        _set_initiate_response(
            mock_client,
            body,
            headers={
                "Deprecation": "@1776988800",
                "Sunset": "Fri, 08 May 2026 00:00:00 GMT",
                "Link": (
                    "<https://docs.composio.dev/docs/changelog/2026/04/24>; "
                    'rel="deprecation"'
                ),
            },
        )

        connected_accounts = ConnectedAccounts(client=mock_client)
        with warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter("always")
            req = connected_accounts.initiate(user_id="user-1", auth_config_id="auth-1")

        assert isinstance(req, ConnectionRequest)
        deprecations = [
            w
            for w in caught
            if issubclass(w.category, exceptions.ComposioDeprecationWarning)
        ]
        assert len(deprecations) == 1
        message = str(deprecations[0].message)
        assert "composio.connected_accounts.link()" in message
        assert "2026-07-03" in message

    def test_does_not_warn_when_response_has_no_deprecation_header(self, mock_client):
        """Custom auth config / non-OAuth scheme: apollo returns a clean
        response, SDK must stay silent. Regression for the prior
        auth_scheme-only check that over-fired here."""
        self._no_existing_accounts(mock_client)
        _set_initiate_response(mock_client, self._make_response(), headers={})

        connected_accounts = ConnectedAccounts(client=mock_client)
        with warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter("always")
            connected_accounts.initiate(user_id="user-1", auth_config_id="auth-1")

        deprecations = [
            w
            for w in caught
            if issubclass(w.category, exceptions.ComposioDeprecationWarning)
        ]
        assert deprecations == []

    def test_warns_at_most_once_per_process_across_calls(self, mock_client):
        """The one-time guard must hold across multiple calls in the same
        process even when each response carries the Deprecation header."""
        self._no_existing_accounts(mock_client)
        # Same headers for both calls; helper rewires the same return on
        # each invocation, so both calls see the Deprecation header.
        _set_initiate_response(
            mock_client,
            self._make_response(),
            headers={"Deprecation": "@1776988800"},
        )

        connected_accounts = ConnectedAccounts(client=mock_client)
        with warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter("always")
            connected_accounts.initiate(user_id="user-1", auth_config_id="auth-1")
            empty = Mock()
            empty.items = []
            mock_client.connected_accounts.list.return_value = empty
            connected_accounts.initiate(user_id="user-1", auth_config_id="auth-1")

        deprecations = [
            w
            for w in caught
            if issubclass(w.category, exceptions.ComposioDeprecationWarning)
        ]
        assert len(deprecations) == 1
