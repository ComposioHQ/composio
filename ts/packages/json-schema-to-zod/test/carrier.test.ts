import { describe, expect, it } from 'vitest';
import * as z from 'zod/v4';

import { getJsonSchemaSource, jsonSchemaToZod, jsonSchemaToZodShape } from '../src/index';
import type { JsonSchema } from '../src/types';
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
      list: { type: 'array', items: [$defs.name, {}] },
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

  it('refuses to export a recursive property but still validates it', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { tree: { $ref: '#/$defs/node' } },
      $defs: { node: { type: 'object', properties: { next: { $ref: '#/$defs/node' } } } },
    };
    const object = z.object(jsonSchemaToZodShape(schema));

    expect(object.safeParse({ tree: { next: { next: {} } } }).success).toBe(true);
    expect(object.safeParse({ tree: { next: 1 } }).success).toBe(false);
    expect(() => render(schema)).toThrow('Cannot export a recursive JSON Schema property');
    expect(z.toJSONSchema(jsonSchemaToZod(schema))).toMatchObject({ $defs: schema.$defs });
  });
});
