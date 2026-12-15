import { backend, type ZodType } from '../backend/zod';
import { parseSchema } from './parse-schema';
import { createWholeSchemaGuard, guardSchemaAt } from '../whole-schema-validation';
import type { ParseContext } from '../context';
import type { JsonSchemaObject, JsonSchema } from '../types';

export const parseOneOf = (
  jsonSchema: JsonSchemaObject & { oneOf: JsonSchema[] },
  ctx: ParseContext
): ZodType => {
  if (jsonSchema.oneOf.length === 1) {
    return parseSchema(jsonSchema.oneOf[0], {
      ...ctx,
      path: [...ctx.path, 'oneOf', 0],
    });
  }

  const branches = jsonSchema.oneOf.map((schema, index) => {
    const branch = { ...ctx, path: [...ctx.path, 'oneOf', index] };

    return {
      guard: createWholeSchemaGuard(guardSchemaAt(schema, branch)),
      schema: parseSchema(schema, branch),
    };
  });

  return backend.rewrite<unknown>(backend.any(), (value, issues) => {
    const selected = branches.filter(branch => branch.guard(value) === undefined);

    if (selected.length !== 1) {
      const failures = branches
        .map(branch => backend.run(branch.schema, value))
        .flatMap(result => (result.success ? [] : [result.failure]));

      issues.invalidUnion('Invalid input: Should pass single schema', failures);
      return value;
    }

    const result = backend.run(selected[0].schema, value);

    if (result.success) return result.data;

    issues.forward(result.failure);
    return value;
  });
};
