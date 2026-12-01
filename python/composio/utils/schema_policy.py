"""Apply Composio's object-key policy once at each argument location."""

from __future__ import annotations

import typing as t

from composio.exceptions import InvalidSchemaError, JSONSchemaRefResolutionError
from composio.utils.json_schema import (
    MAX_DEREFERENCED_NODES,
    MAX_NODE_DEPTH,
)
from composio.utils.schema_extensions import normalize_schema_extensions
from composio.utils.schema_patterns import assert_schema_patterns
from composio.utils.schema_positions import (
    ANNOTATION_KEYWORDS,
    SchemaDraft,
    SchemaPosition,
    assert_finite_schema_numbers,
    check_supported_schema_keywords,
    dialect_child_position,
    json_schema_draft,
    json_values_equal,
    keyword_is_active,
)
from composio.utils.schema_references import SchemaReferenceResolver

_COMPOSITIONS = frozenset({"allOf", "anyOf", "oneOf"})
_SAME_LOCATION = frozenset({"then", "else", "dependencies", "dependentSchemas"})
_PREDICATES = frozenset({"if", "not", "contains", "propertyNames"})


def _assert_supported_active_keywords(schema: dict, draft: SchemaDraft) -> None:
    check_supported_schema_keywords(schema)
    if (
        draft != "7"
        and "$recursiveRef" in schema
        and schema["$recursiveRef"] not in ("#", "")
    ):
        raise InvalidSchemaError(
            "Unsupported JSON Schema keyword $recursiveRef: only the local root is supported."
        )


def _reject_nonproductive_reference_cycles(
    schema: t.Any,
    resolver: SchemaReferenceResolver,
    draft: SchemaDraft = "7",
    conjoins_references: bool = True,
) -> t.Set[int]:
    """A reference cycle must move to a property or array element to terminate."""
    checked: t.Set[int] = set()
    visits = 0
    literal_targets: t.Set[int] = set()
    root_profile = (draft, conjoins_references)

    def group(
        node: t.Any,
        active: t.FrozenSet[int] = frozenset(),
        draft: SchemaDraft = draft,
        conjoins: bool = conjoins_references,
    ) -> None:
        nonlocal visits
        if not isinstance(node, dict):
            return
        draft = json_schema_draft(node, draft)
        dialect = node.get("$schema")
        if isinstance(dialect, str):
            conjoins = not any(
                version in dialect for version in ("draft-04", "draft-06", "draft-07")
            )
        if isinstance(node.get("$schema"), str) and (draft, conjoins) != root_profile:
            raise InvalidSchemaError(
                "Unsupported JSON Schema keyword '$schema': mixed resource dialects are not supported."
            )
        _assert_supported_active_keywords(node, draft)
        assert_schema_patterns(node)
        identity = id(node)
        if identity in active:
            raise InvalidSchemaError(
                "Unsupported JSON Schema reference cycle without input progress."
            )
        if identity in checked:
            return
        visits += 1
        if visits > MAX_DEREFERENCED_NODES or len(active) >= MAX_NODE_DEPTH:
            raise JSONSchemaRefResolutionError(
                "JSON Schema reference graph exceeds safety cap"
            )
        active = active | {identity}
        for keyword in ("$ref", "$recursiveRef"):
            reference = node.get(keyword)
            if keyword_is_active(keyword, draft) and isinstance(reference, str):
                target = resolver.resolve(reference, node)
                if (
                    isinstance(target, dict)
                    and not resolver.is_registered(target)
                    and id(target) not in literal_targets
                ):
                    literal_targets.add(id(target))
                    complex_target = any(
                        key
                        in {
                            "$ref",
                            "$recursiveRef",
                            "$dynamicRef",
                            "$dynamicAnchor",
                            "$id",
                            "id",
                            "$anchor",
                            "$schema",
                        }
                        or dialect_child_position("schema", key, child, draft)
                        != "value"
                        for key, child in target.items()
                    )
                    if complex_target or not json_values_equal(
                        prepare_json_schema_object_policy(target), target
                    ):
                        raise InvalidSchemaError(
                            "Unsupported JSON Schema reference into annotation data: target requires normalization."
                        )
                group(target, active, draft, conjoins)
        if not conjoins and isinstance(node.get("$ref"), str):
            checked.add(identity)
            return
        for keyword in _COMPOSITIONS:
            branches = node.get(keyword)
            if isinstance(branches, list):
                for branch in branches:
                    group(branch, active, draft, conjoins)
        for keyword in ("if", "not", "then", "else"):
            group(node.get(keyword), active, draft, conjoins)
        for keyword in ("dependencies", "dependentSchemas"):
            if not keyword_is_active(keyword, draft):
                continue
            branches = node.get(keyword)
            if isinstance(branches, dict):
                for branch in branches.values():
                    group(branch, active, draft, conjoins)
        checked.add(identity)
        # These assertions validate a distinct instance; recursive references
        # reached through them are productive and begin a new traversal group.
        for keyword in ("properties", "patternProperties"):
            children = node.get(keyword)
            if isinstance(children, dict):
                for child in children.values():
                    group(child, draft=draft, conjoins=conjoins)
        for keyword in (
            "items",
            "prefixItems",
            "additionalItems",
            "contains",
            "propertyNames",
            "additionalProperties",
            "unevaluatedItems",
            "unevaluatedProperties",
        ):
            if not keyword_is_active(keyword, draft):
                continue
            children = node.get(keyword)
            for child in children if isinstance(children, list) else [children]:
                group(child, draft=draft, conjoins=conjoins)

    group(schema)
    return checked


def prepare_json_schema_object_policy(
    schema: t.Any, *, root_schema: t.Any = None
) -> t.Any:
    """Close named-property objects over their complete composition scope.

    Omitted object openness is an SDK policy. Inferred closure applies once
    over the union of declared names in a composition. Authored
    ``additionalProperties`` remains local to its branch; an explicit open or
    schema-valued policy disables inferred closure for that composition.
    """
    root = schema if root_schema is None else root_schema
    root_draft = json_schema_draft(root)
    root_dialect = root.get("$schema") if isinstance(root, dict) else None
    root_conjoins = not (
        isinstance(root_dialect, str)
        and any(
            version in root_dialect for version in ("draft-04", "draft-06", "draft-07")
        )
    )
    assert_finite_schema_numbers(root)
    declaration_visits = 0

    def declarations(
        value: t.Any,
        position: SchemaPosition = "schema",
        draft: SchemaDraft = "7",
        depth: int = 0,
    ) -> None:
        nonlocal declaration_visits
        if position == "value":
            return
        declaration_visits += 1
        if depth >= MAX_NODE_DEPTH or declaration_visits > MAX_DEREFERENCED_NODES:
            raise JSONSchemaRefResolutionError(
                "JSON Schema declaration exceeds safety cap"
            )
        if isinstance(value, list):
            for child in value:
                declarations(
                    child,
                    "schema" if position == "schema-array" else "value",
                    draft,
                    depth + 1,
                )
        elif isinstance(value, dict):
            if position == "schema":
                draft = json_schema_draft(value, draft)
                _assert_supported_active_keywords(value, draft)
                assert_schema_patterns(value)
            for key, child in value.items():
                declarations(
                    child,
                    dialect_child_position(position, key, child, draft),
                    draft,
                    depth + 1,
                )

    declarations(schema, draft=root_draft)
    resolver = SchemaReferenceResolver(root)
    evaluated = _reject_nonproductive_reference_cycles(
        schema, resolver, root_draft, root_conjoins
    )
    promoted: t.Set[int] = set()
    contexts: t.Dict[int, dict] = {}

    def resolve(reference: str, node: dict) -> t.Any:
        return resolver.resolve(reference, contexts.get(id(node), node))

    visited = 0

    def scope(
        node: dict, draft: SchemaDraft
    ) -> t.Tuple[t.Set[str], t.Set[str], bool, bool]:
        names: t.Set[str] = set()
        patterns: t.Set[str] = set()
        infer = False
        open_scope = False
        seen: t.Set[int] = set()

        def collect(
            value: t.Any, predicate: bool = False, inherited: SchemaDraft = draft
        ) -> None:
            nonlocal infer, open_scope
            if not isinstance(value, dict) or id(value) in seen:
                return
            seen.add(id(value))
            current_draft = json_schema_draft(value, inherited)
            properties = value.get("properties")
            if isinstance(properties, dict):
                names.update(properties)
                if properties and "additionalProperties" not in value and not predicate:
                    infer = True
            if isinstance(value.get("patternProperties"), dict):
                patterns.update(value["patternProperties"])
            additional = value.get("additionalProperties")
            if not predicate and (additional is True or isinstance(additional, dict)):
                open_scope = True
            reference = value.get("$ref")
            if isinstance(reference, str):
                collect(resolve(reference, value), predicate, current_draft)
            for keyword in _COMPOSITIONS:
                branches = value.get(keyword)
                if isinstance(branches, list):
                    for branch in branches:
                        collect(branch, predicate, current_draft)
            for keyword in ("then", "else"):
                collect(value.get(keyword), predicate, current_draft)
            for keyword in ("if", "not"):
                collect(value.get(keyword), True, current_draft)
            for keyword in ("dependencies", "dependentSchemas"):
                if not keyword_is_active(keyword, current_draft):
                    continue
                branches = value.get(keyword)
                if isinstance(branches, dict):
                    names.update(branches)
                    for branch in branches.values():
                        collect(branch, predicate, current_draft)

        collect(node)
        return names, patterns, infer, open_scope

    def walk(
        value: t.Any,
        position: SchemaPosition,
        depth: int,
        in_composition: bool = False,
        references: t.FrozenSet[str] = frozenset(),
        conjoins_references: bool = True,
        predicate: bool = False,
        draft: SchemaDraft = "7",
        literal: bool = False,
    ) -> t.Any:
        nonlocal visited
        if (
            position == "value"
            and not literal
            and isinstance(value, dict)
            and id(value) in evaluated
        ):
            position = "schema"
        visited += 1
        if depth >= MAX_NODE_DEPTH or visited > MAX_DEREFERENCED_NODES:
            raise JSONSchemaRefResolutionError(
                "JSON Schema object policy exceeds safety cap"
            )
        if isinstance(value, list):
            return [
                walk(
                    child,
                    "schema" if position == "schema-array" else "value",
                    depth + 1,
                    in_composition,
                    references,
                    conjoins_references,
                    predicate,
                    draft,
                    literal,
                )
                for child in value
            ]
        if not isinstance(value, dict):
            return value
        if position == "schema":
            draft = json_schema_draft(value, draft)
            _assert_supported_active_keywords(value, draft)
            assert_schema_patterns(value)

        dialect = value.get("$schema") if position == "schema" else None
        if isinstance(dialect, str):
            conjoins_references = not any(
                draft in dialect for draft in ("draft-04", "draft-06", "draft-07")
            )

        reference = value.get("$ref") if position == "schema" else None
        if (
            position == "schema"
            and conjoins_references
            and isinstance(reference, str)
            and set(value)
            - ANNOTATION_KEYWORDS
            - {"$ref", "$defs", "definitions", "$schema", "$id", "id", "$anchor"}
        ):
            combined = {key: child for key, child in value.items() if key != "$ref"}
            reference_node = {"$ref": reference}
            combined["allOf"] = [reference_node, *combined.get("allOf", [])]
            contexts[id(reference_node)] = contexts.get(id(value), value)
            contexts[id(combined)] = contexts.get(id(value), value)
            return walk(
                combined,
                position,
                depth + 1,
                in_composition,
                references,
                conjoins_references,
                predicate,
                draft,
                literal,
            )
        if (
            in_composition
            and conjoins_references
            and isinstance(reference, str)
            and reference not in references
        ):
            target = resolve(reference, value)
            if isinstance(target, dict):
                siblings = {key: child for key, child in value.items() if key != "$ref"}
                specialized = {"allOf": [target, siblings]} if siblings else target
                return walk(
                    specialized,
                    "schema",
                    depth + 1,
                    True,
                    references | {reference},
                    conjoins_references,
                    predicate,
                    draft,
                    literal,
                )

        result = {}
        for key, child in value.items():
            child_position = dialect_child_position(position, key, child, draft)
            same_scope = position == "schema" and key in _COMPOSITIONS | _SAME_LOCATION
            result[key] = walk(
                child,
                child_position,
                depth + 1,
                in_composition
                if position in ("schema-array", "schema-map", "dependencies-map")
                else same_scope,
                references,
                conjoins_references,
                predicate or (position == "schema" and key in _PREDICATES),
                draft,
                literal
                or (
                    position == "schema"
                    and key in {"const", "default", "enum", "example", "examples"}
                ),
            )
        if position == "schema":
            promoted.add(id(result))
        if (
            position == "schema"
            and not in_composition
            and not predicate
            and (
                "properties" in value
                or (_COMPOSITIONS | _SAME_LOCATION).intersection(value)
            )
        ):
            names, patterns, infer, open_scope = scope(value, draft)
            if (
                names
                and infer
                and not open_scope
                and "additionalProperties" not in value
            ):
                properties = result.setdefault("properties", {})
                for name in names:
                    properties.setdefault(name, True)
                if patterns:
                    declared_patterns = result.setdefault("patternProperties", {})
                    for pattern in patterns:
                        declared_patterns.setdefault(pattern, True)
                result["additionalProperties"] = False
            elif (
                open_scope
                and value.get("properties")
                and "additionalProperties" not in value
            ):
                result["additionalProperties"] = True
        elif (
            position == "schema"
            and (predicate or in_composition)
            and isinstance(value.get("properties"), dict)
        ):
            result.setdefault("additionalProperties", True)
        return result

    try:
        effective = walk(
            schema, "schema", 0, conjoins_references=root_conjoins, draft=root_draft
        )
        return normalize_schema_extensions(
            effective,
            promoted_schema_ids=promoted,
            inherited_draft=root_draft,
            ignores_ref_siblings=not root_conjoins,
        )
    except RecursionError as exc:
        raise JSONSchemaRefResolutionError(
            "JSON Schema object policy nesting exceeds safety cap"
        ) from exc
