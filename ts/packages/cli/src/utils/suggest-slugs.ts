import { boundedDamerauLevenshtein } from 'knotkit/distance';

/** Suggest one unambiguous edit. Tool lookups can also complete prefixes when no typo fits. */
export const suggestSlugs = (input: string, slugs: ReadonlyArray<string>, prefixLimit = 0) => {
  if (input.length < 4 || slugs.includes(input)) return [];

  const prefixes: string[] = [];

  let match: string | undefined;

  for (const slug of slugs) {
    if (prefixes.length < prefixLimit && slug.startsWith(input)) prefixes.push(slug);

    // One Unicode code point can take two UTF-16 units.
    if (Math.abs(input.length - slug.length) > 2 || slug === match) continue;

    if (boundedDamerauLevenshtein(input, slug, 1) !== 1) continue;

    // A second candidate makes the spelling ambiguous, even if one is also a prefix completion.
    if (match || slug.length < 4) return [];

    match = slug;
  }

  if (!match) return prefixes;

  // One missing letter beats two, e.g. GET_EVEN → GET_EVENT even if GET_EVENTS exists.
  if (match.length === input.length + 1) return [match];

  // "googleheet" is one edit from "googlemeet" but also "googlesheets" missing two letters.
  const missingTwo = slugs.some(
    slug => slug.length === input.length + 2 && boundedDamerauLevenshtein(input, slug, 2) === 2
  );

  return missingTwo ? [] : [match];
};
