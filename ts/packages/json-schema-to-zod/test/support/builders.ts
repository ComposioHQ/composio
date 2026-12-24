/**
 * The builder the shared suites run against. It wraps the converter behind a
 * small runtime surface, so a suite states its JSON Schema expectations once.
 */
import * as z from 'zod/v4';

import { jsonSchemaToZod, jsonSchemaToZodShape } from '../../src/index';
import type { JsonSchema } from '../../src/types';

export type Issue = {
  readonly code: string;
  readonly path: ReadonlyArray<string | number>;
  readonly message: string;
};

export type SafeParseResult =
  | { readonly success: true; readonly data: unknown }
  | { readonly success: false; readonly error: { readonly issues: ReadonlyArray<Issue> } };

export interface RuntimeSchema {
  parse(value: unknown): unknown;
  safeParse(value: unknown): SafeParseResult;
  describe(description: string): RuntimeSchema;
}

export type ConvertOptions = {
  readonly withoutDefaults?: boolean;
  readonly withoutDescribes?: boolean;
  readonly depth?: number;
};

export type SchemaKind = 'string' | 'number' | 'boolean' | 'null' | 'object' | 'array' | 'other';

export interface Builder {
  readonly name: 'zod';
  convert(schema: JsonSchema, options?: ConvertOptions): RuntimeSchema;
  convertShape(schema: JsonSchema, options?: ConvertOptions): Record<string, RuntimeSchema>;
  objectFromShape(shape: Record<string, RuntimeSchema>): RuntimeSchema;
  kind(schema: RuntimeSchema): SchemaKind;
  shape(schema: RuntimeSchema): Record<string, RuntimeSchema>;
  description(schema: RuntimeSchema): string | undefined;
  toJsonSchema(schema: RuntimeSchema): Record<string, unknown>;
}

const KINDS: Record<string, SchemaKind> = {
  string: 'string',
  number: 'number',
  boolean: 'boolean',
  null: 'null',
  object: 'object',
  array: 'array',
};

const asZod = (schema: RuntimeSchema): z.ZodType => schema as unknown as z.ZodType;

export const zod: Builder = {
  name: 'zod',
  convert: (schema, options) => jsonSchemaToZod(schema, options) as unknown as RuntimeSchema,
  convertShape: (schema, options) =>
    jsonSchemaToZodShape(schema, options) as unknown as Record<string, RuntimeSchema>,
  objectFromShape: shape =>
    z.object(shape as unknown as Record<string, z.ZodType>) as unknown as RuntimeSchema,
  kind: schema => KINDS[asZod(schema).def.type] ?? 'other',
  shape: schema => (asZod(schema) as z.ZodObject).shape as unknown as Record<string, RuntimeSchema>,
  description: schema => asZod(schema).description,
  toJsonSchema: schema => z.toJSONSchema(asZod(schema), { io: 'input' }) as Record<string, unknown>,
};

export const builders: ReadonlyArray<Builder> = [zod];
