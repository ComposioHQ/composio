/** Pure JSON Schema interpreter shared by native model adapters. */
import type { JsonSchema } from './types';
import { SUPPORTED_DIALECT_URIS } from './contract-constants';
import { decodeJsonPointer, prepareJsonSchemaObjectPolicy } from './schema-policy';
import {
  createJsonSchemaValidator as createPreparedValidator,
  guardSchemaAt,
} from './whole-schema-validation';

import { assertJsonSchemaDefaults as assertPreparedDefaults } from './schema-defaults';

export const assertJsonSchemaDefaults = (schema: JsonSchema): void => {
  assertPreparedDefaults(prepareJsonSchemaObjectPolicy(schema));
};
export { compilePattern } from './utils/compile-pattern';

/** A dialect a caller may select instead of the document's own `$schema`. */
export type JsonSchemaDraft = '7' | '2020-12';

const schemaUris: Record<JsonSchemaDraft, string> = {
  '7': SUPPORTED_DIALECT_URIS['draft-07'][0],
  '2020-12': SUPPORTED_DIALECT_URIS['2020-12'][0],
};

/** Compile the same construction profile used by native model converters. */
export const createJsonSchemaValidator = (schema: JsonSchema, draft?: JsonSchemaDraft) => {
  const effective =
    draft !== undefined && typeof schema === 'object'
      ? { ...schema, $schema: schemaUris[draft] }
      : schema;

  return createPreparedValidator(prepareJsonSchemaObjectPolicy(effective), draft);
};

const SCOPED_DEFINITION = '__composio_scoped_validation';

const localSchemaAt = (root: JsonSchema, pointer: string): void => {
  const path = pointer.startsWith('#/') ? decodeJsonPointer(pointer.slice(1)) : undefined;

  if (path === undefined) throw new Error('Expected a local JSON Schema pointer.');

  const node = path.reduce<unknown>(
    (value, key) =>
      typeof value === 'object' && value !== null && Object.hasOwn(value, key)
        ? (value as Record<string, unknown>)[key]
        : undefined,
    root
  );

  if (
    typeof node !== 'boolean' &&
    (typeof node !== 'object' || node === null || Array.isArray(node))
  )
    throw new Error(`Unresolved JSON Schema pointer ${JSON.stringify(pointer)}.`);
};

/**
 * Validate several branches of one document, each within the complete
 * document's reference scope. The document is prepared once, so asking for
 * many branches costs little more than asking for one. The returned function
 * gives the validator of a pointer that was listed in `pointers`.
 */
export const createJsonSchemaValidatorsAt = (root: JsonSchema, pointers: readonly string[]) => {
  const isRoot = (pointer: string) => pointer === '#' || pointer === '';

  const scoped = [...new Set(pointers)].filter(pointer => !isRoot(pointer));

  for (const pointer of scoped) localSchemaAt(root, pointer);

  // SAFETY: a boolean document has no branch, so `localSchemaAt` threw above
  // unless `scoped` is empty, and then the spread below copies nothing.
  const object = root as Exclude<JsonSchema, boolean>;
  const definitions = object.$defs ?? {};

  let prefix = SCOPED_DEFINITION;

  while (Object.keys(definitions).some(name => name.startsWith(prefix))) prefix += '_';

  // A private reference follows pointer relocation performed while lowering
  // nullable schemas. The caller's document and definition names stay intact.
  const names = new Map(scoped.map((pointer, position) => [pointer, `${prefix}${position}`]));
  const prepared =
    scoped.length === 0
      ? undefined
      : prepareJsonSchemaObjectPolicy({
          ...object,
          $defs: {
            ...definitions,
            ...Object.fromEntries([...names].map(([pointer, name]) => [name, { $ref: pointer }])),
          },
        });

  return (pointer: string) => {
    if (isRoot(pointer)) return createJsonSchemaValidator(root);

    const name = names.get(pointer);

    if (name === undefined || prepared === undefined)
      throw new Error(`No validator was prepared for ${JSON.stringify(pointer)}.`);

    return createPreparedValidator(
      guardSchemaAt(prepared.$defs[name], { root: prepared, path: ['$defs', name] })
    );
  };
};

/** Validate a branch while retaining the complete document's reference scope. */
export const createJsonSchemaValidatorAt = (root: JsonSchema, pointer: string) =>
  createJsonSchemaValidatorsAt(root, [pointer])(pointer);
