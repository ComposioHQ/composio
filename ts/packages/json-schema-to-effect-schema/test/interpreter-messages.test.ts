import type { OutputUnit } from '@cfworker/json-schema';
import { Option, Schema } from 'effect';
import { describe, expect, it, vi } from 'vitest';

// The interpreter reports property names only inside its message strings.
// These cases feed it messages it does not currently produce, to check that a
// change in its wording degrades a diagnostic instead of failing validation.
const reported: { errors: OutputUnit[] } = { errors: [] };
vi.mock('@composio/json-schema-to-zod/validation', () => ({
  createJsonSchemaValidator: () => () => ({ valid: false, errors: reported.errors }),
}));

const { jsonSchemaToEffectSchema } = await import('../src/index');

const unit = (keyword: string, error: string, instanceLocation = '#'): OutputUnit => ({
  keyword,
  keywordLocation: `#/${keyword}`,
  instanceLocation,
  error,
});

const issuesFor = (errors: OutputUnit[]) => {
  reported.errors = errors;
  let issues: ReadonlyArray<unknown> = [];
  const model = jsonSchemaToEffectSchema(
    { type: 'object' },
    {
      formatIssues: value => {
        issues = value;
        return value.map(issue => issue.message);
      },
    }
  );

  expect(Option.isNone(Schema.decodeUnknownOption(model)({}))).toBe(true);
  return issues;
};

describe('interpreter message drift', () => {
  it('keeps the child diagnostic when an unknown-property message changes', () => {
    expect(
      issuesFor([
        unit('additionalProperties', 'Unexpected property "extra".'),
        unit('false', 'False boolean schema.', '#/extra'),
      ])
    ).toEqual([{ code: 'false', message: 'False boolean schema.', path: ['extra'] }]);
  });

  it('drops a trailing unknown-property wrapper without its child', () => {
    expect(
      issuesFor([
        unit(
          'additionalProperties',
          'Property "extra" does not match additional properties schema.'
        ),
      ])
    ).toEqual([]);
  });

  it('reports a required failure at its location when the message changes', () => {
    expect(issuesFor([unit('required', 'A field is missing.', '#/nested')])).toEqual([
      { code: 'required', message: 'A field is missing.', path: ['nested'] },
    ]);
  });
});
