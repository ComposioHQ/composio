import {
  dereference,
  encodePointer,
  format,
  ignoredKeyword,
  schemaArrayKeyword,
  schemaKeyword,
  schemaMapKeyword,
  validate,
} from '@cfworker/json-schema';
import type { Schema as InterpreterSchema, ValidationResult } from '@cfworker/json-schema';

import type { WholeSchemaGuard } from './backend/types';
import type { JsonSchema, JsonSchemaObject } from './types';
import { compilePattern } from './utils/compile-pattern';
import { patternMatches, type PatternMatcher } from './utils/linear-pattern';
import { toUnicodePattern } from './utils/unicode-pattern';
import { withJsonSchemaFormats } from './formats';
import {
  createJsonSchemaReferenceResolver,
  decodeJsonPointer,
  isJsonSchemaKeywordActive,
  jsonSchemaDraft,
  schemaChildPosition,
  schemaObjectOf,
  type SchemaPosition,
} from './schema-policy';

const REQUIRES_WHOLE_SCHEMA_VALIDATION = new Set([
  '$ref',
  '$dynamicRef',
  'dependentRequired',
  'dependentSchemas',
  'prefixItems',
  'unevaluatedItems',
  'unevaluatedProperties',
  'additionalItems',
  'allOf',
  'anyOf',
  'contains',
  'dependencies',
  'else',
  'if',
  'maxProperties',
  'minProperties',
  'not',
  'oneOf',
  'propertyNames',
  'then',
  'uniqueItems',
]);

const TYPELESS_TYPE_SCOPED_KEYWORDS = new Set([
  'format',
  'properties',
  'patternProperties',
  'additionalProperties',
  'propertyNames',
  'required',
  'dependencies',
  'dependentRequired',
  'dependentSchemas',
  'prefixItems',
  'unevaluatedItems',
  'unevaluatedProperties',
  'minProperties',
  'maxProperties',
  'items',
  'additionalItems',
  'contains',
  'minItems',
  'maxItems',
  'uniqueItems',
]);

// The interpreter's keyword families, which decide how it registers and
// addresses schemas. `dependencies` also holds schemas beside its string
// arrays; tuple-form `items` is array-valued, so it stays a value keyword.
const SCHEMA_MAP_KEYWORDS: ReadonlySet<string> = new Set([
  ...Object.keys(schemaMapKeyword),
  'dependencies',
]);
const SCHEMA_ARRAY_KEYWORDS: ReadonlySet<string> = new Set(
  Object.keys(schemaArrayKeyword).filter(key => key !== 'items')
);
const SCHEMA_VALUE_KEYWORDS: ReadonlySet<string> = new Set(Object.keys(schemaKeyword));

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

type SchemaNode = { value: Record<string, unknown>; path: ReadonlyArray<string | number> };

/**
 * Every object the interpreter registers as a schema, found with its own walk
 * (`dereference`): each key it does not ignore, extension locations included.
 * A `$ref` resolves only through that registry, whether it is a JSON Pointer,
 * an `$id` or an `$anchor`, so these are all the schemas the interpreter can
 * ever validate against.
 */
function* interpreterSchemaNodes(
  value: unknown,
  path: ReadonlyArray<string | number> = [],
  seen: WeakSet<object> = new WeakSet()
): Generator<SchemaNode> {
  if (!isObject(value) || seen.has(value)) {
    return;
  }

  seen.add(value);
  yield { value, path };

  for (const [key, child] of Object.entries(value)) {
    // Indexed like `dereference` does, so inherited names are skipped alike.
    if ((ignoredKeyword as Record<string, boolean>)[key]) {
      continue;
    }

    if (Array.isArray(child)) {
      if ((schemaArrayKeyword as Record<string, boolean>)[key]) {
        for (const [index, nested] of child.entries()) {
          yield* interpreterSchemaNodes(nested, [...path, key, index], seen);
        }
      }
    } else if ((schemaMapKeyword as Record<string, boolean>)[key]) {
      if (isObject(child)) {
        for (const [name, nested] of Object.entries(child)) {
          yield* interpreterSchemaNodes(nested, [...path, key, name], seen);
        }
      }
    } else {
      yield* interpreterSchemaNodes(child, [...path, key], seen);
    }
  }
}

/** Known schema positions plus targets explicitly reached from registered references. */
const interpretedSchemaObjects = (document: unknown): Set<object> => {
  const selected = new Set<object>();
  const draft = jsonSchemaDraft(document);
  const resolver = createJsonSchemaReferenceResolver(document);

  const visit = (value: unknown, position: SchemaPosition): void => {
    if (position === 'value' || typeof value !== 'object' || value === null) return;

    if (position === 'schema') {
      if (selected.has(value)) return;

      selected.add(value);
      const ref = (value as Record<string, unknown>).$ref;

      if (typeof ref === 'string') visit(resolver.resolve(value, ref), 'schema');
    }

    for (const [key, child] of Object.entries(value))
      visit(child, schemaChildPosition(position, key, child, draft));
  };

  visit(document, 'schema');
  return selected;
};

const annotationAliases = new WeakMap<object, ReadonlyMap<unknown, string>>();

/** Register flat annotation targets privately; their literal payload stays untouched. */
const bridgeAnnotationReferences = (document: JsonSchema): JsonSchema => {
  if (!isObject(document)) return document;

  const nodes = [...interpreterSchemaNodes(document)];
  const registered = new Set(nodes.map(({ value }) => value));
  const selected = interpretedSchemaObjects(document);
  const resolver = createJsonSchemaReferenceResolver(document);
  const targets = new Map<unknown, string>();

  for (const node of selected) {
    const reference = (node as Record<string, unknown>).$ref;

    if (typeof reference !== 'string') continue;

    const target = resolver.resolve(node, reference);

    if (
      (typeof target === 'boolean' || isObject(target)) &&
      !registered.has(target as Record<string, unknown>)
    )
      targets.set(target, '');
  }

  if (targets.size === 0) return document;

  const bridged = structuredClone(document);
  const base = new URL(
    typeof document.$id === 'string'
      ? document.$id
      : typeof document.id === 'string'
        ? document.id
        : '',
    'https://schemas.composio.invalid/tool'
  ).href;

  if (new URL(base).hash)
    throw new Error(
      'Unsupported JSON Schema reference into annotation data: fragment resource identifiers.'
    );

  bridged.$id = base;
  const definitions = isObject(bridged.$defs) ? bridged.$defs : {};

  bridged.$defs = definitions;
  let name = '__composio_annotation_target';

  for (const target of targets.keys()) {
    while (Object.hasOwn(definitions, name)) name += '_';

    definitions[name] =
      typeof target === 'boolean' ? schemaObjectOf(target) : structuredClone(target);
    targets.set(target, `${base}#/$defs/${encodePointer(name)}`);
  }

  for (const { value, path } of nodes) {
    if (typeof value.$ref !== 'string') continue;

    const alias = targets.get(resolver.resolve(value, value.$ref));

    if (alias === undefined) continue;

    const clone = path.reduce<unknown>(
      (node, key) => (node as Record<string | number, unknown>)[key],
      bridged
    ) as Record<string, unknown>;

    clone.$ref = alias;
  }

  annotationAliases.set(bridged, targets);
  return bridged as JsonSchema;
};

const hasRequiredDefault = (schema: JsonSchemaObject): boolean => {
  if (!Array.isArray(schema.required) || !isObject(schema.properties)) {
    return false;
  }

  return schema.required.some(name => {
    const property = schema.properties?.[name];

    return isObject(property) && property.default !== undefined;
  });
};

const hasUnparsedRequiredProperty = (schema: JsonSchemaObject): boolean => {
  if (!Array.isArray(schema.required)) {
    return false;
  }

  const declared = new Set(Object.keys(schema.properties ?? {}));

  return schema.required.some(name => !declared.has(name));
};

/**
 * The native parsers preserve useful Zod structure and materialize defaults,
 * but some JSON Schema assertions cannot be represented by their first-match
 * dispatch. Only those schemas receive an authoritative Draft 7 guard.
 */
export const requiresWholeSchemaValidation = (
  schema: JsonSchema,
  seen: WeakSet<object> = new WeakSet()
): boolean => {
  if (!isObject(schema) || seen.has(schema)) {
    return false;
  }

  seen.add(schema);

  if (
    Object.keys(schema).some(key => REQUIRES_WHOLE_SCHEMA_VALIDATION.has(key)) ||
    (schema.type === undefined &&
      Object.keys(schema).some(key => TYPELESS_TYPE_SCOPED_KEYWORDS.has(key))) ||
    hasUnparsedRequiredProperty(schema) ||
    hasRequiredDefault(schema)
  ) {
    return true;
  }

  for (const [key, child] of Object.entries(schema)) {
    if (SCHEMA_MAP_KEYWORDS.has(key) && isObject(child)) {
      if (
        Object.values(child).some(value => requiresWholeSchemaValidation(value as JsonSchema, seen))
      ) {
        return true;
      }
    } else if (SCHEMA_VALUE_KEYWORDS.has(key)) {
      const values = Array.isArray(child) ? child : [child];

      if (values.some(value => requiresWholeSchemaValidation(value as JsonSchema, seen))) {
        return true;
      }
    }
  }

  return false;
};

/**
 * Some schemas are valid for JSON instance types that the native parser does
 * not materialize. Such a node is parsed as `z.any()` so the Draft 7 guard
 * that every one of these keywords also activates (see
 * `requiresWholeSchemaValidation`) stays the acceptance authority without
 * piping into a narrower Zod schema. The check is deliberately local: a
 * permissive descendant must not widen its enclosing parser, or sibling
 * defaults would stop materializing.
 */
export const requiresPermissiveMaterialization = (schema: JsonSchema): boolean =>
  isObject(schema) &&
  ('$ref' in schema ||
    (schema.type === undefined &&
      (Object.keys(schema).some(key => TYPELESS_TYPE_SCOPED_KEYWORDS.has(key)) ||
        ['if', 'then', 'else', 'not'].some(key => key in schema))));

/** Addresses a nested guard within its enclosing document. */
type NestedGuard = { root: Record<string, unknown>; id: string; pointer: string };
const nestedGuards = new WeakMap<object, NestedGuard>();

export const schemaDraft = jsonSchemaDraft;

export const guardSchemaAt = (
  node: JsonSchema,
  refs: { root?: JsonSchema; path: ReadonlyArray<string | number> }
): JsonSchema => {
  if (!isObject(refs.root) || refs.path.length === 0) return node;

  const id = new URL(
    typeof refs.root.$id === 'string'
      ? refs.root.$id
      : typeof refs.root.id === 'string'
        ? refs.root.id
        : '',
    'https://schemas.composio.invalid/tool'
  ).href;
  const pointer = `#/${refs.path.map(part => encodePointer(String(part))).join('/')}`;
  const carrier = { $ref: `${id}${pointer}` };

  nestedGuards.set(carrier, { root: refs.root, id, pointer });
  return carrier;
};

/** The interpreter spelling of one `patternProperties` key. */
type PatternKeySpelling = (pattern: string) => string;
/** The interpreter spelling of every key of one `patternProperties` object. */
type PatternKeyRenamer = (patternProperties: object) => ReadonlyMap<string, string>;

/**
 * Spells each key of a `patternProperties` object with `spell`. Two keys that
 * spell the same way (`^a\_b$` and `^a_b$`) stay separate entries: the later
 * one is wrapped in a non-capturing group, which matches the same names, so
 * neither value schema is dropped. `renamed` collects every spelling that
 * differs from its key.
 */
const patternKeyRenamer = (
  spell: PatternKeySpelling,
  renamed: Map<string, string> = new Map()
): PatternKeyRenamer => {
  const cache = new WeakMap<object, ReadonlyMap<string, string>>();

  return patternProperties => {
    const cached = cache.get(patternProperties);

    if (cached) {
      return cached;
    }

    const renames = new Map<string, string>();
    const used = new Set<string>();

    for (const key of Object.keys(patternProperties)) {
      let spelling = spell(key);

      while (used.has(spelling)) {
        spelling = `(?:${spelling})`;
      }

      used.add(spelling);
      renames.set(key, spelling);

      if (spelling !== key) {
        renamed.set(spelling, key);
      }
    }

    cache.set(patternProperties, renames);
    return renames;
  };
};

/**
 * The interpreter matches `patternProperties` keys itself, with a native
 * backtracking `RegExp`, against object keys that come from the caller. So a
 * key never reaches it as written. Instead, each validation spells it as the
 * literal set of instance keys it matches under RE2 (an anchored trie, which
 * cannot backtrack beyond the key length). Interpreter matching then agrees
 * with RE2 on every key it can see.
 *
 * Every key must compile into a linear matcher at construction.
 */
const collectPatternKeyMatchers = (nodes: readonly SchemaNode[]): Map<string, PatternMatcher> => {
  const matchers = new Map<string, PatternMatcher>();

  for (const { value, path } of nodes) {
    if (!isObject(value.patternProperties)) {
      continue;
    }

    for (const key of Object.keys(value.patternProperties)) {
      if (matchers.has(key)) {
        continue;
      }

      const matcher = compilePattern('patternProperties', key, { path: [...path] }).matcher;

      matchers.set(key, matcher);
    }
  }

  return matchers;
};

/** The Unicode spelling of a key that cannot be matched with RE2. */
const fallbackKeySpelling = (pattern: string): string => toUnicodePattern(pattern)!;

/** Every object key anywhere in `value`. */
const collectInstanceKeys = (
  value: unknown,
  keys: Set<string> = new Set(),
  seen: WeakSet<object> = new WeakSet()
): Set<string> => {
  if (typeof value !== 'object' || value === null || seen.has(value)) {
    return keys;
  }

  seen.add(value);

  if (Array.isArray(value)) {
    value.forEach(item => collectInstanceKeys(item, keys, seen));
  } else {
    for (const [key, child] of Object.entries(value)) {
      keys.add(key);
      collectInstanceKeys(child, keys, seen);
    }
  }

  return keys;
};

const UNICODE_SYNTAX_CHARACTER = /[$()*+./?[\\\]^{|}]/g;

type KeyTrie = { end: boolean; children: Map<string, KeyTrie> };

/** Spells a trie node as a Unicode-grammar pattern over its code points. */
const spellKeyTrie = (node: KeyTrie): string => {
  const branches = [...node.children].map(([char, child]) => {
    let spelling = char.replace(UNICODE_SYNTAX_CHARACTER, '\\$&');
    let next = child;

    // Collapse single-path runs so nesting grows only at branch points.
    while (!next.end && next.children.size === 1) {
      const [[nextChar, grandchild]] = next.children;

      spelling += nextChar.replace(UNICODE_SYNTAX_CHARACTER, '\\$&');
      next = grandchild;
    }

    return spelling + spellKeyTrie(next);
  });

  if (branches.length === 0) {
    return '';
  }

  if (branches.length === 1 && !node.end) {
    return branches[0];
  }

  return `(?:${branches.join('|')}${node.end ? '|' : ''})`;
};

/**
 * An anchored Unicode-grammar pattern that matches exactly `keys`. Branches of
 * a trie start with distinct characters, so matching never backtracks further
 * than the key being tested. No keys gives `[]`, which matches nothing.
 */
const literalKeysPattern = (keys: readonly string[]): string => {
  if (keys.length === 0) {
    return '[]';
  }

  const root: KeyTrie = { end: false, children: new Map() };

  for (const key of keys) {
    let node = root;

    for (const char of key) {
      let child = node.children.get(char);

      if (!child) {
        child = { end: false, children: new Map() };
        node.children.set(char, child);
      }

      node = child;
    }

    node.end = true;
  }

  return `^${spellKeyTrie(root)}$`;
};

/**
 * What a JSON Pointer segment addresses: a keyword of a schema, a name in a
 * keyword's map (`properties`, `$defs`, ...), a `patternProperties` key, an
 * index into a schema array, or something that holds no schemas.
 */
type PointerPosition = 'keyword' | 'name' | 'patternKey' | 'index' | 'other';

const positionAfter = (position: PointerPosition, key: string, child: unknown): PointerPosition => {
  if (position !== 'keyword') {
    return position === 'other' ? 'other' : 'keyword';
  }

  if (key === 'patternProperties') {
    return 'patternKey';
  }

  if (SCHEMA_MAP_KEYWORDS.has(key)) {
    return 'name';
  }

  if (SCHEMA_ARRAY_KEYWORDS.has(key) || (SCHEMA_VALUE_KEYWORDS.has(key) && Array.isArray(child))) {
    return 'index';
  }

  return SCHEMA_VALUE_KEYWORDS.has(key) ? 'keyword' : 'other';
};

/**
 * A local `$ref` respelled the way the interpreter registers schemas: each
 * token encoded with its `encodePointer`, and a token naming a renamed
 * `patternProperties` key of the interpreter copy replaced by its spelling.
 * The interpreter looks a reference up by its exact URI, so a reference that
 * spells a token with other percent-encoding (`%24` for `$`) would miss the
 * schema it addresses. `root` is the unrenamed document it points into. Only a
 * token in keyword position is a keyword, so a definition that happens to be
 * named `patternProperties` is not mistaken for one.
 */
const renameRefThroughPatternKeys = (
  ref: string,
  root: unknown,
  renamePatternKeys: PatternKeyRenamer,
  schemaObjects: WeakSet<object>
): string => {
  // Reference preflight has already decoded every evaluated pointer.
  const tokens = ref.startsWith('#/') ? decodeJsonPointer(ref.slice(1)) : undefined;

  if (tokens === undefined) {
    return ref;
  }

  let node: unknown = root;
  let position: PointerPosition = 'keyword';
  const spelled = tokens.map(key => {
    if (position === 'other' && isObject(node) && schemaObjects.has(node)) {
      position = 'keyword';
    }

    const renamedKey =
      position === 'patternKey' && isObject(node) ? renamePatternKeys(node).get(key) : undefined;
    // A pointer into an embedded `$id` resource may leave the root document.
    const child = isObject(node) || Array.isArray(node) ? Reflect.get(node, key) : undefined;

    position = positionAfter(position, key, child);
    node = child;
    return encodePointer(renamedKey ?? key);
  });

  return `#/${spelled.join('/')}`;
};

const PATTERN_FORMAT_PREFIX = 'composio-pattern:';

/** Pattern formats of one guard, installed on the interpreter only while it validates. */
type PatternFormats = Map<string, (value: string) => boolean>;

/**
 * Adds `pattern` to `formats` as an interpreter format that tests it as the
 * native string parser does (legacy grammar, RE2 with a bounded fallback; see
 * `compilePattern`), and returns the format name. Returns `undefined` for a
 * supported pattern. Unsupported syntax fails at construction. `matchers`
 * caches compiled patterns across validations.
 */
const patternFormat = (
  pattern: string,
  formats: PatternFormats,
  matchers: Map<string, PatternMatcher>,
  maxLength: unknown
): string | undefined => {
  const name = `${PATTERN_FORMAT_PREFIX}${pattern}`;
  const checked = compilePattern('pattern', pattern, { path: [], maxLength }).matcher;

  if (!formats.has(name)) {
    let matcher = matchers.get(pattern);

    if (matcher === undefined) {
      matcher = checked;
      matchers.set(pattern, matcher);
    }

    const compiled = matcher;

    formats.set(name, value => patternMatches(compiled, value));
  }

  return name;
};

/**
 * Rewrites the guard's private copy of a schema into what the Draft 7
 * interpreter understands the way the native parsers do:
 *
 * - OpenAPI 3.0 / Draft 4 spell exclusive bounds as a boolean flag next to
 *   `minimum`/`maximum`. The interpreter ignores the flag, so it receives the
 *   numeric spelling the native number parser already honors.
 * - The interpreter compiles patterns natively with the `u` flag, which
 *   refuses legacy syntax tool schemas use, such as `\_`, and backtracks. A
 *   `pattern` becomes a format that tests it exactly like the native string
 *   parser. A `patternProperties` key cannot leave the interpreter, so it is
 *   respelled by `renamePatternKeys`, and local `$ref`s through a renamed key
 *   follow the rename. `root` is the unmodified document those refs address.
 *   `formats` collects the pattern formats.
 */
const prepareInterpreterSchema = (
  value: Record<string, unknown>,
  root: unknown,
  draft: ReturnType<typeof jsonSchemaDraft>,
  formats: PatternFormats,
  patternMatchers: Map<string, PatternMatcher>,
  renamePatternKeys: PatternKeyRenamer,
  schemaObjects: WeakSet<object>
): void => {
  for (const key of Object.keys(value))
    if (!isJsonSchemaKeywordActive(key, draft)) delete value[key];

  if (value.exclusiveMinimum === true && typeof value.minimum === 'number') {
    value.exclusiveMinimum = value.minimum;
    delete value.minimum;
  } else if (typeof value.exclusiveMinimum === 'boolean') {
    delete value.exclusiveMinimum;
  }

  if (value.exclusiveMaximum === true && typeof value.maximum === 'number') {
    value.exclusiveMaximum = value.maximum;
    delete value.maximum;
  } else if (typeof value.exclusiveMaximum === 'boolean') {
    delete value.exclusiveMaximum;
  }

  if (typeof value.$ref === 'string') {
    value.$ref = renameRefThroughPatternKeys(value.$ref, root, renamePatternKeys, schemaObjects);
  }

  const patternFormatName =
    typeof value.pattern === 'string'
      ? patternFormat(value.pattern, formats, patternMatchers, value.maxLength)
      : undefined;

  if (patternFormatName !== undefined) {
    delete value.pattern;

    if (value.format === undefined) {
      value.format = patternFormatName;
    } else {
      const allOf = Array.isArray(value.allOf) ? value.allOf : [];

      value.allOf = [...allOf, { format: patternFormatName }];
    }
  }

  if (isObject(value.patternProperties)) {
    const renames = renamePatternKeys(value.patternProperties);

    value.patternProperties = Object.fromEntries(
      Object.entries(value.patternProperties).map(([pattern, schema]) => [
        renames.get(pattern)!,
        schema,
      ])
    );
  }
};

type ValidateValue = (value: unknown) => ValidationResult;
type ValidatorAt = (pointer?: string) => ValidateValue;

type PreparedInterpreter = {
  schemaAt: (pointer?: string) => InterpreterSchema | boolean;
  lookup: ReturnType<typeof dereference>;
  formats: PatternFormats;
  /** Interpreter spelling of each respelled `patternProperties` key, to its key. */
  renamed: ReadonlyMap<string, string>;
};

const prepareDocument = (
  original: JsonSchema,
  draft: ReturnType<typeof jsonSchemaDraft>,
  scopeId?: string
): ValidatorAt => {
  const document = bridgeAnnotationReferences(original);
  const aliases = isObject(document) ? annotationAliases.get(document) : undefined;
  const resolveAnnotation = aliases && createJsonSchemaReferenceResolver(original);
  const patternMatchers = new Map<string, PatternMatcher>();
  const selected = interpretedSchemaObjects(document);
  const originalNodes = [...interpreterSchemaNodes(document)].filter(({ value }) =>
    selected.has(value)
  );
  const selectedPaths = new Set(originalNodes.map(({ path }) => JSON.stringify(path)));
  const schemaObjects = new WeakSet(originalNodes.map(node => node.value));
  const keyMatchers = collectPatternKeyMatchers(originalNodes);

  const prepare = (spell: PatternKeySpelling): PreparedInterpreter => {
    const interpreterSchema = structuredClone(document);
    const formats: PatternFormats = new Map();
    const renamed = new Map<string, string>();
    const renamePatternKeys = patternKeyRenamer(spell, renamed);
    // Capture targets before key renaming changes the paths that address them.
    const nodes = [...interpreterSchemaNodes(interpreterSchema)].filter(({ path }) =>
      selectedPaths.has(JSON.stringify(path))
    );

    for (const { value } of nodes) {
      prepareInterpreterSchema(
        value,
        document,
        draft,
        formats,
        patternMatchers,
        renamePatternKeys,
        schemaObjects
      );
    }

    const schema = interpreterSchema as InterpreterSchema | boolean;
    const lookup = dereference(
      scopeId === undefined ? schema : { ...(schema as InterpreterSchema), $id: scopeId }
    );

    const schemaAt = (pointer?: string): InterpreterSchema | boolean => {
      if (pointer === undefined) return schema;

      const alias = resolveAnnotation && aliases.get(resolveAnnotation.resolve(original, pointer));
      const target = renameRefThroughPatternKeys(
        pointer,
        document,
        renamePatternKeys,
        schemaObjects
      );
      const carrier = { $ref: alias ?? `${scopeId}${target}` };

      // Resolve the carrier URI without walking the enclosing document again.
      dereference(carrier);
      return carrier;
    };

    return { schemaAt, lookup, formats, renamed };
  };

  // Without `patternProperties` the interpreter schema never changes. With
  // them, it is rebuilt for each value, spelling every key as the instance
  // keys it matches.
  const initial = prepare(fallbackKeySpelling);
  const shared = keyMatchers.size === 0 ? initial : undefined;

  const prepareFor = (value: unknown): PreparedInterpreter => {
    if (shared) {
      return shared;
    }

    const instanceKeys = [...collectInstanceKeys(value)];
    const spellings = new Map<string, string>();

    return prepare(pattern => {
      const cached = spellings.get(pattern);

      if (cached !== undefined) {
        return cached;
      }

      const matcher = keyMatchers.get(pattern)!;
      const spelling = literalKeysPattern(instanceKeys.filter(key => patternMatches(matcher, key)));

      spellings.set(pattern, spelling);
      return spelling;
    });
  };

  return pointer => {
    const initialSchema = initial.schemaAt(pointer);

    return value => {
      // The interpreter only reads formats from its process-wide table. Install
      // this document's patterns only for the duration of the synchronous call.
      const prepared = prepareFor(value);
      const schema = prepared === shared ? initialSchema : prepared.schemaAt(pointer);

      try {
        prepared.formats.forEach((test, name) => {
          format[name] = test;
        });
        const result = withJsonSchemaFormats(() =>
          validate(value, schema, draft, prepared.lookup, false)
        );

        for (const issue of result.errors) {
          prepared.renamed.forEach((key, spelling) => {
            issue.error = issue.error.split(`"${spelling}"`).join(`"${key}"`);
            issue.keywordLocation = issue.keywordLocation
              .split(`/patternProperties/${encodePointer(spelling)}`)
              .join(`/patternProperties/${encodePointer(key)}`);
          });
        }

        return result;
      } finally {
        prepared.formats.forEach((_, name) => {
          delete format[name];
        });
      }
    };
  };
};

// Nested guards index their enclosing document under an explicit resource URI.
// Share that index across pointers into the same prepared source and dialect.
const scopedValidators = new WeakMap<
  object,
  Map<ReturnType<typeof jsonSchemaDraft>, ValidatorAt>
>();

/** Validate source values before native parsers apply defaults or transforms. */
export const createJsonSchemaValidator = (
  jsonSchema: JsonSchema,
  schemaDraftOverride?: ReturnType<typeof jsonSchemaDraft>
): ValidateValue => {
  const nested = isObject(jsonSchema) ? nestedGuards.get(jsonSchema) : undefined;
  const original = (nested?.root ?? jsonSchema) as JsonSchema;
  const draft = schemaDraftOverride ?? schemaDraft(original);

  if (!nested) return prepareDocument(original, draft)();

  let validators = scopedValidators.get(nested.root);

  if (!validators) {
    validators = new Map();
    scopedValidators.set(nested.root, validators);
  }

  let validatorAt = validators.get(draft);

  if (!validatorAt) {
    validatorAt = prepareDocument(original, draft, nested.id);
    validators.set(draft, validatorAt);
  }

  return validatorAt(nested.pointer);
};

/** Validates before the native model materializes defaults and annotations. */
export const createWholeSchemaGuard = (jsonSchema: JsonSchema): WholeSchemaGuard => {
  const validate = createJsonSchemaValidator(jsonSchema);

  return value => {
    let result: ValidationResult;

    try {
      result = validate(value);
    } catch (cause) {
      return `JSON Schema validation failed: ${String(cause)}`;
    }

    if (!result.valid) {
      return result.errors[0]!.error;
    }

    return undefined;
  };
};
