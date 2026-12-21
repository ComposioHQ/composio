import { describe, expect, it } from 'bun:test';
import { suggestSlug } from 'src/utils/suggest-slug';

describe('suggestSlug', () => {
  it.each(['gmal', 'gmaill', 'gmxil', 'gmial', 'gm😀ail'])('suggests gmail for %s', input => {
    expect(suggestSlug(input, ['github', 'gmail'])).toBe('gmail');
  });

  it('skips exact matches, short inputs and guesses more than one edit away', () => {
    expect(suggestSlug('gmail', ['gmall', 'gmail'])).toBeUndefined();
    expect(suggestSlug('bo', ['box'])).toBeUndefined();
    expect(suggestSlug('gml', ['gmail'])).toBeUndefined();
  });
});
