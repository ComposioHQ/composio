// Generated from test/fixtures/json-schema/contract.json by generate-contract-constants.ts. Do not edit.

export const CONTRACT_VERSION = 2;
export const DEFAULT_DIALECT = 'draft-07' as const;
export const SUPPORTED_DIALECT_URIS = {
  'draft-07': [
    'http://json-schema.org/draft-07/schema#',
    'http://json-schema.org/draft-07/schema',
    'https://json-schema.org/draft-07/schema#',
    'https://json-schema.org/draft-07/schema',
  ],
  '2020-12': [
    'https://json-schema.org/draft/2020-12/schema',
    'https://json-schema.org/draft/2020-12/schema#',
  ],
} as const;
export const DIALECT_REFERENCE_SIBLINGS = {
  'draft-07': 'ignored',
  '2020-12': 'conjunctive',
  unversioned: 'conjunctive',
} as const;
export const REJECTED_DIALECT_URIS = {
  'draft-03': ['http://json-schema.org/draft-03/schema#', 'http://json-schema.org/draft-03/schema'],
  'draft-04': ['http://json-schema.org/draft-04/schema#', 'http://json-schema.org/draft-04/schema'],
  'draft-06': ['http://json-schema.org/draft-06/schema#', 'http://json-schema.org/draft-06/schema'],
  '2019-09': [
    'https://json-schema.org/draft/2019-09/schema',
    'https://json-schema.org/draft/2019-09/schema#',
  ],
} as const;
export const DIALECT_REJECTION_ERROR = 'unsupported-dialect' as const;
export const DIALECT_REJECTION_MESSAGE_INCLUDES = [
  '$schema',
  'http://json-schema.org/draft-07/schema#',
  'https://json-schema.org/draft/2020-12/schema',
] as const;
export const SCHEMA_MAP_KEYWORDS = [
  '$defs',
  'definitions',
  'dependentSchemas',
  'patternProperties',
  'properties',
] as const;
export const SCHEMA_ARRAY_KEYWORDS = ['allOf', 'anyOf', 'oneOf', 'prefixItems'] as const;
export const SCHEMA_VALUE_KEYWORDS = [
  'additionalItems',
  'additionalProperties',
  'contains',
  'else',
  'if',
  'not',
  'propertyNames',
  'then',
  'unevaluatedItems',
  'unevaluatedProperties',
] as const;
export const SCHEMA_OR_SCHEMA_ARRAY_KEYWORDS = ['items'] as const;
export const SCHEMA_OR_STRING_ARRAY_MAP_KEYWORDS = ['dependencies'] as const;
export const ANNOTATION_KEYWORDS = [
  '$comment',
  'contentSchema',
  'default',
  'deprecated',
  'description',
  'examples',
  'readOnly',
  'title',
  'writeOnly',
] as const;
export const LITERAL_DATA_KEYWORDS = ['const', 'default', 'enum', 'example', 'examples'] as const;
export const UNSUPPORTED_KEYWORDS = ['$dynamicAnchor', '$dynamicRef'] as const;
export const KEYWORD_VALUE_SHAPES = {
  array: ['enum'],
  boolean: ['uniqueItems'],
  count: [
    'maxContains',
    'maxItems',
    'maxLength',
    'maxProperties',
    'minContains',
    'minItems',
    'minLength',
    'minProperties',
  ],
  number: ['maximum', 'minimum'],
  numberOrBoolean: ['exclusiveMaximum', 'exclusiveMinimum'],
  positiveNumber: ['multipleOf'],
  string: ['$anchor', '$id', '$ref', 'contentEncoding', 'format', 'pattern'],
  stringArrayMap: ['dependentRequired'],
  stringOrStringArray: ['type'],
} as const;
export const INACTIVE_KEYWORDS = {
  'draft-07': [
    '$recursiveAnchor',
    '$recursiveRef',
    'dependentRequired',
    'dependentSchemas',
    'maxContains',
    'minContains',
    'prefixItems',
    'unevaluatedItems',
    'unevaluatedProperties',
  ],
  '2020-12': ['$recursiveAnchor', '$recursiveRef', 'additionalItems'],
} as const;
export const ASSERTED_FORMATS = [
  'date',
  'date-time',
  'duration',
  'email',
  'hostname',
  'ip',
  'ipv4',
  'ipv6',
  'time',
  'uri',
  'uuid',
] as const;
export const ASSERTED_CONTENT_ENCODINGS = ['base64'] as const;
export const MAX_REF_CHAIN_DEPTH = 100;
export const MAX_NODE_DEPTH = 512;
export const MAX_DEREFERENCED_NODES = 100000;
export const MAX_NULL_CHECK_DEPTH = 64;
export const MAX_NULL_CHECK_NODES = 2000;
export const MAX_PATTERN_LENGTH = 1024;
export const FALLBACK_MAX_INPUT_LENGTH = 1000;
export const LARGE_QUANTIFIER_SPAN = 16;
export const MAX_FALLBACK_DEGREE = 2;
export const MAX_FALLBACK_CHOICES = 64;
export const MAX_FALLBACK_REPEAT_COUNT = 64;
export const ERROR_CODES = [
  'ambiguous-reference',
  'invalid-composition',
  'invalid-default',
  'invalid-keyword',
  'invalid-schema-map',
  'nonproductive-reference-cycle',
  'unresolved-reference',
  'unsupported-dialect',
  'unsupported-pattern',
  'unsupported-vocabulary',
] as const;
