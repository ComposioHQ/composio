"""Execute documented async boundaries with the real SDK and offline HTTP."""

import re
import socket
from pathlib import Path
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

import composio

DOCS = Path(__file__).resolve().parents[2] / "docs"


def async_examples(source):
    return re.findall(r'<Tab value="Async">\s*```python\n([\s\S]*?)\n```', source)


@pytest.fixture
def offline_clients(monkeypatch):
    clients = []
    original = composio.AsyncComposio

    def respond(request):
        path = request.url.path
        if path.endswith("/tools"):
            data = {"items": [], "next_cursor": None, "total_pages": 1}
        elif path.endswith("/link"):
            data = {
                "connected_account_id": "ca_test",
                "redirect_url": "https://example.invalid/connect",
            }
        elif path.endswith("/proxy_execute"):
            data = {
                "result_type": "completed",
                "status": 200,
                "data": {},
                "headers": {},
            }
        else:
            assert "/tool_router/session" in path
            data = {
                "session_id": "sess_test",
                "config_version": 1,
                "config": {"user_id": "user_1", "preload": {"tools": []}},
                "mcp": {"type": "http", "url": "https://backend.composio.dev/mcp"},
                "experimental": {
                    "custom_tools": [
                        {
                            "slug": "LOCAL_GET_USER_PROFILE",
                            "original_slug": "GET_USER_PROFILE",
                        },
                        {
                            "slug": "LOCAL_GMAIL_SEND_PROMO_EMAIL",
                            "original_slug": "SEND_PROMO_EMAIL",
                            "extends_toolkit": "gmail",
                        },
                    ],
                    "custom_toolkits": [
                        {
                            "slug": "USER_MANAGEMENT",
                            "tools": [
                                {
                                    "slug": "LOCAL_USER_MANAGEMENT_ASSIGN_ROLE",
                                    "original_slug": "ASSIGN_ROLE",
                                },
                            ],
                        }
                    ],
                },
            }
        return httpx.Response(200, json=data)

    def make_client(*args, **kwargs):
        http = httpx.AsyncClient(transport=httpx.MockTransport(respond))
        clients.append(http)
        kwargs.update(
            api_key="offline-test",
            allow_tracking=False,
            http_client=http,
            max_retries=0,
        )
        return original(*args, **kwargs)

    def no_network(*args, **kwargs):
        raise AssertionError("Unmocked network access")

    monkeypatch.setattr(composio, "AsyncComposio", make_client)
    monkeypatch.setattr(socket.socket, "connect", no_network)
    return clients


def test_email_cleanup_is_a_complete_program_and_closes_client(monkeypatch):
    requests = []

    def respond(request):
        requests.append((request.method, request.url.path))
        return httpx.Response(200, json={})

    http = httpx.AsyncClient(transport=httpx.MockTransport(respond))
    original = composio.AsyncComposio
    monkeypatch.setattr(
        composio,
        "AsyncComposio",
        lambda: original(
            api_key="offline-test", allow_tracking=False, http_client=http
        ),
    )
    monkeypatch.setenv("COMPOSIO_TRIGGER_ID", "ti_cleanup")
    source = (DOCS / "content/examples/email-triggered-agent.mdx").read_text()
    cleanup = next(code for code in async_examples(source) if "triggers.delete" in code)
    exec(compile(cleanup, "<email cleanup>", "exec"), {})  # noqa: S102 - committed docs example
    assert requests == [("DELETE", "/api/v3.1/trigger_instances/manage/ti_cleanup")]
    assert http.is_closed


def test_llamaindex_async_example_uses_framework_llm(offline_clients, monkeypatch):
    pytest.importorskip("composio_llamaindex")
    workflow = pytest.importorskip("llama_index.core.agent.workflow")
    pytest.importorskip("llama_index.llms.openai")
    monkeypatch.setenv("OPENAI_API_KEY", "offline-test")
    calls = []

    async def run(agent, *, user_msg):
        # Keep the real FunctionAgent/LLM constructors; only replace the model call.
        calls.append(user_msg)
        return "offline response"

    monkeypatch.setattr(workflow.FunctionAgent, "run", run)
    source = (DOCS / "content/docs/providers/llamaindex.mdx").read_text()
    (code,) = async_examples(source)
    exec(code, {})  # noqa: S102 - execute committed docs examples
    assert len(calls) == 1
    assert offline_clients and all(client.is_closed for client in offline_clients)


@pytest.mark.parametrize(
    "pattern,slug,arguments",
    [
        ("standalone", "LOCAL_GET_USER_PROFILE", {}),
        ("extension", "LOCAL_GMAIL_SEND_PROMO_EMAIL", {"to": "alice@example.invalid"}),
        (
            "toolkit",
            "LOCAL_USER_MANAGEMENT_ASSIGN_ROLE",
            {"user_id": "user_1", "role": "editor"},
        ),
    ],
)
def test_local_tool_steps_share_definitions_and_execute_before_close(
    offline_clients, pattern, slug, arguments
):
    source = (
        DOCS / "content/docs/extending-sessions/local-tools-and-toolkits.mdx"
    ).read_text()
    match = re.search(
        rf'<IntegrationContent value="{pattern}">([\s\S]*?)</IntegrationContent>',
        source,
    )
    assert match is not None, f"Missing {pattern} integration example"
    steps = async_examples(match[1])
    # Execute the displayed steps in order, including a call inside the context
    # as directed by the page. Definitions and handlers come from the docs.
    steps[-1] = steps[-1].replace(
        "        tools = await session.tools()",
        f"        tools = await session.tools()\n        result = await session.execute({slug!r}, arguments={arguments!r})\n        assert result.result_type == 'completed'\n        assert result.data",
    )
    exec("\n\n".join(steps), {})  # noqa: S102 - execute committed docs examples
    assert offline_clients and all(client.is_closed for client in offline_clients)


@pytest.mark.parametrize(
    "path,route,payload",
    [
        (
            "api-overviews/webhook-subscriptions.mdx",
            "/webhook",
            {
                "type": "composio.connected_account.expired",
                "data": {"id": "ca_test", "toolkit": {"slug": "gmail"}},
            },
        ),
        (
            "content/docs/setting-up-triggers/subscribing-to-events.mdx",
            "/webhooks/composio",
            {
                "type": "composio.trigger.message",
                "id": "evt_test",
                "timestamp": "2026-12-04T00:00:00Z",
                "metadata": {
                    "log_id": "log_test",
                    "trigger_slug": "GITHUB_COMMIT_EVENT",
                    "toolkit_slug": "github",
                    "trigger_id": "ti_test",
                    "connected_account_id": "ca_test",
                    "auth_config_id": "ac_test",
                    "user_id": "user_1",
                },
                "data": {"author": "Alice", "message": "test"},
            },
        ),
    ],
)
def test_webhook_client_lives_through_later_requests(
    offline_clients, monkeypatch, path, route, payload
):
    import base64
    import hashlib
    import hmac
    import json
    import time

    monkeypatch.setenv("COMPOSIO_WEBHOOK_SECRET", "offline-secret")
    source = (DOCS / path).read_text()
    code = next(
        example for example in async_examples(source) if "@app.post(" in example
    )
    notifications = []
    namespace: dict[str, Any] = {
        "lookup_user": lambda account: "user_1",
        "notify_user": notifications.append,
    }
    exec(code, namespace)  # noqa: S102 - execute committed docs examples
    body = json.dumps(payload)
    timestamp = str(int(time.time()))
    signature = base64.b64encode(
        hmac.new(
            b"offline-secret",
            f"evt_test.{timestamp}.{body}".encode(),
            hashlib.sha256,
        ).digest()
    ).decode()
    with TestClient(namespace["app"]) as client:
        assert offline_clients and not offline_clients[-1].is_closed
        for _ in range(2):
            response = client.post(
                route,
                content=body,
                headers={
                    "webhook-id": "evt_test",
                    "webhook-timestamp": timestamp,
                    "webhook-signature": f"v1,{signature}",
                    "content-type": "application/json",
                },
            )
            assert response.status_code == 200, response.text
            assert not offline_clients[-1].is_closed
    assert all(client.is_closed for client in offline_clients)
    if "expired" in payload["type"]:
        assert notifications == ["https://example.invalid/connect"] * 2
