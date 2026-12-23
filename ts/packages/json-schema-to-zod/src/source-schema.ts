import { MAX_DEREFERENCED_NODES } from './contract-constants';
import type { JsonSchema } from './types';
import {
  createJsonSchemaReferenceResolver,
  ignoresJsonSchemaReferenceSiblings,
  jsonSchemaDraft,
  schemaChildPosition,
  schemaObjectOf,
  type SchemaPosition,
} from './schema-policy';

const isObject = <T>(value: T): value is T & Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/** The document a converted model exports: a fresh copy of its effective source. */
export const exportDocument = (source: JsonSchema): JsonSchema => {
  const result = structuredClone(source);

  if (!ignoresJsonSchemaReferenceSiblings(source)) return result;

  const visit = (value: unknown, position: SchemaPosition): void => {
    if (!isObject(value)) return;

    for (const key of Object.keys(value))
      visit(value[key], schemaChildPosition(position, key, value[key]));

    if (position !== 'schema' || typeof value.$ref !== 'string') return;

    for (const key of Object.keys(value)) {
      if (!['$ref', '$defs', 'definitions', '$schema', '$id', 'id'].includes(key))
        delete value[key];
    }
  };

  visit(result, 'schema');
  return result;
};

/** Keywords that only mean something inside the document a property came from. */
const DOCUMENT_KEYWORDS = new Set([
  '$ref',
  '$defs',
  'definitions',
  '$schema',
  '$id',
  'id',
  '$anchor',
]);

/**
 * The keywords that state the leading items of a tuple and the rest. The array
 * form of `items` is invalid in Draft 2020-12, whose own `items` applies to
 * every position in Draft 7. `portable` is for exporters that do not say which
 * one they target: Draft 2020-12 enforces it, and Draft 7 ignores it rather
 * than reject a valid value.
 */
const TUPLE_KEYWORDS = {
  '7': ['items', 'additionalItems'],
  '2020-12': ['prefixItems', 'items'],
  portable: ['prefixItems', 'unevaluatedItems'],
} as const;

export type TupleSpelling = keyof typeof TUPLE_KEYWORDS;

/** Restates a tuple written in `draft`, in place. */
const spellTuple = (
  schema: Record<string, unknown>,
  draft: '7' | '2020-12',
  spelling: TupleSpelling
): void => {
  const [prefixKeyword, restKeyword] = TUPLE_KEYWORDS[draft];
  const prefix = schema[prefixKeyword];
  const rest = schema[restKeyword];

  if (!Array.isArray(prefix)) return;

  for (const keyword of ['items', 'additionalItems', 'prefixItems']) delete schema[keyword];

  // Neither dialect allows an empty prefix. Without one, `items` is the rest in both.
  if (prefix.length > 0) schema[TUPLE_KEYWORDS[spelling][0]] = prefix;

  if (rest !== undefined) schema[prefix.length > 0 ? TUPLE_KEYWORDS[spelling][1] : 'items'] = rest;
};

/**
 * One schema of a document as a declaration that stands on its own, with its
 * references inlined and its tuples as authored unless `tuples` restates them.
 * Recursion has no finite spelling, so it is rejected rather than replaced with
 * a permissive schema.
 */
export const exportFragment = (
  root: JsonSchema,
  node: JsonSchema,
  tuples?: TupleSpelling
): JsonSchema => {
  const draft = jsonSchemaDraft(root);
  const resolver = createJsonSchemaReferenceResolver(root);
  const ignoresSiblings = ignoresJsonSchemaReferenceSiblings(root);

  let visited = 0;

  const inline = (value: unknown, reference: string, active: Set<unknown>): JsonSchema => {
    // SAFETY: preparing the document checked that every reference names a schema.
    const target = resolver.resolve(value, reference) as JsonSchema;

    if (active.has(target))
      throw new Error(
        'Cannot export a recursive JSON Schema property on its own. Export the model of the complete schema instead.'
      );

    return visit(target, 'schema', new Set(active).add(target));
  };

  /** Inlining keeps the kind of value at each position: a schema stays a schema. */
  const visit = <T>(value: T, position: SchemaPosition, active: Set<unknown>): T => {
    if (++visited > MAX_DEREFERENCED_NODES)
      throw new Error('JSON Schema property export exceeds expansion limit.');

    if (!isObject(value) || position === 'value') return structuredClone(value);

    if (Array.isArray(value)) {
      // SAFETY: a list of schemas stays a list of schemas.
      return value.map(item => visit(item, 'schema', active)) as T;
    }

    const reference =
      position === 'schema' && typeof value.$ref === 'string' ? value.$ref : undefined;

    if (reference !== undefined && ignoresSiblings)
      // SAFETY: a value that holds a `$ref` at a schema position is a schema.
      return inline(value, reference, active) as T;

    const copy = Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => position !== 'schema' || !DOCUMENT_KEYWORDS.has(key))
        .map(([key, child]) => [
          key,
          visit(child, schemaChildPosition(position, key, child, draft), active),
        ])
    );

    if (position === 'schema' && tuples) spellTuple(copy, draft, tuples);

    if (reference === undefined)
      // SAFETY: the copy holds the members of `value`, each of its own kind.
      return copy as T;

    // The object policy leaves only annotations beside a conjunctive reference.
    // SAFETY: a value that holds a `$ref` at a schema position is a schema.
    return { ...schemaObjectOf(inline(value, reference, active)), ...copy } as T;
  };

  return visit(node, 'schema', new Set([node]));
};
