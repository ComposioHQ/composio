# Repository scripts

Every script in `scripts/` and `ts/scripts/` is a TypeScript [Effect](https://effect.website) program that Bun runs: `bun scripts/<name>.ts`. Follow these rules when you write or change one.

## Rules

- Run it with `bun`. Don't add `node`, `tsx` or `.mjs` entry points.
- Reach the machine through Effect services: `FileSystem` and `Path` from `effect`, commands through `run` and `spawn` in `lib/command.ts`, `HttpClient` from `effect/http`, `Config` for environment variables, `sha256Hex` in `lib/files.ts` for hashing, `Effect.sleep` for delays and `Schema` for validation.
- Don't import `node:*` or the bare builtins (`fs`, `path`, `os`, `child_process`, `url`, `crypto`, `util`, `stream`, `module`, `buffer`), call `require()`, use the `process` or `Bun` globals, or import `zod`. Lint rejects all of them. When Effect has no API for what you need, add a small helper to `lib/platform.ts` and mark each use with `// oxlint-disable-next-line <rule> -- <reason>`.
- Keep pure logic in plain exported functions; only I/O becomes an Effect. Guard the entry point with `if (import.meta.main)`, so tests can import the module.
- Declare the arguments with `Command`, `Flag` and `Argument` from `effect/cli`, even when there are none: `Command.make(name)` still gives the script `--help`. Give a script with modes one subcommand per mode, and give the parent `requireSubcommand(name)` from `lib/runtime.ts` as its handler so a missing mode exits 1. Lint rejects reading the raw process arguments, or calling a hand-written parser, anywhere but `lib/runtime.ts`.
- Start the command with `runCommand` from `lib/runtime.ts`. It parses the arguments, prints `--help` and usage errors, provides the services, prints any other failure to stderr, annotates it on a GitHub Actions run and sets the exit code. `test/scripts-pattern.test.ts` checks that every entry point imports `effect/cli` and starts through `runCommand`.

The shared kit lives in `lib/`: `runtime.ts` (`runCommand`, `requireSubcommand`, `ScriptServices`), `command.ts`, `files.ts`, `errors.ts`, `platform.ts`, `actions.ts` (step outputs and annotations) and `github.ts`.

## Example

```ts
import { Console, Effect, FileSystem } from 'effect';
import { Argument, Command, Flag } from 'effect/cli';
import { run } from './lib/command';
import { runCommand } from './lib/runtime';

// Pure logic stays a plain exported function, so tests call it directly.
export const countLines = (text: string) => text.split('\n').filter(Boolean).length;

const main = Effect.fnUntraced(function* (base: string, output: string) {
  const fs = yield* FileSystem.FileSystem;
  const changed = yield* run('git', ['diff', '--name-only', base]);

  yield* fs.writeFileString(output, changed);
  yield* Console.log(`${countLines(changed)} changed files`);
});

const command = Command.make(
  'changed-files',
  {
    base: Argument.String('base').pipe(
      Argument.withDescription('The revision to compare against.'),
      Argument.withDefault('HEAD')
    ),
    output: Flag.String('output').pipe(
      Flag.withDescription('Where to write the file list.'),
      Flag.withDefault('changed-files.txt')
    ),
  },
  ({ base, output }) => main(base, output)
).pipe(Command.withDescription('List the files changed since a revision.'));

if (import.meta.main) runCommand(command);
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
