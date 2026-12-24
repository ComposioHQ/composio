import { Effect, Path } from 'effect';
import { Command, Flag } from 'effect/cli';
import { runCommand } from '../../../../scripts/lib/runtime';
import { scriptLogging } from './_logging';
import { buildCompanionModules, compileExecutable } from './_shared';

/**
 * Build the CLI executable for the host, with its companion modules next to it.
 *
 * Usage: `bun scripts/build-binary.ts [--outdir <dir>]`
 *
 * Writes `<dir>/composio` and the companion modules into `<dir>` (default `./dist`).
 * The e2e Docker images build through this script, so they test the release flags.
 */
export const buildBinary = (outdir: string) =>
  Effect.gen(function* () {
    const path = yield* Path.Path;

    yield* Effect.logDebug(`Building binary in ${path.resolve()} into ${outdir}`);

    yield* compileExecutable(path.join(outdir, 'composio'));

    yield* Effect.logDebug('', 'Binary built successfully');

    // Build companion modules that `composio run` imports in the child process.
    // These cannot live inside the compiled binary because they run in a separate
    // Bun process via the --preload globals file.
    yield* buildCompanionModules(outdir);

    yield* Effect.logDebug('', 'Companion modules built successfully');
  });

const command = Command.make(
  'build-binary',
  {
    outdir: Flag.String('outdir').pipe(
      Flag.withDescription('Where to write the executable and its companion modules.'),
      Flag.withDefault('./dist')
    ),
  },
  ({ outdir }) => buildBinary(outdir).pipe(Effect.provide(scriptLogging()))
).pipe(
  Command.withDescription(
    'Build the CLI executable for the host, with its companion modules next to it.'
  )
);

if (import.meta.main) runCommand(command, { print: 'log' });
