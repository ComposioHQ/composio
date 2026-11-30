import type { ParseContext } from '../context';
import type { JsonSchema, JsonSchemaObject } from '../types';
import { createJsonSchemaReferenceResolver } from '../schema-policy';
import { createWholeSchemaGuard, guardSchemaAt } from '../whole-schema-validation';
import { parseSchema } from './parse-schema';

const referenceSource = <S>(schema: JsonSchemaObject, ctx: ParseContext<S>): unknown =>
  ctx.root === undefined
    ? schema
    : ctx.path.reduce<unknown>(
        (node, key) => (node as Record<string | number, unknown>)[key],
        ctx.root
      );

export const referenceTarget = <S>(schema: JsonSchemaObject, ctx: ParseContext<S>): JsonSchema => {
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
export const parseRef = <S>(schema: JsonSchemaObject, ctx: ParseContext<S>): S => {
  const target = referenceTarget(schema, ctx);
  const materialized = parseSchema(target, {
    ...ctx,
    path: typeof target === 'object' ? pathTo(ctx.root ?? schema, target) : ctx.path,
  });
  return ctx.backend.attachGuard(materialized, createWholeSchemaGuard(guardSchemaAt(schema, ctx)));
};

export const ignoresReferenceSiblings = <S>(
  schema: JsonSchemaObject,
  ctx: ParseContext<S>
): boolean =>
  typeof schema.$ref === 'string' &&
  typeof ctx.root === 'object' &&
  typeof ctx.root.$schema === 'string' &&
  /draft-0[467]/.test(ctx.root.$schema);

/** Defaults on a referenced schema belong to an optional referring property too. */
export const propertyPresenceSchema = <S>(schema: JsonSchema, ctx: ParseContext<S>): JsonSchema => {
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
