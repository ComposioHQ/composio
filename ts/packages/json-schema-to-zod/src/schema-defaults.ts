import { dequal } from 'dequal/lite';
import { MAX_DEREFERENCED_NODES, MAX_NODE_DEPTH } from './contract-constants';
import type { JsonSchema } from './types';
import {
  createJsonSchemaReferenceResolver,
  ignoresJsonSchemaReferenceSiblings,
  jsonSchemaDraft,
  isJsonSchemaKeywordActive,
  schemaChildPosition,
  type SchemaPosition,
} from './schema-policy';
import { compilePattern } from './utils/compile-pattern';
import { isPlainObject } from './utils/is-plain-object';
import { createWholeSchemaGuard, guardSchemaAt } from './whole-schema-validation';

type Node = Record<string, unknown>;
const object = <T>(value: T): value is T & Node =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** How a document's schemas complete a value. */
export type DefaultPlan = ReturnType<typeof assertJsonSchemaDefaults>;

const indexSchemaLocations = (schema: JsonSchema): WeakMap<object, Array<string | number>> => {
  const locations = new WeakMap<object, Array<string | number>>();
  const indexed = new WeakSet<object>();

  const index = (value: unknown, path: Array<string | number>): void => {
    if (typeof value !== 'object' || value === null || indexed.has(value)) return;

    indexed.add(value);
    locations.set(value, path);
    Object.entries(value).forEach(([key, child]) =>
      index(child, [...path, Array.isArray(value) ? Number(key) : key])
    );
  };

  index(schema, []);
  return locations;
};

/** Defaults are materialization annotations, so incompatible values fail once. */
export const assertJsonSchemaDefaults = (schema: JsonSchema) => {
  const draft = jsonSchemaDraft(schema);
  const resolver = createJsonSchemaReferenceResolver(schema);
  const oldRefs = ignoresJsonSchemaReferenceSiblings(schema);
  const locations = indexSchemaLocations(schema);
  const guards = new WeakMap<object, ReturnType<typeof createWholeSchemaGuard>>();

  const accepts = (node: unknown, value: unknown): boolean => {
    if (typeof node === 'boolean') return node;

    // Construction has already checked that branch schemas are objects or booleans.
    const schemaNode = node as Node;

    let guard = guards.get(schemaNode);

    if (!guard) {
      guard = createWholeSchemaGuard(
        guardSchemaAt(schemaNode as JsonSchema, { root: schema, path: locations.get(schemaNode)! })
      );
      guards.set(schemaNode, guard);
    }

    return guard(value).length === 0;
  };

  const inheritedDefault = (node: unknown): Node | undefined => {
    if (!object(node)) return undefined;

    if (!(oldRefs && typeof node.$ref === 'string') && node.default !== undefined) return node;

    return typeof node.$ref === 'string'
      ? inheritedDefault(resolver.resolve(node, node.$ref))
      : undefined;
  };

  const arrayLayout = (node: Node): { prefix: unknown[]; rest: unknown } => {
    const modern = draft === '2020-12' && Array.isArray(node.prefixItems);
    const prefix = modern ? node.prefixItems : Array.isArray(node.items) ? node.items : [];
    const rest = modern
      ? node.items
      : Array.isArray(node.items)
        ? node.additionalItems
        : node.items;

    return { prefix: prefix as unknown[], rest };
  };

  const patterns = new WeakMap<object, Array<[RegExp, unknown]>>();

  /** Completing a value keeps its kind: an object stays an object. */
  const apply = <T>(
    node: unknown,
    value: T,
    active: Set<object>,
    budget: { nodes: number; exceeded: boolean },
    depth = 0
  ): T => {
    if (--budget.nodes < 0 || depth >= MAX_NODE_DEPTH) {
      budget.exceeded = true;
      return value;
    }

    if (!object(node)) return value;

    const original = value;

    const descend = <U>(child: unknown, input: U): U =>
      apply(child, input, active, budget, depth + 1);

    if (typeof node.$ref === 'string') {
      value = descend(resolver.resolve(node, node.$ref), value);

      if (oldRefs) return value;
    }

    if (Array.isArray(node.allOf)) for (const child of node.allOf) value = descend(child, value);

    for (const keyword of ['anyOf', 'oneOf'])
      if (Array.isArray(node[keyword])) {
        const branch = node[keyword].find(child => accepts(child, original));

        value = descend(branch, value);
      }

    if (Object.hasOwn(node, 'if'))
      value = descend(node[accepts(node.if, original) ? 'then' : 'else'], value);

    // Class instances are kept as they are: a copy would lose what they hold.
    if (isPlainObject(value)) {
      const result = { ...value };

      const set = (key: string, input: unknown): void => {
        Object.defineProperty(result, key, {
          value: input,
          enumerable: true,
          configurable: true,
          writable: true,
        });
      };

      const properties = object(node.properties) ? node.properties : {};

      for (const [key, child] of Object.entries(properties)) {
        if (Object.hasOwn(result, key)) set(key, descend(child, result[key]));
        else {
          const owner = inheritedDefault(child);

          if (owner) {
            if (active.has(owner))
              throw new Error('Unsupported recursive JSON Schema default materialization.');

            set(
              key,
              apply(
                child,
                structuredClone(owner.default),
                new Set(active).add(owner),
                budget,
                depth + 1
              )
            );
          }
        }
      }

      let matchers = patterns.get(node);

      if (!matchers) {
        matchers = Object.entries(object(node.patternProperties) ? node.patternProperties : {}).map(
          ([pattern, child]) => [
            compilePattern('patternProperties', pattern, { path: locations.get(node)! }),
            child,
          ]
        );
        patterns.set(node, matchers);
      }

      for (const key of Object.keys(result)) {
        let matched = false;

        for (const [matcher, child] of matchers)
          if (matcher.test(key)) {
            matched = true;
            set(key, descend(child, result[key]));
          }

        if (!Object.hasOwn(properties, key) && !matched)
          set(key, descend(node.additionalProperties, result[key]));
      }

      value = result;

      for (const keyword of ['dependencies', 'dependentSchemas'])
        if (isJsonSchemaKeywordActive(keyword, draft) && object(node[keyword])) {
          for (const [key, child] of Object.entries(node[keyword]))
            if (object(original) && Object.hasOwn(original, key) && object(child))
              value = descend(child, value);
        }
    }

    if (Array.isArray(value)) {
      const { prefix, rest } = arrayLayout(node);

      // SAFETY: each item is replaced by its completed self, so the array keeps its type.
      value = value.map((input: unknown, index) =>
        descend(index < prefix.length ? prefix[index] : rest, input)
      ) as T;
    }

    if (node.readOnly && (Array.isArray(value) || isPlainObject(value))) Object.freeze(value);

    return value;
  };

  // A path step is a property name or the array positions [start, end) it covers.
  type Step = string | { start: number; end?: number };

  const overlaps = (left: Step[], right: Step[]): boolean =>
    left.every((step, index) => {
      const other = right[index]!;

      if (typeof step === 'string' || typeof other === 'string') return step === other;

      return (
        (step.end === undefined || other.start < step.end) &&
        (other.end === undefined || step.start < other.end)
      );
    });

  const label = (path: Step[]): string =>
    path
      .map(step =>
        typeof step === 'string' ? step : `${step.start}${step.end === undefined ? '..' : ''}`
      )
      .join('.') || '<root>';

  // All conjunction checks share one budget, including comparisons between defaults.
  let remainingChecks = MAX_DEREFERENCED_NODES;

  const spendDefaultCheck = (): void => {
    if (--remainingChecks < 0)
      throw new RangeError('JSON Schema default checking exceeds the supported work budget.');
  };

  const conflicts = (root: Node): void => {
    // Only paths with the same property names can overlap, so group by that shape.
    const assignments = new Map<string, Array<[Step[], unknown]>>();

    const collect = (value: unknown, path: Step[], active: Set<object>): void => {
      if (!object(value) || active.has(value)) return;

      spendDefaultCheck();
      const next = new Set(active).add(value);

      if (oldRefs && typeof value.$ref === 'string')
        return collect(resolver.resolve(value, value.$ref), path, next);

      if (value.default !== undefined) {
        const shape = JSON.stringify(path.map(step => (typeof step === 'string' ? step : null)));
        const group = assignments.get(shape) ?? [];

        assignments.set(shape, group);

        for (const [other, previous] of group) {
          spendDefaultCheck();

          if (overlaps(path, other) && !dequal(previous, value.default))
            throw new Error(`Unsupported conflicting JSON Schema defaults at ${label(path)}.`);
        }

        group.push([path, value.default]);
      }

      if (typeof value.$ref === 'string') collect(resolver.resolve(value, value.$ref), path, next);

      if (object(value.properties))
        Object.entries(value.properties).forEach(([key, child]) =>
          collect(child, [...path, key], next)
        );

      if (Array.isArray(value.allOf)) value.allOf.forEach(branch => collect(branch, path, next));

      const { prefix, rest } = arrayLayout(value);

      prefix.forEach((child, start) => collect(child, [...path, { start, end: start + 1 }], next));
      collect(rest, [...path, { start: prefix.length }], next);
    };

    collect(root, [], new Set());
  };

  /** The evaluated schemas, each before the ones it contains. */
  const nodes: Node[] = [];
  const visited = new WeakSet<object>();

  const visit = (value: unknown, position: SchemaPosition): void => {
    if (position === 'value' || typeof value !== 'object' || value === null || visited.has(value))
      return;

    visited.add(value);

    if (position === 'schema' && object(value)) {
      if (oldRefs && typeof value.$ref === 'string') {
        visit(resolver.resolve(value, value.$ref), 'schema');
        return;
      }

      nodes.push(value);

      if (typeof value.$ref === 'string') visit(resolver.resolve(value, value.$ref), 'schema');
    }

    Object.entries(value).forEach(([key, child]) =>
      visit(child, schemaChildPosition(position, key, child, draft))
    );
  };

  visit(schema, 'schema');

  const declaresDefault = nodes.some(node => node.default !== undefined);

  // Without defaults there is nothing to check, whatever the document's size.
  for (const node of declaresDefault ? nodes : []) {
    if (Array.isArray(node.allOf)) conflicts(node);

    if (node.default === undefined) continue;

    if (!accepts(node, node.default))
      throw new Error(
        `Invalid JSON Schema default at ${locations.get(node)?.join('.') || '<root>'}: value does not satisfy its schema.`
      );

    const budget = { nodes: 100_000, exceeded: false };

    apply(node, node.default, new Set([node]), budget);

    if (budget.exceeded)
      throw new RangeError(
        'JSON Schema default expansion exceeds the supported node or depth budget.'
      );
  }

  const materializes = declaresDefault || nodes.some(node => node.readOnly);

  return {
    /** A fresh copy of the default `node` declares or inherits, as authored. */
    defaultOf: (node: JsonSchema) => {
      const owner = inheritedDefault(node);

      return owner && structuredClone(owner.default);
    },
    /** Fills in the defaults a value of `node` leaves out, and freezes read-only output. */
    materialize: (value: unknown, node: JsonSchema = schema) => {
      if (!materializes) return value;

      const budget = { nodes: 100_000, exceeded: false };
      const materialized = apply(node, value, new Set(), budget);

      return budget.exceeded ? value : materialized;
    },
  };
};
