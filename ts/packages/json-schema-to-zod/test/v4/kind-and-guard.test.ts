import { interopZodObjectStrict } from '@langchain/core/utils/types';
import { afterEach, describe, expect, it } from 'vitest';
import * as z4 from 'zod/v4';

import { jsonSchemaToZod, jsonSchemaToZodShape } from '../../src/index';
import type { JsonSchema } from '../../src/types';
import { objectModel } from '../support/object-model';

const guarded: JsonSchema = {
  type: 'object',
  properties: {
    q: { type: 'string' },
    limit: { anyOf: [{ type: 'integer' }, { type: 'null' }] },
  },
  required: ['q'],
};

/** Asserts something about the object as a whole, which property models cannot state. */
const wholeObject: JsonSchema = { ...guarded, maxProperties: 2 };

const rejects = (schema: z4.ZodType, value: unknown) => {
  const result = schema.safeParse(value);

  expect(result.success).toBe(false);
  return result.success ? [] : result.error.issues;
};

describe('v4 kind and guard survival', () => {
  afterEach(() => {
    z4.config({ jitless: false });
  });

  it('keeps a guarded object root a ZodObject with its shape', () => {
    const parsed = jsonSchemaToZod(guarded);

    expect(parsed).toBeInstanceOf(z4.ZodObject);
    expect(Object.keys((parsed as z4.ZodObject).shape)).toEqual(['q', 'limit']);
    expect(parsed.safeParse({ q: 'cats', limit: null }).success).toBe(true);
    rejects(parsed, { q: 'cats', limit: 'ten' });
  });

  it('keeps the guard through describe, meta, and a definition clone', () => {
    const parsed = jsonSchemaToZod({ ...guarded, description: 'Search' }) as z4.ZodObject;
    const copies: z4.ZodType[] = [
      parsed.describe('Renamed'),
      parsed.meta({ title: 'Search' }),
      z4.core.clone(parsed, { ...parsed.def }),
    ];

    for (const copy of copies) {
      expect(copy).toBeInstanceOf(z4.ZodObject);
      rejects(copy, { q: 'cats', limit: 'ten' });
      expect(copy.safeParse({ q: 'cats' }).success).toBe(true);
    }

    expect(copies[0].description).toBe('Renamed');
    expect(copies[1].description).toBe('Search');
    expect(copies[1].meta()?.title).toBe('Search');
  });

  it('keeps property assertions in a structural framework clone', () => {
    const strict = objectModel(interopZodObjectStrict(objectModel(jsonSchemaToZod(guarded)), true));

    expect(strict.safeParse({ q: 'cats', limit: null }).success).toBe(true);
    rejects(strict, { q: 'cats', limit: 'ten' });
    rejects(strict, { q: 'cats', extra: true });
  });

  it('rejects a structural clone that would drop an assertion about the whole object', () => {
    const parsed = objectModel(jsonSchemaToZod(wholeObject));

    for (const edit of [
      () => interopZodObjectStrict(parsed, true),
      () => z4.core.clone(parsed, { ...parsed.def, catchall: z4.never() }),
    ])
      expect(edit).toThrow('Edit the JSON Schema source and convert it again');
  });

  it('composes refinements and wrappers with the source assertions', () => {
    const parsed = jsonSchemaToZod(wholeObject);
    // SAFETY: refinements run only on values the source accepts, which have a string `q`.
    const refined = parsed.refine(value => (value as { q: string }).q !== 'dogs', 'No dogs');

    expect(rejects(refined, { q: 'dogs' })).toMatchObject([{ message: 'No dogs' }]);
    rejects(refined, { q: 1 });
    expect(refined.safeParse({ q: 'cats' }).success).toBe(true);
    expect(z4.toJSONSchema(refined)).toMatchObject({ maxProperties: 2 });

    expect(parsed.optional().parse(undefined)).toBeUndefined();
    rejects(parsed.nullable(), { q: 1 });
    rejects(z4.array(parsed), [{ q: 'cats' }, {}]);
  });

  it.each([{ jitless: true }, { jitless: false }])(
    'runs a guarded property under the object parser with jitless $jitless',
    ({ jitless }) => {
      z4.config({ jitless });
      // A raw shape guards each property on its own, so the enclosing object
      // is the plain `z.object()` a framework builds and the guard runs from
      // inside its property loop.
      const shape = jsonSchemaToZodShape({
        type: 'object',
        properties: {
          handle: { $ref: '#/$defs/handle' },
          count: { type: 'integer' },
        },
        $defs: { handle: { type: 'string', pattern: '^[a-z]+$' } },
      });
      const parsed = z4.object(shape);

      for (let round = 0; round < 3; round++) {
        expect(parsed.safeParse({ handle: 'ok', count: 1 }).success).toBe(true);
        const issues = rejects(parsed, { handle: 'NO', count: 1 });

        expect(issues.map(issue => [issue.code, issue.path])).toEqual([['custom', ['handle']]]);
      }
    }
  );

  it('reports exactly one issue when the guard fails', () => {
    const parsed = jsonSchemaToZod({
      type: 'object',
      properties: { x: { type: 'string', default: 'generated' } },
      required: ['x'],
    });
    const issues = rejects(parsed, {});

    expect(issues).toHaveLength(1);
    expect(issues[0].code).toBe('custom');
    expect(issues[0].path).toEqual(['x']);
  });

  it('retains property assertions, references included, when the model is extended', () => {
    const source = {
      type: 'object' as const,
      properties: { ref: { $ref: '#/$defs/n' } },
      $defs: { n: { type: 'number' as const, minimum: 1 } },
    };
    const parsed = objectModel(jsonSchemaToZod(source));
    const extended = parsed.extend({ more: z4.string().optional() });

    rejects(extended, { ref: 0 });
    expect(extended.safeParse({ ref: 2, more: 'x' }).success).toBe(true);
  });

  it('validates without filling in defaults when zod runs the schema backward', () => {
    const parsed = jsonSchemaToZod({
      type: 'object',
      properties: { q: { type: 'string' }, page: { type: 'integer', default: 1 } },
    });

    expect(parsed.decode({ q: 'cats' })).toEqual({ q: 'cats', page: 1 });
    expect(parsed.encode({ q: 'cats' })).toEqual({ q: 'cats' });
    expect(parsed.safeEncode({ q: 1 }).success).toBe(false);
  });
});
