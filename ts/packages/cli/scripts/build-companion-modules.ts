#!/usr/bin/env bun

/**
 * Build the `composio run` companion modules next to an already-compiled binary.
 *
 * `scripts/build-binary.ts` does this as part of a full release build. This
 * entry point exists for builds that compile the binary themselves, such as the
 * CLI e2e image.
 *
 * Usage: `bun scripts/build-companion-modules.ts <OUTPUT_DIR>`
 */

import { Console, Effect } from 'effect';
import { Argument, Command } from 'effect/cli';
import { runCommand } from '../../../../scripts/lib/runtime';
import { scriptLogging } from './_logging';
import { buildCompanionModules } from './_shared';

export const buildCompanionModulesCommand = (outputDir: string) =>
  Effect.gen(function* () {
    yield* buildCompanionModules(outputDir);

    yield* Console.log(`Companion modules built in ${outputDir}`);
  });

const command = Command.make(
  'build-companion-modules',
  {
    outputDir: Argument.String('OUTPUT_DIR').pipe(
      Argument.withDescription('Where to write the companion modules.')
    ),
  },
  ({ outputDir }) => buildCompanionModulesCommand(outputDir).pipe(Effect.provide(scriptLogging()))
).pipe(
  Command.withDescription(
    'Build the `composio run` companion modules next to an already-compiled binary.'
  )
);

if (import.meta.main) runCommand(command, { print: 'log' });
