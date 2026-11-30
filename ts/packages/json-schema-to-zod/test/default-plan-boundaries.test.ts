import { describe, expect, it } from 'vitest';
import { jsonSchemaToZod } from '../src/index';
import { assertJsonSchemaDefaults } from '../src/schema-defaults';
import { prepareJsonSchemaObjectPolicy } from '../src/schema-policy';
import type { JsonSchema, Serializable } from '../src/types';
import { builders } from './support/builders';

describe.each(builders)('default-plan boundaries ($name)', builder => {
  it('checks tuple-position allOf default conflicts', () => {
    const member = (value: number): JsonSchema => ({
      type: 'array',
      items: [{ type: 'object', properties: { n: { type: 'integer', default: value } } }],
    });
    expect(() => builder.convert({ allOf: [member(1), member(2)] })).toThrow(
      'Unsupported conflicting JSON Schema defaults'
    );
  });
  it('checks modern prefix-position allOf default conflicts', () => {
    const member = (value: number): JsonSchema => ({
      type: 'array',
      prefixItems: [{ type: 'object', properties: { n: { type: 'integer', default: value } } }],
    });
    expect(() =>
      builder.convert({
        $schema: 'https://json-schema.org/draft/2020-12/schema',
        allOf: [member(1), member(2)],
      })
    ).toThrow('Unsupported conflicting JSON Schema defaults');
  });
  it('applies matching patterns while leaving unmatched additional values intact', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { anchor: { type: 'integer', default: 1 } },
      patternProperties: {
        '^x': { type: 'object', properties: { n: { type: 'integer', default: 3 } } },
      },
      additionalProperties: true,
    };
    expect(builder.convert(schema).parse({ x1: {}, other: 2 })).toEqual({
      anchor: 1,
      x1: { n: 3 },
      other: 2,
    });
  });
  it('preserves readonly defaults for objects, arrays, scalars, and null', () => {
    for (const [schema, value] of [
      [{ type: 'object', readOnly: true, default: {} }, {}],
      [{ type: 'array', readOnly: true, default: [] }, []],
      [{ type: 'integer', readOnly: true, default: 3 }, 3],
      [{ type: 'null', readOnly: true, default: null }, null],
    ] as Array<[JsonSchema, unknown]>) {
      const output = builder
        .convert({ type: 'object', properties: { value: schema } })
        .parse({}) as { value: unknown };
      expect(output.value).toEqual(value);
      if (typeof output.value === 'object' && output.value !== null)
        expect(Object.isFrozen(output.value)).toBe(true);
    }
  });
});
it('rejects an authored default whose traversal exceeds the work budget', () => {
  const schema: JsonSchema = {
    type: 'array',
    allOf: Array.from({ length: 20 }, () => ({ type: 'array', items: true })),
    default: Array.from({ length: 6000 }, () => 1),
  };
  expect(() => jsonSchemaToZod(schema)).toThrow(
    'JSON Schema default expansion exceeds the supported node or depth budget.'
  );
});
it('rejects an authored default whose traversal exceeds the depth budget', () => {
  let value: Serializable = {};
  for (let index = 0; index < 260; index++) value = { child: value };
  const schema: JsonSchema = {
    type: 'object',
    additionalProperties: { $ref: '#' },
    default: value,
  };
  expect(() => jsonSchemaToZod(schema)).toThrow(
    'JSON Schema default expansion exceeds the supported node or depth budget.'
  );
});
it('keeps source-valid original input if optional materialization exceeds its budget', () => {
  const schema: JsonSchema = {
    type: 'object',
    properties: { n: { type: 'integer', default: 3 }, child: { $ref: '#' } },
  };
  const plan = assertJsonSchemaDefaults(prepareJsonSchemaObjectPolicy(schema))!;
  let value: Serializable = {};
  for (let index = 0; index < 260; index++) value = { child: value };
  expect(plan(value)).toBe(value);
});
