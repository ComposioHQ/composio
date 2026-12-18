import type { ZodType } from 'zod/v4';
import { JsonSchemaRefResolutionError, JsonSchemaToZodError } from '../errors';
import { jsonSchemaToZod } from '@composio/json-schema-to-zod';
import {
  createJsonSchemaReferenceResolver,
  decodeJsonPointer,
  ignoresJsonSchemaReferenceSiblings,
  jsonSchemaDraft,
  schemaChildPosition,
  type SchemaPosition,
} from '@composio/json-schema-to-zod/schema-policy';
import {
  MAX_DEREFERENCED_NODES,
  MAX_NODE_DEPTH,
  MAX_NULL_CHECK_DEPTH,
  MAX_NULL_CHECK_NODES,
  MAX_REF_CHAIN_DEPTH,
} from './jsonSchemaContract';
import logger from './logger';
import { isPlainObject } from './modifiers/FileToolModifier.utils.neutral';

// `MAX_DEREFERENCED_NODES` bounds the nodes one `dereferenceJsonSchema` call
// visits. Inlining copies a target once per `$ref` to it, so `$defs` whose
// entries each reference the next one twice expand exponentially while staying
// under both depth caps. The largest recorded Composio schemas visit about
// 2,600 nodes. The null-check bounds cap one null-acceptance check; past
// either, null is not proven accepted.
const CYCLE_BREAK_SENTINEL = { type: 'object', additionalProperties: true } as const;

const REFERENCE_CONTROLS = new Set(['$id', 'id', '$anchor', '$recursiveAnchor']);
const REFERENCE_ANNOTATIONS = new Set([
  '$comment',
  '$schema',
  'title',
  'description',
  'default',
  'examples',
  'deprecated',
  'readOnly',
  'writeOnly',
]);

function conjoinReference(resolved: unknown, siblings: Record<string, unknown>): unknown {
  if (resolved === false) return false;

  if (resolved === true) return siblings;

  if (!isPlainObject(resolved)) return resolved;

  const assertions = (value: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(value).filter(([key]) => !REFERENCE_ANNOTATIONS.has(key)));

  const annotations = Object.fromEntries(
    [...Object.entries(resolved), ...Object.entries(siblings)].filter(([key]) =>
      REFERENCE_ANNOTATIONS.has(key)
    )
  );
  const targetAssertions = assertions(resolved);
  const siblingAssertions = Object.fromEntries(
    Object.entries(assertions(siblings)).filter(([key]) => !REFERENCE_CONTROLS.has(key))
  );
  const controls = Object.fromEntries(
    Object.entries(siblings).filter(([key]) => REFERENCE_CONTROLS.has(key))
  );

  if (
    !Object.keys(targetAssertions).length ||
    !Object.keys(siblingAssertions).length ||
    JSON.stringify(targetAssertions) === JSON.stringify(siblingAssertions)
  )
    return { ...resolved, ...siblings };

  return { ...annotations, ...controls, allOf: [targetAssertions, siblingAssertions] };
}

/**
 * In-band hint attached to the cycle-break sentinel when lenient mode
 * substitutes it for a dangling `$ref`. Makes the degradation visible to
 * LLMs that read the wrapped tool's schema — without it the LLM sees a
 * useless permissive object and no prose context. Wording is intentionally
 * context-neutral ("Schema shape", not "Output shape") because the helper
 * is used for both `inputParameters` and `outputParameters`. Overridden
 * when the caller's `$ref` node carries its own `description` sibling
 * (Draft 2020-12 sibling-keyword semantics).
 */
const UNRESOLVED_REF_DESCRIPTION =
  'Schema shape unresolved at the source — validate loosely. ' +
  'See https://github.com/ComposioHQ/composio/issues/3307.';

/**
 * Strategy for `dereferenceJsonSchema` when an internal `$ref` cannot be
 * resolved (target missing under `$defs`/`definitions`, or a malformed
 * pointer beneath the internal `#/` prefix).
 *
 * - `'throw'` (default): throw `JsonSchemaRefResolutionError`. Right for
 *   first-party / custom-tool schemas where a dangling `$ref` is a developer
 *   bug worth surfacing.
 * - `'sentinel'`: replace the offending node with the cycle-break sentinel
 *   (`{ type: 'object', additionalProperties: true }`). Right for schemas
 *   sourced from an upstream service the caller cannot edit (e.g. an
 *   API-provided tool definition that emits `$ref` without a `$defs`
 *   block — see https://github.com/ComposioHQ/composio/issues/3307).
 *
 * Safety caps (`MAX_REF_CHAIN_DEPTH`, `MAX_NODE_DEPTH`,
 * `MAX_DEREFERENCED_NODES`) still throw in both modes; cycle handling (already
 * permissive via `CYCLE_BREAK_SENTINEL`) is unaffected.
 */
export type UnresolvedRefStrategy = 'throw' | 'sentinel';

/**
 * Reason a `$ref` was replaced with the sentinel in `'sentinel'` mode.
 * `onReplace` callbacks receive this so callers can attribute the
 * fallback (e.g., warn at the offending tool slug).
 */
export type UnresolvedRefReason = 'missing-target' | 'malformed-pointer';

export interface DereferenceJsonSchemaOptions {
  onUnresolved?: UnresolvedRefStrategy;
  /** Finite declaration formats must reject recursive graphs instead of approximating them. */
  onCycle?: 'sentinel' | 'throw';
  /**
   * Invoked once per replaced node in `'sentinel'` mode. The ref is the
   * original pointer string from the schema; reason distinguishes a
   * missing `$defs` target from a malformed pointer.
   */
  onReplace?: (ref: string, reason: UnresolvedRefReason) => void;
}
const REF_RESOLUTION_FIXES = [
  'Ensure the $ref pointer matches a path in $defs or definitions',
  'External $ref pointers (http://, https://, file://, …) are not resolved by the SDK',
];

/**
 * Tagged result of attempting to resolve a `$ref`. `failedAt` is populated
 * only for the segment-walk path so strict-mode error meta stays identical
 * to the pre-lenient-mode shape.
 */
type ResolutionResult =
  | { kind: 'ok'; value: unknown }
  | { kind: 'unresolved'; reason: 'malformed-pointer'; failedAt?: string }
  | { kind: 'unresolved'; reason: 'missing-target'; failedAt: string };

const tryStep = (cursor: unknown, segment: string): ResolutionResult => {
  if (cursor === null || typeof cursor !== 'object') {
    return { kind: 'unresolved', reason: 'missing-target', failedAt: segment };
  }

  if (Array.isArray(cursor)) {
    if (!/^(?:0|[1-9]\d*)$/.test(segment)) {
      return { kind: 'unresolved', reason: 'malformed-pointer', failedAt: segment };
    }

    const i = Number(segment);

    if (!Number.isInteger(i) || i < 0 || i >= cursor.length) {
      return { kind: 'unresolved', reason: 'missing-target', failedAt: segment };
    }

    return { kind: 'ok', value: cursor[i] };
  }

  const obj = cursor as Record<string, unknown>;

  if (!Object.prototype.hasOwnProperty.call(obj, segment)) {
    return { kind: 'unresolved', reason: 'missing-target', failedAt: segment };
  }

  return { kind: 'ok', value: obj[segment] };
};

/** Resolves a local reference: `''`, or a `#` fragment holding a JSON Pointer. */
const tryResolvePointer = (root: Record<string, unknown>, pointer: string): ResolutionResult => {
  if (pointer === '#' || pointer === '') return { kind: 'ok', value: root };

  const segments = decodeJsonPointer(pointer.slice(1));

  if (segments === undefined) return { kind: 'unresolved', reason: 'malformed-pointer' };

  let cursor: unknown = root;

  for (const seg of segments) {
    const step = tryStep(cursor, seg);

    if (step.kind === 'unresolved') return step;

    cursor = step.value;
  }

  return { kind: 'ok', value: cursor };
};

const throwResolutionError = (
  pointer: string,
  result: Extract<ResolutionResult, { kind: 'unresolved' }>
): never => {
  if (result.reason === 'malformed-pointer') {
    throw new JsonSchemaRefResolutionError(`Unsupported $ref pointer: ${pointer}`, {
      meta: { ref: pointer },
      possibleFixes: REF_RESOLUTION_FIXES,
    });
  }

  throw new JsonSchemaRefResolutionError(`Cannot resolve $ref ${pointer}`, {
    meta: {
      ref: pointer,
      failedAt: result.failedAt,
    },
    possibleFixes: REF_RESOLUTION_FIXES,
  });
};

/**
 * Inlines internal JSON Schema `$ref` pointers (`#/$defs/...` and legacy
 * `#/definitions/...`) so the returned schema can be safely handed to
 * consumers that don't tolerate unresolved references (e.g. AJV in
 * `@mastra/schema-compat`). External (`http://`, `https://`, …) refs are
 * left untouched. Cycles are broken with `{ type: 'object',
 * additionalProperties: true }`. The input is never mutated.
 *
 * By default, unresolved internal refs throw `JsonSchemaRefResolutionError`.
 * Pass `{ onUnresolved: 'sentinel' }` to replace the offending node with the
 * cycle-break sentinel instead — appropriate for schemas sourced from an
 * upstream service the caller cannot edit (the Composio API ships some
 * `outputParameters` with a `$ref` into `#/$defs/...` but never declares
 * `$defs`; see https://github.com/ComposioHQ/composio/issues/3307).
 *
 * @throws {JsonSchemaRefResolutionError} on malformed pointers, missing
 * targets (strict mode only), or chains past the depth cap or an expansion
 * past the node cap (both modes).
 */
export function dereferenceJsonSchema<T = unknown>(
  schema: T,
  options?: DereferenceJsonSchemaOptions
): T {
  if (!isPlainObject(schema)) return schema;

  const strategy: UnresolvedRefStrategy = options?.onUnresolved ?? 'throw';
  const onReplace = options?.onReplace;
  const root = schema as Record<string, unknown>;
  const references = createJsonSchemaReferenceResolver(root);
  const visiting = new WeakSet<object>();

  let visited = 0;

  const cycle = (): unknown => {
    if (options?.onCycle === 'throw') {
      throw new JsonSchemaRefResolutionError(
        'Unsupported recursive JSON Schema reference in a finite schema declaration.'
      );
    }

    return { ...CYCLE_BREAK_SENTINEL };
  };

  const cloneChildren = (
    obj: Record<string, unknown>,
    visitedRefs: ReadonlySet<string>,
    chainDepth: number,
    nodeDepth: number,
    position: SchemaPosition
  ): Record<string, unknown> =>
    Object.fromEntries(
      Object.entries(obj)
        .filter(([key]) => obj !== root || (key !== '$defs' && key !== 'definitions'))
        .map(([key, value]) => [
          key,
          walk(
            value,
            visitedRefs,
            chainDepth,
            nodeDepth + 1,
            schemaChildPosition(position, key, value, jsonSchemaDraft(root))
          ),
        ])
    );

  // `function` (not `const`) so `cloneChildren` above can call it via hoisting.
  function walk(
    node: unknown,
    visitedRefs: ReadonlySet<string>,
    chainDepth: number,
    nodeDepth: number,
    position: SchemaPosition
  ): unknown {
    if (nodeDepth >= MAX_NODE_DEPTH) {
      throw new JsonSchemaRefResolutionError(
        `JSON Schema node depth exceeded cap (${MAX_NODE_DEPTH})`,
        { possibleFixes: REF_RESOLUTION_FIXES }
      );
    }

    if (++visited > MAX_DEREFERENCED_NODES) {
      throw new JsonSchemaRefResolutionError(
        `JSON Schema $ref expansion exceeded node cap (${MAX_DEREFERENCED_NODES})`,
        { possibleFixes: REF_RESOLUTION_FIXES }
      );
    }

    if (Array.isArray(node)) {
      if (visiting.has(node)) return cycle();

      visiting.add(node);

      try {
        return node.map(item =>
          walk(
            item,
            visitedRefs,
            chainDepth,
            nodeDepth + 1,
            position === 'schema-array' ? 'schema' : 'value'
          )
        );
      } finally {
        visiting.delete(node);
      }
    }

    if (!isPlainObject(node)) return node;

    if (visiting.has(node)) return cycle();

    visiting.add(node);

    try {
      const ref = position === 'schema' && typeof node.$ref === 'string' ? node.$ref : null;
      const bundledTarget = ref === null ? undefined : references.resolve(node, ref);

      // External refs and non-$ref nodes both pass through the same clone path.
      if (ref === null || (!ref.startsWith('#') && ref !== '' && bundledTarget === undefined)) {
        if (ref !== null) {
          // Audit signal for security-sensitive deployments: a downstream
          // resolver may fetch this and trigger SSRF or local-file disclosure.
          logger.warn(`Leaving external $ref untouched: ${ref}`);
        }

        return cloneChildren(node, visitedRefs, chainDepth, nodeDepth, position);
      }

      if (chainDepth >= MAX_REF_CHAIN_DEPTH) {
        throw new JsonSchemaRefResolutionError(
          `JSON Schema $ref chain exceeded depth cap (${MAX_REF_CHAIN_DEPTH}): ${ref}`,
          { meta: { ref }, possibleFixes: REF_RESOLUTION_FIXES }
        );
      }

      const reference = references.reference(node, ref);

      if (visitedRefs.has(reference)) return cycle();

      const result: ResolutionResult =
        bundledTarget === undefined
          ? tryResolvePointer(root, ref)
          : { kind: 'ok', value: bundledTarget };

      let target: unknown;

      if (result.kind === 'ok') {
        target = result.value;
      } else if (strategy === 'sentinel') {
        // Lenient mode: replace the unresolved branch with the same
        // permissive sentinel used for cycles, and notify the caller so
        // they can emit a one-shot warn at the offending tool surface.
        // The injected `description` gives the LLM an in-band signal that
        // the branch is opaque; sibling-merge below will overwrite it with
        // a caller-provided description if the original node has one.
        onReplace?.(ref, result.reason);
        target = { ...CYCLE_BREAK_SENTINEL, description: UNRESOLVED_REF_DESCRIPTION };
      } else {
        throwResolutionError(ref, result);
      }

      const nextRefs = new Set(visitedRefs).add(reference);
      const resolved = walk(target, nextRefs, chainDepth + 1, nodeDepth + 1, 'schema');

      // Unversioned and Draft 2020-12 schemas honor adjacent assertions; a
      // declared Draft 7 document keeps its reference-only semantics.
      if (ignoresJsonSchemaReferenceSiblings(root)) return resolved;

      const siblings: Record<string, unknown> = { ...node };

      delete siblings.$ref;

      if (node === root) {
        delete siblings.$defs;
        delete siblings.definitions;
      }

      if (Object.keys(siblings).length === 0) {
        return resolved;
      }

      return conjoinReference(
        resolved,
        cloneChildren(siblings, visitedRefs, chainDepth, nodeDepth, 'schema')
      );
    } finally {
      visiting.delete(node);
    }
  }

  const out = walk(root, new Set(), 0, 0, 'schema');

  if (isPlainObject(out)) {
    delete out.$defs;
    delete out.definitions;
  }

  return out as T;
}

/**
 * Returns a deep-cloned JSON Schema in which every node that carries a
 * `properties` keyword also carries `type: "object"` when it has no explicit
 * `type`. OpenAI tolerates the omission, but Google Gemini enforces OpenAPI
 * 3.0 strictly and rejects function declarations whose nested objects are
 * missing the `type` (see https://github.com/ComposioHQ/composio/issues/4022).
 *
 * The function follows JSON Schema's schema-bearing keywords while keeping
 * property maps and instance values as containers. Nodes that already declare
 * a `type` are left untouched.
 */
export function ensureObjectTypeOnProperties<T = unknown>(schema: T): T {
  function walk(value: unknown, mode: SchemaPosition, depth = 0): unknown {
    if (depth > MAX_NODE_DEPTH) {
      throw new RangeError(`JSON Schema exceeds maximum nesting depth of ${MAX_NODE_DEPTH}`);
    }

    if (Array.isArray(value)) {
      const itemMode = mode === 'schema-array' ? 'schema' : 'value';

      return value.map(item => walk(item, itemMode, depth + 1));
    }

    if (!isPlainObject(value)) return value;

    const clone: Record<string, unknown> = {};

    for (const [key, child] of Object.entries(value)) {
      const childMode = schemaChildPosition(mode, key, child);

      Object.defineProperty(clone, key, {
        configurable: true,
        enumerable: true,
        value: walk(child, childMode, depth + 1),
        writable: true,
      });
    }

    if (mode === 'schema' && clone.properties !== undefined && clone.type === undefined) {
      clone.type = 'object';
    }

    return clone;
  }

  return walk(schema, 'schema') as T;
}

/**
 * Returns a deep-cloned JSON Schema whose `required` arrays contain each entry
 * at most once. Duplicate entries are invalid in JSON Schema 2020-12 but do
 * not change the schema's meaning, so preserving the first occurrence is safe.
 *
 * Tool schemas originate both from the Composio API and direct provider calls.
 * Keeping this normalization provider-agnostic lets every SDK provider receive
 * canonical API schemas, while providers that further transform a schema can
 * reapply it at their own emission boundary.
 */
export function deduplicateJsonSchemaRequiredArrays<T = unknown>(schema: T): T {
  const seenByPosition = new Map<SchemaPosition, WeakMap<object, unknown>>();

  function walk(value: unknown, position: SchemaPosition, depth: number): unknown {
    if (depth > MAX_NODE_DEPTH) {
      throw new RangeError(`JSON Schema exceeds maximum nesting depth of ${MAX_NODE_DEPTH}`);
    }

    if (value === null || typeof value !== 'object') return value;

    let seen = seenByPosition.get(position);

    if (!seen) {
      seen = new WeakMap();
      seenByPosition.set(position, seen);
    }

    const existing = seen.get(value);

    if (existing) return existing;

    if (Array.isArray(value)) {
      const clone: unknown[] = [];

      seen.set(value, clone);

      for (const item of value) {
        clone.push(walk(item, position === 'schema-array' ? 'schema' : 'value', depth + 1));
      }

      return clone;
    }

    const clone: Record<string, unknown> = {};

    seen.set(value, clone);

    for (const [key, child] of Object.entries(value)) {
      const normalized = walk(child, schemaChildPosition(position, key, child), depth + 1);

      setOwn(
        clone,
        key,
        position === 'schema' && key === 'required' && Array.isArray(normalized)
          ? [...new Set(normalized)]
          : normalized
      );
    }

    return clone;
  }

  return walk(schema, 'schema', 0) as T;
}

/**
 * Removes all non-required properties from the schema
 *
 * if no items are required, the schema is returned as is
 * @param schema - The JSON schema to remove non-required properties from
 * @returns The JSON schema with all non-required properties removed
 */
export const removeNonRequiredProperties = <
  T extends {
    type: 'object';
    properties?: Record<string, unknown>;
    required?: string[];
    additionalProperties?: unknown;
  },
>(
  schema: T
): T => {
  const required = schema.required;

  if (required?.length) {
    schema.properties = Object.fromEntries(
      Object.entries(schema.properties || {}).filter(([key]) => required.includes(key))
    );
  }

  // In strict mode, we don't allow additional properties
  schema.additionalProperties = false;
  return schema as T;
};

/**
 * Convert a JSON schema to a Zod schema
 * @param jsonSchema - The JSON schema to convert
 * @param strict - Uses the shared strict-provider projection, preserving optional fields as nullable
 * @returns The Zod schema
 *
 * @throws {JsonSchemaToZodError} If the JSON schema is invalid
 *
 * @example
 * ```ts
 * const zodSchema = jsonSchemaToZodSchema({
 *   type: 'object',
 *   properties: {
 *     name: { type: 'string' },
 *   },
 * });
 *
 * console.log(zodSchema);
 * ```
 *
 * @example
 * ```ts
 * const zodSchema = jsonSchemaToZodSchema({
 *   type: 'object',
 *   properties: {
 *     name: { type: 'string' },
 *     age: { type: 'number' },
 *   },
 *   required: ['name'],
 * }, { strict: true });
 *
 * console.log(zodSchema);
 *
 * // Output:
 * // z.object({
 * //   name: z.string(),
 * //   age: z.number().nullable(),
 * // })
 * ```
 */
export function jsonSchemaToZodSchema<T extends ZodType = ZodType>(
  jsonSchema: Record<string, unknown>,
  { strict }: { strict?: boolean } = {
    strict: false,
  }
): T {
  try {
    let schema = jsonSchema;

    if (strict) {
      const projection = toStrictJsonSchema(schema);

      if (projection.unsupported.length) {
        throw new Error(
          `Schema cannot be expressed as strict structured outputs: ${projection.unsupported.map(issue => `${issue.path || '<root>'}: ${issue.keyword}`).join('; ')}`
        );
      }

      schema = projection.schema;
    }

    // Convert the JSON schema properties to Zod schema
    const zodSchema = jsonSchemaToZod(schema) as T;

    return zodSchema;
  } catch (error) {
    // The cause names the offending property path; surface it in the message
    // so a single malformed property is identifiable without unwrapping.
    const detail = error instanceof Error ? `: ${error.message}` : '';

    throw new JsonSchemaToZodError(`Failed to convert JSON Schema to Zod Schema${detail}`, {
      cause: error,
    });
  }
}

/**
 * Reason recorded when strict normalization rewrites a schema node. Every
 * rewrite follows the strict-provider compatibility contract.
 *
 * - `optional-property-nullable` — a property missing from `required` was
 *   added to it and widened to accept `null`, the emulation of optional
 *   fields that OpenAI structured outputs document.
 * - `unsupported-keyword-stripped` — an annotation keyword the API rejects
 *   (`default`, `examples`, or a string `format` outside the accepted list)
 *   was removed.
 * - `one-of-converted` — `oneOf` (unsupported) became `anyOf`.
 * - `nullable-converted` — OpenAPI `nullable: true`, which Anthropic rejects
 *   on an object, became a `null` member of `type` or a null branch.
 */
export type StrictSchemaChangeReason =
  | 'optional-property-nullable'
  | 'unsupported-keyword-stripped'
  | 'one-of-converted'
  | 'nullable-converted';

/** A single strict-provider compatibility rewrite. */
export interface StrictSchemaChange {
  /** Path to the changed node relative to the root, e.g. `properties.cfg.items`. */
  path: string;
  reason: StrictSchemaChangeReason;
  /** Human-readable detail about what specifically changed. */
  detail?: string;
}

/**
 * A schema construct strict structured outputs cannot express. Rewriting it
 * would change what the tool accepts, so it is reported instead; providers
 * send such a tool without strict mode.
 */
export interface StrictSchemaIncompatibility {
  /** Path to the offending node relative to the root. */
  path: string;
  /** The keyword (or `$ref`) that has no strict-mode equivalent. */
  keyword: string;
  detail: string;
}

/** Result of {@link toStrictJsonSchema}. */
export interface StrictJsonSchemaResult {
  /**
   * The strict schema. Only usable when `unsupported` is empty; otherwise it
   * is best-effort and the original schema should be sent without strict mode.
   */
  schema: Record<string, unknown>;
  /**
   * The input schema the rewrite was computed from. Optionality is decided
   * against this schema, so it is what `omitNullToolArguments` needs.
   */
  source: Record<string, unknown>;
  /** Compatibility rewrites, capped at 50 entries; see `totalChanges`. */
  changes: StrictSchemaChange[];
  totalChanges: number;
  /** Constructs strict mode cannot express. Non-empty means "do not use `schema`". */
  unsupported: StrictSchemaIncompatibility[];
}

const MAX_STRICT_CHANGES = 50;

/** Annotation-only keywords OpenAI structured outputs rejects; safe to strip. */
const STRICT_STRIP_KEYWORDS = new Set(['examples', 'default']);

/**
 * The `format` values OpenAI structured outputs accepts on a string schema,
 * matched case-sensitively; any other value there is rejected with a 400.
 * Formats on number and integer schemas are not checked.
 */
const STRICT_STRING_FORMATS = new Set([
  'date-time',
  'time',
  'date',
  'duration',
  'email',
  'hostname',
  'ipv4',
  'ipv6',
  'uuid',
]);

/** Whether a `type` value admits strings; an absent `type` admits every type. */
const admitsString = (type: unknown): boolean =>
  type === undefined || type === 'string' || (Array.isArray(type) && type.includes('string'));

/** Keywords OpenAI structured outputs reject and that have no lossless rewrite. */
const STRICT_UNSUPPORTED_KEYWORDS = [
  'allOf',
  'prefixItems',
  'additionalItems',
  'contains',
  'dependencies',
  'dependentSchemas',
  'else',
  'if',
  'not',
  'propertyNames',
  'then',
  'unevaluatedItems',
  'unevaluatedProperties',
];

/** Whether a `type` value declares exactly the object type. */
const isObjectType = (type: unknown): boolean =>
  type === 'object' || (Array.isArray(type) && type.length === 1 && type[0] === 'object');

type StrictWalkMode = SchemaPosition;

const joinPath = (parent: string, key: string): string => (parent ? `${parent}.${key}` : key);

/**
 * Sets an own property regardless of its name: a plain assignment to a key
 * such as `__proto__` would set the prototype instead of storing the value.
 */
function setOwn(target: Record<string, unknown>, key: string, value: unknown): void {
  Object.defineProperty(target, key, {
    configurable: true,
    enumerable: true,
    value,
    writable: true,
  });
}

/**
 * The only keywords that can reject a `null` instance; every other keyword
 * constrains strings, numbers, arrays or objects and ignores `null`.
 */
const NULL_CONSTRAINT_KEYWORDS = [
  'type',
  'enum',
  'const',
  '$ref',
  'anyOf',
  'oneOf',
  'allOf',
  'not',
  'if',
  'then',
  'else',
] as const;

/**
 * Widens a property schema so that `null` is an accepted value while keeping
 * every other constraint it declares. A node whose only obstacle is `type` or
 * `anyOf` is widened in place. Anything else is wrapped whole, because JSON
 * Schema keywords apply together: adding `null` to `type` does not lift a
 * sibling `enum`. `acceptsNull` must answer for the strict output.
 */
function widenToNullable(
  node: Record<string, unknown>,
  acceptsNull: (schema: unknown) => boolean
): Record<string, unknown> {
  if (acceptsNull(node)) return node;

  const constraints = NULL_CONSTRAINT_KEYWORDS.filter(key => key in node);

  if (constraints.length === 1 && constraints[0] === 'type') {
    const members = Array.isArray(node.type) ? node.type : [node.type];

    return { ...node, type: [...members, 'null'] };
  }

  if (constraints.length === 1 && constraints[0] === 'anyOf' && Array.isArray(node.anyOf)) {
    return { ...node, anyOf: [...node.anyOf, { type: 'null' }] };
  }

  const { description, title, ...rest } = node;

  return {
    ...(description !== undefined ? { description } : {}),
    ...(title !== undefined ? { title } : {}),
    anyOf: [rest, { type: 'null' }],
  };
}

/**
 * Follows local `$ref` pointers from `node` until a concrete schema node is
 * reached. Unresolvable or over-long chains return the last node seen.
 */
function resolveLocalRefs(
  node: unknown,
  root: Record<string, unknown>,
  resolver: ReturnType<typeof createJsonSchemaReferenceResolver>
): unknown {
  let current = node;
  const siblings: Record<string, unknown>[] = [];
  const oldDialect = ignoresJsonSchemaReferenceSiblings(root);

  for (let hops = 0; hops < MAX_REF_CHAIN_DEPTH; hops++) {
    if (!isPlainObject(current) || typeof current.$ref !== 'string') break;

    const target = resolver.resolve(current, current.$ref);

    if (target === undefined) break;

    if (!oldDialect) {
      const assertions = Object.fromEntries(
        Object.entries(current).filter(([key]) => key !== '$ref' && !REFERENCE_ANNOTATIONS.has(key))
      );

      if (Object.keys(assertions).length) siblings.push(assertions);
    }

    current = target;
  }

  return siblings.length ? { allOf: [current, ...siblings] } : current;
}

/**
 * Creates the check for whether schemas of one document accept `null` as an
 * instance: every keyword in `NULL_CONSTRAINT_KEYWORDS` that is present must
 * accept it. This is the single definition of null acceptance; the strict
 * rewrite and `omitNullToolArguments` both decide with it.
 *
 * `strictOutput` answers for the schema `toStrictJsonSchema` emits instead of
 * the one it was given: the rewrite types every node that declares
 * `properties` as an object, so such a node stops accepting null.
 *
 * `followRefs: false` makes every `$ref` reject null without resolving it.
 * Folding `nullable` needs that, because a `$ref` can lead back to the node
 * being folded, whose source still accepts null. It costs at most a
 * redundant null branch.
 *
 * One check serves a whole document, and an answer is computed once per node.
 * A reference cycle never yields a null by itself, so a node met again while
 * it is being evaluated counts as rejecting. An answer that leans on that is
 * provisional until the node it leans on is done: it is kept if that node
 * does reject null and discarded otherwise.
 *
 * Each check is bounded in depth and in nodes visited. A check that meets a
 * bound proves nothing, so it rejects null whatever its other branches say,
 * which costs at most a redundant null branch or a dropped null. The nodes it
 * went through stay marked as unproven, so a later check that reaches one of
 * them neither repeats the work nor trusts the answer.
 */
function createNullCheck(
  root: Record<string, unknown>,
  strictOutput = false,
  followRefs = true
): (schema: unknown) => boolean {
  const resolver = createJsonSchemaReferenceResolver(root);
  const oldDialect = ignoresJsonSchemaReferenceSiblings(root);
  // Markers for what an answer leans on, besides the depth of a node on the path.
  const NOTHING = MAX_NULL_CHECK_DEPTH + 1;
  const A_BOUND = -1;

  type Answer = { answer: boolean; leansOn: number };
  const answers = new Map<object, Answer>();
  // Nodes whose answer is provisional, oldest first.
  const provisional: { schema: object; entry: Answer }[] = [];
  // Nodes being evaluated, mapped to their depth on the current path.
  const path = new Map<object, number>();
  // Depths of the path nodes that were met again below themselves.
  const metAgain = new Set<number>();

  let budget = 0;
  // Shallowest thing the answers used since the last reset lean on.
  let leansOn = NOTHING;

  const accepts = (schema: unknown): boolean => {
    if (typeof schema === 'boolean') return schema;

    if (!isPlainObject(schema)) return true;

    const remembered = answers.get(schema);

    if (remembered !== undefined) {
      if (path.size === 0) return remembered.answer && remembered.leansOn !== A_BOUND;

      leansOn = Math.min(leansOn, remembered.leansOn);
      return remembered.answer;
    }

    const onPath = path.get(schema);

    if (onPath !== undefined) {
      metAgain.add(onPath);
      leansOn = Math.min(leansOn, onPath);
      return false;
    }

    const depth = path.size;

    if (depth === 0) budget = MAX_NULL_CHECK_NODES;

    if (depth >= MAX_NULL_CHECK_DEPTH || budget <= 0) {
      leansOn = A_BOUND;
      return false;
    }

    budget -= 1;

    const outer = leansOn;

    leansOn = NOTHING;
    const mark = provisional.length;

    path.set(schema, depth);
    let answer = keywordsAccept(schema);
    path.delete(schema);

    const own = leansOn;
    const settled = own >= depth;
    const below = provisional.splice(mark);

    if (answer && metAgain.has(depth)) {
      // The answers below took this node for rejecting null.
      for (const other of below) answers.delete(other.schema);
    } else {
      for (const other of below) {
        const entry = other.entry;

        if (settled) {
          entry.leansOn = NOTHING;
        } else {
          if (entry.leansOn >= depth) entry.leansOn = own;

          provisional.push(other);
        }
      }
    }

    metAgain.delete(depth);

    if (depth === 0 && own === A_BOUND) answer = false;

    const entry = { answer, leansOn: settled ? NOTHING : own };

    answers.set(schema, entry);

    if (!settled) provisional.push({ schema, entry });

    leansOn = settled ? outer : Math.min(outer, own);

    if (depth === 0) {
      // Whatever is still provisional leans on a bound, and stays so.
      provisional.length = 0;
      leansOn = NOTHING;
    }

    return answer;
  };

  const keywordsAccept = (node: Record<string, unknown>): boolean => {
    if (oldDialect && typeof node.$ref === 'string') {
      const target = resolver.resolve(node, node.$ref);

      return followRefs && target !== undefined && accepts(target);
    }

    // OpenAPI `nullable: true` admits null whatever the other keywords say,
    // as the Zod conversion reads it.
    if (node.nullable === true) return true;

    if (typeof node.type === 'string' && node.type !== 'null') return false;

    if (Array.isArray(node.type) && !node.type.includes('null')) return false;

    if (strictOutput && !('type' in node) && isPlainObject(node.properties)) return false;

    if (Array.isArray(node.enum) && !node.enum.includes(null)) return false;

    if ('const' in node && node.const !== null) return false;

    if ('$ref' in node) {
      if (!followRefs) return false;

      const target = typeof node.$ref === 'string' ? resolver.resolve(node, node.$ref) : undefined;

      if (target === undefined || !accepts(target)) return false;
    }

    if (Array.isArray(node.anyOf) && !node.anyOf.some(accepts)) return false;

    if (Array.isArray(node.oneOf)) {
      const matches = node.oneOf.filter(accepts).length;

      // The strict rewrite turns oneOf into anyOf.
      if (matches === 0 || (matches > 1 && !strictOutput)) return false;
    }

    if (Array.isArray(node.allOf) && !node.allOf.every(accepts)) return false;

    if ('not' in node && accepts(node.not)) return false;

    if ('if' in node) {
      const branch = accepts(node.if) ? 'then' : 'else';

      if (branch in node && !accepts(node[branch])) return false;
    }

    return true;
  };

  return accepts;
}

/** Object keywords a strict projection cannot conjoin with a `$ref` beside them. */
const OBJECT_ASSERTION_KEYWORDS = [
  'properties',
  'required',
  'additionalProperties',
  'minProperties',
  'maxProperties',
  'patternProperties',
  'propertyNames',
  'dependentSchemas',
  'dependentRequired',
  'dependencies',
  'unevaluatedProperties',
];

/** What one strict projection collects while it rewrites a document. */
type StrictProjection = {
  root: Record<string, unknown>;
  unsupported: StrictSchemaIncompatibility[];
  /** Resolved references, re-checked against the rewritten schema. */
  references: { path: string; ref: string }[];
  recordChange: (change: StrictSchemaChange) => void;
  /** Null acceptance of the strict output. */
  acceptsNull: (schema: unknown) => boolean;
};

/**
 * Closes one strict schema node whose children are already rewritten: a
 * `$ref` keeps pointing at its normalized definition, and an object lists
 * every property as required, widening the optional ones to accept `null`.
 * `node` is the node before its children were rewritten; `out` after.
 */
function normalizeStrictNode(
  node: Record<string, unknown>,
  out: Record<string, unknown>,
  path: string,
  projection: StrictProjection
): Record<string, unknown> {
  if (typeof node.$ref === 'string') {
    if (
      OBJECT_ASSERTION_KEYWORDS.some(keyword => Object.hasOwn(node, keyword)) ||
      node.type === 'object' ||
      (Array.isArray(node.type) && node.type.includes('object'))
    ) {
      projection.unsupported.push({
        path,
        keyword: '$ref',
        detail: 'object assertions beside $ref require a separate strict projection',
      });
    }

    const resolution =
      node.$ref === '#' || node.$ref.startsWith('#/')
        ? tryResolvePointer(projection.root, node.$ref)
        : ({ kind: 'unresolved', reason: 'malformed-pointer' } as const);

    if (resolution.kind === 'unresolved') {
      projection.unsupported.push({
        path,
        keyword: '$ref',
        detail: `unresolved $ref "${node.$ref}"`,
      });
    } else {
      projection.references.push({ path, ref: node.$ref });
    }

    // The referenced definition is normalized where it is declared.
    return out;
  }

  const declaresObjectType =
    out.type === 'object' || (Array.isArray(out.type) && out.type.includes('object'));

  if (!declaresObjectType && !isPlainObject(out.properties)) return out;

  if (out.properties !== undefined && !isPlainObject(out.properties)) return out;

  const properties: Record<string, unknown> = {};

  if (isPlainObject(out.properties)) {
    for (const [name, propertySchema] of Object.entries(out.properties)) {
      setOwn(properties, name, propertySchema);
    }
  }

  const declaredRequired = new Set(
    Array.isArray(out.required) ? out.required.filter(entry => typeof entry === 'string') : []
  );

  for (const [name, propertySchema] of Object.entries(properties)) {
    if (typeof propertySchema === 'boolean') {
      projection.unsupported.push({
        path: joinPath(path, `properties.${name}`),
        keyword: 'properties',
        detail: 'boolean subschema',
      });
      continue;
    }

    if (declaredRequired.has(name) || !isPlainObject(propertySchema)) continue;

    setOwn(properties, name, widenToNullable(propertySchema, projection.acceptsNull));
    projection.recordChange({
      path: joinPath(path, `properties.${name}`),
      reason: 'optional-property-nullable',
      detail: `property "${name}" is now required and accepts null`,
    });
  }

  const acceptsDynamicKeys =
    out.additionalProperties === true || isPlainObject(out.additionalProperties);

  if (acceptsDynamicKeys) {
    projection.unsupported.push({
      path,
      keyword: 'additionalProperties',
      detail: 'object accepts arbitrary keys',
    });
  } else if (out.patternProperties !== undefined) {
    projection.unsupported.push({
      path,
      keyword: 'patternProperties',
      detail: 'object accepts pattern-matched keys',
    });
  } else if (Object.keys(properties).length === 0 && out.additionalProperties === undefined) {
    projection.unsupported.push({
      path,
      keyword: 'properties',
      detail: 'free-form object accepts arbitrary keys',
    });
  }

  return {
    ...out,
    ...(out.type === undefined ? { type: 'object' } : {}),
    properties,
    required: Object.keys(properties),
    ...(acceptsDynamicKeys ? {} : { additionalProperties: false }),
  };
}

/**
 * Normalizes a tool parameter schema for OpenAI structured outputs
 * (`strict: true`) at every depth, following the contract OpenAI documents:
 *
 *  - every object lists all of its properties in `required` and sets
 *    `additionalProperties: false`;
 *  - properties that were optional stay available and are widened to accept
 *    `null` (`type: ['string', 'null']`, or an extra `anyOf` branch) — the
 *    documented way to emulate optional fields. Nothing is dropped, so the
 *    model keeps every parameter it could pass before. A `null` the model
 *    sends for such a property means "omitted"; the strict providers drop it
 *    before executing the tool (see {@link omitNullToolArguments});
 *  - `type` arrays are kept as-is (the API accepts them); `oneOf` becomes
 *    `anyOf`; `default`, `examples`, and a string `format` the API does
 *    not accept are stripped; OpenAPI `nullable` is stripped too, and a
 *    node that set it to `true` is widened to accept `null`;
 *  - local `$ref`s into `$defs`/`definitions` are kept (the API supports
 *    them, including recursion) and the definitions themselves are
 *    normalized; an optional `$ref` property is widened with an `anyOf`
 *    null branch;
 *  - constructs strict mode cannot express — objects that accept arbitrary
 *    keys (schema-valued or `true` `additionalProperties`, `patternProperties`,
 *    property-less free-form objects), boolean subschemas, `allOf`,
 *    `prefixItems`, tuple-form `items`, conditional and dependency keywords,
 *    external or dangling `$ref`s, and a non-object root — are reported in
 *    `unsupported` rather than rewritten into something narrower. Callers send
 *    such a tool without strict mode.
 *
 * The input is never mutated. Every rewrite is recorded in `changes` (capped
 * at 50 entries; `totalChanges` carries the real count), and `required`
 * arrays are de-duplicated at the end.
 */
export function toStrictJsonSchema(schema: unknown): StrictJsonSchemaResult {
  const changes: StrictSchemaChange[] = [];
  const unsupported: StrictSchemaIncompatibility[] = [];
  const references: StrictProjection['references'] = [];

  let totalChanges = 0;

  const recordChange = (change: StrictSchemaChange): void => {
    totalChanges += 1;

    if (changes.length < MAX_STRICT_CHANGES) changes.push(change);
  };

  const root: Record<string, unknown> = isPlainObject(schema) ? schema : {};
  const rootResolver = createJsonSchemaReferenceResolver(root);
  const objectKindMemo = new WeakMap<object, boolean>();
  const arrayKindMemo = new WeakMap<object, boolean>();
  const objectKindUnproven = new WeakSet<object>();
  const arrayKindUnproven = new WeakSet<object>();
  const acceptsNullWithoutRefs = createNullCheck(root, true, false);
  const projection: StrictProjection = {
    root,
    unsupported,
    references,
    recordChange,
    acceptsNull: createNullCheck(root, true),
  };

  function walkChildren(
    node: Record<string, unknown>,
    mode: StrictWalkMode,
    depth: number,
    path: string
  ): Record<string, unknown> {
    const clone: Record<string, unknown> = {};

    for (const [key, child] of Object.entries(node)) {
      const childMode = schemaChildPosition(mode, key, child);

      if (childMode === 'schema-map' && isPlainObject(child)) {
        const mapClone: Record<string, unknown> = {};

        for (const [name, subSchema] of Object.entries(child)) {
          setOwn(
            mapClone,
            name,
            walk(subSchema, 'schema', depth + 1, joinPath(joinPath(path, key), name))
          );
        }

        setOwn(clone, key, mapClone);
        continue;
      }

      setOwn(clone, key, walk(child, childMode, depth + 1, joinPath(path, key)));
    }

    return clone;
  }

  type StrictWalkValue =
    Record<string, unknown> | unknown[] | string | number | boolean | null | undefined;

  function walk(
    value: unknown,
    mode: StrictWalkMode,
    depth: number,
    path: string
  ): StrictWalkValue {
    if (depth > MAX_NODE_DEPTH) {
      throw new RangeError(`JSON Schema exceeds maximum nesting depth of ${MAX_NODE_DEPTH}`);
    }

    if (Array.isArray(value)) {
      const itemMode = mode === 'schema-array' ? 'schema' : 'value';

      return value.map((item, index) => walk(item, itemMode, depth + 1, `${path}[${index}]`));
    }

    if (!isPlainObject(value)) {
      return typeof value === 'string' ||
        typeof value === 'number' ||
        typeof value === 'boolean' ||
        value === null
        ? value
        : undefined;
    }

    if (mode === 'value') return value;

    const node: Record<string, unknown> = {};

    for (const [key, child] of Object.entries(value)) {
      if (key === 'nullable') continue;

      if (STRICT_STRIP_KEYWORDS.has(key)) {
        recordChange({
          path,
          reason: 'unsupported-keyword-stripped',
          detail: `keyword "${key}" removed`,
        });
        continue;
      }

      if (
        key === 'format' &&
        typeof child === 'string' &&
        !STRICT_STRING_FORMATS.has(child) &&
        admitsString(value.type)
      ) {
        recordChange({
          path,
          reason: 'unsupported-keyword-stripped',
          detail: `format "${child}" removed`,
        });
        continue;
      }

      setOwn(node, key, child);
    }

    const convertedOneOf = Array.isArray(node.oneOf) && node.anyOf === undefined;

    if (convertedOneOf) {
      node.anyOf = node.oneOf;
      delete node.oneOf;
      recordChange({ path, reason: 'one-of-converted', detail: 'oneOf became anyOf' });
    }

    for (const keyword of STRICT_UNSUPPORTED_KEYWORDS) {
      if (node[keyword] !== undefined) {
        unsupported.push({
          path,
          keyword,
          detail: `"${keyword}" has no strict-mode equivalent`,
        });
      }
    }

    if (node.oneOf !== undefined) {
      unsupported.push({ path, keyword: 'oneOf', detail: 'oneOf beside anyOf cannot be merged' });
    }

    if (Array.isArray(node.anyOf)) {
      if (
        hasMultipleStructuredBranches(
          node.anyOf,
          'object',
          root,
          rootResolver,
          objectKindMemo,
          objectKindUnproven
        ) ||
        hasMultipleStructuredBranches(
          node.anyOf,
          'array',
          root,
          rootResolver,
          arrayKindMemo,
          arrayKindUnproven
        )
      ) {
        unsupported.push({
          path,
          keyword: convertedOneOf ? 'oneOf' : 'anyOf',
          detail:
            'multiple object or array branches in union cannot unambiguously restore strict null placeholders',
        });
      }
    }

    if (Array.isArray(node.items)) {
      unsupported.push({
        path,
        keyword: 'items',
        detail: 'tuple-form items has no strict-mode equivalent',
      });
    } else if (typeof node.items === 'boolean') {
      unsupported.push({ path, keyword: 'items', detail: 'boolean subschema' });
    }

    if (node.properties !== undefined && !isPlainObject(node.properties)) {
      unsupported.push({ path, keyword: 'properties', detail: 'properties is not an object' });
    }

    const normalized = normalizeNode(node, mode, depth, path);

    if (!('nullable' in value)) return normalized;

    const widened =
      value.nullable === true ? widenToNullable(normalized, acceptsNullWithoutRefs) : normalized;

    recordChange(
      widened === normalized
        ? { path, reason: 'unsupported-keyword-stripped', detail: 'keyword "nullable" removed' }
        : { path, reason: 'nullable-converted', detail: 'nullable became a null type' }
    );
    return widened;
  }

  function normalizeNode(
    node: Record<string, unknown>,
    mode: StrictWalkMode,
    depth: number,
    path: string
  ): Record<string, unknown> {
    return normalizeStrictNode(node, walkChildren(node, mode, depth, path), path, projection);
  }

  const normalized = walk(root, 'schema', 0, '');

  if (isPlainObject(normalized)) {
    // Wrapping a property in a null branch moves everything nested in it.
    for (const { path, ref } of references) {
      if (tryResolvePointer(normalized, ref).kind === 'unresolved') {
        unsupported.push({
          path,
          keyword: '$ref',
          detail: `$ref "${ref}" target moved by the rewrite`,
        });
      }
    }
  }

  if (!isPlainObject(normalized) || !isObjectType(normalized.type)) {
    unsupported.push({
      path: '',
      keyword: 'type',
      detail: 'root must be a non-nullable object',
    });
  }

  return {
    schema: deduplicateJsonSchemaRequiredArrays(normalized) as Record<string, unknown>,
    source: root,
    changes,
    totalChanges,
    unsupported,
  };
}

/**
 * Drops `null`-valued arguments that the tool's own schema does not accept,
 * recursively through nested objects and arrays.
 *
 * Strict structured outputs cannot express optional parameters, so
 * {@link toStrictJsonSchema} makes every parameter required and nullable. The
 * model then sends `null` for a parameter it would otherwise have omitted;
 * forwarding that `null` to the tool would fail validation against the tool's
 * real schema, so it is treated as "omitted". A `null` the original schema
 * accepts (a nullable field, an explicit "clear this value") is kept.
 *
 * @param args - Normalized tool arguments.
 * @param schema - The dereferenced tool parameter schema the arguments were
 *   produced for (`StrictJsonSchemaResult.source`).
 * @returns A new object; the input is not mutated.
 */
export function omitNullToolArguments(
  args: Record<string, unknown>,
  schema: unknown
): Record<string, unknown> {
  const root: Record<string, unknown> = isPlainObject(schema) ? schema : {};

  return omitNulls(args, root, 0, createNullCheck(root), createBranchSelector(root)) as Record<
    string,
    unknown
  >;
}

function hasMultipleStructuredBranches(
  branches: readonly unknown[],
  kind: 'object' | 'array',
  root: Record<string, unknown>,
  resolver: ReturnType<typeof createJsonSchemaReferenceResolver>,
  memo: WeakMap<object, boolean>,
  unproven: WeakSet<object>
): boolean {
  const budget = { remaining: MAX_NULL_CHECK_NODES };

  let matchedCount = 0;

  for (const branch of branches) {
    if (branchMatchesStructuredKind(branch, kind, root, resolver, memo, unproven, budget)) {
      if (budget.remaining < 0) return true;

      matchedCount += 1;

      if (matchedCount > 1) return true;
    }
  }

  return false;
}

function branchMatchesStructuredKind(
  start: unknown,
  kind: 'object' | 'array',
  root: Record<string, unknown>,
  resolver: ReturnType<typeof createJsonSchemaReferenceResolver>,
  memo: WeakMap<object, boolean>,
  unproven: WeakSet<object>,
  budget: { remaining: number }
): boolean {
  if (!isPlainObject(start)) return false;

  const ignoreSiblings = ignoresJsonSchemaReferenceSiblings(root);
  const visited = new Set<object>();
  const stack: unknown[] = [start];

  while (stack.length > 0) {
    const node = stack.pop();

    if (!isPlainObject(node) || visited.has(node)) continue;

    if (unproven.has(node)) {
      unproven.add(start);
      budget.remaining = -1;
      return true;
    }

    const cached = memo.get(node);

    if (cached === true) {
      memo.set(start, true);
      return true;
    }

    if (cached === false) continue;

    if (--budget.remaining < 0) {
      unproven.add(start);
      return true;
    }

    visited.add(node);

    const ref = node.$ref;

    if (typeof ref === 'string' && ignoreSiblings) {
      const target = resolver.resolve(node, ref);

      if (target !== undefined) stack.push(target);

      continue;
    }

    const isDirectMatch =
      kind === 'object'
        ? isPlainObject(node.properties) ||
          node.type === 'object' ||
          (Array.isArray(node.type) && node.type.includes('object'))
        : node.items !== undefined ||
          node.type === 'array' ||
          (Array.isArray(node.type) && node.type.includes('array'));

    if (isDirectMatch) {
      memo.set(start, true);
      memo.set(node, true);
      return true;
    }

    if (typeof ref === 'string') {
      const target = resolver.resolve(node, ref);

      if (target !== undefined) stack.push(target);
    }

    for (const keyword of ['anyOf', 'oneOf', 'allOf'] as const) {
      const subBranches = node[keyword];

      if (Array.isArray(subBranches)) {
        for (const sub of subBranches) stack.push(sub);
      }
    }
  }

  for (const node of visited) memo.set(node, false);

  return false;
}

function excludesStructuredKind(
  start: unknown,
  wanted: 'properties' | 'items',
  root: Record<string, unknown>,
  resolver: ReturnType<typeof createJsonSchemaReferenceResolver>
): boolean {
  const expected = wanted === 'properties' ? 'object' : 'array';
  const ignoreSiblings = ignoresJsonSchemaReferenceSiblings(root);

  const matchesKind = (value: unknown): boolean =>
    expected === 'object' ? isPlainObject(value) : Array.isArray(value);

  let remaining = MAX_NULL_CHECK_NODES;

  const excludes = (node: unknown, seen: ReadonlySet<object>, depth: number): boolean => {
    if (node === false) return true;

    if (!isPlainObject(node) || seen.has(node) || depth >= MAX_NULL_CHECK_DEPTH || --remaining < 0)
      return false;

    const next = new Set(seen).add(node);

    if (typeof node.$ref === 'string') {
      const target = resolver.resolve(node, node.$ref);

      if (target !== undefined && excludes(target, next, depth + 1)) return true;

      if (ignoreSiblings) return false;
    }

    if (typeof node.type === 'string' && node.type !== expected) return true;

    if (Array.isArray(node.type) && !node.type.includes(expected)) return true;

    if (Object.hasOwn(node, 'const') && !matchesKind(node.const)) return true;

    if (Array.isArray(node.enum) && !node.enum.some(matchesKind)) return true;

    if (Array.isArray(node.allOf) && node.allOf.some(sub => excludes(sub, next, depth + 1)))
      return true;

    for (const keyword of ['anyOf', 'oneOf'] as const) {
      const branches = node[keyword];

      if (
        Array.isArray(branches) &&
        branches.length > 0 &&
        branches.every(sub => excludes(sub, next, depth + 1))
      ) {
        return true;
      }
    }

    return false;
  };

  return excludes(start, new Set(), 0);
}

/** Collects applicable structural shapes before removing strict null placeholders. */
function createBranchSelector(root: Record<string, unknown>) {
  const resolver = createJsonSchemaReferenceResolver(root);
  const shapes = new WeakMap<object, unknown>();

  return (schema: unknown, value: unknown): Record<string, unknown> | undefined => {
    const wanted = Array.isArray(value) ? 'items' : 'properties';

    let remaining = MAX_NULL_CHECK_NODES;

    const combine = (
      nodes: Record<string, unknown>[],
      keyword: 'allOf' | 'anyOf'
    ): Record<string, unknown> => {
      if (wanted === 'items') {
        const clauses = nodes
          .map(node => node.items)
          .filter(item => typeof item === 'boolean' || isPlainObject(item));

        return clauses.length
          ? { items: clauses.length === 1 ? clauses[0] : { [keyword]: clauses } }
          : {};
      }

      const names = new Set(
        nodes.flatMap(node => (isPlainObject(node.properties) ? Object.keys(node.properties) : []))
      );
      const properties = Object.fromEntries(
        [...names].map(name => {
          const clauses = nodes.map(node =>
            isPlainObject(node.properties) && Object.hasOwn(node.properties, name)
              ? node.properties[name]
              : true
          );

          return [name, clauses.length === 1 ? clauses[0] : { [keyword]: clauses }];
        })
      );

      return names.size ? { properties } : {};
    };

    const find = (
      node: unknown,
      depth: number,
      active: ReadonlySet<object>
    ): Record<string, unknown> => {
      let resolved: unknown = node;

      if (isPlainObject(node)) {
        if (!shapes.has(node)) shapes.set(node, resolveLocalRefs(node, root, resolver));

        resolved = shapes.get(node);
      }

      if (
        !isPlainObject(resolved) ||
        depth >= MAX_NODE_DEPTH ||
        --remaining < 0 ||
        active.has(resolved)
      )
        return {};

      const next = new Set(active).add(resolved);
      const conjuncts: Record<string, unknown>[] = Object.hasOwn(resolved, wanted)
        ? [{ [wanted]: resolved[wanted] }]
        : [];

      if (Array.isArray(resolved.allOf))
        conjuncts.push(...resolved.allOf.map(branch => find(branch, depth + 1, next)));

      for (const keyword of ['anyOf', 'oneOf']) {
        const branches = resolved[keyword];

        if (!Array.isArray(branches)) continue;

        const candidates = branches.filter(
          branch => !excludesStructuredKind(branch, wanted, root, resolver)
        );

        if (candidates.length) {
          conjuncts.push(
            combine(
              candidates.map(branch => find(branch, depth + 1, next)),
              'anyOf'
            )
          );
        }
      }

      return combine(conjuncts, 'allOf');
    };

    const selected = find(schema, 0, new Set());

    return remaining < 0 || !Object.keys(selected).length ? undefined : selected;
  };
}

function omitNulls(
  value: unknown,
  schema: unknown,
  depth: number,
  acceptsNull: (schema: unknown) => boolean,
  selectBranch: ReturnType<typeof createBranchSelector>
): unknown {
  if (depth > MAX_NODE_DEPTH) {
    throw new RangeError(`Tool arguments exceed maximum nesting depth of ${MAX_NODE_DEPTH}`);
  }

  const node = selectBranch(schema, value);

  if (Array.isArray(value)) {
    const items = node && isPlainObject(node.items) ? node.items : undefined;

    return value.map(item => omitNulls(item, items, depth + 1, acceptsNull, selectBranch));
  }

  if (!isPlainObject(value)) return value;

  const properties = node && isPlainObject(node.properties) ? node.properties : {};
  const clone: Record<string, unknown> = {};

  for (const [key, child] of Object.entries(value)) {
    const propertySchema = Object.prototype.hasOwnProperty.call(properties, key)
      ? properties[key]
      : undefined;

    if (child === null) {
      if (propertySchema === undefined || acceptsNull(propertySchema)) {
        setOwn(clone, key, child);
      }

      continue;
    }

    setOwn(clone, key, omitNulls(child, propertySchema, depth + 1, acceptsNull, selectBranch));
  }

  return clone;
}
