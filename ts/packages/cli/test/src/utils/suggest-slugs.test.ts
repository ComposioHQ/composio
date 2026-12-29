import { describe, expect, it } from 'bun:test';
import fc from 'fast-check';
import { damerauLevenshtein } from 'knotkit/distance';
import { BAKED_TOOLKIT_SLUGS as toolkits } from 'src/generated/toolkit-slugs';
import { suggestSlugs } from 'src/utils/suggest-slugs';

describe('suggestSlugs', () => {
  it.each([
    ['gmal', 'gmail'],
    ['gmaill', 'gmail'],
    ['gmxil', 'gmail'],
    ['gmial', 'gmail'],
    ['gm😀ail', 'gmail'],
    ['googlesheet', 'googlesheets'],
    ['googlesheetss', 'googlesheets'],
    ['google_sheets', 'googlesheets'],
    ['googlecalender', 'googlecalendar'],
    ['googelcalendar', 'googlecalendar'],
    ['google-calendar', 'googlecalendar'],
    ['1password', '_1password'],
    ['1_password', '_1password'],
    ['_1passwrod', '_1password'],
    ['2chat', '_2chat'],
    ['_21rsik', '_21risk'],
    ['0codekti', '0codekit'],
    ['7shift', '7shifts'],
    ['21st-mcp', '21st_mcp'],
  ])('suggests a single edit for %s → %s', (input, expected) => {
    expect(suggestSlugs(input, toolkits)).toEqual([expected]);
  });

  it.each([
    'bo',
    'gml',
    'plaid', // exact, even though placid and plain are nearby
    'foo', // too short to infer fomo
    'gcal', // cal is too short
    'otion', // motion or notion
    'rello', // replo or trello
    'openi', // openai or openui
    'google', // shared prefix
    'google-sheet', // extra separator and missing s
    'googleheet', // one edit from googlemeet, but also googlesheets with two letters missing
    'googleseet',
    'google_calender', // extra separator and substitution
    '1passwrod', // missing underscore and transposition
  ])('declines to guess for %s', input => {
    expect(suggestSlugs(input, toolkits)).toEqual([]);
  });

  it('does not break a tie by order or by completing a tool prefix', () => {
    const tools = ['CAL_GET_EVENTS', 'CAL_SET_EVENT'];

    expect(suggestSlugs('CAL_GET_EVENT', tools, 3)).toEqual([]);
    expect(suggestSlugs('CAL_GET_EVENT', tools.toReversed(), 3)).toEqual([]);
  });

  it('prefers one missing character over two even with a plural sibling', () => {
    const tools = ['CAL_GET_EVENTS', 'CAL_GET_EVENT'];

    expect(suggestSlugs('CAL_GET_EVEN', tools, 3)).toEqual(['CAL_GET_EVENT']);
    expect(suggestSlugs('CAL_GET_EVNT', tools, 3)).toEqual(['CAL_GET_EVENT']);
  });

  it('only completes tool prefixes when there is no spelling match', () => {
    const tools = ['GMAIL_SEND_EMAIL', 'GMAIL_SEND_DRAFT'];

    expect(suggestSlugs('GMAIL_SEND_EMAI', tools, 3)).toEqual(['GMAIL_SEND_EMAIL']);
    expect(suggestSlugs('GMAIL_SEND', tools, 1)).toEqual(['GMAIL_SEND_EMAIL']);
    expect(suggestSlugs('GMAIL_SEND', tools)).toEqual([]);
    expect(suggestSlugs('GMA', tools, 3)).toEqual([]);
    expect(suggestSlugs('GMAIL_SEND', [...tools, 'GMAIL_SEND'], 3)).toEqual([]);
  });

  it('never redirects a single edit to a different toolkit', () => {
    const toolkit = fc.oneof(
      fc.constantFrom('googlesheets', 'googlecalendar', '_1password', '7shifts'),
      fc.constantFrom(...toolkits)
    );
    const key = fc.constantFrom(...Array.from('abcdefghijklmnopqrstuvwxyz_0123456789-'));

    fc.assert(
      fc.property(toolkit, fc.nat(), key, (slug, position, replacement) => {
        const i = position % slug.length;
        const left = slug.slice(0, i);
        const char = slug.charAt(i);
        const right = slug.slice(i + 1);
        const edits = [
          left + right,
          left + char + char + right,
          left + replacement + right,
          left + right.charAt(0) + char + right.slice(1),
        ];

        edits.forEach(input => {
          const eligible = input !== slug && Math.min(input.length, slug.length) >= 4;

          expect(suggestSlugs(input, [slug])).toEqual(eligible ? [slug] : []);
          expect([[], [slug]]).toContainEqual(suggestSlugs(input, toolkits));
        });
      }),
      { seed: 5917, numRuns: 150 }
    );
  });

  it('only considers a single missing character when two omissions also fit', () => {
    const drop = (s: string, n: number) => {
      const i = n % s.length;

      return s.slice(0, i) + s.slice(i + 1);
    };

    fc.assert(
      fc.property(fc.constantFrom(...toolkits), fc.nat(), fc.nat(), (slug, i, j) => {
        const input = drop(drop(slug, i), j);
        const near = toolkits.filter(
          other =>
            Math.abs(input.length - other.length) <= 1 && damerauLevenshtein(input, other) <= 1
        );
        const [first, second] = near;
        const oneMissing = input.length >= 4 && first?.length === input.length + 1 && !second;

        expect(suggestSlugs(input, toolkits)).toEqual(oneMissing ? near : []);
      }),
      { seed: 5917, numRuns: 200 }
    );
  });
});
