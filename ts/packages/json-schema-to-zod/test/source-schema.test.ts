import Ajv from 'ajv';
import Ajv2020 from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';
import * as z from 'zod/v4';

import { getJsonSchemaSource, jsonSchemaToZod } from '../src/index';
import { jsonSchemaFormats } from '../src/formats';
import { schemaDraft } from '../src/whole-schema-validation';
import { builders } from './support/builders';
import { objectModel } from './support/object-model';
import {
  acceptedFor,
  loadObjectCases,
  loadProjectionCases,
  loadRejectionCases,
} from './fixtures/corpus';

const LEADING_FLAG_GROUP = /^\(\?(i|s|is|si)\)/;
/** Ajv's pattern engine plus the contract's leading `(?i)`/`(?s)` flag group. */
const contractRegExp = Object.assign(
  (pattern: string, flags: string): RegExp => {
    const group = LEADING_FLAG_GROUP.exec(pattern);

    if (!group) return new RegExp(pattern, flags);

    const unicodeCase = group[1].includes('i') && !flags.includes('u') ? 'u' : '';

    return new RegExp(pattern.slice(group[0].length), flags + group[1] + unicodeCase);
  },
  { code: 'contractRegExp' }
);

const sourceOracle = (source: ReturnType<typeof getJsonSchemaSource>) => {
  if (source === undefined) throw new Error('Missing schema source');

  const options = {
    strict: false,
    logger: false as const,
    unicodeRegExp: false,
    multipleOfPrecision: 12,
    formats: jsonSchemaFormats,
    code: { regExp: contractRegExp },
  };
  const draft = schemaDraft(source);
  const oracle = draft === '2020-12' ? new Ajv2020(options) : new Ajv(options);
  // Ajv rejects nonstandard types before grading any values.
  const typeOnly = z
    .strictObject({ type: z.union([z.string(), z.array(z.string())]) })
    .safeParse(source);

  if (typeOnly.success) {
    const { type } = typeOnly.data;
    const names = Array.isArray(type) ? type : [type];

    if (names.every(name => !oracle.validateSchema({ type: name }))) return oracle.compile(false);
  }

  return oracle.compile(source);
};

describe.each(builders)('source schema contract ($name)', builder => {
  for (const testCase of loadObjectCases()) {
    it(`advertises the declared acceptance of ${testCase.id}`, () => {
      const model = builder.convert(testCase.schema);
      const source = getJsonSchemaSource(model);

      expect(source).toBeDefined();
      const validator = sourceOracle(source);

      for (const instance of testCase.instances) {
        expect(validator(instance.input)).toBe(acceptedFor(instance, 'zod'));
      }

      expect(getJsonSchemaSource(model.describe('Updated'))).toMatchObject({
        description: 'Updated',
      });

      for (const instance of testCase.instances) model.safeParse(instance.input);

      expect(getJsonSchemaSource(model)).toBeDefined();
    });
  }

  for (const testCase of loadProjectionCases()) {
    it(`validates and advertises the shared projection ${testCase.id}`, () => {
      const model = builder.convert(testCase.schema);
      const source = getJsonSchemaSource(model);

      expect(source).toBeDefined();
      const validator = sourceOracle(source);

      for (const instance of testCase.instances) {
        expect(validator(instance.input), JSON.stringify(instance.input)).toBe(instance.accepted);
        const result = model.safeParse(instance.input);

        expect(result.success, JSON.stringify(instance.input)).toBe(instance.accepted);

        if (result.success && Object.hasOwn(instance, 'output'))
          expect(result.data).toEqual(instance.output);
      }
    });
  }

  it.each(loadRejectionCases())(
    'rejects the shared unsupported schema $id at construction',
    ({ schema, error, keyword }) => {
      const messages = {
        'unsupported-dialect':
          /Unsupported JSON Schema dialect .* in \$schema\. Declare \$schema as http:\/\/json-schema\.org\/draft-07\/schema# or https:\/\/json-schema\.org\/draft\/2020-12\/schema/,
        'unsupported-vocabulary': /Unsupported JSON Schema keyword/,
        'unsupported-pattern': /Invalid pattern/,
        'nonproductive-reference-cycle':
          /Unsupported JSON Schema reference cycle without input progress/,
        'unresolved-reference': /Unresolved JSON Schema reference/,
        'ambiguous-reference': /Ambiguous JSON Schema resource/,
        'invalid-composition': /Invalid JSON Schema/,
        'invalid-keyword': `Invalid JSON Schema ${keyword}: expected `,
        'invalid-schema-map': `Invalid JSON Schema ${keyword}: expected an object.`,
      };
      const message = messages[error];

      expect(() => builder.convert(schema)).toThrow(message);

      if (error === 'invalid-keyword')
        expect(() => builder.convert(schema)).toThrow(expect.objectContaining({ code: error }));
    }
  );

  it('leaves unreferenced extension assertions opaque', () => {
    const extension = { $dynamicRef: '#unused', pattern: '^(?=(a+)+$)a+$' };
    const source = {
      type: 'object' as const,
      properties: { value: { type: 'integer' as const } },
      x: extension,
    };
    const model = builder.convert(source);

    expect(model.safeParse({ value: 1 }).success).toBe(true);
    expect(getJsonSchemaSource(model)).toHaveProperty('x', extension);
  });

  it.each([
    { ref: '#part', part: { $anchor: 'part' } },
    { ref: './part.json', part: { $id: './part.json' } },
  ])('closes composed registered object resources consistently ($ref)', ({ ref, part }) => {
    const source = {
      $id: 'https://example.com/tool.json',
      type: 'object' as const,
      properties: { parent: { type: 'string' as const } },
      required: ['parent'],
      allOf: [{ $ref: ref }],
      $defs: {
        part: {
          ...part,
          type: 'object' as const,
          properties: { branch: { type: 'integer' as const } },
          required: ['branch'],
        },
      },
    };
    const model = builder.convert(source);
    const advertised = getJsonSchemaSource(model);
    const validate = sourceOracle(advertised);

    for (const [input, accepted] of [
      [{ parent: 'x', branch: 1 }, true],
      [{ parent: 'x' }, false],
      [{ parent: 'x', branch: 1, extra: true }, false],
    ] as const) {
      expect(model.safeParse(input).success).toBe(accepted);
      expect(validate(input)).toBe(accepted);
    }
  });

  it('keeps relative resource scopes while inlining composed schemas without a root identifier', () => {
    const source = {
      type: 'object' as const,
      properties: { parent: { type: 'string' as const } },
      required: ['parent'],
      allOf: [{ $ref: 'part.json' }],
      $defs: {
        part: {
          $id: 'part.json',
          type: 'object' as const,
          properties: { branch: { $ref: '#/$defs/Count', maximum: 3 } },
          required: ['branch'],
          $defs: { Count: { type: 'integer' as const, minimum: 1 } },
        },
      },
    };
    const model = builder.convert(source);
    const advertised = sourceOracle(getJsonSchemaSource(model));

    for (const [branch, accepted] of [
      [2, true],
      [0, false],
      [4, false],
    ] as const) {
      expect(model.safeParse({ parent: 'x', branch }).success).toBe(accepted);
      expect(advertised({ parent: 'x', branch })).toBe(accepted);
    }
  });

  it('rejects structural edits to source-guarded native schemas', () => {
    const model = builder.convert({
      type: 'object',
      properties: { value: { type: 'string' } },
      oneOf: [{ required: ['value'] }, { required: ['other'] }],
    });
    const described = builder
      .convert({ type: 'object', properties: { value: { type: 'integer' } }, maxProperties: 1 })
      .describe('Updated');

    for (const guarded of [model, described].map(objectModel))
      for (const edit of [
        () => guarded.partial(),
        () => guarded.extend({ more: z.string() }),
        () => guarded.strict(),
      ])
        expect(edit).toThrow('Edit the JSON Schema source and convert it again');
  });

  it('returns an independent schema and leaves the caller data unchanged', () => {
    const source = { type: 'object' as const, properties: { value: { type: 'integer' as const } } };
    const snapshot = structuredClone(source);
    const model = builder.convert(source);
    const first = getJsonSchemaSource(model);

    if (typeof first !== 'object' || !first.properties)
      throw new Error('Missing source properties');

    first.properties.value = false;
    expect(getJsonSchemaSource(model)).toMatchObject({
      properties: { value: { type: 'integer' } },
    });
    expect(source).toEqual(snapshot);
  });

  it.each([true, false])('retains a boolean source %s', source => {
    expect(getJsonSchemaSource(builder.convert(source))).toBe(source);
  });

  it.each(['$dynamicRef', '$dynamicAnchor'])(
    'rejects unsupported %s at construction while preserving literal values',
    keyword => {
      expect(() =>
        builder.convert({ type: 'object', $defs: { node: { [keyword]: '#node' } } })
      ).toThrow(`Unsupported JSON Schema keyword ${keyword}`);
      const schema = { type: 'object' as const, const: { [keyword]: '#node' } };

      expect(builder.convert(schema).safeParse({ [keyword]: '#node' }).success).toBe(true);
    }
  );
});

describe('source invalidation', () => {
  it.each([null, undefined, 1, {}, { _def: null }, { _zod: {} }])(
    'ignores values without a source record',
    value => {
      expect(getJsonSchemaSource(value)).toBeUndefined();
    }
  );

  it('invalidates native structural changes while retaining annotation copies', () => {
    const model = jsonSchemaToZod({
      type: 'object',
      properties: { name: { type: 'string' } },
    }) as z.ZodObject;

    expect(getJsonSchemaSource(model.describe('New name'))).toMatchObject({
      description: 'New name',
    });

    for (const changed of [
      model.extend({ age: z.number() }),
      model.partial(),
      model.passthrough(),
      model.refine(() => true),
    ]) {
      expect(getJsonSchemaSource(changed)).toBeUndefined();
    }
  });
});
