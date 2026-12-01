"""Inline internal JSON Schema ``$ref`` pointers.

Python counterpart of the TypeScript SDK's ``dereferenceJsonSchema``
(``ts/packages/core/src/utils/jsonSchema.ts``). Hand-rolled schema walkers in
the SDK (e.g. the file-upload/download substitution in
:mod:`composio.core.models._files`) recurse through ``properties``/``anyOf``/
``oneOf``/``allOf``/``items`` but do not dereference ``$ref``. The Composio API
emits tool parameter schemas with ``$ref``/``$defs`` indirection (``GMAIL_GET_
ATTACHMENT`` is the canonical shape), so a ``file_uploadable``/``file_
downloadable`` flag reachable only through a reference is silently missed.

Reference resolution follows schema-valued keywords. Annotation payloads and
literal values are copied without interpreting their contents as schemas.
"""

from __future__ import annotations

import re
import typing as t
from urllib.parse import unquote

from composio.exceptions import JSONSchemaRefResolutionError
from composio.utils.logging import get as get_logger
from composio.utils.schema_positions import (
    ANNOTATION_KEYWORDS,
    json_values_equal,
    SchemaPosition,
    dialect_child_position,
    json_schema_draft,
)

logger = get_logger()

# A ``$ref`` chain longer than this, or object nesting deeper than this, is
# treated as pathological (cyclic data, a billion-laughs-style schema) and
# raises rather than exhausting the interpreter's recursion limit. The caps
# fire in both strict and lenient modes — leniency applies to *unresolvable*
# refs, not to runaway expansion.
MAX_REF_CHAIN_DEPTH = 100
MAX_NODE_DEPTH = 512
# Bounds the nodes one ``dereference_json_schema`` call visits. Inlining copies
# a target once per ``$ref`` to it, so ``$defs`` whose entries each reference
# the next one twice expand exponentially while staying under both depth caps.
# The largest recorded Composio schemas visit about 2,600 nodes.
MAX_DEREFERENCED_NODES = 100_000

# In-band hint attached to the sentinel when lenient mode stands in for an
# unresolvable ``$ref``. Makes the degradation visible to an LLM reading the
# schema instead of leaving it a bare permissive object. Overridden by a
# caller-provided ``description`` sibling (Draft 2020-12 sibling-keyword merge).
UNRESOLVED_REF_DESCRIPTION = (
    "Schema shape unresolved at the source — validate loosely. "
    "See https://github.com/ComposioHQ/composio/issues/3307."
)

# Strategy when an internal ``$ref`` cannot be resolved.
# - ``"throw"`` (default): raise ``JSONSchemaRefResolutionError``. Right for
#   first-party / custom-tool schemas where a dangling ``$ref`` is a bug.
# - ``"sentinel"``: replace the node with a permissive object. Right for
#   schemas from an upstream service the caller cannot edit (the Composio API
#   ships some ``output_parameters`` with a ``$ref`` into ``#/$defs/...`` but no
#   ``$defs`` block — see https://github.com/ComposioHQ/composio/issues/3307).
UnresolvedRefStrategy = t.Literal["throw", "sentinel"]
UnresolvedRefReason = t.Literal["missing-target", "malformed-pointer"]

# Callback invoked once per replaced node in ``"sentinel"`` mode.
OnReplace = t.Callable[[str, "UnresolvedRefReason"], None]


def _cycle_break_sentinel() -> t.Dict[str, t.Any]:
    """A fresh permissive object used to break cycles / stand in for danglers."""
    return {"type": "object", "additionalProperties": True}


def _is_mapping(value: t.Any) -> bool:
    return isinstance(value, dict)


def _decode_pointer_segment(segment: str) -> str:
    # Order matters: ``~01`` must decode to ``~1`` (literal), not ``/``.
    return segment.replace("~1", "/").replace("~0", "~")


class _Resolution(t.NamedTuple):
    ok: bool
    value: t.Any = None
    reason: t.Optional[UnresolvedRefReason] = None
    failed_at: t.Optional[str] = None


def _try_resolve_pointer(root: t.Dict[str, t.Any], pointer: str) -> _Resolution:
    """Walk a local JSON Pointer (``#/a/b/0``) against ``root``.

    Returns a tagged result so the caller can distinguish a malformed pointer
    from a structurally valid pointer whose target is absent.
    """
    if pointer in ("#", ""):
        return _Resolution(ok=True, value=root)
    if not pointer.startswith("#/"):
        return _Resolution(ok=False, reason="malformed-pointer")
    if re.search(r"%(?![0-9a-fA-F]{2})", pointer):
        return _Resolution(ok=False, reason="malformed-pointer")
    try:
        fragment = unquote(pointer[2:], errors="strict")
    except UnicodeDecodeError:
        return _Resolution(ok=False, reason="malformed-pointer")

    cursor: t.Any = root
    for raw_segment in fragment.split("/"):
        if re.search(r"~(?:[^01]|$)", raw_segment):
            return _Resolution(ok=False, reason="malformed-pointer")
        segment = _decode_pointer_segment(raw_segment)
        if isinstance(cursor, list):
            if not re.fullmatch(r"0|[1-9][0-9]*", segment):
                return _Resolution(ok=False, reason="malformed-pointer")
            if len(segment) > len(str(len(cursor))):
                return _Resolution(ok=False, reason="missing-target", failed_at=segment)
            index = int(segment)
            if index >= len(cursor):
                return _Resolution(ok=False, reason="missing-target", failed_at=segment)
            cursor = cursor[index]
        elif isinstance(cursor, dict):
            if segment not in cursor:
                return _Resolution(ok=False, reason="missing-target", failed_at=segment)
            cursor = cursor[segment]
        else:
            return _Resolution(ok=False, reason="missing-target", failed_at=segment)
    return _Resolution(ok=True, value=cursor)


def _raise_resolution_error(pointer: str, resolution: _Resolution) -> t.NoReturn:
    if resolution.reason == "malformed-pointer":
        raise JSONSchemaRefResolutionError(
            f"Unsupported $ref pointer: {pointer}",
            meta={"ref": pointer},
        )
    meta: t.Dict[str, t.Any] = {"ref": pointer, "failed_at": resolution.failed_at}
    raise JSONSchemaRefResolutionError(
        f"Cannot resolve $ref {pointer}",
        meta=meta,
    )


def dereference_json_schema(
    schema: t.Any,
    *,
    on_unresolved: UnresolvedRefStrategy = "throw",
    on_replace: t.Optional[OnReplace] = None,
    on_cycle: t.Literal["sentinel", "throw"] = "sentinel",
) -> t.Any:
    """Inline internal ``$ref`` pointers (``#/$defs/...`` and legacy
    ``#/definitions/...``), returning a new schema; the input is never mutated.

    External refs (``http://``, ``https://``, …) are left untouched (and logged
    once for audit, since a downstream resolver fetching them could enable SSRF
    or local-file disclosure). Cycles — both ``$ref`` cycles and JS-object-style
    identity cycles — are broken with a permissive ``{"type": "object",
    "additionalProperties": True}`` sentinel. ``$defs``/``definitions`` are
    stripped from the returned root once everything is inlined.

    :param on_unresolved: see :data:`UnresolvedRefStrategy`.
    :param on_replace: invoked once per replaced node in ``"sentinel"`` mode,
        with the original pointer and the reason it could not be resolved.
    :raises JSONSchemaRefResolutionError: on malformed pointers or missing
        targets (strict mode only), or chains, nesting, or expansion past the
        safety caps (both modes).
    """
    if not _is_mapping(schema):
        return schema

    from composio.exceptions import InvalidSchemaError
    from composio.utils.schema_references import SchemaReferenceResolver

    root = t.cast(t.Dict[str, t.Any], schema)
    resolver = SchemaReferenceResolver(root)
    root_draft = json_schema_draft(root)
    dialect = root.get("$schema", "")
    ignores_siblings = isinstance(dialect, str) and any(
        draft in dialect for draft in ("draft-04", "draft-06", "draft-07")
    )
    # Identity-based cycle guard for the *current* walk path. Python doesn't
    # suffer JS-style prototype pollution, so unlike the TS port there's no
    # need to filter ``__proto__``/``constructor`` keys while cloning.
    visiting: t.Set[int] = set()
    visited = 0

    def cycle_replacement() -> t.Dict[str, t.Any]:
        if on_cycle == "throw":
            raise JSONSchemaRefResolutionError(
                "JSON Schema finite projection cannot represent recursive references"
            )
        return _cycle_break_sentinel()

    # ``walk`` uses explicit loops (not comprehensions) so each level of schema
    # nesting costs exactly one Python stack frame. That keeps ``MAX_NODE_DEPTH``
    # the binding limit under the interpreter's default recursion ceiling, so a
    # pathologically deep schema fails with our typed error rather than a bare
    # ``RecursionError`` (which is also caught at the call site as a backstop).
    def walk(
        node: t.Any,
        chain_depth: int,
        node_depth: int,
        position: SchemaPosition = "schema",
        ignores_siblings: bool = ignores_siblings,
    ) -> t.Any:
        nonlocal visited
        if node_depth >= MAX_NODE_DEPTH:
            raise JSONSchemaRefResolutionError(
                f"JSON Schema node depth exceeded cap ({MAX_NODE_DEPTH})"
            )
        visited += 1
        if visited > MAX_DEREFERENCED_NODES:
            raise JSONSchemaRefResolutionError(
                f"JSON Schema $ref expansion exceeded node cap ({MAX_DEREFERENCED_NODES})"
            )

        if isinstance(node, list):
            node_id = id(node)
            if node_id in visiting:
                return cycle_replacement()
            visiting.add(node_id)
            try:
                cloned_list: t.List[t.Any] = []
                for item in node:
                    cloned_list.append(
                        walk(
                            item,
                            chain_depth,
                            node_depth + 1,
                            "schema" if position == "schema-array" else "value",
                            ignores_siblings,
                        )
                    )
                return cloned_list
            finally:
                visiting.discard(node_id)

        if not _is_mapping(node):
            return node

        node_id = id(node)
        if node_id in visiting:
            return cycle_replacement()
        visiting.add(node_id)
        try:
            declaration = node.get("$schema") if position == "schema" else None
            if isinstance(declaration, str):
                ignores_siblings = any(
                    draft in declaration
                    for draft in ("draft-04", "draft-06", "draft-07")
                )
            ref = node.get("$ref") if position == "schema" else None
            ref = ref if isinstance(ref, str) else None

            scoped_target = None
            scoped_resolved = False
            if ref is not None:
                try:
                    scoped_target = resolver.resolve(ref, node, require_schema=False)
                    scoped_resolved = True
                except InvalidSchemaError:
                    pass
            if ref is None or (not ref.startswith("#") and not scoped_resolved):
                if ref is not None:
                    logger.warning("Leaving external $ref untouched: %s", ref)
                cloned: t.Dict[str, t.Any] = {}
                for key, value in node.items():
                    if node_depth == 0 and key in ("$defs", "definitions"):
                        continue
                    cloned[key] = walk(
                        value,
                        chain_depth,
                        node_depth + 1,
                        dialect_child_position(position, key, value, root_draft),
                        ignores_siblings,
                    )
                return cloned

            if chain_depth >= MAX_REF_CHAIN_DEPTH:
                raise JSONSchemaRefResolutionError(
                    f"JSON Schema $ref chain exceeded depth cap "
                    f"({MAX_REF_CHAIN_DEPTH}): {ref}",
                    meta={"ref": ref},
                )
            resolution = (
                _Resolution(ok=True, value=scoped_target)
                if scoped_resolved
                else _try_resolve_pointer(root, ref)
            )
            if resolution.ok:
                target: t.Any = resolution.value
            elif on_unresolved == "sentinel":
                if on_replace is not None and resolution.reason is not None:
                    on_replace(ref, resolution.reason)
                target = {
                    **_cycle_break_sentinel(),
                    "description": UNRESOLVED_REF_DESCRIPTION,
                }
            else:
                _raise_resolution_error(ref, resolution)

            resolved = walk(
                target, chain_depth + 1, node_depth + 1, "schema", ignores_siblings
            )

            siblings = {key: value for key, value in node.items() if key != "$ref"}
            if not siblings or ignores_siblings or resolved is False:
                return resolved
            cloned_siblings = {}
            for key, value in siblings.items():
                if node_depth == 0 and key in ("$defs", "definitions"):
                    continue
                cloned_siblings[key] = walk(
                    value,
                    chain_depth,
                    node_depth + 1,
                    dialect_child_position("schema", key, value, root_draft),
                    ignores_siblings,
                )
            if resolved is True:
                return cloned_siblings or True
            if not _is_mapping(resolved):
                return resolved
            target_assertions = {
                key: value
                for key, value in resolved.items()
                if key not in ANNOTATION_KEYWORDS
            }
            sibling_assertions = {
                key: value
                for key, value in cloned_siblings.items()
                if key not in ANNOTATION_KEYWORDS
            }
            distinct_assertions = bool(
                target_assertions and sibling_assertions
            ) and not json_values_equal(target_assertions, sibling_assertions)
            if distinct_assertions:
                annotations = {
                    key: value
                    for key, value in {**resolved, **cloned_siblings}.items()
                    if key in ANNOTATION_KEYWORDS
                }
                controls = {
                    key: cloned_siblings[key]
                    for key in ("$schema", "$id", "id", "$anchor", "$recursiveAnchor")
                    if key in cloned_siblings
                }
                return {**annotations, **controls, "allOf": [resolved, cloned_siblings]}
            return {**resolved, **cloned_siblings}
        finally:
            visiting.discard(node_id)

    try:
        out = walk(root, 0, 0)
    except RecursionError as exc:
        raise JSONSchemaRefResolutionError(
            "JSON Schema nesting too deep to dereference"
        ) from exc
    if _is_mapping(out):
        out.pop("$defs", None)
        out.pop("definitions", None)
    return out
