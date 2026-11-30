import type { ZodBackend } from '../backend/types';
import type { JsonSchema } from '../types';

/**
 * Wraps a parsed property for its place in an object: required properties
 * stay as parsed, optional ones become optional, and an optional property
 * with a `default` carries it. A `null` default makes the property nullable
 * unless its schema already admits `null` through `anyOf`, `oneOf`, or
 * `nullable`.
 */
export const applyPropertyPresence = <S>(
  backend: ZodBackend<S>,
  propJsonSchema: JsonSchema,
  parsed: S,
  required: boolean
): S => {
  if (
    !required &&
    propJsonSchema &&
    typeof propJsonSchema === 'object' &&
    'default' in propJsonSchema
  ) {
    return backend.withDefault(backend.optional(parsed), propJsonSchema.default);
  }

  return required ? parsed : backend.optional(parsed);
};
