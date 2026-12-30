import type { JsonSchema, JsonSchemaObject, Serializable } from '../types';

export const its = {
  an: {
    object: (x: JsonSchemaObject): x is JsonSchemaObject & { type: 'object' } =>
      x.type === 'object' ||
      (!x.type &&
        (x.properties !== undefined ||
          x.additionalProperties !== undefined ||
          x.patternProperties !== undefined)),
    array: (x: JsonSchemaObject): x is JsonSchemaObject & { type: 'array' } => x.type === 'array',
    anyOf: (
      x: JsonSchemaObject
    ): x is JsonSchemaObject & {
      anyOf: JsonSchema[];
    } => x.anyOf !== undefined,
    allOf: (
      x: JsonSchemaObject
    ): x is JsonSchemaObject & {
      allOf: JsonSchema[];
    } => x.allOf !== undefined,
    enum: (
      x: JsonSchemaObject
    ): x is JsonSchemaObject & {
      enum: Serializable | Serializable[];
    } => x.enum !== undefined,
  },
  a: {
    multipleType: (x: JsonSchemaObject): x is JsonSchemaObject & { type: string[] } =>
      Array.isArray(x.type),
    not: (
      x: JsonSchemaObject
    ): x is JsonSchemaObject & {
      not: JsonSchema;
    } => x.not !== undefined,
    const: (
      x: JsonSchemaObject
    ): x is JsonSchemaObject & {
      const: Serializable;
    } => x.const !== undefined,
    primitive: <T extends 'string' | 'number' | 'integer' | 'boolean' | 'null'>(
      x: JsonSchemaObject,
      p: T
    ): x is JsonSchemaObject & { type: T } => x.type === p,
    oneOf: (
      x: JsonSchemaObject
    ): x is JsonSchemaObject & {
      oneOf: JsonSchema[];
    } => x.oneOf !== undefined,
  },
};
