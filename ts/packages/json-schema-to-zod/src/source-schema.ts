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
 * One schema of a document as a declaration that stands on its own, with its
 * references inlined. Recursion has no finite spelling, so it is rejected
 * rather than replaced with a permissive schema.
 */
export const exportFragment = (root: JsonSchema, node: JsonSchema): JsonSchema => {
  const draft = jsonSchemaDraft(root);
  const resolver = createJsonSchemaReferenceResolver(root);
  const ignoresSiblings = ignoresJsonSchemaReferenceSiblings(root);

  let visited = 0;

  /** Inlining keeps the kind of value at each position: a schema stays a schema. */
  const visit = <T>(value: T, position: SchemaPosition, active: Set<unknown>): T => {
    if (++visited > MAX_DEREFERENCED_NODES)
      throw new Error('JSON Schema property export exceeds expansion limit.');

    if (!isObject(value) || position === 'value') return structuredClone(value);

    if (Array.isArray(value)) {
      // SAFETY: a list of schemas stays a list of schemas.
      return value.map(item => visit(item, 'schema', active)) as T;
    }

    if (position === 'schema' && typeof value.$ref === 'string' && ignoresSiblings) {
      // SAFETY: preparing the document checked that every reference names a schema.
      const target = resolver.resolve(value, value.$ref) as JsonSchema;

      if (active.has(target))
        throw new Error(
          'Cannot export a recursive JSON Schema property on its own. Export the model of the complete schema instead.'
        );

      // SAFETY: a value that holds a `$ref` at a schema position is a schema.
      return visit(target, 'schema', new Set(active).add(target)) as T;
    }

    const copy = Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => position !== 'schema' || !DOCUMENT_KEYWORDS.has(key))
        .map(([key, child]) => [
          key,
          visit(child, schemaChildPosition(position, key, child, draft), active),
        ])
    );

    if (position !== 'schema' || typeof value.$ref !== 'string')
      // SAFETY: the copy holds the members of `value`, each of its own kind.
      return copy as T;

    // SAFETY: preparing the document checked that every reference names a schema.
    const target = resolver.resolve(value, value.$ref) as JsonSchema;

    if (active.has(target))
      throw new Error(
        'Cannot export a recursive JSON Schema property on its own. Export the model of the complete schema instead.'
      );

    const inlined = visit(target, 'schema', new Set(active).add(target));

    // The object policy leaves only annotations beside a conjunctive reference.
    // SAFETY: a value that holds a `$ref` at a schema position is a schema.
    return { ...schemaObjectOf(inlined), ...copy } as T;
  };

  return visit(node, 'schema', new Set([node]));
};
