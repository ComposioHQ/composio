// Guards the CLI's command test layout: every command module under
// src/commands/ must have a test at its mirrored path under test/src/commands/
// (drop `commands/` segments, swap `.cmd.ts` for `.cmd.test.ts`), and every
// `*.cmd.test.ts` must resolve to a command. Group entries (`<dir>.cmd.ts`,
// `root-<dir>.cmd.ts`) are covered by root-help-consistency.test.ts.
// COMMAND_TEST_EXEMPTIONS in command-tests.ts lists untested commands; it only
// shrinks, since an exemption whose test now exists fails as stale.
//
// Usage:
//   bun ./scripts/validate-command-tests.ts
import { Console, Effect, Path } from 'effect';
import { Command } from 'effect/cli';
import { exitWithFailure } from '../../../../scripts/lib/errors';
import { runCommand } from '../../../../scripts/lib/runtime';
import {
  checkCommandTests,
  collectCommandTests,
  COMMAND_TEST_EXEMPTIONS,
  isGroupEntry,
} from './command-tests';

const main = Effect.gen(function* () {
  const path = yield* Path.Path;
  const { commands, tests } = yield* collectCommandTests(path.resolve(import.meta.dirname, '..'));
  const errors = checkCommandTests({ commands, tests, exemptions: COMMAND_TEST_EXEMPTIONS });

  if (errors.length > 0) {
    yield* Console.error(errors.join('\n'));
    return yield* exitWithFailure;
  }

  const checked = commands.filter(command => !isGroupEntry(command, commands)).length;

  yield* Console.log(
    `command tests OK: ${checked} commands checked against ${tests.length} test files, ${COMMAND_TEST_EXEMPTIONS.length} exemptions remaining.`
  );
});

const command = Command.make('validate-command-tests', {}, () => main).pipe(
  Command.withDescription('Check that every CLI command has a test at its mirrored path.')
);

if (import.meta.main) runCommand(command);
