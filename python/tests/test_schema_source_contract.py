"""Contracts for the owned exporter and provider argument boundary."""

import copy
import typing as t

import pytest
from composio.exceptions import (
    InvalidParams,
    InvalidSchemaError,
    JSONSchemaRefResolutionError,
)
from composio.utils.schema_converter import (
    json_schema_from_pydantic_type,
    json_schema_to_pydantic_type,
)
from composio.utils.schema_policy import prepare_json_schema_object_policy
from composio.utils.shared import (
    alias_tool_input_schema,
    get_signature_format_from_schema_params,
    json_schema_to_fields_dict,
    json_schema_to_model,
    pydantic_model_from_param_schema,
    validate_and_serialize_tool_arguments,
)
from pydantic import BaseModel, Field, TypeAdapter, ValidationError


@pytest.mark.parametrize(
    "metadata",
    [
        {
            "title": "Authored",
            "description": "User text",
            "default": "foo",
            "examples": ["foo"],
        },
        {"x-provider": {"$ref": "literal"}, "$comment": "Preserve extensions"},
    ],
)
def test_owned_primitive_export_preserves_authored_metadata(metadata):
    schema = {"type": "string", **metadata}
    annotation = json_schema_to_pydantic_type(schema)
    assert json_schema_from_pydantic_type(annotation) == schema
    assert TypeAdapter(annotation).validate_python("foo") == "foo"
    assert schema == {"type": "string", **metadata}


def test_owned_export_accepts_plain_and_foreign_annotated_types():
    assert json_schema_from_pydantic_type(str) == {"type": "string"}
    assert json_schema_from_pydantic_type(t.Annotated[int, Field(gt=1)]) == {
        "type": "integer",
        "exclusiveMinimum": 1,
    }


def test_nested_export_owns_reference_context_without_changing_literal_values():
    child = {
        "type": "object",
        "$defs": {"__composio_document": {}},
        "properties": {"value": {"$ref": "#/$defs/Value"}, "literal": {}},
        "required": ["value"],
        "default": {"value": 3, "literal": {"$ref": "literal"}},
    }
    root = {
        "$defs": {"Value": {"type": "integer", "minimum": 3}},
        "properties": {"child": child},
    }
    annotation = json_schema_to_pydantic_type(child, root_schema=root)
    exported = json_schema_from_pydantic_type(annotation)
    assert "__composio_document_" in exported["$defs"]
    assert exported["default"] == {"value": 3, "literal": {"$ref": "literal"}}
    adapter = TypeAdapter(json_schema_to_pydantic_type(exported))
    adapter.validate_python({"value": 3})
    with pytest.raises(ValidationError):
        adapter.validate_python({"value": 2})


def test_nested_export_keeps_plain_name_anchor_references():
    root = {
        "$defs": {"Name": {"$anchor": "name", "type": "string", "minLength": 2}},
        "properties": {
            "child": {
                "type": "object",
                "properties": {"name": {"$ref": "#name"}},
                "required": ["name"],
            }
        },
    }
    annotation = json_schema_to_pydantic_type(
        root["properties"]["child"], root_schema=root
    )
    exported = json_schema_from_pydantic_type(annotation)
    assert exported["properties"]["name"] == {"$ref": "#name"}
    adapter = TypeAdapter(json_schema_to_pydantic_type(exported))
    adapter.validate_python({"name": "ab"})
    with pytest.raises(ValidationError):
        adapter.validate_python({"name": "a"})


@pytest.mark.parametrize(
    ("dialect", "inactive"),
    [
        (
            {},
            {
                "prefixItems": [{"$ref": "#/$defs/Value"}],
                "dependentSchemas": {"value": {"$ref": "#/$defs/Value"}},
                "unevaluatedProperties": {"$ref": "#/$defs/Value"},
            },
        ),
        (
            {"$schema": "https://json-schema.org/draft/2020-12/schema"},
            {"additionalItems": {"$ref": "#/$defs/Value"}},
        ),
    ],
)
def test_nested_export_leaves_inactive_keyword_references_as_data(dialect, inactive):
    child = {
        "type": "object",
        "properties": {"value": {"$ref": "#/$defs/Value"}},
        **inactive,
    }
    root = {
        **dialect,
        "$defs": {"Value": {"type": "integer"}},
        "properties": {"child": child},
    }
    annotation = json_schema_to_pydantic_type(child, root_schema=root)
    exported = json_schema_from_pydantic_type(annotation)
    assert {key: exported[key] for key in inactive} == inactive
    adapter = TypeAdapter(json_schema_to_pydantic_type(exported))
    adapter.validate_python({"value": 3})
    with pytest.raises(ValidationError):
        adapter.validate_python({"value": "3"})


def test_nested_export_keeps_the_document_dialect():
    child = {"type": "array", "prefixItems": [{"type": "integer"}]}
    root = {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "properties": {"child": child},
    }
    annotation = json_schema_to_pydantic_type(child, root_schema=root)
    exported = json_schema_from_pydantic_type(annotation)
    assert exported["$schema"] == root["$schema"]
    for candidate in [annotation, json_schema_to_pydantic_type(exported)]:
        adapter = TypeAdapter(candidate)
        adapter.validate_python([1])
        with pytest.raises(ValidationError):
            adapter.validate_python(["x"])


def test_owned_model_rejects_invalid_defaults_and_can_suppress_annotations():
    source = {
        "type": "object",
        "properties": {
            "enabled": {"type": "boolean", "default": "true"},
            "count": {"type": "integer", "default": "4"},
            "ratio": {"type": "number", "default": "1.5"},
        },
    }
    original = copy.deepcopy(source)
    with pytest.raises(InvalidSchemaError, match="default"):
        json_schema_to_model(source)
    model = json_schema_to_model(source, skip_default=True)
    assert "default" not in model.model_json_schema()["properties"]["count"]
    assert validate_and_serialize_tool_arguments(model, {}) == {}
    assert validate_and_serialize_tool_arguments(
        model, {"enabled": True, "count": 4}
    ) == {"enabled": True, "count": 4}
    assert source == original


def test_derived_model_export_rejects_structural_edits_precisely():
    generated = json_schema_to_model(
        {"type": "object", "properties": {"value": {"type": "string"}}}
    )

    class Derived(generated):  # ty: ignore[unsupported-base]
        extra: int

    with pytest.raises(InvalidSchemaError, match="edit the JSON Schema and reconvert"):
        Derived.model_json_schema()
    with pytest.raises(InvalidSchemaError, match="edit the JSON Schema and reconvert"):
        json_schema_from_pydantic_type(Derived)
    # Pydantic's own export still describes the edited model, field by field.
    exported = TypeAdapter(Derived).json_schema()
    assert set(exported["properties"]) == {"value", "extra"}
    assert exported["additionalProperties"] is False


def test_serialization_preserves_nested_defaults_omission_aliases_and_dynamic_values():
    schema = {
        "type": "object",
        "properties": {
            "validate": {"type": "string"},
            "objects": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "name": {"type": "string"},
                        "optional": {"type": ["string", "null"]},
                        "enabled": {"type": "boolean", "default": True},
                    },
                    "required": ["name"],
                },
            },
            "dynamic": {
                "type": "object",
                "additionalProperties": {
                    "type": "object",
                    "properties": {
                        "amount": {"type": "integer", "default": 2},
                        "optional": {"type": "string"},
                    },
                },
            },
        },
    }
    supplied = {
        "validate": "yes",
        "objects": [{"name": "one"}, {"name": "two", "optional": None}],
        "dynamic": {"entry": {}},
    }
    serialized = validate_and_serialize_tool_arguments(
        json_schema_to_model(schema), supplied
    )
    assert serialized == {
        "validate": "yes",
        "objects": [
            {"name": "one", "enabled": True},
            {"name": "two", "optional": None, "enabled": True},
        ],
        "dynamic": {"entry": {"amount": 2}},
    }


@pytest.mark.parametrize(
    "schema",
    [
        {
            "type": "object",
            "properties": {"$key": {"type": "integer"}},
            "propertyNames": {"pattern": "^\\$"},
        },
        {
            "type": "object",
            "properties": {"$key": {"type": "integer"}},
            "patternProperties": {"^\\$": {"minimum": 2}},
        },
    ],
)
def test_alias_projection_rejects_changed_key_predicate_semantics(schema):
    json_schema_to_pydantic_type(schema)
    with pytest.raises(InvalidSchemaError, match="changes .* semantics"):
        alias_tool_input_schema(schema)


@pytest.mark.parametrize("predicate", [True, {}, {"type": "string"}])
def test_alias_projection_accepts_equivalent_key_predicates(predicate):
    alias = alias_tool_input_schema(
        {
            "type": "object",
            "properties": {"$key": {"type": "integer"}},
            "propertyNames": predicate,
        }
    )
    assert alias.restore_arguments({"param_key": 2}) == {"$key": 2}


def test_alias_collision_across_branches_fails_without_overwriting_names():
    with pytest.raises(InvalidSchemaError, match="duplicate Python"):
        alias_tool_input_schema(
            {"allOf": [{"properties": {"$key": {}}}, {"properties": {"param_key": {}}}]}
        )
    aliases = alias_tool_input_schema(
        {"properties": {"$key": {}}, "additionalProperties": False}
    )
    with pytest.raises(InvalidParams, match="both alias"):
        aliases.restore_arguments({"param_key": 1, "$key": 2})


def test_signature_requiredness_comes_from_the_parent_array():
    optional, nested = get_signature_format_from_schema_params(
        {
            "required": True,
            "properties": {
                "x": {"type": "string", "required": True, "default": "ok"},
                "child": {"type": "object", "required": ["x"]},
            },
        }
    )
    assert optional.default == "ok"
    assert nested.default is not nested.empty


def test_untitled_allof_signature_preserves_assertions():
    parameters = get_signature_format_from_schema_params(
        {"properties": {"value": {"allOf": [{"type": "integer"}, {"minimum": 2}]}}}
    )
    adapter = TypeAdapter(parameters[0].annotation)
    assert adapter.validate_python(3) == 3
    with pytest.raises(ValidationError):
        adapter.validate_python(1)


@pytest.mark.parametrize("keyword", ["$dynamicRef", "$dynamicAnchor"])
def test_unsupported_reference_keywords_are_rejected_only_in_schema_positions(keyword):
    with pytest.raises(InvalidSchemaError, match="Unsupported JSON Schema keyword"):
        json_schema_to_model({"properties": {"x": {keyword: "#x"}}})
    literal = {keyword: "#literal"}
    adapter = TypeAdapter(json_schema_to_pydantic_type({"const": literal}))
    assert adapter.validate_python(literal) == literal


@pytest.mark.parametrize(
    "schema, valid, invalid",
    [
        (
            {
                "anyOf": [
                    {"type": "integer", "minimum": 2},
                    {"type": "string", "minLength": 3},
                ]
            },
            [2, "abc"],
            [1, "x"],
        ),
        ({"oneOf": [{"type": "integer"}, {"type": "number"}]}, [1.5], [1]),
        (
            {"type": "string", "format": "uuid"},
            ["00000000-0000-0000-0000-000000000000"],
            ["hello"],
        ),
    ],
)
def test_callable_signature_annotations_keep_source_assertions(schema, valid, invalid):
    parameter = get_signature_format_from_schema_params(
        {"properties": {"value": schema}}
    )[0]
    adapter = TypeAdapter(parameter.annotation)
    for value in valid:
        adapter.validate_python(value)
    for value in invalid:
        with pytest.raises(ValidationError):
            adapter.validate_python(value)


@pytest.mark.parametrize(
    "schema",
    [
        {"$ref": "#"},
        {"anyOf": [{"$ref": "#"}, {"type": "null"}]},
        {
            "$defs": {"A": {"$ref": "#/$defs/B"}, "B": {"$ref": "#/$defs/A"}},
            "$ref": "#/$defs/A",
        },
    ],
)
def test_same_instance_reference_cycles_fail_precisely(schema):
    with pytest.raises(
        InvalidSchemaError, match="reference cycle without input progress"
    ):
        json_schema_to_pydantic_type(schema)


def test_productive_reference_recursion_and_unused_cycles_remain_supported():
    schema = {
        "type": "object",
        "$defs": {"Unused": {"$ref": "#/$defs/Unused"}},
        "properties": {"child": {"$ref": "#"}},
    }
    adapter = TypeAdapter(json_schema_to_pydantic_type(schema))
    adapter.validate_python({"child": {"child": {}}})


def test_null_omission_does_not_guess_between_object_branches():
    from composio.utils.strict_schema import omit_null_tool_arguments

    schema = {
        "properties": {
            "payload": {
                "anyOf": [
                    {
                        "type": "object",
                        "properties": {
                            "kind": {"const": "a"},
                            "value": {"type": "string"},
                        },
                        "required": ["kind"],
                    },
                    {
                        "type": "object",
                        "properties": {
                            "kind": {"const": "b"},
                            "value": {"type": ["string", "null"]},
                        },
                        "required": ["kind"],
                    },
                ]
            }
        }
    }
    for kind in ("a", "b"):
        arguments = {"payload": {"kind": kind, "value": None}}
        assert omit_null_tool_arguments(arguments, schema) == arguments


def test_strict_null_omission_conjoins_allof_property_assertions():
    from composio.utils.strict_schema import omit_null_tool_arguments

    schema = {
        "allOf": [
            {"properties": {"value": {"type": ["string", "null"]}}},
            {"properties": {"value": {"type": "string"}}},
        ]
    }
    assert omit_null_tool_arguments({"value": None}, schema) == {}


@pytest.mark.parametrize(
    "kind, valid, low, high",
    [
        ("string", "ab", "a", "abcd"),
        ("array", [1, 2], [1], [1, 2, 3, 4]),
        ("number", 2, 1, 4),
        ("integer", 2, 1, 4),
    ],
)
def test_legacy_bound_aliases_are_asserted_in_runtime_and_export(
    kind, valid, low, high
):
    schema = {"type": kind, "min": 2, "max": 3}
    annotation = json_schema_to_pydantic_type(schema)
    for candidate in [
        annotation,
        json_schema_to_pydantic_type(json_schema_from_pydantic_type(annotation)),
    ]:
        adapter = TypeAdapter(candidate)
        adapter.validate_python(valid)
        for value in [low, high]:
            with pytest.raises(ValidationError):
                adapter.validate_python(value)


def test_nullable_source_references_keep_their_target_after_wrapping():
    schema = {
        "type": "object",
        "nullable": True,
        "properties": {
            "value": {"type": "string", "minLength": 2},
            "copy": {"$ref": "#/properties/value"},
            "list": {"type": "array", "items": {"type": "string", "nullable": True}},
        },
        "required": ["value"],
    }
    annotation = json_schema_to_pydantic_type(schema)
    for candidate in [
        annotation,
        json_schema_to_pydantic_type(json_schema_from_pydantic_type(annotation)),
    ]:
        adapter = TypeAdapter(candidate)
        adapter.validate_python(None)
        adapter.validate_python({"value": "ab", "copy": "abc", "list": [None, "a"]})
        with pytest.raises(ValidationError):
            adapter.validate_python({"value": "ab", "copy": "x"})


def test_nullable_named_resource_references_keep_their_scope():
    schema = {
        "$id": "https://example.test/root",
        "$defs": {
            "Thing": {
                "$id": "https://example.test/thing",
                "type": "object",
                "nullable": True,
                "properties": {
                    "name": {"type": "string", "minLength": 2},
                    "copy": {"$ref": "#/properties/name"},
                },
            }
        },
        "type": "object",
        "properties": {"thing": {"$ref": "https://example.test/thing"}},
    }
    adapter = TypeAdapter(json_schema_to_pydantic_type(schema))
    adapter.validate_python({"thing": None})
    adapter.validate_python({"thing": {"name": "ab", "copy": "cd"}})
    with pytest.raises(ValidationError):
        adapter.validate_python({"thing": {"copy": "x"}})


def test_base64_assertion_conjoins_existing_pattern_and_is_idempotent():
    from composio.utils.schema_policy import prepare_json_schema_object_policy

    schema = {"type": "string", "contentEncoding": "base64", "pattern": "^Z"}
    prepared = prepare_json_schema_object_policy(schema)
    assert prepare_json_schema_object_policy(prepared) == prepared
    adapter = TypeAdapter(json_schema_to_pydantic_type(prepared))
    assert adapter.validate_python("Zg==") == "Zg=="
    for value in ["Z!", "AAAA"]:
        with pytest.raises(ValidationError):
            adapter.validate_python(value)


def test_openapi_extensions_and_integer_format_have_standard_export_assertions():
    # OpenAPI 3.0 boolean exclusive bounds are SDK extensions (contract section
    # 7), not a dialect, so they normalize under a declared Draft 7 document.
    schema = {
        "$schema": "http://json-schema.org/draft-07/schema#",
        "type": "number",
        "format": "int64",
        "minimum": 1,
        "exclusiveMinimum": True,
        "exclusiveMaximum": False,
    }
    exported = json_schema_from_pydantic_type(json_schema_to_pydantic_type(schema))
    assert exported["$schema"] == "http://json-schema.org/draft-07/schema#"
    assert exported["exclusiveMinimum"] == 1
    assert "minimum" not in exported and "exclusiveMaximum" not in exported
    assert exported["type"] == "integer"
    adapter = TypeAdapter(json_schema_to_pydantic_type(exported))
    assert adapter.validate_python(2) == 2
    for value in [1, 1.5]:
        with pytest.raises(ValidationError):
            adapter.validate_python(value)


@pytest.mark.parametrize("keyword", ["allOf", "anyOf", "oneOf"])
@pytest.mark.parametrize("value", [[], {}, False])
def test_invalid_combiner_shapes_fail_before_provider_emission(keyword, value):
    from composio.utils.schema_policy import prepare_json_schema_object_policy

    with pytest.raises(
        InvalidSchemaError,
        match=f"Invalid JSON Schema {keyword}: expected a nonempty array",
    ):
        prepare_json_schema_object_policy({keyword: value})
    literal = {keyword: value}
    adapter = TypeAdapter(json_schema_to_pydantic_type({"const": literal}))
    assert adapter.validate_python(literal) == literal


def test_inactive_newer_vocabulary_stays_opaque_even_when_aliases_are_needed():
    from composio.utils.schema_policy import prepare_json_schema_object_policy

    payload = {
        "trigger": {
            "patternProperties": {"^(?=a)": {"type": "integer"}},
            "properties": {"$inside": {}},
            "$ref": "#/missing",
        }
    }
    schema = {
        "$schema": "http://json-schema.org/draft-07/schema#",
        "properties": {"$key": {}},
        "dependentSchemas": payload,
    }
    assert prepare_json_schema_object_policy(schema)["dependentSchemas"] == payload
    assert alias_tool_input_schema(schema).schema["dependentSchemas"] == payload


@pytest.mark.parametrize("extension", [{"multipleOf": 1}, {"format": "int64"}])
def test_numeric_extensions_apply_inside_type_unions(extension):
    adapter = TypeAdapter(
        json_schema_to_pydantic_type({"type": ["boolean", "number"], **extension})
    )
    assert adapter.validate_python(True) is True
    assert adapter.validate_python(2) == 2
    with pytest.raises(ValidationError):
        adapter.validate_python(1.5)


@pytest.mark.parametrize("suppressed", [False, True])
def test_default_mode_preserves_acceptance_and_suppresses_defaults_recursively(
    suppressed,
):
    schema = {
        "type": "object",
        "properties": {
            "q": {"type": "string"},
            "optional": {"type": "string"},
            "n": {"type": "integer", "default": 3},
            "cfg": {
                "type": "object",
                "properties": {
                    "enabled": {"type": "boolean", "default": True},
                    "note": {"type": "string"},
                },
            },
        },
        "required": ["q", "cfg"],
    }
    model = json_schema_to_model(schema, skip_default=suppressed)
    serialized = validate_and_serialize_tool_arguments(model, {"q": "x", "cfg": {}})
    assert serialized == (
        {"q": "x", "cfg": {}}
        if suppressed
        else {"q": "x", "n": 3, "cfg": {"enabled": True}}
    )
    emitted = model.model_json_schema()
    assert emitted["required"] == ["q", "cfg"]
    assert (
        "default" in emitted["properties"]["cfg"]["properties"]["enabled"]
    ) is not suppressed
    with pytest.raises(ValidationError):
        model.model_validate({"q": "x"})
    for parameter in get_signature_format_from_schema_params(
        schema, skip_default=suppressed
    ):
        if parameter.name in ("optional", "n") and suppressed:
            assert parameter.default is None


def test_boolean_oneof_branches_are_valid_tool_property_schemas():
    model = json_schema_to_model(
        {
            "properties": {"value": {"oneOf": [True, {"type": "string"}]}},
            "required": ["value"],
        }
    )
    model.model_validate({"value": 2})
    with pytest.raises(ValidationError):
        model.model_validate({"value": "two"})


def test_required_default_annotation_is_preserved_until_explicitly_suppressed():
    schema = {
        "properties": {"value": {"type": "integer", "default": 3}},
        "required": ["value"],
    }
    for suppressed in [False, True]:
        model = json_schema_to_model(schema, skip_default=suppressed)
        with pytest.raises(ValidationError):
            model.model_validate({})
        assert (
            "default" in model.model_json_schema()["properties"]["value"]
        ) is not suppressed
        assert validate_and_serialize_tool_arguments(model, {"value": 4}) == {
            "value": 4
        }


def test_integral_json_schema_length_bounds_accept_decimal_spelling():
    adapter = TypeAdapter(
        json_schema_to_pydantic_type(
            {"type": "string", "pattern": "(?=a)a", "maxLength": 3.0}
        )
    )
    assert adapter.validate_python("a") == "a"
    with pytest.raises(ValidationError):
        adapter.validate_python("aaaa")


@pytest.mark.parametrize("multiple", [0, -1, True, "2"])
def test_invalid_multiple_of_is_rejected_at_declaration(multiple):
    from composio.utils.schema_policy import prepare_json_schema_object_policy

    with pytest.raises(
        InvalidSchemaError, match="multipleOf: expected a positive number"
    ):
        prepare_json_schema_object_policy({"type": "number", "multipleOf": multiple})


@pytest.mark.parametrize("value", [float("nan"), float("inf"), float("-inf")])
def test_nonfinite_schema_data_is_rejected_even_in_literal_annotations(value):
    from composio.utils.schema_policy import prepare_json_schema_object_policy

    with pytest.raises(TypeError, match="finite JSON numbers"):
        prepare_json_schema_object_policy({"const": {"value": value}})


def test_large_finite_multiple_of_is_not_limited_by_decimal_context_precision():
    adapter = TypeAdapter(
        json_schema_to_pydantic_type({"type": "number", "multipleOf": 1})
    )
    assert adapter.validate_python(1e100) == 1e100
    for value in [float("nan"), float("inf"), float("-inf")]:
        with pytest.raises(ValidationError):
            adapter.validate_python(value)


def test_nonstandard_atomic_pattern_is_rejected_in_the_common_engine_profile():
    with pytest.raises(InvalidSchemaError, match="Unsupported JSON Schema pattern"):
        json_schema_to_pydantic_type(
            {"type": "string", "pattern": "^(?=a)(?>a)$", "maxLength": 10}
        )


def test_overlong_bounded_fallback_input_rejects_before_executing_native_regex():
    import time

    model = json_schema_to_model(
        {
            "properties": {
                "value": {"type": "string", "pattern": "(?=.*a)a", "maxLength": 1000}
            }
        }
    )
    started = time.perf_counter()
    with pytest.raises(ValidationError):
        model.model_validate({"value": "a" * 1001})
    assert time.perf_counter() - started < 1


def test_invalid_pattern_syntax_and_nonstring_patterns_fail_during_construction():
    for value in ["(", 4]:
        with pytest.raises(InvalidSchemaError, match="pattern"):
            json_schema_to_pydantic_type({"pattern": value})


def test_owned_model_export_preserves_authored_title_without_synthetic_title():
    plain = json_schema_to_model(
        {"type": "object", "properties": {"value": {"type": "string"}}}
    )
    assert "title" not in plain.model_json_schema()
    named = json_schema_to_model(
        {
            "title": "Authored",
            "type": "object",
            "properties": {"value": {"type": "string"}},
        }
    )
    assert named.model_json_schema()["title"] == "Authored"


_A: dict[str, object] = {"type": "object", "properties": {"a": {"type": "string"}}}
_B = {"type": "object", "properties": {"b": {"type": "number"}}}
_UNTYPED = {"properties": {"c": {"type": "string"}}}
_TEXT = {"type": "string"}


@pytest.mark.parametrize(
    "schema, typed",
    [
        pytest.param({"anyOf": [_A, _B]}, True, id="anyOf-objects"),
        pytest.param({"oneOf": [_A, _B]}, True, id="oneOf-objects"),
        pytest.param({"anyOf": [_A, _TEXT]}, False, id="anyOf-object-or-string"),
        pytest.param({"anyOf": [_A, True]}, False, id="anyOf-object-or-anything"),
        pytest.param({"anyOf": [_A, _UNTYPED]}, False, id="anyOf-untyped-branch"),
        pytest.param(
            {"anyOf": [{**_A, "type": ["object"]}, _B]}, True, id="listed-type"
        ),
        pytest.param(
            {"anyOf": [{**_A, "type": ["object", "null"]}, _B]},
            False,
            id="listed-types",
        ),
        pytest.param({"allOf": [_A, _UNTYPED]}, True, id="allOf-one-object"),
        pytest.param({"allOf": [_UNTYPED]}, False, id="allOf-untyped"),
        pytest.param({"anyOf": [{"oneOf": [_A, _B]}, _A]}, True, id="nested-objects"),
        pytest.param({"anyOf": [{"oneOf": [_A, _TEXT]}, _B]}, False, id="nested-mixed"),
        pytest.param(
            {"anyOf": [{"$ref": "#/$defs/A"}, _B], "$defs": {"A": _A}},
            True,
            id="referenced-object",
        ),
        pytest.param(
            {"anyOf": [{"$ref": "#/$defs/T"}, _B], "$defs": {"T": _TEXT}},
            False,
            id="referenced-string",
        ),
    ],
)
@pytest.mark.parametrize(
    "dialect",
    [
        {},
        {"$schema": "http://json-schema.org/draft-07/schema#"},
        {"$schema": "https://json-schema.org/draft/2020-12/schema"},
    ],
    ids=["unversioned", "draft-07", "2020-12"],
)
def test_closed_composition_is_typed_only_when_it_rejects_non_objects(
    dialect, schema, typed
):
    prepared = prepare_json_schema_object_policy({**dialect, **schema})

    assert prepared["additionalProperties"] is False
    assert prepared.get("type") == ("object" if typed else None)


@pytest.mark.parametrize("keyword", ["allOf", "anyOf", "oneOf"])
def test_an_authored_closure_does_not_hide_the_object_type(keyword):
    schema = {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        keyword: [_A, _B],
        "unevaluatedProperties": False,
    }

    assert prepare_json_schema_object_policy(schema) == {**schema, "type": "object"}


def test_draft7_reference_siblings_stay_ignored_by_object_closure():
    schema = {
        "$schema": "http://json-schema.org/draft-07/schema#",
        "$ref": "#/definitions/A",
        "properties": {"z": {"type": "string"}},
        "definitions": {"A": _A},
    }

    assert prepare_json_schema_object_policy(schema) == {
        **schema,
        "definitions": {"A": {**_A, "additionalProperties": False}},
    }


@pytest.mark.parametrize("closed", [True, False])
def test_pydantic_export_of_a_model_with_references_keeps_its_object_policy(closed):
    source = {
        "type": "object",
        "$defs": {"Name": {"type": "string"}},
        "properties": {"name": {"$ref": "#/$defs/Name"}},
        "additionalProperties": not closed,
    }
    model = json_schema_to_model(source)
    # Pydantic owns `$ref` resolution in its own export, so the source document
    # cannot be embedded there and the native field listing stands in for it.
    exported = TypeAdapter(model).json_schema()
    assert list(exported["properties"]) == ["name"]
    assert (exported["additionalProperties"] is False) is closed
    assert model.model_json_schema()["properties"] == source["properties"]


def test_draft7_nullable_ref_sibling_does_not_make_an_object_union_nullable():
    schema = {
        "$schema": "http://json-schema.org/draft-07/schema#",
        "anyOf": [{"$ref": "#/definitions/A", "nullable": True}, _B],
        "definitions": {"A": _A},
    }

    assert prepare_json_schema_object_policy(schema)["type"] == "object"
    with pytest.raises(ValidationError):
        TypeAdapter(json_schema_to_pydantic_type(schema)).validate_python(None)


@pytest.mark.parametrize(
    "dialect, keyword",
    [
        pytest.param({}, "$defs", id="unversioned"),
        pytest.param(
            {"$schema": "http://json-schema.org/draft-07/schema#"},
            "definitions",
            id="draft-07",
        ),
    ],
)
def test_unused_self_referencing_union_terminates(dialect, keyword):
    loop = {"anyOf": [{"$ref": f"#/{keyword}/Loop"}, _A]}
    schema = {**dialect, "anyOf": [_A, _B], keyword: {"Loop": loop}}

    prepared = prepare_json_schema_object_policy(schema)

    assert prepared["type"] == "object"
    assert "type" not in prepared[keyword]["Loop"]


@pytest.mark.parametrize("declared", ["object", ["object"]])
def test_an_allof_object_branch_becomes_a_model_however_its_type_is_spelled(declared):
    branch = {"type": declared, "properties": {"a": {"type": "string"}}}
    converted = json_schema_to_pydantic_type(
        {"allOf": [branch], "additionalProperties": True}
    )

    assert isinstance(converted, type) and issubclass(converted, BaseModel)
    assert list(converted.model_fields) == ["a"]
    assert TypeAdapter(converted).validate_python({"a": "ok"}).model_dump() == {
        "a": "ok"
    }


def test_fields_of_an_open_allof_come_from_all_its_branches():
    text, number = {"type": "string"}, {"type": "number"}
    schema = {
        "allOf": [
            {"type": "object", "properties": {"a": text}, "required": ["a"]},
            {"properties": {"a": {"minLength": 2}, "b": number}},
        ],
        "additionalProperties": True,
    }
    converted = json_schema_to_pydantic_type(schema)

    assert {
        name: field.is_required() for name, field in converted.model_fields.items()
    } == {"a": True, "b": False}
    assert converted.model_validate({"a": "ok", "c": 1}).model_dump() == {
        "a": "ok",
        "b": None,
        "c": 1,
    }
    for invalid in ({}, {"a": "x"}, {"a": "ok", "b": "x"}):
        with pytest.raises(ValidationError):
            converted.model_validate(invalid)


@pytest.mark.parametrize(
    "schema",
    [
        pytest.param({"anyOf": [_A, _B]}, id="union"),
        pytest.param(
            {"allOf": [{"$ref": "#/$defs/A", **_B}], "additionalProperties": True},
            id="reference-siblings",
        ),
    ],
)
def test_a_subschema_converted_with_its_root_keeps_all_its_names(schema):
    model = json_schema_to_pydantic_type(
        schema,
        root_schema={"type": "object", "properties": {"p": schema}, "$defs": {"A": _A}},
    )

    assert set(model.model_fields) == {"a", "b"}


def test_a_property_beside_a_reference_names_the_field_type_at_any_depth():
    schema = {
        "type": "object",
        "$ref": "#/$defs/A",
        "properties": {"a": {"type": "integer"}},
    }
    definitions = {"$defs": {"A": _A}}
    root = json_schema_to_pydantic_type({**schema, **definitions})
    nested = json_schema_to_pydantic_type(
        schema, root_schema={"properties": {"p": schema}, **definitions}
    )

    for model in (root, nested):
        assert "int" in str(model.model_fields["a"].annotation)


@pytest.mark.parametrize("dialect", ["draft-07", "2020-12"])
def test_fields_of_a_nested_resource_resolve_against_its_own_identifier(dialect):
    uri, keyword = {
        "draft-07": ("http://json-schema.org/draft-07/schema#", "definitions"),
        "2020-12": ("https://json-schema.org/draft/2020-12/schema", "$defs"),
    }[dialect]

    def resource(name: str) -> dict[str, t.Any]:
        return {
            "type": "object",
            "properties": {"own": _TEXT},
            "allOf": [{"$ref": f"#/{keyword}/part"}],
            "additionalProperties": True,
            keyword: {
                "part": {
                    "type": "object",
                    "properties": {name: _TEXT},
                    "required": [name],
                }
            },
        }

    middle = {**resource("middle"), "$id": "https://example.com/middle"}
    middle["properties"] = {
        "leaf": {**resource("leaf"), "$id": "https://example.com/leaf"}
    }
    model = json_schema_to_pydantic_type(
        {**resource("root"), "$schema": uri, "properties": {"middle": middle}}
    )
    names = []
    for child in ("middle", "leaf", None):
        names.append(set(model.model_fields))
        if child:
            model = next(
                item
                for item in (
                    model.model_fields[child].annotation,
                    *t.get_args(model.model_fields[child].annotation),
                )
                if isinstance(item, type) and issubclass(item, BaseModel)
            )

    assert names == [{"middle", "root"}, {"leaf", "middle"}, {"own", "leaf"}]


@pytest.mark.parametrize(
    "schema, required",
    [
        pytest.param({"required": ["a"]}, {"a": True}, id="own-required"),
        pytest.param(
            {"properties": {"o": _TEXT}}, {"o": False, "a": False}, id="own-properties"
        ),
        pytest.param(
            {
                "allOf": [
                    _A,
                    {"allOf": [{"properties": {"n": _TEXT}, "required": ["n"]}]},
                ]
            },
            {"a": False, "n": True},
            id="nested",
        ),
        pytest.param(
            {
                "$schema": "http://json-schema.org/draft-07/schema#",
                "definitions": {"X": {"properties": {"x": _TEXT}, "required": ["x"]}},
                "allOf": [
                    _A,
                    {"$ref": "#/definitions/X", "properties": {"ignored": _TEXT}},
                    {"$ref": "#/definitions/X"},
                    True,
                ],
            },
            {"a": False, "x": True},
            id="draft-07-reference",
        ),
        pytest.param({"allOf": [{**_A, "required": True}]}, {"a": False}, id="legacy"),
    ],
)
def test_fields_come_from_every_schema_that_applies_to_the_object(schema, required):
    converted = json_schema_to_pydantic_type(
        {"allOf": [_A], "additionalProperties": True, **schema}
    )

    assert {
        name: field.is_required() for name, field in converted.model_fields.items()
    } == required


@pytest.mark.parametrize("declared", ["object", ["object"]])
def test_a_type_that_draft7_ignores_beside_a_reference_selects_no_model(declared):
    reference = {"$ref": "#/definitions/text", "type": declared}
    schema = {
        "$schema": "http://json-schema.org/draft-07/schema#",
        "definitions": {"text": {"type": "string"}},
    }

    for source in (
        {**schema, "allOf": [reference]},
        {**schema, "$ref": "#/definitions/text", "allOf": [{"type": declared}]},
        {**schema, **reference, "properties": {"a": True}},
    ):
        adapter = TypeAdapter(json_schema_to_pydantic_type(source))
        assert adapter.validate_python("text") == "text"
        with pytest.raises(ValidationError):
            adapter.validate_python({})


def test_a_model_ignores_the_properties_that_draft7_ignores_beside_a_reference():
    model = json_schema_to_model(
        {
            "$schema": "http://json-schema.org/draft-07/schema#",
            "definitions": {
                "A": {
                    "type": "object",
                    "properties": {"a": {"type": "string"}},
                    "required": ["a"],
                }
            },
            "$ref": "#/definitions/A",
            "type": "object",
            "properties": {"a": {"type": "integer"}, "b": {"type": "string"}},
            "required": ["b"],
        }
    )

    assert model.model_validate({"a": "x"}).model_dump() == {"a": "x"}
    with pytest.raises(ValidationError):
        model.model_validate({"b": "x"})


def test_pydantic_export_drops_only_the_annotation_that_holds_a_literal_reference():
    def exported(schema):
        return TypeAdapter(json_schema_to_pydantic_type(schema)).json_schema()

    text = {"type": "string", "minLength": 2}
    literal = [{"$ref": "x"}]

    assert exported({**text, "examples": literal, "title": "T"}) == {
        **text,
        "title": "T",
    }
    nested = exported({"type": "array", "items": {**text, "examples": literal}})
    assert nested == {"type": "array", "items": text}
    # An assertion cannot be dropped without changing what the schema accepts.
    assert exported({"const": {"$ref": "x"}}) == {}


def test_a_param_model_ignores_what_draft7_ignores_beside_a_reference():
    schema = {
        "title": "Params",
        "$schema": "http://json-schema.org/draft-07/schema#",
        "definitions": {
            "A": {
                "type": "object",
                "properties": {"a": {"type": "string"}},
                "required": ["a"],
            }
        },
        "$ref": "#/definitions/A",
        "properties": {"b": {"type": "string"}},
        "required": ["b"],
    }
    adapter = TypeAdapter(pydantic_model_from_param_schema(schema))

    assert adapter.validate_python({"a": "x"}) == {"a": "x"}
    with pytest.raises(ValidationError):
        adapter.validate_python({"b": "x"})
    assert json_schema_to_fields_dict(schema) == {}
    assert get_signature_format_from_schema_params(schema) == []


def test_open_single_branch_anyof_enforces_sibling_required():
    schema = {"anyOf": [_A], "additionalProperties": True, "required": ["a"]}
    adapter = TypeAdapter(json_schema_to_pydantic_type(schema))

    assert adapter.validate_python({"a": "ok"}) == {"a": "ok"}
    with pytest.raises(ValidationError, match="required"):
        adapter.validate_python({})


def test_nullable_object_union_keeps_null_and_deep_chain_does_not_overflow():
    nullable_union = {
        "anyOf": [{**_A, "nullable": True}, _B],
    }
    prepared = prepare_json_schema_object_policy(nullable_union)
    assert "type" not in prepared
    assert (
        TypeAdapter(json_schema_to_pydantic_type(nullable_union)).validate_python(None)
        is None
    )
    open_union = {"allOf": [_A, _B], "additionalProperties": True}
    assert TypeAdapter(json_schema_to_pydantic_type(open_union)).validate_python(
        {"a": "ok", "b": 1}
    ).model_dump() == {"a": "ok", "b": 1}

    shared = {
        "type": "object",
        "properties": {
            "x": {"anyOf": [{"$ref": "#/$defs/A"}, {"$ref": "#/$defs/A"}]},
            "y": {"anyOf": [{"$ref": "#/$defs/A"}, _B]},
        },
        "$defs": {"A": _A},
    }
    prepared_shared = prepare_json_schema_object_policy(shared)
    assert prepared_shared["properties"]["x"]["type"] == "object"
    assert prepared_shared["properties"]["y"]["type"] == "object"

    defs: dict[str, dict[str, object]] = {
        f"D{i}": {"anyOf": [{"$ref": f"#/$defs/D{i + 1}"}]} for i in range(140)
    }
    defs["D140"] = _A
    deep = {"anyOf": [{"$ref": "#/$defs/D0"}, _B], "$defs": defs}
    shared_branch = {"properties": {"name": {"type": "string"}}, "type": "object"}
    assert (
        prepare_json_schema_object_policy({"anyOf": [shared_branch, shared_branch]})[
            "type"
        ]
        == "object"
    )
    with pytest.raises(JSONSchemaRefResolutionError, match="safety cap"):
        prepare_json_schema_object_policy(deep)
    with pytest.raises(InvalidSchemaError, match="required"):
        json_schema_to_pydantic_type({"allOf": [{**_A, "required": 5}]})
