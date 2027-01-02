"""Generated from contract.json by generate-contract-constants.ts. Do not edit."""

from types import MappingProxyType

CONTRACT_VERSION = 2
DEFAULT_DIALECT = "draft-07"
SUPPORTED_DIALECT_URIS = MappingProxyType(
    {
        "draft-07": (
            "http://json-schema.org/draft-07/schema#",
            "http://json-schema.org/draft-07/schema",
            "https://json-schema.org/draft-07/schema#",
            "https://json-schema.org/draft-07/schema",
        ),
        "2020-12": (
            "https://json-schema.org/draft/2020-12/schema",
            "https://json-schema.org/draft/2020-12/schema#",
        ),
    }
)
DIALECT_REFERENCE_SIBLINGS = MappingProxyType(
    {
        "draft-07": "ignored",
        "2020-12": "conjunctive",
        "unversioned": "conjunctive",
    }
)
REJECTED_DIALECT_URIS = MappingProxyType(
    {
        "draft-03": (
            "http://json-schema.org/draft-03/schema#",
            "http://json-schema.org/draft-03/schema",
        ),
        "draft-04": (
            "http://json-schema.org/draft-04/schema#",
            "http://json-schema.org/draft-04/schema",
        ),
        "draft-06": (
            "http://json-schema.org/draft-06/schema#",
            "http://json-schema.org/draft-06/schema",
        ),
        "2019-09": (
            "https://json-schema.org/draft/2019-09/schema",
            "https://json-schema.org/draft/2019-09/schema#",
        ),
    }
)
DIALECT_REJECTION_ERROR = "unsupported-dialect"
DIALECT_REJECTION_MESSAGE_INCLUDES = (
    "$schema",
    "http://json-schema.org/draft-07/schema#",
    "https://json-schema.org/draft/2020-12/schema",
)
SCHEMA_MAP_KEYWORDS = frozenset(
    {"$defs", "definitions", "dependentSchemas", "patternProperties", "properties"}
)
SCHEMA_ARRAY_KEYWORDS = frozenset({"allOf", "anyOf", "oneOf", "prefixItems"})
SCHEMA_VALUE_KEYWORDS = frozenset(
    {
        "additionalItems",
        "additionalProperties",
        "contains",
        "else",
        "if",
        "not",
        "propertyNames",
        "then",
        "unevaluatedItems",
        "unevaluatedProperties",
    }
)
SCHEMA_OR_SCHEMA_ARRAY_KEYWORDS = frozenset({"items"})
SCHEMA_OR_STRING_ARRAY_MAP_KEYWORDS = frozenset({"dependencies"})
ANNOTATION_KEYWORDS = frozenset(
    {
        "$comment",
        "contentSchema",
        "default",
        "deprecated",
        "description",
        "examples",
        "readOnly",
        "title",
        "writeOnly",
    }
)
LITERAL_DATA_KEYWORDS = frozenset({"const", "default", "enum", "example", "examples"})
UNSUPPORTED_KEYWORDS = frozenset({"$dynamicAnchor", "$dynamicRef"})
KEYWORD_VALUE_SHAPES = MappingProxyType(
    {
        "array": frozenset({"enum"}),
        "boolean": frozenset({"uniqueItems"}),
        "count": frozenset(
            {
                "maxContains",
                "maxItems",
                "maxLength",
                "maxProperties",
                "minContains",
                "minItems",
                "minLength",
                "minProperties",
            }
        ),
        "number": frozenset({"maximum", "minimum"}),
        "numberOrBoolean": frozenset({"exclusiveMaximum", "exclusiveMinimum"}),
        "positiveNumber": frozenset({"multipleOf"}),
        "string": frozenset(
            {"$anchor", "$id", "$ref", "contentEncoding", "format", "pattern"}
        ),
        "stringArrayMap": frozenset({"dependentRequired"}),
        "stringOrStringArray": frozenset({"type"}),
    }
)
INACTIVE_KEYWORDS = MappingProxyType(
    {
        "draft-07": frozenset(
            {
                "$recursiveAnchor",
                "$recursiveRef",
                "dependentRequired",
                "dependentSchemas",
                "maxContains",
                "minContains",
                "prefixItems",
                "unevaluatedItems",
                "unevaluatedProperties",
            }
        ),
        "2020-12": frozenset({"$recursiveAnchor", "$recursiveRef", "additionalItems"}),
    }
)
ASSERTED_FORMATS = frozenset(
    {
        "date",
        "date-time",
        "duration",
        "email",
        "hostname",
        "ip",
        "ipv4",
        "ipv6",
        "time",
        "uri",
        "uuid",
    }
)
ASSERTED_CONTENT_ENCODINGS = frozenset({"base64"})
MAX_REF_CHAIN_DEPTH = 100
MAX_NODE_DEPTH = 512
MAX_DEREFERENCED_NODES = 100000
MAX_NULL_CHECK_DEPTH = 64
MAX_NULL_CHECK_NODES = 2000
MAX_PATTERN_LENGTH = 1024
FALLBACK_MAX_INPUT_LENGTH = 1000
LARGE_QUANTIFIER_SPAN = 16
MAX_FALLBACK_DEGREE = 2
MAX_FALLBACK_CHOICES = 64
MAX_FALLBACK_REPEAT_COUNT = 64
ERROR_CODES = frozenset(
    {
        "ambiguous-reference",
        "invalid-composition",
        "invalid-default",
        "invalid-keyword",
        "invalid-schema-map",
        "nonproductive-reference-cycle",
        "unresolved-reference",
        "unsupported-dialect",
        "unsupported-pattern",
        "unsupported-vocabulary",
    }
)
