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


def test_union_structured_kind_check_respects_budget_and_handles_deep_chains():
    defs: dict[str, dict[str, object]] = {
        f"A{i}": {"anyOf": [{"$ref": f"#/$defs/A{i + 1}"}]} for i in range(450)
    }
    defs["A450"] = {"type": "string"}
    schema = {
        "type": "object",
        "$defs": defs,
        "properties": {"v": {"anyOf": [{"$ref": "#/$defs/A0"}, {"type": "number"}]}},
        "required": ["v"],
    }
    assert to_strict_json_schema(schema).unsupported == []
    assert omit_null_tool_arguments(
        {"v": {"x": None}},
        {
            "type": "object",
            "$defs": defs,
            "properties": {
                "v": {
                    "anyOf": [
                        {"$ref": "#/$defs/A0"},
                        {"type": "object", "properties": {"x": {"type": "string"}}},
                    ]
                }
            },
        },
    ) == {"v": {"x": None}}
    wide = {
        "type": "object",
        "properties": {
            "v": {
                "anyOf": [
                    {"anyOf": [{"type": "string"} for _ in range(2100)]},
                    {"type": "object", "properties": {"x": {"type": "string"}}},
                    {"type": "object", "properties": {"y": {"type": "string"}}},
                ]
            }
        },
        "required": ["v"],
    }
    assert ("properties.v", "anyOf") in [
        (u.path, u.keyword) for u in to_strict_json_schema(wide).unsupported
    ]


def test_union_structured_kind_handles_cycles_and_ref_siblings():
    cyclic = {
        "type": "object",
        "$defs": {
            "Y": {"anyOf": [{"$ref": "#/$defs/Z"}]},
            "Z": {
                "anyOf": [
                    {"$ref": "#/$defs/Y"},
                    {"type": "object", "properties": {"a": {"type": "string"}}},
                ]
            },
        },
        "properties": {
            "first": {"anyOf": [{"$ref": "#/$defs/Z"}]},
            "target": {
                "anyOf": [
                    {"$ref": "#/$defs/Y"},
                    {"type": "object", "properties": {"b": {"type": "string"}}},
                ]
            },
        },
        "required": ["first", "target"],
    }
    assert ("properties.target", "anyOf") in [
        (u.path, u.keyword) for u in to_strict_json_schema(cyclic).unsupported
    ]

    with_siblings = {
        "type": "object",
        "$defs": {"Base": {"description": "base"}},
        "properties": {
            "target": {
                "anyOf": [
                    {
                        "$ref": "#/$defs/Base",
                        "type": "array",
                        "items": {"type": "string"},
                    },
                    {"type": "array", "items": {"type": "number"}},
                ]
            }
        },
        "required": ["target"],
    }
    assert ("properties.target", "anyOf") in [
        (u.path, u.keyword) for u in to_strict_json_schema(with_siblings).unsupported
    ]

    draft7 = {
        "$schema": "http://json-schema.org/draft-07/schema#",
        "type": "object",
        "definitions": {"S": {"type": "string"}, "Open": {}},
        "properties": {
            "v": {
                "anyOf": [
                    {
                        "$ref": "#/definitions/S",
                        "type": "object",
                        "properties": {"a": {"type": "string"}},
                    },
                    {"type": "object", "properties": {"b": {"type": "string"}}},
                ]
            },
            "open": {
                "anyOf": [
                    {"$ref": "#/definitions/Open", "type": "string"},
                    {"type": "object", "properties": {"b": {"type": "string"}}},
                ]
            },
        },
        "required": ["v", "open"],
    }
    assert [(u.path, u.keyword) for u in to_strict_json_schema(draft7).unsupported] == [
        ("properties.v.anyOf[0]", "$ref")
    ]
    assert omit_null_tool_arguments(
        {"v": {"b": None}, "open": {"b": None}}, draft7
    ) == {
        "v": {},
        "open": {"b": None},
    }


def test_null_omission_skips_ref_const_enum_and_nested_union_branches():
    schema = {
        "type": "object",
        "$defs": {
            "S": {"type": "string"},
            "A": {"anyOf": [{"type": "string"}, {"type": "number"}]},
        },
        "properties": {
            "payload": {
                "anyOf": [
                    {"type": "object", "properties": {"x": {"type": "string"}}},
                    {"$ref": "#/$defs/S"},
                    {"$ref": "#/$defs/A"},
                    {"const": "none"},
                    {"enum": ["a", "b"]},
                    {"allOf": [{"type": "boolean"}]},
                ]
            },
            "arr": {
                "anyOf": [
                    {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {"y": {"type": "string"}},
                        },
                    },
                    {"const": "none"},
                    {"type": ["string", "null"]},
                ]
            },
        },
        "required": ["payload", "arr"],
    }
    assert omit_null_tool_arguments(
        {"payload": {"x": None}, "arr": [{"y": None}]}, schema
    ) == {"payload": {}, "arr": [{}]}


def test_null_omission_skips_union_branches_excluding_object_kind(monkeypatch):
    schema = {
        "anyOf": [
            False,
            {"type": ["string", "null"]},
        ]
    }
    assert omit_null_tool_arguments({"value": None}, schema) == {"value": None}
    assert omit_null_tool_arguments(
        {"value": None},
        {"anyOf": [True, {"properties": {"value": {"type": "string"}}}]},
    ) == {"value": None}
    assert (
        len(
            to_strict_json_schema(
                {
                    "$schema": "http://json-schema.org/draft-07/schema#",
                    "type": "object",
                    "properties": {
                        "a": {
                            "anyOf": [
                                {"$ref": "#/definitions/Missing"},
                                True,
                                {"anyOf": [True]},
                            ]
                        }
                    },
                    "required": ["a"],
                }
            ).unsupported
        )
        >= 1
    )
    assert (
        len(
            to_strict_json_schema(
                {
                    "type": "object",
                    "properties": {
                        "a": {
                            "anyOf": [{"$ref": "#/$defs/Missing"}, {"type": "string"}]
                        }
                    },
                    "required": ["a"],
                }
            ).unsupported
        )
        == 1
    )
    monkeypatch.setattr(strict_schema, "MAX_NULL_CHECK_NODES", 0)
    assert (
        strict_schema._excludes_structured_kind({"type": "string"}, "properties", {})
        is False
    )
