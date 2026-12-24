"""Tests for the OpenAI Agents provider."""

import asyncio
import copy
from unittest.mock import MagicMock

import pytest

from composio_openai_agents.provider import OpenAIAgentsProvider


def test_wrap_tool_does_not_mutate_input_parameters():
    """Keep input assertions and annotations in both the caller and declaration."""
    tool = MagicMock(
        slug="GITHUB_GET_REPO",
        name="Github Get Repo",
        description="Get a repository",
        input_parameters={
            "type": "object",
            "properties": {
                "owner": {"type": "string", "default": "me", "examples": ["octocat"]},
                "repo": {"type": "string", "pattern": "^[a-z]+$"},
            },
            "required": ["owner"],
        },
    )
    snapshot = copy.deepcopy(tool.input_parameters)

    wrapped_tool = OpenAIAgentsProvider().wrap_tool(tool, lambda **kwargs: {})

    # The caller's schema must be untouched.
    assert tool.input_parameters == snapshot
    owner = tool.input_parameters["properties"]["owner"]
    assert owner["default"] == "me"
    assert owner["examples"] == ["octocat"]
    assert tool.input_parameters["properties"]["repo"]["pattern"] == "^[a-z]+$"

    # The declaration retains the effective source contract.
    assert wrapped_tool.params_json_schema == {
        "type": "object",
        "properties": {
            "owner": {"type": "string", "default": "me", "examples": ["octocat"]},
            "repo": {"type": "string", "pattern": "^[a-z]+$"},
        },
        "required": ["owner"],
        "additionalProperties": False,
    }


def test_strict_mode_covers_a_tool_without_input_parameters():
    tool = MagicMock(
        slug="NO_PARAMS",
        name="No Params",
        description="Takes nothing",
        input_parameters=None,
    )

    wrapped_tool = OpenAIAgentsProvider(strict=True).wrap_tool(
        tool, lambda **kwargs: {}
    )

    assert wrapped_tool.strict_json_schema is True
    assert wrapped_tool.params_json_schema == {
        "type": "object",
        "properties": {},
        "required": [],
        "additionalProperties": False,
    }


@pytest.mark.parametrize(
    "items_schema",
    [
        {
            "anyOf": [
                {
                    "type": "object",
                    "properties": {"id": {"type": "string"}},
                    "required": ["id"],
                },
                {"type": "null"},
            ]
        },
        {
            "oneOf": [
                {"type": "integer"},
                {"type": "object", "additionalProperties": True},
            ]
        },
        {"$ref": "#/$defs/Entry"},
        {
            "properties": {"name": {"type": "string"}},
            "required": ["name"],
        },
        {},
    ],
    ids=["nullable-any-of", "one-of", "ref", "object-keywords", "empty-schema"],
)
def test_wrap_tool_preserves_array_item_schemas(items_schema):
    """Valid item schemas must not be intersected with an invented string type."""
    tool = MagicMock(
        slug="PROCESS_RECORDS",
        description="Process records",
        input_parameters={
            "type": "object",
            "$defs": {
                "Entry": {
                    "type": "object",
                    "properties": {"id": {"type": "string"}},
                }
            },
            "properties": {
                "records": {
                    "type": "array",
                    "items": copy.deepcopy(items_schema),
                }
            },
            "required": ["records"],
        },
    )

    wrapped_tool = OpenAIAgentsProvider().wrap_tool(tool, lambda **kwargs: {})

    advertised = wrapped_tool.params_json_schema["properties"]["records"]["items"]
    for keyword, value in items_schema.items():
        if keyword == "anyOf":
            value = [
                {**branch, "additionalProperties": True}
                if branch.get("type") == "object" and branch.get("properties")
                else branch
                for branch in value
            ]
        assert advertised[keyword] == value
    if "type" not in items_schema:
        assert "type" not in advertised


def test_strict_mode_registers_a_strict_schema_with_optional_params_nullable():
    """Optional properties become required-nullable under strict mode.

    Mirrors the TypeScript OpenAIAgentsProvider's own strict-mode test.
    """
    tool = MagicMock(
        slug="CONFIGURE",
        description="Configure something",
        input_parameters={
            "type": "object",
            "properties": {
                "input": {"type": "string"},
                "cfg": {
                    "type": "object",
                    "properties": {
                        "url": {"type": "string"},
                        "note": {"type": "string"},
                    },
                    "required": ["url"],
                },
            },
            "required": ["input"],
        },
    )

    wrapped_tool = OpenAIAgentsProvider(strict=True).wrap_tool(
        tool, lambda **kwargs: {}
    )

    assert wrapped_tool.strict_json_schema is True
    assert wrapped_tool.params_json_schema == {
        "type": "object",
        "properties": {
            "input": {"type": "string"},
            "cfg": {
                "type": ["object", "null"],
                "properties": {
                    "url": {"type": "string"},
                    "note": {"type": ["string", "null"]},
                },
                "required": ["url", "note"],
                "additionalProperties": False,
            },
        },
        "required": ["input", "cfg"],
        "additionalProperties": False,
    }


def test_strict_mode_optional_enum_param_can_still_be_omitted():
    """An optional enum is widened to accept null, so the model can leave it out."""
    tool = MagicMock(
        slug="SORT",
        description="Sort something",
        input_parameters={
            "type": "object",
            "properties": {
                "query": {"type": "string"},
                "order": {"type": "string", "enum": ["asc", "desc"]},
            },
            "required": ["query"],
        },
    )

    wrapped_tool = OpenAIAgentsProvider(strict=True).wrap_tool(
        tool, lambda **kwargs: {}
    )

    assert wrapped_tool.strict_json_schema is True
    assert wrapped_tool.params_json_schema["properties"]["order"] == {
        "anyOf": [{"type": "string", "enum": ["asc", "desc"]}, {"type": "null"}]
    }


def test_strict_mode_falls_back_when_schema_cannot_be_expressed_strict():
    """A schema strict mode can't express (arbitrary-key object) is
    registered without strict mode instead, using the existing non-strict
    schema-building path.
    """
    tool = MagicMock(
        slug="SET_HEADERS",
        description="Set request headers",
        input_parameters={
            "type": "object",
            "properties": {
                "headers": {
                    "type": "object",
                    "additionalProperties": {"type": "string"},
                }
            },
            "required": ["headers"],
        },
    )

    wrapped_tool = OpenAIAgentsProvider(strict=True).wrap_tool(
        tool, lambda **kwargs: {}
    )

    assert wrapped_tool.strict_json_schema is False
    assert wrapped_tool.params_json_schema == {
        "type": "object",
        "properties": {
            "headers": {"type": "object", "additionalProperties": {"type": "string"}}
        },
        "required": ["headers"],
        "additionalProperties": False,
    }


def test_strict_mode_omits_null_arguments_the_tool_schema_rejects():
    """Under strict mode, a null the tool's own schema doesn't accept is
    treated as omitted before the tool actually executes.
    """
    tool = MagicMock(
        slug="CONFIGURE",
        description="Configure something",
        input_parameters={
            "type": "object",
            "properties": {
                "input": {"type": "string"},
                "label": {"type": "string"},
                "clearable": {"type": ["string", "null"]},
            },
            "required": ["input"],
        },
    )
    execute_tool = MagicMock(return_value={})

    wrapped_tool = OpenAIAgentsProvider(strict=True).wrap_tool(tool, execute_tool)

    asyncio.run(
        wrapped_tool.on_invoke_tool(
            MagicMock(), '{"input": "x", "label": null, "clearable": null}'
        )
    )

    execute_tool.assert_called_once_with(
        slug="CONFIGURE", arguments={"input": "x", "clearable": None}
    )


def test_strict_defaults_to_false():
    """The default constructor keeps today's non-strict behavior."""
    tool = MagicMock(
        slug="GITHUB_GET_REPO",
        description="Get a repository",
        input_parameters={"type": "object", "properties": {}, "required": []},
    )

    wrapped_tool = OpenAIAgentsProvider().wrap_tool(tool, lambda **kwargs: {})

    assert wrapped_tool.strict_json_schema is False


def _wrap_tool(input_parameters, strict=False):
    tool = MagicMock(
        slug="FREE_FORM",
        description="Accept free-form arguments",
        input_parameters=input_parameters,
    )
    wrapped_tool = OpenAIAgentsProvider(strict=strict).wrap_tool(
        tool, lambda **kwargs: {}
    )
    return wrapped_tool


@pytest.mark.parametrize(
    "additional_properties",
    [True, {"type": "string"}, False],
    ids=["true", "schema", "false"],
)
def test_root_keeps_the_source_additional_properties(additional_properties):
    """A root that sets ``additionalProperties`` is advertised with that value."""
    wrapped_tool = _wrap_tool(
        {
            "type": "object",
            "properties": {"title": {"type": "string"}},
            "additionalProperties": additional_properties,
        }
    )

    assert (
        wrapped_tool.params_json_schema["additionalProperties"] == additional_properties
    )


def test_root_without_properties_is_advertised_open():
    """A root that names no properties and omits ``additionalProperties`` is
    open, so the model may send arbitrary keys.
    """
    wrapped_tool = _wrap_tool({"type": "object"})

    assert wrapped_tool.params_json_schema == {
        "type": "object",
    }


def test_root_pattern_properties_survive():
    """Root ``patternProperties`` stay in the advertised schema alongside the
    source's closed ``additionalProperties``.
    """
    wrapped_tool = _wrap_tool(
        {
            "type": "object",
            "patternProperties": {"^count_": {"type": "integer", "minimum": 1}},
            "additionalProperties": False,
        }
    )

    assert wrapped_tool.params_json_schema == {
        "type": "object",
        "patternProperties": {"^count_": {"type": "integer", "minimum": 1}},
        "additionalProperties": False,
    }


def test_strict_mode_free_form_root_falls_back_and_is_advertised_open():
    """Strict mode cannot express an open root, so it registers the tool
    without strict mode and advertises the root open.
    """
    wrapped_tool = _wrap_tool({"type": "object", "properties": {}}, strict=True)

    assert wrapped_tool.strict_json_schema is False
    assert wrapped_tool.params_json_schema == {
        "type": "object",
        "properties": {},
    }


def test_async_sessions_dispatch_framework_tools_to_the_session_that_created_them():
    import asyncio
    import json

    import httpx

    from agents import FunctionTool
    from composio import AsyncComposio

    base = "/api/v3.1/tool_router/session"
    calls = []
    users = ["first", "second"]

    async def respond(request):
        path = request.url.path
        if path == base:
            user = json.loads(request.content)["user_id"]
            return httpx.Response(
                201,
                json={
                    "session_id": user,
                    "config_version": 1,
                    "mcp": {"type": "http", "url": "https://backend.invalid/mcp"},
                    "config": {"user_id": user, "preload": {"tools": []}},
                    "tool_router_tools": ["CHECK_HEALTH"],
                },
            )
        if path.endswith("/tools"):
            return httpx.Response(
                200,
                json={
                    "items": [
                        {
                            "slug": "CHECK_HEALTH",
                            "description": "Check health",
                            "input_parameters": {"type": "object", "properties": {}},
                            "toolkit": {"slug": "check"},
                        }
                    ],
                    "next_cursor": None,
                },
            )
        if path.endswith("/execute"):
            calls.append((path, json.loads(request.content)["tool_slug"]))
            return httpx.Response(
                200,
                json={"result_type": "completed", "data": {"ok": True}, "log_id": path},
            )
        raise AssertionError(path)

    async def scenario():
        async with AsyncComposio[FunctionTool, list[FunctionTool]](
            api_key="test",
            provider=OpenAIAgentsProvider(),
            http_client=httpx.AsyncClient(transport=httpx.MockTransport(respond)),
            base_url="https://backend.invalid",
            allow_tracking=False,
        ) as sdk:
            sessions = await asyncio.gather(
                *(sdk.create(user_id=user) for user in users)
            )
            collections = await asyncio.gather(
                *(session.tools() for session in sessions)
            )
            results = await asyncio.gather(
                *(tools[0].on_invoke_tool(MagicMock(), "{}") for tools in collections)
            )
        for user, result in zip(users, results):
            assert json.loads(result)["log_id"] == f"{base}/{user}/execute"

    asyncio.run(scenario())
    assert sorted(calls) == [
        (f"{base}/{user}/execute", "CHECK_HEALTH") for user in users
    ]
