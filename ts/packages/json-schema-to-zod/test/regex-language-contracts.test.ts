import { describe, expect, it } from 'vitest';
import {
  compileLinearPattern,
  createPatternMatcher,
  isSafeForBacktracking,
  patternMatches,
  unicodePatternToRe2,
} from '../src/utils/linear-pattern';
import { toUnicodePattern } from '../src/utils/unicode-pattern';

describe('regex grammar compatibility and fallback budgets', () => {
  it('reports unsupported grammar without hiding malformed input', () => {
    expect(toUnicodePattern('trailing\\')).toBeUndefined();
    expect(unicodePatternToRe2(String.raw`[\1]`)).toBeUndefined();
  });
  it.each([
    String.raw`^\0$`,
    String.raw`^\uD83D\uDE00$`,
    String.raw`^[\uD83D\uDE00]$`,
    String.raw`^\u{1F600}$`,
    String.raw`^[\u{1F600}]$`,
  ])('matches escaped code points like the Unicode grammar: %s', pattern => {
    const native = new RegExp(pattern, 'u');
    const linear = compileLinearPattern(pattern);

    expect(linear).toBeDefined();

    for (const value of ['😀', 'x', '\ud83d', '\ude00', '😀😀']) {
      expect(linear!.test(value)).toBe(native.test(value));
    }
  });

  it.each([
    String.raw`^\400$`,
    String.raw`^\777$`,
    String.raw`^\9$`,
    String.raw`^[\c_]$`,
    String.raw`^[\c9]$`,
    String.raw`^\xA$`,
    String.raw`^\u12$`,
    String.raw`^\c$`,
  ])('preserves legacy escape matching: %s', pattern => {
    const converted = toUnicodePattern(pattern);

    expect(converted).toBeDefined();
    const native = new RegExp(pattern);
    const unicode = new RegExp(converted!, 'u');

    for (const value of [' 0', '?7', '9', '\u001f', '\u0019', 'xA', 'u12', '\\c', 'c', '']) {
      expect(unicode.test(value)).toBe(native.test(value));
    }
  });

  it.each([
    String.raw`(?i)^[a-z\d]+$`,
    String.raw`(?i)^é$`,
    String.raw`(?i)^[^x]\W?$`,
    String.raw`(?s)^.$`,
    String.raw`(?s)^[\s\S].$`,
    String.raw`(?is)^\x41.$`,
    String.raw`(?si)^[^a].$`,
  ])('runs the leading flag group of %s on RE2 like the native flags', pattern => {
    const matcher = createPatternMatcher(pattern);

    expect(matcher?.kind).toBe('linear');
    const [, flags, body] = /^\(\?([is]+)\)(.*)$/s.exec(pattern)!;
    const native = new RegExp(body, flags);

    for (const value of [
      'a',
      'A',
      'é',
      'É',
      'x',
      'X',
      '1',
      '\n',
      '\r',
      '\u2028',
      'aB',
      'a\n',
      'A\r',
      'b\n',
    ]) {
      expect(patternMatches(matcher!, value), JSON.stringify(value)).toBe(native.test(value));
    }
  });

  it('permits bounded variable repetitions and rejects excessive search products', () => {
    expect(isSafeForBacktracking('^a{0,17}(?=b)b$')).toBe(true);
    expect(isSafeForBacktracking('^a{0,8}b{0,8}(?=c)c$')).toBe(false);
    expect(isSafeForBacktracking('^a{0,64}(?=b)b$')).toBe(true);
    expect(isSafeForBacktracking('^a{0,65}(?=b)b$')).toBe(false);
    expect(
      isSafeForBacktracking(`(?=a)(?:${Array.from({ length: 65 }, () => 'a').join('|')})`)
    ).toBe(false);
    expect(isSafeForBacktracking(Array.from({ length: 65 }, () => '(?=a)a').join('|'))).toBe(false);
  });

  it('treats incomplete brace quantifiers as literal text in the legacy grammar', () => {
    const pattern = '^a{z}(?=b)b$';

    expect(isSafeForBacktracking(pattern)).toBe(true);
    const matcher = createPatternMatcher(pattern);

    expect(matcher?.kind).toBe('backtracking');

    for (const value of ['a{z}b', 'azb', 'ab', 'a{z}c']) {
      expect(patternMatches(matcher!, value)).toBe(new RegExp(pattern).test(value));
    }
  });

  it('rejects named backreferences for the native fallback', () => {
    const pattern = String.raw`^(?<letter>a)\k<letter>$`;

    expect(new RegExp(pattern).test('aa')).toBe(true);
    expect(isSafeForBacktracking(pattern)).toBe(false);
    expect(createPatternMatcher(pattern)).toBeUndefined();
  });
});
