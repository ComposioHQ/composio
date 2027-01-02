import { describe, expect, it } from 'vitest';
import * as z4 from 'zod/v4';

import { jsonSchemaToZod } from '../../src/index';
import type { JsonSchema } from '../../src/types';
import { loadObjectCases, loadStrictCases } from '../fixtures/corpus';

const everyCase = [
  ...loadObjectCases().map(({ id, schema }) => ({
    id: `object:${id}`,
    schema,
    constructionError: undefined,
  })),
  ...loadStrictCases().map(({ id, schema, constructionError }) => ({
    id: `strict:${id}`,
    schema,
    constructionError,
  })),
];

describe('v4 JSON Schema rendering', () => {
  describe.each(['input', 'output'] as const)('with io %s', io => {
    it.each(everyCase)('renders $id', testCase => {
      const { schema } = testCase;

      if (testCase.constructionError) {
        expect(() => jsonSchemaToZod(schema)).toThrow(
          {
            'unresolved-reference': /Unresolved JSON Schema reference/,
            'nonproductive-reference-cycle':
              /Unsupported JSON Schema reference cycle without input progress/,
            'invalid-keyword': /Invalid JSON Schema required: expected /,
            'invalid-schema-map': /Invalid JSON Schema properties: expected an object/,
          }[testCase.constructionError]
        );
        return;
      }

      const converted = jsonSchemaToZod(schema);

      expect(() => z4.toJSONSchema(converted, { io })).not.toThrow();
    });
  });
});

describe('native annotation cloning', () => {
  it('preserves source assertions after meta and describe clones', () => {
    const source: JsonSchema = {
      type: 'object',
      properties: { value: { type: 'integer' } },
      required: ['value'],
      oneOf: [{ properties: { value: { maximum: 3 } } }, { properties: { value: { minimum: 8 } } }],
    };
    const converted = jsonSchemaToZod(source).meta({ title: 'Annotated' }).describe('Updated');

    expect(() => z4.toJSONSchema(converted)).not.toThrow();
    expect(converted.safeParse({ value: 5 }).success).toBe(false);
    expect(converted.safeParse({ value: 2 }).success).toBe(true);
  });
});
