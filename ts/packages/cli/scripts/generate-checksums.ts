#!/usr/bin/env bun

/**
 * Generate `checksums.txt` from all ZIP and tar.xz archives in `dist/binaries/`.
 *
 * Usage: `bun scripts/generate-checksums.ts`
 *
 * Output format (sha256sum-compatible):
 *   <sha256hex>  composio-darwin-aarch64.zip
 *   <sha256hex>  composio-darwin-x64.zip
 *   <sha256hex>  composio-linux-x64.zip
 *   <sha256hex>  composio-linux-aarch64.zip
 *
 * Output: `dist/binaries/checksums.txt`
 *
 * The release job runs this in a checkout whose workspace packages are not built,
 * so it imports nothing from the CLI runtime.
 */

import { Console, Effect, FileSystem, Path } from 'effect';
import { Command } from 'effect/cli';
import { exitWithFailure } from '../../../../scripts/lib/errors';
import { sha256Hex } from '../../../../scripts/lib/files';
import { runCommand } from '../../../../scripts/lib/runtime';
import { scriptLogging } from './_logging';

const BINARIES_DIR = './dist/binaries';

export const generateChecksums = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const entries = yield* fs.readDirectory(BINARIES_DIR);
  const archives = entries.filter(entry => /(?:\.zip|\.tar\.xz)$/u.test(entry)).sort();

  if (archives.length === 0) {
    yield* Console.error('No archives found in dist/binaries/. Run build:binary:package first.');
    return yield* exitWithFailure;
  }

  yield* Console.log(`Generating checksums for ${archives.length} archives...`);

  const lines: string[] = [];

  for (const archive of archives) {
    const hash = yield* sha256Hex(yield* fs.readFile(path.join(BINARIES_DIR, archive)));

    lines.push(`${hash}  ${archive}`);
    yield* Console.log(`  ${hash}  ${archive}`);
  }

  const checksumsPath = path.join(BINARIES_DIR, 'checksums.txt');

  yield* fs.writeFileString(checksumsPath, lines.join('\n') + '\n');

  yield* Console.log(`\nWritten: ${checksumsPath}`);
});

const command = Command.make('generate-checksums', {}, () =>
  generateChecksums.pipe(Effect.provide(scriptLogging()))
).pipe(
  Command.withDescription('Write dist/binaries/checksums.txt for the release archives there.')
);

if (import.meta.main) runCommand(command, { print: 'log' });
