import * as z4 from 'zod/v4';
import type { AnyZodSchema } from '../types/customTool.types';
import { getJsonSchemaSource } from '@composio/json-schema-to-zod';
import { schemaObjectOf } from '@composio/json-schema-to-zod/schema-policy';

type JsonSchemaObject = Record<string, unknown>;
type ObjectJsonSchema = {
  type: 'object';
  properties: Record<string, unknown>;
  required?: string[];
};
type ZodDef = {
  // Zod v4 stores a string literal ('object', 'array', ...) here. Zod v3 leaves it unset for
  // most types, but for `z.array()` / `z.promise()` it holds the element/inner ZodType (an object),
  // never a string — which is exactly what lets `isZodV4Schema` tell the two runtimes apart.
  type?: unknown;
  typeName?: string;
};
type ZodJsonSchemaMode = 'input' | 'output';

const getZodDef = (value: unknown): ZodDef | undefined =>
  typeof value === 'object' && value !== null ? (value as { _def?: ZodDef })._def : undefined;

// Discriminate Zod v4 from the bundled v3 compat layer. v4-native exposes `_def.type` as a string
// literal; v3 exposes `_def.typeName` and, when `_def.type` is present (arrays/promises), it is a
// ZodType object, not a string. Re-verify this invariant on a Zod major bump.
const isZodV4Schema = (schema: AnyZodSchema): schema is z4.ZodType =>
  typeof getZodDef(schema)?.type === 'string';

const stripSchemaKeyword = (schema: JsonSchemaObject): JsonSchemaObject => {
  const { $schema: _schema, ...rest } = schema;

  return rest;
};

export const isZodObjectSchema = (value: unknown): value is AnyZodSchema => {
  const def = getZodDef(value);

  return def?.typeName === 'ZodObject' || def?.type === 'object';
};

export const zodSchemaToJsonSchema = (
  schema: AnyZodSchema,
  name: string = 'schema',
  mode: ZodJsonSchemaMode = 'output'
): JsonSchemaObject => {
  const source = getJsonSchemaSource(schema);

  if (source !== undefined) return { ...schemaObjectOf(source) };

  if (isZodV4Schema(schema)) {
    return stripSchemaKeyword(z4.toJSONSchema(schema, { io: mode }));
  }

  // Zod 3 schemas are no longer converted (contract §10: TypeScript builds Zod 4
  // models). The check is structural, not version-based, so schemas built through
  // zod's bundled v3 compat layer fail here too — with one actionable message.
  throw new Error(
    'Custom tool schemas must use Zod 4; Zod 3 schemas are no longer converted. ' +
      'Rebuild the schema with zod >= 4.1.13, or pass a JSON Schema document directly.'
  );
};

export const zodObjectSchemaToJsonSchema = (
  schema: AnyZodSchema,
  name: string = 'schema',
  mode: ZodJsonSchemaMode = 'input'
): ObjectJsonSchema => {
  if (!isZodObjectSchema(schema)) {
    throw new Error('Expected a z.object() schema.');
  }

  // The schema is a confirmed object, but its source document may legitimately omit
  // `properties` (e.g. `{ type: 'object' }` with only `minProperties`), so the property map
  // defaults to empty rather than being assumed present.
  const jsonSchema = zodSchemaToJsonSchema(schema, name, mode);

  return {
    ...jsonSchema,
    type: 'object',
    properties: (jsonSchema.properties as Record<string, unknown>) ?? {},
    ...(jsonSchema.required ? { required: jsonSchema.required as string[] } : {}),
  };
};
