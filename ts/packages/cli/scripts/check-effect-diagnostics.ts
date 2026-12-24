// Runs the Effect language service over the CLI's sources and tests, and fails
// on any error-level diagnostic. The one this exists for is `floatingEffect`:
// an Effect that is created and never yielded, such as a client call whose
// result is dropped, compiles and silently never runs.
//
// The language service needs TypeScript's JS API, which the workspace's
// TypeScript 7 does not ship, so it runs on Node against this package's
// TypeScript 6 alias. It loads `typescript/lib/tsserverlibrary` from its own
// location, so symlinks are preserved to resolve that from this package's
// node_modules, and NODE_PATH lets the alias load the TypeScript 6 package it
// re-exports.
//
// Usage:
//   bun ./scripts/check-effect-diagnostics.ts
import { Config, Effect, FileSystem, Path } from 'effect';
import { Command } from 'effect/cli';
import { spawn } from '../../../../scripts/lib/command';
import { ReportedFailure } from '../../../../scripts/lib/errors';
import { runCommand } from '../../../../scripts/lib/runtime';

const checkEffectDiagnostics = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const packageRoot = path.resolve(import.meta.dirname, '..');
  const nodeModules = path.join(packageRoot, 'node_modules');
  // <store>/node_modules/@typescript/typescript6 -> <store>/node_modules
  const typescriptAliasModules = path.resolve(
    yield* fs.realPath(path.join(nodeModules, 'typescript')),
    '..',
    '..'
  );
  const githubActions = yield* Config.String('GITHUB_ACTIONS').pipe(Config.withDefault(''));
  const { exitCode } = yield* spawn(
    'node',
    [
      '--preserve-symlinks',
      '--preserve-symlinks-main',
      path.join(nodeModules, '@effect', 'language-service', 'cli.js'),
      'diagnostics',
      '--project',
      path.join(packageRoot, 'tsconfig.test.json'),
      '--severity',
      'error',
      '--format',
      githubActions === 'true' ? 'github-actions' : 'text',
    ],
    { cwd: packageRoot, env: { NODE_PATH: typescriptAliasModules }, output: 'inherit' }
  );

  if (exitCode !== 0) return yield* new ReportedFailure({ exitCode });
});

const command = Command.make('check-effect-diagnostics', {}, () => checkEffectDiagnostics).pipe(
  Command.withDescription(
    "Run the Effect language service over the CLI's sources and tests and fail on its errors."
  )
);

if (import.meta.main) runCommand(command);
