"""Tests for the Vertex AI Google provider."""

from types import SimpleNamespace
from typing import Any
from unittest.mock import Mock

import pytest
from composio.client.types import Tool

pytestmark = pytest.mark.filterwarnings(
    "ignore:composio-google is deprecated:DeprecationWarning"
)

GoogleProvider = pytest.importorskip("composio_google").GoogleProvider
GenerationResponse = pytest.importorskip(
    "vertexai.generative_models"
).GenerationResponse


@pytest.mark.filterwarnings("default")
def test_provider_emits_deprecation_warning() -> None:
    """The Vertex provider points users to composio-gemini."""
    with pytest.warns(DeprecationWarning, match="composio-gemini"):
        GoogleProvider()


def test_wrap_tool_preserves_internal_reference_graph() -> None:
    """The complete reference graph travels through Vertex's native JSON Schema field."""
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

    wrapped = GoogleProvider().wrap_tool(tool)
    document = wrapped.to_dict()["parameters_json_schema"]
    assert document["properties"]["message"] == {"$ref": "#/$defs/Message"}
    assert document["$defs"]["Message"]["properties"]["subject"]["type"] == "string"


def test_wrap_tool_preserves_json_schema_keywords() -> None:
    """The JSON Schema transport retains assertions the OpenAPI field cannot encode."""
    tool = Tool.model_construct(
        slug="TEST_KEYWORDS",
        description="test",
        input_parameters={
            "type": "object",
            "properties": {
                "query": {
                    "type": "string",
                    "examples": ["is:unread"],
                    "human_parameter_name": "Search query",
                    "human_parameter_description": "What to search for",
                },
                "kind": {"type": "string", "const": "message"},
                "status": {
                    "type": ["string", "null"],
                    "enum": ["open", "closed", None],
                },
                "page_token": {
                    "description": "Next page",
                    "anyOf": [
                        {"type": "string", "examples": ["abc"]},
                        {"type": "null"},
                    ],
                },
                "amount": {
                    "description": "Amount",
                    "anyOf": [
                        {"type": "string"},
                        {"anyOf": [{"type": "integer"}, {"type": "number"}]},
                    ],
                },
                "flag": {
                    "type": ["string", "null"],
                    "anyOf": [{"type": "string"}, {"type": "boolean"}],
                },
                "shape": {
                    "type": "object",
                    "properties": {"kind": {"type": "string"}},
                    "required": ["kind"],
                    "oneOf": [
                        {"properties": {"r": {"type": "number"}}, "required": ["r"]},
                        {
                            "properties": {"side": {"type": "number"}},
                            "required": ["side"],
                        },
                    ],
                },
                "direction": {"type": "null"},
                "label": {"type": ["string", "null"]},
                "value": {"type": ["string", "integer"]},
                "id": {
                    "type": ["string", "integer"],
                    "anyOf": [
                        {"type": ["string"], "enum": ["yes"]},
                        {"type": "boolean"},
                    ],
                },
                "format": {"type": "integer", "enum": [0, 1], "exclusiveMinimum": -1},
                "target": {
                    "oneOf": [
                        {"type": "object", "properties": {"id": {"type": "string"}}},
                        {"type": "string"},
                    ]
                },
                # A property may be named like a schema keyword.
                "description": {"type": "string", "file_uploadable": True},
            },
            "required": ["query"],
        },
    )

    wrapped = GoogleProvider().wrap_tool(tool)
    parameters = wrapped.to_dict()["parameters_json_schema"]
    properties = parameters["properties"]

    assert properties["query"]["examples"] == ["is:unread"]
    assert properties["query"]["human_parameter_name"] == "Search query"
    assert properties["kind"]["const"] == "message"
    assert properties["status"]["type"] == ["string", "null"]
    assert properties["status"]["enum"] == ["open", "closed", None]
    assert "oneOf" in properties["shape"]
    assert "anyOf" not in properties["shape"]
    assert properties["direction"] == {"type": "null"}
    assert properties["value"]["type"] == ["string", "integer"]
    assert properties["format"]["enum"] == [0, 1]
    assert properties["description"]["file_uploadable"] is True

    from vertexai.generative_models import FunctionDeclaration
    from vertexai.generative_models import Tool as VertexTool

    assert isinstance(wrapped, FunctionDeclaration)
    wire = VertexTool(function_declarations=[wrapped]).to_dict()
    assert wire["function_declarations"][0]["parameters_json_schema"] == parameters
    assert "parameters" not in wire["function_declarations"][0]


def test_wrap_tool_accepts_boolean_schema_nodes() -> None:
    """MCP toolkits emit ``items: true``, which Vertex has no field for."""
    tool = Tool.model_construct(
        slug="TEST_BOOLEAN_NODE",
        description="test",
        input_parameters={
            "type": "object",
            "properties": {
                "params": {"type": ["null", "array"], "items": True},
                "options": {"type": "object", "additionalProperties": True},
            },
        },
    )

    properties = (
        GoogleProvider()
        .wrap_tool(tool)
        .to_dict()["parameters_json_schema"]["properties"]
    )

    assert properties["params"] == {"type": ["null", "array"], "items": True}
    assert properties["options"]["type"] == "object"


def _function_call_response() -> Any:
    return GenerationResponse.from_dict(
        {
            "candidates": [
                {
                    "content": {
                        "role": "model",
                        "parts": [
                            {"text": "Searching"},
                            {
                                "function_call": {
                                    "name": "COMPOSIO_SEARCH_TOOLS",
                                    "args": {"query": "send an email"},
                                }
                            },
                        ],
                    }
                }
            ]
        }
    )


def _session() -> Mock:
    session = Mock()
    session.execute.return_value = SimpleNamespace(
        data={"results": []},
        error=None,
        log_id="log-session",
        result_type="completed",
    )
    return session


def test_handle_response_routes_function_calls_through_session() -> None:
    """Session tools execute through their Tool Router session, not tools.execute."""
    provider = GoogleProvider()
    provider.execute_tool = Mock()
    session = _session()

    results = provider.handle_response(
        response=_function_call_response(), session=session
    )

    session.execute.assert_called_once_with(
        tool_slug="COMPOSIO_SEARCH_TOOLS", arguments={"query": "send an email"}
    )
    provider.execute_tool.assert_not_called()
    assert results == [
        {
            "data": {"results": []},
            "error": None,
            "successful": True,
            "log_id": "log-session",
            "result_type": "completed",
        }
    ]


def test_handle_response_keeps_direct_user_id_execution() -> None:
    """Existing positional user-ID calls keep the direct execution path."""
    provider = GoogleProvider()
    provider.execute_tool = Mock(
        return_value={"data": {}, "error": None, "successful": True}
    )
    modifiers = [Mock()]

    results = provider.handle_response("user_123", _function_call_response(), modifiers)

    provider.execute_tool.assert_called_once_with(
        slug="COMPOSIO_SEARCH_TOOLS",
        arguments={"query": "send an email"},
        modifiers=modifiers,
        user_id="user_123",
    )
    assert results == [{"data": {}, "error": None, "successful": True}]


def test_execute_tool_call_routes_through_session() -> None:
    provider = GoogleProvider()
    provider.execute_tool = Mock()
    session = _session()
    function_call = SimpleNamespace(name="COMPOSIO_SEARCH_TOOLS", args={"query": "x"})

    result = provider.execute_tool_call(session=session, function_call=function_call)

    session.execute.assert_called_once_with(
        tool_slug="COMPOSIO_SEARCH_TOOLS", arguments={"query": "x"}
    )
    provider.execute_tool.assert_not_called()
    assert result == {
        "data": {"results": []},
        "error": None,
        "successful": True,
        "log_id": "log-session",
        "result_type": "completed",
    }


def test_handle_response_rejects_modifiers_with_session() -> None:
    provider = GoogleProvider()
    session = _session()

    with pytest.raises(ValueError, match="cannot be used with a Tool Router session"):
        provider.handle_response(
            response=_function_call_response(),
            session=session,
            modifiers=[Mock()],
        )
    session.execute.assert_not_called()


def test_execute_tool_call_requires_exactly_one_target() -> None:
    provider = GoogleProvider()
    function_call = SimpleNamespace(name="COMPOSIO_SEARCH_TOOLS", args={})

    with pytest.raises(ValueError, match="exactly one of user_id or session"):
        provider.execute_tool_call(
            user_id="user_123", session=_session(), function_call=function_call
        )


def test_async_vertex_response_awaits_session_and_retains_execution_details() -> None:
    import asyncio
    from unittest.mock import AsyncMock

    provider = GoogleProvider()
    session = _session()
    session.execute = AsyncMock(return_value=session.execute.return_value)
    results = asyncio.run(
        provider.ahandle_response(response=_function_call_response(), session=session)
    )
    session.execute.assert_awaited_once_with(
        tool_slug="COMPOSIO_SEARCH_TOOLS", arguments={"query": "send an email"}
    )
    assert results[0]["successful"]
    assert results[0]["log_id"] == "log-session"


def test_native_vertex_request_preserves_json_payload_keys() -> None:
    """The real protobuf wire retains arbitrary keys independently of UI formatting."""
    from google.cloud.aiplatform_v1beta1.types import GenerateContentRequest
    from vertexai.generative_models import Tool as VertexTool

    source = {
        "type": "object",
        "properties": {
            "name_": {"type": "string"},
            "literal": {"const": {"key_": "value", "$ref": "literal"}},
        },
        "patternProperties": {"^n_": {"type": "number"}},
        "additionalProperties": False,
    }
    wrapped = GoogleProvider().wrap_tool(
        Tool.model_construct(
            slug="JSON_KEYS", description="Preserve JSON keys", input_parameters=source
        )
    )
    assert wrapped.to_dict()["parameters_json_schema"] == source
    native = VertexTool(function_declarations=[wrapped])
    # This is the raw native tool passed by Vertex's generate-content request
    # builder. Its unrelated to_dict diagnostic recursively strips underscores.
    request = GenerateContentRequest(tools=[native._raw_tool])
    restored = GenerateContentRequest.deserialize(
        GenerateContentRequest.serialize(request)
    )
    wire = GenerateContentRequest.to_dict(
        restored, including_default_value_fields=False
    )
    assert (
        wire["tools"][0]["function_declarations"][0]["parameters_json_schema"] == source
    )
