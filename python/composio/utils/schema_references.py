"""Resolve explicitly indexed schema resources without crawling annotations."""

from __future__ import annotations

import json
import typing as t
from urllib.parse import unquote, urldefrag, urljoin

from referencing import Anchor, Registry, Resource
from referencing.exceptions import Unresolvable
from referencing.jsonschema import DRAFT7
from rpds import HashTrieMap

from composio.exceptions import InvalidSchemaError, JSONSchemaRefResolutionError
from composio.utils.json_schema import (
    MAX_DEREFERENCED_NODES,
    MAX_NODE_DEPTH,
    _try_resolve_pointer,
)
from composio.utils.schema_positions import (
    LITERAL_DATA_KEYWORDS,
    SchemaPosition,
    child_schema_position,
    declared_dialect,
    ignores_ref_siblings,
    json_schema_draft,
    keyword_is_active,
)

from composio.utils.schema_shapes import InvalidKeywordError


class AmbiguousSchemaReferenceError(InvalidSchemaError):
    """Raised when a reference names a resource or anchor declared twice."""

    code = "ambiguous-reference"


class SchemaReferenceResolver:
    """Index resource identifiers and anchors for local references.

    Unknown extension objects can contain explicitly referenced resources.
    Literal instance data and keywords inactive in the root dialect do not
    register identifiers or anchors.
    """

    def __init__(self, root: t.Any):
        resources: dict[str, Resource] = {}
        anchors: dict[tuple[str, str], Anchor] = {}
        make_anchor = t.cast(t.Callable[..., Anchor], Anchor)
        bases: dict[int, str] = {}
        seen: set[int] = set()
        visits = 0
        draft = json_schema_draft(root)
        ignores_siblings = ignores_ref_siblings(root)

        def resource(node: t.Any) -> Resource:
            return Resource.from_contents(node, default_specification=DRAFT7)

        def index(node: t.Any, base: str, position: SchemaPosition, depth: int) -> None:
            nonlocal visits
            if not isinstance(node, (dict, list)) or id(node) in seen:
                return
            seen.add(id(node))
            visits += 1
            if depth >= MAX_NODE_DEPTH or visits > MAX_DEREFERENCED_NODES:
                raise JSONSchemaRefResolutionError(
                    "JSON Schema reference index exceeds safety cap"
                )
            if isinstance(node, list):
                for child in node:
                    index(
                        child,
                        base,
                        "schema" if position == "schema-array" else "value",
                        depth + 1,
                    )
                return
            if position == "schema" and "$schema" in node:
                declared_dialect(node["$schema"])
            identifier = node.get("$id", node.get("id"))
            # Draft 7 ignores an identifier beside ``$ref``, which would rebase it.
            # The root's identifier names the document.
            if (
                ignores_siblings
                and node is not root
                and isinstance(node.get("$ref"), str)
            ):
                identifier = None
            if isinstance(identifier, str):
                absolute, fragment = (
                    (base, identifier[1:])
                    if identifier.startswith("#")
                    else urldefrag(urljoin(base, identifier))
                )
                if not fragment or absolute != base:
                    base = absolute
                    if base in resources and resources[base].contents is not node:
                        raise AmbiguousSchemaReferenceError(
                            f"Ambiguous JSON Schema resource {base!r}."
                        )
                    resources[base] = resource(node)
                if fragment:
                    if (base, fragment) in anchors and anchors[
                        (base, fragment)
                    ].resource.contents is not node:
                        raise AmbiguousSchemaReferenceError(
                            f"Ambiguous JSON Schema resource {base}#{fragment}."
                        )
                    anchors[(base, fragment)] = make_anchor(
                        name=fragment, resource=resource(node)
                    )
            if node is root:
                resources.setdefault(base, resource(node))
            bases[id(node)] = base
            anchor = node.get("$anchor")
            if isinstance(anchor, str):
                if (base, anchor) in anchors and anchors[
                    (base, anchor)
                ].resource.contents is not node:
                    raise AmbiguousSchemaReferenceError(
                        f"Ambiguous JSON Schema resource {base}#{anchor}."
                    )
                anchors[(base, anchor)] = make_anchor(
                    name=anchor, resource=resource(node)
                )
            for key, child in node.items():
                if position == "schema" and (
                    not keyword_is_active(key, draft)
                    or (
                        draft == "2020-12"
                        and key == "items"
                        and isinstance(child, list)
                    )
                ):
                    continue
                if key in LITERAL_DATA_KEYWORDS and position not in (
                    "schema-map",
                    "dependencies-map",
                ):
                    continue
                index(
                    child, base, child_schema_position(position, key, child), depth + 1
                )

        index(root, "", "schema", 0)
        self._resources = resources
        self._anchors = anchors
        self._bases = bases
        self._root_base = bases.get(id(root), "")
        resource_map: HashTrieMap[str, Resource] = HashTrieMap(resources)
        anchor_map: HashTrieMap[tuple[str, str], Anchor] = HashTrieMap(anchors)
        # Referencing exposes attrs-generated constructors whose signatures
        # are not exposed to the type checker.
        make_registry = t.cast(t.Callable[..., Registry], Registry)
        self.registry = make_registry(resources=resource_map, anchors=anchor_map)
        self._default = self.registry.resolver(self._root_base)
        self._contexts = {
            identity: self.registry.resolver(base) for identity, base in bases.items()
        }

    def is_registered(self, node: t.Any) -> bool:
        """Whether a node belongs to indexed schema or extension data."""
        return id(node) in self._contexts

    def context(self, node: t.Any) -> t.Any:
        """The ``referencing`` resolver scoped to a node's resource."""
        return self._contexts.get(id(node), self._default)

    def resolve(
        self, reference: str, node: t.Any = None, *, require_schema: bool = True
    ) -> t.Any:
        context = self.context(node)
        base = self._bases.get(id(node), self._root_base)
        absolute, fragment = (
            (base, reference[1:])
            if reference.startswith("#")
            else urldefrag(urljoin(base, reference))
        )
        try:
            anchor_name = unquote(fragment, errors="strict")
        except UnicodeDecodeError as exc:
            raise InvalidSchemaError(
                f"Unresolved JSON Schema reference {json.dumps(reference)}"
            ) from exc
        if absolute not in self._resources or (
            fragment
            and not fragment.startswith("/")
            and (absolute, anchor_name) not in self._anchors
        ):
            raise InvalidSchemaError(
                f"Unresolved JSON Schema reference {json.dumps(reference)}"
            )
        try:
            if fragment.startswith("/"):
                pointer = _try_resolve_pointer(
                    self._resources[absolute].contents, "#" + fragment
                )
                if not pointer.ok:
                    raise InvalidSchemaError(
                        f"Unresolved JSON Schema reference {json.dumps(reference)}"
                    )
            # Referencing decodes pointer fragments, but compares plain-name
            # anchors literally. Use the same decoded anchor as our registry
            # preflight while retaining the resource selected by this scope.
            lookup_reference = (
                absolute + "#" + anchor_name
                if fragment and not fragment.startswith("/")
                else reference
            )
            resolved = context.lookup(lookup_reference).contents
            if require_schema and not isinstance(resolved, (dict, bool)):
                raise InvalidKeywordError(
                    f"JSON Schema reference {json.dumps(reference)} does not target a schema"
                )
            return resolved
        except Unresolvable as exc:
            raise InvalidSchemaError(
                f"Unresolved JSON Schema reference {json.dumps(reference)}"
            ) from exc
