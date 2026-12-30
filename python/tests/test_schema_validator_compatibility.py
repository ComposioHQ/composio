"""Owned validator safety when dependency callbacks or callers bypass preflight."""

import pytest
from composio.utils import schema_converter
from jsonschema import Draft202012Validator, validators
from pydantic import BaseModel, TypeAdapter, ValidationError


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


def test_dynamic_policy_public_wrapper_rejects_extras_and_validates_patterns():
    class Native(BaseModel):
        fixed: str = "default"

    closed = schema_converter.apply_object_policy(
        {"properties": {"fixed": {}}, "additionalProperties": False}, Native
    )
    assert closed.model_validate({}).model_dump()["fixed"] == "default"
    with pytest.raises(ValidationError, match="Unrecognized key"):
        closed.model_validate({"extra": 2})
    with pytest.raises(ValidationError):
        closed.model_validate("not object")
    dynamic = schema_converter.apply_object_policy(
        {
            "properties": {"fixed": {}},
            "patternProperties": {"^x": {"type": "integer"}},
            "additionalProperties": {"type": "string"},
        },
        Native,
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


def test_source_annotation_falls_back_when_native_materializer_cannot_represent_valid_value():
    annotation = schema_converter._with_exact_validation_annotation(
        int, {"type": "string"}, {"type": "string"}
    )
    adapter = TypeAdapter(annotation)
    assert adapter.validate_python("kept") == "kept"
    with pytest.raises(ValidationError):
        adapter.validate_python(4)


def test_safe_validator_factory_is_idempotent_for_already_owned_class():
    safe = schema_converter._with_safe_regex_keywords(Draft202012Validator)
    assert schema_converter._with_safe_regex_keywords(safe) is safe


def test_missing_native_dynamic_field_does_not_drop_valid_source_property(monkeypatch):
    class PartialNative(BaseModel):
        fixed: str = "default"

    monkeypatch.setattr(
        schema_converter,
        "create_model_from_schema",
        lambda *args, **kwargs: PartialNative,
    )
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


def test_public_object_policy_infers_closed_named_fields_when_policy_omitted():
    class Native(BaseModel):
        fixed: str

    model = schema_converter.apply_object_policy(
        {"properties": {"fixed": {"type": "string"}}}, Native
    )
    assert model.model_json_schema()["additionalProperties"] is False
    with pytest.raises(ValidationError, match="Unrecognized key"):
        model.model_validate({"fixed": "ok", "extra": 2})


def test_dynamic_default_materialization_preserves_valid_source_when_native_projection_fails(
    monkeypatch,
):
    class IncompleteNative(BaseModel):
        upstream_required: int

    class Arguments(BaseModel):
        pass

    monkeypatch.setattr(
        schema_converter,
        "create_model_from_schema",
        lambda *args, **kwargs: IncompleteNative,
    )
    source = {
        "additionalProperties": {
            "type": "object",
            "properties": {"count": {"type": "integer", "default": 3}},
        }
    }
    model = schema_converter.apply_object_policy(source, Arguments)
    assert model.model_validate({"entry": {}}).model_dump() == {"entry": {}}


def test_native_tuple_projection_retains_dynamic_element_assertions(monkeypatch):
    class NativeRows(BaseModel):
        rows: list

    monkeypatch.setattr(
        schema_converter, "create_model_from_schema", lambda *args, **kwargs: NativeRows
    )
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
