import { dequal } from 'dequal/lite';

import { MAX_DEREFERENCED_NODES } from './contract-constants';
import type { JsonSchema, JsonSchemaObject } from './types';
import {
  createJsonSchemaReferenceResolver,
  ignoresJsonSchemaReferenceSiblings,
  isJsonSchemaKeywordActive,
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

export type TupleSpelling = '7' | '2020-12' | 'portable';

const mayEvaluateItems = (schema: JsonSchemaObject): boolean => {
  const evaluates = (child: JsonSchema | undefined): boolean =>
    typeof child === 'object' &&
    (child.items !== undefined ||
      child.prefixItems !== undefined ||
      child.additionalItems !== undefined ||
      child.unevaluatedItems !== undefined ||
      mayEvaluateItems(child));

  return (
    schema.contains !== undefined ||
    [schema.allOf, schema.anyOf, schema.oneOf].some(branches => branches?.some(evaluates)) ||
    [schema.if, schema.then, schema.else].some(evaluates)
  );
};

/** Both drafts support a single schema for every item and the same length limits. */
const spellPortable = (schema: JsonSchemaObject, prefix: JsonSchema[], rest: JsonSchema): void => {
  if (rest === false) schema.maxItems = Math.min(schema.maxItems ?? prefix.length, prefix.length);

  const uniform = rest === false ? prefix[0] : rest;

  if (prefix.every(item => dequal(item, uniform))) {
    schema.items = uniform;
    return;
  }

  if (rest === false) {
    schema.prefixItems = prefix;
    return;
  }

  // Keep other applicators from exempting items from an explicit tail constraint.
  const tuple = { prefixItems: prefix, unevaluatedItems: rest };

  if (mayEvaluateItems(schema)) (schema.allOf ??= []).push(tuple);
  else Object.assign(schema, tuple);
};

const spellArray = (schema: JsonSchemaObject, spelling: TupleSpelling): void => {
  if (
    schema.unevaluatedItems !== undefined &&
    (schema.items !== undefined || !mayEvaluateItems(schema))
  ) {
    schema.items ??= schema.unevaluatedItems;
    delete schema.unevaluatedItems;
  }

  const { contains, minContains, maxContains } = schema;

  // Draft 7 ignores the limits, so `contains` would demand a match there.
  if (spelling !== '2020-12' && contains !== undefined && minContains === 0) {
    const noMatch: JsonSchemaObject = { not: { type: 'array', contains } };
    const matches: JsonSchemaObject = { contains };

    if (maxContains !== undefined) matches.maxContains = maxContains;

    // A modern reader still learns which items matched, so `unevaluatedItems` can exempt them.
    (schema.allOf ??= []).push(maxContains === 0 ? noMatch : { anyOf: [matches, noMatch] });

    delete schema.contains;
    delete schema.minContains;
    delete schema.maxContains;
  }

  const { items, additionalItems } = schema;
  const prefix = Array.isArray(items) ? items : schema.prefixItems;

  delete schema.additionalItems;

  if (!prefix) return;

  const rest = Array.isArray(items) ? additionalItems : items;

  delete schema.items;
  delete schema.prefixItems;

  if (prefix.length && spelling === 'portable' && rest !== undefined) {
    spellPortable(schema, prefix, rest);
    return;
  }

  if (prefix.length) schema[spelling === '7' ? 'items' : 'prefixItems'] = prefix;

  if (rest !== undefined)
    schema[prefix.length && spelling === '7' ? 'additionalItems' : 'items'] = rest;
};

/**
 * One schema of a document as a declaration that stands on its own, with its
 * references inlined and its keywords as authored unless `tuples` selects a target.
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
        .filter(
          ([key]) =>
            position !== 'schema' ||
            (!DOCUMENT_KEYWORDS.has(key) && (!tuples || isJsonSchemaKeywordActive(key, draft)))
        )
        .map(([key, child]) => [
          key,
          visit(child, schemaChildPosition(position, key, child, draft), active),
        ])
    );

    if (position === 'schema' && tuples) spellArray(copy, tuples);

    if (reference === undefined)
      // SAFETY: the copy holds the members of `value`, each of its own kind.
      return copy as T;

    // The object policy leaves only annotations beside a conjunctive reference.
    // SAFETY: a value that holds a `$ref` at a schema position is a schema.
    return { ...schemaObjectOf(inline(value, reference, active)), ...copy } as T;
  };

  return visit(node, 'schema', new Set([node]));
};
