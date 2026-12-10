# Repository scripts

Every script in `scripts/` and `ts/scripts/` is a TypeScript [Effect](https://effect.website) program that Bun runs: `bun scripts/<name>.ts`. Follow these rules when you write or change one.

## Rules

- Run it with `bun`. Don't add `node`, `tsx` or `.mjs` entry points.
- Reach the machine through Effect services: `FileSystem` and `Path` from `effect`, commands through `run` and `spawn` in `lib/command.ts`, `HttpClient` from `effect/http`, `Config` for environment variables, `Stdio.args` for arguments (`lib/args.ts` parses flags), `sha256Hex` in `lib/files.ts` for hashing, `Effect.sleep` for delays and `Schema` for validation.
- Don't import `node:*` or the bare builtins (`fs`, `path`, `os`, `child_process`, `url`, `crypto`, `util`, `stream`, `module`, `buffer`), call `require()`, use the `process` or `Bun` globals, or import `zod`. Lint rejects all of them. When Effect has no API for what you need, add a small helper to `lib/platform.ts` and mark each use with `// oxlint-disable-next-line <rule> -- <reason>`.
- Keep pure logic in plain exported functions; only I/O becomes an Effect. Guard the entry point with `if (import.meta.main)`, so tests can import the module.
- Start the program with `runScript` from `lib/runtime.ts`. It provides the services, prints a failure to stderr, annotates it on a GitHub Actions run and sets the exit code.

The shared kit lives in `lib/`: `runtime.ts` (`runScript`, `ScriptServices`), `command.ts`, `files.ts`, `errors.ts`, `args.ts`, `platform.ts`, `actions.ts` (step outputs and annotations) and `github.ts`.

## Example

```ts
import { Config, Console, Effect, FileSystem } from 'effect';
import { run } from './lib/command';
import { runScript } from './lib/runtime';

// Pure logic stays a plain exported function, so tests call it directly.
export const countLines = (text: string) => text.split('\n').filter(Boolean).length;

const main = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const base = yield* Config.String('BASE_REF').pipe(Config.withDefault('HEAD'));
  const changed = yield* run('git', ['diff', '--name-only', base]);

  yield* fs.writeFileString('changed-files.txt', changed);
  yield* Console.log(`${countLines(changed)} changed files`);
});

if (import.meta.main) runScript(main);
```

## Test

Tests live in `test/` and use `bun:test`. Import the pure functions directly. Run an exported Effect with `runPromise` from `lib/runtime.ts`, or spawn the script with `bun` to check its output and exit code:

```bash
CI=true bun test ./test/<name>.test.ts
```

Pass the path with a leading `./`; a bare name is a filter that also matches tests across the repository.

## Typecheck and lint

```bash
(cd docs && bun install --frozen-lockfile --ignore-scripts)
bun run typecheck:scripts
pnpm lint
```

`typecheck:scripts` checks `scripts/`, `ts/scripts/` and `test/` as one project. The release scripts import `docs/lib`, so install the docs dependencies first.
