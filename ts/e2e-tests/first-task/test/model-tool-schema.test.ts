import { describe, expect, test } from 'bun:test';
import type { Wire } from '../src/config';
import { sanitizeToolSchema } from '../src/model/tool-schema';
import { parseArguments, UNPARSED_ARGUMENTS_KEY } from '../src/model/wire';

const WIRES: ReadonlyArray<Wire> = [
  'anthropic-messages',
  'openai-responses',
  'openai-chat-completions',
  'gemini-generate-content',
];

/** The constructs a Composio tool schema is known to contain. */
const composioLike = {
  $schema: 'http://json-schema.org/draft-07/schema#',
  type: 'object',
  title: 'SearchRequest',
  additionalProperties: false,
  properties: {
    queries: {
      type: 'array',
      minItems: 1,
      items: { $ref: '#/$defs/Query' },
    },
    session_id: { type: ['string', 'null'], default: null, examples: ['abc'] },
    mode: { oneOf: [{ const: 'fast' }, { const: 'deep' }] },
    limit: { type: 'integer', exclusiveMinimum: 0, enum: [1, 5, 10] },
  },
  required: ['queries'],
  $defs: {
    Query: {
      type: 'object',
      properties: { use_case: { type: 'string', minLength: 1 } },
      required: ['use_case'],
      additionalProperties: false,
    },
  },
};

describe('sanitizeToolSchema', () => {
  test.each(WIRES)('%s: the root is always an object schema', wire => {
    expect(sanitizeToolSchema(wire, {})).toEqual({ type: 'object', properties: {} });
    expect(sanitizeToolSchema(wire, { type: 'string' }).type).toBe('object');
  });

  test.each(['anthropic-messages', 'openai-responses', 'openai-chat-completions'] as const)(
    '%s: a JSON Schema passes through untouched below the root',
    wire => {
      expect(sanitizeToolSchema(wire, composioLike)).toEqual(composioLike);
    }
  );

  test('anthropic and openai lose only the root combinators they reject', () => {
    const rooted = { ...composioLike, anyOf: [{ required: ['queries'] }], enum: ['x'], not: {} };
    expect(Object.keys(sanitizeToolSchema('anthropic-messages', rooted))).toEqual(
      expect.arrayContaining(['enum', 'not'])
    );
    expect(sanitizeToolSchema('anthropic-messages', rooted).anyOf).toBeUndefined();
    const openai = sanitizeToolSchema('openai-responses', rooted);
    expect([openai.anyOf, openai.enum, openai.not]).toEqual([undefined, undefined, undefined]);
    expect(openai.properties).toEqual(composioLike.properties);
  });

  test('gemini gets its OpenAPI subset: references inlined, unknown keywords dropped', () => {
    expect(sanitizeToolSchema('gemini-generate-content', composioLike)).toEqual({
      type: 'object',
      title: 'SearchRequest',
      properties: {
        queries: {
          type: 'array',
          minItems: 1,
          items: {
            type: 'object',
            properties: { use_case: { type: 'string', minLength: 1 } },
            required: ['use_case'],
          },
        },
        session_id: { type: 'string', nullable: true, default: null },
        mode: { anyOf: [{ enum: ['fast'] }, { enum: ['deep'] }] },
        limit: { type: 'integer' },
      },
      required: ['queries'],
    });
  });

  test('gemini: a property that is named like a keyword is still a property', () => {
    const schema = {
      type: 'object',
      properties: { $ref: { type: 'string' }, const: { type: 'string' } },
    };
    expect(sanitizeToolSchema('gemini-generate-content', schema).properties).toEqual(
      schema.properties
    );
  });

  test('gemini: a reference cycle ends instead of recursing forever', () => {
    const cyclic = {
      type: 'object',
      properties: { node: { $ref: '#/$defs/Node' } },
      $defs: { Node: { type: 'object', properties: { next: { $ref: '#/$defs/Node' } } } },
    };
    expect(() => sanitizeToolSchema('gemini-generate-content', cyclic)).not.toThrow();
  });
});

describe('parseArguments', () => {
  test('a JSON object is the arguments', () => {
    expect(parseArguments('{"rank":1}')).toEqual({ rank: 1 });
  });

  test('no arguments is an empty object', () => {
    expect(parseArguments('')).toEqual({});
  });

  test.each(['{"rank":', '[1,2]', '"text"'])(
    '%j reaches the tool verbatim, not as a guess',
    raw => {
      expect(parseArguments(raw)).toEqual({ [UNPARSED_ARGUMENTS_KEY]: raw });
    }
  );
});
