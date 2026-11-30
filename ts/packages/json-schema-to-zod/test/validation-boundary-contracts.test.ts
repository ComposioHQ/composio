import { describe, expect, it } from 'vitest';
import {
  assertJsonSchemaDefaults,
  createJsonSchemaValidator,
  createJsonSchemaValidatorAt,
} from '../src/validation';
import {
  createJsonSchemaValidator as createInterpreter,
  guardSchemaAt,
} from '../src/whole-schema-validation';
import type { JsonSchema } from '../src/types';

describe('pure validation boundaries', () => {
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

  it('retains modern assertions when a caller requests legacy Draft 4 compatibility', () => {
    const validate = createInterpreter({ const: 'fixed' }, '4');
    expect(validate('fixed').valid).toBe(true);
    expect(validate('other').valid).toBe(false);
  });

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
});
