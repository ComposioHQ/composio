"""Client observations: buffer, header, request outcomes, local failures, opt-out."""

import json
import types
import typing as t

import httpx
import pytest
from composio_client import APIConnectionError, ProjectAuth

from composio import Composio
from composio.client import HttpClient
from composio.client.observations import (
    HEADER,
    OPT_OUT_ENV,
    ClientObservations,
    ObservingHttpxClient,
    normalize_route,
    observations_enabled,
    observe_local_failures,
)
from composio.core.models import base
from composio.core.models.tool_router_session_files import ToolRouterSessionFilesMount
from composio.exceptions import ValidationError

API = "https://backend.composio.test"
SECRET = "sk-live-0123456789abcdef"


class ManualClock:
    def __init__(self) -> None:
        self.now = 1.0

    def __call__(self) -> float:
        return self.now


def _parse(value: t.Optional[str]) -> t.Dict[str, t.Any]:
    assert value is not None
    assert SECRET not in value
    return json.loads(value)


def _record_ok(observations: ClientObservations, path: str) -> None:
    observations.record_request(
        method="get",
        url=httpx.URL(API + path),
        started_at=observations.now(),
        outcome="ok",
        http_status=200,
    )


@pytest.fixture(autouse=True)
def _no_opt_out(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in OPT_OUT_ENV:
        monkeypatch.delenv(name, raising=False)


@pytest.mark.parametrize(
    ("path", "route"),
    [
        ("/api/v3/connected_accounts/ca_8xYz", "/api/v3/connected_accounts/:id"),
        ("/api/v3/tools/execute/GMAIL_SEND_EMAIL", "/api/v3/tools/execute/:id"),
        ("/api/v3.1/tools", "/api/v3.1/tools"),
        ("/api/v10/trigger-instances/manage", "/api/v10/trigger-instances/manage"),
        ("/api/v3/auth_configs/ac_123", "/api/v3/auth_configs/:id"),
        ("/api/v3/files/user@example.com", "/api/v3/files/:id"),
        ("/api/v3/Tools", "/api/v3/:id"),
        ("/api/v3/connected_accounts/ca%20x", "/api/v3/connected_accounts/:id"),
        ("/api/" + "a" * 40, "/api/" + "a" * 40),
        ("/api/" + "a" * 41, "/api/:id"),
        ("/api/v3.1.2/x", "/api/:id/x"),
        ("/api/v3\n", "/api/:id"),
        ("//api//v3/", "/api/v3"),
        ("/", "/"),
        ("", "/"),
    ],
)
def test_normalize_route(path: str, route: str) -> None:
    assert normalize_route(path) == route


class TestOptOut:
    def test_on_by_default(self) -> None:
        assert observations_enabled(True, {}) is True

    def test_off_with_allow_tracking_false(self) -> None:
        assert observations_enabled(False, {}) is False

    @pytest.mark.parametrize("name", OPT_OUT_ENV)
    def test_env_values(self, name: str) -> None:
        for value in ("1", "true", "TRUE", "yes", " Yes "):
            assert observations_enabled(True, {name: value}) is False
        for value in ("0", "false", "no", ""):
            assert observations_enabled(True, {name: value}) is True

    def test_sdk_option(self) -> None:
        composio = Composio(api_key="k", base_url=API, allow_tracking=False)
        assert composio.client.client_observations is None

    @pytest.mark.parametrize("name", OPT_OUT_ENV)
    def test_sdk_env(self, monkeypatch: pytest.MonkeyPatch, name: str) -> None:
        monkeypatch.setenv(name, "true")
        assert Composio(api_key="k", base_url=API).client.client_observations is None

    def test_sdk_context_variable(self) -> None:
        token = base.allow_tracking.set(False)
        try:
            composio = Composio(api_key="k", base_url=API)
        finally:
            base.allow_tracking.reset(token)
        assert composio.client.client_observations is None
        assert Composio(api_key="k", base_url=API).client.client_observations

    def test_caller_supplied_http_client_is_left_alone(self) -> None:
        sent: t.List[httpx.Request] = []

        def respond(request: httpx.Request) -> httpx.Response:
            sent.append(request)
            return httpx.Response(200, json={})

        composio = Composio(
            api_key="k",
            base_url=API,
            http_client=httpx.Client(transport=httpx.MockTransport(respond)),
        )
        composio.client.get("/api/v3/toolkits")
        composio.client.get("/api/v3/toolkits")

        assert composio.client.client_observations is None
        assert [HEADER in request.headers for request in sent] == [False, False]


class TestBuffer:
    def test_empty(self) -> None:
        assert ClientObservations().take_header() is None

    def test_age_and_duration_in_whole_milliseconds(self) -> None:
        clock = ManualClock()
        observations = ClientObservations(clock)
        started_at = clock.now
        clock.now += 0.8124
        observations.record_request(
            method="post",
            url=httpx.URL(API + "/api/v3/tools/execute/GMAIL_SEND_EMAIL?user_id=u1"),
            started_at=started_at,
            outcome="ok",
            http_status=200,
            request_id="req_123",
        )
        clock.now += 1.5

        assert _parse(observations.take_header()) == {
            "v": 1,
            "dropped": 0,
            "observations": [
                {
                    "kind": "request",
                    "method": "POST",
                    "route": "/api/v3/tools/execute/:id",
                    "request_id": "req_123",
                    "duration_ms": 812,
                    "outcome": "ok",
                    "http_status": 200,
                    "attempts": 1,
                    "age_ms": 1500,
                }
            ],
        }
        assert observations.take_header() is None

    def test_request_id_that_is_not_a_plain_token_is_omitted(self) -> None:
        observations = ClientObservations()
        observations.record_request(
            method="GET",
            url=httpx.URL(API + "/api/v3/tools"),
            started_at=observations.now(),
            outcome="ok",
            request_id='id with "quotes"',
        )
        assert "request_id" not in _parse(observations.take_header())["observations"][0]

    def test_keeps_newest_50_and_counts_dropped_once(self) -> None:
        observations = ClientObservations(ManualClock())
        for index in range(55):
            _record_ok(observations, f"/api/v3/n/{index}")

        headers = []
        while (value := observations.take_header()) is not None:
            headers.append(_parse(value))

        assert [header["dropped"] for header in headers] == [5, 0, 0, 0, 0]
        assert sum(len(header["observations"]) for header in headers) == 50

    def test_at_most_10_per_header_oldest_first(self) -> None:
        clock = ManualClock()
        observations = ClientObservations(clock)
        for index in range(12):
            observations.record_request(
                method="GET",
                url=httpx.URL(API + "/api/v3/tools"),
                started_at=clock.now - index / 1000,
                outcome="ok",
            )
        first = _parse(observations.take_header())["observations"]
        second = _parse(observations.take_header())["observations"]
        assert [entry["duration_ms"] for entry in first] == list(range(10))
        assert [entry["duration_ms"] for entry in second] == [10, 11]

    def test_split_across_requests_within_4096_bytes(self) -> None:
        observations = ClientObservations(ManualClock())
        long_path = "/" + "/".join(["a" * 40] * 24)
        for _ in range(5):
            _record_ok(observations, long_path)

        values = []
        while (value := observations.take_header()) is not None:
            values.append(value)

        assert [len(_parse(value)["observations"]) for value in values] == [3, 2]
        assert max(len(value) for value in values) <= 4096

    def test_too_large_observation_is_dropped(self) -> None:
        observations = ClientObservations(ManualClock())
        _record_ok(observations, "/" + "/".join(["a" * 40] * 120))
        _record_ok(observations, "/api/v3/tools")

        header = _parse(observations.take_header())
        assert header["dropped"] == 1
        assert [entry["route"] for entry in header["observations"]] == ["/api/v3/tools"]

    def test_ascii_only(self) -> None:
        observations = ClientObservations()
        _record_ok(observations, "/api/v3/files/r\u00e9sum\u00e9.pdf")
        value = observations.take_header()
        assert value is not None and value.isascii()


def _observing_client(
    handler: t.Callable[[httpx.Request], httpx.Response],
) -> t.Tuple[ClientObservations, ObservingHttpxClient, t.List[httpx.Request]]:
    sent: t.List[httpx.Request] = []

    def record(request: httpx.Request) -> httpx.Response:
        sent.append(request)
        return handler(request)

    observations = ClientObservations()
    observations.set_api_origin(API + "/")
    client = ObservingHttpxClient(observations, transport=httpx.MockTransport(record))
    return observations, client, sent


class TestRequests:
    def test_header_only_on_api_origin(self) -> None:
        observations, client, sent = _observing_client(
            lambda _: httpx.Response(200, headers={"x-request-id": "req_1"})
        )

        client.get(API + "/api/v3/tools/GMAIL_SEND_EMAIL")
        client.put("https://storage.example.com/upload/abc")
        client.get(API + "/api/v3/toolkits")

        assert HEADER not in sent[0].headers
        assert HEADER not in sent[1].headers
        assert _parse(sent[2].headers[HEADER])["observations"] == [
            {
                "kind": "request",
                "method": "GET",
                "route": "/api/v3/tools/:id",
                "request_id": "req_1",
                "duration_ms": t.cast(t.Any, pytest.approx(0, abs=1000)),
                "outcome": "ok",
                "http_status": 200,
                "attempts": 1,
                "age_ms": t.cast(t.Any, pytest.approx(0, abs=1000)),
            }
        ]

    def _outcome(
        self, handler: t.Callable[[httpx.Request], httpx.Response]
    ) -> t.Dict[str, t.Any]:
        observations, client, _ = _observing_client(handler)
        try:
            client.get(API + "/api/v3/tools")
        except BaseException:  # noqa: BLE001 - every failure is under test
            pass
        return _parse(observations.take_header())["observations"][0]

    def test_ok(self) -> None:
        assert self._outcome(lambda _: httpx.Response(302))["outcome"] == "ok"

    def test_http_error(self) -> None:
        observation = self._outcome(lambda _: httpx.Response(503))
        assert (observation["outcome"], observation["http_status"]) == (
            "http_error",
            503,
        )

    def test_network_error(self) -> None:
        def fail(request: httpx.Request) -> httpx.Response:
            raise httpx.ConnectError(f"reset {SECRET}", request=request)

        observation = self._outcome(fail)
        assert observation["outcome"] == "network_error"
        assert observation["error_class"] == "ConnectError"
        assert "http_status" not in observation

    def test_timeout(self) -> None:
        def fail(request: httpx.Request) -> httpx.Response:
            raise httpx.ReadTimeout(SECRET, request=request)

        assert self._outcome(fail)["outcome"] == "timeout"

    def test_aborted(self) -> None:
        def fail(request: httpx.Request) -> httpx.Response:
            raise KeyboardInterrupt

        assert self._outcome(fail)["outcome"] == "aborted"


class _Things:
    def __init__(self, observations: t.Optional[ClientObservations]) -> None:
        self._client = types.SimpleNamespace(client_observations=observations)
        self.calls = 0

    @observe_local_failures("things.outer")
    def outer(self) -> None:
        self.calls += 1
        self.inner()

    @observe_local_failures("things.inner")
    def inner(self) -> None:
        raise ValueError(f"invalid token {SECRET}")

    @observe_local_failures("things.wrapping")
    def wrapping(self) -> None:
        try:
            self.inner()
        except ValueError as exc:
            raise RuntimeError(f"wrapped {SECRET}") from exc

    @observe_local_failures("things.implicit")
    def implicit(self) -> None:
        try:
            self.inner()
        except ValueError:
            raise LookupError(SECRET)  # noqa: B904 - the implicit context is under test

    @observe_local_failures("things.api_failure")
    def api_failure(self) -> None:
        try:
            raise APIConnectionError(request=httpx.Request("GET", API))
        except APIConnectionError as exc:
            raise ValidationError(SECRET) from exc

    @observe_local_failures("things.transport_failure")
    def transport_failure(self) -> None:
        raise APIConnectionError(request=httpx.Request("GET", API))


class TestLocalFailures:
    def _local(self, observations: ClientObservations) -> t.List[t.Dict[str, t.Any]]:
        value = observations.take_header()
        if value is None:
            return []
        assert "invalid token" not in value
        assert "Traceback" not in value
        return _parse(value)["observations"]

    def test_recorded_once_under_the_outermost_call(self) -> None:
        observations = ClientObservations(ManualClock())
        things = _Things(observations)

        with pytest.raises(ValueError):
            things.outer()

        assert things.calls == 1
        assert self._local(observations) == [
            {
                "kind": "local",
                "operation": "things.outer",
                "outcome": "local_error",
                "error_class": "ValueError",
                "duration_ms": 0,
                "age_ms": 0,
            }
        ]

    @pytest.mark.parametrize(
        ("method", "error_class"),
        [("wrapping", "RuntimeError"), ("implicit", "LookupError")],
    )
    def test_wrapped_failure_recorded_once(self, method: str, error_class: str) -> None:
        observations = ClientObservations(ManualClock())
        with pytest.raises(Exception):
            getattr(_Things(observations), method)()
        assert [
            (entry["operation"], entry["error_class"])
            for entry in self._local(observations)
        ] == [(f"things.{method}", error_class)]

    def test_api_and_transport_errors_are_not_recorded(self) -> None:
        observations = ClientObservations()
        things = _Things(observations)
        with pytest.raises(ValidationError):
            things.api_failure()
        with pytest.raises(APIConnectionError):
            things.transport_failure()
        assert self._local(observations) == []

    def test_nothing_without_observations(self) -> None:
        with pytest.raises(ValueError):
            _Things(None).outer()


class TestSdk:
    @pytest.fixture
    def sent(self, monkeypatch: pytest.MonkeyPatch) -> t.List[httpx.Request]:
        sent: t.List[httpx.Request] = []

        def handle_request(
            _transport: httpx.HTTPTransport, request: httpx.Request
        ) -> httpx.Response:
            sent.append(request)
            return httpx.Response(200, json={}, headers={"x-request-id": "req_abc"})

        monkeypatch.setattr(httpx.HTTPTransport, "handle_request", handle_request)
        return sent

    def test_next_request_carries_the_observation(
        self, sent: t.List[httpx.Request]
    ) -> None:
        composio = Composio(api_key="k", base_url=API)

        composio.client.get("/api/v3/toolkits")
        composio.client.without_retries.get("/api/v3/toolkits")

        assert HEADER not in sent[0].headers
        assert [
            (entry["route"], entry["request_id"], entry["outcome"])
            for entry in _parse(sent[1].headers[HEADER])["observations"]
        ] == [("/api/v3/toolkits", "req_abc", "ok")]

    def test_local_failure_in_files_upload(self, sent: t.List[httpx.Request]) -> None:
        composio = Composio(api_key="k", base_url=API)
        mount = ToolRouterSessionFilesMount(composio.client, "trs_1")

        with pytest.raises(ValidationError, match=SECRET):
            mount.upload(f"/nonexistent/{SECRET}.txt")
        composio.client.get("/api/v3/toolkits")

        assert [
            (entry["kind"], entry["operation"], entry["error_class"])
            for entry in _parse(sent[0].headers[HEADER])["observations"]
        ] == [("local", "files.upload", "ValidationError")]

    def test_http_client_clone_shares_the_buffer(self) -> None:
        client = HttpClient(
            provider="openai",
            auth=ProjectAuth("k"),
            base_url=API,
            client_observations=True,
        )
        assert client.client_observations is not None
        assert client.without_retries.client_observations is client.client_observations
