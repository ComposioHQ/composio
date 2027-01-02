import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { JSONSchemaPropertySchema, ToolSchema } from '../../src/types/tool.types';
import { dereferenceJsonSchema } from '../../src/utils/jsonSchema';

const names = ['__proto__', 'constructor', 'prototype'];
const mapKeywords = ['properties', 'patternProperties', '$defs', 'definitions'];
const modern = 'https://json-schema.org/draft/2020-12/schema';
const parameterSchema = ToolSchema.shape.inputParameters;
const namedSchemas = () =>
  Object.fromEntries(
    names.map(name => [
      name,
      {
        type: 'string',
        description: name,
        default: JSON.parse('{"__proto__":{"polluted":true}}'),
      },
    ])
  );

describe('JSON Schema own property names at ingress', () => {
  it.each(mapKeywords)('preserves and parses every own %s name recursively', keyword => {
    const source = {
      $schema: modern,
      type: 'object',
      [keyword]: namedSchemas(),
      prefixItems: [{ [keyword]: namedSchemas() }, true, false],
    };
    const before = structuredClone(source);
    const parsed = JSONSchemaPropertySchema.parse(source);

    expect(parsed).toEqual(source);
    expect(parsed[keyword]).not.toBe(source[keyword]);

    for (const name of names) {
      expect(Object.hasOwn(parsed[keyword], name)).toBe(true);
    }

    expect(source).toEqual(before);
    expect(Object.getPrototypeOf(parsed[keyword])).toBe(Object.prototype);
    expect(Object.hasOwn(Object.prototype, 'polluted')).toBe(false);
  });

  it.each(mapKeywords)(
    'preserves every own %s name in API input and output parameters',
    keyword => {
      const parameters = { type: 'object', [keyword]: namedSchemas() };
      const source = {
        slug: 'KEY_CONTRACT',
        name: 'Key contract',
        description: '',
        tags: [],
        version: '1',
        availableVersions: ['1'],
        inputParameters: parameters,
        outputParameters: parameters,
      };
      const before = structuredClone(source);
      const parsed = ToolSchema.parse(source);

      expect(parsed.inputParameters).toEqual(parameters);
      expect(parsed.outputParameters).toEqual(parameters);
      expect(parsed.inputParameters?.[keyword]).not.toBe(parameters[keyword]);
      expect(source).toEqual(before);
      expect(Object.hasOwn(Object.prototype, 'polluted')).toBe(false);
    }
  );

  it.each(['$defs', 'definitions'])('retains reserved-name reference targets under %s', keyword => {
    const source = {
      $schema: modern,
      type: 'object',
      [keyword]: namedSchemas(),
      properties: Object.fromEntries(names.map(name => [name, { $ref: `#/${keyword}/${name}` }])),
    };
    const before = structuredClone(source);
    const parsed = parameterSchema.parse(source);

    expect(parsed).toEqual(source);
    const resolved = dereferenceJsonSchema(parsed);

    expect(resolved?.properties).toEqual(namedSchemas());
    expect(source).toEqual(before);
    expect(Object.hasOwn(Object.prototype, 'polluted')).toBe(false);
  });

  it('preserves schema annotations and literal instance data named __proto__', () => {
    const literal = JSON.parse('{"__proto__":{"polluted":true},"constructor":1,"prototype":false}');
    const source = Object.fromEntries([
      ['type', 'object'],
      ['__proto__', literal],
      ['default', literal],
      ['const', literal],
      ['enum', [literal]],
      ['examples', [literal]],
      [
        'properties',
        {
          nested: Object.fromEntries([
            ['__proto__', literal],
            ['type', 'string'],
          ]),
        },
      ],
    ]);
    const before = structuredClone(source);
    const parsed = JSONSchemaPropertySchema.parse(source);

    expect(parsed).toEqual(source);
    expect(parameterSchema.parse(source)).toEqual(source);
    expect(Object.getPrototypeOf(parsed)).toBe(Object.prototype);
    expect(Object.getOwnPropertyDescriptor(parsed, '__proto__')?.value).toEqual(literal);
    expect(source).toEqual(before);
    expect(Object.hasOwn(Object.prototype, 'polluted')).toBe(false);
  });

  it.each(mapKeywords)('rejects non-map %s inputs', keyword => {
    for (const value of [
      null,
      false,
      42,
      'text',
      [],
      [['name', {}]],
      new Date(),
      new Map(),
      new Set(),
      /pattern/,
      new Number(1),
    ]) {
      const result = JSONSchemaPropertySchema.safeParse({ [keyword]: value });

      expect(result.success).toBe(false);

      if (!result.success) expect(result.error.issues[0].path).toEqual([keyword]);

      expect(parameterSchema.safeParse({ type: 'object', [keyword]: value }).success).toBe(false);
    }
  });

  it('accepts prototype-free maps and excludes inherited names', () => {
    const values = Object.create(null);

    Object.defineProperty(values, '__proto__', { enumerable: true, value: { type: 'string' } });
    expect(JSONSchemaPropertySchema.parse({ properties: values }).properties).toEqual(
      JSON.parse('{"__proto__":{"type":"string"}}')
    );
    expect(
      JSONSchemaPropertySchema.safeParse({ properties: Object.create({ inherited: true }) }).success
    ).toBe(false);
  });

  it('reports every invalid child with full nested and reserved-key paths', () => {
    const source = {
      properties: Object.fromEntries([
        ['__proto__', { prefixItems: [{ properties: { nested: { type: 42 } } }] }],
        ['constructor', 'invalid'],
        ['prototype', null],
      ]),
    };
    const result = JSONSchemaPropertySchema.safeParse(source);

    expect(result.success).toBe(false);

    if (result.success) throw new Error('Expected invalid child schemas');

    expect(result.error.issues.map(issue => issue.path)).toEqual([
      ['properties', '__proto__'],
      ['properties', 'constructor'],
      ['properties', 'prototype'],
    ]);

    const paths = (issues: z.ZodIssue[]): PropertyKey[][] =>
      issues.flatMap(issue => [
        issue.path,
        ...(issue.code === 'invalid_union'
          ? issue.errors.flatMap(branch => paths(branch).map(path => [...issue.path, ...path]))
          : []),
      ]);

    expect(paths(result.error.issues)).toContainEqual([
      'properties',
      '__proto__',
      'prefixItems',
      0,
      'properties',
      'nested',
      'type',
    ]);
  });

  it('returns parsed child objects rather than retaining mutable input schemas', () => {
    const source = {
      properties: Object.fromEntries([
        ['__proto__', { properties: { nested: { type: 'string' } } }],
      ]),
    };
    const parsed = JSONSchemaPropertySchema.parse(source);
    const child = parsed.properties!.__proto__;

    expect(child).not.toBe(source.properties.__proto__);
    expect(typeof child).toBe('object');

    if (typeof child === 'boolean') throw new Error('Expected an object schema');

    child.properties!.nested = false;
    expect(source.properties.__proto__.properties.nested).toEqual({ type: 'string' });
  });

  it('supports asynchronous parsing and retains validation failures', async () => {
    const source = JSON.parse(
      '{"properties":{"__proto__":{"type":"string"}},"__proto__":{"annotation":true}}'
    );

    expect(await JSONSchemaPropertySchema.parseAsync(source)).toEqual(source);
    expect(await parameterSchema.parseAsync({ type: 'object', ...source })).toEqual({
      type: 'object',
      ...source,
    });
    expect(
      (await JSONSchemaPropertySchema.safeParseAsync({ properties: { invalid: 42 } })).success
    ).toBe(false);
    expect((await JSONSchemaPropertySchema.safeParseAsync(null)).success).toBe(false);
  });

  it('rejects invalid schema objects while preserving all ordinary object behavior', () => {
    expect(JSONSchemaPropertySchema.safeParse(null).success).toBe(false);
    expect(JSONSchemaPropertySchema.safeParse([]).success).toBe(false);
    expect(JSONSchemaPropertySchema.safeParse({ type: 42 }).success).toBe(false);
    expect(JSONSchemaPropertySchema.parse({})).toEqual({});
  });
});
