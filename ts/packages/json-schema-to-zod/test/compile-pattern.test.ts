import { describe, expect, it } from 'vitest';

import { InvalidPatternError } from '../src/index';
import { MAX_PATTERN_LENGTH, compilePattern } from '../src/utils/compile-pattern';
import type { JsonSchema } from '../src/types';
import { builders } from './support/builders';

const invalidPatternAt = (build: () => unknown): InvalidPatternError => {
  try {
    build();
  } catch (error) {
    expect(error).toBeInstanceOf(InvalidPatternError);
    return error as InvalidPatternError;
  }

  throw new Error('expected conversion to fail');
};

describe('compilePattern', () => {
  it('compiles a valid pattern into an equivalent RegExp', () => {
    const regex = compilePattern('pattern', '^[a-z]+$', { path: [] });

    expect(regex.test('abc')).toBe(true);
    expect(regex.test('ABC')).toBe(false);
  });

  it('turns a RegExp SyntaxError into an InvalidPatternError that keeps the cause', () => {
    const error = invalidPatternAt(() =>
      compilePattern('pattern', '(', { path: ['properties', 'name'] })
    );

    expect(error.reason).toBe('syntax');
    expect(error.path).toEqual(['properties', 'name']);
    expect(error.cause).toBeInstanceOf(SyntaxError);
    expect(error.message).toContain('at properties.name');
  });

  it('rejects patterns above the length cap', () => {
    const error = invalidPatternAt(() =>
      compilePattern('pattern', 'a'.repeat(MAX_PATTERN_LENGTH + 1), { path: [] })
    );

    expect(error.reason).toBe('too-long');
    expect(error.message).toContain('<root>');
  });

  it.each([
    ['(?i)^(asc|desc)$', ['asc', 'ASC', 'Desc'], ['x', 'ascending']],
    ['(?s)^a.b$', ['a\nb', 'a\u2028b', 'a-b'], ['A\nb', 'ab']],
    ['(?is)^a.b$', ['A\nB', 'a-b'], ['a\n\nb']],
    ['(?si)^[a-c].$', ['B\r', 'c\n'], ['d\n']],
    ['(?i)^\\x41\\u0062[^c]$', ['aBd', 'Abd'], ['abC']],
  ])('applies the leading flag group of %j to the whole pattern', (pattern, accepted, rejected) => {
    const regex = compilePattern('pattern', pattern, { path: [] });

    expect(regex.matcher.kind).toBe('linear');

    for (const value of accepted) expect(regex.test(value), JSON.stringify(value)).toBe(true);

    for (const value of rejected) expect(regex.test(value), JSON.stringify(value)).toBe(false);
  });

  it('applies the leading flag group on the bounded backtracking fallback', () => {
    const regex = compilePattern('pattern', '(?is)^(?=a.b)a.B$', { path: [], maxLength: 3 });

    expect(regex.matcher.kind).toBe('backtracking');
    expect(regex.test('A\nb')).toBe(true);
    expect(regex.test('a\nc')).toBe(false);
  });

  it('uses Unicode folding for linear and bounded patterns while retaining legacy escapes', () => {
    const linear = compilePattern('pattern', '(?i)^ks$', { path: [] });
    const bounded = compilePattern('pattern', String.raw`(?i)^(?=k)k\_s$`, {
      path: [],
      maxLength: 3,
    });

    expect(linear.test('Kſ')).toBe(true);
    expect(bounded.test('K_ſ')).toBe(true);
    expect(bounded.exec('K_ſ')?.[0]).toBe('K_ſ');
    expect(bounded.test('K_x')).toBe(false);
  });

  it('accepts a leading flag group on a patternProperties key', () => {
    const regex = compilePattern('patternProperties', '(?i)^x-', { path: [] });

    expect(regex.matcher.kind).toBe('linear');
    expect(regex.test('X-Rate')).toBe(true);
    expect(regex.test('y-rate')).toBe(false);
  });

  it('keeps the authored flag group in the RegExp source', () => {
    const regex = compilePattern('pattern', '(?i)^(asc|desc)$', { path: [] });

    expect(regex.source).toBe('(?i)^(asc|desc)$');
    expect(regex.exec('DESC')?.[1]).toBe('DESC');
  });

  it.each(['(?m)x', '^(?i)a', '(?i:a)', '(?-i)a', '(?ii)a', '(?x)a', '(?i)(?s)a', '(?I)a'])(
    'rejects the non-portable inline flag syntax %j',
    pattern => {
      for (const keyword of ['pattern', 'patternProperties'] as const) {
        const error = invalidPatternAt(() =>
          compilePattern(keyword, pattern, { path: ['properties', 'value'] })
        );

        expect(['syntax', 'unsupported']).toContain(error.reason);
        expect(error.pattern).toBe(pattern);
        expect(error.message).toContain(JSON.stringify(pattern));
      }
    }
  );

  it('appends the patternProperties key to the reported path', () => {
    const error = invalidPatternAt(() =>
      compilePattern('patternProperties', '[', { path: ['properties', 'tags'] })
    );

    expect(error.reason).toBe('syntax');
    expect(error.path).toEqual(['properties', 'tags', 'patternProperties', '[']);
  });
});

describe.each(builders)('jsonSchemaToZod pattern guard ($name)', builder => {
  it('reports a malformed property pattern with its path instead of a raw SyntaxError', () => {
    const error = invalidPatternAt(() =>
      builder.convert({
        type: 'object',
        properties: { name: { type: 'string', pattern: '(' } },
      })
    );

    expect(error).not.toBeInstanceOf(SyntaxError);
    expect(error.keyword).toBe('pattern');
    expect(error.pattern).toBe('(');
    expect(error.message).toContain('at properties.name');
  });

  it('reports a typeless pattern with the path of the node carrying it', () => {
    const error = invalidPatternAt(() =>
      builder.convert({
        type: 'object',
        properties: { slug: { pattern: '[' } },
      })
    );

    expect(error.path).toEqual(['properties', 'slug']);
  });

  it('reports a malformed patternProperties key with its path', () => {
    const error = invalidPatternAt(() =>
      builder.convert({
        type: 'object',
        properties: {
          labels: {
            type: 'object',
            patternProperties: { '^x-(': { type: 'string' } },
          },
        },
      })
    );

    expect(error.keyword).toBe('patternProperties');
    expect(error.path).toEqual(['properties', 'labels', 'patternProperties', '^x-(']);
    expect(error.message).toContain('at properties.labels.patternProperties.^x-(');
  });

  it('keeps compiling quantified groups that backtrack linearly', () => {
    const schema = builder.convert({
      type: 'object',
      properties: { version: { type: 'string', pattern: '^(\\d+\\.)*\\d+$' } },
      required: ['version'],
    });

    expect(schema.safeParse({ version: '1.2.3' }).success).toBe(true);
    expect(schema.safeParse({ version: '42' }).success).toBe(true);
    expect(schema.safeParse({ version: '1.2.' }).success).toBe(false);
    expect(schema.safeParse({ version: 'v1' }).success).toBe(false);
  });

  it('emits the authored pattern, leading flag group included, in JSON Schema output', () => {
    const source: JsonSchema = {
      type: 'object',
      properties: { order: { type: 'string', pattern: '(?i)^(asc|desc)$' } },
      required: ['order'],
    };
    // A shape field has no retained source schema, so Zod renders the
    // pattern from `RegExp.source`.
    const fromShape = builder.objectFromShape(builder.convertShape(source));

    for (const schema of [builder.convert(source), fromShape]) {
      expect(schema.safeParse({ order: 'DESC' }).success).toBe(true);
      expect(schema.safeParse({ order: 'up' }).success).toBe(false);
      expect(builder.toJsonSchema(schema)).toMatchObject({
        properties: { order: { pattern: '(?i)^(asc|desc)$' } },
      });
    }
  });

  it('still enforces valid patterns', () => {
    const schema = builder.convert({
      type: 'object',
      properties: {
        id: { type: 'string', pattern: '^[a-z]{3}-\\d+$' },
        meta: { type: 'object', patternProperties: { '^x-': { type: 'number' } } },
      },
      required: ['id'],
    });

    expect(schema.safeParse({ id: 'abc-42', meta: { 'x-rate': 1 } }).success).toBe(true);
    expect(schema.safeParse({ id: 'ABC-42' }).success).toBe(false);
    expect(schema.safeParse({ id: 'abc-42', meta: { 'x-rate': 'one' } }).success).toBe(false);
  });
});
