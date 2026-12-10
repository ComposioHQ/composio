import * as z from 'zod/v4';
import { jsonSchemaFormats } from '../formats';
import type { JsonSchema } from '../types';

import { schemaObjectOf } from '../schema-policy';
import {
  getJsonSchemaSource,
  protectJsonSchemaStructuralEdits,
  retainJsonSchemaSource,
} from '../source-schema';

import type {
  Decorations,
  IssueSink,
  NumberBound,
  ObjectPolicy,
  RunFailure,
  RunResult,
  StringFormat,
  WholeSchemaGuard,
} from './types';

type S = z.ZodType;

/** The schema type the converter builds. */
export type ZodType = z.ZodType;

/** Spreads an optional relative issue path into an issue body. */
const withPath = (path: ReadonlyArray<string | number> | undefined) =>
  path === undefined ? {} : { path: [...path] };

/** Runs `guard` first and falls back to the guard already on the schema. */
const composeGuards = (
  guard: WholeSchemaGuard,
  inner: WholeSchemaGuard | undefined
): WholeSchemaGuard => (inner ? value => guard(value) ?? inner(value) : guard);

/** Runs the schema; the failure carries zod's own error with its issues. */
const run = (schema: S, value: unknown): RunResult => {
  const result = schema.safeParse(value);

  return result.success
    ? { success: true, data: result.data }
    : { success: false, failure: result.error as RunFailure };
};

/** Applies one of the object policies the parsers use to a built object schema. */
const applyObjectPolicy = (base: z.ZodObject, policy: ObjectPolicy): S => {
  switch (policy.kind) {
    case 'strict':
      return base.strict();
    case 'loose':
      return base.passthrough();
    case 'catchall':
      return base.catchall(policy.schema);
  }
};

type Payload = { value: unknown; issues: unknown[] };
type RunContext = { readonly direction?: 'forward' | 'backward' };
type RunFn = (payload: Payload, ctx: RunContext) => Payload | Promise<Payload>;
type SchemaDef = Record<string, unknown>;
type InstrumentedDef = SchemaDef & {
  wholeSchemaGuard?: WholeSchemaGuard;
  materializedGuard?: WholeSchemaGuard;
  defaultPlan?: (value: unknown) => unknown;
};
type SchemaConstructor = { new (def: SchemaDef): S };
type Internals = {
  def: InstrumentedDef;
  constr: SchemaConstructor;
  run: RunFn;
  toJSONSchema?: () => unknown;
  parent?: S;
};

const internals = (schema: S): Internals => (schema as unknown as { _zod: Internals })._zod;

const isUnmergeable = (error: unknown): error is Error =>
  error instanceof Error && error.message.startsWith('Unmergable intersection');

const instrumentedClasses = new WeakMap<SchemaConstructor, SchemaConstructor>();
const baseClasses = new WeakMap<SchemaConstructor, SchemaConstructor>();

/**
 * A constructor that builds the schema with its own class and then wraps its
 * `_zod.run`. Zod's `clone()` calls `new inst._zod.constr(def)`, so pointing
 * `constr` at this wrapper keeps the behavior through `.describe()`,
 * `.meta()`, `.check()`, and the clones frameworks make. The schema keeps
 * its class: a guarded object is still a `ZodObject` with a `shape`.
 *
 * The wrapper reads its configuration from the definition on every run:
 * `wholeSchemaGuard` checks the source value before the base parse, and an
 * intersection turns the exception zod throws for values its branches
 * cannot merge into an issue.
 */
const instrumentedClass = (Base: SchemaConstructor): SchemaConstructor => {
  const cached = instrumentedClasses.get(Base);

  if (cached) {
    return cached;
  }

  function Instrumented(def: SchemaDef): S {
    const inst = new Base(def);
    const zod = internals(inst);

    zod.toJSONSchema = () => {
      const source = getJsonSchemaSource(inst);

      // Current Zod exporters skip visiting annotation parents when a source
      // hook supplies the document, but finalize still follows that parent.
      // Materialize inherited metadata before detaching this redundant link.
      if (source !== undefined && zod.parent) {
        const metadata = z.globalRegistry.get(inst);

        if (metadata) z.globalRegistry.add(inst, metadata);

        delete zod.parent;
      }

      return source === undefined ? undefined : schemaObjectOf(source);
    };
    zod.constr = Instrumented as unknown as SchemaConstructor;
    const runAsBase = zod.run;

    zod.run = (payload, ctx) => {
      const fail = (message: string): Payload => {
        payload.issues.push({ code: 'custom', message, input: payload.value, inst, path: [] });
        return payload;
      };

      const guard = zod.def.wholeSchemaGuard;

      if (guard !== undefined && ctx.direction !== 'backward') {
        const failure = guard(payload.value);

        if (failure !== undefined) {
          return fail(failure);
        }
      }

      const original = payload.value;

      const preserveValidInput = (parsed: Payload): Payload => {
        if (
          zod.def.defaultPlan &&
          ctx.direction !== 'backward' &&
          zod.def.materializedGuard!(original) === undefined
        ) {
          parsed.value = parsed.issues.length ? original : zod.def.defaultPlan(original);
          parsed.issues = [];
        }

        if (
          parsed.issues.length === 0 &&
          ctx.direction !== 'backward' &&
          zod.def.materializedGuard?.(parsed.value) !== undefined
        )
          parsed.value = original;

        return parsed;
      };

      const materialize = (): Payload | Promise<Payload> => {
        const result = runAsBase(payload, ctx);

        return result instanceof Promise
          ? result.then(preserveValidInput)
          : preserveValidInput(result);
      };

      if (zod.def.type !== 'intersection') {
        return materialize();
      }

      try {
        return materialize();
      } catch (error) {
        if (!isUnmergeable(error)) {
          throw error;
        }

        return fail(error.message);
      }
    };
    return protectJsonSchemaStructuralEdits(inst);
  }

  const constructor = Instrumented as unknown as SchemaConstructor;

  instrumentedClasses.set(Base, constructor);
  instrumentedClasses.set(constructor, constructor);
  baseClasses.set(constructor, Base);
  return constructor;
};

/** `schema` rebuilt through the instrumented constructor with `def`, keeping its registry metadata. */
const rebuild = (schema: S, def: InstrumentedDef): S => {
  const zod = internals(schema);
  const Base = baseClasses.get(zod.constr) ?? zod.constr;
  const rebuilt = new (instrumentedClass(Base))(def);
  const meta = z.globalRegistry.get(schema);

  if (meta) {
    z.globalRegistry.add(rebuilt, meta);
  }

  return rebuilt;
};

const attachGuard = (schema: S, guard: WholeSchemaGuard): S => {
  const zod = internals(schema);
  const wholeSchemaGuard = composeGuards(guard, zod.def.wholeSchemaGuard);

  return rebuild(
    schema,
    z.core.util.mergeDefs(zod.def, {
      wholeSchemaGuard,
    }) as InstrumentedDef
  );
};

const intersection = (left: S, right: S): S => {
  const schema = z.intersection(left, right);

  return rebuild(schema, internals(schema).def);
};

/** Wrappers carry the inner description, so `.optional()` keeps a property's description. */
const carryDescription = (inner: S, wrapper: S): S => {
  const description = z.globalRegistry.get(inner)?.description;

  if (description !== undefined) {
    z.globalRegistry.add(wrapper, { description });
  }

  return wrapper;
};

type Wrapper = 'optional' | 'nullable' | 'readonly' | 'prefault';

const rewrap: Record<Wrapper, (inner: S, def: SchemaDef) => S> = {
  optional: inner => z.optional(inner),
  nullable: inner => z.nullable(inner),
  readonly: inner => z.readonly(inner),
  prefault: (inner, def) => z.prefault(inner, def.defaultValue),
};

const isWrapper = (type: unknown): type is Wrapper =>
  typeof type === 'string' && Object.hasOwn(rewrap, type);

/**
 * Registers `annotations` on the innermost non-wrapper node, rebuilding the
 * wrappers above it since `.meta()` clones. Validation-shaped keys such as
 * `type: "integer"` must not sit on a wrapper: a nullable renders as
 * `anyOf: [inner, null]`, and a `type` beside that `anyOf` would reject null.
 */
const annotateInnermost = (schema: S, annotations: Decorations['annotations'] & object): S => {
  const def = internals(schema).def;

  if (!isWrapper(def.type)) {
    return schema.meta(annotations);
  }

  const inner = annotateInnermost(def.innerType as S, annotations);
  const wrapper = rewrap[def.type](inner, def);
  const ownMeta = z.globalRegistry.get(schema);

  if (ownMeta) {
    z.globalRegistry.add(wrapper, ownMeta);
  }

  return wrapper;
};

const decorate = (schema: S, decorations: Decorations): S => {
  const { description, annotations } = decorations;

  if (annotations === undefined) {
    return description === undefined ? schema : schema.describe(description);
  }

  if (!isWrapper(internals(schema).def.type)) {
    return schema.meta(description === undefined ? annotations : { description, ...annotations });
  }

  const annotated = annotateInnermost(schema, annotations);

  if (description !== undefined) {
    z.globalRegistry.add(annotated, { ...z.globalRegistry.get(annotated), description });
  }

  return annotated;
};

type RawIssue = Record<string, unknown>;

/** Issues pushed onto a check payload; the enclosing schemas prefix the path. */
const sinkFor = (push: (issue: RawIssue) => void): IssueSink => ({
  custom(message, options) {
    push({
      code: 'custom',
      message,
      ...withPath(options?.path),
      ...(options?.params === undefined ? {} : { params: options.params }),
    });
  },
  unrecognizedKeys(keys, message, options) {
    push({ code: 'unrecognized_keys', keys: [...keys], message, ...withPath(options?.path) });
  },
  invalidUnion(message, failures, options) {
    push({
      code: 'invalid_union',
      errors: failures.map(failure => [...failure.issues]),
      message,
      ...withPath(options?.path),
    });
  },
  forward(failure) {
    for (const issue of failure.issues) {
      push({ ...(issue as RawIssue) });
    }
  },
});

const stringFormat = (schema: S, format: StringFormat, message?: string): S => {
  const string = schema as z.ZodString;
  const refined = string.refine(jsonSchemaFormats[format], message);

  z.globalRegistry.add(refined, { ...z.globalRegistry.get(refined), format });
  return refined;
};

/**
 * The Zod vocabulary the parsers speak. The JSON Schema semantics live in the
 * parsers; this builds Zod 4 output: metadata in the global registry,
 * refinements as checks, and the whole-schema guard as a run wrapper.
 */
export const backend = {
  isSchema: (value: unknown): value is S => value instanceof z.ZodType,
  isNever: (schema: S): boolean => schema instanceof z.ZodNever,

  any: (): S => z.any(),
  lazy: (schema: () => S): S => z.lazy(schema),
  never: (): S => z.never(),
  boolean: (): S => z.boolean(),
  null: (): S => z.null(),
  string: (): S => z.string(),
  number: (): S => z.number(),
  literal: (value: string | number | boolean | null): S => z.literal(value),
  enum: (values: readonly [string, ...string[]]): S => z.enum(values as [string, ...string[]]),
  /** A schema accepting whatever `test` admits. `z.custom()` cannot be rendered as JSON Schema; a refined `any` can. */
  predicate: (test: (value: unknown) => boolean): S => z.any().refine(test),

  stringFormat,
  base64: (schema: S, message?: string): S => (schema as z.ZodString).base64(message),
  regex: (schema: S, pattern: RegExp, message?: string): S =>
    (schema as z.ZodString).regex(pattern, message),

  // Native `.int()` is a safe-integer check that also emits ±2^53-1 bounds;
  // JSON Schema integers and Ajv accept any integral number.
  integer: (schema: S, message?: string): S => {
    const integer = schema.refine(value => Number.isInteger(value), message);

    z.globalRegistry.add(integer, { ...z.globalRegistry.get(integer), type: 'integer' });
    return integer;
  },
  bound: (schema: S, kind: NumberBound, value: number, message?: string): S =>
    (schema as z.ZodNumber)[kind](value, message),

  array: (item: S): S => z.array(item),
  minItems: (schema: S, count: number, message?: string): S =>
    (schema as z.ZodArray<S>).min(count, message),
  maxItems: (schema: S, count: number, message?: string): S =>
    (schema as z.ZodArray<S>).max(count, message),
  tuple: (items: readonly S[], rest: S | undefined): S => {
    const tuple = z.tuple(items as unknown as [S]);

    return rest === undefined ? tuple : tuple.rest(rest);
  },

  object: (shape: Readonly<Record<string, S>>, policy: ObjectPolicy): S =>
    applyObjectPolicy(z.object(shape), policy),
  record: (value: S): S => z.record(z.string(), value),

  /** A union of two or more options. */
  union: (options: readonly S[]): S => z.union(options as unknown as [S, S]),
  intersection,

  optional: (schema: S): S => carryDescription(schema, schema.optional()),
  nullable: (schema: S): S => carryDescription(schema, schema.nullable()),
  // `.default()` short-circuits past the inner schema; `.prefault()` parses the default through it.
  withDefault: (schema: S, value: unknown): S =>
    carryDescription(
      schema,
      schema.prefault(() => structuredClone(value))
    ),
  readonly: (schema: S): S => carryDescription(schema, schema.readonly()),
  decorate,

  refine: <T>(schema: S, test: (value: T) => boolean, message?: string): S =>
    schema.refine(value => test(value as T), message),
  superRefine: <T>(schema: S, check: (value: T, issues: IssueSink) => void): S =>
    schema.superRefine((value, ctx) =>
      check(
        value as T,
        sinkFor(issue => ctx.addIssue(issue as unknown as z.core.$ZodRawIssue))
      )
    ),
  /**
   * Replaces the parsed value. A check that replaces the payload value keeps
   * the schema's kind, where `.transform()` would produce a pipe that cannot
   * be rendered as JSON Schema.
   */
  rewrite: <T>(schema: S, fn: (value: T, issues: IssueSink) => unknown): S =>
    schema.check(payload => {
      const sink = sinkFor(issue =>
        payload.issues.push({
          input: payload.value,
          continue: true,
          ...issue,
        } as unknown as z.core.$ZodRawIssue)
      );

      payload.value = fn(payload.value as T, sink);
    }),

  run,
  /** Checks the source value before the schema parses it. Composes with an existing guard: own first, then inner. */
  attachGuard,
  /** Keep the original input when default materialization violates source assertions. */
  attachMaterializedGuard: (
    schema: S,
    materializedGuard: WholeSchemaGuard,
    defaultPlan?: (value: unknown) => unknown
  ): S =>
    rebuild(
      schema,
      z.core.util.mergeDefs(internals(schema).def, {
        materializedGuard,
        defaultPlan,
      }) as InstrumentedDef
    ),
  finalize: (schema: S): S => protectJsonSchemaStructuralEdits(schema, true),
  attachSource: (schema: S, source: JsonSchema): S =>
    retainJsonSchemaSource(rebuild(schema, internals(schema).def), source),
};
