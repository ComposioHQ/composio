/**
 * Generators for strict-mode round trips: a tool schema the strict projection
 * supports, and arguments a model may send for its strict declaration.
 *
 * Object branches draw their property names from one small pool, so the
 * branches of a union overlap. That is where a null placeholder is ambiguous:
 * which nulls stand for an omitted field depends on the branch the arguments
 * were written for.
 *
 * `oneOf` is left out on purpose. Strict mode declares it as `anyOf`, so a
 * model may send arguments two branches accept, which the tool rejects by
 * design.
 *
 * The Python counterpart is `python/tests/test_strict_schema_properties.py`;
 * keep the generators aligned.
 */
import fc from 'fast-check';
import { z } from 'zod/v4';

import { toStrictJsonSchema } from '../../../src/utils/jsonSchema';

export type SchemaRecord = Record<string, unknown>;

// `rate%` keeps a name in play that a JSON Pointer fragment has to escape.
const NAMES = ['id', 'note', 'state', 'tag', 'rate%'] as const;
const DEFINITIONS = {
  Text: { type: 'string' },
  NullableText: { type: ['string', 'null'] },
  Pair: {
    type: 'object',
    properties: { id: { type: 'string' }, note: { type: 'string' } },
    required: ['id'],
    additionalProperties: false,
  },
};
const LEAVES: readonly SchemaRecord[] = [
  { type: 'string' },
  { type: 'integer' },
  { type: 'boolean' },
  { type: 'null' },
  { type: ['string', 'null'] },
  { type: 'string', nullable: true },
  { enum: ['open', null] },
  { enum: ['open', 'closed'] },
  { const: 'k' },
  { $ref: '#/$defs/Text' },
  { $ref: '#/$defs/NullableText' },
  { $ref: '#/$defs/Pair' },
];
const MAX_SCHEMA_DEPTH = 3;

const leaf = fc.constantFrom(...LEAVES).map(schema => structuredClone(schema));

function objectSchema(property: fc.Arbitrary<SchemaRecord>): fc.Arbitrary<SchemaRecord> {
  return fc
    .record({
      names: fc.uniqueArray(fc.constantFrom(...NAMES), { minLength: 1, maxLength: 3 }),
      schemas: fc.array(property, { minLength: 3, maxLength: 3 }),
      required: fc.array(fc.boolean(), { minLength: 3, maxLength: 3 }),
      // Either keyword may be absent: the contract closes a typeless object
      // that names properties all the same.
      optional: fc.record(
        { type: fc.constant('object'), additionalProperties: fc.constant(false) },
        { requiredKeys: [] }
      ),
    })
    .map(({ names, schemas, required, optional }) => ({
      ...optional,
      properties: Object.fromEntries(names.map((name, index) => [name, schemas[index]])),
      required: names.filter((_, index) => required[index]),
    }));
}

function propertySchema(depth: number): fc.Arbitrary<SchemaRecord> {
  if (depth >= MAX_SCHEMA_DEPTH) return leaf;

  const nested = propertySchema(depth + 1);
  const object = objectSchema(nested);
  const array = nested.map(items => ({ type: 'array', items }));
  const union = fc
    .array(fc.oneof({ arbitrary: object, weight: 3 }, { arbitrary: nested, weight: 1 }), {
      minLength: 1,
      maxLength: 3,
    })
    .map(anyOf => ({ anyOf }));

  return fc.oneof(
    { arbitrary: leaf, weight: 2 },
    { arbitrary: object, weight: 2 },
    { arbitrary: array, weight: 1 },
    { arbitrary: union, weight: 3 }
  );
}

/** A tool schema whose every construct the strict projection can express. */
export const toolSchemas: fc.Arbitrary<SchemaRecord> = objectSchema(propertySchema(0)).map(
  root => ({ ...root, type: 'object', $defs: structuredClone(DEFINITIONS) })
);

const SCALARS = {
  string: ['x', 'open', 'k'],
  integer: [0, 7],
  boolean: [true, false],
  null: [null],
} as const;

/** The keywords of a strict declaration that decide which arguments satisfy it. */
interface StrictNode {
  $ref?: string;
  anyOf?: StrictNode[];
  enum?: unknown[];
  type?: StrictType | StrictType[];
  properties?: Record<string, StrictNode>;
  items?: StrictNode;
  $defs?: Record<string, StrictNode>;
}

const strictType = z.enum(['string', 'integer', 'boolean', 'null', 'object', 'array']);

type StrictType = z.infer<typeof strictType>;

const strictNode: z.ZodType<StrictNode> = z.lazy(() =>
  z.looseObject({
    $ref: z.string().optional(),
    anyOf: z.array(strictNode).optional(),
    enum: z.array(z.unknown()).optional(),
    type: z.union([strictType, z.array(strictType)]).optional(),
    properties: z.record(z.string(), strictNode).optional(),
    items: strictNode.optional(),
    $defs: z.record(z.string(), strictNode).optional(),
  })
);

/** Arguments that satisfy a strict declaration made from `toolSchemas`. */
export function strictArguments(declaration: SchemaRecord): fc.Arbitrary<SchemaRecord> {
  const root = strictNode.parse(declaration);
  const definitions = root.$defs ?? {};

  const objectOf = (node: StrictNode): fc.Arbitrary<SchemaRecord> =>
    fc.record(
      Object.fromEntries(
        Object.entries(node.properties ?? {}).map(([name, property]) => [name, valueOf(property)])
      )
    );

  const valueOf = (node: StrictNode): fc.Arbitrary<unknown> => {
    if (node.$ref !== undefined) return valueOf(definitions[node.$ref.slice('#/$defs/'.length)]);

    if (node.anyOf !== undefined) return fc.oneof(...node.anyOf.map(valueOf));

    if ('const' in node) return fc.constant(node.const);

    if (node.enum !== undefined) return fc.constantFrom(...node.enum);

    return fc.oneof(
      ...[node.type ?? []].flat().map(type => {
        if (type === 'object') return objectOf(node);

        if (type === 'array') return fc.array(valueOf(node.items ?? {}), { maxLength: 2 });

        return fc.constantFrom(...SCALARS[type]);
      })
    );
  };

  return objectOf(root);
}

/** A tool schema with arguments a model may send for its strict declaration. */
export const strictCalls: fc.Arbitrary<{ source: SchemaRecord; arguments: SchemaRecord }> =
  toolSchemas.chain(source =>
    strictArguments(toStrictJsonSchema(source).schema).map(args => ({ source, arguments: args }))
  );
