import { afterEach, describe, expect, it, vi } from 'vitest';

import { backend } from '../src/backend/zod';
import { parseObjectShape } from '../src/parsers/parse-object-shape';
import type { JsonSchemaObject } from '../src/types';

afterEach(() => {
  vi.restoreAllMocks();
});

/**
 * Counts how many whole-schema guards a shape parse attaches. A permissive
 * property ($ref, typeless constraints) gets its guard from the permissive
 * branch of `selectParser`, so the shape parser must not attach the identical
 * guard a second time; a whole-schema property that parses normally still
 * needs the property-level guard, and a plain property needs none.
 */
const attachmentsOf = (schema: JsonSchemaObject): number => {
  const attachGuard = vi.spyOn(backend, 'attachGuard');

  parseObjectShape(schema, { path: [], seen: new Map(), root: schema });
  return attachGuard.mock.calls.length;
};

/**
 * Whether a typeless `{ not: { type: 'string' } }` property, replaced by a
 * `parserOverride` with an unconstrained schema, accepts `value`. The override
 * skips the parser that would guard the property, so the shape parser must
 * still guard it.
 */
const overrideAccepts = (value: unknown): boolean => {
  const schema: JsonSchemaObject = { properties: { p: { not: { type: 'string' } } } };
  const shape = parseObjectShape(schema, {
    path: [],
    seen: new Map(),
    root: schema,
    parserOverride: node => ('not' in node ? backend.any() : undefined),
  });

  return shape.p.safeParse(value).success;
};

describe('parseObjectShape guard attachments', () => {
  it('attaches the guard once for a permissive $ref property', () => {
    const attachments = attachmentsOf({
      properties: { p: { $ref: '#/$defs/x' } },
      $defs: { x: { type: 'string' } },
    });

    expect(attachments).toBe(1);
  });

  it('attaches the guard once for a typeless permissive property', () => {
    const attachments = attachmentsOf({
      properties: { p: { properties: { a: { type: 'string' } } } },
    });

    expect(attachments).toBe(1);
  });

  it('attaches the guard once for a whole-schema property that parses normally', () => {
    const attachments = attachmentsOf({
      properties: { p: { type: 'array', uniqueItems: true } },
    });

    expect(attachments).toBe(1);
  });

  it('attaches no guard for a plain property', () => {
    const attachments = attachmentsOf({ properties: { p: { type: 'string' } } });

    expect(attachments).toBe(0);
  });
});

describe('parseObjectShape with a parserOverride', () => {
  it('keeps the guard on a permissive property the override replaces', () => {
    expect(overrideAccepts('text')).toBe(false);
    expect(overrideAccepts(1)).toBe(true);
  });
});
