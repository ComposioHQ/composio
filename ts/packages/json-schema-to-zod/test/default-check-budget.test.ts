import { expect, it, vi } from 'vitest';
import { assertJsonSchemaDefaults } from '../src/schema-defaults';

vi.mock('../src/contract-constants', async importOriginal => ({
  ...(await importOriginal<typeof import('../src/contract-constants')>()),
  MAX_DEREFERENCED_NODES: 3,
}));

it('caps the work spent checking conjunction defaults', () => {
  const member = { type: 'string', default: 'blue' } as const;

  expect(() => assertJsonSchemaDefaults({ allOf: [member] })).not.toThrow();
  expect(() => assertJsonSchemaDefaults({ allOf: [member, { ...member }] })).toThrow(
    'JSON Schema default checking exceeds the supported work budget.'
  );
  expect(() =>
    assertJsonSchemaDefaults({ allOf: Array.from({ length: 9 }, () => ({ readOnly: true })) })
  ).not.toThrow();
});
