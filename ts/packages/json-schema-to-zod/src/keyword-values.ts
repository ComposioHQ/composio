import {
  KEYWORD_VALUE_SHAPES,
  SCHEMA_MAP_KEYWORDS,
  SCHEMA_OR_STRING_ARRAY_MAP_KEYWORDS,
} from './contract-constants';
import { isPlainObject } from './utils/is-plain-object';

export class InvalidKeywordError extends Error {
  readonly code = 'invalid-keyword';

  constructor(keyword: string, expected: string) {
    super(`Invalid JSON Schema ${keyword}: expected ${expected}.`);
  }
}

class InvalidSchemaMapError extends Error {
  readonly code = 'invalid-schema-map';
}

type Shape = {
  readonly expected: string;
  readonly accepts: (value: unknown) => boolean;
};

const isStringArray = (value: unknown): boolean =>
  Array.isArray(value) && value.every(item => typeof item === 'string');

type KeywordGroups = typeof KEYWORD_VALUE_SHAPES;

const SHAPES = {
  array: { keywords: KEYWORD_VALUE_SHAPES.array, expected: 'an array', accepts: Array.isArray },
  booleanOrStringArray: {
    keywords: KEYWORD_VALUE_SHAPES.booleanOrStringArray,
    expected: 'a boolean or an array of strings',
    accepts: value => typeof value === 'boolean' || isStringArray(value),
  },
  boolean: {
    keywords: KEYWORD_VALUE_SHAPES.boolean,
    expected: 'a boolean',
    accepts: value => typeof value === 'boolean',
  },
  count: {
    keywords: KEYWORD_VALUE_SHAPES.count,
    expected: 'a non-negative integer',
    accepts: value => Number.isInteger(value) && Number(value) >= 0,
  },
  number: {
    keywords: KEYWORD_VALUE_SHAPES.number,
    expected: 'a number',
    accepts: value => typeof value === 'number',
  },
  numberOrBoolean: {
    keywords: KEYWORD_VALUE_SHAPES.numberOrBoolean,
    expected: 'a number or a boolean',
    accepts: value => typeof value === 'number' || typeof value === 'boolean',
  },
  positiveNumber: {
    keywords: KEYWORD_VALUE_SHAPES.positiveNumber,
    expected: 'a positive number',
    accepts: value => typeof value === 'number' && value > 0,
  },
  string: {
    keywords: KEYWORD_VALUE_SHAPES.string,
    expected: 'a string',
    accepts: value => typeof value === 'string',
  },
  stringOrStringArray: {
    keywords: KEYWORD_VALUE_SHAPES.stringOrStringArray,
    expected: 'a string or an array of strings',
    accepts: value => typeof value === 'string' || isStringArray(value),
  },
  stringArrayMap: {
    keywords: KEYWORD_VALUE_SHAPES.stringArrayMap,
    expected: 'an object of string arrays',
    accepts: value => isPlainObject(value) && Object.values(value).every(isStringArray),
  },
} satisfies { [K in keyof KeywordGroups]: Shape & { keywords: KeywordGroups[K] } };

const KEYWORD_SHAPES = Object.values(SHAPES).flatMap(shape =>
  shape.keywords.map(keyword => [keyword, shape] as const)
);

/** Rejects a known keyword whose value it cannot mean anything by. */
export const assertKeywordValues = (
  schema: Record<string, unknown>,
  isActive: (keyword: string) => boolean
): void => {
  for (const keyword of [...SCHEMA_MAP_KEYWORDS, ...SCHEMA_OR_STRING_ARRAY_MAP_KEYWORDS]) {
    const value = schema[keyword];

    if (value === undefined || !isActive(keyword)) continue;

    if (!isPlainObject(value))
      throw new InvalidSchemaMapError(`Invalid JSON Schema ${keyword}: expected an object.`);

    if (
      SCHEMA_OR_STRING_ARRAY_MAP_KEYWORDS.some(key => key === keyword) &&
      Object.values(value).some(entry => Array.isArray(entry) && !isStringArray(entry))
    )
      throw new InvalidKeywordError(keyword, 'arrays of strings');
  }

  for (const [keyword, { expected, accepts }] of KEYWORD_SHAPES) {
    const value = Object.hasOwn(schema, keyword) ? schema[keyword] : undefined;

    if (value !== undefined && isActive(keyword) && !accepts(value))
      throw new InvalidKeywordError(keyword, expected);
  }
};
