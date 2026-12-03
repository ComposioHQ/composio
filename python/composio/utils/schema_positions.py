"""Classify JSON Schema children without interpreting instance data as schemas."""

from __future__ import annotations

import json
import math
import typing as t

from composio.exceptions import InvalidSchemaError
from composio.utils import schema_contract_constants as contract

SchemaPosition = t.Literal[
    "schema", "schema-map", "schema-array", "dependencies-map", "value"
]

SCHEMA_MAP_KEYWORDS = contract.SCHEMA_MAP_KEYWORDS
SCHEMA_ARRAY_KEYWORDS = contract.SCHEMA_ARRAY_KEYWORDS
SCHEMA_VALUE_KEYWORDS = contract.SCHEMA_VALUE_KEYWORDS
ANNOTATION_KEYWORDS = contract.ANNOTATION_KEYWORDS
LITERAL_DATA_KEYWORDS = contract.LITERAL_DATA_KEYWORDS
UNSUPPORTED_SCHEMA_KEYWORDS = contract.UNSUPPORTED_KEYWORDS
SCHEMA_OR_SCHEMA_ARRAY_KEYWORDS = contract.SCHEMA_OR_SCHEMA_ARRAY_KEYWORDS
SCHEMA_OR_STRING_ARRAY_MAP_KEYWORDS = contract.SCHEMA_OR_STRING_ARRAY_MAP_KEYWORDS
DRAFT_7_INACTIVE_KEYWORDS = contract.INACTIVE_KEYWORDS["draft-07"]


class UnsupportedDialectError(InvalidSchemaError):
    """``$schema`` names a dialect outside contract section 1."""

    code = "unsupported-dialect"

    def __init__(self, dialect: t.Any) -> None:
        self.dialect = dialect
        supported = contract.SUPPORTED_DIALECT_URIS
        super().__init__(
            f"Unsupported JSON Schema dialect {json.dumps(dialect, default=repr)} "
            f"in $schema. Declare $schema as {supported['draft-07'][0]} or "
            f"{supported['2020-12'][0]}, or omit it to use draft-07."
        )


def _require_object(schema: dict, keyword: str) -> None:
    if keyword in schema and not isinstance(schema[keyword], dict):
        raise InvalidSchemaError(f"Invalid JSON Schema {keyword}: expected an object.")


def check_supported_schema_keywords(schema: dict, draft: SchemaDraft) -> None:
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
    _require_object(schema, "properties")
    _require_object(schema, "patternProperties")
    for keyword in ("dependencies", "dependentSchemas"):
        if keyword_is_active(keyword, draft):
            _require_object(schema, keyword)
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


SchemaDraft = t.Literal["7", "2020-12"]
_DRAFT_OF_DIALECT: t.Mapping[str, SchemaDraft] = {"draft-07": "7", "2020-12": "2020-12"}
_DIALECT_OF_URI = {
    uri: dialect
    for dialect, uris in contract.SUPPORTED_DIALECT_URIS.items()
    for uri in uris
}
_INACTIVE: t.Mapping[SchemaDraft, t.FrozenSet[str]] = {
    "7": DRAFT_7_INACTIVE_KEYWORDS,
    "2020-12": contract.INACTIVE_KEYWORDS["2020-12"],
}


def _supported_dialect(schema: t.Any) -> t.Optional[str]:
    declared = schema.get("$schema") if isinstance(schema, dict) else None
    return _DIALECT_OF_URI.get(declared) if isinstance(declared, str) else None


def declared_dialect(declared: t.Any) -> str:
    """The supported dialect a ``$schema`` value names, by exact URI match."""
    dialect = _DIALECT_OF_URI.get(declared) if isinstance(declared, str) else None
    if dialect is None:
        raise UnsupportedDialectError(declared)
    return dialect


def json_schema_draft(schema: t.Any, inherited: SchemaDraft = "7") -> SchemaDraft:
    """The vocabulary a schema node selects.

    Total: an unsupported ``$schema`` reads as the inherited vocabulary here;
    ``prepare_json_schema_object_policy`` rejects it during construction.
    """
    dialect = _supported_dialect(schema)
    return inherited if dialect is None else _DRAFT_OF_DIALECT[dialect]


def ignores_ref_siblings(schema: t.Any) -> bool:
    """Whether the document rooted at ``schema`` ignores keywords beside ``$ref``.

    Declared Draft 7 ignores them; unversioned and Draft 2020-12 documents
    apply them conjunctively.
    """
    dialect = _supported_dialect(schema) or "unversioned"
    return contract.DIALECT_REFERENCE_SIBLINGS[dialect] == "ignored"


def keyword_is_active(keyword: str, draft: SchemaDraft) -> bool:
    return keyword not in _INACTIVE[draft]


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
            raise InvalidSchemaError("JSON Schema must contain finite JSON numbers.")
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
