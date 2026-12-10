import { describe, expect, it } from 'vitest';
import {
  mappingHasRenames,
  restoreOriginalKeys,
  sanitizeSchemaPropertyKeys,
  type KeySanitizationPolicy,
} from '../../src/utils/schemaPropertyKeys';

const policy: KeySanitizationPolicy = {
  isValidKey: key => /^[a-z_][a-z_0-9]*$/.test(key),
  aliasKey: (key, taken) => {
    const base = `renamed_${key.replace(/[^a-z0-9]/g, '')}`;

    let alias = base;
    let suffix = 0;

    while (taken.has(alias)) alias = `${base}_${++suffix}`;

    return alias;
  },
};
const object = (name: string) => ({ type: 'object', properties: { [name]: { type: 'integer' } } });
const modern = 'https://json-schema.org/draft/2020-12/schema';

describe('schema property aliases and delivered arguments', () => {
  it('preserves valid siblings, required names, data values and the source', () => {
    const source = {
      ...object('$top'),
      properties: { $top: { type: 'integer' }, renamed_top: true, impossible: false },
      required: ['$top', 'renamed_top'],
      default: { $top: 3 },
    };
    const before = structuredClone(source);
    const { schema, mapping } = sanitizeSchemaPropertyKeys(source, policy);

    expect(schema.required).toEqual(['renamed_top_1', 'renamed_top']);
    expect(schema.default).toEqual({ $top: 3 });
    expect(restoreOriginalKeys({ renamed_top_1: 3, renamed_top: 4 }, mapping)).toEqual({
      $top: 3,
      renamed_top: 4,
    });
    expect(mappingHasRenames(mapping)).toBe(true);
    expect(source).toEqual(before);
  });

  it.each(['anyOf', 'oneOf', 'allOf'])(
    'shares the argument location across %s branches',
    keyword => {
      const { mapping } = sanitizeSchemaPropertyKeys(
        {
          [keyword]: [object('$top'), object('$skip'), object('$top')],
        },
        policy
      );

      expect(restoreOriginalKeys({ renamed_top: 1, renamed_skip: 2 }, mapping)).toEqual({
        $top: 1,
        $skip: 2,
      });
    }
  );

  it.each(['not', 'if', 'then', 'else'])(
    'keeps %s branch renames at the same value level',
    keyword => {
      const { mapping } = sanitizeSchemaPropertyKeys({ [keyword]: object('$top') }, policy);

      expect(restoreOriginalKeys({ renamed_top: 1 }, mapping)).toEqual({ $top: 1 });
    }
  );

  it('combines compatible nested object and uniform-array branch mappings', () => {
    const { mapping } = sanitizeSchemaPropertyKeys(
      {
        allOf: [
          { properties: { child: object('$top'), rows: { items: object('$top') } } },
          { properties: { child: object('$skip'), rows: { items: object('$skip') } } },
        ],
      },
      policy
    );

    expect(
      restoreOriginalKeys(
        { child: { renamed_top: 1, renamed_skip: 2 }, rows: [{ renamed_top: 3, renamed_skip: 4 }] },
        mapping
      )
    ).toEqual({ child: { $top: 1, $skip: 2 }, rows: [{ $top: 3, $skip: 4 }] });
  });

  it('combines compatible tuple and trailing-element mappings', () => {
    const { mapping } = sanitizeSchemaPropertyKeys(
      {
        $schema: modern,
        allOf: [
          { prefixItems: [object('$top'), true], items: object('$top') },
          {
            prefixItems: [object('$skip'), object('$skip'), object('$skip')],
            items: object('$skip'),
          },
        ],
      },
      policy
    );

    expect(
      restoreOriginalKeys(
        [
          { renamed_top: 1, renamed_skip: 2 },
          { renamed_skip: 3 },
          { renamed_skip: 4 },
          { renamed_top: 5, renamed_skip: 6 },
        ],
        mapping
      )
    ).toEqual([{ $top: 1, $skip: 2 }, { $skip: 3 }, { $skip: 4 }, { $top: 5, $skip: 6 }]);
  });

  it('uses positional aliases without changing an untyped tail', () => {
    const { mapping } = sanitizeSchemaPropertyKeys({ items: [object('$top'), true] }, policy);
    const tail = { untouched: 3 };

    expect(restoreOriginalKeys([{ renamed_top: 1 }, 2, tail], mapping)).toEqual([
      { $top: 1 },
      2,
      tail,
    ]);
    expect(restoreOriginalKeys(null, mapping)).toBeNull();
    expect(restoreOriginalKeys(1, mapping)).toBe(1);
  });

  it('does not allocate array mappings when no item names change', () => {
    const { mapping } = sanitizeSchemaPropertyKeys(
      { items: [object('valid'), false], prefixItems: [true] },
      policy
    );
    const value = [{ valid: 1 }];

    expect(mappingHasRenames(mapping)).toBe(false);
    expect(restoreOriginalKeys(value, mapping)).toBe(value);
  });

  it('merges tuple mappings with unchanged slots and accepts unchanged applicators', () => {
    const { mapping } = sanitizeSchemaPropertyKeys(
      {
        $schema: modern,
        anyOf: [{ prefixItems: [object('$top'), true] }, { prefixItems: [true, object('$skip')] }],
      },
      policy
    );

    expect(restoreOriginalKeys([{ renamed_top: 1 }, { renamed_skip: 2 }], mapping)).toEqual([
      { $top: 1 },
      { $skip: 2 },
    ]);
    expect(
      mappingHasRenames(
        sanitizeSchemaPropertyKeys({ items: object('safe'), if: object('safe') }, policy).mapping
      )
    ).toBe(false);
    const combined = sanitizeSchemaPropertyKeys(
      { items: [object('$top')], prefixItems: [true] },
      policy
    );

    expect(restoreOriginalKeys([{ renamed_top: 1 }], combined.mapping)).toEqual([{ $top: 1 }]);
  });

  it.each([
    { anyOf: [object('$top'), object('renamed_top')] },
    { anyOf: [object('$top'), object('@top')] },
    {
      allOf: [
        { properties: { child: object('$top') } },
        { properties: { child: object('renamed_top') } },
      ],
    },
  ])('rejects aliases that would deliver an ambiguous original name', schema => {
    expect(() => sanitizeSchemaPropertyKeys(schema, policy)).toThrow('Conflicting schema alias');
  });

  it('rejects ambiguous positional and uniform branch restoration', () => {
    expect(() =>
      sanitizeSchemaPropertyKeys(
        { anyOf: [{ items: object('$top') }, { items: [object('$skip')] }] },
        policy
      )
    ).toThrow('positional and uniform');
  });

  it.each(['additionalProperties', 'contains'])(
    'rejects unaddressable aliases under %s',
    keyword => {
      expect(() => sanitizeSchemaPropertyKeys({ [keyword]: object('$top') }, policy)).toThrow(
        'Cannot restore aliases'
      );
      expect(sanitizeSchemaPropertyKeys({ [keyword]: object('safe') }, policy).schema).toEqual({
        [keyword]: object('safe'),
      });
    }
  );

  it.each(['patternProperties', '$defs', 'definitions'])(
    'rejects unaddressable aliases in %s maps',
    keyword => {
      expect(() =>
        sanitizeSchemaPropertyKeys({ [keyword]: { value: object('$top') } }, policy)
      ).toThrow('Cannot restore aliases');
      expect(sanitizeSchemaPropertyKeys({ [keyword]: { value: true } }, policy).schema).toEqual({
        [keyword]: { value: true },
      });
    }
  );

  it('rejects changed name-constraint applicability but keeps equivalent predicates', () => {
    expect(() =>
      sanitizeSchemaPropertyKeys({ ...object('$top'), propertyNames: { pattern: '^\\$' } }, policy)
    ).toThrow('changing propertyNames');
    expect(() =>
      sanitizeSchemaPropertyKeys({ ...object('$top'), patternProperties: { '^\\$': {} } }, policy)
    ).toThrow('changing propertyNames');
    expect(() =>
      sanitizeSchemaPropertyKeys({ ...object('$top'), patternProperties: { '.': true } }, policy)
    ).toThrow('original dynamic key');
    const { mapping } = sanitizeSchemaPropertyKeys(
      { ...object('$top'), propertyNames: true },
      policy
    );

    expect(restoreOriginalKeys({ renamed_top: 1 }, mapping)).toEqual({ $top: 1 });
  });

  it('keeps reserved JSON names as data throughout restoration', () => {
    const source = JSON.parse(
      '{"properties":{"__proto__":{"type":"string"},"constructor":{"type":"string"}}}'
    );
    const { mapping } = sanitizeSchemaPropertyKeys(source, policy);

    expect(
      restoreOriginalKeys(JSON.parse('{"__proto__":"data","constructor":"value"}'), mapping)
    ).toEqual(JSON.parse('{"__proto__":"data","constructor":"value"}'));
    expect({}).not.toHaveProperty('polluted');
  });

  it.each([
    { ...object('$top'), const: { $top: 1 } },
    { ...object('$top'), enum: [{ $top: 1 }] },
    { properties: { child: object('$top') }, const: { child: { $top: 1 } } },
    { items: object('$top'), const: [{ $top: 1 }] },
    { $schema: modern, prefixItems: [object('$top')], const: [{ $top: 1 }] },
    { $schema: modern, prefixItems: [true], items: object('$top'), const: [{}, { $top: 1 }] },
  ])('rejects literal assertions whose original object keys would change', schema => {
    const before = structuredClone(schema);

    expect(() => sanitizeSchemaPropertyKeys(schema, policy)).toThrow('object-valued const or enum');
    expect(schema).toEqual(before);
  });

  it('keeps unaffected literals and primitive assertions while restoring only mapped array positions', () => {
    const source = {
      $schema: modern,
      prefixItems: [object('$top')],
      const: [{ untouched: 1 }, { $top: 2 }],
      enum: [[false, { $top: 2 }]],
    };
    const { schema, mapping } = sanitizeSchemaPropertyKeys(source, policy);

    expect(schema.const).toEqual(source.const);
    expect(schema.enum).toEqual(source.enum);
    expect(restoreOriginalKeys([{ renamed_top: 1 }, { renamed_top: 2 }], mapping)).toEqual([
      { $top: 1 },
      { renamed_top: 2 },
    ]);
    const primitive = sanitizeSchemaPropertyKeys(
      { properties: { $top: { const: 1, enum: [1, 2] } } },
      policy
    );

    expect(primitive.schema.properties).toEqual({ renamed_top: { const: 1, enum: [1, 2] } });
    expect(restoreOriginalKeys({ renamed_top: 1 }, primitive.mapping)).toEqual({ $top: 1 });
  });

  it.each([
    { $schema: modern, dependentRequired: { $top: ['count'] } },
    { $schema: modern, dependentRequired: { safe: ['$top'] } },
    { dependencies: { $top: ['safe'] } },
    { dependencies: { safe: ['$top'] } },
    { $schema: modern, dependentSchemas: { safe: object('$top') } },
    { dependencies: { safe: object('$top') } },
    { required: [4, '$missing'] },
    { $schema: modern, dependentRequired: { safe: [4, '$top'] } },
  ])(
    'rejects dependency assertions or undeclared required names that cannot follow aliases',
    constraints => {
      expect(() =>
        sanitizeSchemaPropertyKeys({ ...object('$top'), ...constraints }, policy)
      ).toThrow(/Cannot alias.*(?:dependency|undeclared required)/);
    }
  );

  it('preserves valid dependency assertions and leaves newer dependency vocabulary inactive in Draft 7', () => {
    const source = {
      $schema: modern,
      ...object('safe'),
      dependencies: { safe: ['other'], other: object('safe'), free: true },
      dependentRequired: { safe: ['other'] },
      dependentSchemas: { other: object('safe') },
    };
    const { schema, mapping } = sanitizeSchemaPropertyKeys(source, policy);

    expect(schema).toEqual(source);
    expect(mappingHasRenames(mapping)).toBe(false);
    const legacy = { ...object('$top'), dependentRequired: { $top: ['$other'] } };

    expect(sanitizeSchemaPropertyKeys(legacy, policy).schema.dependentRequired).toEqual(
      legacy.dependentRequired
    );
  });

  it.each([
    { $schema: modern, dependentSchemas: { renamed_top: { required: ['q'] } } },
    { $schema: modern, dependentRequired: { renamed_top: ['q'] } },
    { dependencies: { renamed_top: ['q'] } },
    { dependencies: { renamed_top: { required: ['q'] } } },
    { $schema: modern, dependentRequired: { safe: ['renamed_top'] } },
    { dependencies: { safe: ['renamed_top'] } },
    { required: ['renamed_top'] },
    { allOf: [{ required: ['renamed_top'] }] },
    { allOf: [{ dependentSchemas: { renamed_top: true } }], $schema: modern },
  ])('rejects authored assertion names that collide with a generated wire alias', constraints => {
    const source = { ...object('$top'), additionalProperties: false, ...constraints };
    const before = structuredClone(source);

    expect(() => sanitizeSchemaPropertyKeys(source, policy)).toThrow(
      /Cannot alias.*(?:dependency|undeclared required)/
    );
    expect(source).toEqual(before);
  });

  it('preserves inactive dependency alias names and rewrites declared required names', () => {
    const source = {
      ...object('$top'),
      required: ['$top'],
      dependentSchemas: { renamed_top: false },
    };
    const { schema, mapping } = sanitizeSchemaPropertyKeys(source, policy);

    expect(schema.required).toEqual(['renamed_top']);
    expect(schema.dependentSchemas).toEqual(source.dependentSchemas);
    expect(restoreOriginalKeys({ renamed_top: 1 }, mapping)).toEqual({ $top: 1 });
  });

  it.each(['unevaluatedProperties', 'unevaluatedItems'])(
    'rejects unaddressable aliases under active %s and preserves inactive annotations',
    keyword => {
      for (const $schema of [modern, `${modern}#`]) {
        const source = { $schema, [keyword]: object('$top') };

        expect(() => sanitizeSchemaPropertyKeys(source, policy)).toThrow(
          `Cannot restore aliases inside ${keyword}`
        );
        expect(source[keyword]).toEqual(object('$top'));
        const unchanged = { $schema, [keyword]: object('safe') };

        expect(sanitizeSchemaPropertyKeys(unchanged, policy).schema).toEqual(unchanged);
        const boolean = { $schema, [keyword]: false };

        expect(sanitizeSchemaPropertyKeys(boolean, policy).schema).toEqual(boolean);
      }

      const inactive = { ...object('$top'), [keyword]: object('$nested') };

      expect(sanitizeSchemaPropertyKeys(inactive, policy).schema[keyword]).toEqual(
        object('$nested')
      );
    }
  );

  it.each([
    { $top: 1, renamed_top: 2 },
    { renamed_top: 2, $top: 1 },
  ])('rejects duplicate restored argument names before losing a value', value => {
    const { mapping } = sanitizeSchemaPropertyKeys(object('$top'), policy);
    const before = structuredClone(value);

    expect(() => restoreOriginalKeys(value, mapping)).toThrow('colliding argument keys');
    expect(value).toEqual(before);
  });

  it('rejects restored collisions inside nested properties and tuple elements', () => {
    const { mapping } = sanitizeSchemaPropertyKeys(
      { properties: { child: object('$top'), rows: { items: [object('$top')] } } },
      policy
    );

    expect(() => restoreOriginalKeys({ child: { $top: 1, renamed_top: 2 } }, mapping)).toThrow(
      'colliding argument keys'
    );
    expect(() => restoreOriginalKeys({ rows: [{ $top: 1, renamed_top: 2 }] }, mapping)).toThrow(
      'colliding argument keys'
    );
  });

  it.each(['allOf', 'anyOf', 'oneOf'])(
    'checks property-name constraints across %s branches',
    keyword => {
      expect(() =>
        sanitizeSchemaPropertyKeys(
          { ...object('$top'), [keyword]: [{ propertyNames: { pattern: '^\\$' } }] },
          policy
        )
      ).toThrow('changing propertyNames');
      const { mapping } = sanitizeSchemaPropertyKeys(
        { ...object('$top'), [keyword]: [{ propertyNames: true }] },
        policy
      );

      expect(restoreOriginalKeys({ renamed_top: 1 }, mapping)).toEqual({ $top: 1 });
    }
  );

  it.each([true, { type: 'integer' }])(
    'rejects an open original namespace that could contain an alias',
    additionalProperties => {
      expect(() =>
        sanitizeSchemaPropertyKeys({ ...object('$top'), additionalProperties }, policy)
      ).toThrow('ambiguous argument names');
    }
  );

  it('rejects dynamic alias collisions while preserving disjoint dynamic namespaces', () => {
    expect(() =>
      sanitizeSchemaPropertyKeys(
        { ...object('$top'), patternProperties: { '^renamed_': true } },
        policy
      )
    ).toThrow('original dynamic key');
    expect(() =>
      sanitizeSchemaPropertyKeys(
        { ...object('$top'), allOf: [{ patternProperties: { '^\\$': true } }] },
        policy
      )
    ).toThrow('changing propertyNames');
    const source = {
      ...object('$top'),
      propertyNames: { minLength: 1 },
      patternProperties: { '^safe_': true },
    };
    const { schema, mapping } = sanitizeSchemaPropertyKeys(source, policy);

    expect(schema.patternProperties).toEqual(source.patternProperties);
    expect(restoreOriginalKeys({ renamed_top: 1, safe_value: 2 }, mapping)).toEqual({
      $top: 1,
      safe_value: 2,
    });
  });

  it('restores legacy additionalItems aliases only after an unchanged tuple prefix', () => {
    const source = { items: [true, object('safe')], additionalItems: object('$top') };
    const { schema, mapping } = sanitizeSchemaPropertyKeys(source, policy);

    expect(schema.additionalItems).toEqual(object('renamed_top'));
    expect(
      restoreOriginalKeys([{ renamed_top: 1 }, { safe: 2 }, { renamed_top: 3 }], mapping)
    ).toEqual([{ renamed_top: 1 }, { safe: 2 }, { $top: 3 }]);
    expect(
      sanitizeSchemaPropertyKeys({ items: [true], additionalItems: object('safe') }, policy).schema
        .additionalItems
    ).toEqual(object('safe'));
  });

  it('restores modern items aliases only after an unchanged prefixItems tuple', () => {
    const source = { $schema: modern, prefixItems: [true, object('safe')], items: object('$top') };
    const { schema, mapping } = sanitizeSchemaPropertyKeys(source, policy);

    expect(schema.items).toEqual(object('renamed_top'));
    expect(
      restoreOriginalKeys([{ renamed_top: 1 }, { safe: 2 }, { renamed_top: 3 }], mapping)
    ).toEqual([{ renamed_top: 1 }, { safe: 2 }, { $top: 3 }]);
    expect(source.items).toEqual(object('$top'));
  });

  it('bounds schema and argument depth before exhausting the stack', () => {
    let schema: Record<string, unknown> = object('$top');

    for (let index = 0; index < 514; index++) schema = { properties: { child: schema } };

    expect(() => sanitizeSchemaPropertyKeys(schema, policy)).toThrow('maximum supported depth');
    const { mapping } = sanitizeSchemaPropertyKeys(object('$top'), policy);

    expect(() => restoreOriginalKeys({}, mapping, 512)).toThrow('maximum supported depth');
  });
});

it('keeps branch aliases when an outer object closes the same property namespace', () => {
  const source = {
    type: 'object',
    properties: { $top: true },
    additionalProperties: false,
    allOf: [{ properties: { $top: { type: 'integer' } }, additionalProperties: true }],
  };
  const { schema, mapping } = sanitizeSchemaPropertyKeys(source, policy);

  expect(schema.additionalProperties).toBe(false);
  expect(restoreOriginalKeys({ renamed_top: 3 }, mapping)).toEqual({ $top: 3 });
});

it.each(['const', 'enum'])(
  'rejects %s literals containing generated aliases or original names together',
  keyword => {
    for (const literal of [{ renamed_top: 5 }, { renamed_top: 5, $top: 5 }]) {
      const source = {
        ...object('$top'),
        additionalProperties: false,
        [keyword]: keyword === 'const' ? literal : [literal],
      };

      expect(() => sanitizeSchemaPropertyKeys(source, policy)).toThrow('literal keys');
    }
  }
);

it('rewrites inherited required names across a boolean allOf branch', () => {
  const source = {
    ...object('$top'),
    additionalProperties: false,
    allOf: [true, { required: ['$top'] }],
  };
  const before = structuredClone(source);
  const { schema, mapping } = sanitizeSchemaPropertyKeys(source, policy);

  expect(schema.allOf).toEqual([true, { required: ['renamed_top'] }]);
  expect(restoreOriginalKeys({ renamed_top: 5 }, mapping)).toEqual({ $top: 5 });
  expect(source).toEqual(before);
});
