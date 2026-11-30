import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod/v3';
import { z as z4 } from 'zod/v4';

const producer = vi.hoisted(() => ({ broken: false, bareObject: false }));
vi.mock('zod-to-json-schema', async importOriginal => {
  const actual = await importOriginal<typeof import('zod-to-json-schema')>();
  return {
    ...actual,
    default: (...args: Parameters<typeof actual.default>) =>
      producer.broken
        ? {}
        : producer.bareObject
          ? { definitions: { schema: { type: 'object' } } }
          : actual.default(...args),
  };
});
import { zodObjectSchemaToJsonSchema, zodSchemaToJsonSchema } from '../../src/utils/zodSchema';

describe('native schema export failures', () => {
  it('reports a malformed upstream named-definition response', () => {
    producer.broken = true;
    try {
      expect(() => zodSchemaToJsonSchema(z.string(), 'Arguments')).toThrow(
        'Expected definition "Arguments"'
      );
    } finally {
      producer.broken = false;
    }
  });

  it('exports a Zod 4 object with no required fields', () => {
    expect(zodObjectSchemaToJsonSchema(z4.object({ optional: z4.string().optional() }))).toEqual({
      type: 'object',
      properties: { optional: { type: 'string' } },
    });
  });

  it('normalizes a native object producer that omits its empty property map', () => {
    producer.bareObject = true;
    try {
      expect(zodObjectSchemaToJsonSchema(z.object({}))).toEqual({ type: 'object', properties: {} });
    } finally {
      producer.bareObject = false;
    }
  });
});
