"""Materialize optional default annotations without changing source acceptance."""

from __future__ import annotations

import typing as t

from composio.exceptions import InvalidSchemaError
from composio.utils.json_schema import MAX_NODE_DEPTH, MAX_DEREFERENCED_NODES
from composio.utils.schema_patterns import _linear_pattern_matcher
from composio.utils.schema_positions import (
    dialect_child_position,
    ignores_ref_siblings,
    json_schema_draft,
    json_values_equal,
    keyword_is_active,
)
from composio.utils.schema_references import SchemaReferenceResolver

Validator = t.Callable[[t.Any], t.Any]


def _locations_overlap(left: t.Tuple[t.Any, ...], right: t.Tuple[t.Any, ...]) -> bool:
    if len(left) != len(right):
        return False
    for a, b in zip(left, right):
        if a == b:
            continue
        if a[0] != "item" or b[0] != "item":
            return False
        if (a[2] is not None and b[1] >= a[2]) or (b[2] is not None and a[1] >= b[2]):
            return False
    return True


def mentions_defaults(value: t.Any, seen: t.Optional[t.Set[int]] = None) -> bool:
    """Whether any ``default`` key appears, so callers can skip default work.

    Identity-cyclic input terminates: each container is inspected once.
    """
    if not isinstance(value, (dict, list)):
        return False
    if seen is None:
        seen = set()
    if id(value) in seen:
        return False
    seen.add(id(value))
    if isinstance(value, dict):
        return "default" in value or any(
            mentions_defaults(child, seen) for child in value.values()
        )
    return any(mentions_defaults(child, seen) for child in value)


class DefaultPlan:
    """Compile defaults against the same root and exact validator as the caller."""

    def __init__(
        self,
        schema: t.Any,
        root: t.Dict[str, t.Any],
        validate: t.Callable[[t.Any], Validator],
        *,
        resolver: SchemaReferenceResolver,
        mentions_defaults: bool,
    ):
        self.schema = schema
        self.resolver = resolver
        self.draft = json_schema_draft(root)
        self.old_refs = ignores_ref_siblings(root)
        self.factory = validate
        self.validators: t.Dict[int, Validator] = {}
        self.has_defaults = False
        if not mentions_defaults:
            return
        visited: t.Set[int] = set()
        preflight_budget = [MAX_DEREFERENCED_NODES]
        self.preflight_budget = preflight_budget

        def visit(node: t.Any, position="schema"):
            if isinstance(node, list):
                for child in node:
                    visit(child, "schema" if position == "schema-array" else "value")
                return
            if not isinstance(node, dict) or position == "value" or id(node) in visited:
                return
            visited.add(id(node))
            if position == "schema":
                target = self._reference(node)
                if target is not None:
                    visit(target)
                    if self.old_refs:
                        return
                self._check_conjunction(node, {})
                if "default" in node:
                    self.has_defaults = True
                    try:
                        self._validator(node)(node["default"])
                        self._apply(
                            node,
                            self._clone(node["default"], preflight_budget, 0),
                            0,
                            frozenset({id(node)}),
                            preflight_budget,
                        )
                    except ValueError as error:
                        raise InvalidSchemaError(
                            f"Invalid JSON Schema default: {error}"
                        ) from error
            for key, child in node.items():
                if position == "schema" and key in ("$defs", "definitions"):
                    continue
                visit(child, dialect_child_position(position, key, child, self.draft))

        visit(schema)

    def _reference(self, node: t.Dict[str, t.Any]) -> t.Any:
        reference = node.get("$ref")
        return (
            self.resolver.resolve(reference, node)
            if isinstance(reference, str)
            else None
        )

    def _validator(self, node: t.Any) -> Validator:
        identity = id(node)
        if identity not in self.validators:
            self.validators[identity] = self.factory(node)
        return self.validators[identity]

    def _valid(self, node: t.Any, value: t.Any) -> bool:
        try:
            self._validator(node)(value)
            return True
        except ValueError:
            return False

    def _check_conjunction(
        self,
        node: t.Any,
        assignments: t.Dict[t.Tuple[t.Any, ...], t.Any],
        seen: t.FrozenSet[int] = frozenset(),
        path: t.Tuple[t.Any, ...] = (),
        *,
        default_overridden: bool = False,
    ) -> None:
        if not isinstance(node, dict) or id(node) in seen:
            return
        self._spend(self.preflight_budget, len(path))
        seen = seen | {id(node)}
        target = self._reference(node)
        if target is not None:
            self._check_conjunction(
                target,
                assignments,
                seen,
                path,
                default_overridden=default_overridden
                or ("default" in node and not self.old_refs),
            )
            if self.old_refs:
                return
        if "default" in node and not default_overridden:
            value = node["default"]
            if path in assignments and not json_values_equal(assignments[path], value):
                raise InvalidSchemaError(
                    "Conflicting JSON Schema defaults at the same location"
                )
            if any(part[0] == "item" for part in path):
                for other, previous in assignments.items():
                    self._spend(self.preflight_budget, len(path))
                    if _locations_overlap(path, other) and not json_values_equal(
                        previous, value
                    ):
                        raise InvalidSchemaError(
                            "Conflicting JSON Schema defaults at overlapping array positions"
                        )
            assignments[path] = value
        for key, child in node.get("properties", {}).items():
            self._check_conjunction(
                child, assignments, seen, (*path, ("property", key))
            )
        prefix = (
            node.get("prefixItems")
            if keyword_is_active("prefixItems", self.draft)
            else None
        )
        items = node.get("items")
        positional = (
            prefix
            if isinstance(prefix, list)
            else items
            if isinstance(items, list)
            else []
        )
        for index, child in enumerate(positional):
            self._check_conjunction(
                child, assignments, seen, (*path, ("item", index, index + 1))
            )
        rest = (
            items
            if isinstance(prefix, list)
            else node.get("additionalItems")
            if isinstance(items, list)
            else items
        )
        self._check_conjunction(
            rest, assignments, seen, (*path, ("item", len(positional), None))
        )
        for child in node.get("allOf", []):
            self._check_conjunction(child, assignments, seen, path)

    def _default(
        self, node: t.Any, seen: t.FrozenSet[int] = frozenset()
    ) -> t.Optional[t.Tuple[t.Any, int]]:
        if not isinstance(node, dict) or id(node) in seen:
            return None
        target = self._reference(node)
        if "default" in node and not (self.old_refs and target is not None):
            return node["default"], id(node)
        return self._default(target, seen | {id(node)}) if target is not None else None

    @staticmethod
    def _spend(budget: t.List[int], depth: int) -> None:
        budget[0] -= 1
        if budget[0] < 0 or depth >= MAX_NODE_DEPTH:
            raise InvalidSchemaError(
                "JSON Schema default expansion exceeds the supported node or depth budget"
            )

    def _clone(self, value: t.Any, budget: t.List[int], depth: int) -> t.Any:
        self._spend(budget, depth)
        if isinstance(value, dict):
            return {
                key: self._clone(child, budget, depth + 1)
                for key, child in value.items()
            }
        if isinstance(value, list):
            return [self._clone(child, budget, depth + 1) for child in value]
        return value

    def _apply(
        self,
        node: t.Any,
        value: t.Any,
        depth: int,
        active: t.FrozenSet[int],
        budget: t.List[int],
    ) -> t.Any:
        self._spend(budget, depth)
        if not isinstance(node, dict):
            return value
        original = value
        target = self._reference(node)
        if target is not None:
            value = self._apply(target, value, depth + 1, active, budget)
            if self.old_refs:
                return value
        for child in node.get("allOf", []):
            value = self._apply(child, value, depth + 1, active, budget)
        for keyword in ("anyOf", "oneOf"):
            for child in node.get(keyword, []):
                if self._valid(child, original):
                    value = self._apply(child, value, depth + 1, active, budget)
                    break
        if "if" in node:
            branch = node.get("then" if self._valid(node["if"], original) else "else")
            value = self._apply(branch, value, depth + 1, active, budget)
        if isinstance(value, dict):
            value = dict(value)
            properties = node.get("properties", {})
            for key, child in properties.items():
                if key not in value and key not in node.get("required", []):
                    default = self._default(child)
                    if default is not None:
                        suggested, identity = default
                        if identity in active:
                            raise InvalidSchemaError(
                                "Nonterminating JSON Schema default expansion"
                            )
                        value[key] = self._apply(
                            child,
                            self._clone(suggested, budget, depth + 1),
                            depth + 1,
                            active | {identity},
                            budget,
                        )
                elif key in value:
                    value[key] = self._apply(
                        child, value[key], depth + 1, active, budget
                    )
            patterns = [
                (pattern, child, _linear_pattern_matcher(pattern))
                for pattern, child in node.get("patternProperties", {}).items()
            ]
            for key in value:
                matched = False
                for _pattern, child, matcher in patterns:
                    if matcher is not None and matcher(key):
                        matched = True
                        value[key] = self._apply(
                            child, value[key], depth + 1, active, budget
                        )
                if key not in properties and not matched:
                    value[key] = self._apply(
                        node.get("additionalProperties"),
                        value[key],
                        depth + 1,
                        active,
                        budget,
                    )
            for keyword in ("dependencies", "dependentSchemas"):
                if keyword_is_active(keyword, self.draft):
                    for key, child in node.get(keyword, {}).items():
                        if key in original and isinstance(child, dict):
                            value = self._apply(child, value, depth + 1, active, budget)
        if isinstance(value, list):
            prefix = (
                node.get("prefixItems")
                if keyword_is_active("prefixItems", self.draft)
                else None
            )
            items = node.get("items")
            positional = (
                prefix
                if isinstance(prefix, list)
                else items
                if isinstance(items, list)
                else []
            )
            rest = (
                items
                if isinstance(prefix, list)
                else node.get("additionalItems")
                if isinstance(items, list)
                else items
            )
            value = [
                self._apply(
                    positional[index] if index < len(positional) else rest,
                    item,
                    depth + 1,
                    active,
                    budget,
                )
                for index, item in enumerate(value)
            ]
        return value

    def apply(self, value: t.Any) -> t.Any:
        """Defaults cannot turn accepted input into invalid backend arguments."""
        if not self.has_defaults:
            return value
        try:
            materialized = self._apply(
                self.schema, value, 0, frozenset(), [MAX_DEREFERENCED_NODES]
            )
        except InvalidSchemaError:
            return value
        return materialized if self._valid(self.schema, materialized) else value
