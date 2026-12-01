import type { ZodType } from './backend/zod';

import type { JsonSchemaReferenceResolver } from './schema-policy';
import type { JsonSchema, JsonSchemaObject } from './types';

export type ParserOverride = (schema: JsonSchemaObject, refs: Refs) => ZodType | undefined;

export type JsonSchemaToZodOptions = {
  withoutDefaults?: boolean;
  withoutDescribes?: boolean;
  /** Leave out the forwarded `format`, `contentEncoding`, `contentMediaType`, and integer annotations. */
  withoutAnnotations?: boolean;
  parserOverride?: ParserOverride;
  depth?: number;
};

export type Refs = JsonSchemaToZodOptions & {
  path: Array<string | number>;
  seen: Map<object | boolean, { r: ZodType | undefined }>;
  /** The document that local `$ref` pointers resolve against. */
  root?: JsonSchema;
  referenceResolver?: JsonSchemaReferenceResolver;
};

/** What every parser receives. */
export type ParseContext = Refs;

export type ParserSelector = (schema: JsonSchemaObject, refs: Refs) => ZodType;
