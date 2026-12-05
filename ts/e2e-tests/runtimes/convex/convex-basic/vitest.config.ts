import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    // beforeAll starts a Convex backend and pushes the app; the first run on a
    // machine also downloads the backend binary.
    hookTimeout: 180_000,
    testTimeout: 30_000,
  },
});
