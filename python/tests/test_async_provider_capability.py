"""Execution capability negotiation at the user-facing discovery boundary."""

import asyncio
import functools
import json
import threading
from collections.abc import Callable
from types import SimpleNamespace
from typing import Any
from unittest.mock import AsyncMock, Mock
from uuid import uuid4

import httpx
import pytest

from composio import AsyncComposio, Composio
from composio.core.provider import _async
from composio.core.provider._openai import OpenAIProvider
from composio.core.provider._async import (
    AsyncToolCallback,
    require_async_tool_execution,
)
from composio.core.provider.agentic import AgenticProvider
from composio.exceptions import ValidationError


class UndeclaredProvider(AgenticProvider[object, list[object]], name="undeclared"):
    pass


def test_unsupported_adapter_fails_before_discovery():
    async def exercise():
        calls = []

        def respond(request):
            calls.append(request.method)
            assert request.method == "POST"
            return httpx.Response(
                201,
                json={
                    "session_id": "sess_1",
                    "mcp": {"type": "http", "url": "https://example.invalid/mcp"},
                    "config_version": 1,
                    "config": {
                        "user_id": "u",
                        "execute": {},
                        "search": {},
                        "preload": {"tools": []},
                    },
                },
            )

        http = httpx.AsyncClient(transport=httpx.MockTransport(respond))
        async with AsyncComposio(
            api_key="unused",
            provider=UndeclaredProvider(),
            allow_tracking=False,
            http_client=http,
        ) as client:
            with pytest.raises(
                ValidationError, match="UndeclaredProvider.*AsyncComposio"
            ):
                await client.tools.get("u", tools=["X"])
            assert calls == []
            session = await client.create(user_id="u")
            with pytest.raises(ValidationError, match="worker_thread"):
                await session.tools()
            assert calls == ["POST"]

    asyncio.run(exercise())


@pytest.mark.parametrize("wrapper", ["wrap_tool", "wrap_tools"])
def test_capability_is_inherited_only_with_unchanged_wrappers(wrapper):
    class Native(UndeclaredProvider, name="native"):
        async_tool_execution = "native"

    class Derived(Native, name="derived"):
        pass

    class Custom(Derived, name="custom"):
        pass

    require_async_tool_execution(Custom())
    setattr(Custom, wrapper, lambda self, *args: None)
    with pytest.raises(ValidationError, match="Custom"):
        require_async_tool_execution(Custom())

    class Declared(Custom, name="declared"):
        async_tool_execution = "worker_thread"

    require_async_tool_execution(Declared())


@pytest.mark.parametrize(
    ("installed", "accepted"),
    [("0.33.2", False), ("0.34.0", True), ("0.35.1", True), ("0.36.0rc1", True)],
)
def test_published_wrapper_without_declaration_is_gated_by_release(
    monkeypatch, installed, accepted
):
    class OpenAIAgentsProvider(UndeclaredProvider, name="published_openai_agents"):
        pass

    OpenAIAgentsProvider.__module__ = "composio_openai_agents.provider"
    OpenAIAgentsProvider.__qualname__ = "OpenAIAgentsProvider"
    monkeypatch.setattr(
        _async,
        "version",
        lambda distribution: {"composio-openai-agents": installed}[distribution],
    )
    if accepted:
        require_async_tool_execution(OpenAIAgentsProvider())
    else:
        with pytest.raises(ValidationError, match="OpenAIAgentsProvider"):
            require_async_tool_execution(OpenAIAgentsProvider())


def test_async_client_leaves_a_shared_provider_bound_to_the_sync_client():
    async def exercise():
        sync_client = Composio(api_key="unused", allow_tracking=False)
        provider = sync_client.provider
        sync_binding = provider.execute_tool
        async with AsyncComposio(
            api_key="unused", provider=provider, allow_tracking=False
        ) as async_client:
            assert async_client.provider is not provider
            assert provider.execute_tool == sync_binding

    asyncio.run(exercise())


@pytest.mark.parametrize("shared_with_sync_client", [False, True])
def test_original_provider_points_to_the_async_clients_copy(shared_with_sync_client):
    async def exercise():
        provider = OpenAIProvider()
        if shared_with_sync_client:
            Composio(api_key="unused", provider=provider, allow_tracking=False)
        async with AsyncComposio(
            api_key="unused", provider=provider, allow_tracking=False
        ):
            with pytest.raises(
                RuntimeError, match="OpenAIProvider.*`composio.provider`"
            ):
                await provider.aexecute_tool("X", {}, user_id="u")

    asyncio.run(exercise())


class _Restoring:
    """Wrap a tool and build a call that needs the wrapper's argument mapping.

    Each instance uses its own tool name: the fallback mapping is shared by
    every provider in the process.
    """

    def __init__(self, name: str):
        self.name = name
        self.slug = f"X_{uuid4().hex}"
        if name == "anthropic":
            self.provider_type = pytest.importorskip(
                "composio_anthropic"
            ).AnthropicProvider
        else:
            from composio.core.provider._openai_responses import (
                OpenAIResponsesProvider,
            )

            self.provider_type = functools.partial(OpenAIResponsesProvider, strict=True)

    def wrap(self, provider, field: str = "$filter x"):
        """Return the declarations and a call whose arguments need restoring."""
        tool = Mock(slug=self.slug, description="x")
        if self.name == "anthropic":
            from anthropic.types import ToolUseBlock

            tool.input_parameters = {
                "type": "object",
                "properties": {field: {"type": "string"}},
            }
            declarations = provider.wrap_tools([tool])
            (alias,) = declarations[0]["input_schema"]["properties"]
            call = ToolUseBlock(
                type="tool_use", id="1", name=self.slug, input={alias: "v"}
            )
            return declarations, call, {field: "v"}

        from openai.types.responses.response_output_item import (
            ResponseFunctionToolCall,
        )

        tool.input_parameters = {
            "type": "object",
            "properties": {field: {"type": "string"}, "n": {"type": "integer"}},
            "required": [field],
        }
        call = ResponseFunctionToolCall(
            type="function_call",
            call_id="1",
            name=self.slug,
            arguments=json.dumps({field: "v", "n": None}),
        )
        return provider.wrap_tools([tool]), call, {field: "v"}

    @staticmethod
    def run(provider, call, **kwargs) -> dict:
        """Execute through a session, synchronously and asynchronously."""
        result = SimpleNamespace(data={}, error=None, log_id="l", result_type="r")
        sync_session = Mock()
        sync_session.execute.return_value = result
        provider.execute_tool_call(session=sync_session, tool_call=call, **kwargs)
        async_session = AsyncMock()
        async_session.execute.return_value = result
        asyncio.run(
            provider.aexecute_tool_call(session=async_session, tool_call=call, **kwargs)
        )
        (sync_arguments,) = {
            json.dumps(session.execute.call_args.kwargs["arguments"])
            for session in (sync_session, async_session)
        }
        return json.loads(sync_arguments)


@pytest.mark.parametrize("name", ["anthropic", "openai_responses"])
def test_any_provider_instance_restores_tools_another_one_wrapped(name):
    case = _Restoring(name)

    async def clients():
        provider = case.provider_type()
        async with (
            AsyncComposio(
                api_key="unused", provider=provider, allow_tracking=False
            ) as first,
            AsyncComposio(
                api_key="unused", provider=first.provider, allow_tracking=False
            ) as second,
        ):
            return provider, first.provider, second.provider

    original, first, second = asyncio.run(clients())
    declarations, call, expected = case.wrap(second)
    for provider in (original, first, case.provider_type()):
        assert case.run(provider, call) == expected
        assert case.run(provider, call, tools=declarations) == expected

    # A copied declaration has lost its mapping, so it is rejected.
    with pytest.raises(ValueError, match="original tool declaration"):
        case.run(original, call, tools=[dict(declarations[0])])

    other = _Restoring(name)
    _, reverse_call, reverse_expected = other.wrap(original)
    assert other.run(second, reverse_call) == reverse_expected


@pytest.mark.parametrize("name", ["anthropic", "openai_responses"])
@pytest.mark.parametrize("other", ["renamed", "untranslated"])
def test_conflicting_fetches_require_the_declarations(name, other):
    case = _Restoring(name)
    declarations, call, expected = case.wrap(case.provider_type())
    if other == "renamed":
        case.wrap(case.provider_type(), field="$other field")
    elif name == "anthropic":
        # A schema whose parameter names need no renaming.
        case.wrap(case.provider_type(), field="plain")
    else:
        from composio.core.provider._openai_responses import OpenAIResponsesProvider

        case.wrap(OpenAIResponsesProvider())
    executor = case.provider_type()
    with pytest.raises(ValueError, match="tools="):
        case.run(executor, call)
    assert case.run(executor, call, tools=declarations) == expected


def test_worker_provider_runs_the_callback_on_its_owning_loop():
    class WorkerProvider(UndeclaredProvider, name="worker"):
        async_tool_execution = "worker_thread"

        async def invoke(self, callback: Callable[[str], Any]):
            return await asyncio.to_thread(callback, "test")

    async def exercise():
        loop = asyncio.get_running_loop()
        provider = WorkerProvider()
        require_async_tool_execution(provider)

        async def execute(slug):
            assert asyncio.get_running_loop() is loop
            return slug

        callback = AsyncToolCallback(execute)
        assert await provider.invoke(callback) == "test"
        with pytest.raises(RuntimeError, match="worker thread"):
            callback("test")

    asyncio.run(exercise())


def test_worker_event_loop_awaits_callback_on_owner_and_forwards_cancellation():
    async def exercise():
        owner = asyncio.get_running_loop()
        started = threading.Event()
        cancelled = asyncio.Event()

        async def execute(wait):
            assert asyncio.get_running_loop() is owner
            if wait:
                started.set()
                try:
                    await asyncio.Event().wait()
                finally:
                    cancelled.set()
            return "done"

        callback = AsyncToolCallback(execute)

        async def invoke_from_worker():
            assert await callback.aexecute(False) == "done"
            pending = asyncio.create_task(callback.aexecute(True))
            assert await asyncio.to_thread(started.wait, 2)
            pending.cancel()
            with pytest.raises(asyncio.CancelledError):
                await pending

        async with asyncio.timeout(5):
            await asyncio.to_thread(asyncio.run, invoke_from_worker())
            await cancelled.wait()

    asyncio.run(exercise())


def test_async_callback_reports_closed_owner_loop():
    async def create_callback():
        return AsyncToolCallback(asyncio.sleep)

    callback = asyncio.run(create_callback())
    with pytest.raises(RuntimeError, match="no longer running"):
        asyncio.run(callback.aexecute(0))
