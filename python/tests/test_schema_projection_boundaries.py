"""Public projection boundaries retain data or report bounded, typed failures."""

import copy

import pytest

from composio.exceptions import JSONSchemaRefResolutionError
from composio.utils import json_schema, strict_schema
from composio.utils.json_schema import dereference_json_schema
from composio.utils.strict_schema import omit_null_tool_arguments, to_strict_json_schema


def test_finite_projection_rejects_productive_recursion_without_widening():
    schema = {"type": "object", "properties": {"child": {"$ref": "#"}}}
    before = copy.deepcopy(schema)
    with pytest.raises(
        JSONSchemaRefResolutionError, match="finite projection.*recursive"
    ):
        dereference_json_schema(schema, on_cycle="throw")
    assert schema == before
    assert dereference_json_schema(schema)["properties"]["child"] == {
        "type": "object",
        "additionalProperties": True,
    }


@pytest.mark.parametrize("strategy", ["throw", "sentinel"])
def test_dereference_depth_limit_applies_even_to_lenient_sources(monkeypatch, strategy):
    monkeypatch.setattr(json_schema, "MAX_NODE_DEPTH", 2)
    with pytest.raises(JSONSchemaRefResolutionError, match="node depth exceeded cap"):
        dereference_json_schema(
            {"properties": {"value": {"type": "string"}}}, on_unresolved=strategy
        )


def test_recursive_repair_callback_has_a_typed_resolution_failure():
    source = {"properties": {"value": {"$ref": "#/$defs/Missing"}}}
    calls = []

    def repair(reference, reason):
        calls.append((reference, reason))
        dereference_json_schema(source, on_unresolved="sentinel", on_replace=repair)

    with pytest.raises(JSONSchemaRefResolutionError, match="nesting too deep"):
        dereference_json_schema(source, on_unresolved="sentinel", on_replace=repair)
    assert len(calls) > 1


def test_strict_schema_walk_remains_bounded_before_projection(monkeypatch):
    monkeypatch.setattr(strict_schema, "MAX_NODE_DEPTH", 1)
    source = {
        "type": "object",
        "properties": {
            "cfg": {"type": "object", "properties": {"label": {"type": "string"}}}
        },
    }
    with pytest.raises(ValueError, match="maximum nesting depth"):
        to_strict_json_schema(source)


def test_strict_final_document_budget_also_bounds_literal_payloads(monkeypatch):
    monkeypatch.setattr(strict_schema, "MAX_NODE_DEPTH", 3)
    source = {
        "type": "object",
        "properties": {},
        "additionalProperties": False,
        "const": {"a": {"b": {"c": {"d": "literal"}}}},
    }
    before = copy.deepcopy(source)
    with pytest.raises(ValueError, match="maximum nesting depth"):
        to_strict_json_schema(source)
    assert source == before


def test_nullable_array_objects_share_a_consistent_null_acceptance_answer():
    schema = {
        "properties": {
            "rows": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "label": {"type": ["string", "null"]},
                        "note": {"type": "string"},
                    },
                },
            }
        }
    }
    arguments = {"rows": [{"label": None, "note": None}, {"label": None, "note": None}]}
    assert omit_null_tool_arguments(arguments, schema) == {
        "rows": [{"label": None}, {"label": None}]
    }
    assert arguments["rows"][0] == {"label": None, "note": None}


@pytest.mark.parametrize("unknown_schema", [17, "unknown-schema", []])
def test_unrecognized_property_shape_cannot_justify_dropping_a_null(unknown_schema):
    schema = {"properties": {"value": unknown_schema}}
    assert omit_null_tool_arguments({"value": None}, schema) == {"value": None}


def test_unresolved_shape_retains_unknown_nested_values_for_source_validation():
    schema = {"properties": {"payload": {"$ref": "#/$defs/Missing"}}}
    arguments = {"payload": {"unknown": None}}
    assert omit_null_tool_arguments(arguments, schema) == arguments


def test_reference_chain_budget_avoids_looping_while_projecting_arguments(monkeypatch):
    monkeypatch.setattr(strict_schema, "MAX_REF_CHAIN_DEPTH", 2)
    schema = {
        "properties": {"payload": {"$ref": "#/$defs/A"}},
        "$defs": {"A": {"$ref": "#/$defs/B"}, "B": {"$ref": "#/$defs/A"}},
    }
    arguments = {"payload": {"unknown": None}}
    assert omit_null_tool_arguments(arguments, schema) == arguments


def test_union_selection_failure_preserves_nulls_instead_of_guessing():
    schema = {
        "anyOf": [
            {"$ref": "#/$defs/Missing"},
            {"properties": {"value": {"type": ["string", "null"]}}},
        ]
    }
    assert omit_null_tool_arguments({"value": None}, schema) == {"value": None}


def test_selector_budget_exhaustion_preserves_unproven_nulls(monkeypatch):
    monkeypatch.setattr(strict_schema, "MAX_NULL_CHECK_NODES", 2)
    schema = {
        "anyOf": [
            {"properties": {"value": {"type": "string"}}},
            {"properties": {"value": {"type": "integer"}}},
        ]
    }
    assert omit_null_tool_arguments({"value": None}, schema) == {"value": None}


def test_argument_nesting_has_its_own_bounded_failure(monkeypatch):
    monkeypatch.setattr(strict_schema, "MAX_NODE_DEPTH", 2)
    arguments = {"a": {"b": {"c": {"value": None}}}}
    before = copy.deepcopy(arguments)
    with pytest.raises(ValueError, match="Tool arguments exceed maximum nesting depth"):
        omit_null_tool_arguments(arguments, {"type": "object"})
    assert arguments == before


def test_union_structured_kind_check_respects_node_depth():
    assert (
        strict_schema._branch_matches_structured_kind(
            {"anyOf": [{"type": "object"}]},
            "object",
            {},
            frozenset(),
            {},
            strict_schema.MAX_NODE_DEPTH,
        )
        is False
    )


def test_null_omission_skips_union_branches_excluding_object_kind():
    schema = {
        "anyOf": [
            False,
            {"type": ["string", "null"]},
        ]
    }
    assert omit_null_tool_arguments({"value": None}, schema) == {"value": None}
