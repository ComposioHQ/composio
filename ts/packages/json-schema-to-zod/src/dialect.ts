/**
 * The JSON Schema dialects the SDK supports (contract §1). A document selects
 * one with a root `$schema` that must match a supported URI exactly; an absent
 * `$schema` selects Draft 7 vocabulary with conjunctive `$ref` siblings.
 */
import { DIALECT_REFERENCE_SIBLINGS, SUPPORTED_DIALECT_URIS } from './contract-constants';

export type JsonSchemaDialect = keyof typeof SUPPORTED_DIALECT_URIS;

/** How the keywords beside a `$ref` apply. */
export type ReferenceSiblings = 'ignored' | 'conjunctive';

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const dialectByUri = new Map<string, JsonSchemaDialect>(
  Object.entries(SUPPORTED_DIALECT_URIS).flatMap(([dialect, uris]) =>
    uris.map(uri => [uri, dialect as JsonSchemaDialect] as const)
  )
);

/** Raised when `$schema` names a dialect the contract does not support. */
export class UnsupportedJsonSchemaDialectError extends Error {
  override readonly name = 'UnsupportedJsonSchemaDialectError';
  readonly code = 'unsupported-dialect';
  readonly dialect: unknown;

  constructor(dialect: unknown) {
    super(
      `Unsupported JSON Schema dialect ${JSON.stringify(dialect)} in $schema. ` +
        `Declare $schema as ${SUPPORTED_DIALECT_URIS['draft-07'][0]} or ` +
        `${SUPPORTED_DIALECT_URIS['2020-12'][0]}, or omit it to use draft-07.`
    );
    this.dialect = dialect;
  }
}

/** The supported dialect a declared `$schema` names, by exact URI match. */
export const declaredJsonSchemaDialect = (declared: unknown): JsonSchemaDialect => {
  const dialect = typeof declared === 'string' ? dialectByUri.get(declared) : undefined;

  if (dialect === undefined) throw new UnsupportedJsonSchemaDialectError(declared);

  return dialect;
};

/**
 * The vocabulary a schema node selects. Total: a `$schema` the contract does
 * not support reads as Draft 7 here, and construction rejects it separately.
 */
export const jsonSchemaDraft = (schema: unknown): '7' | '2020-12' =>
  isObject(schema) &&
  typeof schema.$schema === 'string' &&
  dialectByUri.get(schema.$schema) === '2020-12'
    ? '2020-12'
    : '7';

/**
 * How keywords beside `$ref` apply in the document `schema` roots. Declared
 * Draft 7 ignores them; unversioned and Draft 2020-12 documents conjoin them.
 */
export const jsonSchemaReferenceSiblings = (schema: unknown): ReferenceSiblings => {
  const declared = isObject(schema) ? schema.$schema : undefined;
  const dialect = typeof declared === 'string' ? dialectByUri.get(declared) : undefined;

  return DIALECT_REFERENCE_SIBLINGS[dialect ?? 'unversioned'];
};

/** Whether the document `schema` roots ignores the keywords beside a `$ref`. */
export const ignoresJsonSchemaReferenceSiblings = (schema: unknown): boolean =>
  jsonSchemaReferenceSiblings(schema) === 'ignored';
