import { parseAllOf } from './parse-all-of';
import { parseAnyOf } from './parse-any-of';
import { parseArray } from './parse-array';
import { parseBoolean } from './parse-boolean';
import { parseConst } from './parse-const';
import { parseDefault } from './parse-default';
import { parseEnum } from './parse-enum';
import { parseMultipleType } from './parse-multiple-type';
import { parseNot } from './parse-not';
import { parseNull } from './parse-null';
import { parseNumber } from './parse-number';
import { parseObject } from './parse-object';
import { parseOneOf } from './parse-one-of';
import { parseRef, ignoresReferenceSiblings } from './parse-ref';
import { parseString } from './parse-string';
import {
  hasTypelessScalarConstraints,
  parseTypelessConstraints,
} from './parse-typeless-constraints';
import { collectAnnotations, describeText } from '../annotations';
import type { ParseContext } from '../context';
import type { JsonSchemaObject, JsonSchema } from '../types';
import { its } from '../utils/its';
import {
  createWholeSchemaGuard,
  guardSchemaAt,
  requiresPermissiveMaterialization,
} from '../whole-schema-validation';

const addDecorations = <S>(jsonSchema: JsonSchemaObject, zodSchema: S, ctx: ParseContext<S>): S => {
  const description = ctx.withoutDescribes ? undefined : describeText(jsonSchema);
  const annotations = ctx.withoutAnnotations ? undefined : collectAnnotations(jsonSchema);

  if (description === undefined && annotations === undefined) {
    return zodSchema;
  }

  return ctx.backend.decorate(zodSchema, { description, annotations });
};

const addDefaults = <S>(jsonSchema: JsonSchemaObject, zodSchema: S, ctx: ParseContext<S>): S => {
  if (jsonSchema.default !== undefined && !ignoresReferenceSiblings(jsonSchema, ctx)) {
    return ctx.backend.withDefault(zodSchema, jsonSchema.default);
  }

  return zodSchema;
};

const addAnnotations = <S>(jsonSchema: JsonSchemaObject, zodSchema: S, ctx: ParseContext<S>): S => {
  if (jsonSchema.readOnly) {
    return ctx.backend.readonly(zodSchema);
  }

  return zodSchema;
};

const selectParser = <S>(schema: JsonSchemaObject, ctx: ParseContext<S>): S => {
  if (typeof schema.$ref === 'string' && !ctx.withoutDefaults) return parseRef(schema, ctx);
  // Properties apply only to object inputs. Reuse the object materializer
  // conditionally so typeless compositions preserve defaults without rejecting
  // null, scalar, or array values that their source schema admits.
  if (schema.type === undefined && schema.properties && !ctx.withoutDefaults) {
    const objectModel = parseObject({ ...schema, type: 'object' }, ctx);
    const materialized = ctx.backend.rewrite<unknown>(ctx.backend.any(), (value, issues) => {
      if (typeof value !== 'object' || value === null || Array.isArray(value)) return value;
      const result = ctx.backend.run(objectModel, value);
      if (result.success) return result.data;
      issues.forward(result.failure);
      return value;
    });
    return ctx.backend.attachGuard(
      materialized,
      createWholeSchemaGuard(guardSchemaAt(schema, ctx))
    );
  }
  if (requiresPermissiveMaterialization(schema)) {
    // Widen only this node, and let it guard itself so combinators such as
    // `oneOf` still discriminate between branches that were widened.
    return ctx.backend.attachGuard(
      ctx.backend.any(),
      createWholeSchemaGuard(guardSchemaAt(schema, ctx))
    );
  } else if (its.an.enum(schema)) {
    // `enum`/`const` intersect the declared type, so they must win over the
    // object and array parsers or a literal object/array value is never checked.
    return parseEnum(schema, ctx);
  } else if (its.a.const(schema)) {
    return parseConst(schema, ctx);
  } else if (its.an.object(schema)) {
    return parseObject(schema, ctx);
  } else if (its.an.array(schema)) {
    return parseArray(schema, ctx);
  } else if (its.an.anyOf(schema)) {
    return parseAnyOf(schema, ctx);
  } else if (its.an.allOf(schema)) {
    return parseAllOf(schema, ctx);
  } else if (its.a.oneOf(schema)) {
    return parseOneOf(schema, ctx);
  } else if (its.a.not(schema)) {
    return parseNot(schema, ctx);
  } else if (hasTypelessScalarConstraints(schema)) {
    return parseTypelessConstraints(schema, ctx);
  } else if (its.a.multipleType(schema)) {
    return parseMultipleType(schema, ctx);
  } else if (its.a.primitive(schema, 'string')) {
    return parseString(schema, ctx);
  } else if (its.a.primitive(schema, 'number') || its.a.primitive(schema, 'integer')) {
    return parseNumber(schema, ctx.backend);
  } else if (its.a.primitive(schema, 'boolean')) {
    return parseBoolean(schema, ctx);
  } else if (its.a.primitive(schema, 'null')) {
    return parseNull(schema, ctx);
  } else {
    return parseDefault(schema, ctx);
  }
};

export const parseSchema = <S>(
  jsonSchema: JsonSchema,
  ctx: ParseContext<S>,
  blockMeta?: boolean
): S => {
  const { backend } = ctx;
  if (typeof jsonSchema !== 'object') return jsonSchema ? backend.any() : backend.never();

  if (ctx.parserOverride) {
    const custom = ctx.parserOverride(jsonSchema, ctx);

    if (backend.isSchema(custom)) {
      return custom;
    }
  }

  const seen = ctx.seen.get(jsonSchema);
  if (seen) return seen.r !== undefined ? seen.r : backend.lazy(() => seen.r!);
  const pending = { r: undefined as S | undefined, n: 0 };
  ctx.seen.set(jsonSchema, pending);

  let parsedZodSchema = selectParser(jsonSchema, ctx);
  if (!blockMeta) {
    parsedZodSchema = addDecorations(jsonSchema, parsedZodSchema, ctx);

    if (!ctx.withoutDefaults) {
      parsedZodSchema = addDefaults(jsonSchema, parsedZodSchema, ctx);
    }

    parsedZodSchema = addAnnotations(jsonSchema, parsedZodSchema, ctx);
  }

  pending.r = parsedZodSchema;

  return parsedZodSchema;
};
