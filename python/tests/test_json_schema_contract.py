"""The canonical corpus grades conversion, owned export, and argument aliases."""

import copy
import json
from pathlib import Path

import pytest
from composio.utils.schema_converter import json_schema_to_pydantic_type
from composio.utils.shared import (
    alias_tool_input_schema,
    json_schema_from_pydantic_type,
    json_schema_to_model,
    pydantic_model_from_param_schema,
)
from pydantic import BaseModel, TypeAdapter, ValidationError

from tests.fixtures.json_schema_conversion_corpus import (
    load_projection_cases,
    load_provider_cases,
    load_rejection_cases,
)


def _accepts(annotation, value):
    try:
        TypeAdapter(annotation).validate_python(copy.deepcopy(value))
        return True
    except ValidationError:
        return False


@pytest.mark.parametrize("case", load_projection_cases(), ids=lambda case: case.id)
def test_source_validation_and_owned_export_share_the_ground_truth(case):
    annotation = json_schema_to_pydantic_type(case.schema_)
    exported = json_schema_from_pydantic_type(annotation)
    emitted_annotation = json_schema_to_pydantic_type(exported)
    for instance in case.instances:
        assert _accepts(annotation, instance.input) == instance.accepted_for("python")
        assert _accepts(emitted_annotation, instance.input) == instance.accepted_for(
            "python"
        )


@pytest.mark.parametrize("case", load_provider_cases(), ids=lambda case: case.id)
def test_tool_model_and_advertised_schema_share_the_ground_truth(case):
    model = json_schema_to_model(case.schema_)
    emitted_annotation = json_schema_to_pydantic_type(model.model_json_schema())
    for instance in case.instances:
        assert _accepts(model, instance.input) == instance.accepted_for("python")
        assert _accepts(emitted_annotation, instance.input) == instance.accepted_for(
            "python"
        )


@pytest.mark.parametrize(
    "case",
    [
        case
        for case in load_projection_cases()
        if any(
            "python/langchain" in instance.provider_inputs
            for instance in case.instances
        )
    ],
    ids=lambda case: case.id,
)
def test_argument_aliases_follow_the_shared_provider_instances(case):
    original = copy.deepcopy(case.schema_)
    aliases = alias_tool_input_schema(case.schema_)
    model = json_schema_to_model(aliases.schema)
    for instance in case.instances:
        provider_input = instance.provider_inputs.get(
            "python/langchain", instance.input
        )
        assert _accepts(model, provider_input) == instance.accepted_for("python")
        assert (
            aliases.restore_arguments(copy.deepcopy(provider_input)) == instance.input
        )
    assert case.schema_ == original


@pytest.mark.parametrize("case", load_rejection_cases(), ids=lambda case: case.id)
def test_unsupported_schema_contracts_fail_during_construction(case):
    from composio.exceptions import InvalidSchemaError
    from composio.utils.schema_positions import UnsupportedDialectError
    from composio.utils.schema_shapes import InvalidKeywordError

    with pytest.raises(InvalidSchemaError) as raised:
        json_schema_to_pydantic_type(case.schema_)
    message = str(raised.value).lower()
    if case.error == "unsupported-dialect":
        assert isinstance(raised.value, UnsupportedDialectError)
        assert raised.value.code == "unsupported-dialect"
        for fragment in (
            "$schema",
            "http://json-schema.org/draft-07/schema#",
            "https://json-schema.org/draft/2020-12/schema",
        ):
            assert fragment in str(raised.value)
    elif case.error == "unsupported-vocabulary":
        assert case.keyword.lower() in message
    elif case.error == "nonproductive-reference-cycle":
        assert "reference cycle" in message
    elif case.error == "unresolved-reference":
        assert "unresolved json schema reference" in message
    elif case.error == "ambiguous-reference":
        assert "ambiguous json schema resource" in message
    elif case.error == "invalid-composition":
        assert "expected a nonempty array" in message
    elif case.error == "invalid-keyword":
        assert isinstance(raised.value, InvalidKeywordError)
        assert raised.value.code == case.error
        assert f"invalid json schema {case.keyword.lower()}: expected " in message
    elif case.error == "invalid-schema-map":
        assert (
            f"invalid json schema {case.keyword.lower()}: expected an object" in message
        )
    else:
        assert "pattern" in message


_ALIAS_PROVIDERS = {
    "python/anthropic",
    "python/claude_agent_sdk",
    "python/autogen",
    "python/google_adk",
    "python/langchain",
    "python/langgraph",
    "python/llamaindex",
    "python/gemini",
}


@pytest.mark.parametrize(
    "case",
    [
        case
        for case in load_provider_cases()
        if _ALIAS_PROVIDERS.issubset(case.unsupported_providers)
    ],
    ids=lambda case: case.id,
)
def test_ground_truth_alias_projections_reject_unsupported_semantics(case):
    from composio.exceptions import InvalidSchemaError

    with pytest.raises(InvalidSchemaError):
        alias_tool_input_schema(case.schema_)


_BOUNDARIES = json.loads(
    (
        Path(__file__).parents[2] / "test/fixtures/json-schema/boundary-cases.json"
    ).read_text()
)


@pytest.mark.parametrize("schema", _BOUNDARIES["nonfinite"])
def test_nonfinite_inputs(schema):
    adapter = TypeAdapter(json_schema_to_pydantic_type(schema))
    for n in (float("inf"), float("-inf"), float("nan")):
        for value in (n, {"x": [n]}):
            with pytest.raises(ValidationError):
                adapter.validate_python(value)


def test_public_model_properties():
    cases = {case["id"]: case for case in _BOUNDARIES["cases"]}
    recursive = cases["recursive-model"]
    assert json_schema_to_model(recursive["schema"]).model_validate({"c": {}})
    nested = cases["conjoined-model"]
    model = json_schema_to_model(nested["schema"])
    child = vars(model.model_validate(nested["instances"][1]))["nested"]
    assert child.x == 1
    fields = cases["public-field-names"]
    legacy = pydantic_model_from_param_schema({"title": "Tool", **fields["schema"]})
    data = fields["instances"][2]
    instance = TypeAdapter(legacy).validate_python(data)
    assert isinstance(instance, BaseModel)
    assert instance.model_dump(by_alias=True, exclude_unset=True) == data


def test_document_limits():
    from composio.exceptions import InvalidSchemaError, JSONSchemaRefResolutionError

    limits = _BOUNDARIES["limits"]
    schema = True
    for _ in range(limits["levels"] - 1):
        schema = {"not": schema}
    json_schema_to_pydantic_type(schema)
    with pytest.raises(JSONSchemaRefResolutionError):
        json_schema_to_pydantic_type({"not": schema})
    with pytest.raises(InvalidSchemaError, match="pattern budget"):
        json_schema_to_pydantic_type(
            {
                "allOf": [
                    {"pattern": "a" * 1024}
                    for _ in range(limits["patternCharacters"] // 1024 + 1)
                ]
            }
        )
    pattern = "(?=.)" + "".join(
        r"[\p{L}" + chr(1224 + i) + "]" for i in range(limits["classes"])
    )
    adapter = TypeAdapter(
        json_schema_to_pydantic_type({"pattern": pattern, "maxLength": 1000})
    )
    assert adapter.validate_python("a" * 100) == "a" * 100
