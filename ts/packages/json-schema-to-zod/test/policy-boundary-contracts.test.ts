import { describe, expect, it } from 'vitest';
import {
  assertFiniteJsonSchemaReferences,
  assertJsonSchemaReferences,
  createJsonSchemaReferenceResolver,
  prepareJsonSchemaObjectPolicy,
} from '../src/schema-policy';
import { createJsonSchemaValidator } from '../src/validation';
import type { JsonSchema } from '../src/types';

describe('schema normalization boundaries', () => {
  it('normalizes empty local references without rejecting productive child recursion', () => {
    const source = { type: 'object', properties: { next: { $ref: '' } } };

    expect(prepareJsonSchemaObjectPolicy(source).properties.next.$ref).toBe('#');
    expect(() => assertFiniteJsonSchemaReferences(source)).toThrow('finite schema declaration');
  });

  it.each([0, -1, '2', false])('rejects invalid authored multipleOf %j', multipleOf => {
    expect(() => prepareJsonSchemaObjectPolicy({ type: 'number', multipleOf })).toThrow(
      'expected a positive number'
    );
  });

  it('treats an empty enum as an unsatisfiable assertion', () => {
    const source = { type: 'string' as const, enum: [] };
    const prepared = prepareJsonSchemaObjectPolicy(source);

    expect(prepared).toEqual({ type: 'string', not: {} });
    expect(createJsonSchemaValidator(source)('anything').valid).toBe(false);
    expect(source.enum).toEqual([]);
  });

  it('applies min/max aliases to each declared type without replacing an explicit bound', () => {
    const source = { type: ['string', 'number', 'array', 'null'], min: 2, max: 4, minimum: 1 };

    expect(prepareJsonSchemaObjectPolicy(source)).toMatchObject({
      minimum: 1,
      maximum: 4,
      minLength: 2,
      maxLength: 4,
      minItems: 2,
      maxItems: 4,
    });
  });

  it('narrows only numeric int64 type members and leaves unrelated format annotations intact', () => {
    expect(
      prepareJsonSchemaObjectPolicy({ type: ['number', 'null'], format: 'int64' }).type
    ).toEqual(['integer', 'null']);
    expect(prepareJsonSchemaObjectPolicy({ type: 'string', format: 'int64' }).type).toBe('string');
    const validate = createJsonSchemaValidator({ multipleOf: 1 });

    expect(validate('unaffected').valid).toBe(true);
    expect(validate(2).valid).toBe(true);
    expect(validate(2.5).valid).toBe(false);
  });

  it('normalizes OpenAPI 3.0 boolean exclusive bounds to the numeric spelling', () => {
    const source = {
      type: 'number',
      minimum: 2,
      maximum: 5,
      exclusiveMinimum: true,
      exclusiveMaximum: true,
    };
    const prepared = prepareJsonSchemaObjectPolicy(source);

    expect(prepared).toMatchObject({ exclusiveMinimum: 2, exclusiveMaximum: 5 });
    expect(prepared).not.toHaveProperty('minimum');
    expect(prepared).not.toHaveProperty('maximum');
    expect(
      prepareJsonSchemaObjectPolicy({ type: 'number', minimum: 2, exclusiveMinimum: false })
    ).toEqual({ type: 'number', minimum: 2 });
  });

  it('conjoins authored string patterns with base64 encoding once', () => {
    const source = {
      type: 'string' as const,
      pattern: '^A',
      contentEncoding: 'BASE64',
      allOf: [true, { minLength: 4 }],
    };
    const first = prepareJsonSchemaObjectPolicy(source);

    expect(first.allOf).toHaveLength(3);
    expect(prepareJsonSchemaObjectPolicy(first)).toEqual(first);
    const validate = createJsonSchemaValidator(source);

    expect(validate('AAAA').valid).toBe(true);
    expect(validate('AB').valid).toBe(false);
    expect(validate('BBBB').valid).toBe(false);
    expect(source.allOf).toHaveLength(2);
  });
});

describe('resource resolution boundaries', () => {
  it('rejects ambiguous resource and anchor identities instead of guessing a target', () => {
    const resources = {
      $defs: {
        first: { $id: 'urn:duplicate', type: 'string' },
        second: { $id: 'urn:duplicate', type: 'number' },
      },
    };

    expect(() =>
      createJsonSchemaReferenceResolver(resources).resolve(resources, 'urn:duplicate')
    ).toThrow('Ambiguous JSON Schema resource');
    const anchors = {
      $defs: {
        first: { $anchor: 'duplicate', type: 'string' },
        second: { $anchor: 'duplicate', type: 'number' },
      },
    };

    expect(() => createJsonSchemaReferenceResolver(anchors).resolve(anchors, '#duplicate')).toThrow(
      'Ambiguous JSON Schema resource'
    );
  });

  it('rejects malformed URI fragments and pointers without fetching remote resources', () => {
    const source = { $id: 'https://example.com/root', properties: { value: { type: 'string' } } };
    const resolver = createJsonSchemaReferenceResolver(source);

    expect(resolver.resolve(source, '#%FF')).toBeUndefined();
    expect(resolver.resolve(source, '#/properties/%FF')).toBeUndefined();
    expect(resolver.resolve(source, 'https://unregistered.example.com/schema')).toBeUndefined();
    expect(resolver.reference(source, 'http://[', source)).toBe('http://[');
    expect(() => assertJsonSchemaReferences({ $ref: 'http://[' })).toThrow(
      'Unresolved JSON Schema reference'
    );
  });

  it('keeps flat literal reference targets outside the resource namespace', () => {
    const literal = { type: 'integer' };
    const source = {
      $ref: '#/default',
      default: literal,
      properties: { value: { type: 'string' } },
    };
    const resolver = createJsonSchemaReferenceResolver(source);

    expect(resolver.resolve(source, '#/default')).toBe(literal);
    expect(resolver.isRegistered(literal)).toBe(false);
    expect(resolver.isRegistered(source.properties.value)).toBe(true);
    expect(resolver.isRegistered(false)).toBe(false);
    expect(() =>
      assertJsonSchemaReferences({
        $ref: '#/default',
        default: { properties: { nested: { type: 'integer' } } },
      })
    ).toThrow('target requires normalization');
  });

  it('rebases references across path, query, protocol and host boundaries', () => {
    const root = { $id: 'https://example.com/dir/root.json' };
    const resolver = createJsonSchemaReferenceResolver(root);

    expect(resolver.reference(root, '#section', root)).toBe('#section');
    expect(resolver.reference(root, '', root)).toBe('#');
    expect(
      resolver.reference(root, 'https://example.com/dir/root.json?query=1#section', root)
    ).toBe('root.json?query=1#section');
    expect(resolver.reference(root, 'https://example.com/other/part.json#section', root)).toBe(
      '../other/part.json#section'
    );
    expect(resolver.reference(root, 'https://elsewhere.example.com/schema', root)).toBe(
      'https://elsewhere.example.com/schema'
    );
    const opaque = { $id: 'urn:example:base' };
    const urn = createJsonSchemaReferenceResolver(opaque);

    expect(urn.reference(opaque, 'urn:example:destination', opaque)).toBe(
      'urn:example:destination'
    );
    expect(urn.reference(opaque, 'relative.json')).toBe('relative.json');
  });
});

describe('composed resource and closure normalization', () => {
  it('keeps inferred named closure open when a composition explicitly admits extra keys', () => {
    const source = {
      type: 'object',
      properties: { name: { type: 'string' } },
      allOf: [{ additionalProperties: true }],
    } satisfies JsonSchema;

    expect(prepareJsonSchemaObjectPolicy(source)).toHaveProperty('additionalProperties', true);
    expect(createJsonSchemaValidator(source)({ name: 'x', extra: 1 }).valid).toBe(true);
  });
  it('inherits pattern declarations from composition branches', () => {
    const source = {
      type: 'object',
      properties: { name: { type: 'string' } },
      allOf: [{ patternProperties: { '^x': { type: 'integer' } } }],
    } satisfies JsonSchema;

    expect(prepareJsonSchemaObjectPolicy(source)).toHaveProperty('patternProperties.^x', true);
    expect(createJsonSchemaValidator(source)({ name: 'x', x1: 1 }).valid).toBe(true);
  });
  it('retains legacy reference-only branches when deciding inferred object types', () => {
    const source = {
      $schema: 'http://json-schema.org/draft-07/schema#',
      anyOf: [
        { $ref: '#/$defs/S', type: 'object' },
        { type: 'object', properties: { value: { type: 'integer' } } },
      ],
      $defs: { S: { type: 'string' } },
    } satisfies JsonSchema;

    expect(prepareJsonSchemaObjectPolicy(source)).not.toHaveProperty('type');
    expect(createJsonSchemaValidator(source)('valid')).toHaveProperty('valid', true);
  });
  const objectA = { type: 'object', properties: { a: { type: 'string' } } } satisfies JsonSchema;
  const objectB = { type: 'object', properties: { b: { type: 'number' } } } satisfies JsonSchema;
  const ref = { $ref: '#/definitions/A' };

  it.each<[string, JsonSchema]>([
    ['branch', { anyOf: [{ ...objectA, nullable: true }, objectB] }],
    ['$ref target', { anyOf: [ref, objectB], definitions: { A: { ...objectA, nullable: true } } }],
  ])('preserves null in a closed union with a nullable %s', (_, source) => {
    expect(prepareJsonSchemaObjectPolicy(source)).not.toHaveProperty('type');
    expect(createJsonSchemaValidator(source)(null).valid).toBe(true);
  });
  it.each(['allOf', 'anyOf', 'oneOf'])(
    'types a composed %s that states its own closure',
    keyword => {
      const schema = {
        $schema: 'https://json-schema.org/draft/2020-12/schema',
        [keyword]: [objectA, objectB],
        unevaluatedProperties: false,
      };

      expect(prepareJsonSchemaObjectPolicy(schema)).toEqual({ ...schema, type: 'object' });
    }
  );
  it('reads a single listed type like the type itself', () => {
    const union = (type: 'object' | ['object'] | ['object', 'null']) =>
      prepareJsonSchemaObjectPolicy({ anyOf: [{ ...objectA, type }, objectB] });

    expect(union(['object'])).toHaveProperty('type', 'object');
    expect(union(['object', 'null'])).not.toHaveProperty('type');
  });
  it('leaves a closed union untyped when a boolean branch accepts anything', () => {
    const source = { anyOf: [objectA, true] } satisfies JsonSchema;

    expect(prepareJsonSchemaObjectPolicy(source)).not.toHaveProperty('type');
    expect(createJsonSchemaValidator(source)('text').valid).toBe(true);
  });
  it('ignores a nullable sibling of a Draft 7 $ref when inferring the union type', () => {
    const source = {
      $schema: 'http://json-schema.org/draft-07/schema#',
      anyOf: [{ ...ref, nullable: true }, objectB],
      definitions: { A: objectA },
    };

    expect(prepareJsonSchemaObjectPolicy(source)).toHaveProperty('type', 'object');
    expect(createJsonSchemaValidator(source)(null).valid).toBe(false);
  });
  it('terminates on an unused definition whose union references itself', () => {
    const Loop = { anyOf: [{ $ref: '#/definitions/Loop' }, objectA] };
    const prepared = prepareJsonSchemaObjectPolicy({
      anyOf: [objectA, objectB],
      definitions: { Loop },
    });

    expect(prepared).toHaveProperty('type', 'object');
    expect(prepared.definitions.Loop).not.toHaveProperty('type');
  });
  it('infers the type of a deep diamond of nullable references without revisiting it', () => {
    const nullable = { ...objectA, nullable: true };
    const depth = 40;
    const reads = { count: 0 };
    const end = {
      ...objectA,
      get nullable() {
        if (++reads.count > 1000) throw new Error('The diamond is traversed exponentially.');

        return true;
      },
    };
    const links = Array.from({ length: depth }, (_, index) => {
      const next = { $ref: `#/definitions/D${index + 1}` };

      return [`D${index}`, { allOf: [nullable, next, next] }];
    });
    const source = {
      $schema: 'http://json-schema.org/draft-07/schema#',
      anyOf: [{ $ref: '#/definitions/D0' }, objectB],
      definitions: { ...Object.fromEntries(links), [`D${depth}`]: end },
    };

    expect(prepareJsonSchemaObjectPolicy(source)).not.toHaveProperty('type');
  });
  it('copies schema arrays and literal arrays when specializing a reference', () => {
    const source = {
      allOf: [{ $ref: '#/$defs/T' }],
      $defs: { T: { type: 'array', items: [{ enum: ['a', 'b'] }], additionalItems: false } },
    } satisfies JsonSchema;

    expect(createJsonSchemaValidator(source)(['a']).valid).toBe(true);
    expect(createJsonSchemaValidator(source)(['c']).valid).toBe(false);
  });
  it('rejects physically cyclic schema data reached while specializing a reference', () => {
    const target: Record<string, unknown> = { type: 'object' };

    target.properties = { self: target };
    expect(() =>
      prepareJsonSchemaObjectPolicy({ allOf: [{ $ref: '#/$defs/T' }], $defs: { T: target } })
    ).toThrow('acyclic JSON data');
  });
  it('keeps $recursiveRef as data in both supported dialects', () => {
    for (const $schema of [undefined, 'https://json-schema.org/draft/2020-12/schema']) {
      const source = { $schema, $recursiveRef: '#/$defs/Missing', type: 'string' } as JsonSchema;

      expect(prepareJsonSchemaObjectPolicy(source)).toMatchObject({
        $recursiveRef: '#/$defs/Missing',
      });
      expect(createJsonSchemaValidator(source)('text').valid).toBe(true);
    }
  });
  it('conjoins base64 with an existing authored pattern without an allOf container', () => {
    const source = {
      type: 'string',
      pattern: '^A',
      contentEncoding: 'base64',
    } satisfies JsonSchema;

    expect(prepareJsonSchemaObjectPolicy(source)).toHaveProperty('allOf');
    expect(createJsonSchemaValidator(source)('AAAA').valid).toBe(true);
  });
  it('retains authored allOf when lowering reference siblings', () => {
    const source = {
      $ref: '#/$defs/T',
      type: 'integer',
      allOf: [{ minimum: 1 }],
      $defs: { T: { maximum: 3 } },
    } satisfies JsonSchema;

    expect(createJsonSchemaValidator(source)(2).valid).toBe(true);
    expect(createJsonSchemaValidator(source)(4).valid).toBe(false);
  });
  it('resolves references relative to a primitive or unregistered caller node using the root scope', () => {
    const source = { $id: 'https://example.com/root', $defs: { T: { type: 'integer' } } };
    const resolver = createJsonSchemaReferenceResolver(source);

    expect(resolver.resolve(false, '#/$defs/T')).toBe(source.$defs.T);
    expect(resolver.resolve({}, '#/$defs/T')).toBe(source.$defs.T);
    const boolean = createJsonSchemaReferenceResolver(false);

    expect(boolean.resolve(false, '#')).toBe(false);
    const array = createJsonSchemaReferenceResolver([]);

    expect(array.reference([], '#')).toBe('#');
  });
  it('keeps resource and anchor references stable while relocating nullable pointer targets', () => {
    const source = {
      $id: 'https://example.com/root',
      type: 'object',
      properties: {
        nullable: { nullable: true, type: 'object', properties: { name: { type: 'string' } } },
        byPointer: { $ref: '#/properties/nullable/properties/name' },
        byResource: { $ref: 'child' },
        byAnchor: { $ref: '#number' },
      },
      $defs: {
        Child: { $id: 'child', type: 'integer' },
        Anchored: { $anchor: 'number', type: 'integer' },
      },
    };
    const prepared = prepareJsonSchemaObjectPolicy(source);

    expect(prepared.properties.byPointer.$ref).toBe(
      '#/properties/nullable/anyOf/0/properties/name'
    );
    expect(prepared.properties.byResource.$ref).toBe('child');
    expect(prepared.properties.byAnchor.$ref).toBe('#number');
  });
});
