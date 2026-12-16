import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.doUnmock('zod/v4/core');
  vi.resetModules();
});

describe('the entry point below the zod floor', () => {
  it('refuses to load and names the floor', async () => {
    vi.resetModules();
    vi.doMock('zod/v4/core', async importOriginal => ({
      ...(await importOriginal<object>()),
      version: { major: 4, minor: 0, patch: 0 },
    }));
    await expect(import('../src/index')).rejects.toThrow(
      '@composio/json-schema-to-zod requires zod >= 4.1.13; found 4.0.0'
    );
  });

  it('keeps the deprecated /v4 subpath as the same entry point', async () => {
    const [root, v4] = await Promise.all([import('../src/index'), import('../src/v4')]);

    expect(v4.jsonSchemaToZod).toBe(root.jsonSchemaToZod);
    expect(v4.jsonSchemaToZodShape).toBe(root.jsonSchemaToZodShape);
  });
});
