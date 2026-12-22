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
executing the tool, at the positions the rewrite records in ``placeholders``
(see :func:`omit_null_tool_arguments`).

Local ``$ref`` pointers into ``$defs``/``definitions`` are kept (the API
supports them, including recursion) and the definitions themselves are
normalized; an optional ``$ref`` property is widened with an ``anyOf`` null
branch. Constructs strict mode cannot express — objects that accept arbitrary
keys (schema-valued or ``True`` ``additionalProperties``, ``patternProperties``,
property-less free-form objects), ``allOf``, ``prefixItems``, external or
dangling ``$ref`` pointers and a non-object root — are reported in
``unsupported`` instead of being rewritten into something narrower; the
provider sends such a tool without strict mode.

The input is never mutated, every rewrite is recorded (capped at 50 entries;
``total_changes`` carries the real count) and ``required`` arrays are
de-duplicated at the end.
"""

from __future__ import annotations

import typing as t

from composio.exceptions import InvalidSchemaError
from composio.utils.json_schema import (
    MAX_REF_CHAIN_DEPTH,
    _Resolution,
    _try_resolve_pointer,
)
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


class StrictJsonSchemaResult(t.NamedTuple):
    """Result of :func:`to_strict_json_schema`."""

    schema: dict[str, t.Any]
    """The strict schema; only usable when ``unsupported`` is empty."""
    source: dict[str, t.Any]
    """The input schema optionality was decided against."""
    changes: list[StrictSchemaChange]
    total_changes: int
    unsupported: list[StrictSchemaIncompatibility]
    placeholders: dict[str, list[str]]
    """Every optional property of ``source`` that ``schema`` requires and lets
    be ``null`` although ``source`` rejects that ``null``. Keyed by the object
    schema that declares them, as a local reference into ``source`` such as
    ``#`` or ``#/properties/cfg``. Unlike ``changes``, the list is complete."""


def _join_path(parent: str, key: str) -> str:
    return f"{parent}.{key}" if parent else key


def _join_pointer(parent: str, key: str) -> str:
    """Extend a ``#/...`` reference by one key, encoded as a URI fragment."""
    token = key.replace("~", "~0").replace("/", "~1").replace("%", "%25")
    return f"{parent}/{token}"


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


class _References:
    """Resolves the references of one document, each in its resource scope."""

    def __init__(self, root: dict[str, t.Any]) -> None:
        self.root = root
        self.ignores_siblings = ignores_ref_siblings(root)
        self._resolver: SchemaReferenceResolver | None = None

    def resolve(self, node: dict[str, t.Any], ref: str) -> _Resolution:
        if self._resolver is None:
            self._resolver = SchemaReferenceResolver(self.root)
        try:
            target = self._resolver.resolve(ref, node, require_schema=False)
        except AmbiguousSchemaReferenceError:
            raise
        except InvalidSchemaError:
            return _Resolution(ok=False)
        return _Resolution(ok=True, value=target)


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
        references: _References,
        strict_output: bool = False,
        follow_refs: bool = True,
    ) -> None:
        self.references = references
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

    def _reference_accepts(self, node: dict[str, t.Any]) -> bool:
        ref = node["$ref"]
        if not self.follow_refs or not isinstance(ref, str):
            return False
        resolution = self.references.resolve(node, ref)
        return resolution.ok and self.accepts(resolution.value)

    def _keywords_accept(self, node: dict[str, t.Any]) -> bool:
        if self.references.ignores_siblings and isinstance(node.get("$ref"), str):
            return self._reference_accepts(node)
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
        if "$ref" in node and not self._reference_accepts(node):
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
        self.placeholders: dict[str, list[str]] = {}
        references = _References(root)
        self.null_check = _NullCheck(references, strict_output=True)
        self.null_check_without_refs = _NullCheck(
            references, strict_output=True, follow_refs=False
        )
        self.source_null_check = _NullCheck(references)
        self.unions = _UnionReader(references)
        # Resolved references, re-checked against the rewritten schema.
        self.references: list[tuple[str, str]] = []

    def record(self, path: str, reason: StrictSchemaChangeReason, detail: str) -> None:
        self.total_changes += 1
        if len(self.changes) < MAX_CHANGES:
            self.changes.append(StrictSchemaChange(path, reason, detail))

    def reject(self, path: str, keyword: str, detail: str) -> None:
        self.unsupported.append(StrictSchemaIncompatibility(path, keyword, detail))

    def walk_children(
        self,
        node: dict[str, t.Any],
        mode: str,
        depth: int,
        path: str,
        pointer: str,
        converted_one_of: bool,
    ) -> dict[str, t.Any]:
        clone: dict[str, t.Any] = {}
        for key, child in node.items():
            child_pointer = _join_pointer(
                pointer, "oneOf" if converted_one_of and key == "anyOf" else key
            )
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
                        _join_path(_join_path(path, key), name),
                        _join_pointer(child_pointer, name),
                    )
                    for name, sub_schema in child.items()
                }
                continue
            clone[key] = self.walk(
                child, child_mode, depth + 1, _join_path(path, key), child_pointer
            )
        return clone

    def walk(
        self, value: t.Any, mode: str, depth: int, path: str, pointer: str
    ) -> t.Any:
        if depth > MAX_NODE_DEPTH:
            raise ValueError(
                f"JSON Schema exceeds maximum nesting depth of {MAX_NODE_DEPTH}"
            )
        if isinstance(value, list):
            item_mode = "schema" if mode == "schema-array" else "value"
            return [
                self.walk(
                    item, item_mode, depth + 1, f"{path}[{index}]", f"{pointer}/{index}"
                )
                for index, item in enumerate(value)
            ]
        if not isinstance(value, dict) or mode == "value":
            return value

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
        converted_one_of = isinstance(node.get("oneOf"), list) and "anyOf" not in node
        if converted_one_of:
            node["anyOf"] = node.pop("oneOf")
            self.record(path, "one-of-converted", "oneOf became anyOf")
        for keyword in STRICT_UNSUPPORTED_KEYWORDS:
            if keyword in node:
                self.reject(path, keyword, f'"{keyword}" has no strict-mode equivalent')
        if "oneOf" in node:
            self.reject(path, "oneOf", "oneOf beside anyOf cannot be merged")
        if isinstance(node.get("anyOf"), list) and (
            self.unions.is_ambiguous(node["anyOf"], "object")
            or self.unions.is_ambiguous(node["anyOf"], "array")
        ):
            self.reject(
                path,
                "oneOf" if converted_one_of else "anyOf",
                "multiple object or array branches in union cannot unambiguously restore strict null placeholders",
            )
        if isinstance(node.get("items"), list):
            self.reject(path, "items", "tuple-form items has no strict-mode equivalent")
        elif isinstance(node.get("items"), bool):
            self.reject(path, "items", "boolean subschema")
        if "properties" in node and not isinstance(node["properties"], dict):
            self.reject(path, "properties", "properties is not an object")

        children = self.walk_children(
            node, mode, depth, path, pointer, converted_one_of
        )
        normalized = self.normalize_node(node, children, path, pointer)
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
        self, node: dict[str, t.Any], out: dict[str, t.Any], path: str, pointer: str
    ) -> dict[str, t.Any]:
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
            if not self.source_null_check.accepts(node["properties"][name]):
                placeholders.append(name)
            self.record(
                _join_path(path, f"properties.{name}"),
                "optional-property-nullable",
                f'property "{name}" is now required and accepts null',
            )

        if placeholders:
            self.placeholders[pointer] = placeholders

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
        dict[str, t.Any], _dedupe_required(walker.walk(root, "schema", 0, "", "#"))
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
        placeholders=walker.placeholders,
    )


_StructuredKind = t.Literal["object", "array"]


def _is_of_kind(value: t.Any, kind: _StructuredKind) -> bool:
    return isinstance(value, dict if kind == "object" else list)


def _declares_kind(node: dict[str, t.Any], kind: _StructuredKind) -> bool:
    """Whether a node declares ``kind`` itself, without its references or branches."""
    node_type = node.get("type")
    return (
        (kind == "object" and isinstance(node.get("properties"), dict))
        or (kind == "array" and "items" in node)
        or node_type == kind
        or (isinstance(node_type, list) and kind in node_type)
    )


class _UnionReader:
    """Reads which union branches of one document declare objects or arrays.

    The strict projection rejects a union that :meth:`is_ambiguous`, and
    :func:`omit_null_tool_arguments` descends only into an
    :meth:`owner_branch`, so both agree on which branch owns a placeholder.

    Each node is read once per document, however many unions reach it.
    """

    def __init__(self, references: _References) -> None:
        self.references = references
        # id(node) -> whether the node can declare the kind.
        self.answers: dict[_StructuredKind, dict[int, bool]] = {
            "object": {},
            "array": {},
        }

    def is_ambiguous(self, branches: list[t.Any], kind: _StructuredKind) -> bool:
        return len(self._structured_branches(branches, kind)) > 1

    def owner_branch(
        self, branches: list[t.Any], kind: _StructuredKind
    ) -> dict[str, t.Any] | None:
        """The only branch that can hold a ``kind`` value, if there is exactly one."""
        found = self._structured_branches(branches, kind)
        if len(found) != 1:
            return None
        owner = found[0]
        if any(b is not owner and self._is_open_to(b, kind) for b in branches):
            return None
        return owner

    def _structured_branches(
        self, branches: list[t.Any], kind: _StructuredKind
    ) -> list[dict[str, t.Any]]:
        return [
            branch
            for branch in branches
            if isinstance(branch, dict) and self._reaches_kind(branch, kind)
        ]

    def _reaches_kind(self, start: dict[str, t.Any], kind: _StructuredKind) -> bool:
        """Whether a node declares ``kind`` itself or through its references and
        branches."""
        known = self.answers[kind]
        if id(start) in known:
            return known[id(start)]
        # Every node reached from ``start``, mapped to the nodes that lead to it.
        parents: dict[int, list[int]] = {id(start): []}
        declaring: list[int] = []
        stack = [start]
        while stack:
            node = stack.pop()
            ref = node.get("$ref")
            reads_siblings = not (
                self.references.ignores_siblings and isinstance(ref, str)
            )
            if known.get(id(node)) or (reads_siblings and _declares_kind(node, kind)):
                declaring.append(id(node))
                continue
            targets: list[t.Any] = []
            if isinstance(ref, str):
                targets.append(self.references.resolve(node, ref).value)
            for keyword in ("anyOf", "oneOf", "allOf") if reads_siblings else ():
                if isinstance(node.get(keyword), list):
                    targets.extend(node[keyword])
            for target in targets:
                if not isinstance(target, dict) or known.get(id(target)) is False:
                    continue
                if id(target) not in parents:
                    parents[id(target)] = []
                    stack.append(target)
                parents[id(target)].append(id(node))
        # A cycle has no first node to settle, so answers spread from the nodes
        # that declare the kind back to everything that leads to them.
        known.update(dict.fromkeys(parents, False))
        while declaring:
            identity = declaring.pop()
            if not known[identity]:
                known[identity] = True
                declaring.extend(parents[identity])
        return known[id(start)]

    def _is_open_to(
        self,
        branch: t.Any,
        kind: _StructuredKind,
        seen: frozenset[int] = frozenset(),
        depth: int = 0,
    ) -> bool:
        """Whether a branch that does not declare ``kind`` can still hold such a
        value, as ``True`` does."""
        if branch is False:
            return False
        if (
            not isinstance(branch, dict)
            or id(branch) in seen
            or depth >= MAX_REF_CHAIN_DEPTH
        ):
            return True
        next_seen = seen | {id(branch)}
        ref = branch.get("$ref")
        if not isinstance(ref, str) or not self.references.ignores_siblings:
            literals = [branch["const"]] if "const" in branch else branch.get("enum")
            if isinstance(literals, list) and not any(
                _is_of_kind(literal, kind) for literal in literals
            ):
                return False
            node_type = branch.get("type")
            if isinstance(node_type, str) and node_type != kind:
                return False
            if isinstance(node_type, list) and kind not in node_type:
                return False
            all_of = branch.get("allOf")
            if isinstance(all_of, list) and any(
                not self._is_open_to(sub, kind, next_seen, depth + 1) for sub in all_of
            ):
                return False
            for keyword in ("anyOf", "oneOf"):
                sub_branches = branch.get(keyword)
                if isinstance(sub_branches, list) and all(
                    not self._is_open_to(sub, kind, next_seen, depth + 1)
                    for sub in sub_branches
                ):
                    return False
        if not isinstance(ref, str):
            return True
        resolved = self.references.resolve(branch, ref)
        if not resolved.ok:
            return True
        return self._is_open_to(resolved.value, kind, next_seen, depth + 1)


def omit_null_tool_arguments(
    arguments: dict[str, t.Any],
    schema: t.Any,
    placeholders: t.Mapping[str, t.Sequence[str]] | None = None,
) -> dict[str, t.Any]:
    """Drop the ``None``-valued arguments that stand for an omitted parameter.

    Strict structured outputs cannot express optional parameters, so
    :func:`to_strict_json_schema` makes every parameter required and nullable.
    The model then sends ``null`` for a parameter it would otherwise have
    omitted; forwarding it to the tool would fail validation against the
    tool's real schema, so it is treated as "omitted". A ``null`` the original
    schema accepts is kept, and so is one inside a union where more than one
    branch could own it. The input is not mutated.

    :param arguments: Normalized tool arguments.
    :param schema: The tool schema the strict rewrite was computed from
        (``StrictJsonSchemaResult.source``).
    :param placeholders: The positions the projection of ``schema`` recorded
        (``StrictJsonSchemaResult.placeholders``); only a ``null`` at one of
        them is dropped. Without it, a ``null`` is dropped at every declared
        property that rejects it, required ones included.
    """
    root: dict[str, t.Any] = schema if isinstance(schema, dict) else {}
    return _NullOmission(root, placeholders).omit(arguments, [root], 0)


class _NullOmission:
    """Walks arguments beside the schema declarations that apply to them."""

    def __init__(
        self,
        root: dict[str, t.Any],
        placeholders: t.Mapping[str, t.Sequence[str]] | None,
    ) -> None:
        self.references = _References(root)
        self.unions = _UnionReader(self.references)
        self.null_check = _NullCheck(self.references)
        # id(object schema) -> its placeholder names; ``None`` without a record.
        self.recorded: dict[int, frozenset[str]] | None = None
        if placeholders is not None:
            self.recorded = {
                id(_try_resolve_pointer(root, pointer).value): frozenset(names)
                for pointer, names in placeholders.items()
            }

    def is_placeholder(self, node: dict[str, t.Any], name: str) -> bool:
        if self.recorded is None:
            return not self.null_check.accepts(node["properties"][name])
        return name in self.recorded.get(id(node), ())

    def declarations(
        self, schemas: list[t.Any], kind: _StructuredKind
    ) -> list[dict[str, t.Any]]:
        """The nodes declaring ``properties`` or ``items`` for one value: those
        reached through references, ``allOf``, and the owner branch of a union."""
        keyword = "properties" if kind == "object" else "items"
        found: list[dict[str, t.Any]] = []
        visited: set[int] = set()
        stack = list(schemas)
        while stack:
            node = stack.pop()
            if not isinstance(node, dict) or id(node) in visited:
                continue
            visited.add(id(node))
            ref = node.get("$ref")
            if isinstance(ref, str):
                stack.append(self.references.resolve(node, ref).value)
                if self.references.ignores_siblings:
                    continue
            if isinstance(node.get(keyword), dict):
                found.append(node)
            if isinstance(node.get("allOf"), list):
                stack.extend(node["allOf"])
            for branches in (node.get("anyOf"), node.get("oneOf")):
                if isinstance(branches, list):
                    stack.append(self.unions.owner_branch(branches, kind))
        return found

    def omit(self, value: t.Any, schemas: list[t.Any], depth: int) -> t.Any:
        if depth > MAX_NODE_DEPTH:
            raise ValueError(
                f"Tool arguments exceed maximum nesting depth of {MAX_NODE_DEPTH}"
            )
        if isinstance(value, list):
            items = [node["items"] for node in self.declarations(schemas, "array")]
            return [self.omit(item, items, depth + 1) for item in value]
        if not isinstance(value, dict):
            return value
        nodes = self.declarations(schemas, "object")
        clone: dict[str, t.Any] = {}
        for key, child in value.items():
            declaring = [node for node in nodes if key in node["properties"]]
            if child is None and any(self.is_placeholder(n, key) for n in declaring):
                continue
            child_schemas = [node["properties"][key] for node in declaring]
            clone[key] = self.omit(child, child_schemas, depth + 1)
        return clone
