import { backend, type ZodType } from '../backend/zod';
import { createWholeSchemaGuard, guardSchemaAt } from '../whole-schema-validation';
import { parseSchema } from './parse-schema';
import type { ParseContext } from '../context';
import type { JsonSchemaObject, JsonSchema } from '../types';

export const parseAnyOf = (
  jsonSchema: JsonSchemaObject & { anyOf: JsonSchema[] },
  ctx: ParseContext
): ZodType => {
  const schemas = jsonSchema.anyOf.map((schema, index) => {
    const branch = { ...ctx, path: [...ctx.path, 'anyOf', index] };

    return backend.attachGuard(
      parseSchema(schema, branch),
      createWholeSchemaGuard(guardSchemaAt(schema, branch))
    );
  });

  return schemas.length === 1 ? schemas[0] : backend.union(schemas);
};
