import { describe, expect, it } from 'vitest';
import { z } from 'zod/v3';
import { z as z4 } from 'zod/v4';
import { zodObjectSchemaToJsonSchema, zodSchemaToJsonSchema } from '../../src/utils/zodSchema';

describe('native schema export', () => {
  it('rejects a Zod 3 schema with one actionable message', () => {
    expect(() => zodSchemaToJsonSchema(z.string(), 'Arguments')).toThrow(
      'Custom tool schemas must use Zod 4; Zod 3 schemas are no longer converted. ' +
        'Rebuild the schema with zod >= 4.1.13, or pass a JSON Schema document directly.'
    );
    expect(() => zodSchemaToJsonSchema(z.object({}) as never)).toThrow(
      'Custom tool schemas must use Zod 4'
    );
  });

  it('exports a Zod 4 object with no required fields', () => {
    expect(zodObjectSchemaToJsonSchema(z4.object({ optional: z4.string().optional() }))).toEqual({
      type: 'object',
      properties: { optional: { type: 'string' } },
    });
  });

  it('rejects a Zod 3 object schema at the object boundary', () => {
    expect(() => zodObjectSchemaToJsonSchema(z.object({}))).toThrow(
      'Custom tool schemas must use Zod 4'
    );
  });
});
