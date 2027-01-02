"""Reject keywords whose value cannot mean anything, before a document is read."""

from __future__ import annotations

import math
import typing as t

from composio.exceptions import InvalidSchemaError
from composio.utils import schema_contract_constants as contract
from composio.utils.schema_positions import SchemaDraft, keyword_is_active


class InvalidKeywordError(InvalidSchemaError):
    """An active keyword or schema position has the wrong value shape."""

    code = "invalid-keyword"


class InvalidSchemaMapError(InvalidSchemaError):
    code = "invalid-schema-map"


def _is_number(value: t.Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _is_count(value: t.Any) -> bool:
    return _is_number(value) and value >= 0 and value == math.floor(value)


def _is_string_array(value: t.Any) -> bool:
    return isinstance(value, list) and all(isinstance(item, str) for item in value)


def _is_string_array_map(value: t.Any) -> bool:
    return isinstance(value, dict) and all(map(_is_string_array, value.values()))


_SHAPES: t.Mapping[str, t.Tuple[str, t.Callable[[t.Any], bool]]] = {
    "array": ("an array", lambda value: isinstance(value, list)),
    "booleanOrStringArray": (
        "a boolean or an array of strings",
        lambda value: isinstance(value, bool) or _is_string_array(value),
    ),
    "boolean": ("a boolean", lambda value: isinstance(value, bool)),
    "count": ("a non-negative integer", _is_count),
    "number": ("a number", _is_number),
    "numberOrBoolean": (
        "a number or a boolean",
        lambda value: isinstance(value, (bool, int, float)),
    ),
    "positiveNumber": (
        "a positive number",
        lambda value: _is_number(value) and value > 0,
    ),
    "string": ("a string", lambda value: isinstance(value, str)),
    "stringArrayMap": ("an object of string arrays", _is_string_array_map),
    "stringOrStringArray": (
        "a string or an array of strings",
        lambda value: isinstance(value, str) or _is_string_array(value),
    ),
}
_KEYWORD_SHAPES = {
    keyword: _SHAPES[shape]
    for shape, keywords in contract.KEYWORD_VALUE_SHAPES.items()
    for keyword in keywords
}


def check_schema_position(value: t.Any, name: str) -> None:
    """Reject anything but a schema where the document needs one."""
    if not isinstance(value, (bool, dict)):
        raise InvalidKeywordError(
            f"Invalid JSON Schema {name}: expected an object or a boolean."
        )


def check_schema_shape(schema: t.Dict[str, t.Any], draft: SchemaDraft) -> None:
    """Reject a known keyword whose value has the wrong shape."""
    for keyword in (
        contract.SCHEMA_MAP_KEYWORDS | contract.SCHEMA_OR_STRING_ARRAY_MAP_KEYWORDS
    ):
        if keyword not in schema or not keyword_is_active(keyword, draft):
            continue
        entries = schema[keyword]
        if not isinstance(entries, dict):
            raise InvalidSchemaMapError(
                f"Invalid JSON Schema {keyword}: expected an object."
            )
        if keyword in contract.SCHEMA_OR_STRING_ARRAY_MAP_KEYWORDS and any(
            isinstance(child, list) and not _is_string_array(child)
            for child in entries.values()
        ):
            raise InvalidKeywordError(
                f"Invalid JSON Schema {keyword}: expected arrays of strings."
            )
    for keyword in _KEYWORD_SHAPES.keys() & schema.keys():
        expected, accepts = _KEYWORD_SHAPES[keyword]
        if keyword_is_active(keyword, draft) and not accepts(schema[keyword]):
            raise InvalidKeywordError(
                f"Invalid JSON Schema {keyword}: expected {expected}."
            )
