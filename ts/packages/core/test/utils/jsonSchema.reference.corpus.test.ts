import { describe, expect, it } from 'vitest';
import { dereferenceJsonSchema } from '../../src/utils/jsonSchema';
import { JsonSchemaRefResolutionError } from '../../src/errors';
import { loadReferenceCases } from '../fixtures/json-schema-conversion/corpus';

describe('canonical reference contracts', () => {
  it.each(loadReferenceCases())('$id', testCase => {
    const source = structuredClone(testCase.schema);

    const run = () => dereferenceJsonSchema(source, { onUnresolved: testCase.strategy });

    if (testCase.error) expect(run).toThrow(JsonSchemaRefResolutionError);
    else expect(run()).toEqual(testCase.expected);

    expect(source).toEqual(testCase.schema);
  });
});
