"""Exercise item schemas through the real optional Google ADK provider."""

import asyncio
import socket

import pytest
from composio.client.types import Tool
from composio.exceptions import JSONSchemaRefResolutionError

google_adk = pytest.importorskip("composio_google_adk")


@pytest.mark.unit
def test_wrap_tool_executes_through_the_composio_callback():
    tool = Tool.model_construct(
        slug="GET_WEATHER",
        description="Get the weather",
        input_parameters={
            "type": "object",
            "properties": {"city": {"type": "string"}},
            "required": ["city"],
        },
    )
    calls = []

    def execute_tool(slug, arguments):
        calls.append((slug, arguments))
        return {"data": {"temp": 21}, "error": None, "successful": True}

    wrapped = google_adk.GoogleAdkProvider().wrap_tool(tool, execute_tool=execute_tool)
    declaration = wrapped._get_declaration()
    assert declaration.name == "GET_WEATHER"
    assert declaration.parameters_json_schema["required"] == ["city"]

    result = asyncio.run(wrapped.run_async(args={"city": "Rome"}, tool_context=None))
    assert result == {"data": {"temp": 21}, "error": None, "successful": True}
    assert calls == [("GET_WEATHER", {"city": "Rome"})]


@pytest.mark.unit
@pytest.mark.schema
@pytest.mark.parametrize("combiner", ["anyOf", "oneOf"])
@pytest.mark.parametrize("depth", [0, 60, 96], ids=["nullable", "deep", "depth-limit"])
def test_array_items_reach_the_adk_declaration(combiner, depth, monkeypatch):
    def reject_network(*args, **kwargs):
        pytest.fail("Tool declaration generation must not use the network")

    monkeypatch.setattr(socket.socket, "connect", reject_network)
    monkeypatch.setattr(socket, "getaddrinfo", reject_network)
    items = {combiner: [{"type": "string"}, {"type": "null"}]}
    for _ in range(depth):
        items = {combiner: [items]}
    tool = Tool.model_construct(
        slug="offline_schema_probe",
        description="Offline schema probe",
        input_parameters={
            "type": "object",
            "properties": {
                "values": {
                    "type": "array",
                    "items": items,
                }
            },
            "required": ["values"],
        },
    )

    def execute_tool(**kwargs):
        pytest.fail("Generating a tool declaration must not execute the tool")

    if depth == 96:
        with pytest.raises(JSONSchemaRefResolutionError, match="safety cap"):
            google_adk.GoogleAdkProvider().wrap_tool(tool, execute_tool=execute_tool)
        return
    wrapped = google_adk.GoogleAdkProvider().wrap_tool(tool, execute_tool=execute_tool)
    declaration = wrapped._get_declaration()
    assert declaration.parameters_json_schema["properties"]["values"]["items"] == items
