import { describe, expect, it } from 'vitest';

import { jsonSchemaToZod } from '../src';
import { ASSERTED_FORMATS } from '../src/contract-constants';
import formatCases from '../../../../test/fixtures/json-schema/format-cases.json';

const answers = [
  ...Object.entries(formatCases.formats).map(([name, cases]) => ({ format: name, cases })),
  ...Object.entries(formatCases.encodings).map(([name, cases]) => ({
    contentEncoding: name,
    cases,
  })),
];

describe('shared format cases', () => {
  it('cover exactly the asserted formats', () => {
    expect(Object.keys(formatCases.formats).sort()).toEqual([...ASSERTED_FORMATS].sort());
  });

  it.each(answers)('match $format$contentEncoding', ({ cases, ...schema }) => {
    const model = jsonSchemaToZod(schema);

    const accepts = (value: string) => model.safeParse(value).success;

    expect(cases.accepted.filter(value => !accepts(value))).toEqual([]);
    expect(cases.rejected.filter(accepts)).toEqual([]);
  });

  it.each(formatCases.annotations)('treat %s as an annotation', format => {
    expect(jsonSchemaToZod({ format }).safeParse('\u0000 {[').success).toBe(true);
  });
});
