import { expect, it } from 'vitest';
import { builders } from './support/builders';
import { createJsonSchemaValidator } from '../src/validation';

it.each(builders)(
  'preserves valid input when defaults violate ancestor constraints ($name)',
  builder => {
    const schema = {
      type: 'object' as const,
      properties: { x: { type: 'integer' as const, default: 3 } },
      maxProperties: 0,
    };
    const input = {};
    const result = builder.convert(schema).parse(input);

    expect(createJsonSchemaValidator(schema)(result).valid).toBe(true);
    expect(result).toEqual({});
  }
);

import * as z4 from 'zod/v4';
import { jsonSchemaToZod } from '../src/index';

it('keeps typeless properties scoped to objects while materializing their defaults', () => {
  const source = { properties: { value: { type: 'integer' as const, default: 3 } } };
  const model = jsonSchemaToZod(source);

  expect(model.parse({})).toEqual({ value: 3 });

  for (const value of [null, 1, 'x', []]) expect(model.parse(value)).toEqual(value);
});
it('forwards an explicit parser override failure from a typeless object materializer', () => {
  const model = jsonSchemaToZod(
    { properties: { value: { type: 'integer' } } },
    {
      parserOverride: schema => (schema.type === 'integer' ? z4.never() : undefined),
    }
  );

  expect(model.safeParse({ value: 1 }).success).toBe(false);
});
