import { parseSchema } from './parse-schema';
import type { ParseContext } from '../context';
import type { JsonSchemaObject, JsonSchema } from '../types';
import { half } from '../utils/half';

const originalIndex = Symbol('Original index');

const ensureOriginalIndex = (arr: JsonSchema[]) => {
  const newArr = [];

  for (let i = 0; i < arr.length; i++) {
    const item = arr[i];
    if (typeof item === 'boolean') {
      newArr.push(item ? { [originalIndex]: i } : { [originalIndex]: i, not: {} });
    } else {
      newArr.push({ ...item, [originalIndex]: i });
    }
  }

  return newArr;
};

const intersect = <S>(branches: JsonSchema[], ctx: ParseContext<S>): S => {
  if (branches.length === 1) {
    const item = branches[0];

    return parseSchema(item, {
      ...ctx,
      path: [...ctx.path, 'allOf', (item as never)[originalIndex]],
    });
  }

  const [left, right] = half(branches);
  return ctx.backend.intersection(intersect(left, ctx), intersect(right, ctx));
};

export function parseAllOf<S>(
  jsonSchema: JsonSchemaObject & { allOf: JsonSchema[] },
  ctx: ParseContext<S>
): S {
  return intersect(ensureOriginalIndex(jsonSchema.allOf), ctx);
}
