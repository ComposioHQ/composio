import { defineConfig } from 'vitest/config';

// Exclude e2e directories - they are separate packages with their own test commands
const exclude = ['**/node_modules/**', '**/dist/**', '**/test/e2e/**'];

/** Routes every `zod/v4` import, in sources and tests alike, to one aliased copy. */
const zodCopy = (alias: string) => ({
  alias: [{ find: /^zod(?=\/v4(?:\/|$))/, replacement: alias }],
});

export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      include: ['src/**'],
      exclude: [],
      reporter: ['text', 'json-summary', 'json'],
      thresholds: { perFile: true, lines: 100, branches: 100 },
    },
    exclude,
    projects: [
      {
        extends: true,
        test: { name: 'zod-latest' },
      },
      {
        // The lowest zod release the package supports (see `ZOD_FLOOR`).
        extends: true,
        test: { name: 'zod-floor' },
        resolve: zodCopy('zod-floor'),
      },
    ],
  },
});
