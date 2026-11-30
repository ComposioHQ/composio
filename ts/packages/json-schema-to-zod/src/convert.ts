import { assertJsonSchemaDefaults } from './schema-defaults';
import type { ZodBackend } from './backend/types';
import type { OptionsOf, ParseContext } from './context';
import { parseObjectShape } from './parsers/parse-object-shape';
import { parseSchema } from './parsers/parse-schema';
import type { JsonSchema, JsonSchemaObject } from './types';
import { createWholeSchemaGuard, requiresWholeSchemaValidation } from './whole-schema-validation';
import {
  prepareJsonSchemaObjectPolicy,
  projectJsonSchemaAnnotations,
  createJsonSchemaReferenceResolver,
} from './schema-policy';

type ConverterOptions<S> = OptionsOf<S> & { withoutAnnotations?: boolean };

/** The two conversion entry points, bound to one backend. */
export const createConverter = <S>(backend: ZodBackend<S>) => {
  const contextFor = (root: JsonSchema, options: ConverterOptions<S>): ParseContext<S> => ({
    path: [],
    seen: new Map(),
    root,
    referenceResolver: createJsonSchemaReferenceResolver(root),
    ...options,
    backend,
  });

  const jsonSchemaToZod = (schema: JsonSchema, options: ConverterOptions<S> = {}): S => {
    const effective =
      options.withoutDefaults || options.withoutDescribes || options.withoutAnnotations
        ? projectJsonSchemaAnnotations(schema, options)
        : prepareJsonSchemaObjectPolicy(schema);
    const defaultPlan = options.withoutDefaults ? undefined : assertJsonSchemaDefaults(effective);
    const parsedSchema = parseSchema(effective, contextFor(effective, options));

    const guarded = requiresWholeSchemaValidation(effective)
      ? backend.attachGuard(parsedSchema, createWholeSchemaGuard(effective))
      : parsedSchema;
    const finalized = backend.finalize(
      defaultPlan
        ? backend.attachMaterializedGuard(
            guarded,
            createWholeSchemaGuard(effective),
            options.parserOverride ? undefined : defaultPlan
          )
        : guarded
    );
    return options.parserOverride ? finalized : backend.attachSource(finalized, effective);
  };

  const jsonSchemaToZodShape = (
    schema: JsonSchema,
    options: ConverterOptions<S> = {}
  ): Record<string, S> => {
    if (typeof schema !== 'object' || schema === null) {
      return {};
    }

    const objectSchema = (
      options.withoutDefaults || options.withoutDescribes || options.withoutAnnotations
        ? projectJsonSchemaAnnotations(schema, options)
        : prepareJsonSchemaObjectPolicy(schema)
    ) as JsonSchemaObject;

    if (!options.withoutDefaults) assertJsonSchemaDefaults(objectSchema);
    return parseObjectShape(objectSchema, contextFor(objectSchema, options));
  };

  return { jsonSchemaToZod, jsonSchemaToZodShape };
};
