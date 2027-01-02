import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod/v3';
import { z as z4 } from 'zod';
import { jsonSchemaToZod } from '@composio/json-schema-to-zod';
import { JSONSchemaPropertySchema, ToolSchema } from '../../src/types/tool.types';
import {
  dereferenceJsonSchema,
  ensureObjectTypeOnProperties,
  jsonSchemaToZodSchema,
  omitNullToolArguments,
  removeNonRequiredProperties,
  toStrictJsonSchema,
} from '../../src/utils/jsonSchema';
import {
  isZodObjectSchema,
  zodObjectSchemaToJsonSchema,
  zodSchemaToJsonSchema,
} from '../../src/utils/zodSchema';
import { loadProviderCases } from '../fixtures/json-schema-conversion/corpus';
import {
  dropEmptyFileUploads,
  getSchemaVariants,
  jsonSchemaTypeMatchesValue,
  schemaHasFileDownloadable,
  schemaHasFileUploadable,
  transformProperties,
  walkFileUploadableLeaves,
} from '../../src/utils/modifiers/FileToolModifier.utils.neutral';

describe('public schema boundary contracts', () => {
  it.each(loadProviderCases())('preserves $id at schema ingress', testCase => {
    const result = ToolSchema.shape.inputParameters.parse(testCase.schema);

    expect(result).toEqual(testCase.schema);
  });

  it('ignores boolean required at the root and on properties without mutating input', () => {
    const source = { type: 'object', required: false, properties: { x: { required: true } } };
    const original = structuredClone(source);

    expect(ToolSchema.shape.inputParameters.parse(source)).toEqual({
      type: 'object',
      properties: { x: {} },
    });
    expect(source).toEqual(original);
    expect(() => JSONSchemaPropertySchema.parse({ required: [1] })).toThrow();
    expect(() => ToolSchema.shape.inputParameters.parse({ ...source, required: 'x' })).toThrow();
    expect(JSONSchemaPropertySchema.parse({ type: 'file' })).toEqual({ type: 'file' });
  });

  it('ignores malformed inactive assertions while keeping reference targets', () => {
    const source = {
      type: 'object',
      $schema: 'http://json-schema.org/draft-07/schema#',
      $ref: '#/definitions/x',
      definitions: { x: true },
      properties: 2,
    };
    const parameters = ToolSchema.shape.inputParameters;

    expect(parameters.parse(source)).toMatchObject({ definitions: { x: true } });
    expect(
      parameters.parse({ ...source, definitions: { x: true, unused: { type: 5 } } })?.definitions
    ).toEqual({ x: true });
    expect(parameters.safeParse({ ...source, $ref: undefined }).success).toBe(false);
    expect(
      parameters.parse({
        type: 'object',
        $schema: 'https://json-schema.org/draft/2020-12/schema',
        properties: { x: { items: [1], additionalItems: 2 } },
      })?.properties
    ).toEqual({ x: {} });
  });

  it('preserves recursive boolean subschemas and extension metadata', () => {
    const schema = {
      properties: { enabled: true, rejected: false },
      not: false,
      items: [true, {}],
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      'x-tool': { const: 1 },
    };

    expect(JSONSchemaPropertySchema.parse(schema)).toEqual(schema);
  });

  it.each([true, false])('exports boolean schema source %s', source => {
    expect(zodSchemaToJsonSchema(jsonSchemaToZod(source))).toEqual(source ? {} : { not: {} });
  });

  it('retains root constraints when exporting a native source-aware object', () => {
    const schema = jsonSchemaToZod({
      type: 'object',
      properties: { id: { type: 'string' } },
      minProperties: 1,
    });
    const exported = zodObjectSchemaToJsonSchema(schema);

    expect(exported).toMatchObject({ minProperties: 1, additionalProperties: false });
    expect(isZodObjectSchema(null)).toBe(false);
    expect(isZodObjectSchema(3)).toBe(false);
    expect(() => zodObjectSchemaToJsonSchema(z.string())).toThrow('Expected a z.object()');
    expect(zodObjectSchemaToJsonSchema(z4.object({}))).toMatchObject({ properties: {} });
  });

  it('exports a source-aware object whose document omits the property map', () => {
    // A source `{ type: 'object' }` with only `minProperties` has no `properties` key; the
    // exported object boundary must degrade to an empty property map, not `undefined`.
    const schema = jsonSchemaToZod({ type: 'object', minProperties: 1 });

    expect(zodObjectSchemaToJsonSchema(schema)).toEqual({
      type: 'object',
      properties: {},
      minProperties: 1,
    });
  });

  it('keeps optional fields in the shared strict convenience projection without mutating source', () => {
    const source = {
      type: 'object',
      properties: { id: { type: 'string' }, page: { type: 'integer' } },
      required: ['id'],
    };
    const before = structuredClone(source);
    const converted = jsonSchemaToZodSchema(source, { strict: true });

    expect(converted.parse({ id: 'a', page: null })).toEqual({ id: 'a', page: null });
    expect(converted.safeParse({ id: 'a' }).success).toBe(false);
    expect(source).toEqual(before);
    expect(() =>
      jsonSchemaToZodSchema({ type: 'object', additionalProperties: true }, { strict: true })
    ).toThrow('additionalProperties');
  });

  it('retains the explicit legacy property-removal utility contract', () => {
    expect(
      removeNonRequiredProperties({ type: 'object', properties: { a: {}, b: {} }, required: ['a'] })
    ).toEqual({
      type: 'object',
      properties: { a: {} },
      required: ['a'],
      additionalProperties: false,
    });
    expect(
      removeNonRequiredProperties({ type: 'object', required: ['missing'] }).properties
    ).toEqual({});
    expect(
      removeNonRequiredProperties({ type: 'object', properties: { a: {} }, required: [] })
        .properties
    ).toEqual({ a: {} });
  });

  it.each([
    { $defs: { value: true }, $ref: '#/$defs/value' },
    { $defs: { value: 1 }, $ref: '#/$defs/value' },
  ])('returns the referenced boolean or opaque scalar without corruption', schema => {
    expect(dereferenceJsonSchema(schema)).toEqual(schema.$defs.value);
  });

  it('preserves a true reference with no adjacent assertions', () => {
    expect(dereferenceJsonSchema({ $defs: { yes: true }, $ref: '#/$defs/yes' })).toBe(true);
  });

  it('does not assign schema assertions to a referenced opaque scalar', () => {
    expect(
      dereferenceJsonSchema({ $defs: { scalar: 1 }, $ref: '#/$defs/scalar', title: 'Opaque' })
    ).toBe(1);
  });

  it.each([null, true, []])(
    'reports a non-object strict input and keeps unknown null arguments',
    schema => {
      expect(toStrictJsonSchema(schema).unsupported).not.toEqual([]);
      expect(omitNullToolArguments({ unknown: null }, schema)).toEqual({ unknown: null });
    }
  );

  it('bounds null omission on deeply nested arguments and cyclic reference chains', () => {
    let value: Record<string, unknown> = {};

    for (let i = 0; i < 514; i++) value = { child: value };

    expect(() => omitNullToolArguments(value, {})).toThrow('maximum nesting depth');
    expect(() => omitNullToolArguments(value, { anyOf: [{}, {}] })).toThrow(
      'maximum nesting depth'
    );
    expect(
      omitNullToolArguments(
        { payload: { value: 1 }, unknown: [null] },
        {
          properties: { payload: { $ref: '#/$defs/loop' } },
          $defs: { loop: { $ref: '#/$defs/loop' } },
        }
      )
    ).toEqual({ payload: { value: 1 }, unknown: [null] });
    expect(
      omitNullToolArguments(
        { payload: { value: 1 } },
        { properties: { payload: { $ref: '#/missing' } } }
      )
    ).toEqual({ payload: { value: 1 } });
    expect(omitNullToolArguments({ payload: {} }, { properties: { payload: true } })).toEqual({
      payload: {},
    });
  });

  it('preserves nulls in unknown schemas, repeated shared nodes and malformed union branches', () => {
    const shared = { type: ['string', 'null'] };

    expect(
      omitNullToolArguments(
        { a: null, b: null, unknown: null },
        { properties: { a: shared, b: shared, unknown: null } }
      )
    ).toEqual({ a: null, b: null, unknown: null });
    expect(
      omitNullToolArguments(
        { value: null },
        { anyOf: [null, true, false, { properties: { value: { type: 'string' } } }] }
      )
    ).toEqual({ value: null });
    expect(
      omitNullToolArguments(
        { value: null },
        { anyOf: [{ $ref: '#/missing' }, { properties: { value: { type: 'string' } } }] }
      )
    ).toEqual({ value: null });
    expect(
      omitNullToolArguments(
        { payload: { value: null } },
        {
          properties: { payload: { $ref: '#/x' } },
          x: { anyOf: [{ properties: { value: { type: 'string' } } }] },
        }
      )
    ).toEqual({ payload: {} });
  });

  it('combines applicable array clauses and reuses branch validation across elements', () => {
    const schema = {
      properties: {
        rows: {
          anyOf: [
            { items: { properties: { value: { type: 'string' } } } },
            { items: { properties: { value: { type: ['string', 'null'] } } } },
          ],
        },
      },
    };

    expect(omitNullToolArguments({ rows: [{ value: null }, { value: null }] }, schema)).toEqual({
      rows: [{ value: null }, { value: null }],
    });
    expect(
      omitNullToolArguments(
        { rows: [null] },
        { properties: { rows: { anyOf: [{ items: true }, {}] } } }
      )
    ).toEqual({ rows: [null] });
    expect(
      omitNullToolArguments(
        { value: null, other: null },
        { anyOf: [{ properties: { value: { type: 'string' } } }, { properties: { other: true } }] }
      )
    ).toEqual({ value: null, other: null });
    expect(
      omitNullToolArguments(
        { value: null, other: null },
        { anyOf: [{ properties: { value: true } }, { properties: { other: true } }] }
      )
    ).toEqual({ value: null, other: null });
    expect(
      omitNullToolArguments(
        { rows: [{ a: null, b: null }] },
        {
          properties: {
            rows: {
              allOf: [
                { items: { properties: { a: { type: 'string' } } } },
                { items: { properties: { b: { type: 'string' } } } },
              ],
            },
          },
        }
      )
    ).toEqual({ rows: [{}] });
  });

  it.each([null, true, false, 4, 'value'])(
    'passes through non-object dereference inputs %s',
    value => {
      expect(dereferenceJsonSchema(value)).toBe(value);
    }
  );

  it.each(['#/$defs/value/child', '#/anyOf/9'])('reports invalid target paths precisely', ref => {
    expect(() => dereferenceJsonSchema({ $defs: { value: 2 }, anyOf: [{}], $ref: ref })).toThrow(
      'Cannot resolve'
    );
  });

  it('bounds cyclic JavaScript arrays independently from JSON ref cycles', () => {
    const cyclic: unknown[] = [];

    cyclic.push(cyclic);
    expect(dereferenceJsonSchema({ examples: cyclic })).toEqual({
      examples: [{ type: 'object', additionalProperties: true }],
    });
    expect(() => dereferenceJsonSchema({ examples: cyclic }, { onCycle: 'throw' })).toThrow(
      'Unsupported recursive'
    );
    expect(() =>
      dereferenceJsonSchema({ properties: { child: { $ref: '#' } } }, { onCycle: 'throw' })
    ).toThrow('Unsupported recursive');
  });

  it('keeps a strict reference to an array-position schema', () => {
    const schema = {
      type: 'object',
      properties: { value: { $ref: '#/$defs/Choice/anyOf/0' } },
      required: ['value'],
      $defs: { Choice: { anyOf: [{ type: 'string' }] } },
    };

    expect(toStrictJsonSchema(schema).unsupported).toEqual([]);
  });

  it('bounds typeless-object normalization and distinguishes schema arrays from examples', () => {
    expect(
      ensureObjectTypeOnProperties({ anyOf: [{ properties: {} }], examples: [{ properties: {} }] })
    ).toEqual({ anyOf: [{ type: 'object', properties: {} }], examples: [{ properties: {} }] });
    let deep: Record<string, unknown> = {};

    for (let i = 0; i < 514; i++) deep = { not: deep };

    expect(() => ensureObjectTypeOnProperties(deep)).toThrow('maximum nesting depth');
  });

  it('wraps non-Error failures from user-defined schema objects', () => {
    const source = new Proxy(
      {},
      {
        ownKeys: () => {
          throw 'bad schema';
        },
      }
    );

    expect(() => jsonSchemaToZodSchema(source)).toThrow(
      'Failed to convert JSON Schema to Zod Schema'
    );
  });
});

describe('schema-guided file contracts', () => {
  const file = { type: 'string' as const, file_uploadable: true };

  it('transforms typeless objects, tuples, booleans, and reserved property names safely', () => {
    const properties = JSON.parse(
      '{"__proto__":{"file_uploadable":true},"nested":{"properties":{"file":{"file_uploadable":true}}},"tuple":{"items":[true,false,{"file_uploadable":true}]}}'
    );
    const transformed = transformProperties(properties);

    expect(Object.hasOwn(transformed, '__proto__')).toBe(true);
    expect(transformed.nested).toMatchObject({ properties: { file: { format: 'path' } } });
    expect(transformed.tuple).toMatchObject({ items: [true, false, { format: 'path' }] });
  });

  it.each(['anyOf', 'oneOf', 'allOf'] as const)(
    'finds file annotations in %s including boolean alternatives',
    keyword => {
      expect(schemaHasFileUploadable({ [keyword]: [true, false, file] })).toBe(true);
      expect(schemaHasFileUploadable({ [keyword]: [true, false, {}] })).toBe(false);
    }
  );

  it('recognizes tuple, download and definition annotations', () => {
    expect(schemaHasFileUploadable({ items: [false, file] })).toBe(true);
    expect(schemaHasFileUploadable({ items: [true, false] })).toBe(false);
    expect(schemaHasFileDownloadable({ items: { file_downloadable: true } })).toBe(true);
    expect(schemaHasFileUploadable({ $defs: { no: true, yes: file } })).toBe(true);
    expect(schemaHasFileUploadable(true)).toBe(false);
    expect(getSchemaVariants(false)).toEqual([]);
    expect(getSchemaVariants({ anyOf: [true, file] })).toEqual([file]);
  });

  it.each([
    [{ type: 'number' }, 1.5, true],
    [{ type: 'boolean' }, false, true],
    [{ type: 'string' }, 2, false],
    [{ type: 'integer' }, 2, true],
    [{ properties: {} }, {}, true],
    [{ items: {} }, [], true],
    [{}, {}, false],
    [{ type: ['null', 'number'] }, 2, true],
  ] as const)('matches file value shape %j to %j', (schema, value, expected) => {
    expect(
      jsonSchemaTypeMatchesValue(
        { ...schema, type: Array.isArray(schema.type) ? [...schema.type] : schema.type },
        value
      )
    ).toBe(expected);
  });

  it('rejects unknown file shape types and visits a boolean item schema', () => {
    expect(jsonSchemaTypeMatchesValue({ type: 'unsupported' as never }, 'x')).toBe(false);
    expect(schemaHasFileUploadable({ items: true })).toBe(false);
  });

  it('uses the corresponding tuple schema and preserves untyped trailing values', async () => {
    const leaf = vi.fn(async value => `staged:${value}`);

    expect(
      await walkFileUploadableLeaves(['a', 'b', 'c'], { type: 'array', items: [file, true] }, leaf)
    ).toEqual(['staged:a', 'b', 'c']);
    expect(leaf).toHaveBeenCalledTimes(1);
    expect(await walkFileUploadableLeaves({}, false, leaf)).toEqual({});
  });

  it('omits an empty file-array while preserving an explicitly allowed string alternative', async () => {
    const array = { type: ['array', 'null'] as ('array' | 'null')[], items: file };

    expect(
      await dropEmptyFileUploads(
        { files: '' },
        { type: ['object', 'null'], properties: { files: { anyOf: [array] } } }
      )
    ).toEqual({});
    expect(
      await dropEmptyFileUploads(
        { files: '' },
        { properties: { files: { anyOf: [array, { type: 'string' }] } } }
      )
    ).toEqual({ files: '' });
  });
});
