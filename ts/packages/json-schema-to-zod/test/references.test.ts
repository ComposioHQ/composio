import type { JsonSchema } from '../src/types';
import { describe, expect, it } from 'vitest';
import {
  assertFiniteJsonSchemaReferences,
  assertJsonSchemaReferences,
  createJsonSchemaReferenceResolver,
} from '../src/schema-policy';
import { jsonSchemaToZod } from '../src/index';

const productive = { type: 'object' as const, properties: { next: { $ref: '#' } } };

describe('registered reference resolution', () => {
  it('resolves pointers, resource identifiers and anchors in their authored scopes', () => {
    const leaf = { $id: 'leaf.json', $anchor: 'leaf', type: 'integer' };
    const source = {
      $id: 'https://example.com/root.json',
      $defs: { leaf },
      properties: { value: { $ref: 'leaf.json#leaf' } },
    };
    const resolver = createJsonSchemaReferenceResolver(source);

    expect(resolver.resolve(source, '#/$defs/leaf')).toBe(leaf);
    expect(resolver.resolve(source, 'leaf.json#leaf')).toBe(leaf);
    expect(resolver.resolve(leaf, '#leaf')).toBe(leaf);
    expect(resolver.reference(leaf, '#leaf')).toBe('https://example.com/leaf.json#leaf');
    expect(resolver.resolve(source, '')).toBe(source);
  });
  it.each([
    ['http://json-schema.org/draft-07/schema#', { prefixItems: [{ $id: 'leaf.json' }] }],
    ['https://json-schema.org/draft/2020-12/schema', { additionalItems: { $id: 'leaf.json' } }],
  ])('skips resource identifiers in inactive vocabulary under %s', ($schema, inactive) => {
    const leaf = { $id: 'leaf.json', type: 'string' as const };
    const source = {
      $schema,
      $id: 'https://example.com/root.json',
      $defs: { leaf },
      ...inactive,
    };

    expect(createJsonSchemaReferenceResolver(source).resolve(source, 'leaf.json')).toBe(leaf);
  });

  it('ignores a malformed dependency annotation in Draft 7', () => {
    const source = {
      $schema: 'http://json-schema.org/draft-07/schema#',
      type: 'object',
      dependentSchemas: 'annotation',
    } as unknown as JsonSchema;

    expect(jsonSchemaToZod(source).safeParse({}).success).toBe(true);
  });

  it('preserves encoded pointer and anchor names', () => {
    const target = { $anchor: 'λ', type: 'string' };
    const source = { $defs: { 'a/~': target } };
    const resolver = createJsonSchemaReferenceResolver(source);

    expect(resolver.resolve(source, '#/$defs/a~1~0')).toBe(target);
    expect(resolver.resolve(source, '#%CE%BB')).toBe(target);
    expect(resolver.resolve(source, '#%invalid')).toBeUndefined();
  });
  it('rejects ambiguous resources rather than shadowing a registered root', () => {
    const source = {
      $id: 'https://example.com/tool',
      x: { $id: 'https://example.com/tool', type: 'string' },
    };

    expect(() => createJsonSchemaReferenceResolver(source).resolve(source, '#')).toThrow(
      'Ambiguous JSON Schema resource'
    );
  });
  it('does not register schema-shaped annotation data or unknown arrays', () => {
    const source = {
      default: { $id: 'https://example.com/data' },
      x: [{ $id: 'https://example.com/array' }],
    };
    const resolver = createJsonSchemaReferenceResolver(source);

    expect(resolver.resolve(source, 'https://example.com/data')).toBeUndefined();
    expect(resolver.resolve(source, 'https://example.com/array')).toBeUndefined();
  });
});

describe('reference graph contracts', () => {
  it('permits productive input recursion and rejects it for finite-only transports', () => {
    expect(() => assertJsonSchemaReferences(productive)).not.toThrow();
    expect(() => assertFiniteJsonSchemaReferences(productive)).toThrow(
      'Unsupported recursive JSON Schema reference in a finite schema declaration.'
    );
    const model = jsonSchemaToZod(productive);

    expect(model.safeParse({ next: { next: {} } }).success).toBe(true);
    expect(model.safeParse({ next: { next: 1 } }).success).toBe(false);
  });
  it('does not evaluate unused definitions while checking reachable cycles', () => {
    const schema = { type: 'integer', $defs: { unused: { $ref: '#/$defs/unused' } } };

    expect(() => assertJsonSchemaReferences(schema)).not.toThrow();
    expect(() => assertFiniteJsonSchemaReferences(schema)).not.toThrow();
  });
  it.each([
    ['http://json-schema.org/draft-07/schema#', 'https://json-schema.org/draft/2020-12/schema'],
    ['https://json-schema.org/draft/2020-12/schema', 'http://json-schema.org/draft-07/schema#'],
  ])('keeps dependency maps in unused definitions inert under %s', ($schema, nestedDialect) => {
    const schema = {
      $schema,
      type: 'string',
      $defs: { unused: { $schema: nestedDialect, dependentSchemas: [], default: {} } },
    } as unknown as JsonSchema;
    const model = jsonSchemaToZod(schema);

    expect(model.safeParse('value').success).toBe(true);
    expect(model.safeParse(1).success).toBe(false);
  });
  it.each([
    { $ref: '#' },
    {
      $defs: { cycle: { anyOf: [{ $ref: '#/$defs/cycle' }, { type: 'string' }] } },
      $ref: '#/$defs/cycle',
    },
  ])('rejects evaluated zero-progress cycles', schema => {
    expect(() => assertJsonSchemaReferences(schema)).toThrow(
      'Unsupported JSON Schema reference cycle without input progress.'
    );
  });
  it('rejects unresolved references before a validator is constructed', () => {
    expect(() =>
      assertJsonSchemaReferences({ properties: { value: { $ref: '#/$defs/missing' } } })
    ).toThrow('Unresolved JSON Schema reference');
  });
});

import { parseSchema } from '../src/parsers/parse-schema';
import { propertyPresenceSchema } from '../src/parsers/parse-ref';

it('materializes a standalone parser reference with its own root scope', () => {
  const source: JsonSchema = { $ref: '#/$defs/Value', $defs: { Value: { type: 'string' } } };
  const model = parseSchema(source, { path: [], seen: new Map() });

  expect(model.parse('value')).toBe('value');
  expect(model.safeParse(1).success).toBe(false);
});
it('inherits a standalone referring property default through a reference chain', () => {
  const source: JsonSchema = {
    $ref: '#/$defs/A',
    $defs: { A: { $ref: '#/$defs/B' }, B: { type: 'integer', default: 3 } },
  };

  expect(propertyPresenceSchema(source, { path: [], seen: new Map() })).toMatchObject({
    default: 3,
  });
});
