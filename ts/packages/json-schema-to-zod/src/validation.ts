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
export { validationIssues, type JsonSchemaValidationIssue } from './validation-issues';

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

/** Validate a branch while retaining the complete document's reference scope. */
export const createJsonSchemaValidatorAt = (root: JsonSchema, pointer: string) => {
  if (pointer === '#' || pointer === '') return createJsonSchemaValidator(root);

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

  // A private reference follows pointer relocation performed while lowering
  // nullable schemas. The caller's document and definition names stay intact.
  const object = root as Exclude<JsonSchema, boolean>;
  const definitions = object.$defs ?? {};

  let name = '__composio_scoped_validation';

  while (Object.hasOwn(definitions, name)) name += '_';

  const prepared = prepareJsonSchemaObjectPolicy({
    ...object,
    $defs: { ...definitions, [name]: { $ref: pointer } },
  });

  return createPreparedValidator(
    guardSchemaAt(prepared.$defs[name], { root: prepared, path: ['$defs', name] })
  );
};
