import * as z from 'zod/v4';

import { describeText } from './annotations';
import { carryObject, carryValue, type Carrier, type ZodRawShape } from './carrier';
import { ignoresJsonSchemaReferenceSiblings } from './dialect';
import { assertJsonSchemaDefaults, type DefaultPlan } from './schema-defaults';
import {
  prepareJsonSchemaObjectPolicy,
  projectJsonSchemaAnnotations,
  schemaObjectOf,
  type JsonSchemaProjectionOptions,
} from './schema-policy';
import { exportDocument, exportFragment } from './source-schema';
import type { JsonSchema, JsonSchemaObject } from './types';
import { createWholeSchemaGuard, guardSchemaAt } from './whole-schema-validation';

/** Which annotations to leave out of validation, materialization, and the exported source. */
export type JsonSchemaToZodOptions = JsonSchemaProjectionOptions;

/** A raw shape over zod schemas, for APIs that take a shape rather than an object schema. */
export type SimpleZodRawShape = Record<string, z.ZodType>;

type Path = ReadonlyArray<string | number>;

/** An effective source document, with the plan that fills in its defaults. */
type Document = { readonly root: JsonSchema; readonly plan: DefaultPlan };

/** Object assertions that Zod models of the single properties cannot state. */
const WHOLE_OBJECT_KEYWORDS = [
  '$ref',
  'allOf',
  'anyOf',
  'oneOf',
  'not',
  'if',
  'const',
  'enum',
  'patternProperties',
  'propertyNames',
  'minProperties',
  'maxProperties',
  'dependencies',
  'dependentRequired',
  'dependentSchemas',
  'unevaluatedProperties',
];

const prepareDocument = (schema: JsonSchema, options: JsonSchemaToZodOptions): Document => {
  const root =
    options.withoutDefaults || options.withoutDescribes || options.withoutAnnotations
      ? projectJsonSchemaAnnotations(schema, options)
      : prepareJsonSchemaObjectPolicy(schema);

  return { root, plan: assertJsonSchemaDefaults(root) };
};

/** Third-party schemas can carry a malformed `required`, which asserts nothing. */
const requiredNames = ({ required }: JsonSchemaObject): readonly string[] =>
  Array.isArray(required) ? required : [];

/** Whether `schema` is only its reference: declared Draft 7 ignores the keywords beside one. */
const isBareReference = ({ root }: Document, { $ref }: JsonSchemaObject): boolean =>
  typeof $ref === 'string' && ignoresJsonSchemaReferenceSiblings(root);

/** The model of the schema at `path`; a `required` property never takes its own default. */
const modelAt = (
  document: Document,
  schema: JsonSchema,
  path: Path,
  required = false
): z.ZodType => {
  const { root, plan } = document;
  const carrier: Carrier = {
    declaration: tuples =>
      schema === root ? exportDocument(root) : exportFragment(root, schema, tuples),
    guard: createWholeSchemaGuard(guardSchemaAt(schema, { root, path })),
    fallback: () => (required ? undefined : plan.defaultOf(schema)),
    materialize: value => plan.materialize(value, schema),
  };

  if (typeof schema === 'boolean') return carryValue(carrier);

  let shape: ZodRawShape | undefined;
  const model =
    schema.type === 'object' && !isBareReference(document, schema)
      ? carryObject({
          ...carrier,
          shape: () => (shape ??= shapeAt(document, schema, path)),
          catchall: catchallAt(document, schema, path),
          editable:
            !WHOLE_OBJECT_KEYWORDS.some(keyword => Object.hasOwn(schema, keyword)) &&
            requiredNames(schema).every(name => Object.hasOwn(schema.properties ?? {}, name)),
        })
      : carryValue(carrier);
  const description = describeText(schema);

  return description === undefined ? model : model.register(z.globalRegistry, { description });
};

const catchallAt = (
  document: Document,
  { additionalProperties }: JsonSchemaObject,
  path: Path
): z.ZodType => {
  if (additionalProperties === false) return z.never();

  return typeof additionalProperties === 'object'
    ? z.lazy(() => modelAt(document, additionalProperties, [...path, 'additionalProperties'], true))
    : z.unknown();
};

const shapeAt = (document: Document, object: JsonSchemaObject, path: Path): SimpleZodRawShape =>
  Object.fromEntries(
    Object.entries(object.properties ?? {}).map(([name, schema]) => {
      const required = requiredNames(object).includes(name);
      const model = modelAt(document, schema, [...path, 'properties', name], required);

      if (required || model._zod.optin === 'optional') return [name, model];

      const { description } = model;
      const optional = model.optional();

      return [name, description === undefined ? optional : optional.describe(description)];
    })
  );

/**
 * Converts a JSON Schema document into a Zod schema. The schema is opaque: it
 * validates against the document itself and exports it unchanged, instead of
 * translating it into Zod's vocabulary.
 */
export const jsonSchemaToZod = (
  schema: JsonSchema,
  options: JsonSchemaToZodOptions = {}
): z.ZodType => {
  const document = prepareDocument(schema, options);

  return modelAt(document, document.root, []);
};

/**
 * Converts a JSON Schema object into a Zod raw shape, one model per property,
 * for APIs that take a shape rather than an object schema, such as the Claude
 * Agent SDK's `tool()`.
 */
export const jsonSchemaToZodShape = (
  schema: JsonSchema,
  options: JsonSchemaToZodOptions = {}
): SimpleZodRawShape => {
  if (typeof schema !== 'object' || schema === null) return {};

  const document = prepareDocument(schema, options);

  const object = schemaObjectOf(document.root);

  return isBareReference(document, object) ? {} : shapeAt(document, object, []);
};
