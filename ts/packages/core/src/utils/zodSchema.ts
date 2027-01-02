import { z } from 'zod';
import { getJsonSchemaSource } from '@composio/json-schema-to-zod';
import { schemaObjectOf } from '@composio/json-schema-to-zod/schema-policy';

type JsonSchemaObject = Record<string, unknown>;
type ObjectJsonSchema = {
  type: 'object';
  properties: Record<string, unknown>;
  required?: string[];
};
type ZodJsonSchemaMode = 'input' | 'output';

const stripSchemaKeyword = (schema: JsonSchemaObject): JsonSchemaObject => {
  const { $schema: _schema, ...rest } = schema;

  return rest;
};

const legacyObject = z.object({ _def: z.object({ typeName: z.literal('ZodObject') }) });

export const isZodObjectSchema = (value: unknown): value is z.core.$ZodObject => {
  if (value instanceof z.core.$ZodObject) return true;

  if (legacyObject.safeParse(value).success) throw new Error(unsupportedZod);

  return false;
};

const unsupportedZod =
  'Custom tool schemas must use Zod 4; Zod 3 schemas are no longer converted. ' +
  'Rebuild the schema with zod@^4.6.7, or pass a JSON Schema document directly.';

export const zodSchemaToJsonSchema = (
  schema: unknown,
  name: string = 'schema',
  mode: ZodJsonSchemaMode = 'output'
): JsonSchemaObject => {
  const source = getJsonSchemaSource(schema);

  if (source !== undefined) return { ...schemaObjectOf(source) };

  if (!(schema instanceof z.core.$ZodType)) throw new Error(unsupportedZod);

  return stripSchemaKeyword(z.toJSONSchema(schema, { io: mode }));
};

export const zodObjectSchemaToJsonSchema = (
  schema: unknown,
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
