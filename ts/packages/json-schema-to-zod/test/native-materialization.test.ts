import { describe, expect, it } from 'vitest';
import { jsonSchemaToZod, jsonSchemaToZodShape } from '../src/index';
import type { JsonSchema } from '../src/types';
import { builders } from './support/builders';

const cases: ReadonlyArray<{
  name: string;
  schema: JsonSchema;
  accepted: unknown[];
  rejected: unknown[];
}> = [
  {
    name: 'boolean allOf branches',
    schema: { allOf: [true, false] },
    accepted: [],
    rejected: [null, 1, {}],
  },
  {
    name: 'permissive allOf branch',
    schema: { allOf: [true, { type: 'string' }] },
    accepted: ['x'],
    rejected: [1],
  },
  {
    name: 'typed negation',
    schema: { type: 'string', not: { const: 'bad' } },
    accepted: ['good'],
    rejected: ['bad', 1],
  },
  {
    name: 'array anyOf with a single item schema',
    schema: { type: 'array', anyOf: [{ items: { type: 'integer' } }] },
    accepted: [[], [1]],
    rejected: [['x']],
  },
  {
    name: 'array anyOf with multiple item schemas',
    schema: {
      type: 'array',
      anyOf: [{ items: { type: 'integer' } }, { items: { type: 'string' } }],
    },
    accepted: [[1], ['x']],
    rejected: [[1, 'x']],
  },
  {
    name: 'array anyOf with boolean and tuple items',
    schema: {
      type: 'array',
      anyOf: [true, { type: ['array', 'null'], items: [{ type: 'integer' }] }, { items: true }],
    },
    accepted: [[], ['x']],
    rejected: [null],
  },
  {
    name: 'array annotations survive branch materialization',
    schema: {
      type: 'array',
      title: 'Values',
      description: 'Allowed values',
      examples: [[1]],
      default: [],
      anyOf: [{ type: 'array', items: { type: 'integer' } }],
    },
    accepted: [[], [1]],
    rejected: [['x']],
  },
  {
    name: 'empty tuple with open rest',
    schema: { type: 'array', items: [] },
    accepted: [[], [1]],
    rejected: [1],
  },
  {
    name: 'bounded tuple',
    schema: {
      type: 'array',
      items: [{ type: 'string' }, { type: 'integer' }],
      minItems: 1,
      maxItems: 2,
    },
    accepted: [['x'], ['x', 1]],
    rejected: [[], ['x', 1, 2]],
  },
  {
    name: 'nullable defaults in typed alternatives',
    schema: { anyOf: [{ type: 'string' }, { type: 'null', default: null }] },
    accepted: ['x', null],
    rejected: [1],
  },
  {
    name: 'nullable defaults in untyped alternatives',
    schema: { anyOf: [{ enum: ['x', null], default: null }, { type: 'number' }] },
    accepted: ['x', null, 1],
    rejected: [false],
  },
  {
    name: 'object anyOf pattern-only branch',
    schema: {
      type: 'object',
      anyOf: [
        { patternProperties: { '^x': { type: 'integer' } } },
        { additionalProperties: false },
      ],
    },
    accepted: [{}, { x: 1 }],
    rejected: [{ x: 'bad' }],
  },
  {
    name: 'object oneOf pattern-only branch',
    schema: {
      type: 'object',
      oneOf: [
        { patternProperties: { '^x': { type: 'integer' } } },
        { additionalProperties: false },
      ],
    },
    accepted: [{ x: 1 }],
    rejected: [{}, { x: 'bad' }],
  },
  {
    name: 'union multipleOf one',
    schema: { type: ['boolean', 'number'], multipleOf: 1 },
    accepted: [true, 1],
    rejected: [0.1, Number.MIN_VALUE, 2.2250738585072014e-308],
  },
  {
    name: 'large decimal exponent',
    schema: { type: 'number', multipleOf: 1e20 },
    accepted: [1e20, -2e20],
    rejected: [1],
  },
  {
    name: 'nonfinite inputs cannot be integer multiples',
    schema: { type: 'number', multipleOf: 2 },
    accepted: [2],
    rejected: [Infinity, -Infinity, NaN],
  },
];

describe.each(builders)('native materialization contracts ($name)', builder => {
  it.each(cases)('$name', ({ schema, accepted, rejected }) => {
    const model = builder.convert(schema);

    for (const value of accepted)
      expect(model.safeParse(value).success, JSON.stringify(value)).toBe(true);

    for (const value of rejected)
      expect(model.safeParse(value).success, JSON.stringify(value)).toBe(false);
  });
  it.each(['allOf', 'anyOf', 'oneOf'])('rejects malformed %s before parsing', keyword => {
    for (const value of [[], {}, false])
      expect(() => builder.convert({ [keyword]: value })).toThrow(
        `Invalid JSON Schema ${keyword}: expected a nonempty array.`
      );
  });
  it('rejects invalid divisors and nonfinite schema values before parsing', () => {
    for (const multipleOf of [0, -1, '2', null])
      expect(() => builder.convert({ type: 'number', multipleOf } as JsonSchema)).toThrow(
        'Invalid JSON Schema multipleOf: expected a positive number'
      );

    for (const value of [Infinity, -Infinity, NaN])
      expect(() => builder.convert({ type: 'number', default: value })).toThrow(
        'JSON Schema must contain finite JSON numbers'
      );
  });
  it('reuses an aliased schema while materializing each optional default', () => {
    const field = { type: 'integer' as const, default: 2 };

    expect(
      builder.convert({ type: 'object', properties: { a: field, b: field } }).parse({})
    ).toEqual({ a: 2, b: 2 });
  });
  it.each([true, false, {}, { type: 'object', properties: {} }] as JsonSchema[])(
    'returns an empty shape for a declaration without named properties (%j)',
    schema => {
      expect(builder.convertShape(schema)).toEqual({});
    }
  );
});

describe('custom parser fallback', () => {
  it('uses the ordinary parser when an override declines a node', () => {
    const model = jsonSchemaToZod({ type: 'integer' }, { parserOverride: () => undefined });

    expect(model.safeParse(1).success).toBe(true);
    expect(model.safeParse(0.5).success).toBe(false);
  });
  it('supports an empty shape without creating a model', () => {
    expect(jsonSchemaToZodShape({ properties: {} })).toEqual({});
  });
});
