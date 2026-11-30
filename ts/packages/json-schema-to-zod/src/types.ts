import type { ZodTypeAny } from 'zod/v3';
import type { JSONSchema7 } from 'json-schema';

import type { OptionsOf, ParserOverrideOf, RefsOf } from './context';

export type Serializable =
  { [key: string]: Serializable } | Serializable[] | string | number | boolean | null;

export type JsonSchema = JsonSchemaObject | boolean;

type JsonSchemaDefinitions = Record<string, JsonSchema>;

export interface JsonSchemaObject extends Omit<
  JSONSchema7,
  | '$defs'
  | 'items'
  | 'additionalItems'
  | 'contains'
  | 'properties'
  | 'patternProperties'
  | 'additionalProperties'
  | 'dependencies'
  | 'propertyNames'
  | 'if'
  | 'then'
  | 'else'
  | 'allOf'
  | 'anyOf'
  | 'oneOf'
  | 'not'
  | 'definitions'
  | 'exclusiveMinimum'
  | 'exclusiveMaximum'
> {
  min?: number;
  max?: number;
  example?: Serializable;
  /** Draft 4/OpenAPI boolean spellings ride beside the Draft 7 numeric ones. */
  exclusiveMinimum?: number | boolean;
  exclusiveMaximum?: number | boolean;

  /** OpenAPI and legacy annotations accepted by Composio tool schemas. */
  nullable?: boolean;
  id?: string;
  $anchor?: string;
  $recursiveRef?: string;
  $recursiveAnchor?: boolean;
  /** These dynamic keywords currently produce a precise construction error. */
  $dynamicRef?: string;
  $dynamicAnchor?: string;
  prefixItems?: JsonSchema[];
  dependentSchemas?: JsonSchemaDefinitions;
  dependentRequired?: Record<string, string[]>;
  unevaluatedProperties?: JsonSchema;
  unevaluatedItems?: JsonSchema;
  minContains?: number;
  maxContains?: number;
  contentSchema?: JsonSchema;
  $defs?: JsonSchemaDefinitions;
  definitions?: JsonSchemaDefinitions;
  items?: JsonSchema | JsonSchema[];
  additionalItems?: JsonSchema;
  contains?: JsonSchema;
  properties?: JsonSchemaDefinitions;
  patternProperties?: JsonSchemaDefinitions;
  additionalProperties?: JsonSchema;
  dependencies?: Record<string, JsonSchema | string[]>;
  propertyNames?: JsonSchema;
  if?: JsonSchema;
  then?: JsonSchema;
  else?: JsonSchema;
  allOf?: JsonSchema[];
  anyOf?: JsonSchema[];
  oneOf?: JsonSchema[];
  not?: JsonSchema;
}
export type ParserSelector = (schema: JsonSchemaObject, refs: Refs) => ZodTypeAny;
export type ParserOverride = ParserOverrideOf<ZodTypeAny>;

export type JsonSchemaToZodOptions = OptionsOf<ZodTypeAny>;

export type Refs = RefsOf<ZodTypeAny>;
