import { describe, expect, it } from 'vitest';
import * as z4 from 'zod/v4';
import { jsonSchemaToZod } from '../src/convert';
import { backend } from '../src/backend/zod';
import { parseObjectShape } from '../src/parsers/parse-object-shape';
import { parseOneOf } from '../src/parsers/parse-one-of';
import { builders } from './support/builders';

describe.each(builders)('static parser contracts ($name)', builder => {
  it('checks scientific-notation decimal multiples without losing integer scale', () => {
    const model = builder.convert({ type: 'number', multipleOf: 1e20 });

    expect(model.safeParse(1e21).success).toBe(true);
    expect(model.safeParse(-1e21).success).toBe(true);
    expect(model.safeParse(1.01e21).success).toBe(false);
  });

  it('preserves the readonly object output contract', () => {
    const model = builder.convert({
      type: 'object',
      properties: { value: { type: 'integer' } },
      readOnly: true,
    });
    const output = model.parse({ value: 1 });

    expect(output).toEqual({ value: 1 });
    expect(Object.isFrozen(output)).toBe(true);
  });
});

describe('parser contexts', () => {
  it(`raw shapes resolve local definitions when the caller omits a document context`, () => {
    const shape = parseObjectShape(
      {
        type: 'object',
        properties: { value: { $ref: '#/$defs/Count' } },
        $defs: { Count: { type: 'integer', minimum: 2 } },
      },
      {
        path: [],
        seen: new Map(),
      }
    );

    expect(backend.run(shape.value, 2)).toEqual({ success: true, data: 2 });
    expect(backend.run(shape.value, 1).success).toBe(false);
  });

  it(`oneOf errors respect branch guards when a caller override accepts extra native values`, () => {
    const source = { oneOf: [{ type: 'string' as const }, { type: 'number' as const }] };
    const model = parseOneOf(source, {
      path: [],
      seen: new Map(),
      root: source,
      parserOverride: schema => (schema.type === 'string' ? backend.any() : undefined),
    });

    expect(backend.run(model, 'valid')).toEqual({ success: true, data: 'valid' });
    const result = backend.run(model, false);

    expect(result.success).toBe(false);

    if (result.success) throw new Error('Expected invalid oneOf');

    expect(result.failure.issues).toMatchObject([
      { code: 'invalid_union', message: 'Invalid input: Should pass single schema' },
    ]);
  });
});

describe('native parser override diagnostics', () => {
  it('forwards a selected oneOf branch error without replacing its message', () => {
    const model = jsonSchemaToZod(
      { oneOf: [{ type: 'string' }, { type: 'number' }] },
      {
        parserOverride: schema =>
          schema.type === 'string'
            ? z4.string().refine(value => value.length > 2, 'Caller rejected a short string')
            : undefined,
      }
    );
    const result = model.safeParse('x');

    expect(result.success).toBe(false);

    if (result.success) throw new Error('Expected override rejection');

    expect(result.error.issues).toMatchObject([{ message: 'Caller rejected a short string' }]);
    expect(model.safeParse('valid').success).toBe(true);
  });
});
