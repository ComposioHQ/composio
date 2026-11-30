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

import * as z3 from 'zod/v3';
import { jsonSchemaToZod as toV3 } from '../src/index';
import { zodV3Backend } from '../src/backend/zod-v3';

it('keeps the original source-valid input after asynchronous v3 materialization', async () => {
  const model = toV3(
    { type: 'string', default: 'hello' },
    { parserOverride: () => z3.string().transform(async () => 3) }
  );
  expect(await model.parseAsync('hello')).toBe('hello');
});
it('keeps custom refinement parameters in the native v3 issue', () => {
  const model = zodV3Backend.superRefine(z3.any(), (_, issues) =>
    issues.custom('Problem', { params: { keyword: 'custom' } })
  );
  const result = model.safeParse('x');
  expect(result.success ? [] : result.error.issues).toMatchObject([
    { message: 'Problem', params: { keyword: 'custom' } },
  ]);
});
it('keeps typeless properties scoped to objects while materializing their defaults', () => {
  const source = { properties: { value: { type: 'integer' as const, default: 3 } } };
  const model = toV3(source);
  expect(model.parse({})).toEqual({ value: 3 });
  for (const value of [null, 1, 'x', []]) expect(model.parse(value)).toEqual(value);
});
it('forwards an explicit parser override failure from a typeless object materializer', () => {
  const model = toV3(
    { properties: { value: { type: 'integer' } } },
    {
      parserOverride: schema => (schema.type === 'integer' ? z3.never() : undefined),
    }
  );
  expect(model.safeParse({ value: 1 }).success).toBe(false);
});
it('falls back to source-valid input when the native v3 representation fails', () => {
  const model = zodV3Backend.attachMaterializedGuard(
    z3.never(),
    () => undefined,
    value => value
  );
  expect(model.parse({ valid: true })).toEqual({ valid: true });
});
