import { describe, expect, it } from 'vitest';
import Ajv2020 from 'ajv/dist/2020.js';
import {
  dereferenceJsonSchema,
  omitNullToolArguments,
  toStrictJsonSchema,
} from '../../src/utils/jsonSchema';

const modern = 'https://json-schema.org/draft/2020-12/schema';
const legacy = 'http://json-schema.org/draft-07/schema#';

describe('schema reference scopes and strict argument restoration', () => {
  it('keeps closed reference assertions separate from adjacent named properties', () => {
    const source = {
      $schema: modern,
      $defs: { Closed: { type: 'object', additionalProperties: false } },
      $ref: '#/$defs/Closed',
      properties: { value: { type: 'string' } },
    };
    const before = structuredClone(source);
    const resolved = dereferenceJsonSchema(source);
    const oracle = new Ajv2020({ strict: false });
    const original = oracle.compile(source);
    const expanded = oracle.compile(resolved);

    for (const value of [{}, { value: 'accepted only by an incorrect flat merge' }]) {
      expect(expanded(value)).toBe(original(value));
    }

    expect(expanded({ value: 'invalid' })).toBe(false);
    expect(source).toEqual(before);
  });

  it('retains reference-site controls outside the referenced resource assertions', () => {
    const source = {
      $schema: modern,
      $id: 'https://example.com/reference',
      $anchor: 'outer',
      id: 'legacy-annotation',
      $recursiveAnchor: true,
      $defs: { Target: { $id: 'https://example.com/target', type: 'number', minimum: 2 } },
      $ref: 'https://example.com/target',
      maximum: 5,
    };

    expect(dereferenceJsonSchema(source)).toEqual({
      $schema: modern,
      $id: source.$id,
      $anchor: 'outer',
      id: 'legacy-annotation',
      $recursiveAnchor: true,
      allOf: [{ $id: 'https://example.com/target', type: 'number', minimum: 2 }, { maximum: 5 }],
    });
  });

  it('leaves inactive Draft 7 prefix vocabulary and literal reference-shaped data opaque', () => {
    const inactive = [{ $ref: '#/missing', properties: { value: { $ref: '#/also-missing' } } }];
    const source = {
      $schema: legacy,
      type: 'array',
      items: { type: 'string' },
      prefixItems: inactive,
      default: inactive,
    };

    expect(dereferenceJsonSchema(source)).toEqual(source);
  });

  it('honors legacy reference-only null acceptance, including unresolved references', () => {
    const source = {
      $schema: legacy,
      type: 'object',
      properties: {
        nullable: { $ref: '#/definitions/Null', type: 'string' },
        nonnullable: { $ref: '#/definitions/Text', nullable: true },
        missing: { $ref: '#/definitions/Missing' },
      },
      definitions: { Null: { type: 'null' }, Text: { type: 'string' } },
    };

    expect(
      omitNullToolArguments({ nullable: null, nonnullable: null, missing: null }, source)
    ).toEqual({ nullable: null });
  });

  it.each([legacy, 'urn:example:draft-07', `${legacy}/`])(
    'reads the reference profile of %s the same way when dereferencing and restoring nulls',
    $schema => {
      const source = {
        $schema,
        type: 'object',
        properties: { value: { $ref: '#/definitions/Nullable', type: 'string' } },
        definitions: { Nullable: { type: ['string', 'null'] } },
      };
      const dereferenced = dereferenceJsonSchema(source) as {
        properties: { value: Record<string, unknown> };
      };
      const acceptsNull = new Ajv2020({ strict: false }).validate(
        dereferenced.properties.value,
        null
      );

      expect(acceptsNull).toBe($schema === legacy);
      expect(omitNullToolArguments({ value: null }, source)).toEqual(
        acceptsNull ? { value: null } : {}
      );
    }
  );

  it('folds legacy reference nullable annotations without trusting the source reference during widening', () => {
    const source = {
      $schema: legacy,
      type: 'object',
      properties: { value: { $ref: '#/definitions/Text', nullable: true } },
      definitions: { Text: { type: 'string' } },
    };
    const result = toStrictJsonSchema(source);

    expect(result.unsupported).toEqual([]);
    expect(result.schema).toMatchObject({
      properties: { value: { anyOf: [{ $ref: '#/definitions/Text' }, { type: 'null' }] } },
    });
  });

  it('ignores legacy reference siblings when restoring nested object placeholders', () => {
    const source = {
      $schema: legacy,
      properties: {
        payload: { $ref: '#/definitions/Base', properties: { nullable: { type: 'string' } } },
      },
      definitions: {
        Base: {
          properties: {
            inherited: { type: 'string' },
            nullable: { type: ['string', 'null'] },
          },
        },
      },
    };

    expect(omitNullToolArguments({ payload: { inherited: null, nullable: null } }, source)).toEqual(
      { payload: { nullable: null } }
    );
  });

  it('resolves nested resource scopes before deciding whether to retain a supplied null', () => {
    const source = {
      $schema: modern,
      $id: 'https://example.com/root',
      $defs: { Value: { type: 'string' } },
      properties: {
        payload: {
          $id: 'inner',
          $defs: { Value: { type: ['string', 'null'] } },
          properties: { value: { $ref: '#/$defs/Value' } },
        },
      },
    };
    const input = { payload: { value: null } };

    expect(omitNullToolArguments(input, source)).toEqual(input);
    expect(input).toEqual({ payload: { value: null } });
  });

  it('restores placeholders declared both in a reference target and in adjacent assertions', () => {
    const source = {
      type: 'object',
      properties: {
        payload: { $ref: '#/$defs/Base', properties: { adjacent: { type: 'string' } } },
      },
      $defs: { Base: { properties: { inherited: { type: 'string' } } } },
    };

    expect(omitNullToolArguments({ payload: { inherited: null, adjacent: null } }, source)).toEqual(
      { payload: {} }
    );
    expect(toStrictJsonSchema(source).unsupported).toContainEqual({
      path: 'properties.payload',
      keyword: '$ref',
      detail: 'object assertions beside $ref require a separate strict projection',
    });
  });

  it.each([{ type: 'object' }, { type: ['object', 'null'] }, { minProperties: 1 }])(
    'reports object reference assertions %j as unsupported for strict projection',
    adjacent => {
      const source = {
        type: 'object',
        properties: { payload: { $ref: '#/$defs/Base', ...adjacent } },
        $defs: { Base: { type: 'object', properties: { value: { type: 'string' } } } },
      };

      expect(
        toStrictJsonSchema(source).unsupported.some(
          issue => issue.path === 'properties.payload' && issue.keyword === '$ref'
        )
      ).toBe(true);
    }
  );

  it('keeps non-object reference assertions eligible for strict projection', () => {
    const source = {
      type: 'object',
      properties: { value: { $ref: '#/$defs/Text', type: ['string', 'null'] } },
      $defs: { Text: { type: 'string' } },
    };

    expect(toStrictJsonSchema(source).unsupported).toEqual([]);
  });
});
