export type SchemaPosition =
  'schema' | 'schema-map' | 'schema-array' | 'dependencies-map' | 'value';

export { jsonSchemaFormats, withJsonSchemaFormats } from './formats';
export {
  declaredJsonSchemaDialect,
  ignoresJsonSchemaReferenceSiblings,
  jsonSchemaDraft,
  jsonSchemaReferenceSiblings,
  UnsupportedJsonSchemaDialectError,
  type JsonSchemaDialect,
  type ReferenceSiblings,
} from './dialect';
export { decodeJsonPointer, escapeJsonPointerToken } from './json-pointer';
import { isAssertedFormat } from './formats';
import { assertKeywordValues, InvalidKeywordError } from './keyword-values';
import { compilePattern } from './utils/compile-pattern';
import {
  INACTIVE_KEYWORDS,
  LITERAL_DATA_KEYWORDS,
  MAX_DEREFERENCED_NODES,
  MAX_DOCUMENT_PATTERN_LENGTH,
  MAX_NODE_DEPTH,
  SCHEMA_ARRAY_KEYWORDS,
  SCHEMA_MAP_KEYWORDS,
  SCHEMA_OR_SCHEMA_ARRAY_KEYWORDS,
  SCHEMA_OR_STRING_ARRAY_MAP_KEYWORDS,
  SCHEMA_VALUE_KEYWORDS,
  UNSUPPORTED_KEYWORDS,
} from './contract-constants';
import {
  declaredJsonSchemaDialect,
  ignoresJsonSchemaReferenceSiblings,
  jsonSchemaDraft,
} from './dialect';
import { decodeJsonPointer, escapeJsonPointerToken } from './json-pointer';

type Draft = ReturnType<typeof jsonSchemaDraft>;

const schemaMaps: ReadonlySet<string> = new Set(SCHEMA_MAP_KEYWORDS);
const schemaArrays: ReadonlySet<string> = new Set(SCHEMA_ARRAY_KEYWORDS);
const schemaValues: ReadonlySet<string> = new Set([
  ...SCHEMA_VALUE_KEYWORDS,
  ...SCHEMA_OR_SCHEMA_ARRAY_KEYWORDS,
]);
const dependencyMaps: ReadonlySet<string> = new Set(SCHEMA_OR_STRING_ARRAY_MAP_KEYWORDS);
const literalKeywords: ReadonlySet<string> = new Set(LITERAL_DATA_KEYWORDS);
const inactiveKeywords: Record<Draft, ReadonlySet<string>> = {
  '7': new Set(INACTIVE_KEYWORDS['draft-07']),
  '2020-12': new Set(INACTIVE_KEYWORDS['2020-12']),
};
const inactiveKeyword = (key: string, draft: Draft): boolean => inactiveKeywords[draft].has(key);

export const isJsonSchemaKeywordActive = (key: string, draft: Draft): boolean =>
  !inactiveKeyword(key, draft);
const compositions = ['allOf', 'anyOf', 'oneOf'] as const;
const sameInstanceValues = new Set(['if', 'then', 'else', 'not']);
const sameInstanceMaps = new Set(['dependencies', 'dependentSchemas']);
const predicates = new Set(['if', 'not', 'contains', 'propertyNames']);
const nullableOuterKeys = new Set([
  'description',
  'title',
  'default',
  'examples',
  'readOnly',
  '$schema',
  '$id',
  'id',
  '$defs',
  'definitions',
  '$anchor',
]);
const base64Pattern = '^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$';

const normalizeExtensions = (source: SchemaObject, path: readonly string[]): SchemaObject => {
  if (source.$ref === '') source.$ref = '#';

  // Older drafts mark a property itself with `required: true`, which asserts nothing here.
  if (!Array.isArray(source.required)) delete source.required;

  const types = Array.isArray(source.type) ? source.type : [source.type];

  if (Array.isArray(source.enum) && source.enum.length === 0) {
    delete source.enum;
    source.not = {};
  }

  for (const [alias, numeric, text, array] of [
    ['min', 'minimum', 'minLength', 'minItems'],
    ['max', 'maximum', 'maxLength', 'maxItems'],
  ] as const) {
    const keywords = new Set(
      types.map(type =>
        type === 'number' || type === 'integer'
          ? numeric
          : type === 'string'
            ? text
            : type === 'array'
              ? array
              : undefined
      )
    );

    for (const keyword of keywords) {
      if (keyword && typeof source[alias] === 'number' && source[keyword] === undefined)
        source[keyword] = source[alias];
    }
  }

  if (source.format === 'int64' || source.multipleOf === 1) {
    const normalized = types.map(type => (type === 'number' ? 'integer' : type));

    if (Array.isArray(source.type)) source.type = normalized;
    else if (source.type === 'number') source.type = 'integer';
  }

  for (const [bound, exclusive] of [
    ['minimum', 'exclusiveMinimum'],
    ['maximum', 'exclusiveMaximum'],
  ] as const) {
    if (source[exclusive] === true && typeof source[bound] === 'number') {
      source[exclusive] = source[bound];
      delete source[bound];
    } else if (typeof source[exclusive] === 'boolean') delete source[exclusive];
  }

  if (
    (source.type === undefined || types.includes('string')) &&
    typeof source.contentEncoding === 'string' &&
    source.contentEncoding.toLowerCase() === 'base64'
  ) {
    if (source.pattern === undefined) source.pattern = base64Pattern;
    else if (
      source.pattern !== base64Pattern &&
      !(
        Array.isArray(source.allOf) &&
        source.allOf.some(branch => isObject(branch) && branch.pattern === base64Pattern)
      )
    )
      source.allOf = [
        ...(Array.isArray(source.allOf) ? source.allOf : []),
        { pattern: base64Pattern },
      ];
  }

  if (typeof source.pattern === 'string')
    compilePattern('pattern', source.pattern, { path: [...path], maxLength: source.maxLength });

  if (isObject(source.patternProperties)) {
    for (const pattern of Object.keys(source.patternProperties))
      compilePattern('patternProperties', pattern, { path: [...path] });
  }

  if (source.nullable !== true) return source;

  delete source.nullable;
  const annotations: SchemaObject = {};

  for (const key of nullableOuterKeys) {
    if (Object.hasOwn(source, key)) {
      annotations[key] = source[key];
      delete source[key];
    }
  }

  return { ...annotations, anyOf: [source, { type: 'null' }] };
};

export const schemaChildPosition = (
  position: SchemaPosition,
  key: string,
  value: unknown,
  draft?: Draft
): SchemaPosition => {
  if (position === 'schema-map' || position === 'schema-array') return 'schema';

  if (position === 'dependencies-map') return Array.isArray(value) ? 'value' : 'schema';

  if (position !== 'schema') return 'value';

  if (
    draft &&
    (inactiveKeyword(key, draft) ||
      (draft === '2020-12' && key === 'items' && Array.isArray(value)))
  )
    return 'value';

  if (schemaMaps.has(key)) return 'schema-map';

  if (schemaArrays.has(key) || (key === 'items' && Array.isArray(value))) return 'schema-array';

  if (schemaValues.has(key)) return 'schema';

  return dependencyMaps.has(key) ? 'dependencies-map' : 'value';
};

type SchemaObject = Record<string, unknown>;
type JsonNode = SchemaObject | unknown[] | string | number | boolean | null | undefined;
const isObject = (value: unknown): value is SchemaObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The object spelling of a schema: `true` accepts everything, `false` nothing. */
export const schemaObjectOf = <T extends object>(
  schema: T | boolean
): T | Record<string, never> | { not: Record<string, never> } =>
  typeof schema === 'boolean' ? (schema ? {} : { not: {} }) : schema;

/** The value a URI fragment's JSON Pointer addresses in `root`. */
const resolvePointer = (root: unknown, fragment: string): unknown => {
  const parts = decodeJsonPointer(fragment);

  return parts?.reduce<unknown>(
    (value, key) =>
      typeof value === 'object' && value !== null && Object.hasOwn(value, key)
        ? (value as SchemaObject)[key]
        : undefined,
    root
  );
};

export type JsonSchemaReferenceResolver = {
  resolve(node: unknown, reference: string): unknown;
  isRegistered(node: unknown): boolean;
  reference(node: unknown, reference: string, relativeTo?: unknown): string;
};

/** Index registered resources without evaluating opaque extension payloads. */
export const createJsonSchemaReferenceResolver = (root: unknown): JsonSchemaReferenceResolver => {
  const draft = jsonSchemaDraft(root);
  const ignoresSiblings = ignoresJsonSchemaReferenceSiblings(root);
  const resources = new Map<string, unknown>([['', root]]);
  const anchors = new Map<string, unknown>();
  const bases = new WeakMap<object, string>();
  const indexed = new WeakSet<object>();

  const absolute = (reference: string, base: string): string => {
    try {
      return new URL(reference, base || 'https://composio.invalid/schema').href;
    } catch {
      return reference;
    }
  };

  const register = (registry: Map<string, unknown>, id: string, node: unknown): void => {
    if (registry.has(id) && registry.get(id) !== node)
      throw Object.assign(new Error('Ambiguous JSON Schema resource ' + JSON.stringify(id) + '.'), {
        code: 'ambiguous-reference',
      });

    registry.set(id, node);
  };

  const index = (value: unknown, position: SchemaPosition, inherited: string): void => {
    if (typeof value !== 'object' || value === null || indexed.has(value)) return;

    if (Array.isArray(value) && position !== 'schema-array') return;

    indexed.add(value);
    let base = inherited;

    if (position === 'schema' && isObject(value)) {
      // Draft 7 ignores an identifier beside `$ref`, which would rebase it.
      const ignored = ignoresSiblings && value !== root && typeof value.$ref === 'string';
      const id = ignored ? undefined : (value.$id ?? value.id);

      if (typeof id === 'string' && id.startsWith('#') && id !== '#') {
        // Draft 7 spells an anchor as a fragment identifier.
        register(anchors, `${inherited.split('#')[0]}${id}`, value);
      } else if (typeof id === 'string') {
        base = id === '#' ? inherited : absolute(id, inherited).replace(/#$/, '');

        if (base.includes('#')) register(anchors, base, value);
        else register(resources, base, value);
      }

      bases.set(value, base);

      if (value === root) register(resources, base.split('#')[0], value);

      if (typeof value.$anchor === 'string')
        register(anchors, `${base.split('#')[0]}#${value.$anchor}`, value);
    }

    for (const [key, child] of Object.entries(value)) {
      if (position === 'schema' && (literalKeywords.has(key) || inactiveKeyword(key, draft)))
        continue;

      const childPosition = schemaChildPosition(position, key, child, draft);

      index(child, childPosition === 'value' ? 'schema' : childPosition, base);
    }
  };

  index(root, 'schema', '');
  const rootBase = isObject(root) ? bases.get(root)! : '';

  const referenceFor = (node: unknown, reference: string): string => {
    const base =
      (typeof node === 'object' && node !== null ? bases.get(node) : undefined) ?? rootBase;

    return reference.startsWith('#') || reference === ''
      ? `${base.split('#')[0]}${reference}`
      : absolute(reference, base);
  };

  return {
    isRegistered: node => isObject(node) && bases.has(node),
    reference(node, reference, relativeTo) {
      const resolved = referenceFor(node, reference);

      if (relativeTo === undefined) return resolved;

      const destination = referenceFor(relativeTo, '');

      try {
        const target = new URL(resolved, 'https://composio.invalid/schema');
        const base = new URL(destination || '#', 'https://composio.invalid/schema');

        if (target.protocol !== base.protocol || target.host !== base.host) return resolved;

        if (target.pathname === base.pathname && target.search === base.search)
          return target.hash || '#';

        if (base.protocol !== 'https:' && base.protocol !== 'http:') return resolved;

        const from = base.pathname.split('/').slice(1, -1);
        const to = target.pathname.split('/').slice(1);

        while (from.length && to.length && from[0] === to[0]) {
          from.shift();
          to.shift();
        }

        return `${'../'.repeat(from.length)}${to.join('/')}${target.search}${target.hash}`;
      } catch {
        return resolved;
      }
    },
    resolve(node, reference) {
      const resolved = referenceFor(node, reference);
      const hash = resolved.indexOf('#');
      const uri = hash < 0 ? resolved : resolved.slice(0, hash);

      let anchor = resolved;

      if (hash >= 0 && !resolved.slice(hash + 1).startsWith('/')) {
        try {
          anchor = `${uri}#${decodeURIComponent(resolved.slice(hash + 1))}`;
        } catch {
          return undefined;
        }
      }

      if (anchors.has(anchor)) return anchors.get(anchor);

      const resource = resources.get(uri);

      return resource === undefined
        ? undefined
        : resolvePointer(resource, hash < 0 ? '' : resolved.slice(hash + 1));
    },
  };
};

/**
 * Every `$schema` at a schema position, evaluated or not, must name a
 * supported dialect (contract §1). Literal data and inactive keywords stay
 * opaque.
 */
const assertSupportedJsonSchemaDialects = (root: unknown): void => {
  const draft = jsonSchemaDraft(root);
  const seen = new WeakSet<object>();

  const visit = (value: unknown, position: SchemaPosition): void => {
    if (position === 'value' || typeof value !== 'object' || value === null || seen.has(value))
      return;

    seen.add(value);

    if (position === 'schema' && isObject(value) && value.$schema !== undefined)
      declaredJsonSchemaDialect(value.$schema);

    for (const [key, child] of Object.entries(value))
      visit(child, schemaChildPosition(position, key, child, draft));
  };

  visit(root, 'schema');
};

/** Reject reference recursion that revisits the same input without consuming a child. */
const assertReferenceGraph = (
  root: unknown,
  finite: boolean,
  resolver = createJsonSchemaReferenceResolver(root)
): ReadonlySet<SchemaObject> => {
  assertSupportedJsonSchemaDialects(root);
  const draft = jsonSchemaDraft(root);
  const old = ignoresJsonSchemaReferenceSiblings(root);
  const annotations = new WeakSet<object>();
  const reachable = new Set<SchemaObject>();
  const edges = new Map<SchemaObject, SchemaObject[]>();

  const visit = (node: unknown): void => {
    if (!isObject(node) || reachable.has(node)) return;

    reachable.add(node);

    // An evaluated schema, including a reference target inside literal data,
    // must use a supported dialect with the root's vocabulary and profile.
    if (node.$schema !== undefined) {
      declaredJsonSchemaDialect(node.$schema);

      if (jsonSchemaDraft(node) !== draft || ignoresJsonSchemaReferenceSiblings(node) !== old)
        throw new Error(
          'Unsupported JSON Schema keyword $schema: schema nodes must use the root schema dialect and reference-sibling profile.'
        );
    }

    const same: SchemaObject[] = [];

    const child = (value: unknown, sameInstance: boolean): void => {
      if (!isObject(value)) return;

      if (finite || sameInstance) same.push(value);

      visit(value);
    };

    const ref = node.$ref;

    if (typeof ref === 'string') {
      const resolved = resolver.resolve(node, ref);

      if (typeof resolved !== 'boolean' && !isObject(resolved))
        throw new Error(`Unresolved JSON Schema reference ${JSON.stringify(ref)}.`);

      if (isObject(resolved) && !resolver.isRegistered(resolved) && !annotations.has(resolved)) {
        annotations.add(resolved);
        const complex = Object.entries(resolved).some(
          ([key, value]) =>
            ['$ref', ...UNSUPPORTED_KEYWORDS, '$id', 'id', '$anchor', '$schema'].includes(key) ||
            schemaChildPosition('schema', key, value, draft) !== 'value'
        );

        if (
          complex ||
          JSON.stringify(prepareJsonSchemaObjectPolicy(resolved)) !== JSON.stringify(resolved)
        )
          throw new Error(
            'Unsupported JSON Schema reference into annotation data: target requires normalization.'
          );
      }

      child(resolved, true);
    }

    if (!(old && typeof node.$ref === 'string')) {
      for (const [key, value] of Object.entries(node)) {
        if (key === '$defs' || key === 'definitions') continue;

        const position = schemaChildPosition('schema', key, value, draft);
        const sameInstance =
          compositions.some(keyword => keyword === key) ||
          sameInstanceValues.has(key) ||
          sameInstanceMaps.has(key);

        if (position === 'schema') child(value, sameInstance);
        else if (position !== 'value' && typeof value === 'object' && value !== null)
          for (const [entry, branch] of Object.entries(value))
            if (schemaChildPosition(position, entry, branch, draft) === 'schema')
              child(branch, sameInstance);
      }
    }

    edges.set(node, same);
  };

  visit(root);
  const complete = new Set<SchemaObject>();
  const active = new Set<SchemaObject>();

  const check = (node: SchemaObject): void => {
    if (active.has(node))
      throw new Error(
        finite
          ? 'Unsupported recursive JSON Schema reference in a finite schema declaration.'
          : 'Unsupported JSON Schema reference cycle without input progress.'
      );

    if (complete.has(node)) return;

    active.add(node);

    for (const child of edges.get(node)!) check(child);

    active.delete(node);
    complete.add(node);
  };

  for (const node of reachable) check(node);

  return reachable;
};

export const assertJsonSchemaReferences = (root: unknown): void => {
  assertReferenceGraph(root, false);
};

/** For transports whose schema contract requires finite reference expansion. */
export const assertFiniteJsonSchemaReferences = (root: unknown): void => {
  assertReferenceGraph(root, true);
};

type Group = { names: Set<string>; patterns: Set<string>; open: boolean; implicit: boolean };

const objectGroup = (
  source: SchemaObject,
  resolver: JsonSchemaReferenceResolver,
  spend: () => void,
  draft: Draft,
  ignoreRefSiblings: boolean
): Group => {
  const result: Group = { names: new Set(), patterns: new Set(), open: false, implicit: false };
  const seen = [new Set<object>(), new Set<object>()];

  const visit = (node: unknown, predicate = false): void => {
    const visited = seen[Number(predicate)];

    if (!isObject(node) || visited.has(node)) return;

    spend();
    visited.add(node);

    if (ignoreRefSiblings && typeof node.$ref === 'string') {
      visit(resolver.resolve(node, node.$ref), predicate);
      return;
    }

    if (isObject(node.properties)) {
      const names = Object.keys(node.properties);

      names.forEach(name => result.names.add(name));

      if (!predicate && names.length > 0 && node.additionalProperties === undefined)
        result.implicit = true;
    }

    if (isObject(node.patternProperties))
      Object.keys(node.patternProperties).forEach(pattern => result.patterns.add(pattern));

    if (!predicate && (node.additionalProperties === true || isObject(node.additionalProperties)))
      result.open = true;

    if (typeof node.$ref === 'string') {
      visit(resolver.resolve(node, node.$ref), predicate);
    }

    for (const keyword of compositions) {
      const branches = node[keyword];

      if (Array.isArray(branches)) branches.forEach(branch => visit(branch, predicate));
    }

    for (const keyword of sameInstanceValues)
      visit(node[keyword], predicate || predicates.has(keyword));

    for (const keyword of sameInstanceMaps) {
      if (inactiveKeyword(keyword, draft)) continue;

      const entries = node[keyword];

      if (isObject(entries)) {
        Object.keys(entries).forEach(trigger => result.names.add(trigger));
        Object.values(entries).forEach(branch => visit(branch, predicate));
      }
    }
  };

  visit(source);
  return result;
};

/**
 * Asks whether a schema of one document rejects every non-object instance. Answers are shared, so
 * all calls together walk the document at most once. A node counts as `false` while its own answer
 * is pending, so a cycle in a definition that no reference reaches still terminates.
 */
const createObjectRequirement = (
  resolver: JsonSchemaReferenceResolver,
  ignoreRefSiblings: boolean
) => {
  const answers = new WeakMap<object, boolean>();

  const requiresObject = (node: unknown): boolean => {
    if (!isObject(node)) return false;

    const known = answers.get(node);

    if (known !== undefined) return known;

    answers.set(node, false);
    const reference = node.$ref;
    const targetRequiresObject =
      typeof reference === 'string' && requiresObject(resolver.resolve(node, reference));
    const siblingsAreIgnored = ignoreRefSiblings && typeof reference === 'string';
    const answer = siblingsAreIgnored
      ? targetRequiresObject
      : node.nullable !== true &&
        (node.type === 'object' ||
          (Array.isArray(node.type) && node.type.length === 1 && node.type[0] === 'object') ||
          targetRequiresObject ||
          (Array.isArray(node.allOf) && node.allOf.some(requiresObject)) ||
          ['anyOf', 'oneOf'].some(keyword => {
            const branches = node[keyword];

            return Array.isArray(branches) && branches.length > 0 && branches.every(requiresObject);
          }));

    answers.set(node, answer);
    return answer;
  };

  return requiresObject;
};

const createReferenceInliner = (
  draft: Draft,
  resolver: JsonSchemaReferenceResolver,
  contexts: WeakMap<object, unknown>
) => {
  const inlineTarget = (
    target: unknown,
    destination: unknown,
    position: SchemaPosition = 'schema',
    active = new Set<object>()
  ): unknown => {
    if (position === 'value') return structuredClone(target);

    if (typeof target !== 'object' || target === null) return target;

    if (active.has(target)) throw new TypeError('JSON Schema must contain acyclic JSON data.');

    const next = new Set(active).add(target);

    if (Array.isArray(target))
      return target.map((child, index) =>
        inlineTarget(
          child,
          destination,
          schemaChildPosition(position, String(index), child, draft),
          next
        )
      );

    const output = Object.fromEntries(
      Object.entries(target)
        .filter(([key]) => position !== 'schema' || !['$id', 'id', '$anchor'].includes(key))
        .map(([key, child]) => [
          key,
          position === 'schema' && key === '$ref' && typeof child === 'string'
            ? resolver.reference(target, child, destination)
            : inlineTarget(
                child,
                destination,
                schemaChildPosition(position, key, child, draft),
                next
              ),
        ])
    );

    if (position === 'schema') contexts.set(output, destination);

    return output;
  };

  return inlineTarget;
};

const encodeFragmentToken = (token: string): string =>
  escapeJsonPointerToken(token).replace(/[^\w\-.~!$&'()*+,;=:@]/gu, char =>
    encodeURIComponent(char)
  );

type NullablePointerContext = {
  wrapped: string[][];
  resources: ReadonlyMap<string, readonly string[]>;
  originals: WeakMap<object, SchemaObject>;
  resolver: JsonSchemaReferenceResolver;
  draft: Draft;
};
const rewriteNullablePointers = (
  effective: unknown,
  { wrapped, resources, originals, resolver, draft }: NullablePointerContext
): void => {
  const relocate = (parts: readonly string[]): string[] => {
    const output: string[] = [];

    for (let index = 0; index < parts.length; index++) {
      if (
        wrapped.some(
          prefix =>
            prefix.length === index && prefix.every((part, offset) => part === parts[offset])
        ) &&
        !nullableOuterKeys.has(parts[index])
      )
        output.push('anyOf', '0');

      output.push(parts[index]);
    }

    return output;
  };

  const seen = new WeakSet<object>();

  const rewrite = (value: unknown, position: SchemaPosition): void => {
    if (typeof value !== 'object' || value === null || seen.has(value)) return;

    seen.add(value);

    if (position === 'schema' && isObject(value)) {
      if (typeof value.$ref === 'string') {
        const authored = value.$ref;
        const absolute = resolver.reference(originals.get(value)!, authored);
        const hash = absolute.indexOf('#');
        const uri = hash >= 0 ? absolute.slice(0, hash) : absolute;
        const root = resources.get(uri);
        const fragment = hash >= 0 ? absolute.slice(hash + 1) : '';
        const authoredHash = authored.indexOf('#');
        const prefix = authoredHash >= 0 ? authored.slice(0, authoredHash) : authored;

        if (root && fragment.startsWith('/')) {
          const parts = decodeJsonPointer(fragment);

          // Unused definitions may contain unresolved references. Evaluated
          // references have already passed the same decoding preflight.
          if (parts) {
            const target = relocate([...root, ...parts]).slice(relocate(root).length);

            value.$ref = `${prefix}#/${target.map(encodeFragmentToken).join('/')}`;
          }
        }
      }
    }

    Object.entries(value).forEach(([key, child]) =>
      rewrite(child, schemaChildPosition(position, key, child, draft))
    );
  };

  rewrite(effective, 'schema');
};

/**
 * Checks every schema position before anything interprets the document, unused
 * definitions included, so a malformed schema never reaches the interpreter.
 */
const schemaShapeChecker = (rootDraft: Draft, old: boolean) => {
  let patternSize = 0;
  const seen = new Map<SchemaPosition, WeakSet<object>>();

  return (root: unknown) => {
    const pending: Array<readonly [unknown, SchemaPosition, Draft, string, number]> = [
      [root, 'schema', rootDraft, '$', 0],
    ];

    for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
      const [value, position, inherited, name, depth] = next;

      if (depth >= MAX_NODE_DEPTH) throw new Error('JSON Schema node depth exceeds safety cap.');

      if (position === 'value' || value === undefined) continue;

      if (position === 'schema' && typeof value === 'boolean') continue;

      if (typeof value !== 'object' || value === null) {
        if (position === 'schema') throw new InvalidKeywordError(name, 'an object or a boolean');

        continue;
      }

      const visited = seen.get(position) ?? new WeakSet<object>();

      if (visited.has(value)) continue;

      seen.set(position, visited.add(value));
      let draft = inherited;

      if (position === 'schema') {
        if (!isObject(value)) throw new InvalidKeywordError(name, 'an object or a boolean');

        const schema = value;

        if (schema.$schema !== undefined) {
          declaredJsonSchemaDialect(schema.$schema);
          draft = jsonSchemaDraft(schema);
        }

        if (draft !== rootDraft || (old && typeof schema.$ref === 'string')) continue;

        const active = draft;

        assertKeywordValues(schema, keyword => !inactiveKeyword(keyword, active));

        if (typeof schema.pattern === 'string') patternSize += Array.from(schema.pattern).length;

        if (isObject(schema.patternProperties))
          for (const pattern of Object.keys(schema.patternProperties))
            patternSize += Array.from(pattern).length;

        if (patternSize > MAX_DOCUMENT_PATTERN_LENGTH)
          throw new Error('Unsupported JSON Schema pattern: document pattern budget exceeded');
      }

      for (const [key, child] of Object.entries(value))
        pending.push([
          child,
          schemaChildPosition(position, key, child, draft),
          draft,
          key,
          depth + 1,
        ]);
    }
  };
};

/** Applies Composio's implicit object closure once per composed instance location. */
export const prepareJsonSchemaObjectPolicy = <T>(schema: T): T => {
  const draft = jsonSchemaDraft(schema);
  const explicitOld = ignoresJsonSchemaReferenceSiblings(schema);
  const checkShapes = schemaShapeChecker(draft, explicitOld);

  checkShapes(schema);
  const originalResolver = createJsonSchemaReferenceResolver(schema);
  const contexts = new WeakMap<object, unknown>();

  const context = (node: unknown): unknown => {
    while (isObject(node) && contexts.has(node)) node = contexts.get(node);

    return node;
  };

  const resolver: JsonSchemaReferenceResolver = {
    isRegistered: node => originalResolver.isRegistered(context(node)),
    resolve(node, reference) {
      const target = originalResolver.resolve(context(node), reference);

      checkShapes(target);
      return target;
    },
    reference: (node, reference, relativeTo) =>
      originalResolver.reference(
        context(node),
        reference,
        relativeTo === undefined ? undefined : context(relativeTo)
      ),
  };
  const evaluated = assertReferenceGraph(schema, false, resolver);
  const inlineTarget = createReferenceInliner(draft, resolver, contexts);
  const caches = new Map<string, WeakMap<object, JsonNode>>();
  const requiresObject = createObjectRequirement(resolver, explicitOld);
  const active = new WeakSet<object>();
  const originals = new WeakMap<object, SchemaObject>();
  const wrapped: string[][] = [];
  const resources = new Map<string, readonly string[]>([['', []]]);

  let visits = 0;

  const spend = (): void => {
    if (++visits > MAX_DEREFERENCED_NODES)
      throw new RangeError(`JSON Schema normalization exceeds ${MAX_DEREFERENCED_NODES} visits.`);
  };

  const copy = (
    value: unknown,
    position: SchemaPosition,
    deferred = false,
    predicate = false,
    references: ReadonlySet<string> = new Set(),
    path: readonly string[] = [],
    literal = false,
    restStated = false
  ): JsonNode => {
    spend();

    if (path.length >= MAX_NODE_DEPTH)
      throw new Error('JSON Schema node depth exceeds safety cap.');

    if (typeof value === 'number' && !Number.isFinite(value))
      throw new TypeError('JSON Schema must contain finite JSON numbers.');

    if (position === 'value' && !literal && isObject(value) && evaluated.has(value))
      position = 'schema';

    if (typeof value !== 'object' || value === null) {
      // SAFETY: a schema holds JSON data, so what is not an object here is a JSON primitive.
      return value as JsonNode;
    }

    const cacheKey = `${position}:${deferred}:${predicate}:${restStated}`;

    let cache = caches.get(cacheKey);

    if (!cache) {
      cache = new WeakMap();
      caches.set(cacheKey, cache);
    }

    const previous = cache.get(value);

    if (previous !== undefined) {
      if (active.has(value)) throw new TypeError('JSON Schema must contain acyclic JSON data.');

      return previous;
    }

    active.add(value);

    try {
      if (Array.isArray(value)) {
        const output: unknown[] = [];

        cache.set(value, output);
        value.forEach((child, index) =>
          output.push(
            copy(
              child,
              schemaChildPosition(position, String(index), child, draft),
              deferred,
              predicate,
              references,
              [...path, String(index)],
              literal,
              restStated
            )
          )
        );
        return output;
      }

      const source = value as SchemaObject;
      const ignored = position === 'schema' && explicitOld && typeof source.$ref === 'string';

      if (position === 'schema' && !ignored) {
        for (const keyword of compositions) {
          if (
            Object.hasOwn(source, keyword) &&
            (!Array.isArray(source[keyword]) || source[keyword].length === 0)
          )
            throw new Error(`Invalid JSON Schema ${keyword}: expected a nonempty array.`);
        }

        for (const keyword of UNSUPPORTED_KEYWORDS) {
          if (Object.hasOwn(source, keyword))
            throw new Error(`Unsupported JSON Schema keyword ${keyword}.`);
        }
      }

      if (
        position === 'schema' &&
        !explicitOld &&
        typeof source.$ref === 'string' &&
        Object.keys(source).some(
          key =>
            ![
              '$ref',
              '$schema',
              '$id',
              'id',
              '$defs',
              'definitions',
              'title',
              'description',
              'default',
              'examples',
              '$comment',
            ].includes(key)
        )
      ) {
        const siblings = { ...source };

        delete siblings.$ref;
        const reference = { $ref: source.$ref };
        const combined = {
          ...siblings,
          allOf: [...(Array.isArray(siblings.allOf) ? siblings.allOf : []), reference],
        };

        contexts.set(reference, source);
        contexts.set(combined, source);
        return copy(combined, position, deferred, predicate, references, path, false, restStated);
      }

      if (
        position === 'schema' &&
        deferred &&
        !explicitOld &&
        typeof source.$ref === 'string' &&
        !references.has(source.$ref)
      ) {
        const target = resolver.resolve(source, source.$ref);

        if ((isObject(target) && !active.has(target)) || typeof target === 'boolean') {
          const siblings = { ...source };

          delete siblings.$ref;
          const expanded = {
            ...siblings,
            allOf: [inlineTarget(target, source)],
          };

          contexts.set(expanded, source);
          const next = new Set(references).add(source.$ref);

          return copy(expanded, 'schema', true, predicate, next, path, false, restStated);
        }
      }

      const output: SchemaObject = {};

      cache.set(value, output);

      const rest =
        position === 'schema' && !inactiveKeyword('unevaluatedProperties', draft)
          ? source.unevaluatedProperties
          : undefined;
      // Any property this policy adds would count as evaluated.
      const statesRest = restStated || (rest !== undefined && rest !== true);

      for (const [key, child] of Object.entries(source)) {
        const childPosition = ignored ? 'value' : schemaChildPosition(position, key, child, draft);
        const sameLocation =
          position === 'schema' &&
          (compositions.some(keyword => keyword === key) ||
            sameInstanceValues.has(key) ||
            sameInstanceMaps.has(key));
        const nextDeferred =
          sameLocation ||
          ((position === 'schema-map' || position === 'dependencies-map') && deferred);
        const nextPredicate = predicate || (position === 'schema' && predicates.has(key));

        Object.defineProperty(output, key, {
          configurable: true,
          enumerable: true,
          writable: true,
          value: copy(
            child,
            childPosition,
            nextDeferred,
            nextPredicate,
            references,
            [...path, key],
            literal || (position === 'schema' && literalKeywords.has(key)),
            nextDeferred && statesRest
          ),
        });
      }

      if (position !== 'schema') return output;

      const group = objectGroup(source, resolver, spend, draft, explicitOld);
      const named = isObject(source.properties) && Object.keys(source.properties).length > 0;
      const composed = compositions.some(keyword => Array.isArray(source[keyword]));

      if (deferred || predicate) {
        if (named && !statesRest && source.additionalProperties === undefined)
          output.additionalProperties = true;
      } else if (
        source.$ref === undefined &&
        source.additionalProperties === undefined &&
        group.names.size > 0 &&
        group.implicit
      ) {
        if (group.open || rest === true) {
          if (named && !statesRest) output.additionalProperties = true;
        } else {
          if (!statesRest) {
            output.properties = {
              ...Object.fromEntries([...group.names].map(name => [name, true])),
              ...(isObject(output.properties) ? output.properties : {}),
            };

            if (group.patterns.size > 0)
              output.patternProperties = {
                ...Object.fromEntries([...group.patterns].map(pattern => [pattern, true])),
                ...(isObject(output.patternProperties) ? output.patternProperties : {}),
              };

            output.additionalProperties = false;
          }

          if (composed && source.type === undefined && requiresObject(source))
            output.type = 'object';
        }
      }

      // An identifier Draft 7 ignores beside `$ref` would still rebase the
      // reference in most readers. The root's identifier names the document.
      if (explicitOld && typeof output.$ref === 'string' && path.length > 0) {
        delete output.$id;
        delete output.id;
      }

      // Draft 2020-12 moved tuples to `prefixItems`; the older spelling asserts nothing.
      if (draft === '2020-12' && Array.isArray(output.items)) delete output.items;

      const effective =
        explicitOld && typeof output.$ref === 'string' ? output : normalizeExtensions(output, path);

      if (effective !== output) wrapped.push([...path]);

      originals.set(output, source);
      originals.set(effective, source);

      if (typeof effective.$id === 'string') resources.set(resolver.reference(source, ''), path);

      cache.set(value, effective);
      return effective;
    } finally {
      active.delete(value);
    }
  };

  const effective = copy(schema, 'schema');

  if (wrapped.length > 0)
    rewriteNullablePointers(effective, { wrapped, resources, originals, resolver, draft });

  return effective as T;
};

export type JsonSchemaProjectionOptions = {
  withoutDefaults?: boolean;
  withoutDescribes?: boolean;
  withoutAnnotations?: boolean;
};

/** Project converter options without discarding source assertions or literal data. */
export const projectJsonSchemaAnnotations = <T>(
  schema: T,
  options: JsonSchemaProjectionOptions
): T => {
  const projected = prepareJsonSchemaObjectPolicy(schema);
  const draft = jsonSchemaDraft(projected);
  const evaluated = assertReferenceGraph(projected, false);
  const seen = new WeakSet<object>();

  const visit = (value: unknown, position: SchemaPosition, literal = false): void => {
    if (typeof value !== 'object' || value === null || literal || seen.has(value)) return;

    if (position === 'value' && isObject(value) && evaluated.has(value)) position = 'schema';

    seen.add(value);

    if (position === 'schema' && isObject(value)) {
      if (options.withoutDefaults) delete value.default;

      if (options.withoutDescribes)
        for (const key of ['description', 'title', 'example', 'examples']) delete value[key];

      if (options.withoutAnnotations) {
        if (!isAssertedFormat(value.format)) delete value.format;

        delete value.contentEncoding;
        delete value.contentMediaType;
      }
    }

    for (const [key, child] of Object.entries(value))
      visit(
        child,
        schemaChildPosition(position, key, child, draft),
        position === 'schema' && literalKeywords.has(key)
      );
  };

  visit(projected, 'schema');
  assertJsonSchemaReferences(projected);
  return projected;
};

/** Suppress schema defaults while preserving literal keyword-shaped payloads. */
export const withoutJsonSchemaDefaults = <T>(schema: T): T =>
  projectJsonSchemaAnnotations(schema, { withoutDefaults: true });
