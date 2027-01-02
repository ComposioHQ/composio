import Ajv from 'ajv';
import Ajv2020 from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';
import * as z from 'zod/v4';

import { getJsonSchemaSource, jsonSchemaToZod, jsonSchemaToZodShape } from '../src/index';
import type { JsonSchema, JsonSchemaObject } from '../src/types';
import { createJsonSchemaValidator } from '../src/validation';
import { objectModel } from './support/object-model';

const issuesOf = (model: z.ZodType, value: unknown) =>
  model.safeParse(value).error?.issues.map(({ code, path, message }) => ({ code, path, message }));

describe('parsing through the source document', () => {
  it('reports every failure at the argument that caused it', () => {
    const model = jsonSchemaToZod({
      type: 'object',
      properties: {
        name: { type: 'string' },
        tags: { type: 'array', items: { $ref: '#/$defs/tag' } },
        mode: { type: 'string' },
      },
      required: ['mode'],
      $defs: { tag: { type: 'string', minLength: 2 } },
    });

    expect(issuesOf(model, { name: 1, tags: ['ok', 'x'], extra: true, more: 1 })).toEqual([
      { code: 'unrecognized_keys', path: [], message: 'Unknown keys: extra, more' },
      {
        code: 'custom',
        path: ['mode'],
        message: 'Instance does not have required property "mode".',
      },
      {
        code: 'custom',
        path: ['name'],
        message: 'Instance type "number" is invalid. Expected "string".',
      },
      { code: 'custom', path: ['tags'], message: 'Items did not match schema.' },
      { code: 'custom', path: ['tags', 1], message: 'String is too short (1 < 2).' },
    ]);
  });

  it('treats members that hold undefined as absent', () => {
    const model = jsonSchemaToZod({
      type: 'object',
      properties: { a: { type: 'string' }, b: { anyOf: [{ type: 'string' }, { type: 'null' }] } },
      required: ['a'],
    });

    expect(model.parse({ a: 'x', b: undefined })).toStrictEqual({ a: 'x' });
    expect(issuesOf(model, { a: undefined })).toMatchObject([{ path: ['a'] }]);
    expect(issuesOf(model, undefined)).toEqual([{ code: 'custom', path: [], message: 'Required' }]);
  });

  it('uses the root default only for an absent value', () => {
    const model = jsonSchemaToZod({ type: 'string', default: 'fallback' });

    expect(model.parse(undefined)).toBe('fallback');
    expect(model.safeParse(null).success).toBe(false);
  });

  it('parses an absent value as the authored default', () => {
    const closed = jsonSchemaToZod({
      type: 'object',
      default: {},
      maxProperties: 0,
      properties: { flag: { type: 'boolean', default: true } },
    });
    const open = jsonSchemaToZod({
      type: 'object',
      default: {},
      properties: { flag: { type: 'boolean', default: true } },
    });

    for (const input of [undefined, {}]) {
      expect(closed.parse(input)).toEqual({});
      expect(open.parse(input)).toEqual({ flag: true });
    }
  });

  it('fills in defaults when parsing but not when encoding', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { page: { type: 'integer', default: 1 }, tag: { type: 'string' } },
      default: {},
    };
    const model = jsonSchemaToZod(schema);
    const object = z.object(jsonSchemaToZodShape(schema));

    for (const codec of [model, object]) {
      expect(z.decode(codec, {})).toStrictEqual({ page: 1 });
      expect(z.encode(codec, {})).toStrictEqual({});
      expect(z.encode(codec, { page: 2 })).toStrictEqual({ page: 2 });
      expect(z.safeEncode(codec, { page: 'x' }).success).toBe(false);
    }

    expect(z.encode(model, undefined)).toBeUndefined();
    expect(z.safeEncode(jsonSchemaToZod({ type: 'string' }), undefined).success).toBe(false);
  });

  it('keeps the holes of a sparse array', () => {
    const input: unknown[] = [1];

    input[2] = 3;

    // SAFETY: the schema accepts arrays only and parsing returns what it accepts.
    const output = jsonSchemaToZod({ type: 'array' }).parse(input) as unknown[];

    expect(output).toStrictEqual(input);
    expect(output).not.toBe(input);
    expect(1 in output).toBe(false);
  });

  it('returns containers the caller does not share, keeping cycles and class instances', () => {
    const model = jsonSchemaToZod({ type: 'object', additionalProperties: true });
    const at = new Date(0);
    const input = { nested: { list: [1] }, at, self: {} };

    input.self = input;

    // SAFETY: the schema accepts any member and parsing returns what it accepts.
    const output = model.parse(input) as typeof input;

    expect(output).toEqual(input);
    expect(output).not.toBe(input);
    expect(output.nested).not.toBe(input.nested);
    expect(output.self).toBe(output);
    expect(output.at).toBe(at);
  });

  it('does not mistake inherited object members for arguments', () => {
    const model = jsonSchemaToZod({
      type: 'object',
      properties: { constructor: { type: 'string' as const } },
    });

    expect(model.safeParse({}).success).toBe(true);
  });
});

describe('read-only output', () => {
  class Money {
    constructor(readonly amount: number) {}
  }

  it.each([new Date(0), new Map([['a', 1]]), new Money(1)])(
    'returns an accepted class instance as it is (%o)',
    instance => {
      expect(jsonSchemaToZod({ readOnly: true }).parse(instance)).toBe(instance);
      expect(Object.isFrozen(instance)).toBe(false);

      const output = jsonSchemaToZod({
        type: 'object',
        properties: { value: { readOnly: true }, page: { type: 'integer', default: 1 } },
        additionalProperties: true,
      }).parse({ value: instance, other: [instance] });

      expect(output).toStrictEqual({ value: instance, other: [instance], page: 1 });
      expect(output).toHaveProperty('value', instance);
    }
  );

  it.each([{}, { withoutDefaults: true }])('freezes containers with options %o', options => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { list: { type: 'array', readOnly: true }, open: { type: 'array' } },
      readOnly: true,
    };
    const input = { list: [1], open: [1] };
    // SAFETY: the schema accepts only objects of this shape.
    const output = jsonSchemaToZod(schema, options).parse(input) as typeof input;
    const property = jsonSchemaToZodShape(schema, options).list?.parse([1]);

    expect(output).toStrictEqual(input);
    expect([output, output.list, output.open, property].map(Object.isFrozen)).toEqual([
      true,
      true,
      false,
      true,
    ]);
    expect(Object.isFrozen(input)).toBe(false);
  });
});

describe('structural edits', () => {
  it('parses an edited object as the native object of its property models', () => {
    const model = objectModel(
      jsonSchemaToZod({
        type: 'object',
        properties: { count: { type: 'integer', minimum: 1 } },
        required: ['count'],
        additionalProperties: { type: 'string' },
      })
    );
    const edited = model.partial().describe('Edited');

    expect(edited.parse({ note: 'x' })).toEqual({ note: 'x' });
    expect(edited.safeParse({ count: 0 }).success).toBe(false);
    expect(edited.safeParse({ note: 1 }).success).toBe(false);
    expect(getJsonSchemaSource(edited)).toBeUndefined();
    expect(getJsonSchemaSource(model)).toBeDefined();
  });

  it('rejects an edit that would lose a required name without a declared property', () => {
    const model = objectModel(
      jsonSchemaToZod({
        type: 'object',
        properties: { a: { type: 'string' } },
        required: ['b'],
        additionalProperties: true,
      })
    );

    expect(() => model.partial()).toThrow('convert it again');
  });

  it('ignores a malformed required keyword', () => {
    const malformed: JsonSchema = JSON.parse(
      '{ "type": "object", "properties": { "a": { "type": "string" } }, "required": true }'
    );
    const model = objectModel(jsonSchemaToZod(malformed));

    expect(model.extend({ b: z.string() }).safeParse({ b: 'x' }).success).toBe(true);
  });
});

describe('raw shapes', () => {
  const render = (schema: JsonSchema) =>
    z.toJSONSchema(z.object(jsonSchemaToZodShape(schema)), { io: 'input' });

  it('keeps optional, defaulted, and required properties apart', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        id: { type: 'string', default: 'generated' },
        page: { type: 'integer', default: 1, description: 'Page' },
        note: { type: 'string', description: 'Note' },
        tag: { type: 'string' },
      },
      required: ['id'],
    };
    const object = z.object(jsonSchemaToZodShape(schema));

    expect(object.parse({ id: 'a' })).toEqual({ id: 'a', page: 1 });
    expect(object.safeParse({}).success).toBe(false);
    expect(object.shape.page?.description).toBe('Page');
    expect(object.shape.note?.description).toBe('Note');
    expect(render(schema)).toMatchObject({
      properties: { page: { type: 'integer', default: 1 }, note: { type: 'string' } },
      required: ['id'],
    });
  });

  it('exports each property with its references inlined', () => {
    const $defs = {
      name: { type: 'string', minLength: 2 },
      open: true,
    } satisfies Record<string, JsonSchema>;

    expect(
      render({
        type: 'object',
        properties: {
          plain: { $ref: '#/$defs/name' },
          described: { $ref: '#/$defs/name', description: 'Name' },
          list: { type: 'array', items: [{ $ref: '#/$defs/name' }, { $ref: '#/$defs/open' }] },
        },
        $defs,
      }).properties
    ).toEqual({
      plain: $defs.name,
      described: { type: 'string', minLength: 2, description: 'Name' },
      list: { type: 'array', prefixItems: [$defs.name, {}] },
    });
  });

  it('ignores keywords beside a reference in declared Draft 7', () => {
    expect(
      render({
        $schema: 'http://json-schema.org/draft-07/schema#',
        type: 'object',
        properties: { value: { $ref: '#/$defs/name', maxLength: 1 } },
        $defs: { name: { type: 'string' } },
      }).properties
    ).toEqual({ value: { type: 'string' } });
  });

  it.each([{}, { $schema: 'http://json-schema.org/draft-07/schema#' }])(
    'refuses to export a recursive property but still validates it (%j)',
    dialect => {
      const schema: JsonSchema = {
        ...dialect,
        type: 'object',
        properties: { tree: { $ref: '#/$defs/node' } },
        $defs: { node: { type: 'object', properties: { next: { $ref: '#/$defs/node' } } } },
      };
      const object = z.object(jsonSchemaToZodShape(schema));

      expect(object.safeParse({ tree: { next: { next: {} } } }).success).toBe(true);
      expect(object.safeParse({ tree: { next: 1 } }).success).toBe(false);
      expect(() => render(schema)).toThrow('Cannot export a recursive JSON Schema property');
      expect(z.toJSONSchema(jsonSchemaToZod(schema))).toMatchObject({ $defs: schema.$defs });
    }
  );

  it('models nothing from the keywords beside a declared Draft 7 reference', () => {
    const schema: JsonSchema = {
      $schema: 'http://json-schema.org/draft-07/schema#',
      type: 'object',
      properties: { loop: { $ref: '#/definitions/loop' } },
      $ref: '#/definitions/text',
      definitions: { loop: { $ref: '#/definitions/loop' }, text: { type: 'string' } },
    };

    expect(jsonSchemaToZod(schema).safeParse('text').success).toBe(true);
    expect(jsonSchemaToZod(schema).safeParse({}).success).toBe(false);
    expect(jsonSchemaToZodShape(schema)).toEqual({});
  });
  it('treats an empty Draft 7 reference as the document itself', () => {
    const schema: JsonSchema = {
      $schema: 'http://json-schema.org/draft-07/schema#',
      type: 'object',
      properties: { self: { $ref: '' } },
    };

    expect(() => render(schema)).toThrow('Cannot export a recursive JSON Schema property');
  });

  it('refuses to export a property whose references expand without bound', () => {
    const $defs = Object.fromEntries(
      Array.from({ length: 18 }, (_, index): [string, JsonSchema] => {
        const half = { $ref: `#/$defs/n${index - 1}` };

        return [
          `n${index}`,
          index === 0
            ? { type: 'string' }
            : { type: 'object', properties: { left: half, right: half } },
        ];
      })
    );

    expect(() =>
      render({ type: 'object', properties: { value: { $ref: '#/$defs/n17' } }, $defs })
    ).toThrow('JSON Schema property export exceeds expansion limit.');
  });
});

it('names a numeric key as a string and an array item by its index', () => {
  const model = jsonSchemaToZod({
    type: 'object',
    properties: {
      byId: { type: 'object', properties: { '0': { type: 'string' } } },
      list: { type: 'array', items: { type: 'string' } },
    },
  });
  const { error } = model.safeParse({ byId: { '0': 1 }, list: ['x', 1] });
  const paths = error?.issues.map(({ path }) => path);

  expect(paths).toContainEqual(['byId', '0']);
  expect(paths).toContainEqual(['list', 1]);
});

describe('property schemas of a raw shape', () => {
  /** Older Zod does not tell a schema which dialect it is exported to. */
  const knowsTarget = z.string()._zod.processJSONSchema !== undefined;
  const readers = [
    { target: 'draft-2020-12', reader: new Ajv2020({ strict: false }), exact: true },
    { target: 'draft-7', reader: new Ajv({ strict: false }), exact: knowsTarget },
  ] as const;
  const modern = { $schema: 'https://json-schema.org/draft/2020-12/schema' };
  const textItem = { type: 'string' } as const;
  const integer = { type: 'integer' } as const;
  const list: JsonSchema = { prefixItems: [true, integer] };
  const cases: ReadonlyArray<{
    name: string;
    dialect?: { $schema: string };
    tuple: JsonSchema;
    accepted: unknown[];
    rejected?: unknown[];
    positional?: unknown[];
    /** Draft 7 cannot count the items that `contains` matches. */
    counted?: unknown[];
  }> = [
    {
      name: 'a closed Draft 7 tuple',
      tuple: { type: 'array', items: [{ type: 'string' }], additionalItems: false },
      accepted: [[], ['x']],
      rejected: [[1], ['x', 'y']],
    },
    {
      name: 'a Draft 7 tuple with a typed rest',
      tuple: { type: 'array', items: [{ type: 'string' }], additionalItems: { type: 'integer' } },
      accepted: [['x'], ['x', 1, 2]],
      positional: [[1], ['x', 'y']],
    },
    {
      name: 'an open Draft 7 tuple',
      tuple: { type: 'array', items: [{ type: 'string' }] },
      accepted: [['x', 1, null]],
      positional: [[1]],
    },
    {
      name: 'an empty Draft 7 tuple with a typed rest',
      tuple: { type: 'array', items: [], additionalItems: { type: 'integer' } },
      accepted: [[], [1]],
      rejected: [['x']],
    },
    {
      name: 'a nested, referenced Draft 7 tuple',
      tuple: { type: 'array', items: [{ $ref: '#/$defs/pair' }], additionalItems: false },
      accepted: [[['x', 1]]],
      rejected: [[['x', 1, 2]]],
      positional: [[['x', 'y']]],
    },
    {
      name: 'a closed Draft 2020-12 tuple',
      dialect: modern,
      tuple: { type: 'array', prefixItems: [{ type: 'string' }], items: false },
      accepted: [[], ['x']],
      rejected: [[1], ['x', 'y']],
    },
    {
      name: 'an open Draft 2020-12 tuple with inactive additionalItems',
      dialect: modern,
      tuple: { type: 'array', prefixItems: [textItem], additionalItems: false },
      accepted: [[], ['x', 1]],
      positional: [[1]],
    },
    {
      name: 'a tuple closed by unevaluatedItems',
      dialect: modern,
      tuple: { type: 'array', prefixItems: [textItem], unevaluatedItems: false },
      accepted: [[], ['x']],
      rejected: [['x', 'y'], [1]],
    },
    {
      name: 'a closed tail beside a length assertion in allOf',
      dialect: modern,
      tuple: {
        type: 'array',
        prefixItems: [textItem],
        allOf: [{ minItems: 1 }],
        unevaluatedItems: false,
      },
      accepted: [['x']],
      rejected: [[], ['x', 1]],
    },
    {
      name: 'a zero minimum for contains',
      dialect: modern,
      tuple: { type: 'array', contains: integer, minContains: 0 },
      accepted: [[], ['x'], [1]],
    },
    {
      name: 'a zero minimum with a positive maximum for contains',
      dialect: modern,
      tuple: { type: 'array', contains: integer, minContains: 0, maxContains: 1 },
      accepted: [[], ['x'], [1], [1, 'x']],
      counted: [[1, 1]],
    },
    {
      name: 'a zero minimum and maximum for contains',
      dialect: modern,
      tuple: { contains: integer, minContains: 0, maxContains: 0 },
      accepted: [[], ['x'], 'x'],
      rejected: [[1]],
    },
    {
      name: 'a tuple with a typed unevaluated tail',
      dialect: modern,
      tuple: { type: 'array', prefixItems: [textItem], unevaluatedItems: integer },
      accepted: [['x', 1]],
      positional: [['x', 'y'], [1]],
    },
    {
      name: 'unevaluatedItems without a prefix',
      dialect: modern,
      tuple: { type: 'array', unevaluatedItems: integer },
      accepted: [[], [1]],
      rejected: [['x']],
    },
    {
      name: 'an explicit items schema even when contains matches tail values',
      dialect: modern,
      tuple: {
        type: 'array',
        prefixItems: [textItem],
        items: integer,
        contains: textItem,
        unevaluatedItems: false,
      },
      accepted: [['x', 1]],
      positional: [['x', 'y']],
    },
    {
      name: 'a closed heterogeneous tuple',
      tuple: { type: 'array', items: [textItem, integer], additionalItems: false, maxItems: 4 },
      accepted: [[], ['x'], ['x', 1]],
      rejected: [['x', 1, 2]],
      positional: [[1, 'x']],
    },
    {
      name: 'a uniform tuple with a stricter length limit',
      tuple: { type: 'array', items: [textItem, textItem], additionalItems: false, maxItems: 1 },
      accepted: [['x']],
      rejected: [[1], ['x', 'y']],
    },
    {
      name: 'a uniform typed tail',
      tuple: { type: 'array', items: [textItem], additionalItems: textItem },
      accepted: [['x', 'y']],
      rejected: [[1], ['x', 1]],
    },
    {
      name: 'Draft 7 contains without inactive count limits',
      tuple: { type: 'array', contains: textItem, minContains: 0, maxContains: 0 },
      accepted: [['x']],
      rejected: [[], [1]],
    },
    {
      name: 'a Draft 7 object with inactive dependentSchemas',
      tuple: { type: 'object', dependentSchemas: { a: false } },
      accepted: [{ a: true }],
    },
    {
      name: 'only active Draft 7 tuple keywords',
      tuple: { type: 'array', prefixItems: [integer], unevaluatedItems: false },
      accepted: [['x', 1]],
    },
    ...[
      { contains: integer },
      { allOf: [list] },
      { allOf: [{ anyOf: [{ if: true, then: list }] }] },
      { anyOf: [list] },
      { oneOf: [list] },
      { if: true, then: list },
      { if: false, else: list },
      { $ref: '#/$defs/list' },
    ].map(sibling => ({
      name: `a prefix with items evaluated by ${JSON.stringify(sibling)}`,
      dialect: modern,
      tuple: {
        type: 'array' as const,
        prefixItems: [textItem],
        unevaluatedItems: false,
        ...sibling,
      },
      accepted: [['x', 1]],
      positional: [[1]],
    })),
  ];

  describe.each(readers)('exported to $target', ({ target, reader, exact }) => {
    it.each(cases)('states $name', testCase => {
      const { dialect, tuple, accepted, rejected = [], positional = [], counted = [] } = testCase;
      const object = z.object(
        jsonSchemaToZodShape({
          ...dialect,
          type: 'object',
          properties: { value: tuple },
          required: ['value'],
          $defs: {
            list,
            pair: {
              type: 'array',
              items: [{ type: 'string' }, { type: 'integer' }],
              additionalItems: false,
            },
          },
        })
      );
      const validate = reader.compile(z.toJSONSchema(object, { target, io: 'input' }));

      for (const value of accepted) {
        expect(object.safeParse({ value }).success).toBe(true);
        expect(validate({ value }), JSON.stringify(value)).toBe(true);
      }

      for (const value of [...rejected, ...positional, ...counted])
        expect(object.safeParse({ value }).success).toBe(false);

      const enforced = [
        ...rejected,
        ...(exact ? positional : []),
        ...(target === 'draft-2020-12' ? counted : []),
      ];

      for (const value of enforced) expect(validate({ value }), JSON.stringify(value)).toBe(false);
    });
  });

  it('keeps the source of a property that may be omitted', () => {
    const value = { type: 'string', minLength: 2, description: 'Name' } as const;
    const shape = jsonSchemaToZodShape({ type: 'object', properties: { value, any: true } });

    expect(getJsonSchemaSource(shape.value)).toEqual(value);
    expect(getJsonSchemaSource(shape.any)).toBe(true);
    expect(getJsonSchemaSource(shape.value.describe('Edited'))).toEqual({
      ...value,
      description: 'Edited',
    });
    expect(getJsonSchemaSource(shape.value.refine(() => true))).toBeUndefined();
    expect(getJsonSchemaSource(z.string().optional())).toBeUndefined();
  });

  it('keeps the authored keywords in the source of the property', () => {
    const tuple: JsonSchema = {
      type: 'array',
      items: [textItem],
      additionalItems: false,
      minContains: 0,
      default: [],
    };
    const { value } = jsonSchemaToZodShape({
      type: 'object',
      properties: { value: tuple },
    });

    expect(getJsonSchemaSource(value)).toEqual(tuple);
  });

  // Ajv does not count the items that `contains` matches as evaluated.
  it.each<JsonSchemaObject>([
    { contains: integer, minContains: 0 },
    { allOf: [{ contains: integer, minContains: 0 }] },
  ])('exempts the items %j matches from a closed tail', matcher => {
    const value: JsonSchema = { type: 'array', ...matcher, unevaluatedItems: false };
    const object = z.object(
      jsonSchemaToZodShape({ ...modern, type: 'object', properties: { value } })
    );
    // SAFETY: Zod exports the declaration of the property, which is a JSON Schema.
    const exported = z.toJSONSchema(object, { io: 'input' }) as JsonSchema;
    const validate = createJsonSchemaValidator(exported);
    const draft7 = new Ajv({ strict: false }).compile(
      z.toJSONSchema(object, { target: 'draft-7', io: 'input' })
    );

    for (const accepted of [[], [1], [1, 2]]) {
      expect(object.safeParse({ value: accepted }).success).toBe(true);
      expect(validate({ value: accepted }).valid).toBe(true);
      expect(draft7({ value: accepted })).toBe(true);
    }

    for (const rejected of [['x'], [1, 'x']]) {
      expect(object.safeParse({ value: rejected }).success).toBe(false);
      expect(validate({ value: rejected }).valid).toBe(false);
    }
  });

  it('exports a described tuple property with its new description', () => {
    const shape = jsonSchemaToZodShape({
      type: 'object',
      properties: { value: { type: 'array', items: [{ type: 'string' }], default: ['x'] } },
    });

    expect(
      z.toJSONSchema(z.object({ value: shape.value?.describe('Pair') ?? z.never() })).properties
    ).toEqual({
      value: {
        type: 'array',
        prefixItems: [{ type: 'string' }],
        default: ['x'],
        description: 'Pair',
      },
    });
  });
});
