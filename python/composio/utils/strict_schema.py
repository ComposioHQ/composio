"""Normalize JSON Schemas for OpenAI structured outputs (``strict`` mode).

Python counterpart of the TypeScript SDK's ``toStrictJsonSchema``
(``ts/packages/core/src/utils/jsonSchema.ts``). OpenAI's structured-output
contract requires *every* object node — not just the root — to list all of its
properties in ``required``, set ``additionalProperties: False`` and avoid
annotation-only keywords, including a string ``format`` outside the accepted
list. Optional fields are emulated the way OpenAI
documents: the property stays, becomes required, and is widened to accept
``null`` (``"type": ["string", "null"]`` or an extra ``anyOf`` branch). Nothing
is dropped, so the model keeps every parameter it could pass before; the strict
provider drops a ``null`` the tool's own schema does not accept before
executing the tool (see :func:`omit_null_tool_arguments`).

Local ``$ref`` pointers into ``$defs``/``definitions`` are kept (the API
supports them, including recursion) and the definitions themselves are
normalized; an optional ``$ref`` property is widened with an ``anyOf`` null
branch. Constructs strict mode cannot express — objects that accept arbitrary
keys (schema-valued or ``True`` ``additionalProperties``, ``patternProperties``,
property-less free-form objects), ``allOf``, ``prefixItems``, external or
dangling ``$ref`` pointers, a union in which more than one branch can accept an
object or an array, and a non-object root — are reported in ``unsupported``
instead of being rewritten into something narrower; the provider sends such a
tool without strict mode.

The input is never mutated, every rewrite is recorded (capped at 50 entries;
``total_changes`` carries the real count) and ``required`` arrays are
de-duplicated at the end.
"""

from __future__ import annotations

import typing as t
from dataclasses import dataclass
from functools import cached_property

from composio.exceptions import InvalidSchemaError
from composio.utils.json_schema import _try_resolve_pointer, encode_pointer_segment
from composio.utils.schema_contract_constants import (
    MAX_NODE_DEPTH,
    MAX_NULL_CHECK_DEPTH,
    MAX_NULL_CHECK_NODES,
)
from composio.utils.schema_positions import (
    LITERAL_DATA_KEYWORDS,
    SCHEMA_ARRAY_KEYWORDS,
    SCHEMA_MAP_KEYWORDS,
    SCHEMA_VALUE_KEYWORDS,
    SchemaPosition,
    child_schema_position,
    ignores_ref_siblings,
)
from composio.utils.schema_references import (
    AmbiguousSchemaReferenceError,
    SchemaReferenceResolver,
)

MAX_CHANGES = 50
# MAX_NULL_CHECK_DEPTH and MAX_NULL_CHECK_NODES bound one null-acceptance
# check; past either, null is not proven accepted.

# Annotation-only keywords OpenAI structured outputs rejects; safe to strip.
STRICT_STRIP_KEYWORDS = frozenset({"examples", "default"})

# The `format` values OpenAI structured outputs accepts on a string schema,
# matched case-sensitively; any other value there is rejected with a 400.
# Formats on number and integer schemas are not checked.
STRICT_STRING_FORMATS = frozenset(
    {
        "date-time",
        "time",
        "date",
        "duration",
        "email",
        "hostname",
        "ipv4",
        "ipv6",
        "uuid",
    }
)

# Keywords OpenAI structured outputs reject and that have no lossless rewrite.
STRICT_UNSUPPORTED_KEYWORDS = (
    "allOf",
    "prefixItems",
    "additionalItems",
    "contains",
    "dependencies",
    "dependentSchemas",
    "else",
    "if",
    "not",
    "propertyNames",
    "then",
    "unevaluatedItems",
    "unevaluatedProperties",
)


def _is_object_type(node_type: t.Any) -> bool:
    """Whether a ``type`` value declares exactly the object type."""
    return node_type == "object" or (
        isinstance(node_type, list) and node_type == ["object"]
    )


StrictSchemaChangeReason = t.Literal[
    "optional-property-nullable",
    "unsupported-keyword-stripped",
    "one-of-converted",
    "nullable-converted",
]


ContainerKind = t.Literal["object", "array"]
"""The JSON containers an argument can nest in, and so the ones a union must route."""


class StrictSchemaChange(t.NamedTuple):
    """A single lossless rewrite applied by :func:`to_strict_json_schema`."""

    path: str
    reason: StrictSchemaChangeReason
    detail: str = ""


class StrictSchemaIncompatibility(t.NamedTuple):
    """A construct strict structured outputs cannot express."""

    path: str
    keyword: str
    detail: str


@dataclass(frozen=True)
class StrictOmissionPlan:
    """What :func:`omit_null_tool_arguments` needs to undo one strict projection.

    It is compiled by the projection itself, so both agree on every union and
    every placeholder. Keys are JSON Pointers into
    ``StrictJsonSchemaResult.source``, starting at ``#``.
    """

    placeholders: t.Mapping[str, tuple[str, ...]]
    """For each object node, the optional properties whose source schema
    rejects ``null``: a ``null`` there can only mean "omitted"."""
    owners: t.Mapping[str, t.Mapping[ContainerKind, int]]
    """For each ``anyOf`` or ``oneOf`` node, the index of the only branch that
    can accept an object, and of the only one that can accept an array."""


class StrictJsonSchemaResult(t.NamedTuple):
    """Result of :func:`to_strict_json_schema`."""

    schema: dict[str, t.Any]
    """The strict schema; only usable when ``unsupported`` is empty."""
    source: dict[str, t.Any]
    """The input schema optionality was decided against."""
    changes: list[StrictSchemaChange]
    total_changes: int
    unsupported: list[StrictSchemaIncompatibility]
    plan: StrictOmissionPlan
    """How to drop the null placeholders; only usable when ``unsupported`` is empty."""


def _join_path(parent: str, key: str) -> str:
    return f"{parent}.{key}" if parent else key


def _child_pointer(pointer: str, key: str) -> str:
    return f"{pointer}/{encode_pointer_segment(key)}"


class _Location(t.NamedTuple):
    """Where a node sits: ``path`` in the strict schema, for reports, and
    ``pointer`` in the source, its key in a :class:`StrictOmissionPlan`."""

    path: str = ""
    pointer: str = "#"

    def child(self, key: str, source_key: str | None = None) -> _Location:
        return _Location(
            _join_path(self.path, key),
            _child_pointer(self.pointer, source_key or key),
        )

    def item(self, index: int) -> _Location:
        return _Location(f"{self.path}[{index}]", f"{self.pointer}/{index}")


def _admits_string(type_: t.Any) -> bool:
    """Whether a `type` value admits strings; an absent `type` admits every type."""
    return (
        type_ is None
        or type_ == "string"
        or (isinstance(type_, list) and "string" in type_)
    )


# The only keywords that can reject a ``null`` instance; every other keyword
# constrains strings, numbers, arrays or objects and ignores ``null``.
NULL_CONSTRAINT_KEYWORDS = (
    "type",
    "enum",
    "const",
    "$ref",
    "anyOf",
    "oneOf",
    "allOf",
    "not",
    "if",
    "then",
    "else",
)


def _widen_to_nullable(
    node: dict[str, t.Any], null_check: _NullCheck
) -> dict[str, t.Any]:
    """Accept ``null`` while keeping every other constraint the node declares.

    A node whose only obstacle is ``type`` or ``anyOf`` is widened in place.
    Anything else is wrapped whole, because JSON Schema keywords apply
    together: adding ``null`` to ``type`` does not lift a sibling ``enum``.
    ``null_check`` must answer for the strict output.
    """
    if null_check.accepts(node):
        return node
    constraints = [key for key in NULL_CONSTRAINT_KEYWORDS if key in node]
    if constraints == ["type"]:
        node_type = node["type"]
        members = node_type if isinstance(node_type, list) else [node_type]
        return {**node, "type": [*members, "null"]}
    if constraints == ["anyOf"]:
        return {**node, "anyOf": [*node["anyOf"], {"type": "null"}]}
    annotations: dict[str, t.Any] = {
        k: node[k] for k in ("description", "title") if k in node
    }
    rest = {k: v for k, v in node.items() if k not in annotations}
    return {**annotations, "anyOf": [rest, {"type": "null"}]}


# Markers for what an answer leans on, besides the depth of a node on the path.
_NOTHING = MAX_NULL_CHECK_DEPTH + 1
_A_BOUND = -1


class _NullCheck:
    """Decides whether schemas of one document accept ``null`` as an instance.

    Every keyword in :data:`NULL_CONSTRAINT_KEYWORDS` that is present must
    accept it. This is the single definition of null acceptance: the strict
    rewrite and :func:`omit_null_tool_arguments` both decide with it.

    ``strict_output`` answers for the schema :func:`to_strict_json_schema`
    emits instead of the one it was given: the rewrite types every node that
    declares ``properties`` as an object, so such a node stops accepting null.

    ``follow_refs=False`` makes every ``$ref`` reject null without resolving
    it. Folding ``nullable`` needs that, because a ``$ref`` can lead back to
    the node being folded, whose source still accepts null. It costs at most
    a redundant null branch.

    One instance serves every check against a document, and an answer is
    computed once per node. A reference cycle never yields a null by itself,
    so a node met again while it is being evaluated counts as rejecting. An
    answer that leans on that is provisional until the node it leans on is
    done: it is kept if that node does reject null and discarded otherwise.

    Each check is bounded in depth and in nodes visited. A check that meets a
    bound proves nothing, so it rejects null whatever its other branches say,
    which costs at most a redundant null branch or a dropped null. The nodes
    it went through stay marked as unproven, so a later check that reaches
    one of them neither repeats the work nor trusts the answer.
    """

    def __init__(
        self,
        root: dict[str, t.Any],
        strict_output: bool = False,
        follow_refs: bool = True,
    ) -> None:
        self.root = root
        self.strict_output = strict_output
        self.follow_refs = follow_refs
        # id(node) -> (node, answer, what it leans on). Holding the node keeps
        # its id from being reused while the answer is remembered.
        self.answers: dict[int, tuple[dict[str, t.Any], bool, int]] = {}
        # Nodes whose answer is provisional, oldest first.
        self.provisional: list[int] = []
        # Nodes being evaluated, mapped to their depth on the current path.
        self.path: dict[int, int] = {}
        # Depths of the path nodes that were met again below themselves.
        self.met_again: set[int] = set()
        self.budget = 0
        # Shallowest thing the answers used since the last reset lean on.
        self.leans_on = _NOTHING

    def accepts(self, schema: t.Any) -> bool:
        if isinstance(schema, bool):
            return schema
        if not isinstance(schema, dict):
            return True
        key = id(schema)
        remembered = self.answers.get(key)
        if remembered is not None:
            if not self.path:
                return remembered[1] and remembered[2] != _A_BOUND
            self.leans_on = min(self.leans_on, remembered[2])
            return remembered[1]
        if key in self.path:
            self.met_again.add(self.path[key])
            self.leans_on = min(self.leans_on, self.path[key])
            return False
        depth = len(self.path)
        if depth == 0:
            self.budget = MAX_NULL_CHECK_NODES
        if depth >= MAX_NULL_CHECK_DEPTH or self.budget <= 0:
            self.leans_on = _A_BOUND
            return False
        self.budget -= 1

        outer, self.leans_on = self.leans_on, _NOTHING
        mark = len(self.provisional)
        self.path[key] = depth
        result = self._keywords_accept(schema)
        del self.path[key]

        leans_on = self.leans_on
        settled = leans_on >= depth
        below = self.provisional[mark:]
        del self.provisional[mark:]
        if result and depth in self.met_again:
            # The answers below took this node for rejecting null.
            for other in below:
                del self.answers[other]
        else:
            for other in below:
                node, answer, inner = self.answers[other]
                if settled:
                    inner = _NOTHING
                else:
                    inner = inner if inner < depth else leans_on
                    self.provisional.append(other)
                self.answers[other] = (node, answer, inner)
        self.met_again.discard(depth)

        if depth == 0 and leans_on == _A_BOUND:
            result = False
        self.answers[key] = (schema, result, _NOTHING if settled else leans_on)
        if not settled:
            self.provisional.append(key)
        self.leans_on = outer if settled else min(outer, leans_on)
        if depth == 0:
            # Whatever is still provisional leans on a bound, and stays so.
            self.provisional.clear()
            self.leans_on = _NOTHING
        return result

    def _keywords_accept(self, node: dict[str, t.Any]) -> bool:
        # OpenAPI ``nullable: true`` admits null whatever the other keywords
        # say, as the Zod conversion reads it.
        if node.get("nullable") is True:
            return True
        accepts = self.accepts
        node_type = node.get("type")
        if isinstance(node_type, str) and node_type != "null":
            return False
        if isinstance(node_type, list) and "null" not in node_type:
            return False
        if (
            self.strict_output
            and "type" not in node
            and isinstance(node.get("properties"), dict)
        ):
            return False
        if isinstance(node.get("enum"), list) and None not in node["enum"]:
            return False
        if "const" in node and node["const"] is not None:
            return False
        if "$ref" in node:
            if not self.follow_refs:
                return False
            ref = node["$ref"]
            resolution = (
                _try_resolve_pointer(self.root, ref) if isinstance(ref, str) else None
            )
            if resolution is None or not resolution.ok:
                return False
            if not accepts(resolution.value):
                return False
        any_of, one_of, all_of = node.get("anyOf"), node.get("oneOf"), node.get("allOf")
        if isinstance(any_of, list) and not any(accepts(b) for b in any_of):
            return False
        if isinstance(one_of, list):
            matches = sum(accepts(b) for b in one_of)
            # The strict rewrite turns oneOf into anyOf.
            if matches == 0 or (matches > 1 and not self.strict_output):
                return False
        if isinstance(all_of, list) and not all(accepts(b) for b in all_of):
            return False
        if "not" in node and accepts(node["not"]):
            return False
        if "if" in node:
            branch = "then" if accepts(node["if"]) else "else"
            if branch in node and not accepts(node[branch]):
                return False
        return True


UNION_KEYWORDS = ("anyOf", "oneOf")
_KIND_TYPES: dict[ContainerKind, type] = {"object": dict, "array": list}


class _References:
    """Resolves the ``$ref`` of nodes in one document."""

    def __init__(self, root: dict[str, t.Any]) -> None:
        self.root = root
        self.ignores_siblings = ignores_ref_siblings(root)

    @cached_property
    def _resolver(self) -> SchemaReferenceResolver:
        return SchemaReferenceResolver(self.root)

    def target(self, node: dict[str, t.Any]) -> t.Any:
        """The value a node's ``$ref`` names, or ``None`` when it names nothing."""
        try:
            return self._resolver.resolve(node["$ref"], node, require_schema=False)
        except AmbiguousSchemaReferenceError:
            raise
        except InvalidSchemaError:
            return None


class _SoleOwner(t.NamedTuple):
    """The branches of a union that can accept a container.

    ``index`` and ``branch`` are only meaningful when ``count`` is ``"one"``.
    """

    count: t.Literal["none", "one", "many"]
    index: int = -1
    branch: t.Any = None


class _KindClassifier:
    """Decides whether schemas of one document can accept an object or an array.

    It is conservative: only an explicit ``type``, ``const``, ``enum``, or
    ``False`` rules a kind out, so anything unproven counts as accepting.

    A node that defers to a ``$ref`` or a union accepts what any of those
    targets accepts. The answer is reachability: collect every node the
    question leads to, then propagate acceptance back from the ones that
    accept on their own. That settles all of them at once, cycles included,
    in linear time.
    """

    def __init__(self, root: dict[str, t.Any]) -> None:
        self.references = _References(root)
        # Keyed by id(node); the document outlives the classifier.
        self.answers: dict[ContainerKind, dict[int, bool]] = {"object": {}, "array": {}}

    def _excludes(self, node: dict[str, t.Any], kind: ContainerKind) -> bool:
        """Whether the node's keywords, or those of an ``allOf`` clause, rule the kind out."""
        kind_type = _KIND_TYPES[kind]
        clauses: list[t.Any] = [node]
        seen = {id(node)}
        for clause in clauses:
            if clause is False:
                return True
            if not isinstance(clause, dict):
                continue
            if self.references.ignores_siblings and isinstance(clause.get("$ref"), str):
                continue
            declared, literals = clause.get("type"), clause.get("enum")
            if isinstance(declared, str) and declared != kind:
                return True
            if isinstance(declared, list) and kind not in declared:
                return True
            if "const" in clause and not isinstance(clause["const"], kind_type):
                return True
            if isinstance(literals, list) and not any(
                isinstance(literal, kind_type) for literal in literals
            ):
                return True
            if isinstance(clause.get("allOf"), list):
                # The list grows while it is iterated, so nested clauses need
                # no recursion.
                for nested in clause["allOf"]:
                    if id(nested) not in seen:
                        seen.add(id(nested))
                        clauses.append(nested)
        return False

    def _alternatives(self, node: dict[str, t.Any], kind: ContainerKind) -> list[t.Any]:
        """The schemas that can accept the kind on the node's behalf.

        ``[True]`` when the node does so itself.
        """
        # An unresolved reference is ``None``, which counts as accepting.
        targets = (
            [self.references.target(node)] if isinstance(node.get("$ref"), str) else []
        )
        if targets and self.references.ignores_siblings:
            return targets
        if self._excludes(node, kind):
            return []
        unions = [
            node[keyword]
            for keyword in UNION_KEYWORDS
            if isinstance(node.get(keyword), list)
        ]
        if not targets and not unions:
            return [True]
        return [*targets, *(branch for union in unions for branch in union)]

    def _settle(self, start: dict[str, t.Any], kind: ContainerKind) -> None:
        settled = self.answers[kind]
        parents: dict[int, list[int]] = {id(start): []}
        pending = [start]
        accepting: list[int] = []
        while pending:
            node = pending.pop()
            known = settled.get(id(node))
            if known:
                accepting.append(id(node))
            if known is not None:
                continue
            for schema in self._alternatives(node, kind):
                if schema is False:
                    continue
                if not isinstance(schema, dict):
                    accepting.append(id(node))
                elif id(schema) in parents:
                    parents[id(schema)].append(id(node))
                else:
                    parents[id(schema)] = [id(node)]
                    pending.append(schema)
        settled.update(dict.fromkeys(parents, False))
        while accepting:
            key = accepting.pop()
            if settled[key]:
                continue
            settled[key] = True
            accepting.extend(parents[key])

    def can_accept(self, branch: t.Any, kind: ContainerKind) -> bool:
        if not isinstance(branch, dict):
            return branch is not False
        if id(branch) not in self.answers[kind]:
            self._settle(branch, kind)
        return self.answers[kind][id(branch)]

    def sole_owner(self, branches: list[t.Any], kind: ContainerKind) -> _SoleOwner:
        owner = _SoleOwner("none")
        for index, branch in enumerate(branches):
            if not self.can_accept(branch, kind):
                continue
            if owner.count == "one":
                return _SoleOwner("many")
            owner = _SoleOwner("one", index, branch)
        return owner


def _dedupe_required(value: t.Any, is_schema: bool = True, depth: int = 0) -> t.Any:
    if depth > MAX_NODE_DEPTH:
        raise ValueError(
            f"JSON Schema exceeds maximum nesting depth of {MAX_NODE_DEPTH}"
        )
    if isinstance(value, list):
        return [_dedupe_required(item, is_schema, depth + 1) for item in value]
    if not isinstance(value, dict):
        return value
    clone: dict[str, t.Any] = {}
    for key, child in value.items():
        if is_schema and key == "required" and isinstance(child, list):
            clone[key] = list(dict.fromkeys(child))
        else:
            clone[key] = _dedupe_required(
                child, is_schema and key not in LITERAL_DATA_KEYWORDS, depth + 1
            )
    return clone


class _Walker:
    def __init__(self, root: dict[str, t.Any]) -> None:
        self.root = root
        self.changes: list[StrictSchemaChange] = []
        self.total_changes = 0
        self.unsupported: list[StrictSchemaIncompatibility] = []
        self.null_check = _NullCheck(root, strict_output=True)
        self.null_check_without_refs = _NullCheck(
            root, strict_output=True, follow_refs=False
        )
        self.source_null_check = _NullCheck(root)
        self.classifier = _KindClassifier(root)
        # Resolved references, re-checked against the rewritten schema.
        self.references: list[tuple[str, str]] = []
        self.placeholders: dict[str, tuple[str, ...]] = {}
        self.owners: dict[str, dict[ContainerKind, int]] = {}

    def record(self, path: str, reason: StrictSchemaChangeReason, detail: str) -> None:
        self.total_changes += 1
        if len(self.changes) < MAX_CHANGES:
            self.changes.append(StrictSchemaChange(path, reason, detail))

    def reject(self, path: str, keyword: str, detail: str) -> None:
        self.unsupported.append(StrictSchemaIncompatibility(path, keyword, detail))

    def compile_union(
        self, branches: list[t.Any], keyword: str, location: _Location
    ) -> None:
        """Record which branch of a union owns each container kind.

        With several candidates a ``null`` could be a placeholder in one branch
        and a value in another, so the union is reported instead.
        """
        kinds: tuple[ContainerKind, ...] = ("object", "array")
        found = {kind: self.classifier.sole_owner(branches, kind) for kind in kinds}
        if any(owner.count == "many" for owner in found.values()):
            self.reject(
                location.path,
                keyword,
                "multiple object or array branches in union cannot unambiguously "
                "restore strict null placeholders",
            )
            return
        owners = {
            kind: owner.index for kind, owner in found.items() if owner.count == "one"
        }
        if owners:
            self.owners[location.pointer] = owners

    def walk_children(
        self,
        node: dict[str, t.Any],
        mode: str,
        depth: int,
        location: _Location,
        converts_one_of: bool,
    ) -> dict[str, t.Any]:
        clone: dict[str, t.Any] = {}
        for key, child in node.items():
            child_mode = "value"
            if mode == "schema" and key not in LITERAL_DATA_KEYWORDS:
                if key in SCHEMA_MAP_KEYWORDS:
                    child_mode = "schema-map"
                elif key in SCHEMA_ARRAY_KEYWORDS or (
                    key == "items" and isinstance(child, list)
                ):
                    child_mode = "schema-array"
                elif key in SCHEMA_VALUE_KEYWORDS or key == "items":
                    child_mode = "schema"

            if child_mode == "schema-map" and isinstance(child, dict):
                clone[key] = {
                    name: self.walk(
                        sub_schema,
                        "schema",
                        depth + 1,
                        location.child(key).child(name),
                    )
                    for name, sub_schema in child.items()
                }
                continue
            # The branches of a converted ``oneOf`` still sit under ``oneOf`` in
            # the source.
            source_key = "oneOf" if converts_one_of and key == "anyOf" else key
            clone[key] = self.walk(
                child, child_mode, depth + 1, location.child(key, source_key)
            )
        return clone

    def walk(self, value: t.Any, mode: str, depth: int, location: _Location) -> t.Any:
        if depth > MAX_NODE_DEPTH:
            raise ValueError(
                f"JSON Schema exceeds maximum nesting depth of {MAX_NODE_DEPTH}"
            )
        if isinstance(value, list):
            item_mode = "schema" if mode == "schema-array" else "value"
            return [
                self.walk(item, item_mode, depth + 1, location.item(index))
                for index, item in enumerate(value)
            ]
        if not isinstance(value, dict) or mode == "value":
            return value

        path = location.path
        node: dict[str, t.Any] = {}
        for key, child in value.items():
            if key == "nullable":
                continue
            if key in STRICT_STRIP_KEYWORDS:
                self.record(
                    path, "unsupported-keyword-stripped", f'keyword "{key}" removed'
                )
                continue
            if (
                key == "format"
                and isinstance(child, str)
                and child not in STRICT_STRING_FORMATS
                and _admits_string(value.get("type"))
            ):
                self.record(
                    path, "unsupported-keyword-stripped", f'format "{child}" removed'
                )
                continue
            node[key] = child
        converts_one_of = isinstance(node.get("oneOf"), list) and "anyOf" not in node
        if converts_one_of:
            node["anyOf"] = node.pop("oneOf")
            self.record(path, "one-of-converted", "oneOf became anyOf")
        for keyword in STRICT_UNSUPPORTED_KEYWORDS:
            if keyword in node:
                self.reject(path, keyword, f'"{keyword}" has no strict-mode equivalent')
        if "oneOf" in node:
            self.reject(path, "oneOf", "oneOf beside anyOf cannot be merged")
        if isinstance(node.get("anyOf"), list):
            self.compile_union(
                node["anyOf"], "oneOf" if converts_one_of else "anyOf", location
            )
        if isinstance(node.get("items"), list):
            self.reject(path, "items", "tuple-form items has no strict-mode equivalent")
        elif isinstance(node.get("items"), bool):
            self.reject(path, "items", "boolean subschema")
        if "properties" in node and not isinstance(node["properties"], dict):
            self.reject(path, "properties", "properties is not an object")

        normalized = self.normalize_node(
            node,
            self.walk_children(node, mode, depth, location, converts_one_of),
            location,
        )
        if "nullable" not in value:
            return normalized
        widened = (
            _widen_to_nullable(normalized, self.null_check_without_refs)
            if value["nullable"] is True
            else normalized
        )
        if widened is normalized:
            self.record(
                path, "unsupported-keyword-stripped", 'keyword "nullable" removed'
            )
        else:
            self.record(path, "nullable-converted", "nullable became a null type")
        return widened

    def normalize_node(
        self, node: dict[str, t.Any], out: dict[str, t.Any], location: _Location
    ) -> dict[str, t.Any]:
        path = location.path
        ref = node.get("$ref")
        if isinstance(ref, str):
            resolved = (ref == "#" or ref.startswith("#/")) and _try_resolve_pointer(
                self.root, ref
            ).ok
            if not resolved:
                self.reject(path, "$ref", f'unresolved $ref "{ref}"')
            else:
                self.references.append((path, ref))
            object_keywords = {
                "properties",
                "required",
                "additionalProperties",
                "minProperties",
                "maxProperties",
                "patternProperties",
                "propertyNames",
                "dependencies",
                "dependentSchemas",
                "dependentRequired",
                "unevaluatedProperties",
            }
            declared_type = node.get("type")
            if (
                object_keywords.intersection(node)
                or declared_type == "object"
                or (isinstance(declared_type, list) and "object" in declared_type)
            ):
                self.reject(
                    path,
                    "$ref",
                    "object-scoped reference siblings cannot be expressed faithfully in strict mode",
                )
            # The referenced definition is normalized where it is declared.
            return out

        node_type = out.get("type")
        declares_object = node_type == "object" or (
            isinstance(node_type, list) and "object" in node_type
        )
        if not declares_object and not isinstance(out.get("properties"), dict):
            return out
        if "properties" in out and not isinstance(out["properties"], dict):
            return out

        properties: dict[str, t.Any] = dict(out.get("properties") or {})
        required = out.get("required")
        declared_required = {
            entry
            for entry in (required if isinstance(required, list) else [])
            if isinstance(entry, str)
        }
        placeholders: list[str] = []
        for name, property_schema in properties.items():
            if isinstance(property_schema, bool):
                self.reject(
                    _join_path(path, f"properties.{name}"),
                    "properties",
                    "boolean subschema",
                )
                continue
            if name in declared_required or not isinstance(property_schema, dict):
                continue
            properties[name] = _widen_to_nullable(property_schema, self.null_check)
            self.record(
                _join_path(path, f"properties.{name}"),
                "optional-property-nullable",
                f'property "{name}" is now required and accepts null',
            )
            if not self.source_null_check.accepts(node["properties"][name]):
                placeholders.append(name)
        if placeholders:
            self.placeholders[location.pointer] = tuple(placeholders)

        additional = out.get("additionalProperties")
        accepts_dynamic_keys = additional is True or isinstance(additional, dict)
        if accepts_dynamic_keys:
            self.reject(path, "additionalProperties", "object accepts arbitrary keys")
        elif "patternProperties" in out:
            self.reject(
                path, "patternProperties", "object accepts pattern-matched keys"
            )
        elif not properties and "additionalProperties" not in out:
            self.reject(path, "properties", "free-form object accepts arbitrary keys")

        result = {**out}
        if "type" not in result:
            result["type"] = "object"
        result["properties"] = properties
        result["required"] = list(properties.keys())
        if not accepts_dynamic_keys:
            result["additionalProperties"] = False
        return result


def to_strict_json_schema(schema: t.Any) -> StrictJsonSchemaResult:
    """Normalize a tool parameter schema for OpenAI structured outputs.

    Applies the strict contract at every depth: every object lists all of its
    properties in ``required`` and is closed; optional properties are widened
    to accept ``null`` instead of being dropped; ``oneOf`` becomes ``anyOf``;
    ``default`` and ``examples`` are stripped; OpenAPI ``nullable`` is
    stripped and a node that set it to ``true`` accepts ``null``; local
    ``$ref`` pointers into
    ``$defs`` or ``definitions`` are kept and the definitions are normalized
    where they are declared; ``required`` arrays are de-duplicated last.
    Constructs strict mode cannot express are listed in ``unsupported``; when
    that list is non-empty the returned ``schema`` must not be sent as strict.

    :param schema: The JSON schema to normalize; never mutated.
    :return: A :class:`StrictJsonSchemaResult`.
    """
    root: dict[str, t.Any] = schema if isinstance(schema, dict) else {}
    walker = _Walker(root)
    normalized = t.cast(
        dict[str, t.Any], _dedupe_required(walker.walk(root, "schema", 0, _Location()))
    )
    # Wrapping a property in a null branch moves everything nested in it.
    for path, ref in walker.references:
        if not _try_resolve_pointer(normalized, ref).ok:
            walker.reject(path, "$ref", f'$ref "{ref}" target moved by the rewrite')
    if not _is_object_type(normalized.get("type")):
        walker.reject("", "type", "root must be a non-nullable object")
    return StrictJsonSchemaResult(
        schema=normalized,
        source=root,
        changes=walker.changes,
        total_changes=walker.total_changes,
        unsupported=walker.unsupported,
        plan=StrictOmissionPlan(walker.placeholders, walker.owners),
    )


class _SourceRules:
    """Decides from the tool's own schema."""

    def __init__(self, root: dict[str, t.Any]) -> None:
        self.null_check = _NullCheck(root)
        self.classifier = _KindClassifier(root)

    def owner_of(
        self, node: dict[str, t.Any], branches: list[t.Any], kind: ContainerKind
    ) -> t.Any:
        """The branch that accepts the kind; ``None`` when none or several can."""
        return self.classifier.sole_owner(branches, kind).branch

    def is_placeholder(
        self, node: dict[str, t.Any], name: str, property_schema: t.Any
    ) -> bool:
        """Whether ``null`` for a property ``node`` declares means "omitted"."""
        return not self.null_check.accepts(property_schema)


class _PlanRules:
    """Decides from a compiled plan, without reading the schema's constraints."""

    def __init__(self, root: dict[str, t.Any], plan: StrictOmissionPlan) -> None:
        self.plan = plan
        self.pointers = {id(root): "#"}
        pending: list[tuple[t.Any, SchemaPosition, str]] = [(root, "schema", "#")]
        # The list grows while it is iterated. A node the projection never
        # reached, such as one under an unknown keyword, stays out.
        for node, position, pointer in pending:
            children: list[tuple[t.Any, SchemaPosition, str]] = (
                [
                    (child, child_schema_position(position, key, child), key)
                    for key, child in node.items()
                ]
                if isinstance(node, dict)
                else [(child, "schema", str(i)) for i, child in enumerate(node)]
            )
            for child, child_position, key in children:
                if (
                    child_position == "value"
                    or not isinstance(child, (dict, list))
                    or id(child) in self.pointers
                ):
                    continue
                self.pointers[id(child)] = _child_pointer(pointer, key)
                pending.append((child, child_position, self.pointers[id(child)]))

    def owner_of(
        self, node: dict[str, t.Any], branches: list[t.Any], kind: ContainerKind
    ) -> t.Any:
        index = self.plan.owners.get(self.pointers.get(id(node), ""), {}).get(kind)
        return None if index is None else branches[index]

    def is_placeholder(
        self, node: dict[str, t.Any], name: str, property_schema: t.Any
    ) -> bool:
        return name in self.plan.placeholders.get(self.pointers.get(id(node), ""), ())


class _NullOmitter:
    def __init__(
        self, root: dict[str, t.Any], rules: _SourceRules | _PlanRules
    ) -> None:
        self.references = _References(root)
        self.rules = rules

    def applicable_nodes(
        self, schemas: list[t.Any], kind: ContainerKind
    ) -> list[dict[str, t.Any]]:
        """Every node that applies to a value of this kind the schemas all describe."""
        nodes: list[dict[str, t.Any]] = []
        seen: set[int] = set()
        pending = [*schemas]
        # The list grows while it is iterated.
        for node in pending:
            if not isinstance(node, dict) or id(node) in seen:
                continue
            seen.add(id(node))
            if isinstance(node.get("$ref"), str):
                pending.append(self.references.target(node))
                if self.references.ignores_siblings:
                    continue
            nodes.append(node)
            if isinstance(node.get("allOf"), list):
                pending.extend(node["allOf"])
            for keyword in UNION_KEYWORDS:
                if isinstance(node.get(keyword), list):
                    pending.append(self.rules.owner_of(node, node[keyword], kind))
        return nodes

    def omit(self, value: t.Any, schemas: list[t.Any], depth: int = 0) -> t.Any:
        if depth > MAX_NODE_DEPTH:
            raise ValueError(
                f"Tool arguments exceed maximum nesting depth of {MAX_NODE_DEPTH}"
            )
        if isinstance(value, list):
            items = [
                node.get("items") for node in self.applicable_nodes(schemas, "array")
            ]
            return [self.omit(item, items, depth + 1) for item in value]
        if not isinstance(value, dict):
            return value
        nodes = self.applicable_nodes(schemas, "object")
        clone: dict[str, t.Any] = {}
        for key, child in value.items():
            declarations = [
                (node, node["properties"][key])
                for node in nodes
                if isinstance(node.get("properties"), dict)
                and key in node["properties"]
            ]
            if child is not None:
                property_schemas = [schema for _, schema in declarations]
                clone[key] = self.omit(child, property_schemas, depth + 1)
            elif not any(
                self.rules.is_placeholder(node, key, schema)
                for node, schema in declarations
            ):
                clone[key] = None
        return clone


def omit_null_tool_arguments(
    arguments: dict[str, t.Any],
    schema: t.Any,
    plan: StrictOmissionPlan | None = None,
) -> dict[str, t.Any]:
    """Drop ``None``-valued arguments the tool's own schema does not accept.

    Strict structured outputs cannot express optional parameters, so
    :func:`to_strict_json_schema` makes every parameter required and nullable.
    The model then sends ``null`` for a parameter it would otherwise have
    omitted; forwarding it to the tool would fail validation against the
    tool's real schema, so it is treated as "omitted". A ``null`` the original
    schema accepts is kept. The input is not mutated.

    With a ``plan``, only the placeholders the projection added are dropped.
    Without one, every ``null`` the schema rejects is, and a union is entered
    only when a single branch can accept the value.

    :param arguments: Normalized tool arguments.
    :param schema: The tool schema the strict rewrite was computed from
        (``StrictJsonSchemaResult.source``).
    :param plan: The plan compiled with that schema
        (``StrictJsonSchemaResult.plan``).
    """
    root: dict[str, t.Any] = schema if isinstance(schema, dict) else {}
    rules = _SourceRules(root) if plan is None else _PlanRules(root, plan)
    return t.cast(dict[str, t.Any], _NullOmitter(root, rules).omit(arguments, [root]))
