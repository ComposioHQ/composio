// Vite's `import.meta.glob`, used by `test.ts` under Vitest. Kept local so the
// package does not depend on `vite` types; this file is not emitted.
interface ImportMeta {
  glob(
    patterns: string | string[],
    options?: { eager?: false }
  ): Record<string, () => Promise<unknown>>;
}
