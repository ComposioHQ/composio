"""Translate Composio/OpenAPI schema extensions into explicit assertions."""

from __future__ import annotations

import typing as t
from urllib.parse import quote, unquote, urldefrag, urljoin

from composio.exceptions import JSONSchemaRefResolutionError
from composio.utils.json_schema import (
    MAX_DEREFERENCED_NODES,
    MAX_NODE_DEPTH,
    decode_pointer_segment,
)
from composio.utils.schema_positions import (
    LITERAL_DATA_KEYWORDS,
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
    resource_ids: dict[tuple[str, ...], str] = {}
    visits = 0

    def numeric(value: t.Any) -> bool:
        return isinstance(value, (int, float)) and not isinstance(value, bool)

    def walk(
        value: t.Any,
        position: SchemaPosition,
        path: tuple[str, ...],
        draft: SchemaDraft = "7",
        literal: bool = False,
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
                )
                for index, child in enumerate(value)
            ]
        if not isinstance(value, dict):
            return value
        if position == "schema":
            draft = json_schema_draft(value, draft)
        result = {
            key: walk(
                child,
                "value"
                if position == "schema"
                and ignores_ref_siblings
                and isinstance(value.get("$ref"), str)
                else dialect_child_position(position, key, child, draft),
                (*path, key),
                draft,
                literal or (position == "schema" and key in LITERAL_DATA_KEYWORDS),
            )
            for key, child in value.items()
        }
        if position != "schema":
            return result
        if ignores_ref_siblings and isinstance(result.get("$ref"), str):
            origins[id(result)] = path
            # An identifier Draft 7 ignores here would still rebase the reference in
            # most readers. The root's identifier names the document.
            if path:
                result.pop("$id", None)
                result.pop("id", None)
            if isinstance(result.get("$id"), str):
                resource_ids[path] = result["$id"]
            return result
        # Older drafts mark a property itself with ``required: true``, which asserts
        # nothing here.
        if not isinstance(result.get("required"), list):
            result.pop("required", None)
        # Draft 2020-12 moved tuples to ``prefixItems``; the older spelling asserts
        # nothing.
        if draft == "2020-12" and isinstance(result.get("items"), list):
            result.pop("items")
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
        encoding = result.get("contentEncoding")
        if (
            ("string" in kinds or "type" not in result)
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
        identifier = result.get("$id")
        if isinstance(identifier, str):
            resource_ids[path] = identifier
        return result

    effective = walk(schema, "schema", (), inherited_draft)

    # Each resource is addressed by its absolute URI: a nested `$id` and a
    # reference to it may be spelled relative to different bases.
    resource_uris: dict[tuple[str, ...], str] = {}
    for path in sorted(resource_ids, key=len):
        base = next(
            (
                resource_uris[path[:length]]
                for length in range(len(path) - 1, -1, -1)
                if path[:length] in resource_uris
            ),
            "",
        )
        identifier = resource_ids[path]
        uri, fragment = (
            (base, identifier[1:])
            if identifier.startswith("#")
            else urldefrag(urljoin(base, identifier))
        )
        # Like SchemaReferenceResolver, a fragment on the parent's URI names
        # an anchor and leaves the node inside its parent's resource.
        if not fragment or uri != base:
            resource_uris[path] = uri
    resources_by_uri = {uri: path for path, uri in resource_uris.items()}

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
            origin = origins.get(id(value))
            if origin is not None and origin in resource_uris:
                resource = origin
            reference = value.get("$ref")
            if isinstance(reference, str):
                uri, separator, fragment = reference.partition("#")
                base = (
                    resource
                    if not uri
                    else resources_by_uri.get(
                        urldefrag(urljoin(resource_uris.get(resource, ""), uri))[0]
                    )
                )
                if separator and base is not None and fragment.startswith("/"):
                    parts = tuple(
                        decode_pointer_segment(part)
                        for part in unquote(fragment[1:]).split("/")
                    )
                    target = relocate((*base, *parts))[len(relocate(base)) :]
                    value["$ref"] = (
                        uri
                        + "#/"
                        + "/".join(
                            quote(
                                part.replace("~", "~0").replace("/", "~1"),
                                safe="!$&'()*+,;=:@",
                            )
                            for part in target
                        )
                    )
        for key, child in value.items():
            rewrite(
                child,
                "value"
                if position == "schema"
                and ignores_ref_siblings
                and isinstance(value.get("$ref"), str)
                else dialect_child_position(position, key, child, draft),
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
