import { expect, it } from 'vitest';
import { compilePattern } from '../src/validation';
import { InvalidPatternError } from '../src/index';

it('supports exec, native species, and exact match captures on the protected pattern API', () => {
  const linear = compilePattern('pattern', '^([a-z]+)$', { path: [] });

  expect(linear.exec('word')?.[1]).toBe('word');
  expect(linear.exec('123')).toBeNull();
  expect('word'.split(linear)).toEqual(['', 'word', '']);
  const bounded = compilePattern('pattern', '^(?=a)a{1,2}?$', { path: ['value'], maxLength: 2 });

  expect(bounded.exec('aa')?.[0]).toBe('aa');
  expect(bounded.exec('b')).toBeNull();
  expect(bounded.exec('a'.repeat(1001))).toBeNull();
});
it('reports native syntax errors with the authored path', () => {
  expect(() => compilePattern('pattern', '[', { path: ['value'] })).toThrow(InvalidPatternError);
});

import { compileLinearPattern } from '../src/utils/linear-pattern';

it('reports a valid Unicode quantifier that exceeds the RE2 repetition limit', () => {
  expect(compileLinearPattern('a{1001}')).toBeUndefined();
});
