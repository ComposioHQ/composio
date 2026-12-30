"""Tests for the CrewAI provider."""

import copy

import pytest
from composio.client.types import Tool

CrewAIProvider = pytest.importorskip("composio_crewai").CrewAIProvider


def test_wrap_tool_keeps_reference_declarations_and_validates_native_calls() -> None:
    """The native args schema and execution retain the complete source graph."""
    tool = Tool.model_construct(
        slug="TEST_REF",
        description="test",
        input_parameters={
            "type": "object",
            "properties": {"message": {"$ref": "#/$defs/Message"}},
            "required": ["message"],
            "$defs": {
                "Message": {
                    "type": "object",
                    "properties": {"subject": {"type": "string"}},
                    "required": ["subject"],
                }
            },
        },
    )

    received = []

    def execute_tool(slug, arguments):
        received.append(arguments)
        return {"successful": True, "data": arguments, "error": None}

    original = copy.deepcopy(tool.input_parameters)
    wrapped = CrewAIProvider().wrap_tool(tool, execute_tool)
    assert wrapped.args_schema is not None
    declaration = wrapped.args_schema.model_json_schema()
    assert declaration["properties"]["message"]["$ref"] == "#/$defs/Message"
    assert declaration["$defs"]["Message"]["properties"]["subject"] == {
        "type": "string"
    }
    wrapped.run(message={"subject": "hello"})
    assert received == [{"message": {"subject": "hello"}}]
    rejected = wrapped.run(message={})
    assert rejected["successful"] is False
    assert received == [{"message": {"subject": "hello"}}]
    assert tool.input_parameters == original
