"""Canonical schemas through the real provider declaration and invocation APIs."""

import asyncio
import copy
import importlib
import json
import os
import re
from decimal import Decimal
from urllib.parse import unquote

import pytest
from jsonschema import Draft7Validator
from jsonschema.validators import extend, validator_for

from composio.core.models.base import allow_tracking
from composio.exceptions import JSONSchemaRefResolutionError
from tests.fixtures.json_schema_conversion_corpus import (
    load_provider_cases,
    load_default_mode_cases,
    load_strict_cases,
    load_rejection_cases,
)
from tests.test_provider_argument_serialization import _make_tool, _matrix_invoke


PROVIDERS = {
    "openai": ("composio.core.provider._openai", "OpenAIProvider"),
    "openai_responses": (
        "composio.core.provider._openai_responses",
        "OpenAIResponsesProvider",
    ),
    "anthropic": ("composio_anthropic", "AnthropicProvider"),
    "claude_agent_sdk": ("composio_claude_agent_sdk", "ClaudeAgentSDKProvider"),
    "crewai": ("composio_crewai", "CrewAIProvider"),
    "autogen": ("composio_autogen", "AutogenProvider"),
    "gemini": ("composio_gemini", "GeminiProvider"),
    "google": ("composio_google", "GoogleProvider"),
    "google_adk": ("composio_google_adk", "GoogleAdkProvider"),
    "langchain": ("composio_langchain", "LangchainProvider"),
    "langgraph": ("composio_langgraph", "LanggraphProvider"),
    "llamaindex": ("composio_llamaindex", "LlamaIndexProvider"),
    "openai_agents": ("composio_openai_agents", "OpenAIAgentsProvider"),
}
DECLARATION_ONLY = {
    "openai",
    "openai_responses",
    "anthropic",
    "google",
}
EXPECTED = set(os.environ.get("COMPOSIO_EXPECTED_PROVIDERS", "").split())
SELECTED = set(os.environ.get("COMPOSIO_SCHEMA_PROVIDERS", "").split())
if not SELECTED:
    SELECTED = ({"openai", "openai_responses"} | EXPECTED) & PROVIDERS.keys()
UNKNOWN = SELECTED - PROVIDERS.keys()
if UNKNOWN:
    raise ValueError(f"Unknown schema provider lanes: {sorted(UNKNOWN)}")


EXTRA_INVOCATIONS = {
    "langchain": ["langchain_async"],
    "langgraph": ["langgraph_toolnode"],
    "autogen": ["autogen_ag2"],
    "llamaindex": ["llamaindex_async"],
}
INVOCATIONS = [
    (name, row)
    for name in sorted(SELECTED)
    for row in [name, *EXTRA_INVOCATIONS.get(name, [])]
]


@pytest.fixture(autouse=True)
def _isolate_provider_state(tmp_path, monkeypatch):
    monkeypatch.setenv("HOME", str(tmp_path))
    token = allow_tracking.set(False)
    yield
    allow_tracking.reset(token)


def _provider(name, *, skip_defaults=False):
    module, class_name = PROVIDERS[name]
    # A selected lane must import successfully. Missing dependencies are failures.
    constructor = getattr(importlib.import_module(module), class_name)
    return (
        constructor()
        if name == "claude_agent_sdk"
        else constructor(schema_config={"skip_defaults": skip_defaults})
    )


def _declaration(name, wrapped):
    if name == "openai":
        return wrapped["function"]["parameters"]
    if name == "openai_responses":
        return wrapped["parameters"]
    if name == "anthropic":
        return wrapped["input_schema"]
    if name == "claude_agent_sdk":
        return wrapped.input_schema
    if name == "google":
        return wrapped.to_dict()["parameters_json_schema"]
    if name == "google_adk":
        return wrapped._get_declaration().parameters_json_schema
    if name == "autogen":
        return wrapped.schema["parameters"]
    if name == "llamaindex":
        return wrapped.metadata.to_openai_tool()["function"]["parameters"]
    if name == "openai_agents":
        return wrapped.params_json_schema
    if name in ("langchain", "langgraph"):
        from langchain_core.utils.function_calling import convert_to_openai_tool

        return convert_to_openai_tool(wrapped)["function"]["parameters"]
    if name == "crewai":
        return wrapped.args_schema.model_json_schema()
    from google import genai
    from google.genai import _transformers, types

    native = types.GenerateContentConfig(tools=[wrapped])
    assert native.tools
    with genai.Client(api_key="test") as client:
        transformed = _transformers.t_tools(client._api_client, native.tools)
    assert transformed
    declarations = transformed[0].function_declarations
    assert declarations
    return declarations[0].parameters_json_schema


@pytest.mark.parametrize(("name", "row"), INVOCATIONS)
@pytest.mark.parametrize("case", load_provider_cases(), ids=lambda case: case.id)
def test_canonical_provider_declaration_and_execution(name, row, case):
    provider = _provider(name)
    received = []

    def execute_tool(slug, arguments):
        assert slug == "TEST_TOOL"
        received.append(arguments)
        return {"successful": True, "data": arguments, "error": None}

    source = copy.deepcopy(case.schema_)
    tool = _make_tool(source)
    args = (tool,) if name in DECLARATION_ONLY else (tool, execute_tool)
    if f"python/{name}" in getattr(case, "unsupported_providers", []):
        with pytest.raises((ValueError, TypeError, JSONSchemaRefResolutionError)):
            provider.wrap_tool(*args)
        assert received == []
        return
    wrapped = provider.wrap_tool(*args)
    declaration = _declaration(name, wrapped)
    # Exercise the native framework serializer, including non-JSON metadata errors.
    emitted = json.loads(json.dumps(declaration))
    assert isinstance(emitted, dict)
    assert emitted, "A supported tool must not emit an unconstrained empty declaration"
    assert tool.input_parameters == source
    # Decimal arithmetic avoids the binary-float multipleOf oracle defect.
    oracle_schema = json.loads(json.dumps(emitted), parse_float=Decimal)
    validator = validator_for(oracle_schema, default=Draft7Validator)
    integer_types = validator.TYPE_CHECKER.redefine(
        "integer",
        lambda checker, value: (
            not isinstance(value, bool)
            and isinstance(value, (int, float, Decimal))
            and value == int(value)
        ),
    )
    native_ref = validator.VALIDATORS["$ref"]

    def decoded_anchor(oracle, reference, instance, schema):
        base, separator, fragment = reference.partition("#")
        if separator and fragment and not fragment.startswith("/"):
            reference = base + "#" + unquote(fragment)
        yield from native_ref(oracle, reference, instance, schema)

    # referencing compares plain-name fragments before URI decoding. Correct
    # that oracle limitation independently of the SDK's resolver.
    oracle = extend(validator, {"$ref": decoded_anchor}, type_checker=integer_types)(
        oracle_schema
    )
    for index, instance in enumerate(case.instances):
        arguments = (getattr(instance, "provider_inputs", None) or {}).get(
            f"python/{name}", instance.input
        )
        oracle_input = json.loads(json.dumps(arguments), parse_float=Decimal)
        # Format assertion is an SDK profile; these rows additionally exercise
        # the actual runtime below. The declaration must retain its format names.
        if case.id.startswith(("format-", "time-rfc3339")):
            assert '"format"' in json.dumps(emitted)
        else:
            assert oracle.is_valid(oracle_input) == instance.accepted_for("python"), (
                name,
                case.id,
                index,
                list(oracle.iter_errors(oracle_input)),
                emitted,
            )
    if name in DECLARATION_ONLY:
        return
    for index, instance in enumerate(case.instances):
        received.clear()
        arguments = copy.deepcopy(getattr(instance, "provider_inputs", None) or {}).get(
            f"python/{name}", copy.deepcopy(instance.input)
        )
        error = None
        try:
            if name == "claude_agent_sdk":
                _invoke_mcp(provider, wrapped, arguments)
            else:
                _matrix_invoke(row, provider, wrapped, arguments)
        except (ValueError, TypeError) as caught:
            error = caught
        expected = instance.accepted_for("python")
        assert bool(received) == expected, (
            name,
            case.id,
            index,
            arguments,
            received,
            error,
        )
        if expected:
            overrides = getattr(instance, "provider_outputs", None) or {}
            output = overrides.get(f"python/{name}")
            if output is None and instance.python and instance.python.has_output:
                output = instance.python.output
            if output is None and "output" in instance.model_fields_set:
                output = instance.output
            assert received == [instance.input if output is None else output]


@pytest.mark.parametrize("name", sorted(SELECTED))
@pytest.mark.parametrize("case", load_rejection_cases(), ids=lambda case: case.id)
def test_provider_rejects_unsupported_schema_before_execution(name, case):
    provider = _provider(name)
    received = []

    def execute_tool(slug, arguments):
        received.append(arguments)
        return {"successful": True, "data": arguments, "error": None}

    tool = _make_tool(case.schema_)
    args = (tool,) if name in DECLARATION_ONLY else (tool, execute_tool)
    messages = {
        "unsupported-dialect": r"Unsupported JSON Schema dialect .* in \$schema",
        "unsupported-vocabulary": r"Unsupported.*(?:keyword|vocabulary)",
        "unsupported-pattern": r"(?i)(?:unsupported|invalid|unsafe).*pattern|pattern.*(?:unsupported|invalid|unsafe|bounded|maxLength)",
        "nonproductive-reference-cycle": r"(?i)reference.*(?:cycle|progress)",
        "unresolved-reference": r"(?i)(?:unresolved|cannot resolve).*reference",
        "invalid-composition": r"(?i)nonempty array",
        "invalid-schema-map": rf"Invalid JSON Schema {re.escape(case.keyword)}: expected an object",
        "ambiguous-reference": r"(?i)ambiguous.*(?:reference|resource|anchor)",
    }
    with pytest.raises((ValueError, TypeError), match=messages[case.error]):
        provider.wrap_tool(*args)
    assert received == []


def _invoke_mcp(provider, wrapped, arguments):
    """Call the native SDK server through an MCP client and in-memory transport."""
    import anyio
    from mcp import ClientSession

    async def run():
        server = provider.create_mcp_server([wrapped])["instance"]
        server_write, client_read = anyio.create_memory_object_stream(16)
        client_write, server_read = anyio.create_memory_object_stream(16)
        async with anyio.create_task_group() as tasks:
            tasks.start_soon(
                server.run,
                server_read,
                server_write,
                server.create_initialization_options(),
            )
            async with ClientSession(client_read, client_write) as session:
                await session.initialize()
                result = await session.call_tool(wrapped.name, arguments)
            tasks.cancel_scope.cancel()
        return result

    return asyncio.run(run())


def _has_pointer(document, pointer):
    node = document
    for encoded in pointer.lstrip("/").split("/"):
        key = encoded.replace("~1", "/").replace("~0", "~")
        if isinstance(node, list) and key.isdecimal() and int(key) < len(node):
            node = node[int(key)]
        elif isinstance(node, dict) and key in node:
            node = node[key]
        else:
            return False
    return True


if SELECTED - DECLARATION_ONLY - {"claude_agent_sdk"}:

    @pytest.mark.parametrize(
        ("name", "row"),
        [
            (name, row)
            for name, row in INVOCATIONS
            if name not in DECLARATION_ONLY | {"claude_agent_sdk"}
        ],
    )
    @pytest.mark.parametrize(
        "case", load_default_mode_cases(), ids=lambda case: case.id
    )
    @pytest.mark.parametrize("profile", ["preserve", "suppress"])
    def test_provider_default_profiles_preserve_acceptance_and_backend_values(
        name, row, case, profile
    ):
        provider = _provider(name, skip_defaults=profile == "suppress")
        received = []

        def execute_tool(slug, arguments):
            received.append(arguments)
            return {"successful": True, "data": arguments, "error": None}

        tool = _make_tool(copy.deepcopy(case.schema_))
        if profile in case.construction_errors:
            with pytest.raises(
                (ValueError, TypeError),
                match=(
                    "(?i)(?:unresolved|cannot resolve).*reference"
                    if case.construction_errors[profile] == "unresolved-reference"
                    else "(?i)default"
                ),
            ):
                provider.wrap_tool(tool, execute_tool)
            assert not received
            return
        if f"python/{name}" in case.unsupported_providers:
            with pytest.raises(
                (ValueError, TypeError, JSONSchemaRefResolutionError),
                match="(?i)unsupported|finite projection.*recursive",
            ):
                provider.wrap_tool(tool, execute_tool)
            assert not received
            return
        wrapped = provider.wrap_tool(tool, execute_tool)
        emitted = json.loads(json.dumps(_declaration(name, wrapped)))
        assert emitted.get("required", []) == case.schema_.get("required", [])
        for pointer in case.provider_default_paths.get(
            f"python/{name}", case.default_paths
        ):
            assert _has_pointer(emitted, pointer) == (profile == "preserve"), (
                name,
                case.id,
                profile,
                pointer,
                emitted,
            )
        for instance in case.instances:
            received.clear()
            try:
                _matrix_invoke(row, provider, wrapped, copy.deepcopy(instance.input))
            except (ValueError, TypeError):
                pass
            assert bool(received) == instance.accepted, (
                name,
                case.id,
                profile,
                instance.input,
                received,
            )
            if instance.accepted:
                assert received == [instance.outputs[profile]]


if SELECTED & {"openai_responses", "openai_agents"}:

    @pytest.mark.parametrize(
        "name", sorted(SELECTED & {"openai_responses", "openai_agents"})
    )
    @pytest.mark.parametrize("case", load_strict_cases(), ids=lambda case: case.id)
    def test_native_strict_provider_projection_and_execution(name, case):
        from types import SimpleNamespace
        from openai.types.responses.response_output_item import ResponseFunctionToolCall

        module, class_name = PROVIDERS[name]
        provider = getattr(importlib.import_module(module), class_name)(strict=True)
        received = []

        def execute_tool(slug, arguments):
            received.append(arguments)
            return {"successful": True, "data": arguments, "error": None}

        class RecordingSession:
            def execute(self, *, tool_slug, arguments):
                assert tool_slug == "TEST_TOOL"
                received.append(arguments)
                return SimpleNamespace(
                    data=arguments,
                    error=None,
                    log_id="test-call",
                    result_type="completed",
                )

        tool = _make_tool(copy.deepcopy(case.schema_))
        args = (tool,) if name == "openai_responses" else (tool, execute_tool)
        if case.construction_error:
            with pytest.raises(
                (ValueError, TypeError),
                match=(
                    "(?i)reference.*(?:cycle|progress)|unresolved.*reference"
                    "|invalid json schema "
                    "(?:properties|patternProperties|dependencies|dependentSchemas): expected an object"
                ),
            ):
                provider.wrap_tool(*args)
            assert not received
            return
        try:
            wrapped = provider.wrap_tool(*args)
        except (ValueError, TypeError) as error:
            assert case.strict.unsupported and any(
                word in str(error).lower()
                for word in ["unsupported", "object", "cannot"]
            ), str(error)
            assert not received
            return
        strict = (
            wrapped["strict"]
            if name == "openai_responses"
            else wrapped.strict_json_schema
        )
        declaration = _declaration(name, wrapped)
        if case.strict.unsupported:
            assert strict is False
        else:
            assert strict is True
            assert declaration == case.strict.schema_
        for instance in case.arguments or []:
            received.clear()
            try:
                if name == "openai_responses":
                    provider.execute_tool_call(
                        session=RecordingSession(),
                        tool_call=ResponseFunctionToolCall(
                            name="TEST_TOOL",
                            arguments=json.dumps(instance.input),
                            call_id="strict-call",
                            type="function_call",
                        ),
                    )
                else:
                    _matrix_invoke(
                        name, provider, wrapped, copy.deepcopy(instance.input)
                    )
            except (ValueError, TypeError):
                pass
            if name == "openai_responses" and not strict:
                # Raw declaration adapters delegate source validation to the
                # backend when strict projection is unavailable.
                assert received == [instance.input]
            else:
                assert bool(received) == instance.execute_accepted, (
                    name,
                    case.id,
                    instance.input,
                    received,
                )
                if instance.execute_accepted:
                    assert received == [instance.output]
