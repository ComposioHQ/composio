"""Run the shared provider invocation cases through both Python session clients."""

from __future__ import annotations

import asyncio
import json
import typing as t
from pathlib import Path

import httpx
import pytest
from pydantic import BaseModel

from composio import after_execute, before_execute
from composio.client import HttpClient
from composio_client import ProjectAuth
from composio.client._async import AsyncHttpClient
from composio.core.models._async_sessions import AsyncToolRouterSession
from composio.core.models._modifiers import ToolExecuteParams
from composio.core.models.custom_tool import build_custom_tools_map
from composio.core.models.experimental import ExperimentalAPI
from composio.core.models.tool_router_session import ToolRouterSession
from composio.core.models.tools import ToolExecutionResponse
from composio.core.provider import AgenticProvider
from composio.exceptions import ToolInputRequiredError

MATRIX = json.loads(
    (Path(__file__).parent / "fixtures/session-execution/case-matrix.json").read_text()
)
BATCH_SLUG = MATRIX["batchSlug"]
LOCAL_SLUG = MATRIX["localSlug"]


class EchoInput(BaseModel):
    tag: str


class CaptureProvider(AgenticProvider[t.Any, t.Any], name="capture"):
    async_tool_execution = "native"

    def wrap_tools(self, tools, execute_tool):
        assert LOCAL_SLUG in {tool.slug for tool in tools}
        return execute_tool


@pytest.mark.parametrize("case", MATRIX["cases"], ids=lambda case: case["name"])
@pytest.mark.parametrize("mode", ["sync", "async"])
def test_provider_session_invocation(case, mode):
    local_tags: list[str] = []
    remote_calls: list[list[str]] = []
    hook_calls: list[tuple[str, str, str]] = []
    pending = case.get("pendingApprovals", 0)
    direct = case["kind"] == "direct"
    slug = LOCAL_SLUG if direct else BATCH_SLUG
    expected_toolkit = "custom" if direct else "composio"

    @ExperimentalAPI().tool(slug="ECHO", preload=True)
    def echo(input: EchoInput, ctx):
        """Echo the input tag."""
        local_tags.append(input.tag)
        return {"tag": input.tag}

    @before_execute
    def before(tool: str, toolkit: str, params: ToolExecuteParams) -> ToolExecuteParams:
        hook_calls.append(("before", tool, toolkit))
        if case.get("beforeRejects"):
            raise RuntimeError("rejected batch")
        arguments = params["arguments"]
        if direct:
            assert arguments == {"tag": "original"}
            return {"arguments": {"tag": MATRIX["beforeTag"]}}
        tools = arguments["tools"]
        assert isinstance(tools, list)
        assert [item["tool_slug"] for item in tools] == case["tools"]
        return {
            "arguments": {
                **arguments,
                "tools": [
                    {**item, "arguments": {"tag": MATRIX["beforeTag"]}}
                    for item in tools
                ],
            }
        }

    @after_execute
    def after(
        tool: str, toolkit: str, response: ToolExecutionResponse
    ) -> ToolExecutionResponse:
        hook_calls.append(("after", tool, toolkit))
        data = response["data"]
        entries = (
            [(tool, data["tag"])]
            if "results" not in data
            else [
                (entry["tool_slug"], entry["response"]["data"]["tag"])
                for entry in data["results"]
            ]
        )
        return {
            **response,
            "data": {
                "entries": [
                    {"tool_slug": item_slug, "tag": f"{MATRIX['afterTag']}:{tag}"}
                    for item_slug, tag in entries
                ]
            },
        }

    def respond(request: httpx.Request) -> httpx.Response:
        nonlocal pending
        if request.method == "GET" and request.url.path.endswith("/tools"):
            return httpx.Response(
                200,
                json={
                    "items": [
                        {
                            "slug": BATCH_SLUG,
                            "name": "Multi execute",
                            "description": "Execute a batch",
                            "input_parameters": {"type": "object"},
                            "toolkit": {
                                "slug": "composio",
                                "name": "Composio",
                                "logo": "",
                            },
                        }
                    ],
                    "next_cursor": None,
                },
            )
        assert request.method == "POST" and request.url.path.endswith("/execute")
        items = json.loads(request.content)["arguments"]["tools"]
        remote_calls.append([item["tool_slug"] for item in items])
        assert all(item["arguments"] == {"tag": MATRIX["beforeTag"]} for item in items)
        if pending:
            pending -= 1
            return httpx.Response(
                200,
                json={
                    "result_type": "input_required",
                    "request_state": "opaque-request-state",
                    "input_requests": {
                        "approval_1": {
                            "type": "elicitation",
                            "mode": "form",
                            "message": "Allow the remote call?",
                            "requested_schema": {"type": "object"},
                        }
                    },
                },
            )
        return httpx.Response(
            200,
            json={
                "result_type": "completed",
                "error": None,
                "log_id": "log_test",
                "data": {
                    "results": [
                        {
                            "tool_slug": item["tool_slug"],
                            "response": {"successful": True, "data": item["arguments"]},
                        }
                        for item in items
                    ]
                },
            },
        )

    async def check(execute):
        arguments = (
            {"tag": "original"}
            if direct
            else {
                "tools": [
                    {"tool_slug": item_slug, "arguments": {"tag": "original"}}
                    for item_slug in case["tools"]
                ]
            }
        )
        if case.get("beforeRejects"):
            with pytest.raises(RuntimeError, match="rejected batch"):
                await execute(slug, arguments)
            assert hook_calls == [("before", slug, expected_toolkit)]
        else:
            for attempt in range(case.get("pendingApprovals", 0)):
                with pytest.raises(ToolInputRequiredError) as raised:
                    await execute(slug, arguments)
                assert raised.value.request_state == "opaque-request-state"
                assert list(raised.value.input_requests) == ["approval_1"]
                assert len(local_tags) == case["expected"]["localCallsWhilePending"]
                assert hook_calls == [("before", slug, expected_toolkit)] * (
                    attempt + 1
                )
            result = await execute(slug, arguments)
            assert result["data"]["entries"] == case["expected"]["entries"]
            assert hook_calls == [("before", slug, expected_toolkit)] * (
                case.get("pendingApprovals", 0) + 1
            ) + [("after", slug, expected_toolkit)]

        assert local_tags == [MATRIX["beforeTag"]] * case["expected"]["localCalls"]
        assert (
            remote_calls
            == [[item_slug for item_slug in case["tools"] if item_slug != LOCAL_SLUG]]
            * case["expected"]["remoteCalls"]
        )

    session_options: dict[str, t.Any] = {
        "provider": CaptureProvider(),
        "dangerously_allow_auto_upload_download_files": False,
        "session_id": "session_test",
        "mcp": None,
        "experimental": None,
        "custom_tools_map": build_custom_tools_map([echo]),
        "user_id": "user_123",
        "preloaded_custom_tool_slugs": [LOCAL_SLUG],
    }
    client_options: dict[str, t.Any] = {
        "auth": ProjectAuth("ak_test"),
        "provider": "test",
        "base_url": "https://backend.invalid",
    }
    transport = httpx.MockTransport(respond)

    async def run():
        if mode == "async":
            async with AsyncHttpClient(
                **client_options, http_client=httpx.AsyncClient(transport=transport)
            ) as client:
                execute = await AsyncToolRouterSession(
                    client=client, **session_options
                ).tools(modifiers=[before, after])
                await check(execute.aexecute)
        else:
            client = HttpClient(
                **client_options, http_client=httpx.Client(transport=transport)
            )
            with client:
                execute = ToolRouterSession(client=client, **session_options).tools(
                    modifiers=[before, after]
                )

                async def call(tool, arguments):
                    return execute(tool, arguments)

                await check(call)

    asyncio.run(run())
