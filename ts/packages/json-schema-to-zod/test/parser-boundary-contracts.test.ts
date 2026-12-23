import { describe, expect, it } from 'vitest';
import { builders } from './support/builders';

describe.each(builders)('static parser contracts ($name)', builder => {
  it('checks scientific-notation decimal multiples without losing integer scale', () => {
    const model = builder.convert({ type: 'number', multipleOf: 1e20 });

    expect(model.safeParse(1e21).success).toBe(true);
    expect(model.safeParse(-1e21).success).toBe(true);
    expect(model.safeParse(1.01e21).success).toBe(false);
  });

  it('preserves the readonly object output contract', () => {
    const model = builder.convert({
      type: 'object',
      properties: { value: { type: 'integer' } },
      readOnly: true,
    });
    const output = model.parse({ value: 1 });

    expect(output).toEqual({ value: 1 });
    expect(Object.isFrozen(output)).toBe(true);
  });
});
