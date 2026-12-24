import { backend, type ZodType } from '../backend/zod';
import { parseSchema } from './parse-schema';
import type { ParseContext } from '../context';
import type { JsonSchema, JsonSchemaObject } from '../types';

export const parseMultipleType = (
  jsonSchema: JsonSchemaObject & { type: string[] },
  ctx: ParseContext
): ZodType => {
  const { default: _default, ...branchSchema } = jsonSchema;

  return backend.union(
    jsonSchema.type.map(type => parseSchema({ ...branchSchema, type } as JsonSchema, ctx))
  );
};
