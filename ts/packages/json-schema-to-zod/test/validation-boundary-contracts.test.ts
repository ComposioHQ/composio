import { z } from 'zod/v4';
import { describe, expect, it, vi } from 'vitest';
import {
  assertJsonSchemaDefaults,
  createJsonSchemaValidator,
  createJsonSchemaValidatorAt,
} from '../src/validation';
import {
  createJsonSchemaValidator as createInterpreter,
  guardSchemaAt,
} from '../src/whole-schema-validation';
import { jsonSchemaToZod, jsonSchemaToZodShape } from '../src/index';
import boundaries from '../../../../test/fixtures/json-schema/boundary-cases.json';
import type { JsonSchema } from '../src/types';

describe('review regressions', () => {
  it('skips pattern keys beside Draft 7 references', () => {
    const model = jsonSchemaToZod({
      $schema: 'http://json-schema.org/draft-07/schema#',
      $ref: '#/definitions/x',
      definitions: { x: true },
      patternProperties: { '[': true },
    });

    expect(model.safeParse({}).success).toBe(true);
  });

  it('builds a schema whose embedded resource points inside itself', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: { value: { $ref: 'leaf' } },
      $defs: {
        leaf: {
          $id: 'leaf',
          type: 'object',
          properties: {
            obj: { type: 'object', properties: { name: { type: 'string' } } },
            copy: { $ref: '#/properties/obj/properties/name' },
          },
        },
      },
    };
    const parsed = jsonSchemaToZod(schema);

    expect(parsed.safeParse({ value: { copy: 'text' } }).success).toBe(true);
    expect(parsed.safeParse({ value: { copy: 7 } }).success).toBe(false);
  });

  it.each([
    ['draft-07', 'http://json-schema.org/draft-07/schema#', 'dependencies', ['value']],
    [
      '2020-12',
      'https://json-schema.org/draft/2020-12/schema',
      'dependentSchemas',
      { required: ['value'] },
    ],
  ])('keeps %s dependency triggers inside the closed object', (_name, $schema, keyword, rule) => {
    const parsed = jsonSchemaToZod({
      $schema,
      type: 'object',
      properties: { value: { type: 'string' } },
      [keyword]: { enabled: rule },
    } as JsonSchema);

    expect(parsed.safeParse({ enabled: true, value: 'ok' }).success).toBe(true);
    expect(parsed.safeParse({ value: 'ok' }).success).toBe(true);
    expect(parsed.safeParse({ enabled: true }).success).toBe(false);
    expect(parsed.safeParse({ value: 'ok', other: 1 }).success).toBe(false);
  });
});

describe('pure validation boundaries', () => {
  it('prepares the enclosing document once for distinct shape guards', () => {
    const schema = {
      title: 'Product settings',
      type: 'object',
      properties: {
        label: { $ref: '#/$defs/Label' },
        quantity: { $ref: '#/$defs/Quantity' },
      },
      $defs: {
        Label: { type: 'string' },
        Quantity: { type: 'integer', minimum: 1 },
      },
    } as const satisfies JsonSchema;
    const clone = vi.spyOn(globalThis, 'structuredClone');

    try {
      const shape = jsonSchemaToZodShape(schema, { withoutDefaults: true });

      expect(clone).toHaveBeenCalledTimes(1);
      expect(clone).toHaveBeenCalledWith(expect.objectContaining({ title: schema.title }));
      expect(shape.label!.safeParse('abc').success).toBe(true);
      expect(shape.label!.safeParse(2).success).toBe(false);
      expect(shape.quantity!.safeParse(2).success).toBe(true);
      expect(shape.quantity!.safeParse('abc').success).toBe(false);
    } finally {
      clone.mockRestore();
    }
  });

  it('checks authored defaults through the public validation entry point', () => {
    expect(() => assertJsonSchemaDefaults({ type: 'string', default: 'valid' })).not.toThrow();
    expect(() => assertJsonSchemaDefaults({ type: 'string', default: 4 })).toThrow(/default/i);
  });

  it('validates root pointers, escaped property names and colliding private definition names', () => {
    const source = {
      type: 'object' as const,
      properties: { 'a/b~c': { $ref: '#/$defs/Count' } },
      $defs: {
        Count: { type: 'integer' as const, minimum: 2 },
        __composio_scoped_validation: true,
        __composio_scoped_validation_: false,
      },
    };
    const before = structuredClone(source);

    for (const pointer of ['#', '']) {
      const validate = createJsonSchemaValidatorAt(source, pointer);

      expect(validate({ 'a/b~c': 2 }).valid).toBe(true);
      expect(validate({ 'a/b~c': 1 }).valid).toBe(false);
    }

    const branch = createJsonSchemaValidatorAt(source, '#/properties/a~1b~0c');

    expect(branch(2).valid).toBe(true);
    expect(branch(1).valid).toBe(false);
    expect(source).toEqual(before);
  });

  it('rejects a branch pointer to a literal instance instead of treating it as a schema', () => {
    expect(() =>
      createJsonSchemaValidatorAt({ type: 'object', default: ['literal'] }, '#/default')
    ).toThrow('Unresolved JSON Schema pointer');
    expect(() =>
      createJsonSchemaValidatorAt({ type: 'object', title: 'literal' }, '#/title')
    ).toThrow('Unresolved JSON Schema pointer');
    expect(() =>
      createJsonSchemaValidatorAt({ type: 'object' }, 'https://example.com/schema')
    ).toThrow('Expected a local JSON Schema pointer');
  });

  it('validates boolean branches without inventing object assertions', () => {
    const root = { type: 'object' as const, properties: { allowed: true, rejected: false } };

    expect(createJsonSchemaValidatorAt(root, '#/properties/allowed')('value').valid).toBe(true);
    expect(createJsonSchemaValidatorAt(root, '#/properties/rejected')('value').valid).toBe(false);
  });
});

describe('interpreter compatibility boundaries', () => {
  it.each([true, false])(
    'resolves an explicit reference to literal boolean schema data %s',
    literal => {
      const source = { $ref: '#/default', default: literal };
      const before = structuredClone(source);
      const validate = createInterpreter(source);

      expect(validate('value').valid).toBe(literal);
      expect(source).toEqual(before);
    }
  );

  it('keeps existing literal target definitions and validates their private aliases', () => {
    const source = {
      type: 'object' as const,
      properties: { value: { $ref: '#/default' }, other: { $ref: '#/$defs/Text' } },
      default: { type: 'integer' as const, minimum: 2 },
      $defs: {
        __composio_annotation_target: { type: 'string' as const },
        Text: { type: 'string' as const },
      },
    };
    const before = structuredClone(source);
    const validate = createInterpreter(source);

    expect(validate({ value: 2 }).valid).toBe(true);
    expect(validate({ value: 1 }).valid).toBe(false);
    expect(validate({ value: 2, other: 3 }).valid).toBe(false);
    const nested = createInterpreter(
      guardSchemaAt(source.default, { root: source, path: ['default'] })
    );

    expect(nested(2).valid).toBe(true);
    expect(nested(1).valid).toBe(false);
    expect(source).toEqual(before);
  });

  it.each(['$id', 'id'])(
    'rejects ambiguous annotation references under fragment-bearing %s resources',
    key => {
      const source = {
        [key]: 'https://example.com/tool#fragment',
        $ref: '#/default',
        default: { type: 'integer' },
      };

      expect(() => createInterpreter(source as JsonSchema)).toThrow(
        'fragment resource identifiers'
      );
    }
  );

  it('normalizes legacy exclusive bounds in the low-level interpreter without mutating the source', () => {
    const source = {
      type: 'number' as const,
      minimum: 2,
      maximum: 5,
      exclusiveMinimum: true,
      exclusiveMaximum: true,
    };
    const before = structuredClone(source);
    const validate = createInterpreter(source);

    expect(validate(2).valid).toBe(false);
    expect(validate(3).valid).toBe(true);
    expect(validate(5).valid).toBe(false);
    const inclusive = createInterpreter({
      ...source,
      exclusiveMinimum: false,
      exclusiveMaximum: false,
    });

    expect(inclusive(2).valid).toBe(true);
    expect(inclusive(5).valid).toBe(true);
    expect(source).toEqual(before);
  });

  it('reuses bounded pattern matchers while rebuilding dynamic-key spellings per input', () => {
    const source = {
      type: 'object' as const,
      properties: { fixed: { type: 'string' as const, pattern: '^a' } },
      patternProperties: { '^entry_': { type: 'string' as const, pattern: '^a' } },
      additionalProperties: false,
    };
    const validate = createJsonSchemaValidator(source);

    expect(validate({ fixed: 'ax', entry_one: 'ab' }).valid).toBe(true);
    expect(validate({ fixed: 'ax', entry_two: 'bb' }).valid).toBe(false);
    expect(validate({ fixed: 'ax', entry_three: 'abc' }).valid).toBe(true);
  });

  it.each(['$id', 'id'])(
    'keeps nested validation scope under a public %s resource identifier',
    key => {
      const source = {
        [key]: 'https://example.com/nested',
        type: 'object' as const,
        properties: { value: { type: 'integer' as const, minimum: 2 } },
      };
      const validate = createJsonSchemaValidatorAt(source, '#/properties/value');

      expect(validate(2).valid).toBe(true);
      expect(validate(1).valid).toBe(false);
    }
  );

  it('collects dynamic-key spellings from nested arrays before validating their objects', () => {
    const source = {
      type: 'array' as const,
      items: {
        type: 'object' as const,
        patternProperties: { '^entry_': { type: 'string' as const, pattern: '^a' } },
        additionalProperties: false,
      },
    };
    const validate = createJsonSchemaValidator(source);

    expect(validate([{ entry_one: 'ab' }, { entry_two: 'abc' }]).valid).toBe(true);
    expect(validate([{ entry_one: 'bad' }]).valid).toBe(false);
  });

  it.each([{}, { allOf: [{ minLength: 3 }] }])(
    'conjoins an existing string format and pattern %j',
    clauses => {
      const validate = createJsonSchemaValidator({
        type: 'string',
        format: 'email',
        pattern: '^a',
        ...clauses,
      });

      expect(validate('a@example.com').valid).toBe(true);
      expect(validate('b@example.com').valid).toBe(false);
      expect(validate('a is not an email').valid).toBe(false);
    }
  );

  it('follows renamed pattern-key pointers into explicitly referenced extension schemas', () => {
    const pattern = '^a\\_b$';
    const source = {
      type: 'object' as const,
      properties: {
        object: { $ref: '#/extension/Shape' },
        value: { $ref: `#/extension/Shape/patternProperties/${pattern}` },
        second: { $ref: `#/extension/Shape/patternProperties/${pattern}` },
      },
      extension: {
        Shape: { type: 'object', patternProperties: { [pattern]: { type: 'integer' } } },
      },
    };
    const validate = createJsonSchemaValidator(source);

    expect(validate({ object: { a_b: 1 }, value: 2, second: 3 }).valid).toBe(true);
    expect(validate({ object: { a_b: 1 }, value: 'wrong' }).valid).toBe(false);
  });

  it.each([
    ['component-encoded', '%5Ea%5C_b%24'],
    ['URI-encoded', encodeURI('^a\\_b$')],
    ['raw', '^a\\_b$'],
  ])('resolves a %s pattern-key pointer at validation as at construction', (_, token) => {
    const source = {
      $defs: {
        inner: { type: 'object', patternProperties: { '^a\\_b$': { type: 'number' } } },
      },
      type: 'object',
      properties: { p: { $ref: `#/$defs/inner/patternProperties/${token}` } },
    } as const satisfies JsonSchema;
    const validate = createJsonSchemaValidator(source);

    expect(validate({ p: 5 }).valid).toBe(true);
    expect(validate({ p: 'five' }).valid).toBe(false);
  });

  it('resolves a percent-encoded definition name the interpreter registers unencoded', () => {
    const source = {
      $defs: { a$b: { type: 'integer' } },
      type: 'object',
      properties: { p: { $ref: '#/$defs/a%24b' } },
    } as const satisfies JsonSchema;
    const validate = createJsonSchemaValidator(source);

    expect(validate({ p: 1 }).valid).toBe(true);
    expect(validate({ p: 'one' }).valid).toBe(false);
  });

  it('skips a malformed definition map instead of indexing it as schemas', () => {
    // The raw interpreter bypasses construction, which rejects malformed maps.
    const validate = createInterpreter({
      type: 'object',
      properties: { a: { type: 'string' } },
      $defs: 5,
    } as unknown as JsonSchema);

    expect(validate({ a: 'x' }).valid).toBe(true);
    expect(validate({ a: 1 }).valid).toBe(false);
  });

  it('reports input the interpreter cannot represent as a guard failure', () => {
    const model = jsonSchemaToZod({ type: 'object', minProperties: 1 });
    const result = model.safeParse(1n);

    expect(result.success).toBe(false);
    expect(result.success ? [] : result.error.issues).toMatchObject([
      { code: 'custom', message: expect.stringContaining('JSON Schema validation failed') },
    ]);
  });
});

it('rejects nonfinite numbers even under unconstrained schemas', () => {
  const schemas = z.array(
    z.union([z.boolean(), z.object({ type: z.enum(['integer', 'object']).optional() })])
  );

  for (const schema of schemas.parse(boundaries.nonfinite)) {
    const validate = createJsonSchemaValidator(schema);

    for (const n of [Infinity, -Infinity, NaN]) {
      expect(validate(n).valid).toBe(false);
      expect(validate({ x: [n] }).valid).toBe(false);
    }
  }
});

it('starts a conditional branch with fresh evaluated keys', () => {
  const validate = createJsonSchemaValidator(
    {
      if: { unevaluatedProperties: true },
      then: { dependentSchemas: { a: { unevaluatedProperties: { type: 'string' } } } },
    },
    '2020-12'
  );

  expect(validate({ a: [] }).valid).toBe(false);
  expect(validate({ a: 'x' }).valid).toBe(true);
});
