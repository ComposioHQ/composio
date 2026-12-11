#!/usr/bin/env bun

/**
 * Cross-compile a CLI binary for a specific Bun target.
 *
 * Usage: `bun scripts/build-binary-cross.ts --target <target>`
 *
 * Valid targets are the `bunTarget` values of `RELEASE_TARGETS`.
 *
 * Output: `dist/binaries/<artifact-name>` (`.exe` on Windows)
 */

import { Console, Effect, Path } from 'effect';
import { Command, Flag } from 'effect/cli';
import { runCommand } from '../../../../scripts/lib/runtime';
import { scriptLogging } from './_logging';
import { buildCompanionModules, compileBinary } from './_shared';
import { RELEASE_TARGETS, type ReleaseTarget } from './_release-artifacts';

export const buildBinaryCross = (target: ReleaseTarget) =>
  Effect.gen(function* () {
    const path = yield* Path.Path;

    yield* Effect.logDebug(
      `Cross-compiling binary in ${path.resolve()} for target ${target.bunTarget}`
    );

    const outfile = yield* compileBinary(target);

    yield* buildCompanionModules('./dist/binaries/companions');

    yield* Console.log(`Binary cross-compiled: ${outfile}`);
  });

const command = Command.make(
  'build-binary-cross',
  {
    target: Flag.ChoiceWithValue(
      'target',
      RELEASE_TARGETS.map(target => [target.bunTarget, target] as const)
    ).pipe(Flag.withDescription('The Bun target to compile for.')),
  },
  ({ target }) => buildBinaryCross(target).pipe(Effect.provide(scriptLogging()))
).pipe(Command.withDescription('Cross-compile a CLI binary for a specific Bun target.'));

if (import.meta.main) runCommand(command, { print: 'log' });
