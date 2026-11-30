"""
Client observations: what the SDK saw of its own API requests and of the
failures inside its own code, reported to the Composio API so it can see
latency, connection failures and local errors it cannot observe itself.

Observations are buffered in memory and ride on the next request to the
client's API origin as the ``x-composio-client-telemetry`` header. There is no
other endpoint, no background send and no exit hook: observations still
buffered when the process exits are lost.

Each observation carries only fixed-vocabulary fields: a method and a
normalized route, a status, an outcome, a duration, an exception class name or
an SDK operation name. Messages, tracebacks, arguments, query strings and
identifiers in paths are never recorded.
"""

from __future__ import annotations

import functools
import json
import re
import threading
import time
import typing as t
from collections import deque

import httpx
import typing_extensions as te
from composio_client import APIError as ClientAPIError

HEADER = "x-composio-client-telemetry"
"""Request header that carries the serialized observations."""

OPT_OUT_ENV = ("COMPOSIO_DISABLE_TELEMETRY", "DO_NOT_TRACK", "TELEMETRY_DISABLED")
"""Environment variables that turn observations off when set to ``1``, ``true`` or ``yes``."""

_MAX_BUFFERED = 50
_MAX_PER_HEADER = 10
_MAX_HEADER_BYTES = 4096
_MAX_CAUSE_DEPTH = 8
_ROUTE_SEGMENT = re.compile(r"v\d+(\.\d+)?|[a-z][a-z_-]{0,39}")
_ERROR_CLASS = re.compile(r"[A-Za-z_][A-Za-z0-9_.]{0,63}")
_OPERATION = re.compile(r"[a-z0-9_.]{1,64}")
_REQUEST_ID = re.compile(r"[A-Za-z0-9._:-]{1,128}")
_METHOD = re.compile(r"[A-Z]{1,16}")
_TRUTHY = frozenset({"1", "true", "yes"})
_ENTRY_ATTRIBUTE = "_composio_client_observation"

RequestOutcome = te.Literal["ok", "http_error", "network_error", "timeout", "aborted"]

P = te.ParamSpec("P")
R = t.TypeVar("R")


def is_truthy(value: t.Optional[str]) -> bool:
    """``True`` for ``1``, ``true`` or ``yes`` in any case, ignoring surrounding whitespace."""
    return value is not None and value.strip().lower() in _TRUTHY


def observations_enabled(allow_tracking: bool, environ: t.Mapping[str, str]) -> bool:
    """Whether observations are on: ``allow_tracking`` and no truthy :data:`OPT_OUT_ENV`."""
    return allow_tracking and not any(
        is_truthy(environ.get(name)) for name in OPT_OUT_ENV
    )


def normalize_route(path: str) -> str:
    """The route of a URL path: each non-empty segment kept when it looks like a
    version or a resource name, otherwise replaced with ``:id``.

    ``/api/v3/connected_accounts/ca_8xYz`` becomes
    ``/api/v3/connected_accounts/:id``.
    """
    segments = (
        segment if _ROUTE_SEGMENT.fullmatch(segment) else ":id"
        for segment in path.split("/")
        if segment
    )
    return "/" + "/".join(segments)


def error_class_of(error: BaseException) -> str:
    """The exception's class name when it is a safe identifier, otherwise ``unknown``."""
    name = type(error).__name__
    return name if _ERROR_CLASS.fullmatch(name) else "unknown"


def _cause_chain(error: BaseException) -> t.List[BaseException]:
    """``error`` followed by the exceptions it was raised from, as a traceback shows them."""
    chain: t.List[BaseException] = []
    current: t.Optional[BaseException] = error
    while (
        current is not None and len(chain) < _MAX_CAUSE_DEPTH and current not in chain
    ):
        chain.append(current)
        current = (
            current.__cause__
            if current.__cause__ is not None or current.__suppress_context__
            else current.__context__
        )
    return chain


class _Entry:
    __slots__ = ("observation", "ended_at", "settled")

    def __init__(self, observation: t.Dict[str, t.Any], ended_at: float) -> None:
        self.observation = observation
        self.ended_at = ended_at
        # Serialized into a header, or dropped from the buffer: no longer updatable.
        self.settled = False


def _whole_ms(seconds: float) -> int:
    return max(0, round(seconds * 1000))


class ClientObservations:
    """One SDK client's observation buffer. Thread-safe."""

    def __init__(self, clock: t.Callable[[], float] = time.monotonic) -> None:
        self._clock = clock
        self._lock = threading.Lock()
        self._entries: t.Deque[_Entry] = deque()
        self._dropped = 0
        self._api_origin: t.Optional[t.Tuple[str, str, t.Optional[int]]] = None

    def now(self) -> float:
        """Monotonic seconds, from the clock this buffer measures with."""
        return self._clock()

    def set_api_origin(self, base_url: t.Union[str, httpx.URL]) -> None:
        """Requests to this origin carry and record observations; others do not."""
        url = httpx.URL(str(base_url))
        self._api_origin = (url.scheme, url.host, url.port)

    def is_api_request(self, url: httpx.URL) -> bool:
        return (
            self._api_origin is not None
            and (url.scheme, url.host, url.port) == self._api_origin
        )

    def record_request(
        self,
        *,
        method: str,
        url: httpx.URL,
        started_at: float,
        outcome: RequestOutcome,
        http_status: t.Optional[int] = None,
        request_id: t.Optional[str] = None,
        error: t.Optional[BaseException] = None,
    ) -> None:
        """Records one HTTP attempt that ended now and started at ``started_at``."""
        ended_at = self._clock()
        method = method.upper()
        observation: t.Dict[str, t.Any] = {
            "kind": "request",
            "method": method if _METHOD.fullmatch(method) else "UNKNOWN",
            "route": normalize_route(url.path),
        }
        if request_id is not None and _REQUEST_ID.fullmatch(request_id):
            observation["request_id"] = request_id
        observation["duration_ms"] = _whole_ms(ended_at - started_at)
        observation["outcome"] = outcome
        if http_status is not None:
            observation["http_status"] = http_status
        if error is not None:
            observation["error_class"] = error_class_of(error)
        observation["attempts"] = 1
        self._push(_Entry(observation, ended_at))

    def record_local_failure(
        self, operation: str, error: BaseException, started_at: float
    ) -> None:
        """Records ``error`` escaping the public SDK method ``operation``.

        Not recorded: errors with a ``composio_client.APIError`` among the
        exceptions they were raised from, which came from an API response or a
        transport failure the request observation already covers. A failure
        is recorded once: when it escapes several nested public methods, as
        itself or as the cause of an exception that wraps it, the outermost
        one replaces the operation, class and duration an inner one recorded.
        """
        if not _OPERATION.fullmatch(operation):
            return
        chain = _cause_chain(error)
        if any(isinstance(link, ClientAPIError) for link in chain):
            return
        ended_at = self._clock()
        observation: t.Dict[str, t.Any] = {
            "kind": "local",
            "operation": operation,
            "outcome": "local_error",
            "error_class": error_class_of(error),
            "duration_ms": _whole_ms(ended_at - started_at),
        }
        existing = next(
            (
                entry
                for entry in (getattr(link, _ENTRY_ATTRIBUTE, None) for link in chain)
                if isinstance(entry, _Entry)
            ),
            None,
        )
        entry = existing if existing is not None else _Entry(observation, ended_at)
        try:
            setattr(error, _ENTRY_ATTRIBUTE, entry)
        except (AttributeError, TypeError):
            # An exception that takes no attributes is recorded without the
            # nested-call deduplication.
            pass
        if existing is None:
            self._push(entry)
            return
        with self._lock:
            if not existing.settled:
                existing.observation = observation
                existing.ended_at = ended_at

    def take_header(self) -> t.Optional[str]:
        """Removes the oldest observations that fit in one header (at most 10
        and 4096 bytes) and returns the header value, or ``None`` when nothing
        is buffered."""
        with self._lock:
            now = self._clock()
            parts: t.List[str] = []
            parts_length = 0
            while self._entries and len(parts) < _MAX_PER_HEADER:
                entry = self._entries[0]
                part = json.dumps(
                    {**entry.observation, "age_ms": _whole_ms(now - entry.ended_at)},
                    separators=(",", ":"),
                    ensure_ascii=True,
                )
                envelope = len(self._envelope([]))
                if envelope + parts_length + len(parts) + len(part) > _MAX_HEADER_BYTES:
                    if parts:
                        break
                    # Too large to ever fit: drop it rather than block the queue.
                    self._entries.popleft().settled = True
                    self._dropped += 1
                    continue
                self._entries.popleft().settled = True
                parts.append(part)
                parts_length += len(part)
            if not parts:
                return None
            header = self._envelope(parts)
            self._dropped = 0
            return header

    def _envelope(self, parts: t.List[str]) -> str:
        return f'{{"v":1,"dropped":{self._dropped},"observations":[{",".join(parts)}]}}'

    def _push(self, entry: _Entry) -> None:
        with self._lock:
            self._entries.append(entry)
            if len(self._entries) > _MAX_BUFFERED:
                self._entries.popleft().settled = True
                self._dropped += 1


class ObservingHttpxClient(httpx.Client):
    """The ``httpx.Client`` the SDK builds when the caller supplies none.

    Every request to the API origin carries the buffered observations and
    records its own once it ends. Overriding ``send`` sees exceptions that
    event hooks do not, for every transport, proxy mounts included.
    ``composio_client`` retries above ``send`` and calls it once per redirect
    hop, so each attempt or hop is its own observation with ``attempts: 1``.
    """

    def __init__(self, observations: ClientObservations, **kwargs: t.Any) -> None:
        super().__init__(**kwargs)
        self.client_observations = observations

    def send(self, request: httpx.Request, **kwargs: t.Any) -> httpx.Response:
        observations = self.client_observations
        if not observations.is_api_request(request.url):
            return super().send(request, **kwargs)
        header = observations.take_header()
        if header is not None:
            request.headers[HEADER] = header
        started_at = observations.now()
        try:
            response = super().send(request, **kwargs)
        except BaseException as exc:
            observations.record_request(
                method=request.method,
                url=request.url,
                started_at=started_at,
                outcome=_failure_outcome(exc),
                error=exc,
            )
            raise
        observations.record_request(
            method=request.method,
            url=request.url,
            started_at=started_at,
            outcome="ok" if response.status_code < 400 else "http_error",
            http_status=response.status_code,
            request_id=response.headers.get("x-request-id"),
        )
        return response


def _failure_outcome(error: BaseException) -> RequestOutcome:
    if isinstance(error, httpx.TimeoutException):
        return "timeout"
    if isinstance(error, Exception):
        return "network_error"
    # KeyboardInterrupt, task cancellation: the caller stopped waiting.
    return "aborted"


def observe_local_failures(
    operation: str,
) -> t.Callable[[t.Callable[P, R]], t.Callable[P, R]]:
    """Records a local failure when an exception escapes the decorated public
    method of a resource whose ``_client`` has observations on."""

    def decorate(method: t.Callable[P, R]) -> t.Callable[P, R]:
        @functools.wraps(method)
        def observed(*args: P.args, **kwargs: P.kwargs) -> R:
            client = getattr(args[0], "_client", None) if args else None
            observations = getattr(client, "client_observations", None)
            if not isinstance(observations, ClientObservations):
                return method(*args, **kwargs)
            started_at = observations.now()
            try:
                return method(*args, **kwargs)
            except Exception as exc:
                observations.record_local_failure(operation, exc, started_at)
                raise

        return observed

    return decorate
