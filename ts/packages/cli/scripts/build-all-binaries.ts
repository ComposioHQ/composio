#!/usr/bin/env bun

/**
 * Build all platform binaries via Bun cross-compilation.
 *
 * Usage: `bun scripts/build-all-binaries.ts`
 *
 * Builds every target in `RELEASE_TARGETS` sequentially.
 *
 * Output: `dist/binaries/composio-*`
 */

import { Console, Effect } from 'effect';
import { Command } from 'effect/cli';
import { runCommand } from '../../../../scripts/lib/runtime';
import { scriptLogging } from './_logging';
import { buildCompanionModules, compileBinary } from './_shared';
import { RELEASE_TARGETS } from './_release-artifacts';

export const buildAllBinaries = Effect.gen(function* () {
  yield* Console.log(`Building ${RELEASE_TARGETS.length} platform binaries...`);

  for (const target of RELEASE_TARGETS) {
    yield* Console.log(`\nBuilding ${target.artifact} (${target.bunTarget})...`);
    const outfile = yield* compileBinary(target);

    yield* Console.log(`Built: ${outfile}`);
  }

  const companionOutputDir = './dist/binaries/companions';

  yield* Console.log(`\nBuilding run companion modules in ${companionOutputDir}...`);
  yield* buildCompanionModules(companionOutputDir);

  yield* Console.log(`\nAll ${RELEASE_TARGETS.length} binaries built successfully.`);
});

const command = Command.make('build-all-binaries', {}, () =>
  buildAllBinaries.pipe(Effect.provide(scriptLogging()))
).pipe(Command.withDescription('Build the CLI binary for every release target.'));

if (import.meta.main) runCommand(command, { print: 'log' });
