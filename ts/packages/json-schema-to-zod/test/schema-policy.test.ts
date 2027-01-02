import boundaries from '../../../../test/fixtures/json-schema/boundary-cases.json';
import { describe, expect, it } from 'vitest';
import { format } from '@cfworker/json-schema';

import {
  prepareJsonSchemaObjectPolicy,
  schemaChildPosition,
  type SchemaPosition,
} from '../src/schema-policy';
import { jsonSchemaFormats, withJsonSchemaFormats } from '../src/formats';
import { loadObjectCases, loadStrictCases } from './fixtures/corpus';

describe('schema position classification', () => {
  it.each([
    ['schema-map', 'default', {}, 'schema'],
    ['schema-array', '0', false, 'schema'],
    ['dependencies-map', 'flag', ['value'], 'value'],
    ['dependencies-map', 'flag', {}, 'schema'],
    ['value', '$ref', {}, 'value'],
    ['schema', 'properties', {}, 'schema-map'],
    ['schema', 'prefixItems', [], 'schema-array'],
    ['schema', 'items', [], 'schema-array'],
    ['schema', 'items', {}, 'schema'],
    ['schema', 'dependencies', {}, 'dependencies-map'],
    ['schema', 'examples', [], 'value'],
  ] as const)('classifies %s.%s', (position, key, value, expected) => {
    expect(schemaChildPosition(position as SchemaPosition, key, value)).toBe(expected);
  });
});

describe('effective schema normalization', () => {
  it.each(['text', null])('rejects a non-schema document %j', document => {
    expect(() => prepareJsonSchemaObjectPolicy(document)).toThrow(
      expect.objectContaining({
        code: 'invalid-keyword',
        message: expect.stringContaining('object or a boolean'),
      })
    );
  });

  it.each([...loadObjectCases(), ...loadStrictCases()])(
    'normalizes $id without mutation and is idempotent',
    testCase => {
      const { schema } = testCase;

      if ('constructionError' in testCase && testCase.constructionError) {
        expect(() => prepareJsonSchemaObjectPolicy(schema)).toThrow(
          {
            'unresolved-reference': /Unresolved JSON Schema reference/,
            'nonproductive-reference-cycle':
              /Unsupported JSON Schema reference cycle without input progress/,
            'invalid-keyword': /Invalid JSON Schema required: expected /,
            'invalid-schema-map': /Invalid JSON Schema properties: expected an object/,
          }[testCase.constructionError]
        );
        return;
      }

      const original = structuredClone(schema);
      const prepared = prepareJsonSchemaObjectPolicy(schema);

      expect(schema).toEqual(original);
      expect(prepareJsonSchemaObjectPolicy(prepared)).toEqual(prepared);
    }
  );

  it('keeps literal keyword-shaped data and keyword-shaped property names distinct', () => {
    const literal = { $ref: '#/missing', properties: { nested: { type: 'string' } } };
    const source = {
      type: 'object',
      properties: {
        default: { type: 'object', properties: { value: { type: 'string' } }, default: literal },
      },
      const: literal,
    };
    const prepared = prepareJsonSchemaObjectPolicy(source);

    expect(prepared.const).toEqual(literal);
    expect(prepared.properties.default.default).toEqual(literal);
    expect(prepared.properties.default).toHaveProperty('additionalProperties', false);
  });

  it('preserves prototype-shaped property names as data', () => {
    const source = JSON.parse('{"type":"object","properties":{"__proto__":{"type":"string"}}}');
    const prepared = prepareJsonSchemaObjectPolicy(source);

    expect(Object.hasOwn(prepared.properties, '__proto__')).toBe(true);
    expect(Object.getPrototypeOf(prepared)).toBe(Object.prototype);
  });

  it('keeps references into a nullable schema valid after lowering the extension', () => {
    const source = {
      type: 'object',
      properties: {
        payload: { type: 'object', nullable: true, properties: { value: { type: 'integer' } } },
        direct: { $ref: '#/properties/payload/properties/value' },
      },
    };
    const prepared = prepareJsonSchemaObjectPolicy(source);

    expect(prepared.properties.direct.$ref).toBe('#/properties/payload/anyOf/0/properties/value');
    expect(prepareJsonSchemaObjectPolicy(prepared)).toEqual(prepared);
  });

  it('keeps percent-escaped references into a nullable schema valid', () => {
    const source = {
      type: 'object',
      properties: {
        n: { type: 'object', nullable: true, properties: { 'a%b': { type: 'integer' } } },
        direct: { $ref: '#/properties/n/properties/a%25b' },
      },
    };
    const prepared = prepareJsonSchemaObjectPolicy(source);

    expect(prepared.properties.direct.$ref).toBe('#/properties/n/anyOf/0/properties/a%25b');
    expect(prepareJsonSchemaObjectPolicy(prepared)).toEqual(prepared);
  });

  it('rejects cyclic input data and bounded normalization overflow', () => {
    const cyclic: Record<string, unknown> = { type: 'object' };

    cyclic.default = cyclic;
    expect(() => prepareJsonSchemaObjectPolicy(cyclic)).toThrow('acyclic JSON data');
    expect(() =>
      prepareJsonSchemaObjectPolicy({ examples: Array.from({ length: 100_001 }, () => 1) })
    ).toThrow('100000 visits');
  });
});

describe('deterministic format assertions', () => {
  it.each([
    ['email', '"a b"@example.com', true],
    ['email', 'invalid', false],
    ['email', 'alice@[127.0.0.1]', true],
    ['email', 'alice@[127.00.0.1]', false],
    ['email', 'alice@[IPv6:::1]', true],
    ['ip', '127.0.0.1', true],
    ['ip', '::1', true],
    ['ip', 'invalid', false],
    ['ipv4', '127.00.0.1', false],
    ['ipv6', '::ffff:192.0.2.1', true],
    ['ipv6', '::ffff:192.00.2.1', false],
    ['ipv6', 'fe80::1%eth0', false],
    ['uri', 'https://example.com', true],
    ['uri', ' https://example.com', false],
    ['uuid', '123e4567-e89b-12d3-c456-426614174000', true],
    ['date-time', '2024-01-01T10:00:00Z', true],
    ['date-time', '2024-01-01 10:00:00Z', false],
    ['time', '23:59:60Z', true],
    ['time', '23:58:60Z', false],
    ['date', '0000-02-29', true],
    ['date', '1900-02-29', false],
    ['duration', 'P1Y2M3DT4H5M6S', true],
    ['duration', 'P1W2D', false],
  ] as const)('asserts %s on %s', (name, value, accepted) => {
    expect(jsonSchemaFormats[name](value)).toBe(accepted);
  });

  it('restores interpreter format hooks when validation throws', () => {
    const previous = format.uri;

    expect(() =>
      withJsonSchemaFormats(() => {
        throw new Error('failed');
      })
    ).toThrow('failed');
    expect(format.uri).toBe(previous);
  });

  it('restores an absent format hook without retaining global state', () => {
    const previous = format.time;

    delete format.time;

    try {
      withJsonSchemaFormats(() => expect(format.time('10:00:00Z')).toBe(true));
      expect(format.time).toBeUndefined();
    } finally {
      format.time = previous;
    }
  });
});

it('bounds schema nodes, data and cumulative pattern translation', () => {
  const { levels, patternCharacters } = boundaries.limits;

  type Nested = true | { not: Nested };
  let schema: Nested = true;

  for (let n = 1; n < levels; n++) schema = { not: schema };

  expect(() => prepareJsonSchemaObjectPolicy(schema)).not.toThrow();
  expect(() => prepareJsonSchemaObjectPolicy({ not: schema })).toThrow(/node depth/);
  expect(() => prepareJsonSchemaObjectPolicy({ default: schema })).toThrow(/node depth/);
  const allOf = Array.from({ length: patternCharacters / 1024 + 1 }, () => ({
    pattern: 'a'.repeat(1024),
  }));

  expect(() => prepareJsonSchemaObjectPolicy({ allOf })).toThrow(/pattern budget/);
  expect(() => prepareJsonSchemaObjectPolicy({ $defs: { child: { $id: '#' } } })).toThrow(
    /Ambiguous/
  );
});
