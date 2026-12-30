import { backend, type ZodType } from '../backend/zod';
import { dequal } from 'dequal/lite';

import type { Serializable } from '../types';

export const parseLiteralValues = (values: ReadonlyArray<Serializable>): ZodType => {
  if (values.every(value => value === null || typeof value !== 'object')) {
    const primitives = values as ReadonlyArray<string | number | boolean | null>;

    if (primitives.length === 1) return backend.literal(primitives[0]);

    if (primitives.every(value => typeof value === 'string')) {
      return backend.enum(primitives as [string, ...string[]]);
    }

    return backend.union(primitives.map(value => backend.literal(value)));
  }

  return backend.predicate(value => values.some(candidate => dequal(value, candidate)));
};
