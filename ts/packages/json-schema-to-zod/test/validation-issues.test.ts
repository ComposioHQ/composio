import type { OutputUnit } from '@cfworker/json-schema';
import { describe, expect, it } from 'vitest';

import { validationIssues } from '../src/validation';

const unit = (keyword: string, error: string, instanceLocation = '#'): OutputUnit => ({
  keyword,
  keywordLocation: `#/${keyword}`,
  instanceLocation,
  error,
});

// The interpreter reports property names only inside its message strings.
// These cases use messages it does not currently produce, to check that a
// change in its wording degrades a diagnostic instead of failing validation.
describe('interpreter message drift', () => {
  it('keeps the child diagnostic when an unknown-property message changes', () => {
    expect(
      validationIssues(
        [
          unit('additionalProperties', 'Unexpected property "extra".'),
          unit('false', 'False boolean schema.', '#/extra'),
        ],
        { extra: 1 }
      )
    ).toEqual([{ code: 'false', message: 'False boolean schema.', path: ['extra'] }]);
  });

  it('still reports an invalid value whose only error is an unknown-property wrapper', () => {
    expect(
      validationIssues(
        [
          unit(
            'additionalProperties',
            'Property "extra" does not match additional properties schema.'
          ),
        ],
        { extra: 1 }
      )
    ).toEqual([{ code: 'schema', message: 'Input does not match the JSON schema.', path: [] }]);
  });

  it('reports a failure at the root when its location is not a pointer', () => {
    expect(validationIssues([unit('type', 'Wrong type.', '#nested')], 1)).toEqual([
      { code: 'type', message: 'Wrong type.', path: [] },
    ]);
  });

  it('reports a required failure at its location when the message changes', () => {
    expect(
      validationIssues([unit('required', 'A field is missing.', '#/nested')], { nested: {} })
    ).toEqual([{ code: 'required', message: 'A field is missing.', path: ['nested'] }]);
  });
});
