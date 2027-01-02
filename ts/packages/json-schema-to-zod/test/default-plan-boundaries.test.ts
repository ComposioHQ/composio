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
  const plan = assertJsonSchemaDefaults(prepareJsonSchemaObjectPolicy(schema));

  let value: Serializable = {};

  for (let index = 0; index < 260; index++) value = { child: value };

  expect(plan.materialize(value)).toBe(value);
});

describe.each(builders)('array default overlap ($name)', builder => {
  const item = (value: number, name = 'n'): JsonSchema => ({
    type: 'object',
    properties: { [name]: { default: value } },
    additionalProperties: true,
  });

  const rows = (branches: JsonSchema[], modern = true): JsonSchema => ({
    ...(modern ? { $schema: 'https://json-schema.org/draft/2020-12/schema' } : {}),
    type: 'object',
    properties: { rows: { type: 'array', allOf: branches } },
  });

  it.each([
    ['items and prefixItems', [{ items: item(1) }, { prefixItems: [item(2)] }]],
    [
      'a tuple tail and a later prefix position',
      [{ prefixItems: [true], items: item(1) }, { prefixItems: [true, item(2)] }],
    ],
    [
      'two tuple tails with different starts',
      [
        { prefixItems: [true], items: item(1) },
        { prefixItems: [true, true], items: item(2) },
      ],
    ],
    [
      'nested array items',
      [{ items: { type: 'array', items: item(1) } }, { items: { type: 'array', items: item(2) } }],
    ],
  ] as Array<[string, JsonSchema[]]>)('rejects conflicting defaults from %s', (_, branches) => {
    expect(() => builder.convert(rows(branches))).toThrow(
      'Unsupported conflicting JSON Schema defaults'
    );
    expect(builder.convert(rows(branches), { withoutDefaults: true }).parse({ rows: [] })).toEqual({
      rows: [],
    });
  });
  it.each([true, false])('keeps disjoint prefix and tail defaults (modern: %s)', modern => {
    const [prefix, tail] = modern ? ['prefixItems', 'items'] : ['items', 'additionalItems'];

    for (const branches of [
      [
        { [prefix]: [item(1)], [tail]: true },
        { [prefix]: [true], [tail]: item(2) },
      ],
      [
        { [prefix]: [true], [tail]: item(2) },
        { [prefix]: [item(1)], [tail]: true },
      ],
    ] as JsonSchema[][])
      expect(builder.convert(rows(branches, modern)).parse({ rows: [{}, {}] })).toEqual({
        rows: [{ n: 1 }, { n: 2 }],
      });
  });
  it('rejects a draft-07 additionalItems default that overlaps a later tuple position', () => {
    expect(() =>
      builder.convert(
        rows([{ items: [true], additionalItems: item(1) }, { items: [true, item(2)] }], false)
      )
    ).toThrow('Unsupported conflicting JSON Schema defaults');
  });
});

describe.each(builders)('draft-07 reference siblings in default conflicts ($name)', builder => {
  const DRAFT_07 = 'http://json-schema.org/draft-07/schema#';
  const definitions = { A: { type: 'number', default: 1 } } as const;

  it('ignores a default beside an allOf reference', () => {
    const schema: JsonSchema = {
      $schema: DRAFT_07,
      allOf: [{ $ref: '#/definitions/A', default: 2 }],
      definitions,
    };

    expect(builder.convert(schema).parse(5)).toBe(5);
    const { $schema: _, ...conjunctive } = schema;

    expect(() => builder.convert(conjunctive)).toThrow(
      'Unsupported conflicting JSON Schema defaults'
    );
  });
  it('ignores property defaults beside an allOf reference', () => {
    const schema: JsonSchema = {
      $schema: DRAFT_07,
      type: 'object',
      allOf: [
        { $ref: '#/definitions/O', properties: { n: { default: 2 } } },
        { properties: { n: { type: 'number', default: 1 } } },
      ],
      definitions: { O: { type: 'object' } },
    };

    expect(builder.convert(schema).parse({})).toEqual({ n: 1 });
    const { $schema: _, ...conjunctive } = schema;

    expect(() => builder.convert(conjunctive)).toThrow(
      'Unsupported conflicting JSON Schema defaults'
    );
  });
});
