import { version } from 'zod/v4/core';

import { ZOD_FLOOR, formatZodVersion, meetsZodFloor } from './zod-floor';

export type * from './types';
export {
  jsonSchemaToZod,
  jsonSchemaToZodShape,
  type JsonSchemaToZodOptions,
  type SimpleZodRawShape,
} from './convert';
export { InvalidPatternError, type InvalidPatternReason } from './utils/compile-pattern';
export { getJsonSchemaSource } from './carrier';
export {
  prepareJsonSchemaObjectPolicy,
  schemaChildPosition,
  UnsupportedJsonSchemaDialectError,
  type SchemaPosition,
} from './schema-policy';

if (!meetsZodFloor(version)) {
  throw new Error(
    `@composio/json-schema-to-zod requires zod >= ${formatZodVersion(ZOD_FLOOR)}; found ${formatZodVersion(version)}`
  );
}
