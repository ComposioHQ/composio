/**
 * Composio tool input schemas are plain JSON Schema. Each provider accepts a different
 * subset, so a schema is reduced per wire, and only as far as that wire demands. Tool and
 * property names are never changed.
 */
import { Predicate } from 'effect';
import type { Wire } from '../config';
import type { JsonObject } from '../domain';

/** Every function-calling API wants an object schema at the root. */
const withObjectRoot = (schema: JsonObject): JsonObject => ({
  ...schema,
  type: 'object',
  properties: Predicate.isObject(schema.properties) ? schema.properties : {},
});

const without = (schema: JsonObject, keys: ReadonlyArray<string>): JsonObject =>
  Object.fromEntries(Object.entries(schema).filter(([key]) => !keys.includes(key)));

/** Anthropic rejects `oneOf`, `anyOf` and `allOf` at the root of `input_schema`. */
const ANTHROPIC_ROOT_REJECTS = ['oneOf', 'anyOf', 'allOf'];

/** OpenAI function parameters reject these at the root, also with `strict: false`. */
const OPENAI_ROOT_REJECTS = ['oneOf', 'anyOf', 'allOf', 'enum', 'not'];

/**
 * `functionDeclarations[].parameters` is an OpenAPI 3.0 subset, and the API answers 400
 * for a keyword outside it. These are the keywords it documents.
 */
const GEMINI_KEYWORDS = new Set([
  'type',
  'format',
  'title',
  'description',
  'nullable',
  'enum',
  'items',
  'minItems',
  'maxItems',
  'properties',
  'required',
  'propertyOrdering',
  'minProperties',
  'maxProperties',
  'minimum',
  'maximum',
  'minLength',
  'maxLength',
  'pattern',
  'example',
  'anyOf',
  'default',
]);

const MAX_REF_DEPTH = 8;

const geminiSchema = (node: unknown, definitions: JsonObject, depth: number): JsonObject => {
  if (!Predicate.isObject(node)) return {};
  const source: JsonObject = node;

  // A local `$ref` is inlined: the subset has no reference keyword.
  if (typeof source.$ref === 'string') {
    const name = source.$ref.replace(/^#\/(\$defs|definitions)\//, '');
    const target = definitions[name];
    return depth < MAX_REF_DEPTH && target !== undefined
      ? geminiSchema(target, definitions, depth + 1)
      : {};
  }

  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(source)) {
    if (!GEMINI_KEYWORDS.has(key)) continue;
    if (key === 'properties' && Predicate.isObject(value)) {
      out.properties = Object.fromEntries(
        Object.entries(value).map(([name, child]) => [
          name,
          geminiSchema(child, definitions, depth),
        ])
      );
    } else if (key === 'items') {
      out.items = geminiSchema(value, definitions, depth);
    } else if (key === 'anyOf' && Array.isArray(value)) {
      out.anyOf = value.map(member => geminiSchema(member, definitions, depth));
    } else {
      out[key] = value;
    }
  }

  // `type: ["string", "null"]` becomes `type` plus `nullable`.
  if (Array.isArray(source.type)) {
    const types = source.type.filter(type => type !== 'null');
    if (types.length === 1) out.type = types[0];
    else delete out.type;
    if (types.length !== source.type.length) out.nullable = true;
  }
  if (Array.isArray(source.oneOf) && out.anyOf === undefined) {
    out.anyOf = source.oneOf.map(member => geminiSchema(member, definitions, depth));
  }
  if (source.const !== undefined && out.enum === undefined && typeof source.const === 'string') {
    out.enum = [source.const];
  }
  // Enumerations are string-only in the subset.
  if (Array.isArray(out.enum) && !out.enum.every(member => typeof member === 'string')) {
    delete out.enum;
  }
  return out;
};

const definitionsOf = (schema: JsonObject): JsonObject => ({
  ...(Predicate.isObject(schema.definitions) ? schema.definitions : {}),
  ...(Predicate.isObject(schema.$defs) ? schema.$defs : {}),
});

/** The schema a wire is sent for one tool's input. */
export const sanitizeToolSchema = (wire: Wire, schema: JsonObject): JsonObject => {
  switch (wire) {
    case 'anthropic-messages':
      return withObjectRoot(without(schema, ANTHROPIC_ROOT_REJECTS));
    case 'openai-responses':
    case 'openai-chat-completions':
      return withObjectRoot(without(schema, OPENAI_ROOT_REJECTS));
    case 'gemini-generate-content':
      return withObjectRoot(geminiSchema(schema, definitionsOf(schema), 0));
  }
};
