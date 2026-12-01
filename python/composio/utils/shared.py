"""
Shared utils.
"""

import copy
import dataclasses
import hashlib
import json
import keyword
import typing as t
import uuid
from inspect import Parameter

from pydantic import BaseModel, Field, create_model
from pydantic.fields import FieldInfo

from composio.exceptions import InvalidParams, InvalidSchemaError
from composio.utils.json_schema import MAX_NODE_DEPTH
from composio.utils.logging import get as get_logger
from composio.utils.schema_converter import (
    _ASSERTION_KEYWORDS,
    CONTAINER_TYPE,
    FALLBACK_VALUES,
    PYDANTIC_TYPE_TO_PYTHON_TYPE,
    _compile_pattern_property,
    _iter_reachable_schemas,
    _validate_json_schema,
    _with_exact_validation,
    apply_object_policy,
    json_schema_from_pydantic_type,
    json_schema_to_pydantic_type,
    prepare_json_schema_object_policy,
)
from composio.utils.schema_extensions import suppress_schema_defaults
from composio.utils.schema_positions import (
    SchemaDraft,
    SchemaPosition,
    dialect_child_position,
    json_schema_draft,
    keyword_is_active,
)
from composio.utils.schema_references import SchemaReferenceResolver

logger = get_logger(__name__)

# Re-export for backward compatibility
__all__ = [
    "json_schema_to_pydantic_type",
    "json_schema_from_pydantic_type",
    "prepare_json_schema_object_policy",
    "PYDANTIC_TYPE_TO_PYTHON_TYPE",
    "CONTAINER_TYPE",
    "FALLBACK_VALUES",
    "json_schema_to_pydantic_field",
    "json_schema_to_fields_dict",
    "json_schema_to_model",
    "pydantic_model_from_param_schema",
    "get_signature_format_from_schema_params",
    "get_pydantic_signature_format_from_schema_params",
    "generate_request_id",
    "ToolSchemaAliases",
    "alias_tool_input_schema",
    "restore_tool_arguments",
    "substitute_reserved_python_keywords",
    "reinstate_reserved_python_keywords",
    "normalize_tool_arguments",
    "validate_and_serialize_tool_arguments",
]

reserved_names = ["validate"]

_OBJ_MARKER = "-_object_-"
_ARR_MARKER = "-_array_-"
_ITEMS_MARKER = "-_items_-"
_TUPLE_MARKER = "-_tuple_-"
_MAX_PROVIDER_ALIAS_LENGTH = 64
_MISSING_ARGUMENT = object()


def normalize_tool_arguments(arguments: t.Any) -> t.Dict[str, t.Any]:
    """Coerce model-supplied tool arguments into a dict.

    Models (and some MCP transports) occasionally emit tool-call arguments as a
    JSON string instead of a dict, which breaks execution with errors such as
    ``tool_use.input: Input should be a valid dictionary``. This is the single
    coercion every provider routes through so behaviour is identical everywhere.

    See https://github.com/ComposioHQ/composio/issues/2406.

    - ``None`` becomes ``{}`` (some models send no arguments for no-arg tools).
    - A dict is returned unchanged.
    - A string is JSON-parsed; an empty / whitespace-only string becomes ``{}``.
    - Anything that does not resolve to a dict (lists, primitives, unparseable
      strings, JSON that parses to a non-object) raises :class:`InvalidParams`.

    :param arguments: Raw arguments as received from the model / framework.
    :return: The normalized arguments as a dict.
    :raises InvalidParams: If the arguments cannot be resolved to a dict.
    """
    if arguments is None:
        return {}

    if isinstance(arguments, str):
        stripped = arguments.strip()
        if not stripped:
            return {}
        try:
            parsed = json.loads(stripped)
        except json.JSONDecodeError as e:
            raise InvalidParams(
                f"Tool arguments were provided as a string that is not valid JSON: {e}"
            ) from e
        return _as_dict(parsed)

    return _as_dict(arguments)


def _as_dict(value: t.Any) -> t.Dict[str, t.Any]:
    if isinstance(value, dict):
        return value
    raise InvalidParams(
        f"Tool arguments must resolve to an object, received {type(value).__name__}"
    )


def validate_and_serialize_tool_arguments(
    args_schema: t.Type[BaseModel],
    arguments: t.Dict[str, t.Any],
) -> t.Dict[str, t.Any]:
    """Validate provider arguments and serialize only values the backend should see.

    Pydantic models use ``None`` for optional fields that were not supplied, so a
    plain ``model_dump()`` changes omission into an explicit null. Conversely,
    ``exclude_unset=True`` also drops defaults declared by the source JSON Schema.
    The source default plan supplies valid defaults before parsing, so each
    selected model's ``model_fields_set`` preserves aliases, explicit nulls,
    defaults, and validated dynamic extras.
    """
    validated = args_schema.model_validate(arguments)
    return t.cast(
        t.Dict[str, t.Any],
        _serialize_present_arguments(
            validated,
            validated.model_dump(mode="python", by_alias=True),
            arguments,
        ),
    )


def _model_field_aliases(
    model: t.Type[BaseModel],
) -> t.Dict[str, t.Tuple[str, FieldInfo]]:
    fields = {}
    for name, field in model.model_fields.items():
        alias = field.serialization_alias or field.alias
        fields[alias if isinstance(alias, str) else name] = (name, field)
    return fields


def _serialize_present_arguments(
    validated: t.Any,
    serialized: t.Any,
    supplied: t.Any,
) -> t.Any:
    """Recursively remove values Pydantic added for omitted optional fields."""
    if supplied is _MISSING_ARGUMENT:
        return serialized

    if isinstance(validated, BaseModel) and isinstance(serialized, dict):
        fields = _model_field_aliases(type(validated))
        included_fields = set(validated.model_fields_set)
        supplied_values = supplied if isinstance(supplied, dict) else {}
        result: t.Dict[str, t.Any] = {}
        for key, value in serialized.items():
            field = fields.get(key)
            if field is not None:
                name, _ = field
                if name not in included_fields:
                    continue
                child_validated = getattr(validated, name)
                if key in supplied_values:
                    child_supplied = supplied_values[key]
                elif name in supplied_values:
                    child_supplied = supplied_values[name]
                else:
                    child_supplied = _MISSING_ARGUMENT
            else:
                extra = validated.model_extra
                if extra is None or key not in extra:
                    continue
                child_validated = extra[key]
                child_supplied = supplied_values.get(key, _MISSING_ARGUMENT)
            result[key] = _serialize_present_arguments(
                child_validated,
                value,
                child_supplied,
            )
        return result

    if isinstance(serialized, dict):
        supplied_values = supplied if isinstance(supplied, dict) else {}
        validated_values = validated if isinstance(validated, dict) else {}
        return {
            key: _serialize_present_arguments(
                validated_values.get(key, _MISSING_ARGUMENT),
                value,
                supplied_values.get(key, _MISSING_ARGUMENT),
            )
            for key, value in serialized.items()
            if key in supplied_values or key in validated_values
        }

    if isinstance(serialized, (list, tuple)):
        supplied_items = supplied if isinstance(supplied, (list, tuple)) else ()
        validated_items = validated if isinstance(validated, (list, tuple)) else ()
        items = [
            _serialize_present_arguments(
                validated_items[index]
                if index < len(validated_items)
                else _MISSING_ARGUMENT,
                value,
                supplied_items[index]
                if index < len(supplied_items)
                else _MISSING_ARGUMENT,
            )
            for index, value in enumerate(serialized)
        ]
        return tuple(items) if isinstance(serialized, tuple) else items

    return serialized


def _make_safe_name(name: str) -> str:
    """Append ``_rs`` to a Python keyword so it can be used as a parameter name."""
    return f"{name}_rs"


def _make_python_identifier(name: str) -> str:
    if keyword.iskeyword(name):
        return _make_safe_name(name)

    safe = "".join(
        char if (char.isascii() and (char.isalnum() or char == "_")) else "_"
        for char in name
    )
    if not safe:
        safe = "param"
    if safe[0].isdigit() or safe[0] == "_":
        safe = f"param_{safe.lstrip('_') or 'value'}"
    if len(safe) > _MAX_PROVIDER_ALIAS_LENGTH:
        hash_suffix = hashlib.sha256(name.encode()).hexdigest()[:8]
        safe = (
            f"{safe[: _MAX_PROVIDER_ALIAS_LENGTH - len(hash_suffix) - 1]}_{hash_suffix}"
        )
    return safe


@dataclasses.dataclass(frozen=True)
class ToolSchemaAliases:
    """Provider-visible schema plus mapping back to backend argument names."""

    schema: t.Dict[str, t.Any]
    aliases: t.Dict[str, t.Any]

    def restore_arguments(self, arguments: dict) -> dict:
        return restore_tool_arguments(arguments, self.aliases)


def alias_tool_input_schema(schema: t.Dict) -> ToolSchemaAliases:
    """Alias tool input schema keys so they are valid Python parameter names.

    Returns a :class:`ToolSchemaAliases` object containing a deep-copied schema
    for provider/framework exposure and a reverse alias map for restoring model
    arguments before calling the backend executor.

    Python keywords keep the historical ``_rs`` suffix (``from`` becomes
    ``from_rs``). Other names that cannot be used as Python identifiers are
    converted to Pydantic-safe identifiers and long aliases are capped at 64
    characters so the same provider-facing schema is accepted by
    Anthropic-style tool schema validators. Internal JSON Schema references are
    inlined before aliasing so referenced object properties are exposed through
    the same safe names. If two properties would expose the same alias, an
    :class:`InvalidSchemaError` is raised instead of guessing.
    """
    effective = prepare_json_schema_object_policy(schema)
    nodes = list(_iter_reachable_schemas(effective, effective))
    if not any(
        _make_python_identifier(name) != name
        for node in nodes
        for name in node.get("properties", {})
    ):
        return ToolSchemaAliases(schema=effective, aliases={})
    for node in nodes:
        draft = json_schema_draft(node, json_schema_draft(effective))
        for schema_keyword in ("unevaluatedProperties", "unevaluatedItems"):
            target = node.get(schema_keyword)
            if (
                keyword_is_active(schema_keyword, draft)
                and isinstance(target, dict)
                and any(
                    _make_python_identifier(name) != name
                    for candidate in _iter_reachable_schemas(target, effective)
                    for name in candidate.get("properties", {})
                )
            ):
                raise InvalidSchemaError(
                    f"Aliasing property names inside {schema_keyword} is not supported"
                )
    resolver = SchemaReferenceResolver(effective)

    def inline(
        value: t.Any,
        position: SchemaPosition = "schema",
        active: t.FrozenSet[int] = frozenset(),
        depth: int = 0,
        draft: SchemaDraft = "7",
    ) -> t.Any:
        if position == "value":
            return copy.deepcopy(value)
        if depth >= MAX_NODE_DEPTH:
            raise InvalidSchemaError(
                "Tool argument alias projection exceeds schema depth limit"
            )
        if isinstance(value, list):
            return [
                inline(
                    child,
                    "schema" if position == "schema-array" else "value",
                    active,
                    depth + 1,
                    draft,
                )
                for child in value
            ]
        if not isinstance(value, dict):
            return value
        if position == "schema":
            draft = json_schema_draft(value, draft)
        if id(value) in active:
            raise InvalidSchemaError(
                "Tool argument alias projection cannot inline recursive renamed properties"
            )
        active = active | {id(value)}
        reference = value.get("$ref") if position == "schema" else None
        if isinstance(reference, str):
            target = inline(
                resolver.resolve(reference, value), "schema", active, depth + 1, draft
            )
            siblings = {
                key: child
                for key, child in value.items()
                if key not in ("$ref", "$defs", "definitions")
            }
            old_dialect = effective.get("$schema", "")
            if not siblings or any(
                draft in old_dialect for draft in ("draft-04", "draft-06", "draft-07")
            ):
                return target
            return {
                "allOf": [target, inline(siblings, "schema", active, depth + 1, draft)]
            }
        return {
            key: inline(
                child,
                dialect_child_position(position, key, child, draft),
                active,
                depth + 1,
                draft,
            )
            for key, child in value.items()
            if position != "schema" or key not in ("$defs", "definitions")
        }

    aliased_schema = inline(effective)
    schema_params, aliases = _alias_schema_properties(aliased_schema)
    _reject_literal_alias_projections(schema_params, aliases, {})
    return ToolSchemaAliases(schema=schema_params, aliases=aliases)


def _literal_changes_under_aliases(value: t.Any, objects: dict, items: dict) -> bool:
    """Check both source and wire names at the exact positions restoration uses."""
    if not objects and not items:
        return False
    if isinstance(value, list):
        for index, child in enumerate(value):
            mapping = items.get(f"{_TUPLE_MARKER}{index}", items)
            if _literal_changes_under_aliases(
                child, mapping, mapping.get(_ITEMS_MARKER, {})
            ):
                return True
        return False
    if not isinstance(value, dict):
        return False
    renames = {
        wire: original
        for wire, original in objects.items()
        if isinstance(original, str) and wire != original
    }
    originals = set(renames.values())
    for name, child in value.items():
        if name in renames or name in originals:
            return True
        if _literal_changes_under_aliases(
            child,
            objects.get(f"{name}{_OBJ_MARKER}", {}),
            objects.get(f"{name}{_ARR_MARKER}", {}),
        ):
            return True
    return False


def _reject_literal_alias_projections(
    schema: t.Any, objects: dict, items: dict, draft: SchemaDraft = "7"
) -> None:
    """An ancestor literal must agree with every nested inverse argument mapping."""
    if not isinstance(schema, dict) or not (objects or items):
        return
    draft = json_schema_draft(schema, draft)
    literals = [schema["const"]] if "const" in schema else []
    if isinstance(schema.get("enum"), list):
        literals.extend(schema["enum"])
    if any(_literal_changes_under_aliases(value, objects, items) for value in literals):
        raise InvalidSchemaError(
            "Aliasing property names changes const/enum object data"
        )
    for key in ("allOf", "anyOf", "oneOf", "if", "then", "else", "not"):
        value = schema.get(key)
        for child in value if isinstance(value, list) else [value]:
            _reject_literal_alias_projections(child, objects, items, draft)
    for key in ("dependencies", "dependentSchemas"):
        if keyword_is_active(key, draft) and isinstance(schema.get(key), dict):
            for child in schema[key].values():
                _reject_literal_alias_projections(child, objects, items, draft)
    for name, child in (schema.get("properties") or {}).items():
        _reject_literal_alias_projections(
            child,
            objects.get(f"{name}{_OBJ_MARKER}", {}),
            objects.get(f"{name}{_ARR_MARKER}", {}),
            draft,
        )
    children = (
        schema.get("prefixItems")
        if keyword_is_active("prefixItems", draft)
        and isinstance(schema.get("prefixItems"), list)
        else schema.get("items")
    )
    if isinstance(children, list):
        for index, child in enumerate(children):
            mapping = items.get(f"{_TUPLE_MARKER}{index}", items)
            _reject_literal_alias_projections(
                child, mapping, mapping.get(_ITEMS_MARKER, {}), draft
            )
    elif isinstance(children, dict):
        _reject_literal_alias_projections(
            children, items, items.get(_ITEMS_MARKER, {}), draft
        )


def _alias_schema_properties(
    schema: t.Dict[str, t.Any],
    inherited: SchemaDraft = "7",
    closed_namespace: bool = False,
    inherited_names: t.Optional[t.Dict[str, str]] = None,
) -> t.Tuple[dict, dict]:
    draft = json_schema_draft(schema, inherited)
    closed_namespace = closed_namespace or schema.get("additionalProperties") is False
    scope_names = dict(inherited_names or {})
    scope_names.update(_check_composition_aliases(schema, draft, closed_namespace))
    aliases: t.Dict[str, t.Any] = {}
    for schema_keyword in (
        "anyOf",
        "oneOf",
        "allOf",
        "dependentSchemas",
        "dependencies",
    ):
        if not keyword_is_active(schema_keyword, draft):
            continue
        branches = schema.get(schema_keyword)
        if isinstance(branches, dict):
            aliased_branches = {}
            for name, branch in branches.items():
                if isinstance(branch, dict):
                    branch, branch_aliases = _alias_schema_properties(
                        branch, draft, closed_namespace, scope_names
                    )
                    _merge_aliases(aliases, branch_aliases)
                aliased_branches[name] = branch
            schema[schema_keyword] = aliased_branches
        elif isinstance(branches, list):
            for index, branch in enumerate(branches):
                if isinstance(branch, dict):
                    branches[index], branch_aliases = _alias_schema_properties(
                        branch, draft, closed_namespace, scope_names
                    )
                    _merge_aliases(aliases, branch_aliases)
    for schema_keyword in ("if", "then", "else", "not"):
        branch = schema.get(schema_keyword)
        if isinstance(branch, dict):
            schema[schema_keyword], branch_aliases = _alias_schema_properties(
                branch, draft, closed_namespace, scope_names
            )
            _merge_aliases(aliases, branch_aliases)

    if "required" in schema:
        reverse = {original: safe for safe, original in scope_names.items()}
        schema["required"] = [reverse.get(name, name) for name in schema["required"]]

    properties = schema.get("properties")
    if not isinstance(properties, dict):
        return schema, aliases

    aliased_properties: t.Dict[str, t.Any] = {}

    for original_name, property_schema in properties.items():
        safe_name = _make_python_identifier(original_name)
        nested_object_aliases: t.Dict[str, t.Any] = {}
        nested_array_aliases: t.Dict[str, t.Any] = {}
        if isinstance(property_schema, dict):
            property_schema, nested_object_aliases = _alias_nested_object_schema(
                property_schema, draft
            )
            property_schema, nested_array_aliases = _alias_nested_array_schema(
                property_schema, draft
            )

        aliased_properties[safe_name] = property_schema
        property_aliases: t.Dict[str, t.Any] = {}
        if safe_name != original_name or nested_object_aliases or nested_array_aliases:
            property_aliases[safe_name] = original_name
        if nested_object_aliases:
            property_aliases[f"{safe_name}{_OBJ_MARKER}"] = nested_object_aliases
        if nested_array_aliases:
            property_aliases[f"{safe_name}{_ARR_MARKER}"] = nested_array_aliases
        _merge_aliases(aliases, property_aliases)

    schema["properties"] = aliased_properties
    return schema, aliases


def _merge_aliases(target: dict, incoming: dict) -> None:
    for name, original in incoming.items():
        if name not in target:
            target[name] = original
        elif isinstance(original, dict) and isinstance(target[name], dict):
            _merge_aliases(target[name], original)
        elif target[name] != original:
            raise InvalidSchemaError(
                f"Tool input schema has conflicting Python parameter alias {name!r}"
            )


def _check_composition_aliases(
    schema: dict, inherited: SchemaDraft = "7", closed_namespace: bool = False
) -> t.Dict[str, str]:
    names: t.Dict[str, str] = {}
    nodes: t.List[dict] = []
    closed_nodes: t.Set[int] = set()

    def collect(
        node: t.Any, inherited: SchemaDraft = inherited, closed_namespace: bool = False
    ) -> None:
        if not isinstance(node, dict):
            return
        nodes.append(node)
        closed_namespace = closed_namespace or node.get("additionalProperties") is False
        if closed_namespace:
            closed_nodes.add(id(node))
        draft = json_schema_draft(node, inherited)
        properties = node.get("properties", {})
        if isinstance(properties, dict):
            for name in properties:
                safe = _make_python_identifier(name)
                if safe in names and names[safe] != name:
                    raise InvalidSchemaError(
                        "Tool input schema property names produce a duplicate Python "
                        f"parameter alias {safe!r}"
                    )
                names[safe] = name
        for schema_keyword in ("anyOf", "oneOf", "allOf"):
            for branch in node.get(schema_keyword, []):
                collect(branch, draft, closed_namespace)
        for schema_keyword in ("if", "then", "else", "not"):
            collect(node.get(schema_keyword), draft, closed_namespace)
        for schema_keyword in ("dependentSchemas", "dependencies"):
            if not keyword_is_active(schema_keyword, draft):
                continue
            branches = node.get(schema_keyword)
            if isinstance(branches, dict):
                for branch in branches.values():
                    collect(branch, draft, closed_namespace)

    collect(schema, closed_namespace=closed_namespace)
    for safe_name, original_name in names.items():
        if safe_name == original_name:
            continue
        for node in nodes:
            additional = node.get("additionalProperties")
            if id(node) not in closed_nodes and (
                additional is True or isinstance(additional, dict)
            ):
                raise InvalidSchemaError(
                    "Aliasing property names changes an open argument namespace"
                )
            literals = [node["const"]] if "const" in node else []
            if isinstance(node.get("enum"), list):
                literals.extend(node["enum"])
            if any(
                isinstance(literal, dict)
                and (original_name in literal or safe_name in literal)
                for literal in literals
            ):
                raise InvalidSchemaError(
                    "Aliasing property names changes const/enum object data"
                )
            for dependency_keyword in (
                "dependentRequired",
                "dependentSchemas",
                "dependencies",
            ):
                dependencies = node.get(dependency_keyword)
                if keyword_is_active(
                    dependency_keyword, json_schema_draft(node, inherited)
                ) and isinstance(dependencies, dict):
                    dependency_names = [
                        name
                        for trigger, requirement in dependencies.items()
                        for name in (
                            trigger,
                            *(requirement if isinstance(requirement, list) else []),
                        )
                    ]
                    if any(
                        _make_python_identifier(name) != name
                        for name in dependency_names
                    ):
                        raise InvalidSchemaError(
                            "Aliasing property names changes active dependency constraints"
                        )
                    if (
                        original_name in dependencies
                        or safe_name in dependencies
                        or any(
                            isinstance(required, list)
                            and (original_name in required or safe_name in required)
                            for required in dependencies.values()
                        )
                    ):
                        raise InvalidSchemaError(
                            "Aliasing property names changes active dependency constraints"
                        )
            property_names = node.get("propertyNames")
            if isinstance(property_names, (bool, dict)):
                validate = _validate_json_schema(property_names, schema)

                def accepts(name: str) -> bool:
                    try:
                        validate(name)
                        return True
                    except ValueError:
                        return False

                if accepts(original_name) != accepts(safe_name):
                    raise InvalidSchemaError(
                        f"Aliasing {original_name!r} changes propertyNames semantics"
                    )
            for pattern, pattern_schema in (
                node.get("patternProperties") or {}
            ).items():
                matches = _compile_pattern_property(pattern)
                if matches(safe_name):
                    raise InvalidSchemaError(
                        "Aliasing property names conflicts with a pattern argument namespace"
                    )
                if pattern_schema is True or (
                    isinstance(pattern_schema, dict)
                    and not (_ASSERTION_KEYWORDS | {"format"}).intersection(
                        pattern_schema
                    )
                ):
                    continue
                if matches(original_name) != matches(safe_name):
                    raise InvalidSchemaError(
                        f"Aliasing {original_name!r} changes patternProperties semantics"
                    )

    return names


def _alias_nested_object_schema(
    property_schema: t.Dict[str, t.Any],
    inherited: SchemaDraft = "7",
) -> t.Tuple[dict, dict]:
    return _alias_schema_properties(property_schema, inherited)


def _alias_nested_array_schema(
    property_schema: t.Dict[str, t.Any],
    inherited: SchemaDraft = "7",
) -> t.Tuple[dict, dict]:
    draft = json_schema_draft(property_schema, inherited)
    aliases: t.Dict[str, t.Any] = {}
    for schema_keyword in ("anyOf", "oneOf", "allOf"):
        for branch in property_schema.get(schema_keyword, []):
            if isinstance(branch, dict):
                _, branch_aliases = _alias_nested_array_schema(branch, draft)
                _merge_aliases(aliases, branch_aliases)
    items_schema = property_schema.get("items")
    if isinstance(items_schema, dict):
        aliased_items, object_aliases = _alias_schema_properties(items_schema, draft)
        _, array_aliases = _alias_nested_array_schema(aliased_items, draft)
        if array_aliases:
            object_aliases[_ITEMS_MARKER] = array_aliases
        _merge_aliases(aliases, object_aliases)
        property_schema["items"] = aliased_items
    else:
        tuple_schemas = (
            property_schema.get("prefixItems", items_schema)
            if keyword_is_active("prefixItems", draft)
            else items_schema
        )
        if isinstance(tuple_schemas, list):
            for index, item in enumerate(tuple_schemas):
                if isinstance(item, dict):
                    _, object_aliases = _alias_schema_properties(item, draft)
                    _, array_aliases = _alias_nested_array_schema(item, draft)
                    if array_aliases:
                        object_aliases[_ITEMS_MARKER] = array_aliases
                    if object_aliases:
                        aliases[f"{_TUPLE_MARKER}{index}"] = object_aliases
    return property_schema, aliases


def restore_tool_arguments(request: dict, aliases: dict) -> dict:
    """Restore provider-visible argument aliases back to backend schema names.

    Modifies *request* in-place and returns it.
    """
    alias_keys = [key for key in aliases if isinstance(aliases[key], str)]
    for clean_key in sorted(alias_keys, reverse=True):
        if clean_key not in request:
            continue

        original_name = aliases.get(clean_key, clean_key)
        if original_name != clean_key and original_name in request:
            raise InvalidParams(
                f"Tool arguments contain both alias {clean_key!r} and original name {original_name!r}"
            )

        original_value = request.pop(clean_key)
        object_aliases = aliases.get(f"{clean_key}{_OBJ_MARKER}", {})
        array_aliases = aliases.get(f"{clean_key}{_ARR_MARKER}", {})
        if object_aliases and isinstance(original_value, dict):
            original_value = restore_tool_arguments(
                request=original_value,
                aliases=object_aliases,
            )
        if array_aliases and isinstance(original_value, list):
            original_value = [
                _restore_array_item(item, array_aliases, index)
                for index, item in enumerate(original_value)
            ]
        request[aliases.get(clean_key, clean_key)] = original_value
    return request


def _restore_array_item(item: t.Any, aliases: dict, index: int) -> t.Any:
    item_aliases = aliases.get(f"{_TUPLE_MARKER}{index}", aliases)
    if isinstance(item, dict):
        return restore_tool_arguments(item, item_aliases)
    if isinstance(item, list) and _ITEMS_MARKER in item_aliases:
        return [
            _restore_array_item(value, item_aliases[_ITEMS_MARKER], item_index)
            for item_index, value in enumerate(item)
        ]
    return item


def substitute_reserved_python_keywords(
    schema: t.Dict,
) -> t.Tuple[dict, dict]:
    """Replace unsafe JSON schema property names with Python parameter aliases.

    Backward-compatible wrapper around :func:`alias_tool_input_schema`.
    """
    aliased = alias_tool_input_schema(schema=schema)
    return aliased.schema, aliased.aliases


def reinstate_reserved_python_keywords(
    request: dict,
    keywords: dict,
) -> dict:
    """Reverse the substitution performed by :func:`substitute_reserved_python_keywords`.

    Modifies *request* **in-place** and returns it.
    """
    return restore_tool_arguments(request=request, aliases=keywords)


def json_schema_to_pydantic_field(
    name: str,
    json_schema: t.Union[t.Dict[str, t.Any], bool],
    required: t.List[str],
    skip_default: bool = False,
    *,
    root_schema: t.Optional[t.Dict[str, t.Any]] = None,
) -> t.Tuple[str, t.Type, FieldInfo]:
    """
    Converts a JSON schema property to a Pydantic field definition.

    :param name: The field name.
    :param json_schema: The JSON schema property.
    :param required: List of required properties.
    :param root_schema: Full schema document used to resolve local references.
    :return: A Pydantic field definition.
    """
    # A property schema may be the literal `true`/`false` (JSON Schema
    # draft-06+); those carry no metadata, so read annotations from an empty
    # object and let `json_schema_to_pydantic_type` decide the type.
    if skip_default:
        json_schema = suppress_schema_defaults(json_schema)
        if root_schema is not None:
            root_schema = suppress_schema_defaults(root_schema)
    schema_object = json_schema if isinstance(json_schema, dict) else {}
    description = schema_object.get("description")
    if "oneOf" in schema_object:
        description = " | ".join(
            [
                option.get("description", "") if isinstance(option, dict) else ""
                for option in schema_object["oneOf"]
            ]
        )
        description = f"Any of the following options(separated by |): {description}"

    examples = schema_object.get("examples", [])
    default = schema_object.get("default")

    # Check if the field name is a reserved Pydantic name
    original_name = name
    if name in reserved_names or name.startswith("_"):
        name = f"field_{name.lstrip('_')}" if name.startswith("_") else f"{name}_"
        taken = (root_schema or {}).get("properties", {})
        while name in taken or name in reserved_names:
            name += "_"
        alias = original_name
    else:
        alias = None

    field = {
        "description": description,
        "examples": examples,
        "alias": alias,
    }
    field["default"] = ... if original_name in required else default

    return (
        name,
        t.cast(
            t.Type,
            json_schema_to_pydantic_type(
                json_schema=json_schema,
                root_schema=root_schema,
            ),
        ),
        Field(**field),  # type: ignore
    )


def json_schema_to_fields_dict(json_schema: t.Dict[str, t.Any]) -> t.Dict[str, t.Any]:
    """
    Converts a JSON schema to a dictionary of param name, and a tuple of type & Field.

    :param json_schema: The JSON schema to convert.
    :return: dict<str, tuple<<class 'type'>, Field>>

    Example Output:
    ```python
    {
        'owner': (<class 'str'>, FieldInfo(default=Ellipsis, description='The account owner of the repository.', extra={'examples': ([],)})),
        'repo': (<class 'str'>, FieldInfo(default=Ellipsis, description='The name of the repository without the `.git` extension.', extra={'examples': ([],)}))}
    }
    ```

    """
    field_definitions = {}
    for name, prop in json_schema.get("properties", {}).items():
        updated_name, pydantic_type, pydantic_field = json_schema_to_pydantic_field(
            name,
            prop,
            json_schema.get("required", []),
            root_schema=json_schema,
        )
        field_definitions[updated_name] = (pydantic_type, pydantic_field)
    return field_definitions  # type: ignore


def json_schema_to_model(
    json_schema: t.Dict[str, t.Any],
    skip_default: bool = False,
) -> t.Type[BaseModel]:
    """
    Converts a JSON schema to a Pydantic BaseModel class.

    :param json_schema: The JSON schema to convert.
    :param skip_default: Skip the default values when building field object
    :return: Pydantic `BaseModel` type
    """
    json_schema = prepare_json_schema_object_policy(json_schema)
    if skip_default:
        json_schema = prepare_json_schema_object_policy(
            suppress_schema_defaults(json_schema)
        )
    if not isinstance(json_schema.get("properties", {}), dict):
        raise InvalidSchemaError("Invalid JSON Schema properties: expected an object")
    model_name = json_schema.get("title")
    if model_name is None:
        model_name = "GeneratedModel"
    field_definitions = {}
    for name, prop in json_schema.get("properties", {}).items():
        updated_name, pydantic_type, pydantic_field = json_schema_to_pydantic_field(
            name,
            prop,
            json_schema.get("required", []),
            skip_default=False,
            root_schema=json_schema,
        )
        if not pydantic_field.is_required():
            # Keep the public field helper's native default, while owned
            # models let the source plan insert defaults before parsing.
            pydantic_field = FieldInfo.merge_field_infos(pydantic_field, default=None)
        field_definitions[updated_name] = (pydantic_type, pydantic_field)
    # The dynamic-key policy is shared with `json_schema_to_pydantic_type` so the
    # two entry points cannot disagree about which arguments survive conversion.
    base_model = create_model(model_name, **field_definitions)  # type: ignore
    # Exact acceptance is shared with `json_schema_to_pydantic_type` so every
    # Python entry point agrees with the Zod and Effect converters about which
    # inputs a schema admits.
    return _with_exact_validation(
        apply_object_policy(
            json_schema,
            base_model,
            model_name=model_name,
        ),
        json_schema,
        json_schema,
    )


def pydantic_model_from_param_schema(param_schema: t.Dict) -> t.Type:
    """
    Dynamically creates a Pydantic model from a schema dictionary.

    :param param_schema: Schema with 'title', 'properties', and optionally 'required' keys.
    :return: A Pydantic model class for the defined schema.

    :raised ValueError: Invalid 'type' for property or recursive model creation.

    Note: Requires global `schema_type_python_type_dict` for type mapping and
        `fallback_values` for default values.
    """
    required_fields = {}
    optional_fields = {}
    if "title" not in param_schema:
        raise ValueError(f"Missing 'title' in param_schema: {param_schema}")

    param_title = str(param_schema["title"]).replace(" ", "")
    required_props = param_schema.get("required", [])

    if param_schema.get("type") == "array":
        return t.cast(t.Type, json_schema_to_pydantic_type(param_schema))

    for prop_name, prop_info in param_schema.get("properties", {}).items():
        prop_object = prop_info if isinstance(prop_info, dict) else {}
        prop_type = prop_object.get("type")
        prop_title = prop_object.get("title", prop_name).replace(" ", "")
        fallback = (
            FALLBACK_VALUES.get(prop_type) if isinstance(prop_type, str) else None
        )
        prop_default = prop_object.get("default", fallback)
        signature_prop_type = t.cast(
            t.Type,
            json_schema_to_pydantic_type(
                json_schema=prop_info,
                root_schema=param_schema,
            ),
        )

        field_kwargs = {
            "description": prop_object.get(
                "description", prop_object.get("desc", prop_title)
            ),
        }

        # Add alias if the field name is a reserved Pydantic name
        if prop_name in reserved_names:
            field_kwargs["alias"] = prop_name
            field_kwargs["title"] = f"{prop_name}_"
        else:
            field_kwargs["title"] = prop_title

        if prop_name in required_props:
            required_fields[prop_name] = (
                signature_prop_type,
                Field(..., **field_kwargs),
            )
        else:
            optional_fields[prop_name] = (
                signature_prop_type,
                Field(default=prop_default, **field_kwargs),
            )

    if not required_fields and not optional_fields:
        # Nothing to materialize: let the shared converter pick the annotation
        # so `allOf`/`anyOf`/`$ref` and typeless assertions keep the same exact
        # validation and permissive materialization as the other entry points.
        return t.cast(t.Type, json_schema_to_pydantic_type(param_schema))

    model = create_model(  # type: ignore
        param_title,
        **required_fields,
        **optional_fields,
    )
    return _with_exact_validation(model, param_schema, param_schema)


def get_signature_format_from_schema_params(
    schema_params: t.Dict,
    skip_default: bool = False,
) -> t.List[Parameter]:
    """
    Get function parameters signature(with pydantic field definition as default values)
    from schema parameters. Works like:

    def demo_function(
        owner: str,
        repo: str),
    )

    :param schema_params: A dictionary object containing schema params, with keys [properties, required etc.].
    :return: List of required and optional parameters

    Output Format:
    [
        <Parameter "owner: str">,
        <Parameter "repo: str">
    ]
    """
    if skip_default:
        schema_params = suppress_schema_defaults(schema_params)
    default_parameters = []
    none_default_parameters = []

    required_params = schema_params.get("required", [])
    schema_params_object = schema_params.get("properties", {})
    for param_name, param_schema in schema_params_object.items():
        schema_object = param_schema if isinstance(param_schema, dict) else {}
        annotation = json_schema_to_pydantic_type(
            param_schema, root_schema=schema_params
        )
        param_type = schema_object.get("type")
        combiners = any(key in schema_object for key in ("oneOf", "anyOf"))
        if combiners:
            param_default = schema_object.get("default", "")
        elif isinstance(param_type, list):
            scalar_type = param_type[0] if len(param_type) == 1 else None
            param_default = schema_object.get(
                "default",
                FALLBACK_VALUES.get(scalar_type, "")
                if isinstance(scalar_type, str)
                else "",
            )
        elif isinstance(param_type, str) and param_type in FALLBACK_VALUES:
            param_default = schema_object.get("default", FALLBACK_VALUES[param_type])
        else:
            param_default = schema_object.get("default")

        default = param_default
        required = schema_object.get("required", False) or param_name in required_params
        if required:
            default = Parameter.empty

        if skip_default and not required:
            default = None

        parameter = Parameter(
            name=param_name,
            kind=Parameter.POSITIONAL_OR_KEYWORD,
            annotation=annotation,
            default=default,
        )
        if required:
            default_parameters.append(parameter)
            continue
        none_default_parameters.append(parameter)
    return default_parameters + none_default_parameters


def get_pydantic_signature_format_from_schema_params(
    schema_params: t.Dict,
    skip_default: bool = False,
) -> t.List[Parameter]:
    """
    Get function parameters signature(with pydantic field definition as default values)
    from schema parameters. Works like:

    def demo_function(
        owner: str=Field(..., description='The account owner of the repository.'),
        repo: str=Field(..., description='The name of the repository without the `.git` extension.'),
    )

    :param schema_params: A dictionary object containing schema params, with keys [properties, required etc.].
    :return: List of required and optional parameters

    Example Output Format:
    ```python
    [
        <Parameter "owner: str = FieldInfo(
            default=Ellipsis,
            description='The account owner of the repository.',
            extra={'examples': ([],)})">,
        <Parameter "repo: str = FieldInfo(
            default=Ellipsis,
            description='The name of the repository without the `.git` extension.',
            extra={'examples': ([],)})">
    ]
    ```
    """
    all_parameters = []
    if skip_default:
        schema_params = suppress_schema_defaults(schema_params)
    field_definitions = json_schema_to_fields_dict(schema_params)
    for param_name, (param_dtype, parame_field) in field_definitions.items():
        param = Parameter(
            name=param_name,
            kind=Parameter.POSITIONAL_OR_KEYWORD,
            annotation=param_dtype,
            default=parame_field.default,
        )
        all_parameters.append(param)

    return all_parameters


def generate_request_id() -> str:
    """Generate a unique request ID."""
    return str(uuid.uuid4())
