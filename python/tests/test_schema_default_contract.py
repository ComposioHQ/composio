"""Default profiles through the SDK's public model and annotation boundaries."""

import copy
import typing as t

import pytest
from composio.exceptions import InvalidSchemaError, JSONSchemaRefResolutionError
from composio.utils.schema_converter import json_schema_to_pydantic_type
from composio.utils.schema_extensions import suppress_schema_defaults
from composio.utils.shared import (
    json_schema_from_pydantic_type,
    json_schema_to_model,
    validate_and_serialize_tool_arguments,
)
from pydantic import TypeAdapter, ValidationError

from tests.fixtures.json_schema_conversion_corpus import load_default_mode_cases


def _validated_payload(adapter, value):
    """What a caller would send: validated input, without unset optional fields."""
    return adapter.dump_python(
        adapter.validate_python(value), by_alias=True, exclude_unset=True
    )


def _boundary(source, entry_point, profile="preserve"):
    if entry_point == "model":
        model = json_schema_to_model(source, skip_default=profile == "suppress")
        return (
            lambda value: validate_and_serialize_tool_arguments(model, value),
            model.model_json_schema(),
        )
    effective = suppress_schema_defaults(source) if profile == "suppress" else source
    annotation = json_schema_to_pydantic_type(effective)
    adapter = TypeAdapter(annotation)
    return (
        lambda value: _validated_payload(adapter, value),
        json_schema_from_pydantic_type(annotation),
    )


def _pointer(document: t.Any, pointer: str) -> t.Any:
    node = document
    for segment in pointer.removeprefix("/").split("/"):
        key = segment.replace("~1", "/").replace("~0", "~")
        node = node[int(key)] if isinstance(node, list) else node[key]
    return node


@pytest.mark.parametrize("entry_point", ["model", "type_adapter"])
@pytest.mark.parametrize("profile", ["preserve", "suppress"])
@pytest.mark.parametrize("case", load_default_mode_cases(), ids=lambda case: case.id)
def test_both_core_entrypoints_obey_every_canonical_default_profile(
    case, profile, entry_point
):
    source = copy.deepcopy(case.schema_)
    original = copy.deepcopy(source)
    if profile in case.construction_errors:
        reason = case.construction_errors[profile]
        pattern = (
            "(?i)(?:unresolved|cannot resolve).*reference"
            if reason == "unresolved-reference"
            else "(?i)default"
        )
        with pytest.raises((ValueError, TypeError), match=pattern):
            _boundary(source, entry_point, profile)
        assert source == original
        return

    validate, declaration = _boundary(source, entry_point, profile)
    assert declaration.get("required", []) == source.get("required", [])
    for pointer in case.default_paths:
        if profile == "preserve":
            assert _pointer(declaration, pointer) == _pointer(source, pointer)
        else:
            with pytest.raises((KeyError, IndexError)):
                _pointer(declaration, pointer)

    for instance in case.instances:
        supplied = copy.deepcopy(instance.input)
        original_input = copy.deepcopy(supplied)
        if instance.accepted:
            assert validate(supplied) == instance.outputs[profile]
        else:
            with pytest.raises((ValidationError, ValueError)):
                validate(supplied)
        assert supplied == original_input
        assert source == original


@pytest.mark.parametrize("entry_point", ["model", "type_adapter"])
def test_materialized_container_defaults_are_fresh_for_each_validation(entry_point):
    source = {
        "type": "object",
        "properties": {
            "config": {
                "type": "object",
                "default": {"flags": [True]},
                "properties": {
                    "flags": {"type": "array", "items": {"type": "boolean"}}
                },
            }
        },
    }
    original = copy.deepcopy(source)
    validate, declaration = _boundary(source, entry_point)
    first = validate({})
    first["config"]["flags"].append(False)
    assert validate({}) == {"config": {"flags": [True]}}
    assert declaration["properties"]["config"]["default"] == {"flags": [True]}
    assert source == original


@pytest.mark.parametrize("entry_point", ["model", "type_adapter"])
@pytest.mark.parametrize(
    ("left", "right"),
    [
        (True, 1),
        ({"flag": True}, {"flag": 1}),
        ([True], [1]),
        ([1], [1, 2]),
        ({"a": 1}, {"b": 1}),
    ],
)
def test_conjoined_defaults_use_json_equality_instead_of_python_numeric_equality(
    entry_point, left, right
):
    source = {
        "type": "object",
        "allOf": [
            {"properties": {"value": {"default": left}}},
            {"properties": {"value": {"default": right}}},
        ],
    }
    original = copy.deepcopy(source)
    with pytest.raises((ValueError, TypeError), match="(?i)conflicting.*default"):
        _boundary(source, entry_point)
    validate, _ = _boundary(source, entry_point, "suppress")
    assert validate({}) == {}
    assert source == original


@pytest.mark.parametrize("entry_point", ["model", "type_adapter"])
def test_conjoined_defaults_at_the_same_node_conflict(entry_point):
    source = {
        "type": "object",
        "properties": {
            "count": {
                "type": "integer",
                "allOf": [{"default": 1}, {"default": 2}],
            }
        },
    }
    with pytest.raises((ValueError, TypeError), match="(?i)conflicting.*default"):
        _boundary(source, entry_point)
    validate, _ = _boundary(source, entry_point, "suppress")
    assert validate({"count": 3}) == {"count": 3}


@pytest.mark.parametrize("entry_point", ["model", "type_adapter"])
@pytest.mark.parametrize(
    ("dialect", "keyword"),
    [
        ("http://json-schema.org/draft-07/schema#", "dependencies"),
        ("https://json-schema.org/draft/2020-12/schema", "dependentSchemas"),
    ],
)
def test_malformed_active_dependency_map_fails_before_materializing_defaults(
    entry_point, dialect, keyword
):
    source = {
        "$schema": dialect,
        "type": "object",
        "properties": {"row": {"type": "object", "default": {}, keyword: []}},
    }
    with pytest.raises(InvalidSchemaError, match=rf"{keyword}: expected an object"):
        _boundary(source, entry_point)


def test_inactive_dependency_map_leaves_draft7_defaults_unchanged():
    source = {
        "$schema": "http://json-schema.org/draft-07/schema#",
        "type": "object",
        "properties": {
            "row": {"type": "object", "default": {}, "dependentSchemas": []}
        },
    }
    validate, _ = _boundary(source, "model")
    assert validate({}) == {"row": {}}


@pytest.mark.parametrize(
    ("outer", "inner", "keyword"),
    [
        (
            "http://json-schema.org/draft-07/schema#",
            "https://json-schema.org/draft/2020-12/schema",
            "dependentSchemas",
        ),
        (
            "https://json-schema.org/draft/2020-12/schema",
            "http://json-schema.org/draft-07/schema#",
            "dependencies",
        ),
    ],
)
def test_malformed_dependency_map_in_unused_definition_is_inert(outer, inner, keyword):
    source = {
        "$schema": outer,
        "type": "object",
        "properties": {"label": {"type": "string", "default": "example"}},
        "$defs": {
            "Unused": {"$schema": inner, "type": "object", "default": {}, keyword: []}
        },
    }
    validate, declaration = _boundary(source, "model")
    assert validate({}) == {"label": "example"}
    assert declaration["$defs"]["Unused"] == source["$defs"]["Unused"]


def test_draft7_ignored_reference_sibling_dependency_map_is_inert():
    source = {
        "$schema": "http://json-schema.org/draft-07/schema#",
        "type": "object",
        "$defs": {"Row": {"type": "object", "default": {}}},
        "properties": {"row": {"$ref": "#/$defs/Row", "dependencies": []}},
    }
    validate, _ = _boundary(source, "model")
    assert validate({}) == {"row": {}}


@pytest.mark.parametrize("entry_point", ["model", "type_adapter"])
def test_explicit_draft7_defaults_follow_target_and_ignore_reference_siblings(
    entry_point,
):
    source = {
        "$schema": "http://json-schema.org/draft-07/schema#",
        "type": "object",
        "properties": {"n": {"$ref": "#/$defs/N", "default": "ignored"}},
        "$defs": {"N": {"type": "integer", "default": 3}},
    }
    original = copy.deepcopy(source)
    validate, declaration = _boundary(source, entry_point)
    assert validate({}) == {"n": 3}
    assert validate({"n": 4}) == {"n": 4}
    assert declaration["properties"]["n"]["default"] == "ignored"
    assert source == original


@pytest.mark.parametrize("entry_point", ["model", "type_adapter"])
def test_boolean_conjunctions_and_defaultless_fields_do_not_block_other_defaults(
    entry_point,
):
    source = {
        "type": "object",
        "allOf": [True],
        "properties": {"value": {"default": 3}, "ignored": True},
    }
    validate, _ = _boundary(source, entry_point)
    assert validate({}) == {"value": 3}
    assert validate({"ignored": False}) == {"value": 3, "ignored": False}


@pytest.mark.parametrize("entry_point", ["model", "type_adapter"])
def test_disjoint_dynamic_keys_materialize_only_their_matching_schema_defaults(
    entry_point,
):
    source = {
        "type": "object",
        "patternProperties": {
            "^p_": {"type": "object", "properties": {"matched": {"default": True}}}
        },
        "additionalProperties": {
            "type": "object",
            "properties": {"extra": {"default": 2}},
        },
    }
    validate, _ = _boundary(source, entry_point)
    supplied = {"p_value": {}, "other": {}}
    assert validate(supplied) == {"p_value": {"matched": True}, "other": {"extra": 2}}
    assert supplied == {"p_value": {}, "other": {}}


@pytest.mark.parametrize("entry_point", ["model", "type_adapter"])
def test_ancestor_guard_restores_input_when_an_inserted_default_changes_a_later_condition(
    entry_point,
):
    source = {
        "type": "object",
        "allOf": [
            {"properties": {"flag": {"type": "boolean", "default": True}}},
            {
                "if": {"required": ["flag"], "properties": {"flag": {"const": True}}},
                "then": {"required": ["must"], "properties": {"must": {"default": 7}}},
            },
        ],
    }
    validate, _ = _boundary(source, entry_point)
    assert validate({}) == {}
    assert validate({"flag": True, "must": 4}) == {"flag": True, "must": 4}


@pytest.mark.parametrize("entry_point", ["model", "type_adapter"])
@pytest.mark.parametrize("limit", ["MAX_NODE_DEPTH", "MAX_DEREFERENCED_NODES"])
def test_public_construction_bounds_default_container_expansion(
    monkeypatch, entry_point, limit
):
    monkeypatch.setattr(f"composio.utils.schema_defaults.{limit}", 2)
    source = {
        "type": "object",
        "properties": {"config": {"default": {"flags": [True, False]}}},
    }
    original = copy.deepcopy(source)
    with pytest.raises((ValueError, TypeError), match="default expansion.*budget"):
        _boundary(source, entry_point)
    validate, _ = _boundary(source, entry_point, "suppress")
    assert validate({}) == {}
    assert source == original


@pytest.mark.parametrize("entry_point", ["model", "type_adapter"])
def test_physically_cyclic_default_data_fails_at_construction(entry_point):
    cyclic = []
    cyclic.append(cyclic)
    source = {"type": "object", "properties": {"value": {"default": cyclic}}}
    with pytest.raises(
        JSONSchemaRefResolutionError,
        match=r"object policy (?:nesting )?exceeds safety cap",
    ):
        _boundary(source, entry_point)
    assert source["properties"]["value"]["default"] is cyclic
    assert cyclic[0] is cyclic


@pytest.mark.parametrize("entry_point", ["model", "type_adapter"])
def test_explicit_draft7_references_in_conjunctions_ignore_sibling_default_plans(
    entry_point,
):
    source = {
        "$schema": "http://json-schema.org/draft-07/schema#",
        "type": "object",
        "allOf": [{"$ref": "#/$defs/Defaults", "properties": {"n": {"default": 4}}}],
        "$defs": {
            "Defaults": {
                "type": "object",
                "properties": {"n": {"type": "integer", "default": 3}},
            }
        },
    }
    validate, _ = _boundary(source, entry_point)
    assert validate({}) == {"n": 3}


def test_defaultless_shared_resource_nodes_keep_root_context_without_expansion():
    shared = {"type": "integer"}
    root = {"$defs": {"First": shared, "Second": shared}}
    original = copy.deepcopy(root)
    annotation = json_schema_to_pydantic_type(
        {"$ref": "#/$defs/First"}, root_schema=root
    )
    adapter = TypeAdapter(annotation)
    assert adapter.validate_python(3) == 3
    with pytest.raises(ValidationError):
        adapter.validate_python("3")
    assert root == original
    assert root["$defs"]["First"] is root["$defs"]["Second"]


def test_scoped_legacy_reference_conjunctions_use_the_full_default_document():
    root = {
        "$schema": "http://json-schema.org/draft-07/schema#",
        "$defs": {
            "A": {"type": "object", "allOf": [{"$ref": "#/$defs/B"}]},
            "B": {"type": "object", "properties": {"n": {"default": 3}}},
        },
    }
    original = copy.deepcopy(root)
    annotation = json_schema_to_pydantic_type(
        {"$schema": root["$schema"], "$ref": "#/$defs/A"}, root_schema=root
    )
    adapter = TypeAdapter(annotation)
    assert _validated_payload(adapter, {}) == {"n": 3}
    assert root == original


@pytest.mark.parametrize("entry_point", ["model", "type_adapter"])
@pytest.mark.parametrize(
    ("limit", "bound"), [("MAX_NODE_DEPTH", 2), ("MAX_DEREFERENCED_NODES", 4)]
)
def test_runtime_default_budget_falls_back_to_valid_original_arguments(
    monkeypatch, entry_point, limit, bound
):
    source = {
        "type": "object",
        "properties": {
            "rows": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {"value": {"type": "integer"}},
                },
            },
            "n": {"type": "integer", "default": 3},
        },
    }
    original = copy.deepcopy(source)
    validate, declaration = _boundary(source, entry_point)
    assert validate({"rows": []}) == {"rows": [], "n": 3}
    monkeypatch.setattr(f"composio.utils.schema_defaults.{limit}", bound)
    supplied = {"rows": [{"value": index} for index in range(8)]}
    before = copy.deepcopy(supplied)
    assert validate(supplied) == before
    assert supplied == before
    assert source == original
    assert declaration["properties"]["n"]["default"] == 3
    with pytest.raises((ValidationError, ValueError)):
        validate({"rows": [{"value": "invalid"}]})


def _item_default(value, name="n"):
    return {
        "type": "object",
        "properties": {name: {"default": value}},
        "additionalProperties": True,
    }


@pytest.mark.parametrize("entry_point", ["model", "type_adapter"])
@pytest.mark.parametrize("modern", [False, True])
@pytest.mark.parametrize("reverse", [False, True])
def test_disjoint_tuple_prefix_and_tail_defaults_can_differ(
    entry_point, modern, reverse
):
    prefix = "prefixItems" if modern else "items"
    tail = "items" if modern else "additionalItems"
    branches = [
        {prefix: [_item_default(1)], tail: True},
        {prefix: [True], tail: _item_default(2)},
    ]
    if reverse:
        branches.reverse()
    source = {
        "type": "object",
        "properties": {"rows": {"type": "array", "allOf": branches}},
    }
    if modern:
        source["$schema"] = "https://json-schema.org/draft/2020-12/schema"
    original = copy.deepcopy(source)
    validate, _ = _boundary(source, entry_point)
    assert validate({"rows": [{}, {}]}) == {"rows": [{"n": 1}, {"n": 2}]}
    assert source == original


@pytest.mark.parametrize("entry_point", ["model", "type_adapter"])
@pytest.mark.parametrize(
    ("branches", "supplied", "expected"),
    [
        ([{"items": _item_default(1)}, {"items": _item_default(1)}], {}, {"n": 1}),
        (
            [{"items": _item_default(1)}, {"items": _item_default(2, "m")}],
            {},
            {"n": 1, "m": 2},
        ),
        (
            [
                {"items": _item_default(1)},
                {
                    "items": {
                        "properties": {"cfg": _item_default(2, "nested")},
                        "additionalProperties": True,
                    }
                },
            ],
            {"cfg": {}},
            {"cfg": {"nested": 2}, "n": 1},
        ),
    ],
)
def test_compatible_array_defaults_share_equal_paths_or_keep_distinct_paths(
    entry_point, branches, supplied, expected
):
    source = {
        "type": "object",
        "properties": {"rows": {"type": "array", "allOf": branches}},
    }
    validate, _ = _boundary(source, entry_point)
    assert validate({"rows": [supplied]}) == {"rows": [expected]}


@pytest.mark.parametrize("entry_point", ["model", "type_adapter"])
@pytest.mark.parametrize(
    "branches",
    [
        [{"items": _item_default(1)}, {"prefixItems": [_item_default(2)]}],
        [
            {"prefixItems": [True], "items": _item_default(1)},
            {"prefixItems": [True, _item_default(2)]},
        ],
        [
            {"prefixItems": [True], "items": _item_default(1)},
            {"prefixItems": [True, True], "items": _item_default(2)},
        ],
        [
            {"items": {"type": "array", "items": _item_default(1)}},
            {"items": {"type": "array", "items": _item_default(2)}},
        ],
    ],
)
def test_overlapping_array_item_intervals_reject_conflicting_defaults(
    entry_point, branches
):
    source = {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "type": "object",
        "properties": {"rows": {"type": "array", "allOf": branches}},
    }
    original = copy.deepcopy(source)
    with pytest.raises((ValueError, TypeError), match="(?i)conflicting.*default"):
        _boundary(source, entry_point)
    validate, _ = _boundary(source, entry_point, "suppress")
    assert validate({"rows": []}) == {"rows": []}
    assert source == original


@pytest.mark.parametrize("entry_point", ["model", "type_adapter"])
def test_unused_reference_cycles_do_not_interfere_with_reachable_defaults(entry_point):
    source = {
        "type": "object",
        "properties": {"value": {"default": 3}},
        "$defs": {
            "A": {"$ref": "#/$defs/B"},
            "B": {"$ref": "#/$defs/A"},
            "Unused": {"properties": {"loop": {"$ref": "#/$defs/A"}}},
        },
    }
    original = copy.deepcopy(source)
    validate, _ = _boundary(source, entry_point)
    assert validate({}) == {"value": 3}
    assert source == original


@pytest.mark.parametrize("entry_point", ["model", "type_adapter"])
def test_array_default_overlap_comparisons_share_the_construction_budget(
    monkeypatch, entry_point
):
    source = {
        "type": "object",
        "properties": {
            "rows": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        f"field_{index}": {"default": index} for index in range(32)
                    },
                },
            }
        },
    }
    original = copy.deepcopy(source)
    monkeypatch.setattr("composio.utils.schema_defaults.MAX_DEREFERENCED_NODES", 96)
    with pytest.raises((ValueError, TypeError), match="default expansion.*budget"):
        _boundary(source, entry_point)
    validate, _ = _boundary(source, entry_point, "suppress")
    assert validate({"rows": [{}]}) == {"rows": [{}]}
    assert source == original
