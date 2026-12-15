import { Option, Schema } from 'effect';
import { describe, expect, it, vi } from 'vitest';
import { jsonSchemaToEffectSchema, type JsonSchemaValidationIssue } from '../src/index';
import { loadRejectionCases } from '../../core/test/fixtures/json-schema-conversion/corpus';

const issuesFor = (schema: Record<string, unknown>, input: unknown) => {
  let issues: ReadonlyArray<JsonSchemaValidationIssue> = [];
  const model = jsonSchemaToEffectSchema(schema, {
    formatIssues: value => {
      issues = value;
      return value.map(issue => issue.message);
    },
  });

  expect(Option.isNone(Schema.decodeUnknownOption(model, { errors: 'all' })(input))).toBe(true);
  return issues;
};

describe('source validation diagnostics', () => {
  it('groups empty, quoted and escaped unknown property names without truncating them', () => {
    expect(
      issuesFor({ type: 'object', additionalProperties: false }, { '': 1, 'a"b': 2, 'slash/~': 3 })
    ).toEqual([
      {
        code: 'unrecognized_keys',
        keys: ['', 'a"b', 'slash/~'],
        message: 'Unknown keys: , a"b, slash/~',
        path: [],
      },
    ]);
  });
  it('reports a missing empty property name at its own path', () => {
    expect(
      issuesFor({ type: 'object', required: [''], properties: { '': { type: 'string' } } }, {})
    ).toContainEqual(expect.objectContaining({ code: 'required', path: [''] }));
  });
  it('preserves tuple indexes and escaped nested object paths', () => {
    const schema = {
      type: 'array',
      items: [
        { type: 'object', properties: { 'a/~': { type: 'string' } }, additionalProperties: false },
      ],
    };

    expect(issuesFor(schema, [{ 'a/~': 1, extra: true }])).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'type', path: [0, 'a/~'] }),
        expect.objectContaining({ code: 'unrecognized_keys', keys: ['extra'], path: [0] }),
      ])
    );
  });
  it('restores authored pattern paths when reporting nested unknown properties', () => {
    const schema = {
      type: 'object',
      patternProperties: { '^x/~': { type: 'object', additionalProperties: false } },
      additionalProperties: false,
    };

    expect(issuesFor(schema, { 'x/~': { bad: 1 } })).toContainEqual(
      expect.objectContaining({ code: 'unrecognized_keys', keys: ['bad'], path: ['x/~'] })
    );
  });
  it('retains a generic failure when a custom formatter suppresses all messages', () => {
    const decode = Schema.decodeUnknownExit(
      jsonSchemaToEffectSchema({ type: 'string' }, { formatIssues: () => [] })
    );

    expect(String(decode(1))).toContain('Input does not match the JSON schema.');
  });
  it.each([new Error('getter failed'), 'getter failed'])(
    'contains failures raised while reading caller data (%s)',
    failure => {
      const input = Object.defineProperty({}, 'value', {
        enumerable: true,
        get: () => {
          throw failure;
        },
      });
      const decode = Schema.decodeUnknownOption(
        jsonSchemaToEffectSchema({ type: 'object', properties: { value: { type: 'string' } } })
      );

      expect(() => decode(input)).not.toThrow();
      expect(Option.isNone(decode(input))).toBe(true);
    }
  );
});

describe('safe pattern enforcement', () => {
  it('does not interpret constraint-shaped data in unreferenced extensions', () => {
    const decode = Schema.decodeUnknownOption(
      jsonSchemaToEffectSchema({
        type: 'object',
        properties: { value: { type: 'integer' } },
        x: { $dynamicRef: '#unused', pattern: '^(?=(a+)+$)a+$' },
      })
    );

    expect(Option.isSome(decode({ value: 1 }))).toBe(true);
  });
  it('never sends supported nested quantifiers to native matching, including error formatting', () => {
    const pattern = '^(a+)+$';
    // oxlint-disable-next-line typescript/unbound-method -- invoked below with the original RegExp receiver
    const original = RegExp.prototype.exec;
    const spy = vi.spyOn(RegExp.prototype, 'exec').mockImplementation(function (
      this: RegExp,
      input: string
    ) {
      if (this.source === pattern && input.length > 1000) throw new Error('unsafe native match');

      return original.call(this, input);
    });

    try {
      const key = 'a'.repeat(10000) + '!';

      expect(
        issuesFor(
          {
            type: 'object',
            patternProperties: { [pattern]: { type: 'integer' } },
            additionalProperties: false,
          },
          { [key]: 1 }
        )
      ).toContainEqual(expect.objectContaining({ code: 'unrecognized_keys', keys: [key] }));
      const decode = Schema.decodeUnknownOption(
        jsonSchemaToEffectSchema({ type: 'string', pattern })
      );

      expect(Option.isNone(decode(key))).toBe(true);
    } finally {
      spy.mockRestore();
    }
  });
  it('enforces bounded lookarounds without widening values beyond the authored length', () => {
    const decode = Schema.decodeUnknownOption(
      jsonSchemaToEffectSchema({ type: 'string', pattern: '^(?=.*a)a+$', maxLength: 1000 })
    );

    expect(Option.isSome(decode('aaa'))).toBe(true);
    expect(Option.isNone(decode('b'))).toBe(true);
    expect(Option.isNone(decode('a'.repeat(1001)))).toBe(true);
  });
  it.each(loadRejectionCases())('rejects shared unsupported construction $id', ({ schema }) => {
    expect(() => jsonSchemaToEffectSchema(schema)).toThrow();
  });
});
