import { backend, type ZodType } from './backend/zod';
import type { JsonSchemaToZodOptions, ParseContext } from './context';
import { parseObjectShape } from './parsers/parse-object-shape';
import { parseSchema } from './parsers/parse-schema';
import { assertJsonSchemaDefaults } from './schema-defaults';
import {
  createJsonSchemaReferenceResolver,
  prepareJsonSchemaObjectPolicy,
  projectJsonSchemaAnnotations,
} from './schema-policy';
import type { JsonSchema, JsonSchemaObject } from './types';
import { createWholeSchemaGuard, requiresWholeSchemaValidation } from './whole-schema-validation';

/** A raw shape over zod schemas, for APIs that take a shape rather than an object schema. */
export type SimpleZodRawShape = Record<string, ZodType>;

const contextFor = (root: JsonSchema, options: JsonSchemaToZodOptions): ParseContext => ({
  path: [],
  seen: new Map(),
  root,
  referenceResolver: createJsonSchemaReferenceResolver(root),
  ...options,
});

/** The effective source: the object policy applied, then any projection the options request. */
const effectiveSource = (schema: JsonSchema, options: JsonSchemaToZodOptions): JsonSchema =>
  options.withoutDefaults || options.withoutDescribes || options.withoutAnnotations
    ? projectJsonSchemaAnnotations(schema, options)
    : prepareJsonSchemaObjectPolicy(schema);

/** Converts a JSON Schema document into a Zod schema that validates and materializes its inputs. */
export const jsonSchemaToZod = (
  schema: JsonSchema,
  options: JsonSchemaToZodOptions = {}
): ZodType => {
  const effective = effectiveSource(schema, options);
  const defaultPlan = options.withoutDefaults ? undefined : assertJsonSchemaDefaults(effective);
  const parsedSchema = parseSchema(effective, contextFor(effective, options));
  const guarded = requiresWholeSchemaValidation(effective)
    ? backend.attachGuard(parsedSchema, createWholeSchemaGuard(effective))
    : parsedSchema;
  const finalized = backend.finalize(
    defaultPlan
      ? backend.attachMaterializedGuard(
          guarded,
          createWholeSchemaGuard(effective),
          options.parserOverride ? undefined : defaultPlan
        )
      : guarded
  );

  return options.parserOverride ? finalized : backend.attachSource(finalized, effective);
};

/**
 * Converts a JSON Schema object into a Zod raw shape, such as
 * `{ name: z.string(), age: z.number() }`, for APIs that take a shape rather
 * than an object schema, such as the Claude Agent SDK's `tool()`.
 */
export const jsonSchemaToZodShape = (
  schema: JsonSchema,
  options: JsonSchemaToZodOptions = {}
): SimpleZodRawShape => {
  if (typeof schema !== 'object' || schema === null) {
    return {};
  }

  const objectSchema = effectiveSource(schema, options) as JsonSchemaObject;

  if (!options.withoutDefaults) assertJsonSchemaDefaults(objectSchema);

  return parseObjectShape(objectSchema, contextFor(objectSchema, options));
};
