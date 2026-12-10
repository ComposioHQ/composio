import type { JsonSchema } from './types';
import {
  ignoresJsonSchemaReferenceSiblings,
  schemaChildPosition,
  schemaObjectOf,
  type SchemaPosition,
} from './schema-policy';

const ownedGuardKey = Symbol.for('@composio/json-schema-to-zod/owned-guard');
const structuralMethods = [
  'extend',
  'safeExtend',
  'merge',
  'pick',
  'omit',
  'partial',
  'required',
  'strict',
  'loose',
  'passthrough',
  'strip',
  'catchall',
  'refine',
  'superRefine',
  'check',
  'transform',
  'overwrite',
  'pipe',
  'and',
  'or',
  'optional',
  'nullable',
  'nullish',
  'nonoptional',
  'default',
  'prefault',
  'catch',
  'readonly',
  'brand',
  'array',
  'promise',
  'unwrap',
  'removeDefault',
  'removeCatch',
  'min',
  'max',
  'length',
  'nonempty',
  'minLength',
  'maxLength',
  'size',
  'minSize',
  'maxSize',
];
const structuralEditError = (): Error =>
  new Error(
    'Cannot structurally edit a schema guarded by JSON Schema assertions. Edit the JSON Schema source and convert it again.'
  );

const sourceKey = Symbol.for('@composio/json-schema-to-zod/source');
type Definition = Record<PropertyKey, unknown>;
type Source = {
  schema: JsonSchema;
  fields: ReadonlyArray<readonly [PropertyKey, unknown, unknown]>;
};
const isObject = (value: unknown): value is Definition =>
  typeof value === 'object' && value !== null;
const definitionOf = (schema: unknown): Definition | undefined => {
  if (!isObject(schema)) return undefined;

  const zod = schema._zod;
  const definition = isObject(zod) ? zod.def : schema._def;

  return isObject(definition) ? definition : undefined;
};
const fieldsOf = (definition: Definition) =>
  Reflect.ownKeys(definition)
    .filter(key => key !== sourceKey && key !== 'description')
    .map(key => {
      const descriptor = Object.getOwnPropertyDescriptor(definition, key)!;

      // oxlint-disable-next-line typescript/unbound-method -- compare getter identity without invoking it
      return [key, descriptor.get ?? descriptor.value, definition[key]] as const;
    });

const exportSource = (source: JsonSchema): JsonSchema => {
  const result = structuredClone(source);
  const explicitOld = ignoresJsonSchemaReferenceSiblings(source);

  const visit = (value: unknown, position: SchemaPosition): void => {
    if (!isObject(value)) return;

    for (const key of Object.keys(value))
      visit(value[key], schemaChildPosition(position, key, value[key]));

    if (position !== 'schema' || Array.isArray(value)) return;

    if (explicitOld && typeof value.$ref === 'string') {
      for (const key of Object.keys(value)) {
        if (!['$ref', '$defs', 'definitions', '$schema', '$id', 'id'].includes(key))
          delete value[key];
      }

      return;
    }
  };

  visit(result, 'schema');
  return result;
};

export const retainJsonSchemaSource = <T>(schema: T, source: JsonSchema): T => {
  const definition = definitionOf(schema);

  if (!definition) throw new TypeError('Expected a Zod schema definition.');

  const record: Source = { schema: exportSource(source), fields: fieldsOf(definition) };

  definition[sourceKey] = record;
  return schema;
};

export const jsonSchemaSourceChanged = (schema: unknown): boolean => {
  const definition = definitionOf(schema);
  const record = definition?.[sourceKey] as Source | undefined;

  if (!record || !definition) return false;

  const fields = fieldsOf(definition);

  return (
    fields.length !== record.fields.length ||
    fields.some(([key, value, actual], index) => {
      const previous = record.fields[index];

      if (key !== previous[0]) return true;

      if (value === previous[1] || actual === previous[2]) return false;

      if (key === 'shape' && isObject(actual) && isObject(previous[2])) {
        const expected = previous[2];
        const keys = Object.keys(actual);

        return (
          keys.length !== Object.keys(expected).length ||
          keys.some(name => actual[name] !== expected[name])
        );
      }

      return true;
    })
  );
};

/** Protect completed source guards without changing any global Zod prototype. */
export const protectJsonSchemaStructuralEdits = <T>(schema: T, completed = false): T => {
  const definition = definitionOf(schema)!;

  if (completed && typeof definition.wholeSchemaGuard === 'function')
    definition[ownedGuardKey] = true;

  if (!definition[ownedGuardKey]) return schema;

  if (jsonSchemaSourceChanged(schema)) throw structuralEditError();

  // Only the converter's own Zod 4 schemas reach here.
  const model = schema as Definition & {
    _zod: { constr: unknown };
    clone: (...args: unknown[]) => unknown;
  };

  Object.defineProperty(model, 'constructor', { configurable: true, value: model._zod.constr });

  for (const key of structuralMethods) {
    if (typeof model[key] === 'function')
      Object.defineProperty(model, key, {
        configurable: true,
        value: () => {
          throw structuralEditError();
        },
      });
  }

  const clone = model.clone;

  Object.defineProperty(model, 'clone', {
    configurable: true,
    value: function (this: unknown, ...args: unknown[]) {
      if (args[0] !== undefined && args[0] !== definition) throw structuralEditError();

      return clone.apply(this, args);
    },
  });
  return schema;
};

/** Returns the effective source only while the model's structural definition is unchanged. */
export const getJsonSchemaSource = (schema: unknown): JsonSchema | undefined => {
  const definition = definitionOf(schema);

  if (!definition) return undefined;

  const record = definition[sourceKey] as Source | undefined;

  if (!record) return undefined;

  if (jsonSchemaSourceChanged(schema)) return undefined;

  const source = structuredClone(record.schema);
  // A recorded source exists only on the converter's own Zod 4 schemas.
  const model = schema as Definition & { meta: () => unknown };
  const metadata = model.meta();
  const annotations: Record<string, unknown> = {};

  if (isObject(metadata)) {
    for (const key of [
      'title',
      'description',
      'default',
      'examples',
      'readOnly',
      'writeOnly',
      'deprecated',
    ])
      if (Object.hasOwn(metadata, key)) annotations[key] = metadata[key];
  }

  if (typeof model.description === 'string') annotations.description = model.description;

  if (Object.keys(annotations).length === 0) return source;

  const decorated = schemaObjectOf(source);

  for (const [key, value] of Object.entries(annotations)) {
    if (value === undefined) delete (decorated as Record<string, unknown>)[key];
    else (decorated as Record<string, unknown>)[key] = structuredClone(value);
  }

  return decorated;
};
