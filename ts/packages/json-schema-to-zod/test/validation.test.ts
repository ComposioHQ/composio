import { describe, expect, it } from 'vitest';
import {
  createJsonSchemaValidator,
  createJsonSchemaValidatorAt,
  createJsonSchemaValidatorsAt,
} from '../src/validation';
import { prepareJsonSchemaObjectPolicy } from '../src/schema-policy';

describe('scoped source validation', () => {
  const root = prepareJsonSchemaObjectPolicy({
    $id: 'https://example.com/tool',
    type: 'object' as const,
    properties: { 'branch/name~': { $ref: '#/$defs/choice' } },
    $defs: { choice: { type: 'integer' as const, minimum: 2 } },
  });

  it('validates a branch against definitions in its original document', () => {
    const validate = createJsonSchemaValidatorAt(root, '#/properties/branch~1name~0');

    expect(validate(2).valid).toBe(true);
    expect(validate(1).valid).toBe(false);
    expect(validate('two').valid).toBe(false);
  });
  it('validates several branches of one document', () => {
    const document = {
      type: 'object' as const,
      properties: {
        count: { $ref: '#/$defs/choice' },
        label: { type: 'string' as const, nullable: true },
      },
      $defs: {
        choice: { type: 'integer' as const, minimum: 2 },
        __composio_scoped_validation0: { type: 'boolean' as const },
      },
    };
    const validatorAt = createJsonSchemaValidatorsAt(document, [
      '#/properties/count',
      '#/properties/label',
      '#/properties/count',
      '#/$defs/__composio_scoped_validation0',
      '#',
    ]);

    expect(validatorAt('#/properties/count')(2).valid).toBe(true);
    expect(validatorAt('#/properties/count')(1).valid).toBe(false);
    expect(validatorAt('#/properties/label')(null).valid).toBe(true);
    expect(validatorAt('#/properties/label')(3).valid).toBe(false);
    expect(validatorAt('#/$defs/__composio_scoped_validation0')(true).valid).toBe(true);
    expect(validatorAt('#/$defs/__composio_scoped_validation0')(2).valid).toBe(false);
    expect(validatorAt('#')({ count: 2, label: null }).valid).toBe(true);
    expect(validatorAt('#')({ count: 1 }).valid).toBe(false);
  });
  it('refuses a pointer it was not asked to prepare', () => {
    const validatorAt = createJsonSchemaValidatorsAt(root, ['#/$defs/choice']);

    expect(() => validatorAt('#/properties/branch~1name~0')).toThrow(
      'No validator was prepared for "#/properties/branch~1name~0"'
    );
    expect(() => createJsonSchemaValidatorsAt(root, [])('#/$defs/choice')).toThrow(
      'No validator was prepared for "#/$defs/choice"'
    );
  });
  it.each(['#', ''])('accepts the root pointer %s', pointer => {
    expect(createJsonSchemaValidatorAt(true, pointer)(null).valid).toBe(true);
    expect(createJsonSchemaValidatorAt(false, pointer)(null).valid).toBe(false);
  });
  it.each(['https://example.com/tool', '#missing', '/properties/value'])(
    'rejects nonlocal pointer %s',
    pointer => {
      expect(() => createJsonSchemaValidatorAt(root, pointer)).toThrow(
        'Expected a local JSON Schema pointer'
      );
    }
  );
  it.each(['#/missing', '#/properties/branch~1name~0/type'])(
    'rejects unresolved or nonschema pointer %s',
    pointer => {
      expect(() => createJsonSchemaValidatorAt(root, pointer)).toThrow(
        'Unresolved JSON Schema pointer'
      );
    }
  );
  it('validates pattern keys through a linear matcher and preserves authored errors', () => {
    const validate = createJsonSchemaValidator({
      type: 'object',
      patternProperties: { '^(a+)+$': { type: 'integer' } },
      additionalProperties: false,
    });

    expect(validate({ aaa: 1 }).valid).toBe(true);
    const result = validate({ aaa: 'bad' });

    expect(result.valid).toBe(false);
    expect(result.errors.some(error => error.error.includes('^(a+)+$'))).toBe(true);
    expect(validate({ ['a'.repeat(10000) + '!']: 1 }).valid).toBe(false);
  });
});

describe('explicit validator draft selection', () => {
  it('prepares modern tuple assertions before interpreting an explicitly selected 2020 profile', () => {
    const source = {
      type: 'array' as const,
      prefixItems: [{ type: 'integer' as const }],
      items: false,
    };

    expect(createJsonSchemaValidator(source, '2020-12')([1]).valid).toBe(true);
    expect(createJsonSchemaValidator(source, '2020-12')(['x']).valid).toBe(false);
    expect(createJsonSchemaValidator(source, '7')([1]).valid).toBe(false);
    expect(source).not.toHaveProperty('$schema');
  });
  it('preflights active modern references while leaving inactive Draft7 annotations opaque', () => {
    const source = {
      type: 'object' as const,
      dependentSchemas: { trigger: { $ref: '#/missing' } },
    };

    expect(() => createJsonSchemaValidator(source, '2020-12')).toThrow(
      'Unresolved JSON Schema reference'
    );
    expect(createJsonSchemaValidator(source, '7')({ trigger: true }).valid).toBe(true);
    expect(createJsonSchemaValidator(source)({ trigger: true }).valid).toBe(true);
  });
  it('keeps default conjunction distinct from an explicit old reference-only profile', () => {
    const source = { $ref: '#/$defs/N', maximum: 2, $defs: { N: { type: 'integer' as const } } };

    expect(createJsonSchemaValidator(source)(3).valid).toBe(false);
    expect(createJsonSchemaValidator(source, '7')(3).valid).toBe(true);
  });
  it('lets the explicit option override an authored root URI and supports boolean schemas', () => {
    const source = {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      dependentRequired: { trigger: ['required'] },
    };

    expect(createJsonSchemaValidator(source)({ trigger: true }).valid).toBe(false);
    expect(createJsonSchemaValidator(source, '7')({ trigger: true }).valid).toBe(true);
    expect(createJsonSchemaValidator(true, '2020-12')(null).valid).toBe(true);
    expect(createJsonSchemaValidator(false, '7')(null).valid).toBe(false);
  });
});
