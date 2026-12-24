import { describe, expectTypeOf, it } from 'vitest';
import type * as z3 from 'zod/v3';
import type * as z4 from 'zod/v4';

import * as root from '../src/index';

describe('entry point types', () => {
  it('types the entry point against zod 4', () => {
    expectTypeOf(root.jsonSchemaToZod).returns.toEqualTypeOf<z4.ZodType>();
    expectTypeOf(root.jsonSchemaToZodShape).returns.toEqualTypeOf<Record<string, z4.ZodType>>();
    const schema = root.jsonSchemaToZod({ type: 'string' });
    // @ts-expect-error a zod 4 schema is not a zod 3 schema
    const asV3: z3.ZodTypeAny = schema;

    void asV3;
  });
});
