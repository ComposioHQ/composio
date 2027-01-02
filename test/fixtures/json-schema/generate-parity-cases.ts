/**
 * Seeded schemas and instances for `check-sdk-parity.ts`. Nothing here knows the
 * right answer: the two SDKs grade each other, so a generated case needs no
 * expectation. The same seed always gives the same cases.
 */
import { getUnsafe } from 'effect/Array';
import type {
  JsonSchema,
  JsonSchemaObject,
  Serializable,
} from '../../../ts/packages/json-schema-to-zod/src';
import formatCases from './format-cases.json' with { type: 'json' };

export interface ParityCase {
  readonly id: string;
  readonly schema: unknown;
  readonly instances: readonly unknown[];
}

/** Mulberry32, a small generator whose output depends only on the seed. */
const randomSource = (seed: number) => {
  let state = seed;

  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);

    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };

  const below = (limit: number) => Math.floor(next() * limit);

  return {
    below,
    chance: (probability: number) => next() < probability,
    pick: <A>(items: readonly A[]): A => getUnsafe(items, below(items.length)),
    some: <A>(items: readonly A[]): A[] => items.filter(() => next() < 0.5),
  };
};

type Random = ReturnType<typeof randomSource>;

const DIALECTS = [
  undefined,
  'http://json-schema.org/draft-07/schema#',
  'https://json-schema.org/draft/2020-12/schema',
] as const;
const NAMES = ['a', 'b', 'c'] as const;
const DEFINITIONS = ['one', 'two', 'three'] as const;
const TYPES = ['string', 'integer', 'number', 'boolean', 'null', 'array', 'object'] as const;
const SCALARS = ['', 'a', 'abc', 'é', '2020-01-01', 0, 1, -1, 2.5, 10, true, false, null] as const;
const SMALL_PATTERNS = ['^a', 'b$', '^[a-c]+$', '^\\d+$', '^\\w*$'] as const;

const times = <A>(count: number, make: (index: number) => A) =>
  Array.from({ length: count }, (_, index) => make(index));

const instance = (random: Random, depth: number): Serializable => {
  const shape = depth === 0 ? 0 : random.below(5);

  if (shape < 2) return random.pick(SCALARS);

  if (shape === 2) return times(random.below(4), () => instance(random, depth - 1));

  return Object.fromEntries(
    random.some([...NAMES, 'extra']).map(name => [name, instance(random, depth - 1)])
  );
};

const schemaWriter = (random: Random, dialect: string | undefined) => {
  const modern = dialect === DIALECTS[2];
  const definitions = modern ? '$defs' : 'definitions';

  const schemaMap = (depth: number, names: readonly string[]) =>
    Object.fromEntries(random.some(names).map(name => [name, schema(depth)]));

  const branches = (depth: number) => times(1 + random.below(3), () => schema(depth));

  const objectKeywords = (depth: number): JsonSchemaObject => {
    const keywords: JsonSchemaObject = { properties: schemaMap(depth, NAMES) };

    if (random.chance(0.4)) keywords.required = random.some(NAMES);

    if (random.chance(0.3)) keywords.additionalProperties = schema(depth);

    if (random.chance(0.15)) keywords.patternProperties = { '^[ab]$': schema(depth) };

    if (random.chance(0.1)) keywords.propertyNames = { maxLength: 1 };

    if (random.chance(0.1)) keywords.minProperties = random.below(3);

    if (modern && random.chance(0.25)) keywords.unevaluatedProperties = schema(depth);

    if (random.chance(0.15))
      keywords[modern ? 'dependentSchemas' : 'dependencies'] = schemaMap(depth, NAMES);

    return keywords;
  };

  const arrayKeywords = (depth: number): JsonSchemaObject => {
    const keywords: JsonSchemaObject = {};
    const tuple = branches(depth);

    if (random.chance(0.3)) keywords[modern ? 'prefixItems' : 'items'] = tuple;
    else keywords.items = schema(depth);

    if (!modern && random.chance(0.2)) keywords.additionalItems = schema(depth);

    if (random.chance(0.25)) keywords.contains = schema(depth);

    if (random.chance(0.2)) keywords.uniqueItems = true;

    if (random.chance(0.2)) keywords.maxItems = random.below(4);

    if (modern && random.chance(0.2)) keywords.unevaluatedItems = schema(depth);

    return keywords;
  };

  const scalarKeywords = (): JsonSchemaObject =>
    random.pick<() => JsonSchemaObject>([
      () => ({ type: random.pick(TYPES) }),
      () => ({ type: [random.pick(TYPES.slice(3)), ...random.some(TYPES.slice(0, 3))] }),
      () => ({ enum: times(1 + random.below(3), () => instance(random, 1)) }),
      () => ({ const: instance(random, 1) }),
      () => ({ type: 'integer', minimum: random.below(3) }),
      () => ({ type: 'number', multipleOf: random.pick([1, 2, 0.5]) }),
      () => ({ type: 'number', max: random.below(4), exclusiveMaximum: random.chance(0.5) }),
      () => ({ type: 'string', minLength: random.below(3), nullable: random.chance(0.5) }),
      () => ({ type: 'string', pattern: random.pick(SMALL_PATTERNS) }),
      () => ({ format: random.pick(Object.keys(formatCases.formats)) }),
    ])();

  const compositionKeywords = (depth: number): JsonSchemaObject =>
    random.pick<() => JsonSchemaObject>([
      () => ({ allOf: branches(depth) }),
      () => ({ anyOf: branches(depth) }),
      () => ({ oneOf: branches(depth) }),
      () => ({ not: schema(depth) }),
      () => ({ if: schema(depth), then: schema(depth), else: schema(depth) }),
      () => ({ $ref: `#/${definitions}/${random.pick(DEFINITIONS)}` }),
    ])();

  const schema = (depth: number): JsonSchema => {
    if (random.chance(0.06)) return random.chance(0.7);

    if (depth === 0) return scalarKeywords();

    const shape = random.below(10);

    if (shape < 2) return scalarKeywords();

    if (shape < 5) return { type: 'object', ...objectKeywords(depth - 1) };

    if (shape < 6) return { type: 'array', ...arrayKeywords(depth - 1) };

    if (shape < 8) return compositionKeywords(depth - 1);

    return { ...objectKeywords(depth - 1), ...compositionKeywords(depth - 1) };
  };

  return () => {
    const root: JsonSchemaObject = {};

    if (dialect !== undefined) root.$schema = dialect;

    root.type = 'object';
    Object.assign(root, objectKeywords(3));

    if (random.chance(0.5)) Object.assign(root, compositionKeywords(2));

    root[definitions] = Object.fromEntries(DEFINITIONS.map(name => [name, schema(2)]));
    return root;
  };
};

/** Whole tool schemas that mix every supported keyword. */
export const generatedSchemas = (seed: number, count: number): ParityCase[] => {
  const random = randomSource(seed);

  return times(count, index => ({
    id: `schema ${seed}/${index}`,
    schema: schemaWriter(random, DIALECTS[index % DIALECTS.length])(),
    instances: times(16, () =>
      Object.fromEntries(random.some([...NAMES, 'extra']).map(name => [name, instance(random, 2)]))
    ),
  }));
};

const MUTATIONS = Array.from('aZ0:/@.-_%[]?#é \n1f+T');

const mutate = (random: Random, text: string) => {
  const letters = Array.from(text);

  for (let edits = 1 + random.below(2); edits > 0; edits -= 1) {
    const replaced = random.below(3);
    const inserted = replaced === 2 ? [] : [random.pick(MUTATIONS)];

    letters.splice(random.below(letters.length + 1), replaced === 0 ? 0 : 1, ...inserted);
  }

  return letters.join('');
};

/** Near misses of every format and encoding, one or two edits from a reviewed value. */
export const generatedFormats = (seed: number, count: number): ParityCase[] => {
  const random = randomSource(seed);

  const near = (cases: { accepted: string[]; rejected: string[] }) =>
    times(count, () => mutate(random, random.pick([...cases.accepted, ...cases.rejected])));

  return [
    ...Object.entries(formatCases.formats).map(([format, cases]) => ({
      id: `format ${format}`,
      schema: { format },
      instances: near(cases),
    })),
    ...Object.entries(formatCases.encodings).map(([contentEncoding, cases]) => ({
      id: `encoding ${contentEncoding}`,
      schema: { contentEncoding },
      instances: near(cases),
    })),
  ];
};

const ATOMS = [
  ...[
    'a',
    'b',
    'é',
    '.',
    '-',
    '\\.',
    '\\/',
    '\\-',
    '\\n',
    '\\x41',
    '\\u00e9',
    '[ab]',
    '[^a]',
    '[\\w-]',
  ],
  ...[
    '\\d',
    '\\D',
    '\\w',
    '\\W',
    '\\s',
    '\\S',
    '\\b',
    '[\\s\\d]',
    '[^\\s]',
    '\\p{L}',
    '\\P{L}',
    '\\p{Lu}',
  ],
  ...[
    '\\p{Script=Greek}',
    '[\\p{N}_]',
    '[[:alpha:]]',
    '\\h',
    '\\A',
    '\\z',
    '[a&&b]',
    '(?<name>a)',
    '(?P<name>a)',
  ],
  ...[
    '\\pL',
    '\\u{41}',
    '(?i:a)',
    '(?=a)',
    '(?!b)',
    '(?<=a)',
    '{',
    '}',
    ']',
    '\\a',
    '\\e',
    '#',
    ' ',
  ],
];
const QUANTIFIERS = ['', '', '', '*', '+', '?', '{2}', '{1,3}', '{2,}', '{,2}', '+?', '++'];
const PATTERN_TEXT = [
  ...['', 'a', 'A', 'b', 'ab', 'aab', 'é', 'É', 'π', 'Ω', 'ß', '3', '٣', '_', '-', '.', '/', ' '],
  ...[
    '\t',
    '\n',
    'a\n',
    '\u00a0',
    '\u2028',
    '\ufeff',
    '\u0085',
    '\u001c',
    '\u212a',
    'ſ',
    'İ',
    'ı',
    '😀',
  ],
  ...['a b', 'aé', '{', '}', ']', '#', 'name', 'h', 'pL', 'u{41}', 'a{,2}', 'aaaa', '½', '²'],
];

/** Patterns from a grammar that also produces syntax ECMA-262 does not have. */
export const generatedPatterns = (seed: number, count: number): ParityCase[] => {
  const random = randomSource(seed);

  const sequence = (depth: number): string =>
    times(1 + random.below(3), () => {
      const atom =
        depth > 0 && random.chance(0.25)
          ? `(${random.pick(['', '?:'])}${alternatives(depth - 1)})`
          : random.pick(ATOMS);

      return atom + random.pick(QUANTIFIERS);
    }).join('');

  const alternatives = (depth: number): string =>
    times(random.chance(0.2) ? 2 : 1, () => sequence(depth)).join('|');

  return times(count, index => {
    const body = alternatives(2);
    const anchored = random.chance(0.6) ? `^(?:${body})$` : body;
    const pattern = random.chance(0.15) ? `${random.pick(['(?i)', '(?s)'])}${anchored}` : anchored;
    const schema: JsonSchemaObject = { type: 'string', pattern };

    if (random.chance(0.3)) schema.maxLength = 50;

    return { id: `pattern ${seed}/${index}`, schema, instances: PATTERN_TEXT };
  });
};
