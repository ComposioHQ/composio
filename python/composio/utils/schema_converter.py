"""Pydantic carriers for JSON Schema documents.

A converted schema is not translated into Pydantic constraints. It becomes a
carrier that holds the source document: ``jsonschema`` decides acceptance,
``schema_defaults`` inserts defaults, and export returns the document itself.
Object schemas become a ``BaseModel`` so frameworks can enumerate their fields;
every other schema becomes an ``Annotated`` type whose Python type is only a
label for introspection.
"""

import contextvars
import decimal
import functools
import math
import re
import types
import typing as t
from urllib.parse import unquote

from jsonschema import exceptions as jsonschema_exceptions
from jsonschema import validators as jsonschema_validators
from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    TypeAdapter,
    create_model,
    model_validator,
)
from pydantic.fields import FieldInfo
from pydantic_core import core_schema

from composio.exceptions import InvalidSchemaError
from composio.utils.schema_defaults import DefaultPlan, mentions_defaults
from composio.utils.schema_formats import (
    matches_json_schema_encoding,
    matches_json_schema_format,
)
from composio.utils.schema_patterns import (
    _compile_pattern_property,
    _linear_pattern_matcher,
    _string_pattern_matcher,
    _unsupported_pattern_property_message,
)
from composio.utils.schema_policy import (
    CONTEXTUAL_KEYWORDS,
    prepare_json_schema_object_policy,
)
from composio.utils.schema_positions import (
    LITERAL_DATA_KEYWORDS,
    SCHEMA_ARRAY_KEYWORDS,
    SCHEMA_VALUE_KEYWORDS,
    SchemaDraft,
    SchemaPosition,
    assert_finite_schema_numbers,
    check_supported_schema_keywords,
    dialect_child_position,
    ignores_ref_siblings,
    json_schema_draft,
    keyword_is_active,
)
from composio.utils.schema_references import SchemaReferenceResolver

# Set while a model's fields parse a value whose defaults the model already
# inserted. A field must not insert a default the whole document rejected.
_DEFAULTS_APPLIED = contextvars.ContextVar("composio_defaults_applied", default=False)
_SOURCE_SCHEMA_ATTRIBUTE = "__composio_source_json_schema__"


class _SchemaDocument:
    """A root schema prepared and indexed once for everything converted from it.

    References resolve by node identity, so a subschema keeps the base URI of
    its ``$id`` resource only while it stays a node of this prepared root.
    """

    def __init__(self, schema: t.Any):
        self._authored = schema
        self.root = prepare_json_schema_object_policy(schema)
        self.resolver = SchemaReferenceResolver(self.root)
        self._checked: t.Set[t.Tuple[int, t.Any]] = set()
        validator_class = _exact_validator_class(_validator_class_for(self.root))
        self._validator = validator_class(self.root, registry=self.resolver.registry)

    @functools.cached_property
    def mentions_defaults(self) -> bool:
        return mentions_defaults(self.root)

    def node(self, schema: t.Any) -> t.Any:
        """The prepared form of an authored subschema."""
        if not isinstance(schema, dict):
            return schema
        if schema is self._authored:
            return self.root
        located = self._locate(schema)
        if located is not None:
            return located
        return prepare_json_schema_object_policy(schema, root_schema=self.root)

    def _locate(self, schema: t.Dict[str, t.Any]) -> t.Optional[t.Dict[str, t.Any]]:
        """Find an authored node in the prepared root.

        A composition branch or predicate is prepared for the object around it,
        so it has no standalone form there.
        """
        stack: t.List[t.Tuple[t.Any, t.Any]] = [(self._authored, self.root)]
        seen: t.Set[int] = set()
        while stack:
            authored, prepared = stack.pop()
            if authored is schema:
                return prepared if isinstance(prepared, dict) else None
            if id(authored) in seen:
                continue
            seen.add(id(authored))
            if isinstance(authored, dict) and isinstance(prepared, dict):
                stack.extend(
                    (child, prepared[key])
                    for key, child in authored.items()
                    if key in prepared
                    and key not in LITERAL_DATA_KEYWORDS
                    and key not in CONTEXTUAL_KEYWORDS
                )
            elif isinstance(authored, list) and isinstance(prepared, list):
                stack.extend(zip(authored, prepared))
        return None

    def compile(self, schema: t.Any) -> t.Callable[[t.Any], t.Any]:
        """Compile an exact JSON Schema acceptance check for a prepared node."""
        # The SDK contract is Draft 7 plus the OpenAPI 3.0 boolean spelling for
        # exclusive bounds. Falling the entire document back to Draft 4 would make
        # `contains`, `const`, `if`/`then`/`else`, and `propertyNames` disappear.
        # Schema regexes (`pattern`, `patternProperties`, `additionalProperties`
        # key matching) never run on unbounded Python `re`, which is exponential
        # on inputs such as `(a+)+$`.
        _validate_dynamic_object_policies(
            schema, self.root, self._checked, self.resolver
        )
        validator = self._validator.evolve(
            schema=schema, _resolver=self.resolver.context(schema)
        )

        def validate(value: t.Any) -> t.Any:
            try:
                assert_finite_schema_numbers(value)
                error = next(validator.iter_errors(value), None)
            except (InvalidSchemaError, RecursionError) as exc:
                raise ValueError(str(exc)) from exc
            if error is not None:
                location = ".".join(str(part) for part in error.path)
                message = f"{location}: {error.message}" if location else error.message
                raise ValueError(message)
            return value

        return validate


class _SourceJsonSchema:
    """A compiled schema document, usable as ``Annotated`` metadata."""

    def __init__(self, schema: t.Dict[str, t.Any], document: _SchemaDocument):
        self.schema = schema
        self.root_schema = document.root
        self._check = document.compile(schema)
        self._defaults = DefaultPlan(
            schema,
            document.root,
            document.compile,
            resolver=document.resolver,
            mentions_defaults=document.mentions_defaults,
        )

    def validate(self, value: t.Any) -> t.Any:
        value = self._check(value)
        return value if _DEFAULTS_APPLIED.get() else self._defaults.apply(value)

    def _validate_leaf(self, value: t.Any) -> t.Any:
        value = self.validate(value)
        schema_type = self.schema.get("type")
        is_integer_only = schema_type == "integer" or (
            isinstance(schema_type, list)
            and "integer" in schema_type
            and "number" not in schema_type
        )
        if is_integer_only and isinstance(value, float):
            return _integer_from_float(value)
        return value

    def __get_pydantic_core_schema__(
        self, _source: t.Any, _handler: t.Any
    ) -> core_schema.CoreSchema:
        return core_schema.no_info_plain_validator_function(self._validate_leaf)

    def __get_pydantic_json_schema__(
        self, _core_schema: core_schema.CoreSchema, _handler: t.Any
    ) -> t.Dict[str, t.Any]:
        return self.export_inline() or {}

    def export_inline(self) -> t.Optional[t.Dict[str, t.Any]]:
        """The source as part of a larger Pydantic schema, or None if it cannot be.

        Pydantic resolves every ``$ref`` key against its own definitions,
        including keys inside literal data.
        """
        projected = _without_literal_references(
            _project_source_schema(self), draft=json_schema_draft(self.root_schema)
        )
        return None if _contains_reference_data(projected) else projected


class _SourceModel(BaseModel):
    """Base of generated object models: the source document decides acceptance."""

    model_config = ConfigDict(extra="allow")

    @model_validator(mode="wrap")
    @classmethod
    def _validate_source_schema(cls, value: t.Any, handler: t.Any) -> t.Any:
        value = getattr(cls, _SOURCE_SCHEMA_ATTRIBUTE).validate(value)
        token = _DEFAULTS_APPLIED.set(True)
        try:
            return handler(value)
        finally:
            _DEFAULTS_APPLIED.reset(token)

    @classmethod
    def model_json_schema(cls, *args: t.Any, **kwargs: t.Any) -> t.Dict[str, t.Any]:
        return json_schema_from_pydantic_type(cls)

    @classmethod
    def __get_pydantic_json_schema__(
        cls, core_schema: core_schema.CoreSchema, handler: t.Any
    ) -> t.Dict[str, t.Any]:
        source = getattr(cls, _SOURCE_SCHEMA_ATTRIBUTE)
        if _SOURCE_SCHEMA_ATTRIBUTE in cls.__dict__:
            exported = source.export_inline()
            if exported is not None:
                return exported
        native = handler(core_schema)
        # `extra="allow"` keeps dynamic keys; it must not advertise a closed object as open.
        if source.schema.get("additionalProperties") is False:
            handler.resolve_ref_schema(native)["additionalProperties"] = False
        return native


def _project_source_schema(source: _SourceJsonSchema) -> t.Dict[str, t.Any]:
    schema = prepare_json_schema_object_policy(
        source.schema, root_schema=source.root_schema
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
    """Export the source document a converted type carries.

    Pydantic's own exporter rejects or rewrites literal data that looks like a
    reference, so owned types never go through it.
    """
    if isinstance(annotation, type) and issubclass(annotation, _SourceModel):
        source = annotation.__dict__.get(_SOURCE_SCHEMA_ATTRIBUTE)
        if source is None:
            raise InvalidSchemaError(
                "Cannot export a derived Composio schema model; edit the JSON Schema and reconvert it."
            )
        return _project_source_schema(source)
    if t.get_origin(annotation) is t.Annotated:
        for metadata in t.get_args(annotation)[1:]:
            if isinstance(metadata, _SourceJsonSchema):
                return _project_source_schema(metadata)
    return TypeAdapter(annotation).json_schema()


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


_RESERVED_FIELD_NAMES = frozenset(
    {"validate", *(name for name in dir(BaseModel) if name.startswith("model_"))}
)


def _python_type(schema: t.Any) -> t.Any:
    """The Python type introspection reports. Validation never consults it."""
    if not isinstance(schema, dict):
        return t.Any
    options = schema.get("anyOf") or schema.get("oneOf")
    if options and "type" not in schema:
        return t.Union[
            tuple(_python_type(option) for option in options if option is not False)
            or t.Any
        ]
    if "type" not in schema:
        return t.Any
    declared = schema["type"]
    members = declared if isinstance(declared, list) else [declared]
    return t.Union[
        tuple(PYDANTIC_TYPE_TO_PYTHON_TYPE.get(member, str) for member in members)
        or t.Any
    ]


def json_schema_to_pydantic_type(
    json_schema: t.Union[t.Dict[str, t.Any], bool],
    *,
    root_schema: t.Optional[t.Dict[str, t.Any]] = None,
) -> t.Any:
    """
    Converts a JSON schema type to a Pydantic type.

    :param json_schema: The JSON schema to convert (can be dict or boolean).
    :param root_schema: Full schema document used to resolve nested local references.
    :return: A Pydantic type.
    """
    if root_schema is not None:
        document = _SchemaDocument(root_schema)
        return _prepared_schema_type(document.node(json_schema), document)
    document = _SchemaDocument({"not": {}} if json_schema is False else json_schema)
    return _prepared_schema_type(document.root, document)


def _prepared_schema_type(
    schema: t.Union[bool, t.Dict[str, t.Any]],
    document: _SchemaDocument,
    ancestors: t.FrozenSet[int] = frozenset(),
) -> t.Any:
    """Convert a prepared node of ``document``."""
    if schema is True:
        schema = {}
    if schema is False or ("$ref" not in schema and schema.get("type") == []):
        schema = {"not": {}}
    # A productive recursive field keeps the source validator at the cycle.
    if id(schema) not in ancestors and _is_object_model(schema):
        return _source_model(
            schema.get("title", "GeneratedModel"), schema, document, ancestors=ancestors
        )
    label = (
        t.Any
        if "$ref" in schema and ignores_ref_siblings(document.root)
        else _python_type(schema)
    )
    return t.Annotated[label, _SourceJsonSchema(schema, document)]  # ty: ignore[invalid-type-form]


def _is_object_model(schema: t.Dict[str, t.Any]) -> bool:
    """Whether a schema describes one object whose fields are worth naming.

    Object literals and objects open to any key stay plain dictionaries.
    """
    # A prepared schema has siblings beside `$ref` only where Draft 7 ignores them.
    if "$ref" in schema or "const" in schema or "enum" in schema:
        return False
    if _declares_object(schema):
        return (
            bool(schema.get("properties") or schema.get("patternProperties"))
            or schema.get("additionalProperties", True) is not True
        )
    return "type" not in schema and any(
        isinstance(branch, dict) and _declares_object(branch)
        for branch in schema.get("allOf", ())
    )


def _declares_object(schema: t.Dict[str, t.Any]) -> bool:
    return "$ref" not in schema and schema.get("type") in ("object", ["object"])


def _source_model(
    name: str,
    schema: t.Dict[str, t.Any],
    document: _SchemaDocument,
    fields: t.Optional[t.Dict[str, t.Any]] = None,
    *,
    ancestors: t.FrozenSet[int] = frozenset(),
) -> t.Type[BaseModel]:
    """Build the model for an object schema, with its properties as fields."""
    source = _SourceJsonSchema(schema, document)
    if fields is None:
        properties, required = _conjoined_properties(schema, document)
        fields = _property_fields(
            properties, required, document, ancestors | {id(schema)}
        )
    model = create_model(name, __base__=_SourceModel, **fields)
    setattr(model, _SOURCE_SCHEMA_ATTRIBUTE, source)
    return model


def _conjoined_properties(
    schema: t.Dict[str, t.Any], document: _SchemaDocument
) -> t.Tuple[t.Dict[str, t.Any], t.Set[str]]:
    """The properties and required names of every schema that applies to the object."""
    siblings_apply = not ignores_ref_siblings(document.root)
    properties: t.Dict[str, t.Any] = {}
    required: t.Set[str] = set()
    seen: t.Set[int] = set()

    def collect(node: t.Any) -> None:
        if not isinstance(node, dict) or id(node) in seen:
            return
        seen.add(id(node))
        if "$ref" not in node or siblings_apply:
            for name, prop in node.get("properties", {}).items():
                if properties.get(name, True) is True:
                    properties[name] = prop
            if isinstance(node.get("required"), list):
                required.update(node["required"])
            for branch in node.get("allOf", ()):
                collect(branch)
        # Last, as in a prepared schema, so the node's own properties win.
        if "$ref" in node:
            collect(document.resolver.resolve(node["$ref"], node))

    collect(schema)
    return properties, required


def _property_fields(
    properties: t.Dict[str, t.Any],
    required: t.Collection[str],
    document: _SchemaDocument,
    ancestors: t.FrozenSet[int],
) -> t.Dict[str, t.Any]:
    # The source document inserts defaults, so an absent field reads None.
    taken = set(properties)
    fields = {}
    for name, prop in properties.items():
        annotation = _prepared_schema_type(prop, document, ancestors)
        field_name, field = _model_field(name, prop, required, None, annotation, taken)
        taken.add(field_name)
        fields[field_name] = field
    return fields


def _model_field(
    name: str,
    schema: t.Union[t.Dict[str, t.Any], bool],
    required: t.Collection[str],
    default: t.Any,
    annotation: t.Any,
    siblings: t.Collection[str],
) -> t.Tuple[str, t.Tuple[t.Any, FieldInfo]]:
    """Describe one property as a Pydantic field, renaming names Pydantic reserves."""
    annotations = schema if isinstance(schema, dict) else {}
    description = annotations.get("description")
    if "oneOf" in annotations:
        options = " | ".join(
            option.get("description", "") if isinstance(option, dict) else ""
            for option in annotations["oneOf"]
        )
        description = f"Any of the following options(separated by |): {options}"

    field_name = name
    if name.startswith("_"):
        field_name = f"field_{name.lstrip('_')}"
    elif name in _RESERVED_FIELD_NAMES:
        field_name = f"{name}_"
    if field_name != name:
        while field_name in siblings or field_name in _RESERVED_FIELD_NAMES:
            field_name += "_"

    field = Field(
        default=... if name in required else default,
        alias=None if field_name == name else name,
        description=description,
        examples=annotations.get("examples", []),
    )
    return field_name, (annotation, field)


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


def _validate_object_policy_schema(
    schema: t.Dict[str, t.Any],
    root_schema: t.Dict[str, t.Any],
) -> None:
    """Reject a dynamic object policy whose patterns or subschemas are invalid."""
    dynamic = []
    for pattern, pattern_schema in (schema.get("patternProperties") or {}).items():
        _compile_pattern_property(pattern)
        dynamic.append(pattern_schema)
    if isinstance(schema.get("additionalProperties"), dict):
        dynamic.append(schema["additionalProperties"])
    for subschema in dynamic:
        for _ in _iter_reachable_schemas(subschema, root_schema):
            pass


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
    reference = schema.get("$ref")
    ignored = isinstance(reference, str) and ignores_ref_siblings(root_schema)
    if not ignored:
        yield schema
    if isinstance(reference, str):
        resolved = reference_resolver.resolve(reference, schema)
        if isinstance(resolved, (dict, list)):
            yield from _iter_reachable_schemas(
                resolved, root_schema, visited, validator_class, reference_resolver
            )

    if ignored:
        return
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
        yield from _iter_reachable_schemas(
            items, root_schema, visited, validator_class, reference_resolver
        )

    dependencies = schema.get("dependencies")
    if keyword_is_active("dependencies", draft) and isinstance(dependencies, dict):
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
    checked: t.Set[t.Tuple[int, t.Any]],
    resolver: SchemaReferenceResolver,
) -> None:
    """Validate every reachable dynamic object policy before conversion fallback."""
    for candidate in _iter_reachable_schemas(
        schema, root_schema, checked, reference_resolver=resolver
    ):
        check_supported_schema_keywords(candidate)
        if "pattern" in candidate:
            pattern = candidate["pattern"]
            _string_pattern_matcher(pattern, candidate.get("maxLength"))
        if _has_dynamic_object_policy(candidate):
            _validate_object_policy_schema(candidate, root_schema)


def _is_numeric(value: t.Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _is_json_multiple_of(value: t.Any, multiple: t.Any) -> bool:
    """Decimal-scaled multipleOf, matching the Zod and Effect converters.

    Raw float modulo misreports common decimal steps (0.3 % 0.1 != 0 in
    binary floating point); comparing through `Decimal(str(...))` recovers the
    author's decimal intent.
    """
    number = decimal.Decimal(str(value))
    numerator, denominator = number.as_integer_ratio()
    step_numerator, step_denominator = decimal.Decimal(str(multiple)).as_integer_ratio()
    return (numerator * step_denominator) % (denominator * step_numerator) == 0


def _is_json_number(_checker: t.Any, value: t.Any) -> bool:
    return _is_numeric(value) and (isinstance(value, int) or math.isfinite(value))


def _integer_from_float(value: float) -> t.Union[int, float]:
    """Narrow an integral float unless its decimal spelling would change."""
    integer = int(value)
    exact = decimal.Decimal(str(value)) == decimal.Decimal(integer)
    return integer if exact else value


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
    _validator: t.Any,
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
_JSON_TYPE_NAMES = frozenset(
    {"array", "boolean", "integer", "null", "number", "object", "string"}
)


def _exact_validation_format(
    _validator: t.Any, format_name: t.Any, value: t.Any, _schema: t.Any
) -> t.Iterator[jsonschema_exceptions.ValidationError]:
    if not matches_json_schema_format(format_name, value):
        yield jsonschema_exceptions.ValidationError(
            f"{value!r} is not a valid {format_name!r} string"
        )


def _exact_validation_type(
    validator: t.Any, types: t.Any, instance: t.Any, _schema: t.Any
) -> t.Iterator[jsonschema_exceptions.ValidationError]:
    names = [types] if isinstance(types, str) else types
    # An unknown name, which jsonschema raises on, is the type of no value.
    if not any(
        validator.is_type(instance, name) for name in names if name in _JSON_TYPE_NAMES
    ):
        yield jsonschema_exceptions.ValidationError(
            f"{instance!r} is not of type {', '.join(map(repr, names))}"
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
        "type": _exact_validation_type,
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
    additional_items = validator_class.VALIDATORS.get("additionalItems")
    if additional_items is not None:

        def tuple_additional_items(
            validator: t.Any, extra: t.Any, instance: t.Any, schema: t.Any
        ) -> t.Any:
            # Only a tuple has additional items. jsonschema takes the length of a
            # boolean ``items``, which raises.
            if isinstance(schema.get("items"), list):
                return additional_items(validator, extra, instance, schema)
            return None

        overrides["additionalItems"] = tuple_additional_items
    unevaluated = validator_class.VALIDATORS.get("unevaluatedProperties")
    if unevaluated is not None:
        overrides["unevaluatedProperties"] = _linear_unevaluated_properties(unevaluated)
    return _install_safe_regex_evolve(
        jsonschema_validators.extend(
            validator_class,
            overrides,
            type_checker=validator_class.TYPE_CHECKER.redefine(
                "number", _is_json_number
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
    """Compile an exact JSON Schema acceptance check for a subschema."""
    document = _SchemaDocument(root_schema)
    return document.compile(document.node(schema))


def _without_literal_references(
    value: t.Any,
    position: SchemaPosition = "schema",
    draft: SchemaDraft = "7",
) -> t.Any:
    """Drop annotations that hold a literal ``$ref``, which assert nothing."""
    if isinstance(value, list) and position == "schema-array":
        return [_without_literal_references(child, draft=draft) for child in value]
    if not isinstance(value, dict) or position == "value":
        return value
    output = {}
    for key, child in value.items():
        child_position = dialect_child_position(position, key, child, draft)
        if (
            child_position == "value"
            and key not in ("const", "enum")
            and _contains_reference_data(child)
        ):
            continue
        output[key] = _without_literal_references(child, child_position, draft)
    return output


def _contains_reference_data(value: t.Any) -> bool:
    if isinstance(value, dict):
        return "$ref" in value or any(
            _contains_reference_data(child) for child in value.values()
        )
    if isinstance(value, list):
        return any(_contains_reference_data(child) for child in value)
    return False
