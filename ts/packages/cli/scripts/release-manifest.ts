#!/usr/bin/env bun

/**
 * Write the unsigned release manifest, `cli-release-manifest.txt`, for the archives in
 * `dist/binaries/`. The release workflow signs the exact bytes with openssl; clients refuse a
 * manifest whose signature, product, version or channel doesn't match what they asked for.
 *
 * Usage: `bun scripts/release-manifest.ts --version 0.7.0 --channel stable --released-at 2026-12-21T00:00:00Z`
 *
 * The release job runs this in a checkout whose workspace packages are not built, so it
 * imports nothing from the CLI runtime.
 */

import { Console, Effect, FileSystem, Path } from 'effect';
import { Command, Flag } from 'effect/cli';
import { exitWithFailure } from '../../../../scripts/lib/errors';
import { sha256Hex } from '../../../../scripts/lib/files';
import { runCommand } from '../../../../scripts/lib/runtime';
import { scriptLogging } from './_logging';

export const MANIFEST_FILE = 'cli-release-manifest.txt';

export interface ManifestInput {
  readonly version: string;
  readonly channel: 'stable' | 'beta';
  readonly releasedAt: string;
  readonly soakHours: number;
  readonly files: ReadonlyArray<{
    readonly name: string;
    readonly sha256: string;
    readonly size: number;
  }>;
}

/** The manifest text: a header line, then one LF-ended `key value` line per field and archive. */
export const renderManifest = ({ version, channel, releasedAt, soakHours, files }: ManifestInput) =>
  [
    'composio-cli release manifest v1',
    'product composio-cli',
    `version ${version}`,
    `channel ${channel}`,
    `released_at ${releasedAt}`,
    `soak_hours ${soakHours}`,
    ...[...files]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(file => `file ${file.name} ${file.sha256} ${file.size}`),
  ].join('\n') + '\n';

export const writeReleaseManifest = (dir: string, input: Omit<ManifestInput, 'files'>) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const archives = (yield* fs.readDirectory(dir)).filter(entry =>
      /(?:\.zip|\.tar\.xz)$/u.test(entry)
    );

    if (archives.length === 0) {
      yield* Console.error(`No archives found in ${dir}. Run build:binary:package first.`);
      return yield* exitWithFailure;
    }

    const files = [];

    for (const name of archives) {
      const bytes = yield* fs.readFile(path.join(dir, name));

      files.push({ name, sha256: yield* sha256Hex(bytes), size: bytes.byteLength });
    }

    const manifestPath = path.join(dir, MANIFEST_FILE);

    yield* fs.writeFileString(manifestPath, renderManifest({ ...input, files }));
    yield* Console.log(`Written: ${manifestPath} (${files.length} archives)`);
  });

const command = Command.make(
  'release-manifest',
  {
    dir: Flag.String('dir').pipe(
      Flag.withDescription('The directory holding the release archives.'),
      Flag.withDefault('./dist/binaries')
    ),
    version: Flag.String('version').pipe(
      Flag.withDescription('The release version, without the tag prefix.')
    ),
    channel: Flag.Literals('channel', ['stable', 'beta']).pipe(
      Flag.withDescription('The release channel.')
    ),
    releasedAt: Flag.String('released-at').pipe(
      Flag.withDescription(
        'The publish time, RFC 3339. The background updater waits soak-hours from it.'
      )
    ),
    soakHours: Flag.Int('soak-hours').pipe(
      Flag.withDescription('Hours the background updater waits before taking this release.'),
      Flag.withDefault(48)
    ),
  },
  ({ dir, ...input }) => writeReleaseManifest(dir, input).pipe(Effect.provide(scriptLogging()))
).pipe(
  Command.withDescription(
    'Write the unsigned CLI release manifest for the archives in a directory.'
  )
);

if (import.meta.main) runCommand(command, { print: 'log' });
