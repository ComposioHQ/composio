import { isIP } from 'node:net';
import Ajv from 'ajv';
import Ajv2020 from 'ajv/dist/2020';
import addFormats from 'ajv-formats';

type Json = Record<string, unknown>;
const schemaMaps = new Set([
  'properties',
  'patternProperties',
  '$defs',
  'definitions',
  'dependentSchemas',
]);
const schemaLists = new Set(['allOf', 'anyOf', 'oneOf', 'prefixItems']);
const schemaValues = new Set([
  'items',
  'additionalItems',
  'additionalProperties',
  'contains',
  'not',
  'if',
  'then',
  'else',
  'propertyNames',
  'unevaluatedProperties',
  'unevaluatedItems',
]);
const object = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const exactDecimalMultiple = (multiple: number, value: number): boolean => {
  if (!Number.isFinite(multiple) || multiple <= 0 || !Number.isFinite(value)) return false;
  const decimal = (number: number) => {
    const [mantissa, exponent = '0'] = number.toString().toLowerCase().split('e');
    const [integer, fraction = ''] = mantissa.split('.');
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
  if (!object(schema)) return schema;
  if (Array.isArray(schema.enum) && schema.enum.length === 0) return false;
  const result: Json = {};
  for (const [key, value] of Object.entries(schema)) {
    // Ajv applies its OpenAPI nullable/type precheck before the old-draft
    // reference-only rule. Omit these ignored assertions in the oracle view.
    if (referenceOnly && typeof schema.$ref === 'string' && (key === 'nullable' || key === 'type'))
      continue;
    if (schemaMaps.has(key) && object(value)) {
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

export const formatAnnotations = (schema: unknown, prefix = ''): Record<string, unknown> => {
  if (!object(schema)) return {};
  const found: Record<string, unknown> = {};
  if (typeof schema.format === 'string') {
    found[prefix] = {
      format: schema.format,
      ...(schema.type === undefined ? {} : { type: schema.type }),
    };
  }
  for (const [key, value] of Object.entries(schema)) {
    if (schemaMaps.has(key) && object(value)) {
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

export const validatorForDeclaration = (schema: Json) => {
  // A fresh registry keeps repeated bundled $id resources independent across
  // provider modes while retaining Ajv's normal root-reference resolution.
  const declaredDialect = typeof schema.$schema === 'string' ? schema.$schema : '';
  const referenceOnly = /draft-0[467]/.test(declaredDialect);
  const options = {
    strict: false,
    validateSchema: false,
    logger: false,
    ignoreKeywordsWithRef: referenceOnly,
  } as const;
  const oracle = declaredDialect.includes('2020-12') ? new Ajv2020(options) : new Ajv(options);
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
  if (!object(prepared) && typeof prepared !== 'boolean')
    throw new Error('Expected a schema document');
  return oracle.compile(prepared);
};
