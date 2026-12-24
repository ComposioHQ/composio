import { version } from 'zod/v4/core';

import { ZOD_FLOOR, formatZodVersion, meetsZodFloor } from './backend/zod-floor';

export type * from './types';
export type { JsonSchemaToZodOptions, ParserOverride, ParserSelector, Refs } from './context';
export { jsonSchemaToZod, jsonSchemaToZodShape, type SimpleZodRawShape } from './convert';
export { InvalidPatternError, type InvalidPatternReason } from './utils/compile-pattern';
export { getJsonSchemaSource } from './source-schema';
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
