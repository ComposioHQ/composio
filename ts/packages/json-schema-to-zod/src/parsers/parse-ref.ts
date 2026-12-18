import { backend, type ZodType } from '../backend/zod';
import type { ParseContext } from '../context';
import type { JsonSchema, JsonSchemaObject } from '../types';
import {
  createJsonSchemaReferenceResolver,
  ignoresJsonSchemaReferenceSiblings,
} from '../schema-policy';
import { createWholeSchemaGuard, guardSchemaAt } from '../whole-schema-validation';
import { parseSchema } from './parse-schema';

const referenceSource = (schema: JsonSchemaObject, ctx: ParseContext): unknown =>
  ctx.root === undefined
    ? schema
    : ctx.path.reduce<unknown>(
        (node, key) => (node as Record<string | number, unknown>)[key],
        ctx.root
      );

export const referenceTarget = (schema: JsonSchemaObject, ctx: ParseContext): JsonSchema => {
  const resolver = ctx.referenceResolver ?? createJsonSchemaReferenceResolver(ctx.root ?? schema);
  const target = resolver.resolve(referenceSource(schema, ctx), schema.$ref!);

  return target as JsonSchema;
};

const pathTo = (root: unknown, target: object): Array<string | number> => {
  const seen = new WeakSet<object>();

  const find = (
    node: unknown,
    path: Array<string | number>
  ): Array<string | number> | undefined => {
    if (node === target) return path;

    if (typeof node !== 'object' || node === null || seen.has(node)) return undefined;

    seen.add(node);

    for (const [key, child] of Object.entries(node)) {
      const result = find(child, [...path, Array.isArray(node) ? Number(key) : key]);

      if (result) return result;
    }

    return undefined;
  };

  return find(root, [])!;
};

/** Materialize a referenced schema while the full source remains authoritative. */
export const parseRef = (schema: JsonSchemaObject, ctx: ParseContext): ZodType => {
  const target = referenceTarget(schema, ctx);
  const materialized = parseSchema(target, {
    ...ctx,
    path: typeof target === 'object' ? pathTo(ctx.root ?? schema, target) : ctx.path,
  });

  return backend.attachGuard(materialized, createWholeSchemaGuard(guardSchemaAt(schema, ctx)));
};

export const ignoresReferenceSiblings = (schema: JsonSchemaObject, ctx: ParseContext): boolean =>
  typeof schema.$ref === 'string' && ignoresJsonSchemaReferenceSiblings(ctx.root);

/** Defaults on a referenced schema belong to an optional referring property too. */
export const propertyPresenceSchema = (schema: JsonSchema, ctx: ParseContext): JsonSchema => {
  if (
    ctx.withoutDefaults ||
    typeof schema !== 'object' ||
    (Object.hasOwn(schema, 'default') && !ignoresReferenceSiblings(schema, ctx)) ||
    typeof schema.$ref !== 'string'
  )
    return schema;

  if (ignoresReferenceSiblings(schema, ctx)) {
    schema = { ...schema };
    delete schema.default;
  }

  let target = referenceTarget(schema, ctx);

  while (typeof target === 'object') {
    if (Object.hasOwn(target, 'default')) return { ...schema, default: target.default };

    if (typeof target.$ref !== 'string') break;

    const resolver = ctx.referenceResolver ?? createJsonSchemaReferenceResolver(ctx.root ?? schema);

    target = resolver.resolve(target, target.$ref) as JsonSchema;
  }

  return schema;
};
