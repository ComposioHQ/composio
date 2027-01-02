import { describe, expectTypeOf, it } from 'vitest';
import type * as z4 from 'zod/v4';

import * as root from '../src/index';

describe('entry point types', () => {
  it('types the entry point against zod 4', () => {
    expectTypeOf(root.jsonSchemaToZod).returns.toEqualTypeOf<z4.ZodType>();
    expectTypeOf(root.jsonSchemaToZodShape).returns.toEqualTypeOf<Record<string, z4.ZodType>>();
  });
});
