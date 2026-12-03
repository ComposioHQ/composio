"""Tests for provider-facing tool schema aliases."""

import asyncio
import copy
import importlib.util
import os
import re
import sys
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock

import pytest

from composio.exceptions import InvalidSchemaError
from composio.utils.shared import (
    alias_tool_input_schema,
    json_schema_to_model,
    validate_and_serialize_tool_arguments,
    substitute_reserved_python_keywords,
)

PYTHON_ROOT = Path(__file__).resolve().parents[1]
ANTHROPIC_PROPERTY_RE = re.compile(r"^[a-zA-Z0-9_.-]{1,64}$")


def _optional_sdk(module_name: str, provider: str):
    selected = set(os.environ.get("COMPOSIO_SCHEMA_PROVIDERS", "").split())
    if not selected:
        selected = set(os.environ.get("COMPOSIO_EXPECTED_PROVIDERS", "").split())
    if provider in selected:
        # Selected provider lanes must fail if their real dependency is missing.
        return importlib.import_module(module_name)
    return pytest.importorskip(
        module_name,
        reason=f"Optional {provider} SDK is not installed and the provider is not selected",
        exc_type=ImportError,
    )


def _load_module(monkeypatch, module_name: str, path: Path):
    spec = importlib.util.spec_from_file_location(module_name, path)
    assert spec is not None
    assert spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    monkeypatch.setitem(sys.modules, module_name, module)
    spec.loader.exec_module(module)
    return module


def test_alias_tool_input_schema_restores_nested_aliases_without_mutating_schema():
    schema = {
        "type": "object",
        "properties": {
            "from": {"type": "string"},
            "payload": {
                "type": "object",
                "properties": {"class": {"type": "string"}},
                "required": ["class"],
            },
            "items": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {"for": {"type": "string"}},
                    "required": ["for"],
                },
            },
        },
        "required": ["from", "payload"],
    }
    original = copy.deepcopy(schema)

    aliases = alias_tool_input_schema(schema)

    assert schema == original
    assert list(aliases.schema["properties"]) == ["from_rs", "payload", "items"]
    assert aliases.schema["required"] == ["from_rs", "payload"]
    assert aliases.schema["properties"]["payload"]["required"] == ["class_rs"]
    assert aliases.schema["properties"]["items"]["items"]["required"] == ["for_rs"]

    arguments = {
        "from_rs": "sender@example.com",
        "payload": {"class_rs": "primary"},
        "items": [{"for_rs": "recipient@example.com"}],
    }
    assert aliases.restore_arguments(arguments) == {
        "from": "sender@example.com",
        "payload": {"class": "primary"},
        "items": [{"for": "recipient@example.com"}],
    }


def test_array_prefix_and_tail_restore_aliases_by_position():
    schema = {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "type": "object",
        "properties": {
            "items": {
                "type": "array",
                "prefixItems": [
                    {"type": "object", "properties": {"from_rs": {"type": "string"}}},
                    {"type": "object", "properties": {"class": {"type": "string"}}},
                ],
                "items": {"type": "object", "properties": {"from": {"type": "string"}}},
            }
        },
    }
    aliases = alias_tool_input_schema(schema)
    wire_arguments = {
        "items": [{"from_rs": "prefix"}, {"class_rs": "category"}, {"from_rs": "tail"}]
    }
    model = json_schema_to_model(aliases.schema)
    validated = validate_and_serialize_tool_arguments(model, wire_arguments)
    assert aliases.restore_arguments(validated) == {
        "items": [{"from_rs": "prefix"}, {"class": "category"}, {"from": "tail"}]
    }


def test_alias_tool_input_schema_rejects_duplicate_aliases():
    schema = {
        "type": "object",
        "properties": {
            "from": {"type": "string"},
            "from_rs": {"type": "string"},
        },
    }

    with pytest.raises(InvalidSchemaError, match="duplicate Python parameter alias"):
        alias_tool_input_schema(schema)


def test_legacy_keyword_helpers_use_tool_schema_aliases():
    long_name = "x" * 80
    schema = {
        "title": "ODataParams",
        "type": "object",
        "properties": {
            "$top": {"type": "integer"},
            "@microsoft.graph.conflictBehavior": {"type": "string"},
            long_name: {"type": "string"},
        },
        "required": ["$top", long_name],
    }

    aliased_schema, aliases = substitute_reserved_python_keywords(schema)

    aliased_names = list(aliased_schema["properties"])
    assert aliased_names[0] == "param_top"
    assert aliased_names[1] == "param_microsoft_graph_conflictBehavior"
    assert len(aliased_names[2]) == 64
    assert all(ANTHROPIC_PROPERTY_RE.fullmatch(name) for name in aliased_names)
    assert aliased_schema["required"] == ["param_top", aliased_names[2]]
    assert aliases["param_top"] == "$top"
    assert aliases["param_microsoft_graph_conflictBehavior"] == (
        "@microsoft.graph.conflictBehavior"
    )
    assert aliases[aliased_names[2]] == long_name
    model = json_schema_to_model(aliased_schema)
    assert "param_top" in model.model_fields


def test_alias_tool_input_schema_dereferences_refs_before_aliasing():
    schema = {
        "$ref": "#/$defs/SearchParams",
        "$defs": {
            "SearchParams": {
                "type": "object",
                "properties": {
                    "filter": {"$ref": "#/$defs/ODataFilter"},
                },
                "required": ["filter"],
            },
            "ODataFilter": {
                "type": "object",
                "properties": {"$top": {"type": "integer"}},
                "required": ["$top"],
            },
        },
    }

    aliases = alias_tool_input_schema(schema)

    assert "$defs" not in aliases.schema
    assert aliases.schema["required"] == ["filter"]
    filter_schema = aliases.schema["properties"]["filter"]
    assert list(filter_schema["properties"]) == ["param_top"]
    assert filter_schema["required"] == ["param_top"]
    assert aliases.restore_arguments({"filter": {"param_top": 10}}) == {
        "filter": {"$top": 10}
    }


def test_gemini_manual_response_restores_provider_visible_aliases(monkeypatch):
    genai_types = _optional_sdk("google.genai.types", "gemini")

    provider_module = _load_module(
        monkeypatch,
        "test_composio_gemini_provider",
        PYTHON_ROOT / "providers/gemini/composio_gemini/provider.py",
    )
    provider = provider_module.GeminiProvider()
    execute_tool = Mock(return_value={"successful": True, "data": {"ok": True}})
    tool = SimpleNamespace(
        slug="TOOL_WITH_RESERVED",
        description="Tool with reserved parameters",
        input_parameters={
            "type": "object",
            "properties": {"for": {"type": "string"}},
            "required": ["for"],
        },
    )
    provider.wrap_tools([tool], execute_tool)

    response = genai_types.GenerateContentResponse(
        candidates=[
            genai_types.Candidate(
                content=genai_types.Content(
                    parts=[
                        genai_types.Part(
                            function_call=genai_types.FunctionCall(
                                name="TOOL_WITH_RESERVED",
                                args={"for_rs": "recipient@example.com"},
                            )
                        )
                    ]
                )
            )
        ]
    )

    function_responses, executed = provider.handle_response(response)

    assert executed is True
    assert function_responses[0].function_response.name == "TOOL_WITH_RESERVED"
    execute_tool.assert_called_once_with(
        slug="TOOL_WITH_RESERVED", arguments={"for": "recipient@example.com"}
    )


def test_google_adk_wrap_tool_declares_aliases_and_restores_arguments(monkeypatch):
    adk_tools = _optional_sdk("google.adk.tools", "google_adk")
    _optional_sdk("google.genai.types", "google_adk")

    provider_module = _load_module(
        monkeypatch,
        "test_composio_google_adk_provider",
        PYTHON_ROOT / "providers/google_adk/composio_google_adk/provider.py",
    )
    provider = provider_module.GoogleAdkProvider()
    execute_tool = Mock(return_value={"successful": True, "data": {"ok": True}})
    tool = SimpleNamespace(
        slug="TOOL_WITH_RESERVED",
        description="Tool with reserved parameters",
        input_parameters={
            "type": "object",
            "properties": {
                "from": {"type": "string", "description": "Sender"},
                "limit": {"type": "integer", "description": "Limit"},
            },
            "required": ["from"],
        },
    )

    wrapped = provider.wrap_tool(tool, execute_tool)

    assert isinstance(wrapped, adk_tools.FunctionTool)
    declaration = wrapped._get_declaration().parameters_json_schema
    assert list(declaration["properties"]) == ["from_rs", "limit"]
    assert declaration["required"] == ["from_rs"]
    assert declaration["properties"]["from_rs"]["description"] == "Sender"
    wrapped.func(from_rs="sender@example.com", limit=10)
    execute_tool.assert_called_once_with(
        slug="TOOL_WITH_RESERVED",
        arguments={"from": "sender@example.com", "limit": 10},
    )


def test_anthropic_wrap_tool_aliases_schema_and_restores_arguments(monkeypatch):
    anthropic_types = _optional_sdk("anthropic.types", "anthropic")

    provider_module = _load_module(
        monkeypatch,
        "test_composio_anthropic_provider",
        PYTHON_ROOT / "providers/anthropic/composio_anthropic/provider.py",
    )
    provider = provider_module.AnthropicProvider()
    provider.execute_tool = Mock(return_value={"successful": True})
    long_name = "x" * 80
    tool = SimpleNamespace(
        slug="TOOL_WITH_ODATA",
        description="Tool with OData parameters",
        input_parameters={
            "type": "object",
            "properties": {
                "$top": {"type": "integer"},
                "@microsoft.graph.conflictBehavior": {"type": "string"},
                long_name: {"type": "string"},
            },
            "required": ["$top", long_name],
        },
    )

    wrapped = provider.wrap_tool(tool)

    aliased_names = list(wrapped["input_schema"]["properties"])
    assert aliased_names[0] == "param_top"
    assert aliased_names[1] == "param_microsoft_graph_conflictBehavior"
    assert len(aliased_names[2]) == 64
    assert all(ANTHROPIC_PROPERTY_RE.fullmatch(name) for name in aliased_names)

    tool_call = anthropic_types.ToolUseBlock(
        type="tool_use",
        id="use-odata",
        name="TOOL_WITH_ODATA",
        input={
            "param_top": 10,
            "param_microsoft_graph_conflictBehavior": "rename",
            aliased_names[2]: "value",
        },
    )
    provider.execute_tool_call(user_id="user", tool_call=tool_call)

    provider.execute_tool.assert_called_once_with(
        slug="TOOL_WITH_ODATA",
        arguments={
            "$top": 10,
            "@microsoft.graph.conflictBehavior": "rename",
            long_name: "value",
        },
        modifiers=None,
        user_id="user",
    )

    session = Mock()
    session.execute.return_value = SimpleNamespace(
        data={"ok": True}, error=None, log_id="log-session", result_type="completed"
    )
    provider.execute_tool.reset_mock()
    result = provider.execute_tool_call(session=session, tool_call=tool_call)

    session.execute.assert_called_once_with(
        tool_slug="TOOL_WITH_ODATA",
        arguments={
            "$top": 10,
            "@microsoft.graph.conflictBehavior": "rename",
            long_name: "value",
        },
    )
    provider.execute_tool.assert_not_called()
    assert result == {
        "data": {"ok": True},
        "error": None,
        "successful": True,
        "tool_use_id": "use-odata",
        "log_id": "log-session",
        "result_type": "completed",
    }


def test_claude_agent_sdk_wrap_tool_aliases_schema_and_restores_arguments(monkeypatch):
    sdk = _optional_sdk("claude_agent_sdk", "claude_agent_sdk")
    _optional_sdk("mcp.server", "claude_agent_sdk")

    provider_module = _load_module(
        monkeypatch,
        "test_composio_claude_agent_sdk_provider",
        PYTHON_ROOT
        / "providers/claude_agent_sdk/composio_claude_agent_sdk/provider.py",
    )
    provider = provider_module.ClaudeAgentSDKProvider()
    execute_tool = Mock(return_value={"successful": True})
    tool = SimpleNamespace(
        slug="TOOL_WITH_ODATA",
        description="Tool with OData parameters",
        input_parameters={
            "type": "object",
            "properties": {"$top": {"type": "integer"}},
            "required": ["$top"],
        },
    )

    wrapped = provider.wrap_tool(tool, execute_tool)

    assert isinstance(wrapped, sdk.SdkMcpTool)
    assert list(wrapped.input_schema["properties"]) == ["param_top"]
    assert wrapped.input_schema["required"] == ["param_top"]
    result = asyncio.run(wrapped.handler({"param_top": 5}))

    assert result["content"][0]["type"] == "text"
    execute_tool.assert_called_once_with("TOOL_WITH_ODATA", {"$top": 5})
