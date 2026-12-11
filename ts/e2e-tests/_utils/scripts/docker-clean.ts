#!/usr/bin/env bun
/**
 * Removes all Docker images used by Node.js and CLI e2e tests.
 * Images are identified by the label `composio.e2e=true`.
 */

import { Console, Effect } from 'effect';
import { Command } from 'effect/cli';
import { spawn } from '../../../../scripts/lib/command';
import { exitWithFailure } from '../../../../scripts/lib/errors';
import { runCommand } from '../../../../scripts/lib/runtime';

/** The image names in `docker images` output, without untagged images. */
export const imageNames = (output: string): ReadonlyArray<string> =>
  output
    .trim()
    .split('\n')
    .filter(img => img.length > 0 && !img.includes('<none>'));

const cleanImages = Effect.fnUntraced(function* (runtime: 'node' | 'cli') {
  const runtimeLabel = runtime === 'node' ? 'Node.js' : 'CLI';

  yield* Console.log(`Finding e2e ${runtimeLabel} Docker images...`);

  // Find all images with the e2e labels
  const result = yield* spawn('docker', [
    'images',
    '--filter',
    'label=composio.e2e=true',
    '--filter',
    `label=composio.runtime=${runtime}`,
    '--format',
    '{{.Repository}}:{{.Tag}}',
  ]);

  if (result.exitCode !== 0) {
    yield* Console.error(`Failed to list Docker images:`, result.stderr);
    return 1;
  }

  const images = imageNames(result.stdout);

  if (images.length === 0) {
    yield* Console.log(`No e2e ${runtimeLabel} Docker images found.`);
    return 0;
  }

  yield* Console.log(`Found ${images.length} image(s) to remove:`);

  for (const img of images) {
    yield* Console.log(`  - ${img}`);
  }

  yield* Console.log('\nRemoving images...');

  // Remove images one by one to safely handle each image name
  let removeFailures = 0;

  for (const img of images) {
    const removeResult = yield* spawn('docker', ['rmi', img]);

    if (removeResult.exitCode !== 0) {
      yield* Console.error(`  Failed to remove ${img}:`, removeResult.stderr);
      removeFailures++;
    }
  }

  return removeFailures;
});

const main = Effect.gen(function* () {
  // Clean Node.js images, then CLI images
  const totalFailures = (yield* cleanImages('node')) + (yield* cleanImages('cli'));

  if (totalFailures > 0) {
    yield* Console.error(`\nFailed to remove ${totalFailures} image(s).`);
    return yield* exitWithFailure;
  }

  yield* Console.log('\nDone.');
});

const command = Command.make('docker-clean', {}, () => main).pipe(
  Command.withDescription('Remove every Docker image built for the Node.js and CLI e2e tests.')
);

if (import.meta.main) runCommand(command);
