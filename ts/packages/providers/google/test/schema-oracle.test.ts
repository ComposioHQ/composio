import { describe, expect, it } from 'vitest';
import {
  exactDecimalMultiple,
  formatAnnotations,
  validatorForDeclaration,
} from '../../test/schema-oracle';

describe('independent declaration oracle', () => {
  it.each([
    [0.1, 0.3, true],
    [0.1, 0.30000000000000004, false],
    [0.2, 0.6, true],
    [5, Number.MIN_VALUE, false],
    [0.1, -0.3, true],
    [0.1, 0, true],
    [1e-100, 1e100, true],
    [0, 1, false],
    [Infinity, 1, false],
    [1, NaN, false],
  ])('multiple %s value %s is %s', (multiple, value, expected) => {
    expect(exactDecimalMultiple(multiple, value)).toBe(expected);
  });

  it('interprets an empty enumeration as an unsatisfiable schema', () => {
    const validate = validatorForDeclaration({
      type: 'object',
      properties: { value: { enum: [] } },
    });
    expect(validate({})).toBe(true);
    expect(validate({ value: null })).toBe(false);
  });

  it('keeps format-shaped literal data opaque', () => {
    expect(
      formatAnnotations({
        type: 'object',
        const: { format: 'email' },
        properties: { value: { type: 'string', format: 'email' } },
      })
    ).toEqual({
      '/properties/value': { type: 'string', format: 'email' },
    });
  });
});
