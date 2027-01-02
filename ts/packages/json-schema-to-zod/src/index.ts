import { version } from 'zod/v4/core';

import { assertZodVersion } from './zod-floor';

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

assertZodVersion(version);
