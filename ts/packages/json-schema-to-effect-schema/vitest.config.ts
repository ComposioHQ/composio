import { defineConfig } from 'vitest/config';
import path from 'node:path';

const packageDir = path.resolve(path.dirname(new URL(import.meta.url).pathname));

export default defineConfig({
  resolve: {
    alias: {
      '@composio/json-schema-to-zod/validation': path.resolve(
        packageDir,
        '../json-schema-to-zod/src/validation.ts'
      ),
      '@composio/json-schema-to-zod/schema-policy': path.resolve(
        packageDir,
        '../json-schema-to-zod/src/schema-policy.ts'
      ),
      '@composio/json-schema-to-zod': path.resolve(
        packageDir,
        '../json-schema-to-zod/src/index.ts'
      ),
    },
  },
  test: {
    coverage: {
      provider: 'v8',
      include: ['src/**'],
      exclude: [],
      reporter: ['text', 'json-summary', 'json'],
      thresholds: { perFile: true, lines: 100, branches: 100 },
    },
    exclude: ['**/node_modules/**', '**/dist/**'],
  },
});
