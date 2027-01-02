import { describe, expect, it } from 'vitest';
import cases from '../../../../test/fixtures/json-schema/pattern-cases.json';
import { compilePattern, InvalidPatternError } from '../src/utils/compile-pattern';

describe.each(cases)('$id', row => {
  it.each(['pattern', 'patternProperties'] as const)('enforces %s', keyword => {
    const compile = () => compilePattern(keyword, row.pattern, { path: [], maxLength: 1000 });

    if (row.unsupported || (keyword === 'patternProperties' && row.pattern.includes('(?='))) {
      expect(compile).toThrow(InvalidPatternError);
      return;
    }

    if (!row.accepted || !row.rejected) throw new Error(`Missing examples for ${row.id}`);

    const regex = compile();

    expect(regex.source).toBe(row.pattern);

    for (const value of row.accepted) expect(regex.test(value), JSON.stringify(value)).toBe(true);

    for (const value of row.rejected) expect(regex.test(value), JSON.stringify(value)).toBe(false);
  });
});

it('retains the input spelling of folded boundary matches and optional captures', () => {
  const pattern = compilePattern('pattern', String.raw`(?i)\b(k)(s)?\b`, { path: [] });
  const result = pattern.exec('!Kſ!');

  expect(result?.input).toBe('!Kſ!');
  expect(result?.slice()).toEqual(['Kſ', 'K', 'ſ']);
  expect(pattern.exec('K')?.slice()).toEqual(['K', 'K', undefined]);
  expect(pattern.exec('!')).toBeNull();
});

it('bounds cached programs independently of schema-specific limits', () => {
  const key = String.raw`^(?=a)a$`;

  const compile = () => compilePattern('pattern', key, { path: [], maxLength: 1 });

  const first = compile();

  expect(compile().matcher).toBe(first.matcher);
  expect(() => compilePattern('pattern', key, { path: [] })).toThrow(InvalidPatternError);

  for (let i = 0; i < 256; i++) compilePattern('pattern', '^cache' + i, { path: [] });

  expect(compile().matcher).not.toBe(first.matcher);
});

it('counts code points and nested fixed groups in lookbehind', () => {
  const compile = (pattern: string) =>
    compilePattern('pattern', pattern, { path: [], maxLength: 100 });

  expect(compile('(?<=(?:😀){2}|ab)c').test('😀😀c')).toBe(true);
  expect(compile('(?<=x{2})c').test('xxc')).toBe(true);
  expect(() => compile('(?<=a|bb|c)x')).toThrow(InvalidPatternError);
  expect(compile(String.raw`(?i)^\P{N}$`).test('x')).toBe(true);
});
