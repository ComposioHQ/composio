"""Native HTTP serialization and raw response execution share the authored contract."""

import json
from unittest.mock import Mock

import httpx
import pytest
from google import genai
from google.genai import types

from composio.client.types import Tool
from composio.core.provider import bind_execution_target
from composio_gemini import GeminiProvider


def _case(case_id):
    from tests.fixtures.json_schema_conversion_corpus import load_provider_cases

    for case in load_provider_cases():
        if case.id == case_id:
            return case.model_dump(by_alias=True, exclude_none=True)
    raise AssertionError(case_id)


def _tool(schema):
    return Tool.model_construct(
        slug="SCHEMA_TOOL", description="Schema tool", input_parameters=schema
    )


def _response(arguments, name="SCHEMA_TOOL"):
    return types.GenerateContentResponse(
        candidates=[
            types.Candidate(
                content=types.Content(
                    role="model",
                    parts=[
                        types.Part(
                            function_call=types.FunctionCall(name=name, args=arguments)
                        )
                    ],
                )
            )
        ]
    )


@pytest.mark.parametrize(
    "case_id",
    [
        "composition-parent-oneOf",
        "named-properties-strict-by-default",
        "explicit-additional-properties-true",
    ],
)
def test_native_http_declaration_and_response_arguments(case_id):
    case = _case(case_id)
    provider = GeminiProvider()
    execute = Mock(return_value={"data": {"ok": True}, "successful": True})
    native = provider.wrap_tool(_tool(case["schema"]), execute)
    assert isinstance(native, types.Tool)
    assert not callable(native)
    pending = []
    requests = []

    def transport(request):
        requests.append(json.loads(request.content))
        return httpx.Response(
            200,
            json={
                "candidates": [
                    {
                        "content": {
                            "role": "model",
                            "parts": [
                                {
                                    "functionCall": {
                                        "name": "SCHEMA_TOOL",
                                        "id": "schema-call-id",
                                        "args": pending[0],
                                    }
                                }
                            ],
                        }
                    }
                ]
            },
        )

    with httpx.Client(transport=httpx.MockTransport(transport)) as http:
        with genai.Client(
            api_key="test", http_options=types.HttpOptions(httpx_client=http)
        ) as client:
            for instance in case["instances"]:
                execute.reset_mock()
                pending[:] = [instance["input"]]
                response = client.models.generate_content(
                    model="fixture-model",
                    contents="Call the tool",
                    config=types.GenerateContentConfig(tools=[native]),
                )
                parts, handled = provider.handle_response(response, tools=[native])
                assert handled
                assert parts[0].function_response.id == "schema-call-id"
                accepted = instance.get("python", {}).get(
                    "accepted", instance["accepted"]
                )
                if accepted:
                    assert execute.call_count == 1
                    assert execute.call_args.kwargs["arguments"] == instance.get(
                        "python", {}
                    ).get("output", instance["input"])
                    assert "error" not in parts[0].function_response.response
                else:
                    execute.assert_not_called()
                    assert (
                        parts[0].function_response.response["error"]
                        == "Invalid tool arguments"
                    )
    declaration = requests[0]["tools"][0]["functionDeclarations"][0]
    wire = declaration["parameters_json_schema"]
    assert wire == native.function_declarations[0].parameters_json_schema
    if "oneOf" in case["schema"]:
        assert wire["oneOf"] == [
            {**branch, "additionalProperties": True}
            for branch in case["schema"]["oneOf"]
        ]


def test_context_isolation_error_repair_missing_args_and_unknown_name():
    provider = GeminiProvider()
    alpha = bind_execution_target(
        Mock(return_value={"data": {"owner": "alpha"}}), "alpha"
    )
    beta = bind_execution_target(Mock(return_value={"data": {"owner": "beta"}}), "beta")
    provider.wrap_tool(
        _tool(
            {
                "type": "object",
                "properties": {"value": {"const": "alpha"}},
                "required": ["value"],
            }
        ),
        alpha,
    )
    provider.wrap_tool(
        _tool(
            {
                "type": "object",
                "properties": {"value": {"const": "beta"}},
                "required": ["value"],
            }
        ),
        beta,
    )
    assert provider.handle_response(_response({}, name="UNKNOWN"), user_id="alpha") == (
        [],
        False,
    )
    with pytest.raises(ValueError, match="ambiguous"):
        provider.handle_response(_response({"value": "alpha"}))
    error, handled = provider.handle_response(_response(None), user_id="alpha")
    assert handled and error[0].function_response.response["error"]
    alpha.assert_not_called()
    beta.assert_not_called()
    provider.handle_response(_response({"value": "beta"}), user_id="beta")
    provider.handle_response(_response({"value": "alpha"}), user_id="alpha")
    assert beta.call_args.kwargs["arguments"] == {"value": "beta"}
    assert alpha.call_args.kwargs["arguments"] == {"value": "alpha"}
    # Empty-argument calls retain the native SDK's None -> {} boundary policy.
    empty = GeminiProvider()
    execute = Mock(return_value={"data": {}})
    empty.wrap_tool(
        _tool({"type": "object", "properties": {}, "additionalProperties": False}),
        execute,
    )
    empty.handle_response(_response(None))
    assert execute.call_args.kwargs["arguments"] == {}


def test_same_user_fetch_snapshots_never_guess_the_latest_schema_or_executor():
    provider = GeminiProvider()
    first = bind_execution_target(Mock(return_value={"data": {}}), "same-user")
    second = bind_execution_target(Mock(return_value={"data": {}}), "same-user")
    old = provider.wrap_tool(
        _tool(
            {
                "type": "object",
                "properties": {"value": {"const": "old"}},
                "required": ["value"],
            }
        ),
        first,
    )
    new = provider.wrap_tool(
        _tool(
            {
                "type": "object",
                "properties": {"value": {"const": "new"}},
                "required": ["value"],
            }
        ),
        second,
    )
    with pytest.raises(ValueError, match="fetch"):
        provider.handle_response(_response({"value": "old"}), user_id="same-user")
    provider.handle_response(
        _response({"value": "new"}), user_id="same-user", tools=[new]
    )
    provider.handle_response(
        _response({"value": "old"}), user_id="same-user", tools=[old]
    )
    assert first.call_count == second.call_count == 1
    assert first.call_args.kwargs["arguments"] == {"value": "old"}
    assert second.call_args.kwargs["arguments"] == {"value": "new"}
    with pytest.raises(ValueError, match="user or session"):
        provider.handle_response(
            _response({"value": "old"}), user_id="other", tools=[old]
        )
    foreign = GeminiProvider()
    with pytest.raises(ValueError, match="this GeminiProvider"):
        foreign.handle_response(
            _response({"value": "old"}), user_id="same-user", tools=[old]
        )
