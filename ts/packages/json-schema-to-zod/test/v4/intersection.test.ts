import { describe, expect, it } from 'vitest';
import * as z4 from 'zod/v4';

import { jsonSchemaToZod as toV3 } from '../../src/index';
import { jsonSchemaToZod as toV4 } from '../../src/v4';
import type { JsonSchema } from '../../src/types';

describe('v4 intersections', () => {
  const conflicting: JsonSchema = {
    allOf: [
      { type: 'object', properties: { a: { type: 'string', default: 'left' } } },
      { type: 'object', properties: { a: { type: 'string', default: 'right' } } },
    ],
  };

  it('rejects conflicting default materialization at construction', () => {
    expect(() =>
      z4.intersection(z4.any().prefault('left'), z4.any().prefault('right')).safeParse(undefined)
    ).toThrow('Unmergable intersection');
    expect(() => toV3(conflicting)).toThrow('Unsupported conflicting JSON Schema defaults');
    expect(() => toV4(conflicting)).toThrow('Unsupported conflicting JSON Schema defaults');
  });

  it('suppresses conflicting annotations while preserving source-valid arguments', () => {
    for (const convert of [toV3, toV4]) {
      const model = convert(conflicting, { withoutDefaults: true }).describe('conflict');
      expect(model.parse({})).toEqual({});
      expect(model.parse({ a: 'same' })).toEqual({ a: 'same' });
      expect(model.safeParse({ a: 1 }).success).toBe(false);
    }
  });
});
