"""SDK-owned logging and deprecation surface.

``Composio(...)`` accepts ``logger`` / ``logging_level`` and routes the
generated ``composio_client`` logger through the SDK's redacting wrapper.
Runtime deprecations (the client's response-driven ones and the SDK's own)
all surface as :class:`ComposioDeprecationWarning`.
"""

import asyncio
import io
import logging
import os
import subprocess
import sys
import typing as t
import warnings

import httpx
import pytest
from composio_client import ProjectAuth

from composio import (
    AsyncComposio,
    Composio,
    ComposioDeprecationWarning,
    exceptions,
)
from composio.client import (
    CLIENT_LOGGER_NAME,
    _ClientLogForwarder,
    _forwarding_wrappers,
)
from composio.client._async import AsyncHttpClient
from composio.core.models.base import allow_tracking
from composio.utils.logging import LogLevel, _VerbosityWrapper, setup

_LIST_BODY: dict[str, t.Any] = {
    "items": [],
    "next_cursor": None,
    "total_pages": 1,
    "current_page": 1,
    "total_items": 0,
}


@pytest.fixture(autouse=True)
def disable_telemetry():
    token = allow_tracking.set(False)
    yield
    allow_tracking.reset(token)


@pytest.fixture(autouse=True)
def reset_client_logger():
    """Start each test without the forwarder state earlier tests left behind.

    The forwarder and the set of live wrappers are process-wide, so a DEBUG
    instance from an earlier test would otherwise keep the client logger
    permissive and mask level assertions here.
    """
    client_logger = logging.getLogger(CLIENT_LOGGER_NAME)
    for handler in list(client_logger.handlers):
        if isinstance(handler, _ClientLogForwarder):
            client_logger.removeHandler(handler)
    _forwarding_wrappers.clear()
    client_logger.setLevel(logging.NOTSET)
    yield


@pytest.fixture
def custom_logger() -> t.Iterator[tuple[logging.Logger, io.StringIO]]:
    output = io.StringIO()
    logger = logging.getLogger("composio-test-sdk-owned-logger")
    logger.handlers = [logging.StreamHandler(output)]
    logger.propagate = False
    logger.setLevel(logging.DEBUG)
    yield logger, output
    logger.handlers = []


def _mock_transport(
    headers: t.Optional[dict[str, str]] = None,
    seen: t.Optional[list[httpx.Request]] = None,
) -> httpx.Client:
    def handler(request: httpx.Request) -> httpx.Response:
        if seen is not None:
            seen.append(request)
        return httpx.Response(200, json=_LIST_BODY, headers=headers or {})

    return httpx.Client(transport=httpx.MockTransport(handler))


def _forwarders() -> list[_ClientLogForwarder]:
    return [
        handler
        for handler in logging.getLogger(CLIENT_LOGGER_NAME).handlers
        if isinstance(handler, _ClientLogForwarder)
    ]


class TestCustomLogger:
    def test_sdk_logs_use_custom_logger_with_redaction(self, custom_logger):
        logger, output = custom_logger
        composio = Composio(api_key="test-key", logger=logger)

        assert composio.logger.logger is logger  # ty: ignore[missing-attribute]
        composio.logger.info("sdk record api_key=sdk-secret")

        text = output.getvalue()
        assert "sdk record" in text
        assert "sdk-secret" not in text
        assert "[REDACTED]" in text

    def test_client_records_are_forwarded_with_redaction(self, custom_logger):
        logger, output = custom_logger
        Composio(api_key="test-key", logger=logger)

        logging.getLogger(CLIENT_LOGGER_NAME).info(
            "Authorization: Bearer client-secret-token"
        )

        text = output.getvalue()
        assert "Authorization" in text
        assert "client-secret-token" not in text
        assert "[REDACTED]" in text

    def test_client_request_lifecycle_reaches_custom_logger(self, custom_logger):
        logger, output = custom_logger
        composio = Composio(
            api_key="test-key", http_client=_mock_transport(), logger=logger
        )

        composio.client.toolkits.list()

        text = output.getvalue()
        assert "path=/api/v3.1/toolkits" in text
        assert "status=200" in text

    def test_client_request_lifecycle_stays_out_of_info(self, custom_logger):
        logger, output = custom_logger
        logger.setLevel(logging.INFO)
        composio = Composio(
            api_key="test-key", http_client=_mock_transport(), logger=logger
        )

        composio.client.toolkits.list()

        assert logging.getLogger(CLIENT_LOGGER_NAME).level == logging.WARNING
        assert "path=/api/v3.1/toolkits" not in output.getvalue()

    def test_without_retries_clone_keeps_custom_logger(self, custom_logger):
        logger, output = custom_logger
        composio = Composio(
            api_key="test-key", http_client=_mock_transport(), logger=logger
        )

        composio.client.without_retries.toolkits.list()

        forwarders = _forwarders()
        assert len(forwarders) == 1
        assert forwarders[0].wrapper.logger is logger
        assert "path=/api/v3.1/toolkits" in output.getvalue()

    def test_client_logger_does_not_propagate_to_root(self, custom_logger):
        logger, _ = custom_logger
        Composio(api_key="test-key", logger=logger)

        client_logger = logging.getLogger(CLIENT_LOGGER_NAME)
        assert client_logger.propagate is False

    def test_forwarder_is_installed_once_per_logger(self, custom_logger):
        logger, _ = custom_logger
        Composio(api_key="test-key", logger=logger)
        Composio(api_key="test-key", logger=logger)

        forwarders = _forwarders()
        assert len(forwarders) == 1
        assert forwarders[0].wrapper.logger is logger

    def test_client_records_follow_the_requesting_instance(self, custom_logger):
        logger, output = custom_logger
        other = logging.getLogger("composio-test-sdk-owned-logger-other")
        other_output = io.StringIO()
        other.handlers = [logging.StreamHandler(other_output)]
        other.propagate = False
        other.setLevel(logging.DEBUG)
        try:
            first = Composio(
                api_key="test-key", http_client=_mock_transport(), logger=other
            )
            second = Composio(
                api_key="test-key", http_client=_mock_transport(), logger=logger
            )
            assert len(_forwarders()) == 1

            # A request through the earlier instance still logs to its own
            # logger, even though a newer instance was constructed since.
            first.client.without_retries.toolkits.list()
            assert "path=/api/v3.1/toolkits" in other_output.getvalue()
            assert "path=/api/v3.1/toolkits" not in output.getvalue()

            second.client.without_retries.toolkits.list()
            assert "path=/api/v3.1/toolkits" in output.getvalue()

            # Outside any request, records go to the most recent instance.
            logging.getLogger(CLIENT_LOGGER_NAME).info("delivered once")
            assert "delivered once" in output.getvalue()
            assert "delivered once" not in other_output.getvalue()
        finally:
            other.handlers = []

    def test_overlapping_async_requests_use_the_owning_logger(self, custom_logger):
        first_logger, first_output = custom_logger
        second_output = io.StringIO()
        second_logger = logging.Logger("other-async-sdk", level=logging.DEBUG)
        second_logger.addHandler(logging.StreamHandler(second_output))

        async def exercise():
            both_in_flight = asyncio.Barrier(2)

            async def respond(request):
                await both_in_flight.wait()
                return httpx.Response(200, json=_LIST_BODY)

            def client_for(logger):
                return AsyncHttpClient(
                    provider="logging-test",
                    auth=ProjectAuth("test-key"),
                    logger=logger,
                    http_client=httpx.AsyncClient(
                        transport=httpx.MockTransport(respond)
                    ),
                )

            async with (
                client_for(first_logger) as first,
                client_for(second_logger) as second,
            ):
                async with asyncio.timeout(5):
                    await asyncio.gather(
                        first.without_retries.toolkits.list(),
                        second.tools.list(),
                    )

        asyncio.run(exercise())
        assert "path=/api/v3.1/toolkits" in first_output.getvalue()
        assert "path=/api/v3.1/tools" not in first_output.getvalue()
        assert "path=/api/v3.1/tools" in second_output.getvalue()
        assert "path=/api/v3.1/toolkits" not in second_output.getvalue()

    def test_quieter_instance_does_not_silence_earlier_debug_instance(
        self, custom_logger
    ):
        logger, output = custom_logger
        quiet = logging.getLogger("composio-test-sdk-owned-logger-quiet")
        quiet_output = io.StringIO()
        quiet.handlers = [logging.StreamHandler(quiet_output)]
        quiet.propagate = False
        quiet.setLevel(logging.WARNING)
        try:
            debug_instance = Composio(
                api_key="test-key", http_client=_mock_transport(), logger=logger
            )
            quiet_instance = Composio(
                api_key="test-key", http_client=_mock_transport(), logger=quiet
            )
            # The shared source logger stays permissive enough for the DEBUG
            # instance; the quiet instance's wrapper filters its own output.
            assert logging.getLogger(CLIENT_LOGGER_NAME).level == logging.DEBUG

            debug_instance.client.without_retries.toolkits.list()
            assert "path=/api/v3.1/toolkits" in output.getvalue()

            quiet_instance.client.without_retries.toolkits.list()
            assert "path=/api/v3.1/toolkits" not in quiet_output.getvalue()
        finally:
            quiet.handlers = []

    def test_debug_instance_lowers_level_set_by_earlier_quiet_instance(
        self, custom_logger
    ):
        logger, output = custom_logger
        quiet = logging.getLogger("composio-test-sdk-owned-logger-quiet")
        quiet.handlers = [logging.StreamHandler(io.StringIO())]
        quiet.propagate = False
        quiet.setLevel(logging.WARNING)
        try:
            Composio(api_key="test-key", http_client=_mock_transport(), logger=quiet)
            assert logging.getLogger(CLIENT_LOGGER_NAME).level == logging.WARNING

            debug_instance = Composio(
                api_key="test-key", http_client=_mock_transport(), logger=logger
            )
            assert logging.getLogger(CLIENT_LOGGER_NAME).level == logging.DEBUG

            debug_instance.client.without_retries.toolkits.list()
            assert "path=/api/v3.1/toolkits" in output.getvalue()
        finally:
            quiet.handlers = []


class TestLoggingLevel:
    def test_logging_level_applies_to_sdk_and_client_loggers(self, custom_logger):
        logger, output = custom_logger
        composio = Composio(
            api_key="test-key", logger=logger, logging_level=LogLevel.WARNING
        )

        assert logger.level == logging.WARNING
        assert logging.getLogger(CLIENT_LOGGER_NAME).level == logging.WARNING

        composio.logger.info("sdk info dropped")
        logging.getLogger(CLIENT_LOGGER_NAME).info("client info dropped")
        composio.logger.warning("sdk warning kept")
        logging.getLogger(CLIENT_LOGGER_NAME).warning("client warning kept")

        text = output.getvalue()
        assert "dropped" not in text
        assert "sdk warning kept" in text
        assert "client warning kept" in text

    def test_logging_level_debug_enables_debug_records(self, custom_logger):
        logger, output = custom_logger
        logger.setLevel(logging.WARNING)
        composio = Composio(
            api_key="test-key", logger=logger, logging_level=LogLevel.DEBUG
        )

        composio.logger.debug("sdk debug kept")
        logging.getLogger(CLIENT_LOGGER_NAME).debug("client debug kept")

        text = output.getvalue()
        assert "sdk debug kept" in text
        assert "client debug kept" in text

    @pytest.mark.parametrize("sdk", [Composio, AsyncComposio])
    @pytest.mark.parametrize("level", [5, 15, 25, 55])
    def test_logger_with_unnamed_numeric_level_is_accepted(
        self, custom_logger, sdk, level
    ):
        logger, output = custom_logger
        logger.setLevel(level)

        composio = sdk(api_key="test-key", logger=logger)

        assert composio.logger.level == level
        composio.logger.error("sdk error")
        assert ("sdk error" in output.getvalue()) is (level <= logging.ERROR)

    def test_level_follows_later_changes(self):
        composio = Composio(api_key="test-key")
        original = composio.logger.level
        try:
            setup(LogLevel.ERROR)
            assert composio.logger.level == logging.ERROR
        finally:
            logging.getLogger("composio").setLevel(original)


_LONG_LINE = "line " * 1000


def _run_with_verbosity(value: t.Optional[str], code: str) -> str:
    """Run ``code`` in a fresh process, as the SDK reads the variable on import."""
    env = {k: v for k, v in os.environ.items() if k != "COMPOSIO_LOG_VERBOSITY"}
    if value is not None:
        env["COMPOSIO_LOG_VERBOSITY"] = value
    result = subprocess.run(
        [sys.executable, "-c", code], env=env, capture_output=True, text=True
    )
    assert result.returncode == 0, result.stderr
    return result.stdout


_LOG_ONE_LINE = """
import logging, sys
from composio import Composio

logger = logging.getLogger("custom")
logger.addHandler(logging.StreamHandler(sys.stdout))
logger.setLevel(logging.INFO)
logger.propagate = False
Composio(api_key="test-key", logger=logger).logger.info("line " * 1000)
"""

_LOG_FROM_CLONES_AFTER_ENVIRONMENT_CHANGE = """
import asyncio, logging, os, sys
from composio import AsyncComposio, Composio
from composio.core.models._async_resources.subscription import AsyncTriggerSubscription

os.environ["COMPOSIO_LOG_VERBOSITY"] = "1"
logger = logging.getLogger("composio")
logger.addHandler(logging.StreamHandler(sys.stdout))
logger.propagate = False

async def main():
    client = Composio(api_key="test-key").client
    async_client = AsyncComposio(api_key="test-key").client
    for source in (
        client,
        client.with_options(timeout=1),
        client.without_retries,
        async_client,
        async_client.with_options(timeout=1),
        async_client.without_retries,
        AsyncTriggerSubscription(async_client, None),
    ):
        source.logger.info("line " * 1000)

asyncio.run(main())
"""


class TestVerbosity:
    @pytest.mark.parametrize(
        ("value", "limit"),
        [
            (None, 256),
            ("", 256),
            ("abc", 256),
            ("-1", 256),
            ("2", 1024),
            ("7", None),
        ],
    )
    def test_environment_value_sets_line_limit(self, value, limit):
        expected = _LONG_LINE if limit is None else _LONG_LINE[:limit] + "..."
        assert _run_with_verbosity(value, _LOG_ONE_LINE) == expected + "\n"

    def test_clones_keep_the_limit_when_the_environment_changes(self):
        output = _run_with_verbosity("2", _LOG_FROM_CLONES_AFTER_ENVIRONMENT_CHANGE)

        assert output.splitlines() == [_LONG_LINE[:1024] + "..."] * 7

    def test_explicit_value_overrides_environment(self):
        output = _run_with_verbosity(
            "2",
            """
import logging, sys
from composio.utils.logging import _VerbosityWrapper

logger = logging.getLogger("custom")
logger.addHandler(logging.StreamHandler(sys.stdout))
logger.setLevel(logging.INFO)
logger.propagate = False
for verbosity_level in (-1, 0, 1, 4):
    _VerbosityWrapper(logger, verbosity_level=verbosity_level).info("line " * 1000)
""",
        )

        assert output.splitlines() == [
            _LONG_LINE[:256] + "...",
            _LONG_LINE[:256] + "...",
            _LONG_LINE[:512] + "...",
            _LONG_LINE,
        ]

    def test_line_at_the_limit_is_not_marked_as_truncated(self, custom_logger):
        logger, output = custom_logger

        _VerbosityWrapper(logger, verbosity_level=0).info(_LONG_LINE[:256])

        assert output.getvalue() == _LONG_LINE[:256] + "\n"


class TestDeprecationWarnings:
    def test_category_is_re_exported(self):
        assert exceptions.ComposioDeprecationWarning is ComposioDeprecationWarning
        assert issubclass(ComposioDeprecationWarning, UserWarning)
        assert not issubclass(ComposioDeprecationWarning, DeprecationWarning)

    def test_client_deprecation_header_reaches_caller(self, custom_logger):
        logger, _ = custom_logger
        composio = Composio(
            api_key="test-key",
            http_client=_mock_transport(headers={"Deprecation": "@1688169599"}),
            logger=logger,
        )

        with pytest.warns(ComposioDeprecationWarning, match="toolkits.list"):
            composio.client.toolkits.list()

    def test_no_warning_without_deprecation_header(self, custom_logger):
        logger, _ = custom_logger
        composio = Composio(
            api_key="test-key", http_client=_mock_transport(), logger=logger
        )

        with warnings.catch_warnings():
            warnings.simplefilter("error", ComposioDeprecationWarning)
            composio.client.toolkits.list()

    def test_tool_router_alias_warns_with_sdk_category(self):
        composio = Composio(api_key="test-key")

        with pytest.warns(ComposioDeprecationWarning, match="tool_router"):
            alias = composio.tool_router  # ty: ignore[deprecated]

        assert alias is composio.sessions


class TestToolsListWireParams:
    def test_search_is_sent_as_query(self, custom_logger):
        logger, _ = custom_logger
        seen: list[httpx.Request] = []
        composio = Composio(
            api_key="test-key", http_client=_mock_transport(seen=seen), logger=logger
        )

        with warnings.catch_warnings():
            warnings.simplefilter("error", ComposioDeprecationWarning)
            composio.tools.get_raw_composio_tools(search="github issues")

        assert len(seen) == 1
        params = seen[0].url.params
        assert params["query"] == "github issues"
        assert "search" not in params


_TOOL_BODY: dict[str, t.Any] = {
    "slug": "GMAIL_SEND_EMAIL",
    "name": "Send email",
    "description": "Sends an email",
    "input_parameters": {"type": "object", "properties": {}},
    "output_parameters": {"type": "object", "properties": {}},
    "toolkit": {"slug": "gmail", "name": "Gmail", "logo": ""},
    "version": "20250114_00",
}
_EXECUTE_BODY: dict[str, t.Any] = {
    "data": {"ok": True},
    "successful": True,
    "error": None,
}

_DEPRECATED_TOOLKITS_HEADER = "Composio-Deprecated-Toolkits"
_GMAIL_ITEM = (
    '"GMAIL";version="20250114_00";deprecated=@1779840000;'
    'sunset=@1787788800;reason="lifecycle"'
)


def _tool_transport(
    retrieve_headers: t.Optional[dict[str, str]] = None,
    execute_headers: t.Optional[dict[str, str]] = None,
    seen: t.Optional[list[httpx.Request]] = None,
    event_hooks: t.Optional[dict[str, list[t.Callable[..., t.Any]]]] = None,
) -> httpx.Client:
    """Serve the tool schema on GET and the execute body on POST."""

    def handler(request: httpx.Request) -> httpx.Response:
        if seen is not None:
            seen.append(request)
        if request.method == "POST":
            return httpx.Response(
                200, json=_EXECUTE_BODY, headers=execute_headers or {}
            )
        return httpx.Response(200, json=_TOOL_BODY, headers=retrieve_headers or {})

    return httpx.Client(
        transport=httpx.MockTransport(handler), event_hooks=event_hooks or {}
    )


class TestToolkitDeprecationHeader:
    """``Composio-Deprecated-Toolkits`` surfaces once per toolkit version as a
    :class:`ComposioDeprecationWarning`, beside the client's own ``Deprecation``
    handling and without ever failing the call."""

    @pytest.fixture(autouse=True)
    def _reset_warned(self):
        from composio.utils import toolkit_deprecation

        toolkit_deprecation._reset_for_tests()
        yield
        toolkit_deprecation._reset_for_tests()

    @staticmethod
    def _deprecations(caught: list[warnings.WarningMessage]) -> list[str]:
        return [
            str(w.message)
            for w in caught
            if issubclass(w.category, ComposioDeprecationWarning)
        ]

    def test_tool_retrieve_warns_once(self, custom_logger):
        logger, _ = custom_logger
        composio = Composio(
            api_key="test-key",
            http_client=_tool_transport(
                retrieve_headers={_DEPRECATED_TOOLKITS_HEADER: _GMAIL_ITEM}
            ),
            logger=logger,
        )

        with warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter("always")
            tool = composio.tools.get_raw_composio_tool_by_slug("GMAIL_SEND_EMAIL")
            composio.tools.get_raw_composio_tool_by_slug("GMAIL_SEND_EMAIL")

        assert tool.slug == "GMAIL_SEND_EMAIL"
        messages = self._deprecations(caught)
        assert len(messages) == 1
        assert "[Deprecation] Toolkit GMAIL version 20250114_00" in messages[0]
        assert "deprecated on 2026-05-27 (lifecycle)" in messages[0]
        assert "stop working on 2026-08-27" in messages[0]
        assert 'toolkit_versions={"gmail": "<version>"}' in messages[0]
        assert "COMPOSIO_TOOLKIT_VERSION_GMAIL" in messages[0]
        assert (
            "https://docs.composio.dev/docs/tools-direct/toolkit-versioning"
            "#deprecation-and-sunset"
        ) in messages[0]

    def test_execute_path_warns_once_across_retrieve_and_execute(self, custom_logger):
        logger, _ = custom_logger
        seen: list[httpx.Request] = []
        composio = Composio(
            api_key="test-key",
            http_client=_tool_transport(
                retrieve_headers={_DEPRECATED_TOOLKITS_HEADER: _GMAIL_ITEM},
                execute_headers={_DEPRECATED_TOOLKITS_HEADER: _GMAIL_ITEM},
                seen=seen,
            ),
            logger=logger,
        )

        with warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter("always")
            result = composio.tools.execute(
                "GMAIL_SEND_EMAIL", {}, user_id="user-1", version="20250114_00"
            )

        assert result["successful"] is True
        assert [request.method for request in seen] == ["GET", "POST"]
        assert len(self._deprecations(caught)) == 1

    def test_without_retries_clone_shares_the_hook(self, custom_logger):
        """Only the execute response, served through ``client.without_retries``,
        carries the header: the warning proves the clone shares the hook."""
        logger, _ = custom_logger
        composio = Composio(
            api_key="test-key",
            http_client=_tool_transport(
                execute_headers={_DEPRECATED_TOOLKITS_HEADER: _GMAIL_ITEM}
            ),
            logger=logger,
        )
        assert composio.client.without_retries._client is composio.client._client

        with warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter("always")
            composio.tools.execute(
                "GMAIL_SEND_EMAIL", {}, user_id="user-1", version="20250114_00"
            )

        messages = self._deprecations(caught)
        assert len(messages) == 1
        assert "GMAIL version 20250114_00" in messages[0]

    def test_no_header_no_warning(self, custom_logger):
        logger, _ = custom_logger
        composio = Composio(
            api_key="test-key", http_client=_tool_transport(), logger=logger
        )

        with warnings.catch_warnings():
            warnings.simplefilter("error", ComposioDeprecationWarning)
            composio.tools.get_raw_composio_tool_by_slug("GMAIL_SEND_EMAIL")
            composio.tools.execute(
                "GMAIL_SEND_EMAIL", {}, user_id="user-1", version="20250114_00"
            )

    def test_client_deprecation_and_toolkit_header_are_two_warnings(
        self, custom_logger
    ):
        logger, _ = custom_logger
        composio = Composio(
            api_key="test-key",
            http_client=_tool_transport(
                retrieve_headers={
                    "Deprecation": "@1688169599",
                    _DEPRECATED_TOOLKITS_HEADER: _GMAIL_ITEM,
                }
            ),
            logger=logger,
        )

        with warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter("always")
            composio.tools.get_raw_composio_tool_by_slug("GMAIL_SEND_EMAIL")

        messages = self._deprecations(caught)
        assert len(messages) == 2
        ours = [m for m in messages if "[Deprecation] Toolkit GMAIL" in m]
        theirs = [m for m in messages if "tools.retrieve" in m]
        assert len(ours) == 1
        assert len(theirs) == 1

    def test_malformed_header_keeps_body_and_stays_silent(self, custom_logger):
        logger, _ = custom_logger
        composio = Composio(
            api_key="test-key",
            http_client=_tool_transport(
                retrieve_headers={_DEPRECATED_TOOLKITS_HEADER: '"GMAIL;version=;;@@'}
            ),
            logger=logger,
        )

        with warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter("always")
            tool = composio.tools.get_raw_composio_tool_by_slug("GMAIL_SEND_EMAIL")

        assert tool.slug == "GMAIL_SEND_EMAIL"
        assert self._deprecations(caught) == []

    def test_user_http_client_keeps_its_own_hook_and_gets_ours(self, custom_logger):
        logger, _ = custom_logger
        user_seen: list[httpx.Response] = []

        def user_hook(response: httpx.Response) -> None:
            user_seen.append(response)

        http_client = _tool_transport(
            retrieve_headers={_DEPRECATED_TOOLKITS_HEADER: _GMAIL_ITEM},
            event_hooks={"response": [user_hook]},
        )
        composio = Composio(api_key="test-key", http_client=http_client, logger=logger)

        with warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter("always")
            composio.tools.get_raw_composio_tool_by_slug("GMAIL_SEND_EMAIL")

        assert http_client.event_hooks["response"][0] is user_hook
        assert len(http_client.event_hooks["response"]) == 2
        assert len(user_seen) == 1
        assert len(self._deprecations(caught)) == 1

    def test_second_instance_does_not_rewarn_until_reset(self, custom_logger):
        from composio.utils import toolkit_deprecation

        logger, _ = custom_logger
        headers = {_DEPRECATED_TOOLKITS_HEADER: _GMAIL_ITEM}

        with warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter("always")
            Composio(
                api_key="test-key",
                http_client=_tool_transport(retrieve_headers=headers),
                logger=logger,
            ).tools.get_raw_composio_tool_by_slug("GMAIL_SEND_EMAIL")
            Composio(
                api_key="test-key",
                http_client=_tool_transport(retrieve_headers=headers),
                logger=logger,
            ).tools.get_raw_composio_tool_by_slug("GMAIL_SEND_EMAIL")
            assert len(self._deprecations(caught)) == 1
            toolkit_deprecation._reset_for_tests()
            Composio(
                api_key="test-key",
                http_client=_tool_transport(retrieve_headers=headers),
                logger=logger,
            ).tools.get_raw_composio_tool_by_slug("GMAIL_SEND_EMAIL")

        assert len(self._deprecations(caught)) == 2
