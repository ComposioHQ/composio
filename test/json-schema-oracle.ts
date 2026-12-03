/**
 * Independent JSON Schema oracle for the shared contract in
 * test/fixtures/json-schema/CONTRACT.md. It grades schema documents with Ajv, a
 * maintained validator that shares no code with either SDK, after applying the
 * contract's dialect table, format profile, and leading pattern flag group.
 */
import { isIP } from 'node:net';
import Ajv, { type ErrorObject, type Options, type ValidateFunction } from 'ajv';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import contract from './fixtures/json-schema/contract.json' with { type: 'json' };

type Json = Record<string, unknown>;

export type OracleDialect = 'draft-07' | '2020-12';
export type OracleProfile = {
  dialect: OracleDialect;
  referenceSiblings: 'ignored' | 'conjunctive';
};
export type OracleError = { instancePath: string; schemaPath: string; keyword: string };
export type OracleResult = { accepted: boolean; errors: OracleError[] };

const schemaMaps = new Set(contract.keywords.schemaMap);
const schemaLists = new Set(contract.keywords.schemaArray);
const schemaValues = new Set([
  ...contract.keywords.schemaValue,
  ...contract.keywords.schemaOrSchemaArray,
]);
const supportedDialects = contract.dialects.supported.map(dialect => ({
  id: dialect.id,
  uris: new Set(dialect.uris),
}));

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Raised for a `$schema` the contract does not support. */
export class UnsupportedDialectError extends Error {
  override readonly name = 'UnsupportedDialectError';
  readonly code = contract.dialects.rejectionError;
  readonly dialect: unknown;

  constructor(dialect: unknown) {
    const choices = contract.dialects.supported.map(item => item.uris[0]).join(' or ');
    super(
      `Unsupported JSON Schema dialect ${JSON.stringify(dialect)} in $schema. ` +
        `Declare $schema as ${choices}, or omit it to use draft-07.`
    );
    this.dialect = dialect;
  }
}

/** The supported dialect a `$schema` value names, by exact URI match. */
export const declaredDialect = (declared: unknown): OracleDialect => {
  const match =
    typeof declared === 'string'
      ? supportedDialects.find(dialect => dialect.uris.has(declared))
      : undefined;
  if (!match) throw new UnsupportedDialectError(declared);
  return match.id as OracleDialect;
};

const inactiveKeywords: Record<OracleDialect, ReadonlySet<string>> = {
  'draft-07': new Set(contract.keywords.inactive['draft-07']),
  '2020-12': new Set(contract.keywords.inactive['2020-12']),
};
const literalData = new Set(contract.keywords.literalData);
const schemaOrStringArrayMaps = new Set(contract.keywords.schemaOrStringArrayMap);

const escapePointer = (token: string) => token.replaceAll('~', '~0').replaceAll('/', '~1');

export type SchemaVisit = { node: Json; pointer: string; dialect: OracleDialect };

/**
 * Visit every object at an active schema position, using the contract's
 * keyword families. Literal data and inactive vocabulary are not descended.
 * A `$schema` on a visited node switches the dialect for its subtree and must
 * name a supported dialect.
 */
export const forEachSchema = (
  schema: unknown,
  visit: (entry: SchemaVisit) => void,
  pointer = '',
  inherited: OracleDialect = contract.dialects.unversioned.vocabulary as OracleDialect
): void => {
  if (!isObject(schema)) return;
  const dialect = '$schema' in schema ? declaredDialect(schema.$schema) : inherited;
  visit({ node: schema, pointer, dialect });
  const child = (value: unknown, path: string) => forEachSchema(value, visit, path, dialect);
  for (const [key, value] of Object.entries(schema)) {
    if (literalData.has(key) || inactiveKeywords[dialect].has(key)) continue;
    const path = `${pointer}/${escapePointer(key)}`;
    const entry = (name: string) => `${path}/${escapePointer(name)}`;
    // `dependencies` values that are string arrays are data; `child` skips them.
    if ((schemaMaps.has(key) || schemaOrStringArrayMaps.has(key)) && isObject(value)) {
      for (const [name, item] of Object.entries(value)) child(item, entry(name));
    } else if ((schemaLists.has(key) || schemaValues.has(key)) && Array.isArray(value)) {
      value.forEach((item, index) => child(item, `${path}/${index}`));
    } else if (schemaValues.has(key)) {
      child(value, path);
    }
  }
};

/**
 * Resolve a document's dialect profile from the contract's dialect table.
 * Every `$schema` at an active schema position must name a supported dialect.
 */
export const oracleProfile = (schema: unknown): OracleProfile => {
  forEachSchema(schema, () => undefined);
  if (!isObject(schema) || !('$schema' in schema)) {
    return {
      dialect: contract.dialects.default as OracleDialect,
      referenceSiblings: contract.dialects.unversioned.referenceSiblings as 'conjunctive',
    };
  }
  const dialect = declaredDialect(schema.$schema);
  const { referenceSiblings } = contract.dialects.supported.find(item => item.id === dialect)!;
  return { dialect, referenceSiblings: referenceSiblings as OracleProfile['referenceSiblings'] };
};

/**
 * Exact decimal `multipleOf`. Binary floating point makes `0.3 % 0.1` nonzero,
 * so both numbers are compared as decimal coefficients and exponents instead.
 */
export const exactDecimalMultiple = (multiple: number, value: number): boolean => {
  if (!Number.isFinite(multiple) || multiple <= 0 || !Number.isFinite(value)) return false;
  const decimal = (number: number) => {
    const [mantissa = '0', exponent = '0'] = number.toString().toLowerCase().split('e');
    const [integer = '0', fraction = ''] = mantissa.split('.');
    return {
      coefficient: BigInt(integer + fraction),
      exponent: Number(exponent) - fraction.length,
    };
  };
  const dividend = decimal(value);
  const divisor = decimal(multiple);
  const difference = dividend.exponent - divisor.exponent;
  const numerator = dividend.coefficient * 10n ** BigInt(Math.max(difference, 0));
  const denominator = divisor.coefficient * 10n ** BigInt(Math.max(-difference, 0));
  return numerator % denominator === 0n;
};

const oracleDocument = (schema: unknown, referenceOnly: boolean): unknown => {
  if (!isObject(schema)) return schema;
  // Siblings of a reference are ignored in this dialect, so an empty `enum`
  // beside `$ref` must not reject everything the reference accepts.
  const siblingsIgnored = referenceOnly && typeof schema.$ref === 'string';
  if (Array.isArray(schema.enum) && schema.enum.length === 0 && !siblingsIgnored) return false;
  const result: Json = {};
  for (const [key, value] of Object.entries(schema)) {
    // Ajv applies its OpenAPI nullable/type precheck before the reference-only
    // rule, so drop those ignored siblings from the oracle's view.
    if (siblingsIgnored && (key === 'nullable' || key === 'type')) continue;
    if (schemaMaps.has(key) && isObject(value)) {
      result[key] = Object.fromEntries(
        Object.entries(value).map(([name, child]) => [name, oracleDocument(child, referenceOnly)])
      );
    } else if (schemaLists.has(key) && Array.isArray(value)) {
      result[key] = value.map(child => oracleDocument(child, referenceOnly));
    } else if (schemaValues.has(key)) {
      result[key] = Array.isArray(value)
        ? value.map(child => oracleDocument(child, referenceOnly))
        : oracleDocument(value, referenceOnly);
    } else {
      result[key] = value;
    }
  }
  return result;
};

/** Every `format` annotation at a schema position, keyed by schema pointer. */
export const formatAnnotations = (schema: unknown, prefix = ''): Record<string, unknown> => {
  if (!isObject(schema)) return {};
  const found: Record<string, unknown> = {};
  if (typeof schema.format === 'string') {
    found[prefix] = {
      format: schema.format,
      ...(schema.type === undefined ? {} : { type: schema.type }),
    };
  }
  for (const [key, value] of Object.entries(schema)) {
    if (schemaMaps.has(key) && isObject(value)) {
      for (const [name, child] of Object.entries(value))
        Object.assign(found, formatAnnotations(child, `${prefix}/${key}/${name}`));
    } else if (schemaLists.has(key) && Array.isArray(value)) {
      value.forEach((child, index) =>
        Object.assign(found, formatAnnotations(child, `${prefix}/${key}/${index}`))
      );
    } else if (schemaValues.has(key)) {
      if (Array.isArray(value))
        value.forEach((child, index) =>
          Object.assign(found, formatAnnotations(child, `${prefix}/${key}/${index}`))
        );
      else Object.assign(found, formatAnnotations(value, `${prefix}/${key}`));
    }
  }
  return found;
};

const LEADING_FLAG_GROUP = /^\(\?(i|s|is|si)\)/;

/**
 * Ajv's pattern engine, with the contract's one documented regex divergence: a
 * pattern may start with `(?i)`, `(?s)`, `(?is)` or `(?si)`, read as native
 * flags for the rest of the pattern. Other inline flag syntax still fails.
 */
export const contractRegExp = Object.assign(
  (pattern: string, flags: string): RegExp => {
    const group = LEADING_FLAG_GROUP.exec(pattern);
    if (!group) return new RegExp(pattern, flags);
    const unicodeCase = group[1].includes('i') && !flags.includes('u') ? 'u' : '';
    return new RegExp(pattern.slice(group[0].length), flags + group[1] + unicodeCase);
  },
  { code: 'contractRegExp' }
);

const compile = (schema: Json | boolean): ValidateFunction => {
  const profile = oracleProfile(schema);
  const referenceOnly = profile.referenceSiblings === 'ignored';
  const options: Options = {
    strict: false,
    validateSchema: false,
    logger: false,
    allErrors: true,
    ignoreKeywordsWithRef: referenceOnly,
    code: { regExp: contractRegExp },
  };
  // A fresh instance per document keeps bundled $id resources independent.
  const oracle = profile.dialect === '2020-12' ? new Ajv2020(options) : new Ajv(options);
  // Full mode: RFC 3339 `time` and `date-time` require a zone and accept
  // leap seconds only at 23:59:60 UTC.
  addFormats(oracle, { mode: 'full' });
  oracle.addFormat('ip', {
    type: 'string',
    validate: value => !value.includes('%') && isIP(value) !== 0,
  });
  oracle.removeKeyword('multipleOf');
  oracle.addKeyword({
    keyword: 'multipleOf',
    type: 'number',
    schemaType: 'number',
    validate: exactDecimalMultiple,
  });
  const prepared = oracleDocument(schema, referenceOnly);
  if (!isObject(prepared) && typeof prepared !== 'boolean')
    throw new Error('Expected a schema document');
  return oracle.compile(prepared);
};

const toOracleError = (error: ErrorObject): OracleError => ({
  instancePath: error.instancePath,
  schemaPath: error.schemaPath,
  keyword: error.keyword,
});

/** Compile one document and grade instances against it, with error locations. */
export const createOracle = (schema: Json | boolean) => {
  const validate = compile(schema);
  return (instance: unknown): OracleResult => {
    const accepted = validate(instance);
    return { accepted, errors: accepted ? [] : (validate.errors ?? []).map(toOracleError) };
  };
};

/** Boolean form of {@link createOracle}, for declaration grading. */
export const validatorForDeclaration = (schema: Json | boolean) => {
  const grade = createOracle(schema);
  return (instance: unknown): boolean => grade(instance).accepted;
};
