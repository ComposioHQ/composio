/**
 * JSON-schema property-key sanitization.
 *
 * Some providers constrain the characters and/or length of tool `input_schema`
 * property keys (e.g. Anthropic's Messages API validates every key against
 * `^[a-zA-Z0-9_.-]{1,64}$` and rejects the whole `tools` array on a single
 * violation). Composio tool schemas can surface keys that break such rules —
 * OData parameters like `$top` / `@microsoft.graph.conflictBehavior`, or
 * over-long `__`-flattened keys.
 *
 * This module rewrites offending keys to conforming aliases before the schema is
 * sent to the provider, and records a reverse mapping so the original parameter
 * names can be restored before a tool call is executed against the Composio
 * backend. The *constraint* (which keys are valid and how an illegal key is
 * rewritten) is injected as a {@link KeySanitizationPolicy} so the mechanism
 * stays provider-agnostic; the traversal, collision handling, reverse mapping,
 * prototype safety and depth cap live here.
 *
 * The reverse mapping mirrors the schema's nesting (object `properties`, array
 * `items`/`prefixItems`, and the composition keywords `allOf`/`anyOf`/`oneOf` /
 * `not`/`if`/`then`/`else`, whose renames fold into the value level they share)
 * rather than being a single flat lookup. This matters because an alias generated
 * at one nesting level (e.g. `$top` -> `dollar_top`) must not rewrite a
 * legitimately-named `dollar_top` key that happens to exist at a different level.
 * Renames in dynamic positions or unresolved definitions are rejected when
 * their original argument location cannot be restored. Finite references can
 * be resolved before aliasing; ambiguous argument mappings fail construction.
 *
 * @packageDocumentation
 * @module utils/schemaPropertyKeys
 */

import { isPlainObject } from './modifiers/FileToolModifier.utils.neutral';
import { jsonSchemaToZod } from '@composio/json-schema-to-zod';
import { z } from 'zod/v3';
import { JSONSchemaPropertySchema } from '../types/tool.types';
import {
  isJsonSchemaKeywordActive,
  jsonSchemaDraft,
} from '@composio/json-schema-to-zod/schema-policy';

const NamePredicateSchema = z.union([z.boolean(), JSONSchemaPropertySchema]);

/** Maximum schema nesting we traverse, matching `dereferenceJsonSchema`'s cap. */
const MAX_SCHEMA_DEPTH = 512;

/**
 * Provider-specific key constraint. The mechanism reserves every already-valid
 * sibling key before aliasing, so {@link aliasKey} only needs to produce a
 * conforming alias that is distinct from the supplied `taken` set.
 */
export interface KeySanitizationPolicy {
  /** Whether a key already conforms to the provider's constraint. */
  isValidKey(key: string): boolean;
  /**
   * Produce a conforming alias for an illegal `key`, guaranteed distinct from
   * every entry in `taken` (the already-assigned keys at the same object level).
   */
  aliasKey(key: string, taken: ReadonlySet<string>): string;
}

/**
 * Reverse mapping used to restore original property names at execution time.
 *
 * It is shaped like the schema it was derived from so restoration is scoped to
 * the exact location a rename happened:
 *  - `renames` — `sanitized -> original` for keys renamed at *this* value level
 *    (including renames folded in from composition keywords).
 *  - `children` — restoration mapping for the value under each (sanitized) key,
 *    keyed by the sanitized key. Only present for children that contain renames.
 *  - `items` — restoration mapping for array element values. A single mapping
 *    applies to every element; an array of mappings applies positionally (JSON
 *    Schema tuple validation / `prefixItems`). Only present when array elements
 *    contain renames.
 *  - `restItems` — restoration mapping for array elements *past* a positional
 *    `items`/`prefixItems` tuple (a 2020-12 single `items` schema sitting next to
 *    `prefixItems`). Only present when those trailing elements contain renames.
 */
export interface KeyMapping {
  renames: Record<string, string>;
  children: Record<string, KeyMapping>;
  items?: KeyMapping | (KeyMapping | null)[];
  restItems?: KeyMapping;
}

/** Whether a mapping (or any of its descendants) actually renames a key. */
export function mappingHasRenames(mapping: KeyMapping): boolean {
  // `children` and `items` are only populated when they carry renames (see
  // `sanitizeNode`), so this stays a shallow check.
  return (
    Object.keys(mapping.renames).length > 0 ||
    Object.keys(mapping.children).length > 0 ||
    mapping.items != null ||
    mapping.restItems != null
  );
}

/**
 * Composition/applicator keywords whose sub-schema(s) constrain the *same* value
 * as the parent. Property-key renames generated inside them are merged into the
 * parent's value level, because the value carries no extra nesting for these
 * keywords. `not`/`if`/`then`/`else` hold a single sub-schema; `allOf`/`anyOf`/
 * `oneOf` hold an array of sub-schemas.
 */
const COMPOSITION_SINGLE_KEYWORDS = ['not', 'if', 'then', 'else'] as const;
const COMPOSITION_LIST_KEYWORDS = ['allOf', 'anyOf', 'oneOf'] as const;

/**
 * Positions without a concrete argument location. Names that already satisfy
 * the provider policy are preserved; required renames fail construction.
 */
const REWRITE_ONLY_SINGLE_KEYWORDS = [
  'additionalProperties',
  'contains',
  'unevaluatedProperties',
  'unevaluatedItems',
] as const;
const REWRITE_ONLY_MAP_KEYWORDS = ['patternProperties', '$defs', 'definitions'] as const;

type AliasLocation = {
  bindings: Map<string, string>;
  children: Map<string, AliasLocation>;
  draft: ReturnType<typeof jsonSchemaDraft>;
};
const newAliasLocation = (draft: AliasLocation['draft'] = '7'): AliasLocation => ({
  bindings: new Map(),
  children: new Map(),
  draft,
});
const childAliasLocation = (parent: AliasLocation, key: string): AliasLocation => {
  let child = parent.children.get(key);

  if (!child) {
    child = newAliasLocation(parent.draft);
    parent.children.set(key, child);
  }

  return child;
};

/**
 * Sanitizes a single sub-schema. Returns the rewritten node and its mapping, or
 * a `null` mapping when nothing inside it was renamed (keeps mappings sparse).
 */
function sanitizeSubschema(
  value: unknown,
  policy: KeySanitizationPolicy,
  depth: number,
  location = newAliasLocation()
): { node: unknown; mapping: KeyMapping | null } {
  if (!isPlainObject(value)) {
    return { node: value, mapping: null };
  }

  const { node, mapping } = sanitizeNode(value, policy, depth + 1, location);

  return { node, mapping: mappingHasRenames(mapping) ? mapping : null };
}

/** Sanitizes an array of positional sub-schemas (tuple `items` / `prefixItems`). */
function sanitizeTuple(
  entries: unknown[],
  policy: KeySanitizationPolicy,
  depth: number,
  location: AliasLocation
): { nodes: unknown[]; mappings: (KeyMapping | null)[] | undefined } {
  const nodes: unknown[] = [];
  const mappings: (KeyMapping | null)[] = [];

  let anyRenamed = false;

  for (const [index, entry] of entries.entries()) {
    const { node, mapping } = sanitizeSubschema(
      entry,
      policy,
      depth,
      childAliasLocation(location, `item:${index}`)
    );

    nodes.push(node);
    mappings.push(mapping);

    if (mapping) anyRenamed = true;
  }

  return { nodes, mappings: anyRenamed ? mappings : undefined };
}

/**
 * Rewrites the nested keys of a `{ name -> sub-schema }` map (e.g. `$defs`,
 * `patternProperties`). The map's own keys are names/patterns, not value
 * property keys, so they are left untouched and no restoration mapping is kept.
 */
function sanitizeSchemaMap(
  map: Record<string, unknown>,
  policy: KeySanitizationPolicy,
  depth: number,
  draft: AliasLocation['draft']
): Record<string, unknown> {
  const out: Record<string, unknown> = Object.create(null);

  for (const [key, value] of Object.entries(map)) {
    const sanitized = sanitizeSubschema(value, policy, depth, newAliasLocation(draft));

    if (sanitized.mapping)
      throw new Error(
        `Cannot restore aliases inside a schema map entry ${JSON.stringify(key)}; dereference or rename the schema first`
      );

    out[key] = sanitized.node;
  }

  return out;
}

/** Combines mappings at one argument location and rejects ambiguous aliases. */
function mergeMappingInto(target: KeyMapping, source: KeyMapping): void {
  for (const [alias, original] of Object.entries(source.renames)) {
    target.renames[alias] = original;
  }

  for (const [key, childSource] of Object.entries(source.children)) {
    const existing = target.children[key];

    if (existing) {
      mergeMappingInto(existing, childSource);
    } else {
      target.children[key] = childSource;
    }
  }

  if (source.items !== undefined) {
    if (target.items === undefined) target.items = source.items;
    else if (Array.isArray(target.items) && Array.isArray(source.items)) {
      for (const [index, item] of source.items.entries()) {
        if (!item) continue;

        const previous = target.items[index];

        if (previous) mergeMappingInto(previous, item);
        else target.items[index] = item;
      }
    } else if (!Array.isArray(target.items) && !Array.isArray(source.items)) {
      mergeMappingInto(target.items, source.items);
    } else {
      throw new Error('Cannot restore aliases shared by positional and uniform array schemas');
    }
  }

  if (source.restItems !== undefined) {
    if (target.restItems) mergeMappingInto(target.restItems, source.restItems);
    else target.restItems = source.restItems;
  }
}

/**
 * Recursively sanitizes the property keys of a JSON-schema node, returning the
 * rewritten node and a {@link KeyMapping} shaped like the node. Traversal covers
 * object `properties`, array `items`/`prefixItems`, the composition keywords
 * (`allOf`/`anyOf`/`oneOf`, `not`/`if`/`then`/`else` — whose renames merge into
 * this level), and the rewrite-only positions in {@link REWRITE_ONLY_SINGLE_KEYWORDS}
 * / {@link REWRITE_ONLY_MAP_KEYWORDS}.
 *
 * The input node is never mutated; a new node is returned.
 */
function sanitizeNode(
  node: Record<string, unknown>,
  policy: KeySanitizationPolicy,
  depth = 0,
  location = newAliasLocation(jsonSchemaDraft(node))
): {
  node: Record<string, unknown>;
  mapping: KeyMapping;
} {
  if (depth >= MAX_SCHEMA_DEPTH) {
    throw new Error(
      `Tool schema nesting exceeded the maximum supported depth (${MAX_SCHEMA_DEPTH})`
    );
  }

  const result: Record<string, unknown> = { ...node };
  // Lookup/result tables are prototype-free so a property key that collides with
  // an `Object.prototype` member (`__proto__`, `constructor`, `toString`, …)
  // becomes a plain own entry instead of resolving to (or reparenting via) the
  // inherited member. Keeps reserved property names as data.
  const renames: Record<string, string> = Object.create(null);
  const children: Record<string, KeyMapping> = Object.create(null);
  const mapping: KeyMapping = { renames, children };
  const properties = node.properties;

  if (isPlainObject(properties)) {
    const newProperties: Record<string, unknown> = Object.create(null);
    const renamedOriginalToSanitized: Record<string, string> = Object.create(null);
    // Reserve all already-valid keys up front so they keep their exact names and
    // sanitized aliases are generated around them (a valid `dollar_top` must not
    // be clobbered by a sanitized `$top`).
    const taken = new Set<string>();

    for (const key of Object.keys(properties)) {
      if (policy.isValidKey(key)) {
        taken.add(key);
      }
    }

    for (const [key, rawValue] of Object.entries(properties)) {
      const safeKey = policy.isValidKey(key) ? key : policy.aliasKey(key, taken);

      taken.add(safeKey);
      const previous = location.bindings.get(safeKey);

      if (previous !== undefined && previous !== key) {
        throw new Error(
          `Conflicting schema alias ${JSON.stringify(safeKey)} for ${JSON.stringify(previous)} and ${JSON.stringify(key)}`
        );
      }

      location.bindings.set(safeKey, key);

      const { node: childNode, mapping: childMapping } = sanitizeSubschema(
        rawValue,
        policy,
        depth,
        childAliasLocation(location, `property:${safeKey}`)
      );

      newProperties[safeKey] = childNode;

      if (childMapping) {
        children[safeKey] = childMapping;
      }

      if (safeKey !== key) {
        renames[safeKey] = key;
        renamedOriginalToSanitized[key] = safeKey;
      }
    }

    result.properties = newProperties;

    // Keep `required` in sync with the renamed keys at this level.
    if (Array.isArray(node.required)) {
      result.required = node.required.map(name =>
        typeof name === 'string' && renamedOriginalToSanitized[name]
          ? renamedOriginalToSanitized[name]
          : name
      );
    }
  }

  // Array element schemas come from up to two positional sources — a Draft-7
  // `items` tuple and the 2020-12 `prefixItems` tuple — plus one "applies to every
  // element" source, a single `items` schema. When `prefixItems` provides the
  // positional mapping, a sibling single `items` schema constrains the elements
  // *past* the tuple (2020-12 semantics); its renames are kept separately as
  // `restItems` so those tail elements restore too instead of being dropped (or
  // the rest mapping bleeding onto the tuple positions). Restoration reaches array
  // elements through `mapping.items`/`mapping.restItems` — a `properties`-only walk
  // would let illegal keys nested in elements through and still be rejected.
  const itemsSchema = node.items;

  let positionalItems: (KeyMapping | null)[] | undefined;
  let uniformItems: KeyMapping | undefined;

  if (isPlainObject(itemsSchema)) {
    const { node: childNode, mapping: childMapping } = sanitizeSubschema(
      itemsSchema,
      policy,
      depth,
      childAliasLocation(location, 'item:all')
    );

    result.items = childNode;

    if (childMapping) {
      uniformItems = childMapping;
    }
  } else if (Array.isArray(itemsSchema)) {
    const { nodes, mappings } = sanitizeTuple(itemsSchema, policy, depth, location);

    result.items = nodes;
    positionalItems = mappings;
  }

  const prefix =
    isJsonSchemaKeywordActive('prefixItems', location.draft) && Array.isArray(node.prefixItems)
      ? node.prefixItems
      : undefined;

  if (prefix) {
    const { nodes, mappings } = sanitizeTuple(prefix, policy, depth, location);

    result.prefixItems = nodes;
    // Active `prefixItems` determines positional schemas in 2020-12; array-form
    // `items` belongs to earlier dialects and cannot compete with it.
    positionalItems = mappings;
  }

  if (
    !prefix &&
    Array.isArray(itemsSchema) &&
    isJsonSchemaKeywordActive('additionalItems', location.draft) &&
    isPlainObject(node.additionalItems)
  ) {
    const tail = sanitizeSubschema(
      node.additionalItems,
      policy,
      depth,
      childAliasLocation(location, 'item:all')
    );

    result.additionalItems = tail.node;
    uniformItems = tail.mapping ?? undefined;
  }

  const positionalCount =
    prefix?.length ?? (Array.isArray(itemsSchema) ? itemsSchema.length : undefined);

  if (positionalCount !== undefined && uniformItems && !positionalItems) {
    positionalItems = Array.from({ length: positionalCount }, () => null);
  }

  if (positionalItems) {
    mapping.items = positionalItems;

    // A single `items` schema sitting next to a `prefixItems` tuple describes the
    // elements after the tuple; keep its mapping so they restore positionally.
    if (uniformItems) {
      mapping.restItems = uniformItems;
    }
  } else if (uniformItems) {
    mapping.items = uniformItems;
  }

  // Composition keywords constrain the *same* value, so renames generated inside
  // them are merged into this level (the value has no extra nesting for them).
  for (const keyword of COMPOSITION_SINGLE_KEYWORDS) {
    const sub = node[keyword];

    if (isPlainObject(sub)) {
      const { node: childNode, mapping: childMapping } = sanitizeSubschema(
        sub,
        policy,
        depth,
        location
      );

      result[keyword] = childNode;

      if (childMapping) {
        mergeMappingInto(mapping, childMapping);
      }
    }
  }

  for (const keyword of COMPOSITION_LIST_KEYWORDS) {
    const list = node[keyword];

    if (Array.isArray(list)) {
      result[keyword] = list.map(entry => {
        const { node: childNode, mapping: childMapping } = sanitizeSubschema(
          entry,
          policy,
          depth,
          location
        );

        if (childMapping) {
          mergeMappingInto(mapping, childMapping);
        }

        return childNode;
      });
    }
  }

  // Rewrite-only positions: keys are made compliant, but no restoration mapping
  // is kept (see the keyword lists above for why).
  for (const keyword of REWRITE_ONLY_SINGLE_KEYWORDS) {
    if (!isJsonSchemaKeywordActive(keyword, location.draft)) continue;

    const sub = node[keyword];

    if (isPlainObject(sub)) {
      const sanitized = sanitizeSubschema(sub, policy, depth, newAliasLocation(location.draft));

      if (sanitized.mapping)
        throw new Error(
          `Cannot restore aliases inside ${keyword}; provide a schema with value-addressable property names`
        );

      result[keyword] = sanitized.node;
    }
  }

  for (const keyword of REWRITE_ONLY_MAP_KEYWORDS) {
    const sub = node[keyword];

    if (isPlainObject(sub)) {
      result[keyword] = sanitizeSchemaMap(sub, policy, depth, location.draft);
    }
  }

  return { node: result, mapping };
}

/**
 * Sanitizes a tool `input_schema` so all property keys conform to `policy`.
 *
 * @param schema - The tool input schema to sanitize.
 * @param policy - Provider constraint describing valid keys and how to rewrite
 *                 illegal ones.
 * @returns The sanitized schema (a copy) and a {@link KeyMapping} for restoring
 *          the original keys. Use {@link mappingHasRenames} to tell whether
 *          anything was rewritten.
 */
export function sanitizeSchemaPropertyKeys<T extends Record<string, unknown>>(
  schema: T,
  policy: KeySanitizationPolicy
): { schema: T; mapping: KeyMapping } {
  const { node, mapping } = sanitizeNode(schema, policy);

  assertAliasConstraints(node, schema, mapping, policy, jsonSchemaDraft(schema));
  return { schema: node as T, mapping };
}

const emptyMapping: KeyMapping = { renames: {}, children: {} };

function literalChangesUnderAliases(value: unknown, mapping: KeyMapping): boolean {
  if (Array.isArray(value))
    return value.some((item, index) => {
      const itemMapping = Array.isArray(mapping.items)
        ? index < mapping.items.length
          ? mapping.items[index]
          : mapping.restItems
        : mapping.items;

      return itemMapping ? literalChangesUnderAliases(item, itemMapping) : false;
    });

  if (!isPlainObject(value)) return false;

  const originals = new Set(Object.values(mapping.renames));

  return Object.entries(value).some(
    ([key, child]) =>
      originals.has(key) ||
      Object.hasOwn(mapping.renames, key) ||
      (Object.hasOwn(mapping.children, key) &&
        literalChangesUnderAliases(child, mapping.children[key]))
  );
}

/** Reject projections whose reverse mapping cannot preserve the source assertions. */
function assertAliasConstraints(
  node: unknown,
  source: unknown,
  mapping: KeyMapping,
  policy: KeySanitizationPolicy,
  draft: AliasLocation['draft'],
  closedNamespace = false
): void {
  if (!isPlainObject(node)) return;

  // Sanitization preserves each node's shape; use its original required names
  // to distinguish authored aliases from required names rewritten above.
  const original = source as Record<string, unknown>;
  const aliases = Object.entries(mapping.renames);
  // A bare composition branch can inherit declarations from its enclosing
  // instance location. Its required names need the completed shared mapping.
  const originalToAlias = new Map<unknown, string>(
    aliases.map(([alias, original]) => [original, alias])
  );

  if (Array.isArray(node.required))
    node.required = node.required.map(name => originalToAlias.get(name) ?? name);

  const invalidNames = (names: unknown[]) =>
    names.some(name => typeof name === 'string' && !policy.isValidKey(name));

  if (
    (isPlainObject(node.properties) && invalidNames(Object.keys(node.properties))) ||
    (Array.isArray(node.required) && invalidNames(node.required))
  ) {
    throw new Error(
      'Cannot alias names inside dependency assertions or undeclared required fields'
    );
  }

  closedNamespace ||= node.additionalProperties === false;

  const collidesWithAlias = (names: unknown[]) =>
    names.some(name => typeof name === 'string' && Object.hasOwn(mapping.renames, name));

  if (Array.isArray(original.required) && collidesWithAlias(original.required)) {
    throw new Error('Cannot alias undeclared required names that collide with an argument alias');
  }

  if (aliases.length) {
    if (
      !closedNamespace &&
      (node.additionalProperties === true || isPlainObject(node.additionalProperties))
    ) {
      throw new Error(
        'Cannot alias an open or schema-valued property namespace without ambiguous argument names'
      );
    }

    const patterns = isPlainObject(node.patternProperties)
      ? Object.keys(node.patternProperties)
      : [];

    for (const [alias, original] of aliases) {
      for (const pattern of patterns) {
        const predicate = jsonSchemaToZod({ type: 'string', pattern });

        if (predicate.safeParse(alias).success) {
          throw new Error(
            'Cannot alias a property namespace that admits the alias as an original dynamic key'
          );
        }

        if (predicate.safeParse(original).success) {
          throw new Error(
            'Cannot alias without changing propertyNames or patternProperties constraints'
          );
        }
      }

      if (node.propertyNames !== undefined) {
        const parsed = NamePredicateSchema.parse(node.propertyNames);
        const predicate = jsonSchemaToZod(
          typeof parsed === 'boolean' ? parsed : Object.fromEntries(Object.entries(parsed))
        );

        if (predicate.safeParse(original).success !== predicate.safeParse(alias).success) {
          throw new Error('Cannot alias without changing propertyNames constraints');
        }
      }
    }
  }

  if (
    (Object.hasOwn(node, 'const') && literalChangesUnderAliases(node.const, mapping)) ||
    (Array.isArray(node.enum) &&
      node.enum.some(value => literalChangesUnderAliases(value, mapping)))
  ) {
    throw new Error(
      'Cannot alias object-valued const or enum assertions without changing their literal keys'
    );
  }

  for (const keyword of [...COMPOSITION_SINGLE_KEYWORDS, ...COMPOSITION_LIST_KEYWORDS]) {
    const children = node[keyword];
    const sourceChildren = original[keyword];

    for (const [index, child] of (Array.isArray(children) ? children : [children]).entries()) {
      assertAliasConstraints(
        child,
        Array.isArray(sourceChildren) ? sourceChildren[index] : sourceChildren,
        mapping,
        policy,
        draft,
        closedNamespace
      );
    }
  }

  for (const keyword of ['dependencies', 'dependentSchemas', 'dependentRequired']) {
    const dependencies = node[keyword];

    if (!isJsonSchemaKeywordActive(keyword, draft) || !isPlainObject(dependencies)) continue;

    if (invalidNames(Object.keys(dependencies)) || collidesWithAlias(Object.keys(dependencies)))
      throw new Error('Cannot alias schema dependency names');

    for (const [key, dependency] of Object.entries(dependencies)) {
      if (Array.isArray(dependency)) {
        if (invalidNames(dependency) || collidesWithAlias(dependency))
          throw new Error('Cannot alias schema dependency names');
      } else
        assertAliasConstraints(
          dependency,
          (original[keyword] as Record<string, unknown>)[key],
          mapping,
          policy,
          draft,
          closedNamespace
        );
    }
  }

  if (isPlainObject(node.properties)) {
    for (const [key, child] of Object.entries(node.properties)) {
      assertAliasConstraints(
        child,
        (original.properties as Record<string, unknown>)[mapping.renames[key] ?? key],
        mapping.children[key] ?? emptyMapping,
        policy,
        draft
      );
    }
  }

  const prefix =
    isJsonSchemaKeywordActive('prefixItems', draft) && Array.isArray(node.prefixItems)
      ? node.prefixItems
      : undefined;
  const tuple = prefix ?? (Array.isArray(node.items) ? node.items : undefined);
  const sourceTuple = (prefix ? original.prefixItems : original.items) as unknown[];

  if (tuple)
    tuple.forEach((child, index) =>
      assertAliasConstraints(
        child,
        sourceTuple[index],
        Array.isArray(mapping.items) ? (mapping.items[index] ?? emptyMapping) : emptyMapping,
        policy,
        draft
      )
    );

  const rest = prefix ? node.items : tuple ? node.additionalItems : node.items;
  const sourceRest = prefix ? original.items : tuple ? original.additionalItems : original.items;

  assertAliasConstraints(
    rest,
    sourceRest,
    tuple
      ? (mapping.restItems ?? emptyMapping)
      : (!Array.isArray(mapping.items) && mapping.items) || emptyMapping,
    policy,
    draft
  );
}

/**
 * Restores original property names in a tool-call argument object using the
 * mapping produced by {@link sanitizeSchemaPropertyKeys}. The mapping is walked
 * in lockstep with the value, so a key is only renamed at the nesting level where
 * its alias was actually generated. Nested objects and arrays are handled
 * recursively. Returns a new value; the input is not mutated.
 */
export function restoreOriginalKeys(value: unknown, mapping: KeyMapping, depth = 0): unknown {
  if (depth >= MAX_SCHEMA_DEPTH) {
    throw new Error(
      `Tool arguments nesting exceeded the maximum supported depth (${MAX_SCHEMA_DEPTH})`
    );
  }

  if (Array.isArray(value)) {
    const { items, restItems } = mapping;

    if (Array.isArray(items)) {
      return value.map((item, index) => {
        // Elements inside the tuple use their positional mapping; elements past it
        // use the trailing single-`items` rest mapping (2020-12), if any.
        const itemMapping = index < items.length ? items[index] : restItems;

        return itemMapping ? restoreOriginalKeys(item, itemMapping, depth + 1) : item;
      });
    }

    if (items) {
      return value.map(item => restoreOriginalKeys(item, items, depth + 1));
    }

    return value;
  }

  if (isPlainObject(value)) {
    // Prototype-free so a model-supplied key equal to an `Object.prototype`
    // member name (`__proto__`, `constructor`, …) is written as a plain own
    // property rather than reparenting the result or hitting an inherited member.
    const restored: Record<string, unknown> = Object.create(null);

    for (const [key, val] of Object.entries(value)) {
      // `renames`/`children` are themselves prototype-free (see `sanitizeNode`),
      // so these lookups return `undefined` for non-own keys instead of an
      // inherited function — no spurious rename and no crash on recursion.
      const originalKey = mapping.renames[key] ?? key;

      if (Object.hasOwn(restored, originalKey)) {
        throw new Error(`Cannot restore colliding argument keys to ${JSON.stringify(originalKey)}`);
      }

      const childMapping = mapping.children[key];

      restored[originalKey] = childMapping
        ? restoreOriginalKeys(val, childMapping, depth + 1)
        : val;
    }

    return restored;
  }

  return value;
}
