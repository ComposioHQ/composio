import { expect, it } from 'vitest';
import { prepareJsonSchemaObjectPolicy } from '../src/schema-policy';
import { createJsonSchemaValidator } from '../src/validation';

it('keeps a modern reference to a scalar branch from inferring an object-only union', () => {
  const source = {
    anyOf: [
      { $ref: '#/$defs/String' },
      { type: 'object' as const, properties: { name: { type: 'string' as const } } },
    ],
    $defs: { String: { type: 'string' as const } },
  };

  expect(prepareJsonSchemaObjectPolicy(source)).not.toHaveProperty('type');
  expect(createJsonSchemaValidator(source)('valid').valid).toBe(true);
});
it('keeps composition-wide inferred closure open without inventing own properties', () => {
  const source = {
    allOf: [{ properties: { name: { type: 'string' as const } } }, { additionalProperties: true }],
  };

  expect(prepareJsonSchemaObjectPolicy(source)).not.toHaveProperty('properties');
  expect(createJsonSchemaValidator(source)({ name: 'value', extra: 1 }).valid).toBe(true);
});

it('relocates valid nullable pointers while preserving malformed references in unused definitions', () => {
  const source = {
    type: 'object' as const,
    properties: { value: { $ref: '#/$defs/Nullable/properties/name' } },
    $defs: {
      Nullable: {
        type: 'object' as const,
        nullable: true,
        properties: { name: { type: 'string' as const } },
      },
      Unused: { $ref: '#/%FF' },
    },
  };
  const prepared = prepareJsonSchemaObjectPolicy(source);

  expect(prepared.properties.value.$ref).toBe('#/$defs/Nullable/anyOf/0/properties/name');
  expect(prepared.$defs.Unused.$ref).toBe('#/%FF');
  expect(source.properties.value.$ref).toBe('#/$defs/Nullable/properties/name');
  expect(() => prepareJsonSchemaObjectPolicy({ $ref: '#/%FF' })).toThrow(
    'Unresolved JSON Schema reference'
  );
});

it('rejects an unresolved anchor instead of treating its name as a JSON pointer', () => {
  const source = { properties: { value: { $ref: '#foo' } }, oo: { type: 'integer' } };

  expect(() => prepareJsonSchemaObjectPolicy(source)).toThrow(
    'Unresolved JSON Schema reference "#foo"'
  );
});
