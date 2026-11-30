"""Classify JSON Schema children without interpreting instance data as schemas."""

from __future__ import annotations

import typing as t
import math

from composio.exceptions import InvalidSchemaError

SchemaPosition = t.Literal[
    "schema", "schema-map", "schema-array", "dependencies-map", "value"
]

SCHEMA_MAP_KEYWORDS = frozenset(
    {"properties", "patternProperties", "$defs", "definitions", "dependentSchemas"}
)
SCHEMA_ARRAY_KEYWORDS = frozenset({"allOf", "anyOf", "oneOf", "prefixItems"})
SCHEMA_VALUE_KEYWORDS = frozenset(
    {
        "additionalItems",
        "additionalProperties",
        "contains",
        "contentSchema",
        "else",
        "if",
        "not",
        "propertyNames",
        "then",
        "unevaluatedItems",
        "unevaluatedProperties",
    }
)
ANNOTATION_KEYWORDS = frozenset(
    {
        "$comment",
        "default",
        "deprecated",
        "description",
        "examples",
        "readOnly",
        "title",
        "writeOnly",
    }
)
UNSUPPORTED_SCHEMA_KEYWORDS = frozenset({"$dynamicRef", "$dynamicAnchor"})


def check_supported_schema_keywords(schema: dict) -> None:
    unsupported = UNSUPPORTED_SCHEMA_KEYWORDS.intersection(schema)
    if unsupported:
        raise InvalidSchemaError(
            f"Unsupported JSON Schema keyword {sorted(unsupported)[0]!r}"
        )
    for keyword in ("allOf", "anyOf", "oneOf"):
        if keyword in schema and (
            not isinstance(schema[keyword], list) or not schema[keyword]
        ):
            raise InvalidSchemaError(
                f"Invalid JSON Schema {keyword}: expected a nonempty array."
            )
    if "multipleOf" in schema:
        multiple = schema["multipleOf"]
        if (
            not isinstance(multiple, (int, float))
            or isinstance(multiple, bool)
            or multiple <= 0
            or (isinstance(multiple, float) and not math.isfinite(multiple))
        ):
            raise InvalidSchemaError(
                "Invalid JSON Schema multipleOf: expected a positive number."
            )


def child_schema_position(
    position: SchemaPosition, key: str, value: t.Any
) -> SchemaPosition:
    if position == "schema-map":
        return "schema"
    if position == "dependencies-map":
        return "value" if isinstance(value, list) else "schema"
    if position != "schema":
        return "value"
    if key in SCHEMA_MAP_KEYWORDS:
        return "schema-map"
    if key in SCHEMA_ARRAY_KEYWORDS:
        return "schema-array"
    if key == "dependencies":
        return "dependencies-map"
    if key == "items":
        return "schema-array" if isinstance(value, list) else "schema"
    if key in SCHEMA_VALUE_KEYWORDS:
        return "schema"
    return "value"


SchemaDraft = t.Literal["7", "2019-09", "2020-12"]
_NEW_VOCABULARY = frozenset(
    {
        "dependentSchemas",
        "dependentRequired",
        "prefixItems",
        "unevaluatedItems",
        "unevaluatedProperties",
        "$recursiveRef",
        "$recursiveAnchor",
        "minContains",
        "maxContains",
    }
)


def json_schema_draft(schema: t.Any, inherited: SchemaDraft = "7") -> SchemaDraft:
    dialect = schema.get("$schema") if isinstance(schema, dict) else None
    if not isinstance(dialect, str):
        return inherited
    if "2020-12" in dialect:
        return "2020-12"
    if "2019-09" in dialect:
        return "2019-09"
    return "7"


def keyword_is_active(keyword: str, draft: SchemaDraft) -> bool:
    return not (
        keyword == "contentSchema"
        or (draft == "7" and keyword in _NEW_VOCABULARY)
        or (draft != "2020-12" and keyword == "prefixItems")
        or (draft == "2020-12" and keyword == "additionalItems")
    )


def dialect_child_position(
    position: SchemaPosition, key: str, value: t.Any, draft: SchemaDraft
) -> SchemaPosition:
    if position == "schema" and not keyword_is_active(key, draft):
        return "value"
    return child_schema_position(position, key, value)


def assert_finite_schema_numbers(schema: t.Any) -> None:
    """A schema document, including annotations, must contain JSON numbers."""
    pending = [schema]
    seen: set[int] = set()
    while pending:
        value = pending.pop()
        if isinstance(value, float) and not math.isfinite(value):
            raise TypeError("JSON Schema must contain finite JSON numbers.")
        if isinstance(value, (dict, list)) and id(value) not in seen:
            seen.add(id(value))
            pending.extend(value.values() if isinstance(value, dict) else value)


def json_values_equal(left: t.Any, right: t.Any) -> bool:
    """Compare JSON values without treating booleans as numbers."""
    if isinstance(left, bool) or isinstance(right, bool):
        return type(left) is type(right) and left == right

    if isinstance(left, list) and isinstance(right, list):
        return len(left) == len(right) and all(
            json_values_equal(left_item, right_item)
            for left_item, right_item in zip(left, right)
        )

    if isinstance(left, dict) and isinstance(right, dict):
        return left.keys() == right.keys() and all(
            json_values_equal(left[key], right[key]) for key in left
        )

    return bool(left == right)
