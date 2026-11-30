"""Translate Composio/OpenAPI schema extensions into explicit assertions."""

from __future__ import annotations

import re
import typing as t
from urllib.parse import unquote

from composio.exceptions import JSONSchemaRefResolutionError
from composio.utils.json_schema import MAX_DEREFERENCED_NODES, MAX_NODE_DEPTH
from composio.utils.schema_positions import (
    SchemaDraft,
    SchemaPosition,
    dialect_child_position,
    json_schema_draft,
)

BASE64_PATTERN = r"^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$"
_NULLABLE_OUTER = frozenset(
    {
        "description",
        "title",
        "default",
        "examples",
        "readOnly",
        "$schema",
        "$id",
        "id",
        "$defs",
        "definitions",
        "$anchor",
        "$recursiveAnchor",
    }
)


def normalize_schema_extensions(
    schema: t.Any,
    *,
    promoted_schema_ids: t.Optional[t.Set[int]] = None,
    inherited_draft: SchemaDraft = "7",
    ignores_ref_siblings: bool = False,
) -> t.Any:
    """Preserve literals and pointer locations while making extensions explicit."""
    wrapped: set[tuple[str, ...]] = set()
    origins: dict[int, tuple[str, ...]] = {}
    resources: dict[str, tuple[str, ...]] = {}
    visits = 0

    def numeric(value: t.Any) -> bool:
        return isinstance(value, (int, float)) and not isinstance(value, bool)

    def walk(
        value: t.Any,
        position: SchemaPosition,
        path: tuple[str, ...],
        draft: SchemaDraft = "7",
        literal: bool = False,
        ignores_ref_siblings: bool = False,
    ) -> t.Any:
        nonlocal visits
        if (
            position == "value"
            and not literal
            and promoted_schema_ids
            and id(value) in promoted_schema_ids
        ):
            position = "schema"
        if literal:
            return value
        visits += 1
        if len(path) >= MAX_NODE_DEPTH or visits > MAX_DEREFERENCED_NODES:
            raise JSONSchemaRefResolutionError(
                "JSON Schema extension normalization exceeds safety cap"
            )
        if isinstance(value, list):
            return [
                walk(
                    child,
                    "schema" if position == "schema-array" else "value",
                    (*path, str(index)),
                    draft,
                    literal,
                    ignores_ref_siblings,
                )
                for index, child in enumerate(value)
            ]
        if not isinstance(value, dict):
            return value
        if position == "schema":
            draft = json_schema_draft(value, draft)
            dialect = value.get("$schema")
            if isinstance(dialect, str):
                ignores_ref_siblings = bool(re.search(r"draft-0[467]", dialect))
        result = {
            key: walk(
                child,
                dialect_child_position(position, key, child, draft),
                (*path, key),
                draft,
                literal
                or (
                    position == "schema"
                    and key in {"const", "default", "enum", "example", "examples"}
                ),
                ignores_ref_siblings,
            )
            for key, child in value.items()
        }
        if position != "schema":
            return result
        if ignores_ref_siblings and isinstance(result.get("$ref"), str):
            dialect = result.get("$schema")
            if isinstance(dialect, str) and re.search(r"draft-0[46]", dialect):
                result["$schema"] = "http://json-schema.org/draft-07/schema#"
            origins[id(result)] = path
            if isinstance(result.get("$id"), str):
                resources[result["$id"]] = path
            return result
        if result.get("enum") == []:
            result.pop("enum")
            result["not"] = {}
        for keyword in (
            "minLength",
            "maxLength",
            "minItems",
            "maxItems",
            "minProperties",
            "maxProperties",
            "minContains",
            "maxContains",
        ):
            number = result.get(keyword)
            if isinstance(number, float) and number.is_integer():
                result[keyword] = int(number)
        kind = result.get("type")
        kinds = kind if isinstance(kind, list) else [kind]
        for alias, number, text, array in (
            ("min", "minimum", "minLength", "minItems"),
            ("max", "maximum", "maxLength", "maxItems"),
        ):
            for member in kinds:
                target_keyword = (
                    number
                    if member in ("number", "integer")
                    else text
                    if member == "string"
                    else array
                    if member == "array"
                    else None
                )
                if target_keyword and numeric(result.get(alias)):
                    result.setdefault(target_keyword, result[alias])
        if "number" in kinds and (
            result.get("format") == "int64" or result.get("multipleOf") == 1
        ):
            converted = [
                "integer" if member == "number" else member for member in kinds
            ]
            result["type"] = (
                list(dict.fromkeys(converted))
                if isinstance(kind, list)
                else converted[0]
            )
        for bound, exclusive in (
            ("minimum", "exclusiveMinimum"),
            ("maximum", "exclusiveMaximum"),
        ):
            if result.get(exclusive) is True and numeric(result.get(bound)):
                result[exclusive] = result.pop(bound)
            elif isinstance(result.get(exclusive), bool):
                result.pop(exclusive)
        dialect = result.get("$schema")
        if isinstance(dialect, str) and re.search(r"draft-0[46]", dialect):
            result["$schema"] = "http://json-schema.org/draft-07/schema#"
        encoding = result.get("contentEncoding")
        if (
            "string" in kinds
            and isinstance(encoding, str)
            and encoding.lower() == "base64"
        ):
            if "pattern" not in result:
                result["pattern"] = BASE64_PATTERN
            elif result["pattern"] != BASE64_PATTERN and not any(
                isinstance(branch, dict) and branch.get("pattern") == BASE64_PATTERN
                for branch in result.get("allOf", [])
            ):
                result["allOf"] = [
                    *result.get("allOf", []),
                    {"pattern": BASE64_PATTERN},
                ]
        if result.get("nullable") is True:
            result.pop("nullable")
            outer = {key: result.pop(key) for key in _NULLABLE_OUTER if key in result}
            result = {**outer, "anyOf": [result, {"type": "null"}]}
            wrapped.add(path)
        origins[id(result)] = path
        if isinstance(result.get("$id"), str):
            resources[result["$id"]] = path
        return result

    effective = walk(
        schema, "schema", (), inherited_draft, ignores_ref_siblings=ignores_ref_siblings
    )

    def relocate(parts: tuple[str, ...]) -> tuple[str, ...]:
        output = []
        for index, part in enumerate(parts):
            if parts[:index] in wrapped and part not in _NULLABLE_OUTER:
                output.extend(("anyOf", "0"))
            output.append(part)
        return tuple(output)

    def rewrite(
        value: t.Any,
        position: SchemaPosition,
        resource: tuple[str, ...],
        draft: SchemaDraft = "7",
    ) -> None:
        if isinstance(value, list):
            for child in value:
                rewrite(
                    child,
                    "schema" if position == "schema-array" else "value",
                    resource,
                    draft,
                )
            return
        if not isinstance(value, dict) or position == "value":
            return
        if position == "schema":
            draft = json_schema_draft(value, draft)
            if isinstance(value.get("$id"), str):
                resource = origins.get(id(value), resource)
            reference = value.get("$ref")
            if isinstance(reference, str):
                uri, separator, fragment = reference.partition("#")
                base = resource if not uri else resources.get(uri)
                if separator and base is not None and fragment.startswith("/"):
                    parts = tuple(
                        part.replace("~1", "/").replace("~0", "~")
                        for part in unquote(fragment[1:]).split("/")
                    )
                    target = relocate((*base, *parts))[len(relocate(base)) :]
                    value["$ref"] = (
                        uri
                        + "#/"
                        + "/".join(
                            part.replace("~", "~0").replace("/", "~1")
                            for part in target
                        )
                    )
        for key, child in value.items():
            rewrite(
                child,
                dialect_child_position(position, key, child, draft),
                resource,
                draft,
            )

    if wrapped:
        rewrite(effective, "schema", ())
    return effective


def suppress_schema_defaults(schema: t.Any) -> t.Any:
    """Suppress authored defaults recursively while preserving literal payloads."""

    def walk(
        value: t.Any, position: SchemaPosition = "schema", draft: SchemaDraft = "7"
    ) -> t.Any:
        if position == "value":
            return value
        if isinstance(value, list):
            return [
                walk(child, "schema" if position == "schema-array" else "value", draft)
                for child in value
            ]
        if not isinstance(value, dict):
            return value
        if position == "schema":
            draft = json_schema_draft(value, draft)
        return {
            key: walk(child, dialect_child_position(position, key, child, draft), draft)
            for key, child in value.items()
            if position != "schema" or key != "default"
        }

    return walk(schema)
