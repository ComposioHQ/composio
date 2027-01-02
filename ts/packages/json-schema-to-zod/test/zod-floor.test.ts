import { describe, expect, it } from 'vitest';
import { assertZodVersion } from '../src/zod-floor';

describe('the zod entry point', () => {
  it('names the required range and the installed version', () => {
    expect(() => assertZodVersion({ major: 5, minor: 0, patch: 0 })).toThrow(
      '@composio/json-schema-to-zod requires zod ^4.6.7; found 5.0.0'
    );
  });

  it('keeps the deprecated /v4 subpath as the same entry point', async () => {
    const [root, v4] = await Promise.all([import('../src/index'), import('../src/v4')]);

    expect(v4.jsonSchemaToZod).toBe(root.jsonSchemaToZod);
    expect(v4.jsonSchemaToZodShape).toBe(root.jsonSchemaToZodShape);
  });
});
