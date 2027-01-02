import { describe, expect, it } from 'bun:test';
import Ajv from 'ajv';
import Ajv2020 from 'ajv/dist/2020';
import rejections from './fixtures/json-schema/rejection-cases.json' with { type: 'json' };
import { readFileSync } from 'node:fs';
import path from 'node:path';
import contract from './fixtures/json-schema/contract.json' with { type: 'json' };
import {
  createOracle,
  exactDecimalMultiple,
  formatAnnotations,
  oracleProfile,
  UnsupportedDialectError,
  validatorForDeclaration,
} from './json-schema-oracle';

type Json = Record<string, unknown>;
type Instance = { input: unknown; accepted: boolean; ajv?: { accepted?: boolean } };
type Case = { id: string; schema: Json | boolean; instances: Instance[] };

const directory = path.join(import.meta.dir, 'fixtures/json-schema');
const cases = (name: string): Case[] =>
  JSON.parse(readFileSync(path.join(directory, `${name}-cases.json`), 'utf8')).cases;

const DRAFT_07 = 'http://json-schema.org/draft-07/schema#';
const DRAFT_2020_12 = 'https://json-schema.org/draft/2020-12/schema';
const property = (value: Json, extra: Json = {}): Json => ({
  type: 'object',
  properties: { value },
  required: ['value'],
  ...extra,
});
const accepts = (schema: Json, value: unknown) => validatorForDeclaration(schema)({ value });

describe('oracle dialect table', () => {
  it('accepts every supported URI and defaults unversioned documents to draft-07', () => {
    for (const dialect of contract.dialects.supported)
      for (const uri of dialect.uris)
        expect(oracleProfile({ $schema: uri }).dialect).toBe(dialect.id as never);

    expect(oracleProfile({ type: 'object' })).toEqual({
      dialect: 'draft-07',
      referenceSiblings: 'conjunctive',
    });
  });

  it('rejects old, unknown, and non-string dialects with an actionable message', () => {
    const rejected = [
      ...contract.dialects.rejected.flatMap(dialect => dialect.uris),
      'urn:example:draft-07',
      'http://json-schema.org/draft-07/schema#/',
      7,
    ];

    for (const declared of rejected) {
      let error: unknown;

      try {
        oracleProfile({ $schema: declared, type: 'object' });
      } catch (caught) {
        error = caught;
      }

      expect(error, String(declared)).toBeInstanceOf(UnsupportedDialectError);
      expect((error as UnsupportedDialectError).code).toBe('unsupported-dialect');

      for (const fragment of contract.dialects.rejectionMessageIncludes)
        expect((error as Error).message).toContain(fragment);
    }
  });

  it('rejects an unsupported dialect in an embedded resource but not in literal data', () => {
    const legacy = { $schema: 'http://json-schema.org/draft-04/schema#', type: 'integer' };

    expect(() => oracleProfile({ $defs: { Legacy: legacy } })).toThrow(UnsupportedDialectError);
    expect(oracleProfile({ properties: { value: { const: legacy } } }).dialect).toBe('draft-07');
    expect(oracleProfile({ properties: { value: { default: legacy } } }).dialect).toBe('draft-07');
  });

  it('applies reference siblings per dialect profile', () => {
    const document = (extra: Json = {}) =>
      property(
        { $ref: '#/$defs/Small', maximum: 5 },
        {
          $defs: { Small: { type: 'integer', minimum: 0 } },
          ...extra,
        }
      );

    // Unversioned and 2020-12 documents apply `maximum` beside `$ref`.
    expect(accepts(document(), 7)).toBe(false);
    expect(accepts(document({ $schema: DRAFT_2020_12 }), 7)).toBe(false);
    // A declared draft-07 document ignores it.
    expect(accepts(document({ $schema: DRAFT_07 }), 7)).toBe(true);

    for (const extra of [{}, { $schema: DRAFT_07 }, { $schema: DRAFT_2020_12 }])
      expect(accepts(document(extra), -1)).toBe(false);
  });

  it('skips inactive draft-07 reference siblings while checking definitions', () => {
    const legacy = { $schema: 'http://json-schema.org/draft-04/schema#' };
    const source = {
      $ref: '#/definitions/Name',
      definitions: { Name: { type: 'string' } },
      properties: { ignored: legacy },
    };
    const grade = createOracle({ ...source, $schema: DRAFT_07 });

    expect(grade('text').accepted).toBe(true);
    expect(grade(10).accepted).toBe(false);
    expect(() => createOracle(source)).toThrow(UnsupportedDialectError);
    expect(() => createOracle({ ...source, $schema: DRAFT_2020_12 })).toThrow(
      UnsupportedDialectError
    );
    expect(() =>
      createOracle({
        ...source,
        $schema: DRAFT_07,
        definitions: { ...source.definitions, Legacy: legacy },
      })
    ).toThrow(UnsupportedDialectError);
  });

  it('treats keywords from the other dialect as inactive', () => {
    const tuple = (extra: Json) =>
      property({ type: 'array', prefixItems: [{ type: 'string' }] }, extra);

    expect(accepts(tuple({}), [1])).toBe(true);
    expect(accepts(tuple({ $schema: DRAFT_07 }), [1])).toBe(true);
    expect(accepts(tuple({ $schema: DRAFT_2020_12 }), [1])).toBe(false);
  });
});

describe('oracle grading', () => {
  it('grades known-good and known-bad instances and reports error locations', () => {
    const grade = createOracle(property({ type: 'integer', minimum: 1 }));

    expect(grade({ value: 2 })).toEqual({ accepted: true, errors: [] });
    const rejected = grade({ value: 0 });

    expect(rejected.accepted).toBe(false);
    expect(rejected.errors).toContainEqual({
      instancePath: '/value',
      schemaPath: '#/properties/value/minimum',
      keyword: 'minimum',
    });
    expect(grade({}).errors.map(error => error.keyword)).toContain('required');
  });

  it('grades Unicode case folding in the shared leading flag case', () => {
    const row = cases('object').find(item => item.id === 'pattern-leading-unicode-case-folding')!;
    const grade = validatorForDeclaration(row.schema);

    for (const instance of row.instances)
      expect(grade(instance.input), JSON.stringify(instance.input)).toBe(instance.accepted);
  });

  it('reads one leading (?i) or (?s) group as flags and rejects other inline flags', () => {
    expect(accepts(property({ pattern: '(?i)^(asc|desc)$' }), 'DESC')).toBe(true);
    expect(accepts(property({ pattern: '(?s)^a.b$' }), 'a\nb')).toBe(true);
    expect(accepts(property({ pattern: '(?si)^a.b$' }), 'A\nB')).toBe(true);
    expect(accepts(property({ pattern: '^a.b$' }), 'a\nb')).toBe(false);
    expect(
      accepts(property({ type: 'object', patternProperties: { '(?i)^x$': false } }), { X: 1 })
    ).toBe(false);

    for (const pattern of ['(?m)^a', '^(?i)a', '(?i)(?s)a', '(?ii)a'])
      expect(() => validatorForDeclaration(property({ pattern })), pattern).toThrow(SyntaxError);
  });

  it('treats an empty enum as unsatisfiable', () => {
    expect(accepts(property({ enum: [] }), 'anything')).toBe(false);
  });

  it('preserves reference targets inside a schema with an empty enum', () => {
    const original = {
      type: 'object',
      properties: {
        disabled: { enum: [], allOf: [{ type: 'string' }] },
        name: { $ref: '#/properties/disabled/allOf/0' },
      },
    };

    for (const $schema of [DRAFT_07, DRAFT_2020_12]) {
      const grade = createOracle({ ...original, $schema });

      expect(grade({ name: 'text' }).accepted).toBe(true);
      expect(grade({ name: 5 }).accepted).toBe(false);
      expect(grade({ name: 'text', disabled: 'text' }).accepted).toBe(false);
    }
  });

  it('lets a declared draft-07 reference ignore an empty enum beside it', () => {
    const document = (extra: Json) =>
      property(
        { $ref: '#/definitions/S', enum: [] },
        { definitions: { S: { type: 'string' } }, ...extra }
      );

    // Siblings of `$ref` are ignored, so the reference alone decides.
    expect(accepts(document({ $schema: DRAFT_07 }), 'text')).toBe(true);
    expect(accepts(document({ $schema: DRAFT_07 }), 7)).toBe(false);
    // Unversioned and 2020-12 documents conjoin the empty enum, which accepts nothing.
    expect(accepts(document({}), 'text')).toBe(false);
    expect(accepts(document({ $schema: DRAFT_2020_12 }), 'text')).toBe(false);
  });

  it('compares multipleOf as exact decimals', () => {
    expect(exactDecimalMultiple(0.1, 0.3)).toBe(true);
    expect(exactDecimalMultiple(0.01, 19.99)).toBe(true);
    expect(exactDecimalMultiple(0.01, 0.075)).toBe(false);
    expect(exactDecimalMultiple(1e-8, 3e-7)).toBe(true);
    expect(exactDecimalMultiple(2, -4)).toBe(true);
    expect(exactDecimalMultiple(0, 1)).toBe(false);
    expect(exactDecimalMultiple(0.1, Number.POSITIVE_INFINITY)).toBe(false);
    expect(accepts(property({ type: 'number', multipleOf: 0.1 }), 0.3)).toBe(true);
    expect(accepts(property({ type: 'number', multipleOf: 0.1 }), 0.35)).toBe(false);
  });

  it('keeps unknown formats as annotations and applies known formats only to strings', () => {
    expect(accepts(property({ format: 'composio-custom' }), 'anything')).toBe(true);
    expect(accepts(property({ type: 'string', format: 'regex' }), '[')).toBe(true);
    expect(accepts(property({ type: 'string', format: 'json-pointer' }), 'text')).toBe(true);
    expect(accepts(property({ format: 'email' }), 3)).toBe(true);
    expect(accepts(property({ format: 'email' }), 'not-an-email')).toBe(false);
    expect(formatAnnotations(property({ type: 'string', format: 'uuid' }))).toEqual({
      '/properties/value': { format: 'uuid', type: 'string' },
    });
    expect(
      formatAnnotations(property({ type: 'string', format: 'email' }, { const: { format: 'uri' } }))
    ).toEqual({ '/properties/value': { format: 'email', type: 'string' } });
  });

  it('collects formats at active schema positions with escaped pointers', () => {
    const schema = {
      $schema: DRAFT_07,
      dependencies: { 'a/b~': { format: 'email' }, requires: ['other'] },
      prefixItems: [{ format: 'uuid' }],
    };

    expect(formatAnnotations(schema)).toEqual({
      '/dependencies/a~1b~0': { format: 'email' },
    });
  });

  it('asserts the ip format without zone identifiers', () => {
    const ip = property({ type: 'string', format: 'ip' });

    expect(accepts(ip, '192.0.2.1')).toBe(true);
    expect(accepts(ip, '2001:db8::1')).toBe(true);
    expect(accepts(ip, 'fe80::1%eth0')).toBe(false);
  });

  it('follows RFC 3339 for times: zone required, offsets valid, leap seconds at 23:59:60 UTC', () => {
    const rows: Array<[string, string, boolean]> = [
      ['time', '10:30:00Z', true],
      ['time', '10:30:00.123+05:30', true],
      ['time', '10:30:00-08:00', true],
      ['time', '10:30:00', false],
      ['time', '10:30:00+24:00', false],
      ['time', '23:59:60Z', true],
      ['time', '00:59:60+01:00', true],
      ['time', '23:59:60+01:00', false],
      ['time', '12:30:60Z', false],
      ['date-time', '2024-06-30T23:59:60Z', true],
      ['date-time', '2024-02-29T10:30:00+05:30', true],
      ['date-time', '2024-01-01T10:30:00', false],
      ['date-time', '2023-02-29T10:30:00Z', false],
    ];

    for (const [format, value, expected] of rows)
      expect(accepts(property({ type: 'string', format }), value), `${format} ${value}`).toBe(
        expected
      );
  });
});

describe('oracle against the shared corpus', () => {
  it('agrees with every pinned official-suite instance', () => {
    let graded = 0;

    for (const testCase of cases('official')) {
      const grade = validatorForDeclaration(testCase.schema);

      for (const instance of testCase.instances) {
        expect(grade(instance.input), `${testCase.id} ${JSON.stringify(instance.input)}`).toBe(
          instance.accepted
        );
        graded += 1;
      }
    }

    expect(graded).toBe(65);
  });

  it('matches the recorded Ajv answer for every format-profile case', () => {
    const recorded = cases('semantic').filter(testCase =>
      testCase.instances.some(instance => instance.ajv !== undefined)
    );

    expect(recorded.map(testCase => testCase.id).sort()).toEqual([
      'format-assertions-type-scoped',
      'format-date-time-assertions',
      'format-duration-boundaries',
      'format-email-assertions',
      'format-email-boundaries',
    ]);

    for (const testCase of recorded) {
      const grade = validatorForDeclaration(testCase.schema);

      for (const instance of testCase.instances)
        expect(grade(instance.input), `${testCase.id} ${JSON.stringify(instance.input)}`).toBe(
          instance.ajv?.accepted ?? instance.accepted
        );
    }
  });

  it('checks malformed keywords and schema positions against their metaschemas', () => {
    const drafts = { 'draft-07': new Ajv(), '2020-12': new Ajv2020() };
    const rows: { id: string; schema: Json | boolean }[] = rejections.cases.filter(
      row => row.error === 'invalid-keyword'
    );

    expect(rows.length).toBeGreaterThan(0);

    for (const { id, schema } of rows)
      expect(drafts[oracleProfile(schema).dialect].validateSchema(schema), id).toBe(false);
  });

  it('rejects every dialect-rejection row', () => {
    const rows = rejections.cases.filter(row => row.error === contract.dialects.rejectionError);

    expect(rows.length).toBeGreaterThan(0);

    for (const row of rows)
      expect(() => validatorForDeclaration(row.schema), row.id).toThrow(UnsupportedDialectError);
  });
});
