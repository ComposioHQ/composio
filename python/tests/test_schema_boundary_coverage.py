"""Public schema boundaries preserve resource bindings and bounded evaluation."""

import copy

import pytest
from composio.exceptions import InvalidSchemaError, JSONSchemaRefResolutionError
from composio.utils import schema_extensions, schema_policy, schema_references
from composio.utils.schema_converter import json_schema_to_pydantic_type
from composio.utils.schema_defaults import mentions_defaults
from composio.utils.schema_extensions import (
    normalize_schema_extensions,
    suppress_schema_defaults,
)
from composio.utils.schema_policy import prepare_json_schema_object_policy
from composio.utils.schema_references import SchemaReferenceResolver
from composio.utils.schema_shapes import InvalidKeywordError
from composio.utils.shared import json_schema_to_model
from pydantic import TypeAdapter, ValidationError
from referencing.exceptions import Unresolvable


@pytest.mark.parametrize("document", ["text", None])
def test_non_schema_document_is_rejected(document):
    with pytest.raises(InvalidKeywordError, match="object or a boolean"):
        json_schema_to_pydantic_type(document)


def test_explicit_root_keeps_its_reference_context():
    schema = {"$ref": "#/$defs/count", "$defs": {"count": {"type": "integer"}}}
    adapter = TypeAdapter(json_schema_to_pydantic_type(schema, root_schema=schema))
    assert adapter.validate_python(1) == 1
    with pytest.raises(ValidationError):
        adapter.validate_python("1")


def test_default_scan_terminates_on_cycles_and_checks_siblings():
    cycle = {}
    cycle["self"] = cycle
    assert not mentions_defaults(cycle)
    assert mentions_defaults([cycle, {"default": False}])


def test_dependency_map_rejects_an_array_before_interpreting_entries():
    with pytest.raises(InvalidSchemaError, match="dependencies: expected an object"):
        json_schema_to_pydantic_type({"dependencies": ["not a schema"]})


def test_reference_anchor_bindings_preserve_legacy_fragment_ids_and_decoded_names():
    source = {
        "$id": "https://example.com/root",
        "properties": {"legacy": {"id": "#legacy", "type": "integer"}},
        "$defs": {"modern": {"$anchor": "modern", "type": "string"}},
    }
    before = copy.deepcopy(source)
    resolver = SchemaReferenceResolver(source)
    assert resolver.resolve("#legacy") == source["properties"]["legacy"]
    assert resolver.resolve("#%6Dodern") == source["$defs"]["modern"]
    assert source == before


@pytest.mark.parametrize(
    ("dialect", "keyword", "inactive"),
    [
        (
            "http://json-schema.org/draft-07/schema#",
            "prefixItems",
            [{"$id": "item", "type": "string"}],
        ),
        (
            "https://json-schema.org/draft/2020-12/schema",
            "additionalItems",
            {"$id": "item", "type": "string"},
        ),
    ],
)
def test_inactive_keyword_cannot_shadow_an_active_resource(dialect, keyword, inactive):
    source = {
        "$schema": dialect,
        "$id": "https://example.test/root",
        "type": "object",
        "properties": {
            keyword: {"$id": "item", "type": "integer"},
            "value": {"$ref": "item"},
        },
        keyword: inactive,
    }
    model = json_schema_to_model(source)
    assert model.model_validate({"value": 1}).model_dump()["value"] == 1
    with pytest.raises(ValidationError):
        model.model_validate({"value": "wrong"})


def test_reference_rejects_invalid_utf8_anchor_and_non_schema_targets():
    resolver = SchemaReferenceResolver({"default": {"payload": 1}})
    with pytest.raises(InvalidSchemaError, match="Unresolved JSON Schema reference"):
        resolver.resolve("#%FF")
    with pytest.raises(InvalidSchemaError, match="does not target a schema") as exc:
        resolver.resolve("#/default/payload")
    assert getattr(exc.value, "code", None) == "invalid-keyword"
    assert resolver.resolve("#/default/payload", require_schema=False) == 1


def test_reference_dependency_errors_are_reported_as_schema_errors(monkeypatch):
    resolver = SchemaReferenceResolver({"type": "string"})
    resolver_type = type(resolver.registry.resolver())

    def unavailable_lookup(self, reference):
        raise Unresolvable(reference)

    monkeypatch.setattr(resolver_type, "lookup", unavailable_lookup)
    with pytest.raises(InvalidSchemaError, match="Unresolved JSON Schema reference"):
        resolver.resolve("#")


def test_reference_index_stops_at_its_node_budget(monkeypatch):
    monkeypatch.setattr(schema_references, "MAX_DEREFERENCED_NODES", 2)
    with pytest.raises(
        JSONSchemaRefResolutionError, match="reference index exceeds safety cap"
    ):
        SchemaReferenceResolver({"properties": {"child": {"type": "string"}}})


def test_extension_normalization_stops_at_its_node_budget(monkeypatch):
    monkeypatch.setattr(schema_extensions, "MAX_DEREFERENCED_NODES", 2)
    with pytest.raises(
        JSONSchemaRefResolutionError, match="extension normalization exceeds safety cap"
    ):
        normalize_schema_extensions({"allOf": [{}, {}]})


def test_default_suppression_preserves_boolean_schemas_and_literal_instance_values():
    assert suppress_schema_defaults(False) is False
    source = {
        "default": 1,
        "const": {"default": 2},
        "properties": {"default": {"default": 3, "type": "integer"}},
    }
    before = copy.deepcopy(source)
    assert suppress_schema_defaults(source) == {
        "const": {"default": 2},
        "properties": {"default": {"type": "integer"}},
    }
    assert source == before


def test_default_suppression_reaches_composed_schema_arrays():
    source = {
        "allOf": [{"properties": {"value": {"type": "integer", "default": 4}}}],
        "enum": [{"default": 5}],
    }
    before = copy.deepcopy(source)
    assert suppress_schema_defaults(source) == {
        "allOf": [{"properties": {"value": {"type": "integer"}}}],
        "enum": [{"default": 5}],
    }
    assert source == before


def test_object_declaration_preflight_stops_at_its_node_budget(monkeypatch):
    monkeypatch.setattr(schema_policy, "MAX_DEREFERENCED_NODES", 2)
    with pytest.raises(
        JSONSchemaRefResolutionError, match="declaration exceeds safety cap"
    ):
        prepare_json_schema_object_policy({"allOf": [{}, {}]})


def test_explicit_reference_chains_stop_at_the_reference_graph_budget(monkeypatch):
    source = {
        "$ref": "#/extension/First",
        "extension": {
            "First": {"$ref": "#/extension/Second"},
            "Second": {"type": "string"},
        },
    }
    monkeypatch.setattr(schema_policy, "MAX_DEREFERENCED_NODES", 2)
    with pytest.raises(
        JSONSchemaRefResolutionError, match="declaration exceeds safety cap"
    ):
        prepare_json_schema_object_policy(source)


def test_object_policy_counts_literal_payload_work_against_its_budget(monkeypatch):
    monkeypatch.setattr(schema_policy, "MAX_DEREFERENCED_NODES", 2)
    with pytest.raises(
        JSONSchemaRefResolutionError, match="object policy exceeds safety cap"
    ):
        prepare_json_schema_object_policy({"const": [1, 2, 3]})


def test_object_policy_reports_dependency_recursion_exhaustion_as_a_bounded_schema_error(
    monkeypatch,
):
    def exhausted_normalizer(schema, **_kwargs):
        raise RecursionError("host recursion budget exhausted")

    monkeypatch.setattr(
        schema_policy, "normalize_schema_extensions", exhausted_normalizer
    )
    with pytest.raises(
        JSONSchemaRefResolutionError, match="object policy nesting exceeds safety cap"
    ) as error:
        prepare_json_schema_object_policy({"properties": {"value": {"type": "string"}}})
    assert isinstance(error.value.__cause__, RecursionError)


def test_reference_rebasing_rejects_a_target_without_an_absolute_location():
    with pytest.raises(InvalidSchemaError, match="Unresolved JSON Schema reference"):
        schema_policy._relative_reference(
            "item.json#value", "https://example.test/root.json"
        )


def test_composed_boolean_reference_targets_remain_boolean_assertions():
    source = {"allOf": [{"$ref": "#/$defs/Allowed"}], "$defs": {"Allowed": True}}
    before = copy.deepcopy(source)
    prepared = prepare_json_schema_object_policy(source)
    assert prepared["allOf"] == [{"$ref": "#/$defs/Allowed"}]
    assert prepared["$defs"]["Allowed"] is True
    assert source == before


def test_composed_named_and_pattern_properties_share_the_inferred_closure():
    source = {
        "type": "object",
        "allOf": [
            {"properties": {"named": {"type": "string"}}},
            {"patternProperties": {"^dynamic_": {"type": "integer"}}},
        ],
    }
    before = copy.deepcopy(source)
    prepared = prepare_json_schema_object_policy(source)
    assert prepared["additionalProperties"] is False
    assert prepared["patternProperties"] == {"^dynamic_": True}
    adapter = TypeAdapter(json_schema_to_pydantic_type(source))
    assert adapter.validate_python(
        {"named": "value", "dynamic_count": 1}
    ).model_dump() == {"named": "value", "dynamic_count": 1}
    with pytest.raises(ValidationError):
        adapter.validate_python({"named": "value", "unknown": 1})
    assert source == before


def test_conditional_name_predicates_do_not_close_over_unrelated_value_keys():
    source = {
        "type": "object",
        "if": {"properties": {"kind": {"const": "enabled"}}},
        "then": {"properties": {"limit": {"type": "integer"}}},
    }
    prepared = prepare_json_schema_object_policy(source)
    assert prepared["if"]["additionalProperties"] is True
    adapter = TypeAdapter(json_schema_to_pydantic_type(source))
    adapter.validate_python({"kind": "enabled", "limit": 2})
    with pytest.raises(ValidationError):
        adapter.validate_python({"kind": "enabled", "limit": "wrong"})


@pytest.mark.parametrize(
    "schema",
    [
        {"type": "string", "pattern": "(?=a)[", "maxLength": 10},
        {"type": "object", "patternProperties": {3: {"type": "string"}}},
        {"type": "string", "pattern": 3},
    ],
)
def test_pattern_preflight_rejects_malformed_external_assertions(schema):
    with pytest.raises(
        (InvalidSchemaError, ValueError), match="pattern|regular expression"
    ):
        prepare_json_schema_object_policy(schema)


def test_pattern_preflight_rejects_unmodeled_atomic_groups_before_matching():
    with pytest.raises(InvalidSchemaError, match="Unsupported JSON Schema pattern"):
        prepare_json_schema_object_policy(
            {"type": "string", "pattern": "(?=a)(?>a)", "maxLength": 10}
        )


def test_bounded_fallback_rejects_oversized_runtime_input():
    model = json_schema_to_model(
        {
            "type": "object",
            "properties": {
                "value": {"type": "string", "pattern": "(?=a)a", "maxLength": 1000}
            },
        }
    )
    assert model.model_validate({"value": "a"}).model_dump() == {"value": "a"}
    with pytest.raises(ValidationError, match="bounded matcher limit"):
        model.model_validate({"value": "a" * 1001})


def test_nullable_rewrite_keeps_percent_escaped_reference_tokens():
    source = {
        "type": "object",
        "properties": {
            "n": {
                "type": "object",
                "nullable": True,
                "properties": {"a%b": {"type": "integer"}},
            },
            "direct": {"$ref": "#/properties/n/properties/a%25b"},
        },
    }
    normalized = normalize_schema_extensions(copy.deepcopy(source))
    assert (
        normalized["properties"]["direct"]["$ref"]
        == "#/properties/n/anyOf/0/properties/a%25b"
    )
    model = json_schema_to_model(source)
    assert model.model_validate({"direct": 1}).model_dump()["direct"] == 1
    with pytest.raises(ValidationError):
        model.model_validate({"direct": "wrong"})
