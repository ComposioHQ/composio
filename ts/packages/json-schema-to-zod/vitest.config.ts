import { defineConfig } from 'vitest/config';

// Exclude e2e directories - they are separate packages with their own test commands
const exclude = ['**/node_modules/**', '**/dist/**', '**/test/e2e/**'];

/** Pinned against the package's own zod copy; older releases render JSON Schema differently. */
const snapshot = 'test/v4/corpus-snapshot.test.ts';

/** Routes every `zod/v4` import, in sources and tests alike, to one aliased copy. */
const zodCopy = (alias: string) => ({
  alias: [{ find: /^zod\/(v3|v4)(\/.*)?$/, replacement: `${alias}/$1$2` }],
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
        test: { name: 'zod-floor', exclude: [...exclude, snapshot] },
        resolve: zodCopy('zod-floor'),
      },
    ],
  },
});
