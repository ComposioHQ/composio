import { dequal } from 'dequal/lite';
import * as z from 'zod/v4';

import type { DefaultPlan } from './schema-defaults';
import { schemaObjectOf } from './schema-policy';
import type { TupleSpelling } from './source-schema';
import type { JsonSchema } from './types';
import { isPlainObject } from './utils/is-plain-object';
import type { WholeSchemaGuard } from './whole-schema-validation';

export type ZodRawShape = Readonly<Record<string, z.ZodType>>;

/**
 * What a converted model carries in its Zod definition. Zod's clones reuse the
 * definition, so `.describe()`, `.meta()`, and refinements keep the source.
 */
export type Carrier = {
  /**
   * A fresh copy of the declaration the model exports. `tuples` restates the
   * tuples of a single property; a complete document always keeps its own,
   * because its references can point into them.
   */
  readonly declaration: (tuples?: TupleSpelling) => JsonSchema;
  readonly guard: WholeSchemaGuard;
  /** A fresh copy of the default an absent value takes; `undefined` if it may not be absent. */
  readonly fallback: () => ReturnType<DefaultPlan['defaultOf']>;
  /** Fills in the defaults an accepted value leaves out, and freezes read-only output. */
  readonly materialize: DefaultPlan['materialize'];
};

export type ObjectCarrier = Carrier & {
  /** Models of the named properties, built when something reads the shape. */
  readonly shape: () => ZodRawShape;
  readonly catchall: z.ZodType;
  /** Whether the shape and catchall state every assertion of the source. */
  readonly editable: boolean;
};

const carrierKey = Symbol.for('@composio/json-schema-to-zod/carrier');

type Carrying<C extends Carrier> = { [carrierKey]: C };

/**
 * A copy of the containers in a JSON value. JSON has no `undefined`, so a
 * member that holds it is absent. Class instances are kept as they are.
 */
const copyJson = <T>(value: T, copies = new Map<unknown, unknown>()): T => {
  if (!copies.has(value)) {
    if (Array.isArray(value)) {
      const copy: unknown[] = [];

      copy.length = value.length;
      copies.set(value, copy);

      for (let index = 0; index < value.length; index++) {
        if (index in value) copy[index] = copyJson(value[index], copies);
      }
    } else if (isPlainObject(value)) {
      const copy = {};

      copies.set(value, copy);

      for (const [key, member] of Object.entries(value))
        if (member !== undefined) z.core.util.assignProp(copy, key, copyJson(member, copies));
    } else return value;
  }

  // SAFETY: each copy is stored under the container whose members it holds.
  return copies.get(value) as T;
};

const ANNOTATIONS = [
  'title',
  'description',
  'default',
  'examples',
  'readOnly',
  'writeOnly',
  'deprecated',
] as const;

/** The carried declaration with the annotations edited on the model since. */
const declarationOf = (
  model: z.core.$ZodType,
  carrier: Carrier,
  tuples?: TupleSpelling
): JsonSchema => {
  const source = carrier.declaration(tuples);
  const metadata = z.globalRegistry.get(model) ?? {};
  const edited = ANNOTATIONS.filter(key => Object.hasOwn(metadata, key));

  if (edited.length === 0) return source;

  const declaration = new Map<string, unknown>(Object.entries(schemaObjectOf(source)));

  for (const key of edited) {
    if (metadata[key] === undefined) declaration.delete(key);
    else declaration.set(key, structuredClone(metadata[key]));
  }

  return Object.fromEntries(declaration);
};

/** Makes `inst` parse and export through its carrier instead of its Zod structure. */
const carry = (inst: z.ZodType, carrier: Carrier): void => {
  const zod = inst._zod;

  if (carrier.fallback() !== undefined) zod.optin = 'optional';

  const exportAs = (tuples?: TupleSpelling) => {
    // Exporters do not visit the annotation parent of a schema that supplies
    // its own document, but still follow the link when they finish. Copy the
    // inherited metadata and detach it.
    if (zod.parent) {
      const metadata = z.globalRegistry.get(inst);

      if (metadata) z.globalRegistry.add(inst, metadata);

      delete zod.parent;
    }

    return schemaObjectOf(declarationOf(inst, carrier, tuples));
  };

  // Exporters try `toJSONSchema` first, which is not told the target dialect.
  // Current ones then call `processJSONSchema`, which is, so leave them the
  // declarations whose tuples depend on it. Older Zod has only the first hook.
  const knowsTarget = zod.processJSONSchema !== undefined;

  zod.toJSONSchema = () => {
    const portable = exportAs('portable');

    return knowsTarget && !dequal(portable, exportAs()) ? undefined : portable;
  };

  zod.processJSONSchema = ({ target }, json) => {
    Object.assign(json, exportAs(target === 'draft-2020-12' ? '2020-12' : '7'));
  };

  zod.parse = (payload, ctx) => {
    const backward = ctx.direction === 'backward';
    const input = copyJson(payload.value);
    const fallback = input === undefined ? carrier.fallback() : undefined;

    // Only parsing fills in a default: encoding leaves an absent value absent.
    if (backward && fallback !== undefined) return payload;

    const value = input === undefined ? fallback : input;
    const issues =
      value === undefined
        ? [{ code: 'required', message: 'Required', path: [] }]
        : carrier.guard(value);

    for (const { code, keys, message, path } of issues)
      payload.issues.push({
        ...(keys
          ? { code: 'unrecognized_keys', keys: [...keys] }
          : { code: 'custom', params: { keyword: code } }),
        message,
        path: [...path],
        input: payload.value,
        inst,
      });

    if (issues.length > 0) return payload;

    // A default that breaks an enclosing assertion leaves the valid input as it is.
    const materialized = backward ? value : carrier.materialize(value);

    payload.value =
      materialized === value || carrier.guard(materialized).length === 0 ? materialized : value;
    return payload;
  };
};

const JsonSchemaValue = z.core.$constructor<z.ZodAny, z.core.$ZodAnyDef & Carrying<Carrier>>(
  'JsonSchemaValue',
  (inst, def) => {
    z.ZodAny.init(inst, def);
    carry(inst, def[carrierKey]);
  }
);

const isEdited = (def: z.core.$ZodObjectDef, carrier: ObjectCarrier): boolean => {
  if (def.catchall !== carrier.catchall) return true;

  const shape = carrier.shape();
  const keys = Object.keys(def.shape);

  return (
    keys.length !== Object.keys(shape).length || keys.some(key => def.shape[key] !== shape[key])
  );
};

/**
 * A real `ZodObject`, so frameworks that ask for an object schema accept it.
 * A structural edit (`.extend()`, `.partial()`, `.strict()`, a clone with
 * another shape) leaves the source behind and parses as the native object of
 * its property models, unless the source asserts something they cannot state.
 */
const JsonSchemaObject = z.core.$constructor<
  z.ZodObject,
  z.core.$ZodObjectDef & Partial<Carrying<ObjectCarrier>>
>('JsonSchemaObject', (inst, def) => {
  const carrier = def[carrierKey];
  const edited = carrier !== undefined && isEdited(def, carrier);

  if (edited) {
    if (!carrier.editable)
      throw new Error(
        'Cannot structurally edit a schema guarded by JSON Schema assertions. Edit the JSON Schema source and convert it again.'
      );

    delete def[carrierKey];
  }

  z.ZodObject.init(inst, def);

  if (carrier && !edited) carry(inst, carrier);
});

export const carryValue = (carrier: Carrier): z.ZodType =>
  new JsonSchemaValue({ type: 'any', [carrierKey]: carrier });

export const carryObject = (carrier: ObjectCarrier): z.ZodType =>
  new JsonSchemaObject({
    type: 'object',
    get shape() {
      return carrier.shape();
    },
    catchall: carrier.catchall,
    [carrierKey]: carrier,
  });

/**
 * Returns the effective source of a converted model. A model whose structure
 * was edited, or that has refinements of its own, no longer has one.
 */
export const getJsonSchemaSource = (schema: unknown): JsonSchema | undefined => {
  if (!(schema instanceof z.core.$ZodType)) return undefined;

  const def: z.core.$ZodTypeDef & Partial<Carrying<Carrier>> = schema._zod.def;
  const carrier = def[carrierKey];

  return carrier && !def.checks?.length ? declarationOf(schema, carrier) : undefined;
};
