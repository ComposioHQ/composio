"""
JSON Schema to Pydantic type conversion using json-schema-to-pydantic library.

This module provides a wrapper around json-schema-to-pydantic that maintains
backwards compatibility with the existing json_schema_to_pydantic_type() API.

The library handles most JSON Schema features correctly, but doesn't support
boolean schemas (true/false values that are valid in JSON Schema draft-06+).
We handle those by pre-filtering them before passing to the library.
"""

import contextvars
import dataclasses
import decimal
import functools
import math
import re
import types
import typing as t
from functools import reduce
from urllib.parse import unquote

from json_schema_to_pydantic import (
    CombinerError,
    SchemaError,
)
from json_schema_to_pydantic import (
    create_model as create_model_from_schema,
)
from jsonschema import exceptions as jsonschema_exceptions
from jsonschema import validators as jsonschema_validators
from jsonschema.protocols import Validator
from pydantic import (
    AfterValidator,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    TypeAdapter,
    ValidationError,
    WithJsonSchema,
    WrapValidator,
    model_validator,
)
from pydantic import (
    create_model as create_pydantic_model,
)
from pydantic_core import core_schema

from composio.exceptions import InvalidSchemaError
from composio.utils.logging import get as get_logger
from composio.utils.schema_defaults import DefaultPlan, mentions_defaults
from composio.utils.schema_formats import (
    matches_json_schema_encoding,
    matches_json_schema_format,
)
from composio.utils.schema_patterns import (
    _compile_pattern_property,
    _linear_pattern_matcher,
    _pattern_supported_by_pydantic,
    _string_pattern_matcher,
    _unsupported_pattern_property_message,
)
from composio.utils.schema_policy import prepare_json_schema_object_policy
from composio.utils.schema_positions import (
    DRAFT_7_INACTIVE_KEYWORDS,
    SCHEMA_ARRAY_KEYWORDS,
    SCHEMA_MAP_KEYWORDS,
    SCHEMA_OR_SCHEMA_ARRAY_KEYWORDS,
    SCHEMA_OR_STRING_ARRAY_MAP_KEYWORDS,
    SCHEMA_VALUE_KEYWORDS,
    SchemaDraft,
    SchemaPosition,
    check_supported_schema_keywords,
    dialect_child_position,
    json_schema_draft,
    keyword_is_active,
)
from composio.utils.schema_positions import json_values_equal as _json_values_equal
from composio.utils.schema_references import SchemaReferenceResolver

logger = get_logger(__name__)

_MISSING = object()
_PARSING_NATIVE_PROJECTION = contextvars.ContextVar(
    "composio_native_projection", default=False
)
_SOURCE_SCHEMA_ATTRIBUTE = "__composio_source_json_schema__"


@dataclasses.dataclass(frozen=True, eq=False)
class _SourceJsonSchema:
    schema: t.Dict[str, t.Any]
    root_schema: t.Dict[str, t.Any]


def _project_source_schema(source: _SourceJsonSchema) -> t.Dict[str, t.Any]:
    schema = prepare_json_schema_object_policy(
        _schema_for_exact_validation(source.schema), root_schema=source.root_schema
    )
    if source.schema is source.root_schema:
        return schema
    if "$schema" in source.root_schema:
        schema = {"$schema": source.root_schema["$schema"], **schema}
    root_draft = json_schema_draft(source.root_schema)

    def has_reference(
        value: t.Any,
        position: SchemaPosition = "schema",
        draft: SchemaDraft = root_draft,
    ) -> bool:
        if isinstance(value, list):
            return any(
                has_reference(
                    child, "schema" if position == "schema-array" else "value", draft
                )
                for child in value
            )
        if not isinstance(value, dict):
            return False
        if position == "schema":
            draft = json_schema_draft(value, draft)
            if isinstance(value.get("$ref"), str):
                return True
        return any(
            has_reference(
                child, dialect_child_position(position, key, child, draft), draft
            )
            for key, child in value.items()
        )

    if not has_reference(schema):
        return schema

    document_name = "__composio_document"
    definitions = schema.get("$defs", {})
    while document_name in definitions:
        document_name += "_"
    prefix = f"#/$defs/{document_name}"

    def rebase(
        value: t.Any,
        position: SchemaPosition = "schema",
        draft: SchemaDraft = root_draft,
    ) -> t.Any:
        if isinstance(value, list):
            return [
                rebase(
                    child, "schema" if position == "schema-array" else "value", draft
                )
                for child in value
            ]
        if not isinstance(value, dict):
            return value
        if position == "schema":
            draft = json_schema_draft(value, draft)
        result = {}
        for key, child in value.items():
            if position == "schema" and key == "$ref" and isinstance(child, str):
                is_pointer = child == "#" or child.startswith("#/")
                result[key] = prefix + child[1:] if is_pointer else child
            else:
                result[key] = rebase(
                    child, dialect_child_position(position, key, child, draft), draft
                )
        return result

    projected = rebase(schema)
    projected.setdefault("$defs", {})[document_name] = rebase(
        prepare_json_schema_object_policy(source.root_schema)
    )
    return projected


def json_schema_from_pydantic_type(annotation: t.Any) -> t.Dict[str, t.Any]:
    """Export the effective source schema retained by Composio converters.

    Native Pydantic exporters cannot reconstruct arbitrary validator callbacks.
    This owned exporter also preserves literal reference-shaped data without
    handing it to Pydantic's definition scanner.
    """
    if isinstance(annotation, type):
        source = annotation.__dict__.get(_SOURCE_SCHEMA_ATTRIBUTE)
        if isinstance(source, _SourceJsonSchema):
            return _model_source_schema(annotation, source)
        if isinstance(
            getattr(annotation, _SOURCE_SCHEMA_ATTRIBUTE, None), _SourceJsonSchema
        ):
            raise InvalidSchemaError(
                "Cannot export a derived Composio schema model; edit the JSON Schema and reconvert it."
            )
    if t.get_origin(annotation) is t.Annotated:
        for metadata in t.get_args(annotation)[1:]:
            if isinstance(metadata, _SourceJsonSchema):
                return _project_source_schema(metadata)
    return TypeAdapter(annotation).json_schema()


def _model_source_schema(
    model: t.Type[BaseModel], source: _SourceJsonSchema
) -> t.Dict[str, t.Any]:
    return _project_source_schema(source)


class _UnsatisfiableSchema:
    """Pydantic type for JSON schemas that reject every value.

    JSON Schema (draft-06+) allows the literal ``false`` anywhere a schema is
    expected, meaning "no value is valid". This marker stands in for it during
    conversion so combiners can tell an always-rejecting member apart from an
    absent one, and so the exact validator can turn it back into ``false``.
    The literal ``true`` ("any value is valid") simply becomes ``t.Any``.
    """

    @staticmethod
    def _reject(_value: t.Any) -> t.NoReturn:
        raise ValueError("schema is unsatisfiable (JSON Schema `false`)")

    @classmethod
    def __get_pydantic_core_schema__(
        cls,
        _source_type: t.Any,
        _handler: t.Any,
    ) -> core_schema.CoreSchema:
        return core_schema.no_info_plain_validator_function(cls._reject)

    @classmethod
    def __get_pydantic_json_schema__(
        cls,
        _core_schema: core_schema.CoreSchema,
        _handler: t.Any,
    ) -> t.Dict[str, t.Any]:
        return {"not": {}}


def _is_unsatisfiable_schema(schema: t.Any) -> bool:
    return schema is _UnsatisfiableSchema


# Type mapping for simple cases where we don't need full model creation
PYDANTIC_TYPE_TO_PYTHON_TYPE = {
    "string": str,
    "integer": int,
    "number": float,
    "boolean": bool,
    "array": t.List,
    "object": t.Dict,
    "null": type(None),
}

CONTAINER_TYPE = ("array", "object")

# Keywords that constrain which instances a schema accepts. A schema whose keys
# are all outside this set (title, description, default, examples, ...) is pure
# annotation and accepts every value, exactly like the empty schema.
_ASSERTION_KEYWORDS = frozenset(
    {
        "type",
        "enum",
        "const",
        "anyOf",
        "allOf",
        "oneOf",
        "not",
        "if",
        "then",
        "else",
        "$ref",
        "properties",
        "patternProperties",
        "additionalProperties",
        "propertyNames",
        "required",
        "dependencies",
        "minProperties",
        "maxProperties",
        "items",
        "additionalItems",
        "contains",
        "minItems",
        "maxItems",
        "uniqueItems",
        "minLength",
        "maxLength",
        "pattern",
        "minimum",
        "maximum",
        "exclusiveMinimum",
        "exclusiveMaximum",
        "multipleOf",
    }
)

_SCALAR_CONSTRAINT_KEYWORDS = frozenset(
    {
        "minLength",
        "maxLength",
        "pattern",
        "minimum",
        "maximum",
        "exclusiveMinimum",
        "exclusiveMaximum",
        "multipleOf",
    }
)

_STRUCTURAL_KEYWORDS = frozenset(
    {"anyOf", "allOf", "oneOf", "not", "if", "$ref", "properties", "items"}
)

_TYPELESS_TYPE_SCOPED_KEYWORDS = (
    frozenset(
        {
            "properties",
            "patternProperties",
            "additionalProperties",
            "propertyNames",
            "required",
            "dependencies",
            "minProperties",
            "maxProperties",
            "items",
            "additionalItems",
            "contains",
            "minItems",
            "maxItems",
            "uniqueItems",
        }
    )
    | _SCALAR_CONSTRAINT_KEYWORDS
)

# Keywords each type-array member keeps when the array is rewritten to anyOf.
_TYPE_SCOPED_KEYWORDS: t.Dict[str, frozenset] = {
    "string": frozenset({"minLength", "maxLength", "pattern"}),
    "integer": frozenset(
        {"minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "multipleOf"}
    ),
    "number": frozenset(
        {"minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "multipleOf"}
    ),
    "array": frozenset(
        {
            "items",
            "additionalItems",
            "contains",
            "minItems",
            "maxItems",
            "uniqueItems",
        }
    ),
    "object": frozenset(
        {
            "properties",
            "patternProperties",
            "additionalProperties",
            "propertyNames",
            "required",
            "dependencies",
            "minProperties",
            "maxProperties",
        }
    ),
    "boolean": frozenset(),
    "null": frozenset(),
}

_TYPE_ARRAY_SHARED_KEYWORDS = frozenset({"enum", "const", "format"})
_TYPE_ARRAY_WRAPPER_KEYWORDS = frozenset(
    {"title", "description", "default", "examples"}
)

# Should be deprecated,
# required values will always be provided by users
# Non-required values are nullable(None) if default value not provided.
FALLBACK_VALUES = {
    "string": "",
    "number": 0.0,
    "integer": 0,
    "boolean": False,
    "object": {},
    "array": [],
    "null": None,
}


def _filter_boolean_schemas(
    schema: t.Union[t.Dict[str, t.Any], bool, t.List],
) -> t.Any:
    """
    Pre-filter boolean schemas from anyOf/allOf/oneOf arrays.

    JSON Schema draft-06+ allows `true` and `false` as valid schemas:
    - `true` means "accept any value" (equivalent to {})
    - `false` means "reject all values" (equivalent to {"not": {}})

    The json-schema-to-pydantic library doesn't handle these, so we:
    - Replace `true` with {} (empty schema, accepts anything)
    - Drop `false` from union combiners (`anyOf`/`oneOf`)
    - Propagate an unsatisfiable marker through conjunctions and nested schemas

    `None` remains the standalone-`false` filter sentinel for compatibility.
    Composed schemas use `_UnsatisfiableSchema` so callers can distinguish
    "drop this union branch" from "reject every value."
    """
    if isinstance(schema, bool):
        if schema:
            # true -> empty schema (accepts any value)
            return {}
        else:
            # false -> reject all, return None to filter out
            return None

    if isinstance(schema, list):
        # Filter list items (e.g., for anyOf arrays)
        filtered = []
        for item in schema:
            result = _filter_boolean_schemas(item)
            if result is not None and not _is_unsatisfiable_schema(result):
                filtered.append(result)
        return filtered if filtered else None

    if not isinstance(schema, dict):
        return schema

    # A schema that enumerates no acceptable values rejects everything, exactly
    # like `false`. Normalizing here routes both spellings through the same
    # unsatisfiable-property handling (which tolerates the property's absence).
    if schema.get("enum") == [] or schema.get("type") == []:
        return _UnsatisfiableSchema

    # Make a copy to avoid mutating the original
    result = {}
    for key, value in schema.items():
        if key == "allOf" and isinstance(value, list):
            filtered_members = [_filter_boolean_schemas(member) for member in value]
            if any(
                member is None or _is_unsatisfiable_schema(member)
                for member in filtered_members
            ):
                return _UnsatisfiableSchema
            result[key] = filtered_members
        elif key in ("anyOf", "oneOf") and isinstance(value, list):
            filtered_members = []
            for member in value:
                filtered_member = _filter_boolean_schemas(member)
                if filtered_member is not None and not _is_unsatisfiable_schema(
                    filtered_member
                ):
                    filtered_members.append(filtered_member)
            if not filtered_members:
                return _UnsatisfiableSchema
            result[key] = filtered_members
        elif key == "items" and isinstance(value, (dict, bool)):
            # Handle array items schema
            filtered_items = _filter_boolean_schemas(value)
            result[key] = (
                _UnsatisfiableSchema if filtered_items is None else filtered_items
            )
        elif key == "properties" and isinstance(value, dict):
            # Recursively filter property schemas
            filtered_props = {}
            for prop_name, prop_schema in value.items():
                filtered_prop = _filter_boolean_schemas(prop_schema)
                filtered_props[prop_name] = (
                    _UnsatisfiableSchema if filtered_prop is None else filtered_prop
                )
            result[key] = filtered_props
        elif key in ("$defs", "definitions") and isinstance(value, dict):
            # Recursively filter definitions
            filtered_defs = {}
            for def_name, def_schema in value.items():
                filtered_def = _filter_boolean_schemas(def_schema)
                filtered_defs[def_name] = (
                    _UnsatisfiableSchema if filtered_def is None else filtered_def
                )
            result[key] = filtered_defs
        else:
            result[key] = value

    return result


def _resolve_unsatisfiable_references(
    schema: t.Any, document_draft: SchemaDraft = "7"
) -> t.Any:
    """Replace local references to unsatisfiable definitions with the marker."""
    if not isinstance(schema, dict):
        return schema

    unsatisfiable_refs = set()
    for definitions_key in ("$defs", "definitions"):
        definitions = schema.get(definitions_key)
        if not isinstance(definitions, dict):
            continue
        for name, definition in definitions.items():
            if _is_unsatisfiable_schema(definition):
                unsatisfiable_refs.add(f"#/{definitions_key}/{name}")

    if not unsatisfiable_refs:
        return schema

    def replace(
        value: t.Any,
        position: SchemaPosition = "schema",
        draft: SchemaDraft = document_draft,
    ) -> t.Any:
        if position == "value":
            return value
        if isinstance(value, list):
            return [
                replace(
                    item, "schema" if position == "schema-array" else "value", draft
                )
                for item in value
            ]
        if not isinstance(value, dict):
            return value
        if position == "schema":
            draft = json_schema_draft(value, draft)
        reference = value.get("$ref") if position == "schema" else None
        if isinstance(reference, str) and reference in unsatisfiable_refs:
            return _UnsatisfiableSchema

        replaced = {}
        for key, item in value.items():
            if (
                position == "schema"
                and key in ("$defs", "definitions")
                and isinstance(item, dict)
            ):
                replaced[key] = {
                    name: replace(definition, "schema", draft)
                    for name, definition in item.items()
                    if not _is_unsatisfiable_schema(definition)
                }
            else:
                replaced[key] = replace(
                    item, dialect_child_position(position, key, item, draft), draft
                )
        return replaced

    return replace(schema)


def _contains_unsatisfiable_schema(schema: t.Any) -> bool:
    if _is_unsatisfiable_schema(schema):
        return True
    if isinstance(schema, list):
        return any(_contains_unsatisfiable_schema(item) for item in schema)
    if isinstance(schema, dict):
        return any(_contains_unsatisfiable_schema(value) for value in schema.values())
    return False


class _DynamicKeyValidator(t.NamedTuple):
    """Exact JSON Schema validation with optional default materialization."""

    validator: Validator
    materializer: t.Optional[TypeAdapter]

    def validate(self, value: t.Any) -> None:
        error = next(iter(self.validator.iter_errors(value)), None)
        if error is not None:
            raise ValueError(error.message)

    def materialize(self, value: t.Any) -> t.Any:
        if self.materializer is None:
            return value
        try:
            return _materialized_value_to_python(
                self.materializer.validate_python(_materialized_value_to_python(value))
            )
        except (TypeError, ValueError):
            # JSON Schema alone decides acceptance. Pydantic is only retained
            # for the existing default-materialization behavior, and an
            # incomplete Pydantic representation must not reject valid input.
            logger.debug("Could not materialize dynamic-key defaults; preserving input")
            return value


def _materialized_value_to_python(value: t.Any) -> t.Any:
    """Convert a previous materializer result back into validation input."""
    if isinstance(value, BaseModel):
        included_fields = set(value.model_fields_set)
        result = {}
        for name, field in type(value).model_fields.items():
            if name not in included_fields:
                continue
            alias = field.serialization_alias or field.alias
            output_name = alias if isinstance(alias, str) else name
            result[output_name] = _materialized_value_to_python(getattr(value, name))
        for name, item in (value.model_extra or {}).items():
            result[name] = _materialized_value_to_python(item)
        return result
    if isinstance(value, dict):
        return {key: _materialized_value_to_python(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_materialized_value_to_python(item) for item in value]
    return value


class _ObjectPolicy(t.NamedTuple):
    """Compiled dynamic-key policy for one JSON Schema object node.

    This is the single place the covered object contract lives, so
    ``json_schema_to_model`` and ``json_schema_to_pydantic_type`` cannot drift
    apart on which keys are accepted, validated, or preserved.
    """

    declared: t.FrozenSet[str]
    # Key matchers come from `_linear_pattern_matcher`, never Python `re`: keys
    # are attacker-influenced and the schema's patterns are untrusted.
    patterns: t.Tuple[t.Tuple[t.Callable[[str], bool], _DynamicKeyValidator], ...]
    additional: t.Optional[_DynamicKeyValidator]
    rejects_unmatched: bool

    @property
    def is_trivial(self) -> bool:
        """No dynamic keys to police and nothing to reject."""
        return (
            not self.patterns and not self.rejects_unmatched and self.additional is None
        )


def object_is_open(schema: t.Dict[str, t.Any]) -> bool:
    """Whether an object schema accepts arbitrary keys it says nothing about.

    An object is open when it declares no named properties and either omits
    ``additionalProperties`` or sets it to ``true``. Objects that *do* name
    properties stay strict on omission, matching the TypeScript converters.
    """
    additional = schema.get("additionalProperties", _MISSING)
    return not (schema.get("properties") or {}) and additional in (_MISSING, True)


_VALIDATOR_FOR_DRAFT: t.Mapping[SchemaDraft, t.Any] = {
    "7": jsonschema_validators.Draft7Validator,
    "2020-12": jsonschema_validators.Draft202012Validator,
}


def _validator_class_for(schema: t.Any, inherited: SchemaDraft = "7") -> t.Any:
    """The jsonschema validator for a document's dialect.

    The dialect comes from the contract's exact URI table, not jsonschema's
    metaschema registry, so both SDKs select the same vocabulary.
    """
    return _VALIDATOR_FOR_DRAFT[json_schema_draft(schema, inherited)]


def _draft_of_validator(validator_class: t.Any) -> SchemaDraft:
    return (
        "2020-12"
        if issubclass(validator_class, jsonschema_validators.Draft202012Validator)
        else "7"
    )


def _validate_dynamic_key_schema(
    schema: t.Any,
    root_schema: t.Dict[str, t.Any],
    root_validator: Validator,
) -> None:
    """Validate one dynamic-key subschema without constructing a materializer."""
    validator_type = type(root_validator)
    validator_type.check_schema(schema)
    for _ in _iter_reachable_schemas(schema, root_schema):
        pass


def _dynamic_key_validator(
    schema: t.Any,
    root_schema: t.Dict[str, t.Any],
    root_validator: Validator,
) -> _DynamicKeyValidator:
    """Compile a complete inline JSON subschema without coercive acceptance."""
    _validate_dynamic_key_schema(schema, root_schema, root_validator)

    materializer = None
    if mentions_defaults(schema):
        annotation = json_schema_to_pydantic_type(schema, root_schema=root_schema)
        materializer = TypeAdapter(annotation)

    return _DynamicKeyValidator(
        validator=root_validator.evolve(schema=schema),
        materializer=materializer,
    )


def _validate_object_policy_schema(
    schema: t.Dict[str, t.Any],
    root_schema: t.Dict[str, t.Any],
) -> None:
    """Validate a dynamic object policy without materializing defaults."""
    validator_type = _with_safe_regex_keywords(_validator_class_for(root_schema))
    root_validator = validator_type(
        root_schema, registry=SchemaReferenceResolver(root_schema).registry
    )

    for pattern, pattern_schema in (schema.get("patternProperties") or {}).items():
        _compile_pattern_property(pattern)
        _validate_dynamic_key_schema(
            pattern_schema,
            root_schema,
            root_validator,
        )

    additional = schema.get("additionalProperties")
    if isinstance(additional, dict):
        _validate_dynamic_key_schema(additional, root_schema, root_validator)


def _compile_object_policy(
    schema: t.Dict[str, t.Any],
    root_schema: t.Optional[t.Dict[str, t.Any]] = None,
) -> _ObjectPolicy:
    document_root = root_schema if root_schema is not None else schema
    declared = frozenset(schema.get("properties") or {})
    additional = schema.get("additionalProperties", _MISSING)
    validator_type = _with_safe_regex_keywords(_validator_class_for(document_root))
    root_validator = validator_type(
        document_root, registry=SchemaReferenceResolver(document_root).registry
    )

    patterns = []
    for pattern, pattern_schema in (schema.get("patternProperties") or {}).items():
        patterns.append(
            (
                _compile_pattern_property(pattern),
                _dynamic_key_validator(
                    pattern_schema,
                    document_root,
                    root_validator,
                ),
            )
        )

    return _ObjectPolicy(
        declared=declared,
        patterns=tuple(patterns),
        additional=(
            _dynamic_key_validator(additional, document_root, root_validator)
            if isinstance(additional, dict)
            else None
        ),
        rejects_unmatched=additional is False
        or (additional is _MISSING and bool(declared)),
    )


def _iter_reachable_schemas(
    schema: t.Any,
    root_schema: t.Dict[str, t.Any],
    visited: t.Optional[t.Set[t.Tuple[int, t.Any]]] = None,
    validator_class: t.Any = None,
    reference_resolver: t.Optional[SchemaReferenceResolver] = None,
) -> t.Iterator[t.Dict[str, t.Any]]:
    """Yield schema nodes and local targets under their effective dialect."""
    if visited is None:
        visited = set()
    if reference_resolver is None:
        reference_resolver = SchemaReferenceResolver(root_schema)
    if validator_class is None:
        validator_class = _validator_class_for(root_schema)
    if isinstance(schema, list):
        for item in schema:
            yield from _iter_reachable_schemas(
                item, root_schema, visited, validator_class, reference_resolver
            )
        return
    if not isinstance(schema, dict):
        return
    if "$schema" in schema:
        validator_class = _validator_class_for(
            schema, _draft_of_validator(validator_class)
        )
    draft = _draft_of_validator(validator_class)
    visit_key = (id(schema), validator_class)
    if visit_key in visited:
        return
    visited.add(visit_key)
    yield schema

    reference = schema.get("$ref")
    if isinstance(reference, str):
        resolved = reference_resolver.resolve(reference, schema)
        if isinstance(resolved, (dict, list)):
            yield from _iter_reachable_schemas(
                resolved, root_schema, visited, validator_class, reference_resolver
            )

    for keyword in ("properties", "patternProperties", "dependentSchemas"):
        if not keyword_is_active(keyword, draft):
            continue
        values = schema.get(keyword)
        if isinstance(values, dict):
            for child in values.values():
                yield from _iter_reachable_schemas(
                    child, root_schema, visited, validator_class, reference_resolver
                )

    for keyword in SCHEMA_VALUE_KEYWORDS:
        if not keyword_is_active(keyword, draft):
            continue
        child = schema.get(keyword)
        if isinstance(child, (dict, list)):
            yield from _iter_reachable_schemas(
                child, root_schema, visited, validator_class, reference_resolver
            )

    for keyword in SCHEMA_ARRAY_KEYWORDS:
        if not keyword_is_active(keyword, draft):
            continue
        children = schema.get(keyword)
        if isinstance(children, list):
            yield from _iter_reachable_schemas(
                children, root_schema, visited, validator_class, reference_resolver
            )

    items = schema.get("items")
    if isinstance(items, (dict, list)):
        yield from _iter_reachable_schemas(items, root_schema, visited, validator_class)

    dependencies = schema.get("dependencies")
    if isinstance(dependencies, dict):
        for child in dependencies.values():
            if isinstance(child, (dict, bool)):
                yield from _iter_reachable_schemas(
                    child, root_schema, visited, validator_class, reference_resolver
                )


def _has_dynamic_object_policy(schema: t.Dict[str, t.Any]) -> bool:
    return bool(schema.get("patternProperties")) or isinstance(
        schema.get("additionalProperties"), dict
    )


def _validate_dynamic_object_policies(
    schema: t.Any,
    root_schema: t.Dict[str, t.Any],
) -> None:
    """Validate every reachable dynamic object policy before conversion fallback."""
    for candidate in _iter_reachable_schemas(schema, root_schema):
        check_supported_schema_keywords(candidate)
        if "pattern" in candidate:
            pattern = candidate["pattern"]
            _string_pattern_matcher(pattern, candidate.get("maxLength"))
        if _has_dynamic_object_policy(candidate):
            _validate_object_policy_schema(candidate, root_schema)


def _contains_inline_object_policy(
    schema: t.Any,
    visited: t.Optional[t.Set[int]] = None,
) -> bool:
    """Whether direct object or array nesting contains a dynamic policy."""
    if visited is None:
        visited = set()
    if isinstance(schema, list):
        return any(_contains_inline_object_policy(item, visited) for item in schema)
    if not isinstance(schema, dict) or id(schema) in visited:
        return False
    visited.add(id(schema))
    if _has_dynamic_object_policy(schema):
        return True

    properties = schema.get("properties")
    if isinstance(properties, dict) and any(
        _contains_inline_object_policy(child, visited) for child in properties.values()
    ):
        return True

    items = schema.get("items")
    return isinstance(items, (dict, list)) and _contains_inline_object_policy(
        items,
        visited,
    )


def _apply_nested_object_policies(
    schema: t.Dict[str, t.Any],
    base_model: t.Type[BaseModel],
    root_schema: t.Dict[str, t.Any],
) -> t.Type[BaseModel]:
    """Replace fields whose schemas contain dynamic object policies."""
    field_overrides = {}
    for name, property_schema in (schema.get("properties") or {}).items():
        if not _contains_inline_object_policy(property_schema):
            continue
        field = base_model.model_fields.get(name)
        if field is None:
            continue
        field_overrides[name] = (
            _filtered_schema_to_pydantic_type(
                property_schema,
                root_schema=root_schema,
            ),
            field,
        )

    if not field_overrides:
        return base_model

    return create_pydantic_model(  # type: ignore[call-overload]
        schema.get("title", "GeneratedModel"),
        __base__=base_model,
        **field_overrides,
    )  # ty: ignore[no-matching-overload]


class _DynamicObjectModel(BaseModel):
    """Base for object models that must police and preserve dynamic keys.

    ``extra="allow"`` is what makes preservation possible at all: Pydantic's
    default silently discards accepted arguments, so a provider that re-reads
    them (``LangchainProvider`` uses ``getattr``) would lose valid payloads.
    Materialized defaults are written back into ``__pydantic_extra__`` so they
    show up in ``model_dump()`` and remain readable as attributes.
    """

    model_config = ConfigDict(extra="allow")

    @model_validator(mode="before")
    @classmethod
    def _validate_object_policy(cls, value: t.Any) -> t.Any:
        policy: t.Optional[_ObjectPolicy] = getattr(
            cls, "__composio_object_policy__", None
        )
        if policy is None or policy.is_trivial or not isinstance(value, dict):
            return value

        unrecognized = []
        for key, item in value.items():
            matched = False
            for matches_key, validator in policy.patterns:
                if matches_key(key):
                    matched = True
                    validator.validate(item)

            if matched or key in policy.declared:
                continue

            if policy.rejects_unmatched:
                unrecognized.append(key)
            elif policy.additional is not None:
                policy.additional.validate(item)

        if unrecognized:
            raise ValueError(
                f"Unrecognized key(s) in object: {', '.join(repr(key) for key in unrecognized)}"
            )

        return value

    @model_validator(mode="after")
    def _materialize_dynamic_defaults(self):
        policy: t.Optional[_ObjectPolicy] = getattr(
            type(self), "__composio_object_policy__", None
        )
        if policy is None or policy.is_trivial:
            return self

        extra = self.__pydantic_extra__
        if not extra:
            return self

        for key, value in list(extra.items()):
            matched = False
            for matches_key, validator in policy.patterns:
                if matches_key(key):
                    matched = True
                    extra[key] = validator.materialize(extra[key])

            if matched or key in policy.declared:
                continue

            if policy.additional is not None:
                extra[key] = policy.additional.materialize(value)

        return self


def apply_object_policy(
    schema: t.Dict[str, t.Any],
    base_model: t.Type[BaseModel],
    model_name: t.Optional[str] = None,
    *,
    root_schema: t.Optional[t.Dict[str, t.Any]] = None,
) -> t.Type[BaseModel]:
    """Wrap ``base_model`` with the covered dynamic-key policy for ``schema``."""
    policy = _compile_object_policy(schema, root_schema)
    name = model_name or base_model.__name__
    json_schema_extra: t.Dict[str, t.Any] = {}
    if "patternProperties" in schema:
        json_schema_extra["patternProperties"] = schema["patternProperties"]
    if "additionalProperties" in schema:
        json_schema_extra["additionalProperties"] = schema["additionalProperties"]
    elif policy.rejects_unmatched:
        json_schema_extra["additionalProperties"] = False

    return t.cast(
        t.Type[BaseModel],
        type(
            name,
            (_DynamicObjectModel, base_model),
            {
                "__module__": __name__,
                "__qualname__": name,
                "model_config": ConfigDict(
                    extra="allow",
                    json_schema_extra=json_schema_extra,
                ),
                "__composio_object_policy__": policy,
            },
        ),
    )


def json_schema_to_pydantic_type(
    json_schema: t.Union[t.Dict[str, t.Any], bool],
    *,
    root_schema: t.Optional[t.Dict[str, t.Any]] = None,
) -> t.Any:
    """
    Converts a JSON schema type to a Pydantic type.

    Uses json-schema-to-pydantic for complex schemas (anyOf, allOf, oneOf),
    falls back to simple type mapping for primitive types.

    :param json_schema: The JSON schema to convert (can be dict or boolean).
    :param root_schema: Full schema document used to resolve nested local references.
    :return: A Pydantic type.
    """
    # A schema may be the literal `true` or `false` instead of an object
    # (JSON Schema draft-06+), e.g. `additionalProperties: false` or a member
    # of `anyOf`. `true` accepts every value; `false` rejects every value.
    if isinstance(json_schema, bool):
        if json_schema:
            return t.Any
        return _UnsatisfiableSchema

    json_schema = t.cast(
        t.Dict[str, t.Any],
        prepare_json_schema_object_policy(json_schema, root_schema=root_schema),
    )
    document = root_schema if root_schema is not None else json_schema
    DefaultPlan(
        json_schema, document, lambda node: _validate_json_schema(node, document)
    )
    # Pre-filter boolean schemas from combiners
    filtered_schema = _filter_boolean_schemas(json_schema)
    filtered_schema = _resolve_unsatisfiable_references(
        filtered_schema, json_schema_draft(document)
    )
    document_root = root_schema if root_schema is not None else json_schema
    _validate_dynamic_object_policies(json_schema, document_root)
    annotation = _filtered_schema_to_pydantic_type(
        filtered_schema,
        root_schema=document_root,
    )
    if isinstance(annotation, type) and issubclass(annotation, BaseModel):
        setattr(
            annotation,
            _SOURCE_SCHEMA_ATTRIBUTE,
            _SourceJsonSchema(json_schema, document_root),
        )
        return annotation
    # Two layers: Pydantic materializes the value (defaults, aliases, models),
    # while the source schema decides acceptance. Keywords Pydantic cannot
    # express get a Draft 7 "exact" check that runs before Pydantic coercion.
    # Generated models already carry that check (see `_with_exact_validation`),
    # so only non-model annotations are wrapped here. When Pydantic would
    # narrow a valid value (e.g. `$ref`, `allOf`), the value is kept as-is.
    if (
        (_requires_whole_schema_validation(json_schema) or "$schema" in document_root)
        and not _is_unsatisfiable_schema(annotation)
        and not (isinstance(annotation, type) and issubclass(annotation, BaseModel))
    ):
        return _with_exact_validation_annotation(
            t.Any if _needs_permissive_materialization(json_schema) else annotation,
            json_schema,
            document_root,
        )
    if set(json_schema) - {"type"}:
        projected = _project_source_schema(
            _SourceJsonSchema(json_schema, document_root)
        )
        metadata: t.List[t.Any] = [_SourceJsonSchema(json_schema, document_root)]
        if not _contains_reference_data(projected):
            metadata.append(WithJsonSchema(projected))
        return t.Annotated[(annotation, *metadata)]
    return annotation


def _filtered_schema_to_pydantic_type(
    schema: t.Any,
    *,
    root_schema: t.Optional[t.Dict[str, t.Any]] = None,
) -> t.Type[t.Any]:
    """Convert a schema after boolean-schema normalization."""
    if schema is None or _is_unsatisfiable_schema(schema):
        return _UnsatisfiableSchema

    if not _ASSERTION_KEYWORDS.intersection(schema):
        # Pure-annotation schemas (only title/description/default/...) accept
        # every value, exactly like the empty schema.
        return t.Any

    schema_type = schema.get("type")
    if isinstance(schema_type, list):
        return _build_union_from_options(
            [
                {
                    **{key: value for key, value in schema.items() if key != "default"},
                    "type": member,
                }
                for member in schema_type
            ],
            root_schema=root_schema,
        )

    if schema_type is None and (
        "enum" in schema
        or "const" in schema
        or (
            _SCALAR_CONSTRAINT_KEYWORDS.intersection(schema)
            and not _STRUCTURAL_KEYWORDS.intersection(schema)
        )
    ):
        return _apply_scalar_constraints(t.Any, schema)

    # Handle simple primitive types without complex combiners
    if _is_simple_primitive(schema):
        return _convert_simple_type(schema)

    # Use library for complex schemas (anyOf, allOf, oneOf, nested objects)
    return _convert_with_library(schema, root_schema=root_schema)


def _is_simple_primitive(schema: t.Dict[str, t.Any]) -> bool:
    """Check if schema is a simple primitive without combiners."""
    has_combiners = any(k in schema for k in ("anyOf", "allOf", "oneOf"))
    has_properties = "properties" in schema
    schema_type = schema.get("type")

    return (
        not has_combiners
        and not has_properties
        and schema_type in PYDANTIC_TYPE_TO_PYTHON_TYPE
        and schema_type not in CONTAINER_TYPE
    )


def _matches_json_type(type_: str, value: t.Any) -> bool:
    """JSON type membership per Draft 7 (booleans are not numbers, 2.0 is an integer)."""
    if type_ == "string":
        return isinstance(value, str)
    if type_ == "boolean":
        return isinstance(value, bool)
    if type_ == "integer":
        if isinstance(value, bool):
            return False
        return isinstance(value, int) or (
            isinstance(value, float) and value.is_integer()
        )
    return not isinstance(value, bool) and (
        isinstance(value, int) or (isinstance(value, float) and math.isfinite(value))
    )


def _json_type_guard(type_: str) -> t.Callable[[t.Any], t.Any]:
    def validate(value: t.Any) -> t.Any:
        if not _matches_json_type(type_, value):
            raise ValueError(f"value is not of JSON type {type_!r}")
        return value

    return validate


def _strict_json_type_annotation(type_: str) -> t.Any:
    """A type-checked annotation that still coerces integral floats for `integer`."""
    if type_ == "null":
        return type(None)
    base = PYDANTIC_TYPE_TO_PYTHON_TYPE.get(type_, str)
    guard = _json_type_guard(type_)
    if type_ == "integer":

        def materialize_integer(value: t.Any, handler: t.Any) -> t.Any:
            value = guard(value)
            if isinstance(value, float):
                integer = int(value)
                if decimal.Decimal(str(value)) != decimal.Decimal(integer):
                    return value
                value = integer
            return handler(value)

        return t.Annotated[int, WrapValidator(materialize_integer)]
    if type_ == "number":

        def materialize_number(value: t.Any, handler: t.Any) -> t.Any:
            value = guard(value)
            return value if isinstance(value, int) else handler(value)

        return t.Annotated[base, WrapValidator(materialize_number)]  # ty: ignore[invalid-type-form]
    return t.Annotated[base, BeforeValidator(guard)]  # ty: ignore[invalid-type-form]


def _convert_simple_type(schema: t.Dict[str, t.Any]) -> t.Type[t.Any]:
    """Convert simple primitive types directly."""
    type_ = schema.get("type", "string")
    base_type = _strict_json_type_annotation(type_)
    return _apply_scalar_constraints(base_type, schema)


def _allowed_values_validator(
    allowed: t.Tuple[t.Any, ...],
) -> t.Callable[[t.Any], t.Any]:
    """Create a Pydantic validator for JSON Schema enum/const values."""

    def validate(value: t.Any) -> t.Any:
        if not any(_json_values_equal(value, candidate) for candidate in allowed):
            raise ValueError(f"value must be one of {allowed!r}")
        return value

    return validate


def _is_numeric(value: t.Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _is_json_multiple_of(value: t.Any, multiple: t.Any) -> bool:
    """Decimal-scaled multipleOf, matching the Zod and Effect converters.

    Raw float modulo misreports common decimal steps (0.3 % 0.1 != 0 in
    binary floating point); comparing through `Decimal(str(...))` recovers the
    author's decimal intent.
    """
    number = decimal.Decimal(str(value))
    if not number.is_finite():
        return False
    numerator, denominator = number.as_integer_ratio()
    step_numerator, step_denominator = decimal.Decimal(str(multiple)).as_integer_ratio()
    return (numerator * step_denominator) % (denominator * step_numerator) == 0


def _multiple_of_validator(multiple: t.Any) -> t.Callable[[t.Any], t.Any]:
    def validate(value: t.Any) -> t.Any:
        if _is_numeric(value) and not _is_json_multiple_of(value, multiple):
            raise ValueError(f"value is not a multiple of {multiple!r}")
        return value

    return validate


def _with_string_constraints(annotation: t.Any, schema: t.Dict[str, t.Any]) -> t.Any:
    field_constraints: t.Dict[str, t.Any] = {}
    if "minLength" in schema:
        field_constraints["min_length"] = schema["minLength"]
    if "maxLength" in schema:
        field_constraints["max_length"] = schema["maxLength"]
    if field_constraints:
        annotation = t.Annotated[annotation, Field(**field_constraints)]
    if "pattern" in schema:
        annotation = _with_pattern_constraint(
            annotation, schema["pattern"], schema.get("maxLength")
        )
    return annotation


def _with_pattern_constraint(
    annotation: t.Any, pattern: str, max_length: t.Any = None
) -> t.Any:
    """Prefer pydantic's native pattern; otherwise use the guarded matcher,
    which covers ECMA constructs such as look-around (legal in Draft 7, whose
    regex dialect is ECMA-262) only when they cannot backtrack catastrophically.
    """
    candidate = t.Annotated[annotation, Field(pattern=pattern)]
    try:
        TypeAdapter(candidate)
        return candidate
    except Exception:  # noqa: BLE001 - pydantic raises SchemaError subclasses
        pass

    matcher = _string_pattern_matcher(pattern, max_length)

    def validate(value: t.Any) -> t.Any:
        if isinstance(value, str) and not matcher(value):
            raise ValueError(f"string does not match pattern {pattern!r}")
        return value

    return t.Annotated[annotation, AfterValidator(validate)]


def _with_numeric_constraints(annotation: t.Any, schema: t.Dict[str, t.Any]) -> t.Any:
    field_constraints: t.Dict[str, t.Any] = {}
    if "minimum" in schema:
        field_constraints["ge"] = schema["minimum"]
    if _is_numeric(schema.get("exclusiveMinimum")):
        field_constraints["gt"] = schema["exclusiveMinimum"]

    if "maximum" in schema:
        field_constraints["le"] = schema["maximum"]
    if _is_numeric(schema.get("exclusiveMaximum")):
        field_constraints["lt"] = schema["exclusiveMaximum"]

    if field_constraints:
        annotation = t.Annotated[annotation, Field(**field_constraints)]
    if "multipleOf" in schema:
        annotation = t.Annotated[
            annotation, BeforeValidator(_multiple_of_validator(schema["multipleOf"]))
        ]
    return annotation


def _apply_scalar_constraints(
    base_type: t.Type[t.Any],
    schema: t.Dict[str, t.Any],
) -> t.Type[t.Any]:
    """Apply scalar JSON Schema validation keywords to a Python annotation."""
    type_ = schema.get("type")
    annotation: t.Any = base_type

    if type_ == "string":
        annotation = _with_string_constraints(annotation, schema)
    elif type_ in ("integer", "number"):
        annotation = _with_numeric_constraints(annotation, schema)

    allowed: t.Optional[t.Tuple[t.Any, ...]] = None
    if "const" in schema and "enum" in schema:
        # Both keywords assert independently, so only their intersection is
        # acceptable; a const outside the enum makes the schema unsatisfiable.
        allowed = tuple(
            candidate
            for candidate in (schema["const"],)
            if any(_json_values_equal(candidate, member) for member in schema["enum"])
        )
    elif "const" in schema:
        allowed = (schema["const"],)
    elif "enum" in schema:
        allowed = tuple(schema["enum"])

    if allowed is not None:
        if not allowed:
            return _UnsatisfiableSchema
        annotation = t.Annotated[
            annotation,
            AfterValidator(_allowed_values_validator(allowed)),
        ]

    return t.cast(t.Type[t.Any], annotation)


def _schema_for_exact_validation(value: t.Any) -> t.Any:
    """Turn internal boolean-schema markers back into JSON Schema values.

    Conversion replaces the literal ``false`` with `_UnsatisfiableSchema`; the
    `jsonschema` validator needs the original ``false`` back.
    """
    if _is_unsatisfiable_schema(value):
        return False
    if isinstance(value, dict):
        return {key: _schema_for_exact_validation(item) for key, item in value.items()}
    if isinstance(value, list):
        return [_schema_for_exact_validation(item) for item in value]
    return value


# The Draft 7 schema positions, with `dependencies` and `items` folded into the
# families whose shape they share at the nodes these walkers inspect.
_EXACT_SCHEMA_MAP_KEYWORDS = (
    SCHEMA_MAP_KEYWORDS - DRAFT_7_INACTIVE_KEYWORDS
) | SCHEMA_OR_STRING_ARRAY_MAP_KEYWORDS
_EXACT_SCHEMA_ARRAY_KEYWORDS = SCHEMA_ARRAY_KEYWORDS - DRAFT_7_INACTIVE_KEYWORDS
_EXACT_SCHEMA_VALUE_KEYWORDS = (
    SCHEMA_VALUE_KEYWORDS - DRAFT_7_INACTIVE_KEYWORDS
) | SCHEMA_OR_SCHEMA_ARRAY_KEYWORDS

_REQUIRES_WHOLE_SCHEMA_VALIDATION = frozenset(
    {
        "$schema",
        "$ref",
        "additionalItems",
        "contains",
        "dependencies",
        "else",
        "if",
        "format",
        "contentEncoding",
        "maxItems",
        "maxProperties",
        "minItems",
        "minProperties",
        "not",
        "propertyNames",
        "required",
        "then",
        "uniqueItems",
    }
)


def _contains_compound_literal(schema: t.Dict[str, t.Any]) -> bool:
    values: t.List[t.Any] = []
    if "const" in schema:
        values.append(schema["const"])
    enum = schema.get("enum")
    if isinstance(enum, list):
        values.extend(enum)
    return any(isinstance(value, (dict, list)) for value in values)


def _requires_whole_schema_validation(schema: t.Any) -> bool:
    """Whether the materializing converter needs an authoritative final guard.

    True when the schema (or any nested schema) uses a keyword that Pydantic
    field constraints cannot express faithfully: `required`, `contains`,
    `if`/`then`/`else`, `not`, `$ref`, unions (which Pydantic coerces across),
    and so on. Those schemas get a Draft 7 check on the raw value first.
    """
    if isinstance(schema, bool) or not isinstance(schema, dict):
        return False
    if (
        _REQUIRES_WHOLE_SCHEMA_VALIDATION.intersection(schema)
        or "allOf" in schema
        or (
            schema.get("type") is None
            and _TYPELESS_TYPE_SCOPED_KEYWORDS.intersection(schema)
        )
        # Pydantic unions coerce across members (`True` satisfies `integer |
        # null`), so every combiner needs the exact check, not only those with
        # sibling assertions or overlapping branches.
        or "anyOf" in schema
        or "oneOf" in schema
        or _contains_compound_literal(schema)
    ):
        return True

    for key, child in schema.items():
        if key in _EXACT_SCHEMA_MAP_KEYWORDS and isinstance(child, dict):
            if any(
                _requires_whole_schema_validation(value) for value in child.values()
            ):
                return True
        elif key in _EXACT_SCHEMA_VALUE_KEYWORDS:
            values = child if isinstance(child, list) else [child]
            if any(_requires_whole_schema_validation(value) for value in values):
                return True

    return False


def _needs_permissive_materialization(
    schema: t.Any,
) -> bool:
    """Detect schemas whose exact validator must not pipe into a narrower type.

    For `$ref`, `allOf`, and typeless assertions the Pydantic type the library
    builds can be narrower than what the schema accepts. Once the Draft 7 check
    has accepted the raw value, it is passed through as `t.Any` rather than
    risk a second, stricter rejection or a lossy coercion.
    """
    if isinstance(schema, bool) or not isinstance(schema, dict):
        return False
    if (
        "$ref" in schema
        or "allOf" in schema
        or "format" in schema
        or "contentEncoding" in schema
    ):
        return True
    if (
        schema.get("type") is None
        and not {"anyOf", "oneOf"}.intersection(schema)
        and (
            _TYPELESS_TYPE_SCOPED_KEYWORDS.intersection(schema)
            or {"if", "then", "else", "not"}.intersection(schema)
        )
    ):
        return True
    for key, child in schema.items():
        if key in _EXACT_SCHEMA_MAP_KEYWORDS and isinstance(child, dict):
            if any(
                _needs_permissive_materialization(value) for value in child.values()
            ):
                return True
        elif key in _EXACT_SCHEMA_ARRAY_KEYWORDS and isinstance(child, list):
            if any(_needs_permissive_materialization(value) for value in child):
                return True
        elif key in _EXACT_SCHEMA_VALUE_KEYWORDS:
            values = child if isinstance(child, list) else [child]
            if any(_needs_permissive_materialization(value) for value in values):
                return True
    return False


def _relax_exact_model_fields(
    schema: t.Dict[str, t.Any],
    base_model: t.Type[BaseModel],
) -> t.Type[BaseModel]:
    """Let exact source validation own fields the library would over-narrow."""
    properties = schema.get("properties")
    if not isinstance(properties, dict):
        return base_model

    field_definitions = {}
    for internal_name, model_field in base_model.model_fields.items():
        external_name = (
            model_field.alias if isinstance(model_field.alias, str) else internal_name
        )
        property_schema = properties.get(external_name)
        if not _needs_permissive_materialization(property_schema):
            continue

        default = ... if model_field.is_required() else model_field.default
        field_definitions[internal_name] = (
            t.Annotated[
                t.Any,
                _SourceJsonSchema(t.cast(t.Dict[str, t.Any], property_schema), schema),
            ],
            Field(
                default,
                alias=model_field.alias,
                description=model_field.description,
                examples=model_field.examples,
                title=model_field.title,
            ),
        )

    if not field_definitions:
        return base_model
    return create_pydantic_model(  # type: ignore[call-overload]
        base_model.__name__,
        __base__=base_model,
        **field_definitions,
    )  # ty: ignore[no-matching-overload]


def _exact_validation_multiple_of(
    _validator: t.Any,
    multiple: t.Any,
    instance: t.Any,
    _schema: t.Any,
) -> t.Iterator[t.Any]:
    if _is_numeric(instance) and not _is_json_multiple_of(instance, multiple):
        yield jsonschema_exceptions.ValidationError(
            f"{instance!r} is not a multiple of {multiple!r}"
        )


def _exact_validation_pattern(
    _validator: Validator,
    pattern: t.Any,
    instance: t.Any,
    _schema: t.Any,
) -> t.Iterator[t.Any]:
    if not isinstance(instance, str) or not isinstance(pattern, str):
        return
    matcher = _string_pattern_matcher(pattern, _schema.get("maxLength"))
    try:
        matches = matcher(instance)
    except ValueError as exc:
        yield jsonschema_exceptions.ValidationError(str(exc))
        return
    if not matches:
        yield jsonschema_exceptions.ValidationError(
            f"{instance!r} does not match {pattern!r}"
        )


def _safe_pattern_properties(
    validator: t.Any,
    pattern_properties: t.Any,
    instance: t.Any,
    _schema: t.Any,
) -> t.Iterator[t.Any]:
    """jsonschema's `patternProperties` with keys matched in linear time."""
    if not validator.is_type(instance, "object"):
        return

    for pattern, subschema in pattern_properties.items():
        matches_key = _linear_pattern_matcher(pattern)
        if matches_key is None:
            # Conversion rejects these first; fail closed if one slips past.
            yield jsonschema_exceptions.ValidationError(
                _unsupported_pattern_property_message(pattern)
            )
            continue
        for key, value in instance.items():
            if matches_key(key):
                yield from validator.descend(
                    value,
                    subschema,
                    path=key,
                    schema_path=pattern,
                )


def _extras_msg(extras: t.Sequence[t.Any]) -> t.Tuple[str, str]:
    verb = "was" if len(extras) == 1 else "were"
    return ", ".join(repr(extra) for extra in extras), verb


def _safe_additional_properties(
    validator: t.Any,
    additional: t.Any,
    instance: t.Any,
    schema: t.Any,
) -> t.Iterator[t.Any]:
    """jsonschema's `additionalProperties` with keys matched in linear time."""
    if not validator.is_type(instance, "object"):
        return

    properties = schema.get("properties", {})
    patterns = list(schema.get("patternProperties", {}))
    matchers = []
    # jsonschema searches the `|`-joined patterns, so a lone "" matches nothing.
    if "|".join(patterns):
        for pattern in patterns:
            matches_key = _linear_pattern_matcher(pattern)
            if matches_key is None:
                yield jsonschema_exceptions.ValidationError(
                    _unsupported_pattern_property_message(pattern)
                )
                return
            matchers.append(matches_key)
    extras = {
        key
        for key in instance
        if key not in properties
        and not any(matches_key(key) for matches_key in matchers)
    }

    if validator.is_type(additional, "object"):
        for extra in extras:
            yield from validator.descend(instance[extra], additional, path=extra)
    elif not additional and extras:
        if "patternProperties" in schema:
            verb = "does" if len(extras) == 1 else "do"
            joined = ", ".join(repr(each) for each in sorted(extras))
            joined_patterns = ", ".join(
                repr(each) for each in sorted(schema["patternProperties"])
            )
            yield jsonschema_exceptions.ValidationError(
                f"{joined} {verb} not match any of the regexes: {joined_patterns}"
            )
        else:
            error = "Additional properties are not allowed (%s %s unexpected)"
            yield jsonschema_exceptions.ValidationError(
                error % _extras_msg(sorted(extras, key=str))
            )


class _LinearRegexModule:
    """Stands in for `re` inside jsonschema's evaluated-property helpers, whose
    only regex use is `re.search(pattern, key)` over `patternProperties`."""

    @staticmethod
    def search(pattern: t.Any, string: t.Any) -> t.Optional[bool]:
        matches_key = _linear_pattern_matcher(pattern)
        if matches_key is None:
            raise ValueError(_unsupported_pattern_property_message(pattern))
        return True if matches_key(string) else None


def _unsupported_unevaluated_properties(
    validator: t.Any,
    _unevaluated: t.Any,
    instance: t.Any,
    _schema: t.Any,
) -> t.Iterator[t.Any]:
    if validator.is_type(instance, "object"):
        yield jsonschema_exceptions.ValidationError(
            "unevaluatedProperties is not supported with the installed jsonschema"
        )


def _linear_unevaluated_properties(keyword: t.Any) -> t.Any:
    """Rebind jsonschema's `unevaluatedProperties` (Draft 2020-12) so its
    `patternProperties` key matching uses `_LinearRegexModule`.

    The keyword's semantics are long and version-specific, so the original
    code objects run unchanged against copied module globals; nothing global
    is patched. If the helper no longer reaches regexes through a module-level
    `re`, the keyword fails closed instead of silently using `re`.
    """
    module_globals = getattr(keyword, "__globals__", None)
    finder = (module_globals or {}).get("find_evaluated_property_keys_by_schema")
    finder_globals = getattr(finder, "__globals__", None)
    if (
        not isinstance(keyword, types.FunctionType)
        or not isinstance(finder, types.FunctionType)
        or keyword.__closure__ is not None
        or finder.__closure__ is not None
        or finder_globals is None
        or finder_globals.get("re") is not re
        or "re" not in finder.__code__.co_names
        or "re" in keyword.__code__.co_names
    ):
        return _unsupported_unevaluated_properties

    linear_finder_globals = dict(finder_globals)
    linear_finder = types.FunctionType(
        finder.__code__,
        linear_finder_globals,
        finder.__name__,
        finder.__defaults__,
    )
    linear_finder_globals["re"] = _LinearRegexModule
    linear_finder_globals["find_evaluated_property_keys_by_schema"] = linear_finder

    linear_keyword_globals = dict(keyword.__globals__)
    linear_keyword_globals["re"] = _LinearRegexModule
    linear_keyword_globals["find_evaluated_property_keys_by_schema"] = linear_finder
    return types.FunctionType(
        keyword.__code__,
        linear_keyword_globals,
        keyword.__name__,
        keyword.__defaults__,
    )


_SAFE_REGEX_VALIDATOR_CLASSES: t.Set[t.Any] = set()


def _exact_validation_format(
    _validator: t.Any, format_name: t.Any, value: t.Any, _schema: t.Any
) -> t.Iterator[jsonschema_exceptions.ValidationError]:
    if not matches_json_schema_format(format_name, value):
        yield jsonschema_exceptions.ValidationError(
            f"{value!r} is not a valid {format_name!r} string"
        )


def _exact_validation_encoding(
    _validator: t.Any, encoding: t.Any, value: t.Any, _schema: t.Any
) -> t.Iterator[jsonschema_exceptions.ValidationError]:
    if not matches_json_schema_encoding(encoding, value):
        yield jsonschema_exceptions.ValidationError("string is not valid base64")


@functools.lru_cache(maxsize=None)
def _with_safe_regex_keywords(validator_class: t.Any) -> t.Any:
    """Extend a jsonschema validator class so no keyword evaluates a schema
    regex with Python `re` on unbounded input.

    jsonschema's `evolve` (used by `descend` for every subschema) switches to
    the stock class of any subschema that declares `$schema`, which would drop
    these overrides. The returned class keeps the dialect switch but re-applies
    the regex overrides to the class it switches to.
    """
    if validator_class in _SAFE_REGEX_VALIDATOR_CLASSES:
        return validator_class
    overrides = {
        "additionalProperties": _safe_additional_properties,
        "pattern": _exact_validation_pattern,
        "patternProperties": _safe_pattern_properties,
        "format": _exact_validation_format,
        "multipleOf": _exact_validation_multiple_of,
        "contentEncoding": _exact_validation_encoding,
    }
    reference_validator = validator_class.VALIDATORS["$ref"]

    def resolve_reference(
        validator: t.Any, reference: t.Any, instance: t.Any, schema: t.Any
    ) -> t.Any:
        if isinstance(reference, str) and "#" in reference:
            resource, fragment = reference.split("#", 1)
            if not fragment.startswith("/"):
                reference = resource + "#" + unquote(fragment)
        return reference_validator(validator, reference, instance, schema)

    overrides["$ref"] = resolve_reference
    unevaluated = validator_class.VALIDATORS.get("unevaluatedProperties")
    if unevaluated is not None:
        overrides["unevaluatedProperties"] = _linear_unevaluated_properties(unevaluated)
    return _install_safe_regex_evolve(
        jsonschema_validators.extend(
            validator_class,
            overrides,
            type_checker=validator_class.TYPE_CHECKER.redefine(
                "number", lambda checker, value: _matches_json_type("number", value)
            ),
        )
    )


@functools.lru_cache(maxsize=None)
def _exact_validator_class(
    base: t.Any = jsonschema_validators.Draft7Validator,
) -> t.Any:
    return _with_safe_regex_keywords(base)


def _install_safe_regex_evolve(validator_class: t.Any) -> t.Any:
    stock_evolve = validator_class.evolve

    def evolve(self: t.Any, **changes: t.Any) -> t.Any:
        evolved = stock_evolve(self, **changes)
        evolved_class: t.Any = type(evolved)
        if evolved_class in _SAFE_REGEX_VALIDATOR_CLASSES:
            return evolved
        # Rebuild on the safe variant, copying init fields exactly as
        # jsonschema's own `evolve` does.
        safe_class = _with_safe_regex_keywords(evolved_class)
        return safe_class(
            **{
                field.alias: getattr(evolved, field.name)
                for field in evolved_class.__attrs_attrs__
                if field.init
            }
        )

    validator_class.evolve = evolve
    _SAFE_REGEX_VALIDATOR_CLASSES.add(validator_class)
    return validator_class


def _validate_json_schema(
    schema: t.Union[bool, t.Dict[str, t.Any]],
    root_schema: t.Dict[str, t.Any],
) -> t.Callable[[t.Any], t.Any]:
    """Compile an exact JSON Schema acceptance check for a Pydantic model."""
    # Exact validation sees the same closed objects as native conversion.
    validation_root = prepare_json_schema_object_policy(
        _schema_for_exact_validation(root_schema)
    )
    validation_schema = prepare_json_schema_object_policy(
        _schema_for_exact_validation(schema), root_schema=validation_root
    )
    # The SDK contract is Draft 7 plus the OpenAPI 3.0 boolean spelling for
    # exclusive bounds. Falling the entire document back to Draft 4 would make
    # `contains`, `const`, `if`/`then`/`else`, and `propertyNames` disappear.
    # Schema regexes (`pattern`, `patternProperties`, `additionalProperties`
    # key matching) never run on unbounded Python `re`, which is exponential
    # on inputs such as `(a+)+$`.
    _validate_dynamic_object_policies(validation_schema, validation_root)
    validator_class = _exact_validator_class(_validator_class_for(validation_root))
    validator = validator_class(
        validation_root,
        registry=SchemaReferenceResolver(validation_root).registry,
    ).evolve(schema=validation_schema)

    def validate(value: t.Any) -> t.Any:
        error = next(validator.iter_errors(value), None)
        if error is not None:
            location = ".".join(str(part) for part in error.path)
            message = f"{location}: {error.message}" if location else error.message
            raise ValueError(message)
        return value

    return validate


def _json_schema_validators_at(
    root_schema: t.Dict[str, t.Any], pointers: t.Iterable[str]
) -> t.Callable[[str], t.Callable[[t.Any], bool]]:
    """Accept what the subschemas at ``pointers`` accept in the prepared document.

    Lowering ``nullable`` wraps a node and moves everything below it, so a
    private reference to each pointer is prepared along with the document and
    follows the move. The document is prepared once, so asking for many
    pointers costs little more than asking for one. The returned function
    gives the check for a pointer that was listed in ``pointers``.
    """
    definitions = root_schema.get("$defs") or {}
    prefix = "__composio_scoped_validation"
    while any(name.startswith(prefix) for name in definitions):
        prefix += "_"
    names = {
        pointer: f"{prefix}{position}"
        for position, pointer in enumerate(dict.fromkeys(pointers))
    }
    prepared = prepare_json_schema_object_policy(
        {
            **root_schema,
            "$defs": {
                **definitions,
                **{name: {"$ref": pointer} for pointer, name in names.items()},
            },
        }
    )
    document = _exact_validator_class(_validator_class_for(prepared))(
        prepared, registry=SchemaReferenceResolver(prepared).registry
    )

    def at(pointer: str) -> t.Callable[[t.Any], bool]:
        validator = document.evolve(schema=prepared["$defs"][names[pointer]])
        return lambda value: next(validator.iter_errors(value), None) is None

    return at


def _contains_reference_data(value: t.Any) -> bool:
    if isinstance(value, dict):
        return "$ref" in value or any(
            _contains_reference_data(child) for child in value.values()
        )
    if isinstance(value, list):
        return any(_contains_reference_data(child) for child in value)
    return False


def _with_exact_validation_annotation(
    annotation: t.Any,
    schema: t.Dict[str, t.Any],
    root_schema: t.Dict[str, t.Any],
) -> t.Type[t.Any]:
    """Validate the raw value before Pydantic coercion or default handling."""
    validate_schema = _validate_json_schema(schema, root_schema)
    defaults = DefaultPlan(
        schema, root_schema, lambda node: _validate_json_schema(node, root_schema)
    )
    source = _SourceJsonSchema(schema, root_schema)
    projected = _project_source_schema(source)

    def materialize(value: t.Any, handler: t.Any) -> t.Any:
        value = validate_schema(value)
        if not _PARSING_NATIVE_PROJECTION.get():
            value = defaults.apply(value)
        token = _PARSING_NATIVE_PROJECTION.set(True)
        try:
            try:
                return handler(value)
            except ValidationError:
                return value
        finally:
            _PARSING_NATIVE_PROJECTION.reset(token)

    metadata: t.List[t.Any] = [WrapValidator(materialize), source]
    if not _contains_reference_data(projected):
        metadata.append(WithJsonSchema(projected))
    return t.cast(t.Type[t.Any], t.Annotated[(annotation, *metadata)])


def _with_exact_validation(
    model: t.Type[BaseModel],
    schema: t.Dict[str, t.Any],
    root_schema: t.Dict[str, t.Any],
) -> t.Type[t.Any]:
    """Keep model materialization while enforcing the source schema first."""
    validate_schema = _validate_json_schema(schema, root_schema)

    defaults = DefaultPlan(
        schema, root_schema, lambda node: _validate_json_schema(node, root_schema)
    )

    def validate_source_schema(cls, value: t.Any, handler: t.Any) -> t.Any:
        value = validate_schema(value)
        if not _PARSING_NATIVE_PROJECTION.get():
            value = defaults.apply(value)
        token = _PARSING_NATIVE_PROJECTION.set(True)
        try:
            return handler(value)
        finally:
            _PARSING_NATIVE_PROJECTION.reset(token)

    validator = model_validator(mode="wrap")(
        t.cast(t.Any, classmethod(validate_source_schema))
    )

    name = model.__name__
    source = _SourceJsonSchema(schema, root_schema)

    def model_json_schema(cls, *args: t.Any, **kwargs: t.Any) -> t.Dict[str, t.Any]:
        if _SOURCE_SCHEMA_ATTRIBUTE not in cls.__dict__:
            raise InvalidSchemaError(
                "Cannot export a derived Composio schema model; edit the JSON Schema and reconvert it."
            )
        return _model_source_schema(cls, cls.__dict__[_SOURCE_SCHEMA_ATTRIBUTE])

    return t.cast(
        t.Type[BaseModel],
        type(
            name,
            (model,),
            {
                "__module__": __name__,
                "__qualname__": name,
                "_validate_source_schema": validator,
                _SOURCE_SCHEMA_ATTRIBUTE: source,
                "model_json_schema": classmethod(model_json_schema),
            },
        ),
    )


def _convert_object_with_unsatisfiable_properties(
    schema: t.Dict[str, t.Any],
    *,
    root_schema: t.Optional[t.Dict[str, t.Any]] = None,
) -> t.Type[t.Any]:
    """Build an object model while retaining always-rejecting properties."""
    properties = schema.get("properties", {})
    required = set(schema.get("required", []))
    rejecting_properties = {
        name: prop_schema
        for name, prop_schema in properties.items()
        if _contains_unsatisfiable_schema(prop_schema)
    }
    ordinary_properties = {
        name: prop_schema
        for name, prop_schema in properties.items()
        if name not in rejecting_properties
    }

    model_name = schema.get("title", "GeneratedModel")
    base_schema = {
        **schema,
        "title": model_name,
        "properties": ordinary_properties,
        "required": [
            name for name in schema.get("required", []) if name in ordinary_properties
        ],
    }
    base_model = create_model_from_schema(
        _normalize_schema_for_library(base_schema),
        allow_undefined_array_items=True,
        allow_undefined_type=True,
    )

    field_definitions = {}
    for name, prop_schema in rejecting_properties.items():
        annotation = _filtered_schema_to_pydantic_type(
            prop_schema,
            root_schema=root_schema,
        )
        default = (
            ...
            if name in required
            else prop_schema.get("default")
            if isinstance(prop_schema, dict)
            else None
        )
        field_kwargs = {}
        if isinstance(prop_schema, dict):
            for metadata_key in ("description", "examples", "title"):
                if metadata_key in prop_schema:
                    field_kwargs[metadata_key] = prop_schema[metadata_key]
        field_definitions[name] = (
            annotation,
            Field(default, **field_kwargs),
        )

    return create_pydantic_model(  # type: ignore[call-overload]
        model_name,
        __base__=base_model,
        **field_definitions,
    )  # ty: ignore[no-matching-overload]


_TYPE_ARRAY_CHILD_KEYWORDS_MAPS = (
    "properties",
    "patternProperties",
    "$defs",
    "definitions",
)
_TYPE_ARRAY_CHILD_KEYWORDS_LISTS = ("anyOf", "allOf", "oneOf")
_TYPE_ARRAY_CHILD_KEYWORDS_SCHEMAS = (
    "items",
    "additionalItems",
    "additionalProperties",
    "contains",
    "propertyNames",
    "not",
    "if",
    "then",
    "else",
)


def _normalize_schema_for_library(schema: t.Any) -> t.Any:
    """Rewrite constructs the json-schema-to-pydantic library mishandles.

    - `type: [...]` becomes an equivalent `anyOf` of single-type schemas: the
      library applies every sibling constraint to every union member, so
      `{"type": ["string", "number"], "minLength": 2, "minimum": 10}` raises
      `TypeError` at validation time when a valid string hits the numeric
      constraint. Scoping constraints per member is semantically identical
      under Draft 7 (mismatched-type keywords are ignored).
    - `pattern` values the Rust regex crate rejects (ECMA look-around) are
      dropped from the library input; the exact-validation layer still
      enforces them through Python `re`.
    """
    if not isinstance(schema, dict):
        return schema

    result: t.Dict[str, t.Any] = {}
    for key, value in schema.items():
        if key == "default":
            continue
        if key in _TYPE_ARRAY_CHILD_KEYWORDS_MAPS and isinstance(value, dict):
            result[key] = {
                name: _normalize_schema_for_library(child)
                for name, child in value.items()
            }
        elif key in _TYPE_ARRAY_CHILD_KEYWORDS_LISTS and isinstance(value, list):
            result[key] = [_normalize_schema_for_library(child) for child in value]
        elif key in _TYPE_ARRAY_CHILD_KEYWORDS_SCHEMAS:
            result[key] = _normalize_schema_for_library(value)
        else:
            result[key] = value

    pattern = result.get("pattern")
    if isinstance(pattern, str) and not _pattern_supported_by_pydantic(pattern):
        del result["pattern"]

    # A one-member type array is the same as the bare type, and collapsing it
    # lets the constraint scoping below apply.
    if isinstance(result.get("type"), list) and len(result["type"]) == 1:
        result["type"] = result["type"][0]

    # The library applies scalar keywords unconditionally, so a keyword that
    # does not scope to the declared type (or any keyword on a typeless
    # schema) raises TypeError at validation time on mismatched instances.
    # Drop them from the library input; the exact-validation layer that wraps
    # every object conversion still enforces them per Draft 7.
    declared_type = result.get("type")
    if isinstance(declared_type, str):
        scoped_keywords = _TYPE_SCOPED_KEYWORDS.get(declared_type)
        if scoped_keywords is not None:
            for keyword in _SCALAR_CONSTRAINT_KEYWORDS - scoped_keywords:
                result.pop(keyword, None)
    elif declared_type is None:
        for keyword in _SCALAR_CONSTRAINT_KEYWORDS:
            result.pop(keyword, None)

    type_ = result.get("type")
    if not isinstance(type_, list) or len(type_) < 2:
        return result

    members = []
    for member in type_:
        member_schema: t.Dict[str, t.Any] = {"type": member}
        scoped = _TYPE_SCOPED_KEYWORDS.get(member, frozenset())
        for keyword in scoped | _TYPE_ARRAY_SHARED_KEYWORDS:
            if keyword in result:
                member_schema[keyword] = result[keyword]
        members.append(member_schema)

    wrapper: t.Dict[str, t.Any] = {
        key: value
        for key, value in result.items()
        if key in _TYPE_ARRAY_WRAPPER_KEYWORDS
    }
    wrapper["anyOf"] = members
    return wrapper


def _convert_with_library(
    schema: t.Dict[str, t.Any],
    *,
    root_schema: t.Optional[t.Dict[str, t.Any]] = None,
) -> t.Union[t.Type, t.Any]:
    """Use json-schema-to-pydantic for complex schema conversion."""
    # Dynamic-key policy compilation is an acceptance boundary, so it must run
    # outside the legacy library-conversion fallback below. Invalid patterns or
    # references must fail closed instead of silently changing the field to str.
    if schema.get("type") == "object":
        document_root = root_schema if root_schema is not None else schema
        schema = prepare_json_schema_object_policy(schema, root_schema=document_root)
        if "const" in schema or "enum" in schema:
            # Object literals must retain their exact value; model defaults
            # would change it, and RootModel cannot use the extra-key mixin.
            return _with_exact_validation_annotation(
                t.Annotated[
                    t.Dict[str, t.Any],
                    WithJsonSchema(_schema_for_exact_validation(schema)),
                ],
                schema,
                document_root,
            )
        if _contains_unsatisfiable_schema(schema.get("properties", {})):
            try:
                base_model = _convert_object_with_unsatisfiable_properties(
                    schema,
                    root_schema=document_root,
                )
            except (SchemaError, CombinerError) as e:
                logger.debug(
                    f"Library schema conversion failed: {e}, preserving exact validation"
                )
                return _with_exact_validation_annotation(
                    t.Any,
                    schema,
                    document_root,
                )
            except Exception as e:
                logger.debug(
                    f"Unexpected error in schema conversion: {e}, preserving exact validation"
                )
                return _with_exact_validation_annotation(
                    t.Any,
                    schema,
                    document_root,
                )
            return _with_exact_validation(
                apply_object_policy(
                    schema,
                    _apply_nested_object_policies(schema, base_model, document_root),
                    root_schema=document_root,
                ),
                schema,
                document_root,
            )
        # A property-less object with no dynamic-key constraints accepts and
        # preserves arbitrary content. Modelling it as an empty Pydantic
        # model instead silently discarded every key (issue #4064).
        if object_is_open(schema) and not schema.get("patternProperties"):
            return t.cast(t.Type, t.Dict[str, t.Any])
        if "title" not in schema:
            schema = {**schema, "title": "GeneratedModel"}

        try:
            base_model = create_model_from_schema(
                _normalize_schema_for_library(schema),
                allow_undefined_array_items=True,
                allow_undefined_type=True,
            )
        except (SchemaError, CombinerError) as e:
            logger.debug(
                f"Library schema conversion failed: {e}, preserving exact validation"
            )
            return _with_exact_validation_annotation(
                t.Any,
                schema,
                document_root,
            )
        except Exception as e:
            logger.debug(
                f"Unexpected error in schema conversion: {e}, preserving exact validation"
            )
            return _with_exact_validation_annotation(
                t.Any,
                schema,
                document_root,
            )

        if not (isinstance(base_model, type) and issubclass(base_model, BaseModel)):
            return _with_exact_validation_annotation(t.Any, schema, document_root)
        base_model = _relax_exact_model_fields(schema, base_model)
        return _with_exact_validation(
            apply_object_policy(
                schema,
                _apply_nested_object_policies(schema, base_model, document_root),
                root_schema=document_root,
            ),
            schema,
            document_root,
        )

    try:
        # Handle top-level combiner without type (e.g., {"anyOf": [...]})
        if (
            any(k in schema for k in ("anyOf", "allOf", "oneOf"))
            and "type" not in schema
        ):
            return _handle_toplevel_combiner(schema, root_schema=root_schema)

        # For array schemas
        if schema.get("type") == "array":
            items = schema.get("items")
            if _is_unsatisfiable_schema(items):
                return t.List[_UnsatisfiableSchema]  # type: ignore[return-value]
            if items:
                item_type = _filtered_schema_to_pydantic_type(
                    items,
                    root_schema=root_schema,
                )
                return t.List[t.cast(t.Type, item_type)]  # type: ignore
            return t.List

        # Fallback to simple type
        return _convert_simple_type(schema)

    except Exception as e:
        logger.debug(
            f"Unexpected error in schema conversion: {e}, preserving exact validation"
        )
        document_root = root_schema if root_schema is not None else schema
        return _with_exact_validation_annotation(t.Any, schema, document_root)


def _handle_toplevel_combiner(
    schema: t.Dict[str, t.Any],
    *,
    root_schema: t.Optional[t.Dict[str, t.Any]] = None,
) -> t.Union[t.Type, t.Any]:
    """
    Handle top-level combiner schemas (anyOf, allOf, oneOf without "type").

    The library can handle these directly - it returns the appropriate type.
    """
    try:
        # Try direct conversion - library handles anyOf/oneOf/allOf at top level
        result = create_model_from_schema(
            _normalize_schema_for_library(schema),
            allow_undefined_array_items=True,
            allow_undefined_type=True,
        )
        if result is type(None):
            return type(None)
        if "allOf" in schema:
            options = schema.get("allOf")
            requires_object = isinstance(options, list) and any(
                isinstance(option, dict) and option.get("type") == "object"
                for option in options
            )
            if (
                requires_object
                and isinstance(result, type)
                and issubclass(result, BaseModel)
            ):
                document_root = root_schema if root_schema is not None else schema
                return _with_exact_validation(result, schema, document_root)

            # The library models scalar intersections as object models.
            # Preserve the JSON value and let exact validation own acceptance.
            return t.Any
        # A library model for anyOf/oneOf drops sibling assertions such as
        # `required` and exclusive oneOf matching; let the source schema own it.
        if isinstance(result, type) and issubclass(result, BaseModel):
            document_root = root_schema if root_schema is not None else schema
            return _with_exact_validation(result, schema, document_root)
        return result
    except (SchemaError, CombinerError):
        pass
    except Exception:
        pass

    # Fallback: manually build union type for anyOf/oneOf
    if "anyOf" in schema or "oneOf" in schema:
        options = schema.get("anyOf", schema.get("oneOf", []))
        return _build_union_from_options(options, root_schema=root_schema)

    # The caller supplies a nonempty combiner; the union cases returned above.
    return json_schema_to_pydantic_type(
        schema["allOf"][0],
        root_schema=root_schema,
    )


def _build_union_from_options(
    options: t.List[t.Dict[str, t.Any]],
    *,
    root_schema: t.Optional[t.Dict[str, t.Any]] = None,
) -> t.Type:
    """Build a Union type from a list of schema options."""
    pydantic_types = []
    has_null = False

    for option in options:
        ptype = json_schema_to_pydantic_type(option, root_schema=root_schema)
        if ptype is type(None):
            has_null = True
            continue
        pydantic_types.append(ptype)

    if len(pydantic_types) == 0:
        return type(None) if has_null else _UnsatisfiableSchema

    if len(pydantic_types) == 1:
        base_type = pydantic_types[0]
        if has_null:
            return t.Optional[t.cast(t.Type, base_type)]  # type: ignore
        return base_type

    # Build union
    cast_types = [t.cast(t.Type, ptype) for ptype in pydantic_types]
    union_type = reduce(lambda a, b: t.Union[a, b], cast_types)
    if has_null:
        return t.Optional[union_type]  # type: ignore
    return union_type  # ty: ignore[invalid-explicit-return]
