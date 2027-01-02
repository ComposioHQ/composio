"""Owned validator safety when dependency callbacks or callers bypass preflight."""

import pytest
from composio.utils import schema_converter
from composio.utils.shared import json_schema_to_model
from jsonschema import Draft202012Validator, validators
from pydantic import TypeAdapter, ValidationError


def test_safe_validator_rejects_unbounded_key_patterns_without_matching():
    safe = schema_converter._with_safe_regex_keywords(Draft202012Validator)
    pattern = r"^(?=(a+)+$)a+$"
    schema = {"patternProperties": {pattern: {}}, "additionalProperties": False}
    errors = list(safe(schema).iter_errors({"a" * 40 + "!": 1}))
    assert errors
    assert all("Unsupported patternProperties" in error.message for error in errors)


def test_safe_unevaluated_keys_reject_unsupported_dependency_shape():
    called = []

    def unsupported_dependency(*args):
        called.append(args)
        return iter(())

    upstream = validators.extend(
        Draft202012Validator, {"unevaluatedProperties": unsupported_dependency}
    )
    safe = schema_converter._with_safe_regex_keywords(upstream)
    errors = list(safe({"unevaluatedProperties": False}).iter_errors({"key": 1}))
    assert len(errors) == 1
    assert "not supported with the installed jsonschema" in errors[0].message
    assert (
        list(safe({"unevaluatedProperties": False}).iter_errors("not an object")) == []
    )
    assert called == []


def test_bounded_lookaround_fallback_does_not_ignore_oversize_input():
    safe = schema_converter._with_safe_regex_keywords(Draft202012Validator)
    errors = list(
        safe({"pattern": r"^(?=a)a+$", "maxLength": 1000}).iter_errors("a" * 1001)
    )
    assert any("1000" in error.message for error in errors)


def test_unevaluated_pattern_bridge_fails_closed_without_preflight():
    safe = schema_converter._with_safe_regex_keywords(Draft202012Validator)
    schema = {"patternProperties": {r"^(?=a)a$": {}}, "unevaluatedProperties": False}
    with pytest.raises(ValueError, match="Unsupported patternProperties"):
        list(safe(schema).iter_errors({"a": 1}))


def test_closed_and_dynamic_object_policies_validate_extras():
    closed = json_schema_to_model(
        {
            "type": "object",
            "properties": {"fixed": {"type": "string", "default": "default"}},
            "additionalProperties": False,
        }
    )
    assert closed.model_validate({}).model_dump()["fixed"] == "default"
    with pytest.raises(ValidationError, match="Additional properties are not allowed"):
        closed.model_validate({"extra": 2})
    with pytest.raises(ValidationError):
        closed.model_validate("not object")
    dynamic = json_schema_to_model(
        {
            "type": "object",
            "properties": {"fixed": {"type": "string", "default": "default"}},
            "patternProperties": {"^x": {"type": "integer"}},
            "additionalProperties": {"type": "string"},
        }
    )
    assert dynamic.model_validate({"x1": 3, "extra": "ok"}).model_dump() == {
        "fixed": "default",
        "x1": 3,
        "extra": "ok",
    }
    with pytest.raises(ValidationError):
        dynamic.model_validate({"x1": "bad"})
    with pytest.raises(ValidationError):
        dynamic.model_validate({"extra": 2})


def test_safe_validator_factory_is_idempotent_for_already_owned_class():
    safe = schema_converter._with_safe_regex_keywords(Draft202012Validator)
    assert schema_converter._with_safe_regex_keywords(safe) is safe


def test_nested_dynamic_object_keeps_its_values_and_assertions():
    source = {
        "type": "object",
        "properties": {
            "fixed": {"type": "string"},
            "mapping": {"type": "object", "additionalProperties": {"type": "integer"}},
        },
    }
    adapter = TypeAdapter(schema_converter.json_schema_to_pydantic_type(source))
    assert adapter.validate_python({"mapping": {"a": 2}}).model_dump()["mapping"] == {
        "a": 2
    }
    with pytest.raises(ValidationError):
        adapter.validate_python({"mapping": {"a": "bad"}})


def test_object_policy_infers_closed_named_fields_when_policy_omitted():
    model = json_schema_to_model(
        {"type": "object", "properties": {"fixed": {"type": "string"}}}
    )
    assert model.model_json_schema()["additionalProperties"] is False
    with pytest.raises(ValidationError, match="Additional properties are not allowed"):
        model.model_validate({"fixed": "ok", "extra": 2})


def test_dynamic_property_defaults_are_inserted():
    source = {
        "type": "object",
        "additionalProperties": {
            "type": "object",
            "properties": {"count": {"type": "integer", "default": 3}},
        },
    }
    model = json_schema_to_model(source)
    assert model.model_validate({"entry": {}}).model_dump() == {"entry": {"count": 3}}


def test_tuple_items_retain_dynamic_element_assertions():
    source = {
        "type": "object",
        "properties": {
            "rows": {
                "type": "array",
                "items": [
                    {"type": "object", "additionalProperties": {"type": "integer"}}
                ],
                "additionalItems": False,
            }
        },
    }
    adapter = TypeAdapter(schema_converter.json_schema_to_pydantic_type(source))
    assert adapter.validate_python({"rows": [{"one": 1}]}).model_dump() == {
        "rows": [{"one": 1}]
    }
    with pytest.raises(ValidationError):
        adapter.validate_python({"rows": [{"one": "bad"}]})
