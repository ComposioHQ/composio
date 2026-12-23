import { describe, expect, it } from 'vitest';
import { omitNullToolArguments, toStrictJsonSchema } from '../../src/utils/jsonSchema';

type SchemaRecord = Record<string, unknown>;

const DRAFT_7 = 'http://json-schema.org/draft-07/schema#';
const OBJECT = { type: 'object', properties: { x: { type: 'string' } } };
const DEFINITIONS = {
  S: { type: 'string' },
  Open: {},
  Yes: true,
  No: false,
  Object: { type: 'object', properties: { fixed: { type: 'integer' } }, required: ['fixed'] },
  Loop: { anyOf: [{ $ref: '#/$defs/Loop' }, { type: 'string' }] },
};

const toolSchema = (payload: unknown, definitions: SchemaRecord = DEFINITIONS) => ({
  type: 'object',
  properties: { payload },
  required: ['payload'],
  $defs: definitions,
});

const unionIssues = (source: SchemaRecord) =>
  toStrictJsonSchema(source).unsupported.filter(({ detail }) => detail.startsWith('multiple'));

/** Both ways of omitting nulls: replaying the plan, and reading the source schema. */
const omitBothWays = (args: SchemaRecord, source: SchemaRecord) => {
  const { plan } = toStrictJsonSchema(source);

  return [omitNullToolArguments(args, source, plan), omitNullToolArguments(args, source)];
};

describe('strict unions', () => {
  it.each<[unknown]>([
    [{ const: { fixed: 1 } }],
    [{ enum: [{ fixed: 1 }] }],
    [{ enum: ['a', { fixed: 1 }] }],
    [{ type: ['string', 'object'] }],
    [{ required: ['fixed'] }],
    [{ description: 'anything' }],
    [{}],
    [true],
    [{ anyOf: [{}] }],
    [{ anyOf: [true] }],
    [{ oneOf: [{ type: 'string' }, { required: ['fixed'] }] }],
    [{ allOf: [{}] }],
    [{ allOf: [true, { allOf: [{ required: ['fixed'] }] }] }],
    [{ $ref: '#/$defs/Open' }],
    [{ $ref: '#/$defs/Yes' }],
    [{ $ref: '#/$defs/Object' }],
    [{ $ref: '#/$defs/Missing' }],
    [{ $ref: 1 }],
  ])('reports a union whose other branch can accept an object: %j', other => {
    const source = toolSchema({ anyOf: [OBJECT, other] });

    expect(unionIssues(source)).toEqual([
      {
        path: 'properties.payload',
        keyword: 'anyOf',
        detail:
          'multiple object or array branches in union cannot unambiguously restore strict null placeholders',
      },
    ]);
    // Without a single owner nothing says which branch the null belongs to.
    expect(omitNullToolArguments({ payload: { x: null } }, source)).toEqual({
      payload: { x: null },
    });
  });

  it.each<[unknown]>([
    [{ $ref: '#/$defs/S' }],
    [{ $ref: '#/$defs/S', description: 'named' }],
    [{ $ref: '#/$defs/Object', type: 'string' }],
    [{ $ref: '#/$defs/Loop' }],
    [{ const: 'none' }],
    [{ const: null }],
    [{ enum: ['a', 'b'] }],
    [{ type: ['string', 'null'] }],
    [{ anyOf: [{ type: 'string' }, { type: 'integer' }] }],
    [{ allOf: [{ type: 'string' }] }],
    [{ allOf: [{}, { allOf: [{ enum: ['a'] }] }] }],
    [{ allOf: [false] }],
    [{ $ref: '#/$defs/No' }],
    [false],
  ])('omits placeholders when no other branch can accept an object: %j', other => {
    const source = toolSchema({ anyOf: [other, OBJECT] });
    const { plan } = toStrictJsonSchema(source);

    expect(unionIssues(source)).toEqual([]);
    expect(plan.owners['#/properties/payload']).toEqual({ object: 1 });
    expect(plan.placeholders['#/properties/payload/anyOf/1']).toEqual(['x']);

    for (const omitted of omitBothWays({ payload: { x: null } }, source))
      expect(omitted).toEqual({ payload: {} });
  });

  it('routes objects and arrays of one union to their own branches', () => {
    const source = toolSchema({
      oneOf: [{ type: 'string' }, { type: 'array', items: OBJECT }, OBJECT],
    });
    const { plan, unsupported } = toStrictJsonSchema(source);

    expect(unsupported).toEqual([]);
    expect(plan.owners).toMatchObject({ '#/properties/payload': { array: 1, object: 2 } });

    for (const [input, output] of [
      [
        [{ x: null }, null],
        [{}, null],
      ],
      [{ x: null }, {}],
      ['text', 'text'],
    ])
      for (const omitted of omitBothWays({ payload: input }, source))
        expect(omitted).toEqual({ payload: output });
  });

  it('owns only arrays when no branch can accept an object', () => {
    const source = toolSchema({ anyOf: [{ type: 'string' }, { type: 'array', items: OBJECT }] });
    const { plan, unsupported } = toStrictJsonSchema(source);

    expect(unsupported).toEqual([]);
    expect(plan.owners).toEqual({ '#/properties/payload': { array: 1 } });

    for (const omitted of omitBothWays({ payload: [{ x: null }] }, source))
      expect(omitted).toEqual({ payload: [{}] });
  });

  it('reports several array branches, naming the keyword the source used', () => {
    const rows = { type: 'array', items: { type: 'string' } };

    expect(unionIssues(toolSchema({ oneOf: [rows, rows] }))).toMatchObject([
      { path: 'properties.payload', keyword: 'oneOf' },
    ]);
  });

  it('reads keywords beside $ref as the dialect does', () => {
    const union = {
      anyOf: [OBJECT, { $ref: '#/$defs/Object', type: 'string' }],
    };
    const clause = {
      anyOf: [OBJECT, { allOf: [{ $ref: '#/$defs/Object', type: 'string' }] }],
    };

    for (const payload of [union, clause]) {
      expect(unionIssues(toolSchema(payload))).toEqual([]);
      expect(unionIssues({ $schema: DRAFT_7, ...toolSchema(payload) })).toHaveLength(1);
    }
  });

  it('rejects an ambiguous reference instead of choosing a target', () => {
    const source = toolSchema(
      { anyOf: [OBJECT, { $ref: '#twice' }] },
      { A: { $anchor: 'twice', type: 'string' }, B: { $anchor: 'twice', type: 'object' } }
    );

    expect(() => toStrictJsonSchema(source)).toThrow('Ambiguous JSON Schema resource');
  });

  it('terminates on a clause that contains itself', () => {
    const clause: SchemaRecord = {};

    clause.allOf = [clause];
    expect(() => toStrictJsonSchema(toolSchema({ anyOf: [clause] }))).toThrow(
      'maximum nesting depth'
    );
  });

  it('does not let one answer in a reference cycle settle another too early', () => {
    const source = {
      type: 'object',
      properties: {
        first: { anyOf: [{ $ref: '#/$defs/Y' }, { type: 'string' }] },
        second: { anyOf: [{ $ref: '#/$defs/Y' }, OBJECT] },
        third: { anyOf: [{ $ref: '#/$defs/Z' }, OBJECT] },
      },
      // Each reaches the other, and only `Z` names an object.
      $defs: {
        Y: { anyOf: [{ $ref: '#/$defs/Z' }] },
        Z: { anyOf: [{ $ref: '#/$defs/Y' }, OBJECT] },
      },
    };

    expect(unionIssues(source).map(({ path }) => path)).toEqual([
      'properties.second',
      'properties.third',
      '$defs.Z',
    ]);
  });
});

describe('strict omission plan', () => {
  it('drops only the nulls the projection added', () => {
    const source = {
      type: 'object',
      properties: {
        required: { type: 'string' },
        optional: { type: 'string' },
        nullable: { type: ['string', 'null'] },
      },
      required: ['required'],
    };
    const { plan } = toStrictJsonSchema(source);
    const input = { required: null, optional: null, nullable: null, unknown: null };

    expect(plan).toEqual({ placeholders: { '#': ['optional'] }, owners: {} });
    // The model was never offered `null` for `required`, so its null is an error to report.
    expect(omitNullToolArguments(input, source, plan)).toEqual({
      required: null,
      nullable: null,
      unknown: null,
    });
    expect(omitNullToolArguments(input, source)).toEqual({ nullable: null, unknown: null });
  });

  it('records a placeholder when only the oneOf conversion made null acceptable', () => {
    const source = {
      type: 'object',
      properties: { value: { oneOf: [{ type: 'null' }, { enum: [null] }] } },
    };

    for (const omitted of omitBothWays({ value: null }, source)) expect(omitted).toEqual({});
  });

  it('is not capped like the change log', () => {
    const names = Array.from({ length: 80 }, (_, index) => `p${index}`);
    const source = {
      type: 'object',
      properties: Object.fromEntries(names.map(name => [name, { type: 'string' }])),
    };
    const { changes, plan } = toStrictJsonSchema(source);

    expect(changes).toHaveLength(50);
    expect(plan.placeholders['#']).toEqual(names);
    expect(
      omitNullToolArguments(Object.fromEntries(names.map(name => [name, null])), source, plan)
    ).toEqual({});
  });

  it('survives serialization and escapes names in its pointers', () => {
    const source = {
      type: 'object',
      properties: { 'a/b~c': OBJECT, __proto__x: { $ref: '#/$defs/d%20e' } },
      $defs: { 'd e': OBJECT },
    };
    const { plan, unsupported } = toStrictJsonSchema(source);
    const input = { 'a/b~c': { x: null }, __proto__x: { x: null } };

    expect(unsupported).toEqual([]);
    expect(Object.keys(plan.placeholders).sort()).toEqual([
      '#',
      '#/$defs/d e',
      '#/properties/a~1b~0c',
    ]);
    expect(
      omitNullToolArguments(input, structuredClone(source), JSON.parse(JSON.stringify(plan)))
    ).toEqual({ 'a/b~c': {}, __proto__x: {} });
  });

  it('keeps nulls under a definition the projection did not rewrite', () => {
    const source = {
      type: 'object',
      properties: { payload: { $ref: '#/x-shapes/Union' } },
      'x-shapes': { Union: { anyOf: [OBJECT, { type: 'string' }] } },
    };
    const input = { payload: { x: null } };

    expect(omitNullToolArguments(input, source, toStrictJsonSchema(source).plan)).toEqual(input);
  });
});

describe('strict unions at scale', () => {
  const chain = (
    length: number,
    link: (next: SchemaRecord) => SchemaRecord,
    last: SchemaRecord
  ): SchemaRecord =>
    Object.fromEntries(
      Array.from({ length }, (_, index) => [
        `B${index}`,
        index === length - 1 ? last : link({ $ref: `#/$defs/B${index + 1}` }),
      ])
    );

  const cyclic = Object.fromEntries([
    ['top', { anyOf: Array.from({ length: 3000 }, (_, i) => ({ $ref: `#/$defs/b${i}` })) }],
    ...Array.from({ length: 3000 }, (_, i) => [
      `b${i}`,
      { anyOf: [{ $ref: '#/$defs/top' }, { type: 'string' }] },
    ]),
  ]);

  it.each<[string, string, SchemaRecord]>([
    ['a 50-level diamond', 'B0', chain(50, next => ({ anyOf: [next, next] }), { type: 'string' })],
    ['a 450-link chain', 'B0', chain(450, next => ({ anyOf: [next] }), { type: 'string' })],
    ['a 3,000-branch cycle', 'top', cyclic],
  ])('classifies %s in linear time', { timeout: 10_000 }, (_name, entry, definitions) => {
    const source = toolSchema({ anyOf: [OBJECT, { $ref: `#/$defs/${entry}` }] }, definitions);
    const start = performance.now();

    expect(toStrictJsonSchema(source).unsupported).toEqual([]);

    for (const omitted of omitBothWays({ payload: { x: null } }, source))
      expect(omitted).toEqual({ payload: {} });

    // Generous because v8 coverage on a loaded CI runner took over a second.
    expect(performance.now() - start).toBeLessThan(5000);
  });

  it('finds an object at the end of a 450-link chain', () => {
    const definitions = chain(450, next => ({ anyOf: [next] }), OBJECT);
    const source = toolSchema({ anyOf: [OBJECT, { $ref: '#/$defs/B0' }] }, definitions);

    expect(unionIssues(source)).toHaveLength(1);
  });
});
