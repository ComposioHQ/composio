import { backend, type ZodType } from '../backend/zod';
import { parseLiteralValues } from './parse-literal-values';
import { parseSchema } from './parse-schema';
import type { ParseContext } from '../context';
import type { JsonSchemaObject, Serializable } from '../types';

export const parseConst = (
  jsonSchema: JsonSchemaObject & { const: Serializable },
  ctx: ParseContext
): ZodType => {
  const { const: value, ...baseSchema } = jsonSchema;

  return backend.intersection(
    parseSchema(baseSchema, { ...ctx, seen: new Map(ctx.seen) }, true),
    parseLiteralValues([value])
  );
};
