"""
This module is a light wrapper around the auto-generated composio client.
"""

import contextvars
import logging
import os
import platform
import re
import typing as t
import weakref
from importlib.metadata import PackageNotFoundError, version
from uuid import uuid4

import typing_extensions as te
from composio_client import (
    DEFAULT_MAX_RETRIES,
    NOT_GIVEN,
    APIError,
    APIStatusError,
    Auth,
    ClientIdentity,
    NotGiven,
    Scope,
)
from composio_client import Composio as BaseComposio
from httpx import URL, Client, Response, Timeout

from composio.client.observations import ClientObservations, ObservingHttpxClient
from composio.exceptions import ComposioError, sanitize_error_text
from composio.utils.logging import LogLevel, WithLogger, _VerbosityWrapper
from composio.utils.toolkit_deprecation import (
    install_hook as _install_toolkit_deprecation_hook,
)


def _distribution_version(name: str) -> str:
    try:
        return version(name)
    except PackageNotFoundError:
        return "unknown"


_SDK_VERSION = _distribution_version("composio")

#: What the client accepts as an identity value: printable ASCII with no
#: leading or trailing whitespace.
_HEADER_SAFE = re.compile(r"[\x21-\x7e](?:[\x20-\x7e]*[\x21-\x7e])?")


def _client_identity(provider: str) -> ClientIdentity:
    """
    The SDK as the generated client reports it.

    The client sends the product headers from it, adds its own library
    headers, and reports the Python runtime and version itself. A provider
    name that cannot be sent as a header value is reported as ``unknown``
    rather than making the client fail to construct.
    """
    return ClientIdentity(
        product="composio",
        version=_SDK_VERSION,
        source="PYTHON_SDK",
        framework=provider if _HEADER_SAFE.fullmatch(provider) else "unknown",
        runtime=HttpClient._runtime_env,
    )


ComposioAPIError = APIError
APIEnvironment = te.Literal["production", "staging", "local"]


_SDK_ERROR_CLASSES: t.Dict[t.Type[APIStatusError], t.Type[APIStatusError]] = {}

_STATUS_FALLBACK_FIXES: t.Dict[int, t.List[str]] = {
    401: ["Ensure you are using a valid Composio API key for this project"],
    402: ["Check the plan and billing limits of your Composio organization"],
    403: ["Ensure your API key and the connected account are allowed to run this tool"],
    410: [
        "The tool or the resource it acts on is no longer available; see the error message"
    ],
    429: [
        "Wait before retrying",
        "Reduce how many requests your organization sends per minute",
    ],
}
_CODE_FALLBACK_FIXES: t.Dict[int, t.List[str]] = {
    1803: [
        "Ensure the connected account exists and is active in your Composio dashboard"
    ],
}
_SERVER_ERROR_FIXES = [
    "The Composio API failed to process the request; retry later",
    "If it keeps failing, contact Composio support with the request id",
]
_DEFAULT_FIXES = [
    "Ensure the tool slug is correct and the input arguments for the tool is valid",
]


def _fallback_fixes(status_code: int) -> t.List[str]:
    """What to try when the API rejected the request without a ``suggested_fix``."""
    if status_code in _STATUS_FALLBACK_FIXES:
        return list(_STATUS_FALLBACK_FIXES[status_code])
    if status_code >= 500:
        return list(_SERVER_ERROR_FIXES)
    return list(_DEFAULT_FIXES)


def _api_error_code(error: APIStatusError) -> t.Optional[int]:
    details = error.details
    return details.get("code") if details is not None else None


def _suggested_fix(error: APIStatusError) -> t.Optional[str]:
    details = error.details
    raw = details.get("suggested_fix") if details is not None else None
    return sanitize_error_text(raw) or None if raw else None


def _possible_fixes(error: APIStatusError) -> t.List[str]:
    fix = _suggested_fix(error)
    if fix:
        return [fix]
    details = error.details
    code = details.get("code") if details is not None else None
    if code in _CODE_FALLBACK_FIXES:
        return list(_CODE_FALLBACK_FIXES[code])
    return _fallback_fixes(error.status_code)


def _with_sdk_error_base(
    error_class: t.Type[APIStatusError],
) -> t.Type[APIStatusError]:
    """
    Return a subclass of a generated-client status error that also derives
    from the SDK's ``ComposioError``.

    The generated client has its own exception root, unrelated to
    ``composio.exceptions.ComposioError``, so HTTP failures such as an invalid
    API key used to escape ``except ComposioError``. Keeping the generated
    class as the first base preserves its constructor, ``status_code`` and
    ``isinstance`` checks, so existing ``except APIStatusError`` handlers keep
    working unchanged.
    """
    cached = _SDK_ERROR_CLASSES.get(error_class)
    if cached is not None:
        return cached
    sdk_class = t.cast(
        t.Type[APIStatusError],
        type(
            error_class.__name__,
            (error_class, ComposioError),
            {
                "__module__": error_class.__module__,
                "__reduce__": _reduce_sdk_error,
                "api_error_code": property(_api_error_code),
                "suggested_fix": property(_suggested_fix),
                "possible_fixes": property(_possible_fixes),
            },
        ),
    )
    # setdefault keeps the first class if two threads race to build one.
    return _SDK_ERROR_CLASSES.setdefault(error_class, sdk_class)


def _reduce_sdk_error(self: APIStatusError) -> t.Tuple[t.Any, ...]:
    """
    Pickle support for the classes built by ``_with_sdk_error_base``.

    They are not module attributes, so pickle cannot find them by name. Record
    the generated class instead and rebuild the SDK subclass on load.
    """
    error_class = type(self).__mro__[1]
    return (
        _rebuild_sdk_error,
        (error_class, self.message, self.response, self.body),
        self.__dict__,
    )


def _rebuild_sdk_error(
    error_class: t.Type[APIStatusError],
    message: str,
    response: Response,
    body: object,
) -> APIStatusError:
    return _with_sdk_error_base(error_class)(message, response=response, body=body)


def _as_sdk_error(error: APIStatusError) -> APIStatusError:
    if isinstance(error, ComposioError):
        return error
    sdk_error = _with_sdk_error_base(type(error))(
        sanitize_error_text(error.message), response=error.response, body=error.body
    )
    return sdk_error.with_traceback(error.__traceback__)


CLIENT_LOGGER_NAME = "composio_client"
"""Name of the logger the generated ``composio_client`` package writes to."""


_active_log_wrapper: contextvars.ContextVar[t.Optional[_VerbosityWrapper]] = (
    contextvars.ContextVar("composio_client_log_wrapper", default=None)
)
"""The SDK logger of the :class:`HttpClient` currently performing a request.

The generated client writes every lifecycle record to one process-wide
``composio_client`` logger, so the record itself does not say which SDK
instance made the request. :meth:`HttpClient.request` binds this variable
for the duration of each call so the forwarder can deliver the record to
that instance's logger instead of whichever instance was constructed last.
"""


class _ClientLogForwarder(logging.Handler):
    """Forward ``composio_client`` records into the SDK logger.

    The generated client logs request/response lifecycle through
    ``logging.getLogger("composio_client")``. Routing those records through
    the SDK's :class:`_VerbosityWrapper` keeps one destination for SDK users
    and applies the same credential redaction and line truncation the SDK's
    own records get. The client's INFO records (per-request lifecycle) are
    forwarded as DEBUG.

    One forwarder is installed per process. A record emitted while an
    :class:`HttpClient` request is in flight goes to that client's logger
    (see :data:`_active_log_wrapper`); a record emitted outside any request
    goes to the logger of the most recently constructed client.
    """

    def __init__(self, wrapper: _VerbosityWrapper) -> None:
        super().__init__()
        self.wrapper = wrapper

    def emit(self, record: logging.LogRecord) -> None:
        wrapper = _active_log_wrapper.get() or self.wrapper
        try:
            message = record.getMessage()
            if record.levelno >= logging.ERROR:
                wrapper.error(message, exc_info=record.exc_info)
            elif record.levelno >= logging.WARNING:
                wrapper.warning(message, exc_info=record.exc_info)
            else:
                wrapper.debug(message, exc_info=record.exc_info)
        except Exception:  # noqa: BLE001 - logging must never fail the call
            self.handleError(record)


_forwarding_wrappers: "weakref.WeakSet[_VerbosityWrapper]" = weakref.WeakSet()
"""The SDK loggers of the :class:`HttpClient` instances still alive.

The ``composio_client`` logger has one process-wide level, so it is kept at
the most permissive level any live instance needs; each instance's wrapper
then filters what it actually emits. Weak references let an instance that
was garbage collected stop holding the level down.
"""


def _client_level_for(wrapper: _VerbosityWrapper) -> int:
    """The ``composio_client`` level that lets ``wrapper`` see what it wants.

    The client's INFO records are forwarded as DEBUG, so the client only
    needs to produce them when the SDK logger is at DEBUG; otherwise only
    its WARNING and above records are worth producing.
    """
    level = wrapper.logger.getEffectiveLevel()
    return level if level <= logging.DEBUG else max(level, logging.WARNING)


def _install_client_log_forwarder(wrapper: _VerbosityWrapper) -> logging.Logger:
    """Attach the process-wide forwarder to the client logger.

    Idempotent: the single forwarder is created on first use and kept
    afterwards. Each call rebinds its fallback logger to ``wrapper`` (the
    most recently constructed SDK instance); records emitted during a
    request are routed to the requesting instance regardless of that
    fallback, so earlier instances keep receiving their own request logs.

    The client logger's level is the most permissive one any live instance
    needs, so constructing a quieter instance never silences the lifecycle
    records of an earlier, more verbose one.
    """
    client_logger = logging.getLogger(CLIENT_LOGGER_NAME)
    forwarder: t.Optional[_ClientLogForwarder] = None
    for handler in list(client_logger.handlers):
        if not isinstance(handler, _ClientLogForwarder):
            continue
        if forwarder is None:
            forwarder = handler
            continue
        client_logger.removeHandler(handler)
    if forwarder is None:
        client_logger.addHandler(_ClientLogForwarder(wrapper))
    else:
        forwarder.wrapper = wrapper
    _forwarding_wrappers.add(wrapper)
    client_logger.setLevel(min(_client_level_for(w) for w in _forwarding_wrappers))
    client_logger.propagate = False
    return client_logger


def _get_python_implementation() -> str:
    """
    Get the Python implementation name.

    Returns:
        String identifier for Python implementation (CPYTHON, PYPY, JYTHON, IRONPYTHON, etc.)
    """
    impl = platform.python_implementation().upper()
    return impl


def _detect_runtime_environment() -> str:
    """
    Detect the runtime environment where the code is executing.

    Returns a string identifier for the environment.
    """
    # Check for Google Colab
    try:
        import google.colab  # type: ignore # noqa: F401

        return "GOOGLE_COLAB"
    except ImportError:
        pass

    # Check for Jupyter/IPython
    try:
        shell = get_ipython().__class__.__name__  # type: ignore # noqa: F821
        if shell == "ZMQInteractiveShell":
            return "JUPYTER_NOTEBOOK"
        elif shell == "TerminalInteractiveShell":
            return "IPYTHON"
    except NameError:
        pass

    # Check for AWS Lambda
    if os.environ.get("AWS_LAMBDA_FUNCTION_NAME"):
        return "AWS_LAMBDA"

    # Check for Google Cloud Functions
    if os.environ.get("FUNCTION_NAME") or os.environ.get("K_SERVICE"):
        return "GOOGLE_CLOUD_FUNCTION"

    # Check for Azure Functions
    if os.environ.get("FUNCTIONS_WORKER_RUNTIME"):
        return "AZURE_FUNCTION"

    # Check for Kaggle
    if os.environ.get("KAGGLE_KERNEL_RUN_TYPE"):
        return "KAGGLE"

    # Check for Replit
    if os.environ.get("REPL_ID") or os.environ.get("REPLIT_DB_URL"):
        return "REPLIT"

    # Check for GitHub Actions
    if os.environ.get("GITHUB_ACTIONS"):
        return "GITHUB_ACTIONS"

    # Check for GitLab CI
    if os.environ.get("GITLAB_CI"):
        return "GITLAB_CI"

    # Check for CircleCI
    if os.environ.get("CIRCLECI"):
        return "CIRCLECI"

    # Check for Jenkins
    if os.environ.get("JENKINS_HOME"):
        return "JENKINS"

    # Check for Docker
    if os.path.exists("/.dockerenv") or os.path.exists("/run/.containerenv"):
        return "DOCKER"

    # Check if running in a container (generic)
    try:
        with open("/proc/1/cgroup", "r") as f:
            if "docker" in f.read() or "containerd" in f.read():
                return "CONTAINER"
    except (FileNotFoundError, PermissionError):
        pass

    # Default to LOCAL for development environments
    return "LOCAL"


class RequestContext(te.TypedDict):
    id: te.NotRequired[t.Optional[str]]
    provider: str


# TODO: Rename `Composio` to `HttpClient` in stainless generator
class HttpClient(BaseComposio, WithLogger):
    """
    Wrapper around the auto-generated composio client.
    """

    request_ctx: contextvars.ContextVar[RequestContext]
    not_given = NOT_GIVEN

    # Detect once at class initialization
    _runtime_env: str = (
        f"{_detect_runtime_environment()}_{_get_python_implementation()}"
    )

    def __init__(
        self,
        *,
        provider: str,
        auth: Auth,
        scope: t.Optional[Scope] = None,
        environment: te.Union[NotGiven, APIEnvironment] = "production",
        base_url: t.Optional[t.Union[str, URL, NotGiven]] = NOT_GIVEN,
        timeout: t.Optional[t.Union[float, Timeout, NotGiven]] = NOT_GIVEN,
        max_retries: int = DEFAULT_MAX_RETRIES,
        default_headers: t.Optional[t.Mapping[str, t.Optional[str]]] = None,
        identity: t.Optional[ClientIdentity] = None,
        http_client: t.Optional[Client] = None,
        logger: t.Optional[logging.Logger] = None,
        logging_level: t.Optional[LogLevel] = None,
        client_observations: bool = False,
        _strict_response_validation: bool = False,
    ) -> None:
        """
        Initialize the client.

        :param provider: The provider to use for the client.
        :param auth: How the client authenticates (``ProjectAuth``, ``UserAuth``,
            ``AutoAuth``, ...). The client reads no environment variable; the SDK
            resolves the keys before constructing it.
        :param scope: The organization and project requests are routed to, sent
            as ``x-org-id`` / ``x-project-id``.
        :param logger: Logger that receives SDK and ``composio_client`` records.
        :param logging_level: Level applied to the SDK and ``composio_client`` loggers.
        :param environment: The environment to use for the client.
        :param base_url: The base URL to use for the client.
        :param timeout: The timeout to use for the client.
        :param max_retries: The maximum number of retries to use for the client.
        :param default_headers: The default headers to use for the client. They
            may not name a credential header while ``auth`` holds a credential, nor
            a scope header while ``scope`` is set.
        :param identity: How the client reports the SDK; derived from ``provider``
            when omitted. Clones pass the parent's.
        :param http_client: The HTTP client to use for the client.
        :param client_observations: Record client observations and send them to
            the API (see :mod:`composio.client.observations`). Applies only when
            the client builds its own HTTP client: a caller-supplied
            ``http_client`` is used as given, because replacing its transport
            means writing private ``httpx`` attributes on an object the caller
            owns and may share. Clones built from a client that observes keep
            sharing its buffer.
        """
        WithLogger.__init__(self, logger=logger, logging_level=logging_level)
        observations: t.Optional[ClientObservations] = None
        if isinstance(http_client, ObservingHttpxClient):
            observations = http_client.client_observations
        elif http_client is None and client_observations:
            observations = ClientObservations()
            http_client = ObservingHttpxClient(observations)
        BaseComposio.__init__(
            self,
            auth=auth,
            scope=scope,
            environment=environment,
            base_url=base_url,
            timeout=timeout,
            max_retries=max_retries,
            default_headers=default_headers,
            http_client=http_client,
            identity=identity if identity is not None else _client_identity(provider),
            _strict_response_validation=_strict_response_validation,
        )
        # The SDK's own reference to the credentials it authenticated with, for
        # the places that hand a key to something other than this client (the
        # session MCP config, the realtime channel auth). The client reads no
        # key back, and `auth` is the generated `/auth` resource.
        self.sdk_auth: Auth = auth
        self.client_observations = observations
        if observations is not None:
            observations.set_api_origin(self.base_url)
        _install_client_log_forwarder(self._logger)
        # Warns once per deprecated toolkit version reported through the
        # `Composio-Deprecated-Toolkits` response header. The hook lives on the
        # underlying httpx client, which `copy()` / `with_options()` (and so
        # `without_retries`) reuse, so clones share it. Idempotent, and a
        # user-supplied client keeps its own hooks.
        _install_toolkit_deprecation_hook(self._client)
        self.provider = provider
        self.request_ctx = contextvars.ContextVar[RequestContext](
            "request_ctx",
            default={
                "id": None,
                "provider": provider,
            },
        )
        # Lazily-built sibling client with retries disabled; see `without_retries`.
        self._without_retries: t.Optional[te.Self] = None

    def with_options(  # type: ignore[override]
        self,
        *,
        _extra_kwargs: t.Mapping[str, t.Any] = {},
        **kwargs: t.Any,
    ) -> te.Self:
        """
        Clone the client, re-injecting the SDK-only constructor keywords.

        The generated ``with_options`` rebuilds the client via ``type(self)(...)``
        with the parent's ``auth``, ``scope``, ``identity`` and options, but
        cannot know ``provider``, which this subclass requires, or the SDK
        logger. Threading them through ``_extra_kwargs`` makes
        ``with_options`` work (e.g. ``with_options(max_retries=0)``).
        """
        return super().with_options(  # type: ignore[misc]
            _extra_kwargs={
                "provider": self.provider,
                # Share the parent's logger; otherwise constructing the clone
                # rebinds the process-wide client log forwarder to the default
                # `composio` logger.
                "logger": self._logger.logger,
                **_extra_kwargs,
            },
            **kwargs,
        )

    @property
    def without_retries(self) -> te.Self:
        """
        A cached sibling client that never retries requests.

        Used for tool executions and proxied API calls (``tools.execute``,
        ``tools.proxy``, and the session ``execute`` / ``proxy_execute`` paths),
        where a silent retry after a read timeout can duplicate a side effect
        (e.g. send an email twice). Reads keep the default retry behaviour.

        Scope: every execution path routes through this, because the backend
        does not deduplicate executions. Other non-idempotent writes
        (``auth_configs.create`` / ``update`` / ``delete``, ``mcp.update`` /
        ``delete``, ``connected_accounts.delete`` / ``refresh``,
        ``link.create``) keep the default retries — most are naturally
        idempotent on retry, and the durable fix is backend-honoured
        idempotency keys.

        The sibling is cached rather than rebuilt per call so a fresh client is
        not constructed on every execute/proxy (the hottest path); its options
        never change, so one per client suffices.
        """
        if self._without_retries is None:
            self._without_retries = self.with_options(max_retries=0)
        return self._without_retries

    def request(  # type: ignore[override]
        self,
        cast_to: t.Any,
        options: t.Mapping[str, t.Any],
        *,
        stream: bool = False,
        stream_cls: t.Optional[t.Type[t.Any]] = None,
    ) -> t.Any:
        # Bind this instance's logger for the request so the client's
        # lifecycle records reach it (see `_active_log_wrapper`).
        token = _active_log_wrapper.set(self._logger)
        try:
            return super().request(
                cast_to, options, stream=stream, stream_cls=stream_cls
            )
        finally:
            _active_log_wrapper.reset(token)

    def _make_status_error(
        self,
        err_msg: str,
        *,
        body: object,
        response: Response,
    ) -> APIStatusError:
        """
        Build status errors that are also ``ComposioError``s; see
        ``_with_sdk_error_base``.

        Every status error the client raises is built through this hook, so
        overriding it here covers all response paths at once.
        """
        return _as_sdk_error(
            super()._make_status_error(err_msg, body=body, response=response)
        )

    def _headers_for(self, url: str, **kwargs: t.Any) -> t.Dict[str, str]:
        """
        Add ``x-request-id`` to every dispatch to the API origin.

        The client builds every other header itself (credential from ``auth``,
        ``x-org-id`` / ``x-project-id`` from ``scope``, identity from
        ``identity``) and generates no request id, so this is all the override
        still does. The client calls it once per logical call (its retries
        reuse those headers) and again for each redirect hop, so a fresh id is
        minted per call and per same-origin hop unless the caller pinned one in
        ``default_headers`` or the request context. The keywords are forwarded
        untouched so the override does not depend on the client's private
        signature.
        """
        headers = super()._headers_for(url, **kwargs)
        target, base = URL(url), URL(self.base_url)
        if (target.scheme, target.host, target.port) != (
            base.scheme,
            base.host,
            base.port,
        ):
            return headers
        ctx = self.request_ctx.get()
        headers["x-request-id"] = (
            ctx.get("id") or headers.get("x-request-id") or uuid4().hex
        )
        return headers
