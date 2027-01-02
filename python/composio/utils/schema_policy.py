"""Apply Composio's object-key policy once at each argument location."""

from __future__ import annotations

import posixpath
import typing as t
from urllib.parse import urldefrag, urljoin

from composio.exceptions import InvalidSchemaError, JSONSchemaRefResolutionError
from composio.utils.json_schema import (
    MAX_DEREFERENCED_NODES,
    MAX_NODE_DEPTH,
)
from composio.utils.schema_contract_constants import MAX_DOCUMENT_PATTERN_LENGTH
from composio.utils.schema_extensions import normalize_schema_extensions
from composio.utils.schema_patterns import assert_schema_patterns
from composio.utils.schema_positions import (
    ANNOTATION_KEYWORDS,
    LITERAL_DATA_KEYWORDS,
    SchemaDraft,
    SchemaPosition,
    assert_finite_schema_numbers,
    check_supported_schema_keywords,
    declared_dialect,
    dialect_child_position,
    ignores_ref_siblings,
    json_schema_draft,
    json_values_equal,
    keyword_is_active,
)
from composio.utils.schema_references import SchemaReferenceResolver
from composio.utils.schema_shapes import check_schema_position, check_schema_shape

_COMPOSITIONS = frozenset({"allOf", "anyOf", "oneOf"})
_SAME_LOCATION = frozenset({"then", "else", "dependencies", "dependentSchemas"})
_PREDICATES = frozenset({"if", "not", "contains", "propertyNames"})
_SAME_INSTANCE = _COMPOSITIONS | _SAME_LOCATION | {"if", "not"}
# A schema under these is prepared for its surroundings, not as a whole object.
CONTEXTUAL_KEYWORDS = _SAME_INSTANCE | _PREDICATES


class _Walk(t.NamedTuple):
    """Traversal state ``prepare_json_schema_object_policy`` threads per node."""

    in_composition: bool = False
    references: t.FrozenSet[str] = frozenset()
    predicate: bool = False
    draft: SchemaDraft = "7"
    literal: bool = False
    # An enclosing schema of the same instance states ``unevaluatedProperties``,
    # which any property this policy adds would count as evaluated.
    rest_stated: bool = False


def _dialect_profile(schema: dict) -> t.Tuple[SchemaDraft, bool]:
    """A node's vocabulary and whether keywords beside ``$ref`` conjoin."""
    return json_schema_draft(schema), not ignores_ref_siblings(schema)


def _relative_reference(target: str, base: str) -> str:
    """Spell absolute reference ``target`` so it resolves from ``base``."""
    document, _, fragment = target.partition("#")
    base_document = urldefrag(base)[0]
    if document == base_document:
        return "#" + fragment
    if urljoin(base, target) == target:
        return target
    relative = (
        posixpath.relpath(
            document, posixpath.dirname(base_document) or posixpath.curdir
        )
        + target[len(document) :]
    )
    if urljoin(base, relative) != target:
        raise InvalidSchemaError(
            f"Unresolved JSON Schema reference {target!r} from {base!r}"
        )
    return relative


def _reject_nonproductive_reference_cycles(
    schema: t.Any,
    resolver: SchemaReferenceResolver,
    draft: SchemaDraft,
    conjoins_references: bool,
    check_target: t.Callable[[t.Any], None],
) -> t.Set[int]:
    """A reference cycle must move to a property or array element to terminate.

    ``draft`` and ``conjoins_references`` are the root document's profile;
    a node declaring a different one is rejected.
    """
    checked: t.Set[int] = set()
    visits = 0
    literal_targets: t.Set[int] = set()
    root_profile = (draft, conjoins_references)

    def group(node: t.Any, active: t.FrozenSet[int] = frozenset()) -> None:
        nonlocal visits
        if not isinstance(node, dict):
            return
        if "$schema" in node and _dialect_profile(node) != root_profile:
            raise InvalidSchemaError(
                "Unsupported JSON Schema keyword '$schema': mixed resource dialects are not supported."
            )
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
        reference = node.get("$ref")
        if isinstance(reference, str):
            target = resolver.resolve(reference, node)
            check_target(target)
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
                        "$dynamicRef",
                        "$dynamicAnchor",
                        "$id",
                        "id",
                        "$anchor",
                        "$schema",
                    }
                    or dialect_child_position("schema", key, child, draft) != "value"
                    for key, child in target.items()
                )
                if complex_target or not json_values_equal(
                    prepare_json_schema_object_policy(target), target
                ):
                    raise InvalidSchemaError(
                        "Unsupported JSON Schema reference into annotation data: target requires normalization."
                    )
            group(target, active)
        if not conjoins_references and isinstance(reference, str):
            checked.add(identity)
            return
        for keyword in _COMPOSITIONS:
            branches = node.get(keyword)
            if isinstance(branches, list):
                for branch in branches:
                    group(branch, active)
        for keyword in ("if", "not", "then", "else"):
            group(node.get(keyword), active)
        for keyword in ("dependencies", "dependentSchemas"):
            if not keyword_is_active(keyword, draft):
                continue
            for branch in node.get(keyword, {}).values():
                group(branch, active)
        checked.add(identity)
        # These assertions validate a distinct instance; recursive references
        # reached through them are productive and begin a new traversal group.
        for keyword in ("properties", "patternProperties"):
            children = node.get(keyword)
            if isinstance(children, dict):
                for child in children.values():
                    group(child)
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
            if draft == "2020-12" and keyword == "items" and isinstance(children, list):
                continue
            for child in children if isinstance(children, list) else [children]:
                group(child)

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
    root_conjoins = not ignores_ref_siblings(root)
    assert_finite_schema_numbers(root)
    declaration_visits = 0
    declared: set[int] = set()
    pattern_size = 0

    def declarations(
        value: t.Any,
        position: SchemaPosition = "schema",
        draft: SchemaDraft = root_draft,
        depth: int = 0,
    ) -> None:
        nonlocal declaration_visits, pattern_size
        if position == "value":
            return
        declaration_visits += 1
        if depth >= MAX_NODE_DEPTH or declaration_visits > MAX_DEREFERENCED_NODES:
            raise JSONSchemaRefResolutionError(
                "JSON Schema declaration exceeds safety cap"
            )
        if isinstance(value, list):
            for index, child in enumerate(value):
                check_schema_position(child, str(index))
                declarations(child, "schema", draft, depth + 1)
        elif isinstance(value, dict):
            if position == "schema":
                # Every declared dialect must be supported, even in a
                # definition no reference reaches (contract section 1).
                if "$schema" in value:
                    declared_dialect(value["$schema"])
                draft = json_schema_draft(value, draft)
                if id(value) in declared:
                    return
                declared.add(id(value))
                if not root_conjoins and isinstance(value.get("$ref"), str):
                    return
                if draft == root_draft:
                    check_schema_shape(value, draft)
                    pattern_size += len(value.get("pattern", "")) + sum(
                        len(key)
                        for key in value.get("patternProperties", {})
                        if isinstance(key, str)
                    )
                    if pattern_size > MAX_DOCUMENT_PATTERN_LENGTH:
                        raise InvalidSchemaError(
                            "Unsupported JSON Schema pattern: document pattern budget exceeded"
                        )
                assert_schema_patterns(value)
                check_supported_schema_keywords(value)
            for key, child in value.items():
                child_position = dialect_child_position(position, key, child, draft)
                if child_position == "schema":
                    check_schema_position(child, key)
                declarations(
                    child,
                    child_position,
                    draft,
                    depth + 1,
                )

    check_schema_position(schema, "document")
    declarations(schema, draft=root_draft)
    resolver = SchemaReferenceResolver(root)
    evaluated = _reject_nonproductive_reference_cycles(
        schema, resolver, root_draft, root_conjoins, declarations
    )
    promoted: t.Set[int] = set()
    contexts: t.Dict[int, dict] = {}
    # Keeps inlined copies alive so their ids in ``contexts`` stay unique.
    inlined: t.List[dict] = []

    def resolve(reference: str, node: dict) -> t.Any:
        return resolver.resolve(reference, contexts.get(id(node), node))

    def base_of(node: dict) -> str:
        return resolver._bases.get(id(node), resolver._root_base)

    def inline(target: dict, destination: dict, draft: SchemaDraft) -> dict:
        """Copy a referenced resource without its identifiers.

        The original keeps its ``$id`` and anchors, so a copy that kept them
        would make every reference to the resource ambiguous.
        """
        context = contexts.get(id(destination), destination)
        destination_base = base_of(context)

        def copy(value: t.Any, position: SchemaPosition, draft: SchemaDraft) -> t.Any:
            if isinstance(value, list):
                item: SchemaPosition = (
                    "schema" if position == "schema-array" else "value"
                )
                return [copy(child, item, draft) for child in value]
            if not isinstance(value, dict) or position == "value":
                return value
            if position == "schema":
                draft = json_schema_draft(value, draft)
            output: dict = {}
            for key, child in value.items():
                if position == "schema" and key in ("$id", "id", "$anchor"):
                    continue
                if position == "schema" and key == "$ref" and isinstance(child, str):
                    base = base_of(contexts.get(id(value), value))
                    absolute = (
                        urldefrag(base)[0] + child
                        if child.startswith("#")
                        else urljoin(base, child)
                    )
                    output[key] = _relative_reference(absolute, destination_base)
                else:
                    output[key] = copy(
                        child,
                        dialect_child_position(position, key, child, draft),
                        draft,
                    )
            if position == "schema":
                contexts[id(output)] = context
                inlined.append(output)
            return output

        return copy(target, "schema", draft)

    visited = 0

    def scope(
        node: dict, draft: SchemaDraft
    ) -> t.Tuple[t.Set[str], t.Set[str], bool, bool]:
        names: t.Set[str] = set()
        patterns: t.Set[str] = set()
        infer = False
        open_scope = False
        # A node can be both a predicate, which declares names, and an
        # assertion, which also closes the object.
        seen: t.Set[t.Tuple[int, bool]] = set()

        def collect(
            value: t.Any, predicate: bool = False, inherited: SchemaDraft = draft
        ) -> None:
            nonlocal infer, open_scope
            if not isinstance(value, dict) or (id(value), predicate) in seen:
                return
            seen.add((id(value), predicate))
            current_draft = json_schema_draft(value, inherited)
            reference = value.get("$ref")
            if isinstance(reference, str):
                collect(resolve(reference, value), predicate, current_draft)
                if not root_conjoins:
                    return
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

    object_answers: t.Dict[int, t.Tuple[dict, bool]] = {}

    def requires_object(root_node: dict) -> bool:
        """Whether ``root_node`` rejects every non-object instance.

        An iterative postorder walk that shares ``object_answers`` across the
        document. A node counts as ``False`` while its own answer is pending, so
        a cycle in a definition no reference reaches, which
        ``_reject_nonproductive_reference_cycles`` allows, still terminates.
        Storing the node alongside its boolean keeps temporary rewrite dicts
        alive so Python cannot recycle their ``id()`` during the pass.
        """
        stack: list[tuple[dict, bool]] = [(root_node, False)]
        while stack:
            node, expanded = stack.pop()
            node_id = id(node)
            if not expanded and node_id in object_answers:
                continue
            reference = node.get("$ref")
            ignore_siblings = isinstance(reference, str) and not root_conjoins
            if not ignore_siblings and node.get("nullable") is True:
                object_answers[node_id] = (node, False)
                continue
            ref_target = (
                resolve(reference, node) if isinstance(reference, str) else None
            )
            if not expanded:
                object_answers[node_id] = (node, False)
                stack.append((node, True))
                if (
                    isinstance(ref_target, dict)
                    and id(ref_target) not in object_answers
                ):
                    stack.append((ref_target, False))
                if not ignore_siblings:
                    for keyword in ("allOf", "anyOf", "oneOf"):
                        for branch in node.get(keyword, ()):
                            if (
                                isinstance(branch, dict)
                                and id(branch) not in object_answers
                            ):
                                stack.append((branch, False))
                continue
            if isinstance(ref_target, dict) and object_answers[id(ref_target)][1]:
                object_answers[node_id] = (node, True)
                continue
            if ignore_siblings:
                object_answers[node_id] = (node, False)
                continue
            object_answers[node_id] = (
                node,
                node.get("type") in ("object", ["object"])
                or any(
                    isinstance(branch, dict) and object_answers[id(branch)][1]
                    for branch in node.get("allOf", ())
                )
                or any(
                    all(
                        isinstance(branch, dict) and object_answers[id(branch)][1]
                        for branch in node[keyword]
                    )
                    for keyword in ("anyOf", "oneOf")
                    if keyword in node
                ),
            )
        return object_answers[id(root_node)][1]

    def walk(value: t.Any, position: SchemaPosition, depth: int, state: _Walk) -> t.Any:
        nonlocal visited
        if (
            position == "value"
            and not state.literal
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
            item_position: SchemaPosition = (
                "schema" if position == "schema-array" else "value"
            )
            return [walk(child, item_position, depth + 1, state) for child in value]
        if not isinstance(value, dict):
            return value
        if position == "schema":
            state = state._replace(draft=json_schema_draft(value, state.draft))

        reference = value.get("$ref") if position == "schema" else None
        if (
            position == "schema"
            and root_conjoins
            and isinstance(reference, str)
            and set(value)
            - ANNOTATION_KEYWORDS
            - {"$ref", "$defs", "definitions", "$schema", "$id", "id", "$anchor"}
        ):
            combined = {key: child for key, child in value.items() if key != "$ref"}
            reference_node = {"$ref": reference}
            # Appended, so authored branches stay at the pointers that name them.
            combined["allOf"] = [*combined.get("allOf", []), reference_node]
            contexts[id(reference_node)] = contexts.get(id(value), value)
            contexts[id(combined)] = contexts.get(id(value), value)
            return walk(combined, position, depth + 1, state)
        if (
            state.in_composition
            and root_conjoins
            and isinstance(reference, str)
            and reference not in state.references
        ):
            target = resolve(reference, value)
            if isinstance(target, dict):
                target = inline(target, value, state.draft)
                siblings = {key: child for key, child in value.items() if key != "$ref"}
                specialized = {**siblings, "allOf": [target]} if siblings else target
                return walk(
                    specialized,
                    "schema",
                    depth + 1,
                    state._replace(
                        in_composition=True,
                        references=state.references | {reference},
                    ),
                )

        rest = (
            value.get("unevaluatedProperties")
            if position == "schema"
            and keyword_is_active("unevaluatedProperties", state.draft)
            else None
        )
        rest_stated = state.rest_stated or rest not in (None, True)
        result = {}
        for key, child in value.items():
            same_scope = position == "schema" and key in _SAME_INSTANCE
            result[key] = walk(
                child,
                "value"
                if not root_conjoins and isinstance(reference, str)
                else dialect_child_position(position, key, child, state.draft),
                depth + 1,
                state._replace(
                    in_composition=state.in_composition
                    if position in ("schema-array", "schema-map", "dependencies-map")
                    else same_scope,
                    predicate=state.predicate
                    or (position == "schema" and key in _PREDICATES),
                    rest_stated=rest_stated and (same_scope or position != "schema"),
                    literal=state.literal
                    or (position == "schema" and key in LITERAL_DATA_KEYWORDS),
                ),
            )
        if position == "schema":
            promoted.add(id(result))
        if position != "schema":
            return result
        if (
            not state.in_composition
            and not state.predicate
            and "$ref" not in value
            and (
                "properties" in value
                or (_COMPOSITIONS | _SAME_LOCATION).intersection(value)
            )
        ):
            names, patterns, infer, open_scope = scope(value, state.draft)
            open_scope = open_scope or rest is True
            if (
                names
                and infer
                and not open_scope
                and "additionalProperties" not in value
            ):
                if not rest_stated:
                    properties = t.cast(
                        dict[str, t.Any], result.setdefault("properties", {})
                    )
                    for name in names:
                        properties.setdefault(name, True)
                    if patterns:
                        declared_patterns = t.cast(
                            dict[str, t.Any],
                            result.setdefault("patternProperties", {}),
                        )
                        for pattern in patterns:
                            declared_patterns.setdefault(pattern, True)
                    result["additionalProperties"] = False
                if (
                    "type" not in value
                    and _COMPOSITIONS.intersection(value)
                    and requires_object(value)
                ):
                    result["type"] = "object"
            elif (
                open_scope
                and not rest_stated
                and value.get("properties")
                and "additionalProperties" not in value
            ):
                result["additionalProperties"] = True
        elif (
            (state.predicate or state.in_composition)
            and not rest_stated
            and isinstance(value.get("properties"), dict)
            and value["properties"]
        ):
            result.setdefault("additionalProperties", True)
        return result

    try:
        effective = walk(schema, "schema", 0, _Walk(draft=root_draft))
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
