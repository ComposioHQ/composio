"""Provider-facing session execution: one invocation, one before and one after hook.

The behavioral matrix lives in ``tests/fixtures/session-execution/case-matrix.json``
and is shared with the TypeScript runner (``sessionToolsModifiers.test.ts``) so both
SDKs are checked against the same rows.

The backend and the tool-schema lookup are mocked. The modifier application is not:
the hooks below are real ``before_execute`` / ``after_execute`` modifiers passed to the
public ``session.tools()`` entry point.
"""

from __future__ import annotations

import asyncio
import json
import typing as t
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from pydantic import BaseModel, Field

from composio import after_execute, before_execute
from composio.core.models._async_sessions import AsyncToolRouterSession
from composio.core.models.custom_tool import build_custom_tools_map
from composio.core.models.experimental import ExperimentalAPI
from composio.core.models.tool_router_session import ToolRouterSession
from composio.core.provider import AgenticProvider
from composio.exceptions import ToolInputRequiredError
from tests.conftest import mock_http_client

MATRIX = json.loads(
    (
        Path(__file__).parent / "fixtures" / "session-execution" / "case-matrix.json"
    ).read_text()
)
CASES = {case["name"]: case for case in MATRIX["cases"]}
HAPPY_PATH_CASES = [
    name
    for name, case in CASES.items()
    if not case.get("beforeRejects") and case.get("pendingApprovals") is None
]
BATCH_SLUG = MATRIX["batchSlug"]
LOCAL_SLUG = MATRIX["localSlug"]
REMOTE_SLUG = MATRIX["remoteSlug"]

exp = ExperimentalAPI()


class EchoInput(BaseModel):
    tag: str = Field(description="Tag to echo")


class _CapturingProvider(AgenticProvider[t.Any, t.Any], name="capturing"):
    """Keep the execute callback the session hands the provider."""

    async_tool_execution = "native"

    def __init__(self) -> None:
        self.execute_tool: t.Any = None

    def wrap_tools(self, tools: t.Sequence[t.Any], execute_tool: t.Any) -> t.Any:
        assert LOCAL_SLUG in [tool.slug for tool in tools]
        self.execute_tool = execute_tool
        return tools


def _meta_tool() -> MagicMock:
    meta = MagicMock()
    meta.slug = BATCH_SLUG
    meta.toolkit.slug = "composio"
    meta.input_parameters = {}
    return meta


def _tools_model(backend: t.Callable[..., t.Any], *, is_async: bool) -> MagicMock:
    model = MagicMock()
    schema_lookup = AsyncMock if is_async else MagicMock
    model.get_raw_tool_router_meta_tools = schema_lookup(return_value=[_meta_tool()])
    model._file_helper.enhance_schema_descriptions.side_effect = lambda schema: schema
    model._wrap_execute_tool_for_tool_router.return_value = backend
    return model


def _before_modifier() -> t.Any:
    def hook(tool: str, toolkit: str, params: t.Dict) -> t.Dict:
        arguments = params["arguments"]
        rewritten: t.Dict[str, t.Any] = {"tag": MATRIX["beforeTag"]}
        if isinstance(arguments.get("tools"), list):
            rewritten["tools"] = [
                {**item, "arguments": {"tag": MATRIX["beforeTag"]}}
                for item in arguments["tools"]
            ]
        return {"arguments": rewritten}

    return before_execute(hook)


def _after_modifier() -> t.Any:
    def hook(
        tool: str, toolkit: str, response: t.Dict[str, t.Any]
    ) -> t.Dict[str, t.Any]:
        data = response["data"]
        if isinstance(data.get("results"), list):
            entries = [
                {"tool_slug": item["tool_slug"], "tag": item["response"]["data"]["tag"]}
                for item in data["results"]
            ]
        else:
            entries = [{"tool_slug": tool, "tag": data["tag"]}]
        return {
            **response,
            "data": {
                "entries": [
                    {
                        "tool_slug": entry["tool_slug"],
                        "tag": f"{MATRIX['afterTag']}:{entry['tag']}",
                    }
                    for entry in entries
                ]
            },
        }

    return after_execute(hook)


def _completed(tools: t.List[t.Dict[str, t.Any]]) -> t.Dict[str, t.Any]:
    return {
        "data": {
            "results": [
                {
                    "tool_slug": item["tool_slug"],
                    "response": {"successful": True, "data": item["arguments"]},
                }
                for item in tools
            ]
        },
        "error": None,
        "successful": True,
    }


def _input_required() -> ToolInputRequiredError:
    return ToolInputRequiredError(
        f"Tool {BATCH_SLUG}",
        input_requests={
            "approval_1": {
                "type": "elicitation",
                "mode": "form",
                "message": "Allow GMAIL_ECHO to run?",
                "requested_schema": {"type": "object"},
            }
        },
        request_state="opaque-request-state",
    )


class _FakeBackend:
    """Echo the batch arguments, or answer with an approval while ``pending``."""

    def __init__(self, pending: int = 0) -> None:
        self.pending = pending
        self.calls: t.List[t.Dict[str, t.Any]] = []

    def _answer(self, arguments: t.Dict[str, t.Any]) -> t.Dict[str, t.Any]:
        self.calls.append(arguments)
        if self.pending:
            self.pending -= 1
            return {"raise": _input_required()}
        return {"result": _completed(arguments["tools"])}

    def settle(self, slug: str, arguments: t.Dict[str, t.Any]) -> t.Dict[str, t.Any]:
        answer = self._answer(arguments)
        if "raise" in answer:
            raise answer["raise"]
        return answer["result"]

    async def asettle(
        self, slug: str, arguments: t.Dict[str, t.Any]
    ) -> t.Dict[str, t.Any]:
        return self.settle(slug, arguments)


@pytest.fixture
def echo_calls() -> t.List[str]:
    return []


@pytest.fixture
def echo_tool(echo_calls: t.List[str]) -> t.Any:
    @exp.tool(slug="ECHO", preload=True)
    def echo(input: EchoInput, ctx):
        """Echo the tag back."""
        echo_calls.append(input.tag)
        return {"tag": input.tag}

    return echo


def _sync_session(
    echo_tool: t.Any, provider: _CapturingProvider, backend: _FakeBackend
):
    session = ToolRouterSession(
        client=mock_http_client(MagicMock),
        provider=provider,
        dangerously_allow_auto_upload_download_files=False,
        session_id="session_test",
        mcp=MagicMock(),
        experimental=MagicMock(),
        custom_tools_map=build_custom_tools_map([echo_tool]),
        user_id="user_123",
        preloaded_custom_tool_slugs=[LOCAL_SLUG],
    )
    with patch("composio.core.models.tools.Tools") as tools_class:
        tools_class.return_value = _tools_model(backend.settle, is_async=False)
        session.tools(modifiers=[_before_modifier(), _after_modifier()])
    return provider.execute_tool


def _async_session(echo_tool: t.Any, provider: _CapturingProvider):
    session = AsyncToolRouterSession(
        client=mock_http_client(MagicMock),
        provider=provider,
        dangerously_allow_auto_upload_download_files=False,
        session_id="session_test",
        mcp=MagicMock(),
        experimental=MagicMock(),
        custom_tools_map=build_custom_tools_map([echo_tool]),
        user_id="user_123",
        preloaded_custom_tool_slugs=[LOCAL_SLUG],
    )
    return session


def _call_arguments(case: t.Dict[str, t.Any]) -> t.Dict[str, t.Any]:
    if case["kind"] == "direct":
        return {"tag": "original"}
    return {
        "tools": [
            {"tool_slug": slug, "arguments": {"tag": "original"}}
            for slug in case["tools"]
        ]
    }


def _call_sync(execute_tool: t.Any, case: t.Dict[str, t.Any]) -> t.Dict[str, t.Any]:
    arguments = _call_arguments(case)
    if case["kind"] == "direct":
        return execute_tool(slug=LOCAL_SLUG, arguments=arguments)
    return execute_tool(slug=BATCH_SLUG, arguments=arguments)


async def _call_async(
    execute_tool: t.Any, case: t.Dict[str, t.Any]
) -> t.Dict[str, t.Any]:
    arguments = _call_arguments(case)
    if case["kind"] == "direct":
        return await execute_tool.aexecute(slug=LOCAL_SLUG, arguments=arguments)
    return await execute_tool.aexecute(slug=BATCH_SLUG, arguments=arguments)


def _assert_entries(case: t.Dict[str, t.Any], result: t.Dict[str, t.Any]) -> None:
    expected = case["expected"].get("entries")
    if expected is not None:
        assert result["data"]["entries"] == expected


@pytest.mark.parametrize("case_name", HAPPY_PATH_CASES)
def test_sync_runs_its_modifiers_once(case_name: str, echo_tool, echo_calls):
    case = CASES[case_name]
    provider = _CapturingProvider()
    backend = _FakeBackend()
    execute_tool = _sync_session(echo_tool, provider, backend)

    result = _call_sync(execute_tool, case)

    assert len(echo_calls) == case["expected"]["localCalls"]
    assert len(backend.calls) == case["expected"]["remoteCalls"]
    _assert_entries(case, result)


@pytest.mark.parametrize("case_name", HAPPY_PATH_CASES)
def test_async_runs_its_modifiers_once(case_name: str, echo_tool, echo_calls):
    case = CASES[case_name]
    provider = _CapturingProvider()
    backend = _FakeBackend()

    async def scenario() -> t.Dict[str, t.Any]:
        session = _async_session(echo_tool, provider)
        with patch("composio.core.models._async_sessions.AsyncTools") as tools_class:
            tools_class.return_value = _tools_model(backend.asettle, is_async=True)
            await session.tools(modifiers=[_before_modifier(), _after_modifier()])
        return await _call_async(provider.execute_tool, case)

    result = asyncio.run(scenario())

    assert len(echo_calls) == case["expected"]["localCalls"]
    assert len(backend.calls) == case["expected"]["remoteCalls"]
    _assert_entries(case, result)


def test_sync_reports_the_local_toolkit_and_rewrites_its_argument(
    echo_tool, echo_calls
):
    case = CASES["direct local tool"]
    provider = _CapturingProvider()
    seen: t.List[t.Tuple[str, str]] = []

    def hook(tool: str, toolkit: str, params: t.Dict) -> t.Dict:
        seen.append((tool, toolkit))
        return {"arguments": {"tag": MATRIX["beforeTag"]}}

    session = ToolRouterSession(
        client=mock_http_client(MagicMock),
        provider=provider,
        dangerously_allow_auto_upload_download_files=False,
        session_id="session_test",
        mcp=MagicMock(),
        experimental=MagicMock(),
        custom_tools_map=build_custom_tools_map([echo_tool]),
        user_id="user_123",
        preloaded_custom_tool_slugs=[LOCAL_SLUG],
    )
    with patch("composio.core.models.tools.Tools") as tools_class:
        tools_class.return_value = _tools_model(_FakeBackend().settle, is_async=False)
        session.tools(modifiers=[before_execute(hook)])

    _call_sync(provider.execute_tool, case)

    # The canonical bound slug and the toolkit the emitted schema advertises.
    assert seen == [(LOCAL_SLUG, "custom")]
    assert echo_calls == [MATRIX["beforeTag"]]


@pytest.mark.parametrize("module", ["sync", "async"])
def test_dispatch_is_skipped_when_before_rejects(module: str, echo_tool, echo_calls):
    backend = _FakeBackend()

    def hook(tool: str, toolkit: str, params: t.Dict) -> t.Dict:
        raise RuntimeError("rejected batch")

    def rejecting_tools_model(is_async: bool) -> MagicMock:
        return _tools_model(
            backend.asettle if is_async else backend.settle, is_async=is_async
        )

    if module == "sync":
        provider = _CapturingProvider()
        session = ToolRouterSession(
            client=mock_http_client(MagicMock),
            provider=provider,
            dangerously_allow_auto_upload_download_files=False,
            session_id="session_test",
            mcp=MagicMock(),
            experimental=MagicMock(),
            custom_tools_map=build_custom_tools_map([echo_tool]),
            user_id="user_123",
            preloaded_custom_tool_slugs=[LOCAL_SLUG],
        )
        with patch("composio.core.models.tools.Tools") as tools_class:
            tools_class.return_value = rejecting_tools_model(is_async=False)
            session.tools(modifiers=[before_execute(hook)])
        with pytest.raises(RuntimeError, match="rejected batch"):
            _call_sync(provider.execute_tool, CASES["before modifier rejects"])
    else:

        async def scenario() -> None:
            provider = _CapturingProvider()
            session = _async_session(echo_tool, provider)
            with patch(
                "composio.core.models._async_sessions.AsyncTools"
            ) as tools_class:
                tools_class.return_value = rejecting_tools_model(is_async=True)
                await session.tools(modifiers=[before_execute(hook)])
            with pytest.raises(RuntimeError, match="rejected batch"):
                await _call_async(
                    provider.execute_tool, CASES["before modifier rejects"]
                )

        asyncio.run(scenario())

    assert echo_calls == []
    assert backend.calls == []


def test_sync_writes_nothing_locally_while_an_approval_is_pending(
    echo_tool, echo_calls
):
    # An approval retry/transition simulation, not public approval resumption: the
    # same invocation is repeated and the fake backend changes its answer.
    case = CASES["mixed batch awaiting approval, then completed"]
    provider = _CapturingProvider()
    backend = _FakeBackend(pending=case["pendingApprovals"])
    execute_tool = _sync_session(echo_tool, provider, backend)

    with pytest.raises(ToolInputRequiredError) as raised:
        _call_sync(execute_tool, case)

    assert raised.value.request_state == "opaque-request-state"
    assert list(raised.value.input_requests) == ["approval_1"]
    assert len(echo_calls) == case["expected"]["localCallsWhilePending"]

    result = _call_sync(execute_tool, case)

    assert echo_calls == [MATRIX["beforeTag"]]
    assert len(backend.calls) == case["expected"]["remoteCalls"]
    _assert_entries(case, result)


def test_async_writes_nothing_locally_while_an_approval_is_pending(
    echo_tool, echo_calls
):
    case = CASES["mixed batch awaiting approval, then completed"]
    provider = _CapturingProvider()
    backend = _FakeBackend(pending=case["pendingApprovals"])

    async def scenario() -> t.Dict[str, t.Any]:
        session = _async_session(echo_tool, provider)
        with patch("composio.core.models._async_sessions.AsyncTools") as tools_class:
            tools_class.return_value = _tools_model(backend.asettle, is_async=True)
            await session.tools(modifiers=[_before_modifier(), _after_modifier()])
        with pytest.raises(ToolInputRequiredError) as raised:
            await _call_async(provider.execute_tool, case)
        assert raised.value.request_state == "opaque-request-state"
        assert list(raised.value.input_requests) == ["approval_1"]
        assert echo_calls == []
        return await _call_async(provider.execute_tool, case)

    result = asyncio.run(scenario())

    assert echo_calls == [MATRIX["beforeTag"]]
    assert len(backend.calls) == case["expected"]["remoteCalls"]
    _assert_entries(case, result)
