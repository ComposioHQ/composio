# TypeScript .mjs Import Resolution Test

Verifies that `composio generate ts` produces TypeScript files that compile correctly with `moduleResolution: "nodenext"`.

## Background

When `composio generate ts --output-dir ./types` runs without `--transpiled`:

- Only `.ts` files are generated
- These files contain `import ... from "./foo.mjs"` statements
- With `moduleResolution: "node16"` or `"nodenext"`, TypeScript resolves:
  - `.js` imports → `.ts` files ✅
  - `.mjs` imports → `.mts` files only (not `.ts`) ❌

This causes `TS2307: Cannot find module './foo.mjs'` errors.

## What It Tests

The compiled CLI, against the fake backend in `ts/e2e-tests/cli/fake-backend`:

| Test                   | Description                                                  |
| ---------------------- | ------------------------------------------------------------ |
| composio generate ts   | All toolkits, then one toolkit with `--type-tools`           |
| composio generate py   | All toolkits                                                 |
| TypeScript compilation | Runs `tsc --noEmit` on the output to check import resolution |

## Fixture

- `fixtures/index.mjs` logs in, generates into `/tmp/generate` and compiles the result.
- `fixtures/tsconfig.json` sets `moduleResolution: "nodenext"`.

## Isolation Tool

**Docker** with Node.js versions: 22.23.5, 24.22.3, 26.13.1.

## Running

```bash
pnpm test:e2e
```

## Expected Behavior

- **If bug exists (importExtension: 'mjs')**: TypeScript compilation fails with TS2307
- **If fixed (importExtension: 'js')**: All tests pass
