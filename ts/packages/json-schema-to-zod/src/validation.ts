/** Pure JSON Schema interpreter shared by native model adapters. */
import type { SchemaDraft } from '@cfworker/json-schema';
import type { JsonSchema } from './types';
import { prepareJsonSchemaObjectPolicy } from './schema-policy';
import {
  createJsonSchemaValidator as createPreparedValidator,
  guardSchemaAt,
} from './whole-schema-validation';

import { assertJsonSchemaDefaults as assertPreparedDefaults } from './schema-defaults';
export const assertJsonSchemaDefaults = (schema: JsonSchema): void => {
  assertPreparedDefaults(prepareJsonSchemaObjectPolicy(schema));
};
export { compilePattern } from './utils/compile-pattern';

/** Compile the same construction profile used by native model converters. */
const schemaUris: Record<SchemaDraft, string> = {
  '4': 'http://json-schema.org/draft-04/schema#',
  '7': 'http://json-schema.org/draft-07/schema#',
  '2019-09': 'https://json-schema.org/draft/2019-09/schema',
  '2020-12': 'https://json-schema.org/draft/2020-12/schema',
};
export const createJsonSchemaValidator = (schema: JsonSchema, draft?: SchemaDraft) => {
  const effective =
    draft !== undefined && typeof schema === 'object'
      ? { ...schema, $schema: schemaUris[draft] }
      : schema;
  return createPreparedValidator(prepareJsonSchemaObjectPolicy(effective), draft);
};

/** Validate a branch while retaining the complete document's reference scope. */
export const createJsonSchemaValidatorAt = (root: JsonSchema, pointer: string) => {
  if (pointer === '#' || pointer === '') return createJsonSchemaValidator(root);
  if (!pointer.startsWith('#/')) throw new Error('Expected a local JSON Schema pointer.');
  const path = decodeURIComponent(pointer.slice(2))
    .split('/')
    .map(part => part.replace(/~1/g, '/').replace(/~0/g, '~'));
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
