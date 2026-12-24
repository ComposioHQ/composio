import { backend, type ZodType } from '../backend/zod';
import { parseSchema } from './parse-schema';
import { parseAnyOf } from './parse-any-of';
import { parseOneOf } from './parse-one-of';
import { parseAllOf } from './parse-all-of';
import { jsonSchemaDraft } from '../schema-policy';
import type { ParseContext } from '../context';
import type { JsonSchemaObject, JsonSchema } from '../types';
import { extendSchemaWithMessage } from '../utils/extend-schema';

export const parseArray = (
  jsonSchema: JsonSchemaObject & { type: 'array' },
  ctx: ParseContext
): ZodType => {
  // Handle anyOf pattern first
  if (jsonSchema.anyOf || jsonSchema.oneOf || jsonSchema.allOf) {
    const { anyOf, oneOf, allOf, ...base } = jsonSchema;

    let model = parseArray(base, ctx);

    if (anyOf) model = backend.intersection(model, parseAnyOf({ anyOf }, ctx));

    if (oneOf) model = backend.intersection(model, parseOneOf({ oneOf }, ctx));

    if (allOf) model = backend.intersection(model, parseAllOf({ allOf }, ctx));

    return model;
  }

  const modernPrefix =
    jsonSchemaDraft(ctx.root) === '2020-12' && Array.isArray(jsonSchema.prefixItems);
  const tupleItems = modernPrefix ? (jsonSchema.prefixItems as JsonSchema[]) : jsonSchema.items;

  if (Array.isArray(tupleItems)) {
    const restSchema = modernPrefix ? jsonSchema.items : jsonSchema.additionalItems;
    const parsedItems = tupleItems.map((item, index) =>
      parseSchema(item, {
        ...ctx,
        path: [...ctx.path, modernPrefix ? 'prefixItems' : 'items', index],
      })
    );
    const prefixSchemas = parsedItems.map((_, length) =>
      backend.tuple(parsedItems.slice(0, length), undefined)
    );

    let fullLengthSchema: ZodType;

    if (restSchema === false) {
      fullLengthSchema = backend.tuple(parsedItems, undefined);
    } else if (restSchema && restSchema !== true) {
      fullLengthSchema = backend.tuple(
        parsedItems,
        parseSchema(restSchema as JsonSchema, {
          ...ctx,
          path: [...ctx.path, modernPrefix ? 'items' : 'additionalItems'],
        })
      );
    } else {
      fullLengthSchema = backend.tuple(parsedItems, backend.any());
    }

    const variants = [...prefixSchemas, fullLengthSchema];

    let tupleSchema: ZodType = variants.length === 1 ? variants[0] : backend.union(variants);

    if (typeof jsonSchema.minItems === 'number') {
      tupleSchema = backend.refine<unknown[]>(
        tupleSchema,
        value => value.length >= jsonSchema.minItems!,
        `Array must contain at least ${jsonSchema.minItems} element(s)`
      );
    }

    if (typeof jsonSchema.maxItems === 'number') {
      tupleSchema = backend.refine<unknown[]>(
        tupleSchema,
        value => value.length <= jsonSchema.maxItems!,
        `Array must contain at most ${jsonSchema.maxItems} element(s)`
      );
    }

    return tupleSchema;
  }

  let zodSchema =
    jsonSchema.items === undefined || jsonSchema.items === true
      ? backend.array(backend.any())
      : backend.array(
          parseSchema(jsonSchema.items as JsonSchema, { ...ctx, path: [...ctx.path, 'items'] })
        );

  zodSchema = extendSchemaWithMessage(
    zodSchema,
    jsonSchema,
    'minItems',
    (zs, minItems, errorMessage) => backend.minItems(zs, minItems, errorMessage)
  );
  zodSchema = extendSchemaWithMessage(
    zodSchema,
    jsonSchema,
    'maxItems',
    (zs, maxItems, errorMessage) => backend.maxItems(zs, maxItems, errorMessage)
  );

  // Handle generic 'min' property as alias for 'minItems'
  return zodSchema;
};
