import { describe, expect, it } from 'vitest';
import type { JsonSchema } from '../src/types';
import { builders } from './support/builders';

describe.each(builders)('recursive default materialization ($name)', builder => {
  it('materializes defaults at every supplied recursive object', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { value: { type: 'integer', default: 3 }, next: { $ref: '#' } },
    };
    expect(builder.convert(schema).parse({ next: { next: {} } })).toEqual({
      value: 3,
      next: { value: 3, next: { value: 3 } },
    });
  });
  it('terminates a recursive nullable default at null', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        value: { type: 'integer', default: 3 },
        next: { anyOf: [{ $ref: '#' }, { type: 'null' }], default: null },
      },
    };
    expect(builder.convert(schema).parse({ next: {} })).toEqual({
      value: 3,
      next: { value: 3, next: null },
    });
  });
  it('rejects unbounded expansion of a recursive object default', () => {
    const schema: JsonSchema = { type: 'object', properties: { next: { $ref: '#', default: {} } } };
    expect(() => builder.convert(schema)).toThrow(
      'Unsupported recursive JSON Schema default materialization.'
    );
    expect(builder.convert(schema, { withoutDefaults: true }).parse({ next: {} })).toEqual({
      next: {},
    });
  });
  it('selects a source-valid oneOf branch before materializing its defaults', () => {
    const schema: JsonSchema = {
      type: 'object',
      oneOf: [
        {
          properties: { kind: { const: 'a' }, value: { type: 'integer', default: 1 } },
          required: ['kind'],
        },
        {
          properties: { kind: { const: 'b' }, value: { type: 'integer', default: 2 } },
          required: ['kind'],
        },
      ],
    };
    expect(builder.convert(schema).parse({ kind: 'b' })).toEqual({ kind: 'b', value: 2 });
  });
  it('materializes tuple element defaults without accepting forbidden rest items', () => {
    const schema: JsonSchema = {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'array',
      prefixItems: [{ type: 'object', properties: { value: { type: 'integer', default: 3 } } }],
      items: false,
    };
    const model = builder.convert(schema);
    expect(model.parse([{}])).toEqual([{ value: 3 }]);
    expect(model.safeParse([{}, {}]).success).toBe(false);
  });
});

describe.each(builders)('default construction boundary contracts ($name)', builder => {
  it('checks boolean union branches and caches validators across array values', () => {
    const schema: JsonSchema = {
      type: 'array',
      items: { anyOf: [false, { type: 'integer' }] },
      default: [1, 2],
    };
    expect(builder.convert({ type: 'object', properties: { value: schema } }).parse({})).toEqual({
      value: [1, 2],
    });
  });
  it('walks authored array defaults through legacy tuple and rest schemas', () => {
    const schema: JsonSchema = {
      type: 'array',
      items: [{ type: 'integer' }],
      additionalItems: { type: 'string' },
      default: [1, 'a'],
    };
    expect(
      builder
        .convert({
          $schema: typeof schema === 'object' ? schema.$schema : undefined,
          type: 'object',
          properties: { value: schema },
        })
        .parse({})
    ).toEqual({ value: [1, 'a'] });
  });
  it('walks authored array defaults through modern tuple and rest schemas', () => {
    const schema: JsonSchema = {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'array',
      prefixItems: [{ type: 'integer' }],
      items: { type: 'string' },
      default: [1, 'a'],
    };
    expect(
      builder
        .convert({
          $schema: typeof schema === 'object' ? schema.$schema : undefined,
          type: 'object',
          properties: { value: schema },
        })
        .parse({})
    ).toEqual({ value: [1, 'a'] });
  });
  it('walks object defaults through referenced defaults and optional unannotated fields', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        inherited: { $ref: '#/$defs/A' },
        untouched: true,
        optional: { type: 'integer' },
      },
      $defs: { A: { $ref: '#/$defs/B' }, B: { type: 'integer', default: 2 } },
      default: {},
    };
    expect(builder.convert(schema).parse({})).toEqual({ inherited: 2 });
  });
  it('materializes branch defaults inside an authored oneOf default', () => {
    const schema: JsonSchema = { oneOf: [{ type: 'integer' }, { type: 'string' }], default: 'a' };
    expect(builder.convert({ type: 'object', properties: { value: schema } }).parse({})).toEqual({
      value: 'a',
    });
  });
  it('rejects invalid root defaults and root-level referenced default conflicts', () => {
    expect(() => builder.convert({ type: 'integer', default: '4' })).toThrow(
      'Invalid JSON Schema default at <root>'
    );
    const schema: JsonSchema = {
      allOf: [{ $ref: '#/$defs/A' }, { $ref: '#/$defs/B' }],
      $defs: { A: { type: 'integer', default: 1 }, B: { type: 'integer', default: 2 } },
    };
    expect(() => builder.convert(schema)).toThrow(
      'Unsupported conflicting JSON Schema defaults at <root>'
    );
    expect(builder.convert(schema, { withoutDefaults: true }).parse(3)).toBe(3);
  });
  it('rejects preserve-mode defaults in validation-only recursive vocabulary', () => {
    const source: JsonSchema = {
      $schema: 'https://json-schema.org/draft/2019-09/schema',
      $recursiveAnchor: true,
      type: 'object',
      properties: { value: { type: 'integer', default: 3 }, next: { $recursiveRef: '#' } },
    };
    expect(() => builder.convert(source)).toThrow(
      'Unsupported recursive JSON Schema default materialization.'
    );
    expect(builder.convert(source, { withoutDefaults: true }).parse({ next: {} })).toEqual({
      next: {},
    });
  });
});

describe.each(builders)('composed default output ($name)', builder => {
  it('checks default objects through allOf and boolean field schemas', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        value: {
          type: 'object',
          properties: { x: true },
          allOf: [{ properties: { n: { type: 'integer', default: 3 } } }],
          default: { x: 1 },
        },
      },
    };
    expect(builder.convert(schema).parse({})).toEqual({ value: { x: 1, n: 3 } });
  });
  it('detects conflicts through optional property references', () => {
    const schema: JsonSchema = {
      type: 'object',
      allOf: [
        { properties: { n: { $ref: '#/$defs/A' } } },
        { properties: { n: { $ref: '#/$defs/B' } } },
      ],
      $defs: { A: { type: 'integer', default: 1 }, B: { type: 'integer', default: 2 } },
    };
    expect(() => builder.convert(schema)).toThrow(
      'Unsupported conflicting JSON Schema defaults at n.'
    );
  });
  it('preserves array oneOf and allOf assertions alongside item materialization', () => {
    for (const schema of [
      { type: 'array', items: { type: 'integer' }, oneOf: [{ maxItems: 1 }, { minItems: 2 }] },
      { type: 'array', items: { type: 'integer' }, allOf: [{ minItems: 1 }, { maxItems: 2 }] },
    ] as JsonSchema[]) {
      const model = builder.convert(schema);
      expect(model.parse([1])).toEqual([1]);
      expect(model.safeParse(['x']).success).toBe(false);
    }
  });
  it('materializes inferred object closures around allOf', () => {
    const schema: JsonSchema = {
      allOf: [{ properties: { value: { type: 'integer', default: 3 } } }],
    };
    expect(builder.convert(schema).parse({})).toEqual({ value: 3 });
  });
  it('suppresses defaults in raw object shapes', () => {
    const shape = builder.convertShape(
      { type: 'object', properties: { value: { type: 'integer', default: 3 } } },
      { withoutDefaults: true }
    );
    expect(builder.objectFromShape(shape).parse({})).toEqual({});
  });
});
