/**
 * The builder the shared suites run against. It wraps the converter behind a
 * small runtime surface, so a suite states its JSON Schema expectations once.
 */
import * as z from 'zod/v4';

import { jsonSchemaToZod, jsonSchemaToZodShape } from '../../src/index';
import type { JsonSchema } from '../../src/types';
import { objectModel } from './object-model';

export type Issue = {
  readonly code: string;
  readonly path: ReadonlyArray<PropertyKey>;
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
};

export interface Builder {
  readonly name: 'zod';
  convert(schema: JsonSchema, options?: ConvertOptions): RuntimeSchema;
  convertShape(schema: JsonSchema, options?: ConvertOptions): Record<string, RuntimeSchema>;
  objectFromShape(shape: Record<string, RuntimeSchema>): RuntimeSchema;
  shape(schema: RuntimeSchema): Record<string, RuntimeSchema>;
  description(schema: RuntimeSchema): string | undefined;
  toJsonSchema(schema: RuntimeSchema): Record<string, unknown>;
}

const asZod = (schema: unknown): z.ZodType => {
  if (!(schema instanceof z.ZodType)) throw new TypeError('Expected a Zod schema.');

  return schema;
};

const mapValues = <In, Out>(record: Readonly<Record<string, In>>, map: (value: In) => Out) =>
  Object.fromEntries(Object.entries(record).map(([key, value]) => [key, map(value)]));

export const zod: Builder = {
  name: 'zod',
  convert: jsonSchemaToZod,
  convertShape: jsonSchemaToZodShape,
  objectFromShape: shape => z.object(mapValues(shape, asZod)),
  shape: schema => mapValues(objectModel(schema).shape, asZod),
  description: schema => asZod(schema).description,
  toJsonSchema: schema => ({ ...z.toJSONSchema(asZod(schema), { io: 'input' }) }),
};

export const builders: ReadonlyArray<Builder> = [zod];
