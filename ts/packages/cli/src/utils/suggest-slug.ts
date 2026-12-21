import { boundedDamerauLevenshtein } from 'knotkit/distance';

export const suggestSlug = (input: string, slugs: ReadonlyArray<string>) => {
  if (input.length < 3 || slugs.includes(input)) return undefined;

  // One Unicode code point can take two UTF-16 units. Skip larger gaps before scanning either string.
  return slugs.find(
    slug =>
      Math.abs(input.length - slug.length) <= 2 && boundedDamerauLevenshtein(input, slug, 1) === 1
  );
};
