#!/usr/bin/env bun

/**
 * Package each raw binary in `dist/binaries/` into ZIP and (on Unix) tar.xz archives.
 *
 * Usage: `bun scripts/package-binaries.ts`
 *
 * Creates a nested directory structure inside each archive:
 *   composio-<target>/composio (composio.exe on Windows)
 *
 * This matches the structure expected by `install.sh` and `install.ps1`.
 *
 * Input:  `dist/binaries/composio-{platform-arch}` (raw binaries)
 * Output: `dist/binaries/composio-{platform-arch}.zip`
 */

import { Console, Effect, FileSystem, Path } from 'effect';
import { Command } from 'effect/cli';
import { run } from '../../../../scripts/lib/command';
import { exitWithFailure } from '../../../../scripts/lib/errors';
import { runCommand } from '../../../../scripts/lib/runtime';
import { optionalString } from '../src/config/env';
import {
  collectExpectedRunCompanionAssetRelativePaths,
  RELEASE_MANIFEST_FILENAME,
} from '../src/services/run-companion-modules';
import { scriptLogging } from './_logging';
import {
  archiveCompanionEntries,
  archiveExecutableName,
  buildReleaseManifest,
  compiledBinaryFileName,
  RELEASE_TARGETS,
  serializeReleaseManifest,
} from './_release-artifacts';

const BINARIES_DIR = './dist/binaries';

/**
 * Writes what an archive holds into `nestedDir`: the executable as `executableName`, the
 * companions from `companionsDir` with the legacy placeholders, the release manifest, and
 * `release-tag.txt` when there is a tag.
 */
export const writeArchiveTree = (options: {
  readonly nestedDir: string;
  readonly binaryPath: string;
  readonly executableName: string;
  readonly companionsDir: string;
  readonly liveCompanionRelativePaths: ReadonlyArray<string>;
  readonly releaseTag: string | undefined;
}) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const { nestedDir, companionsDir, liveCompanionRelativePaths, releaseTag } = options;

    yield* fs.makeDirectory(nestedDir, { recursive: true });
    yield* fs.copyFile(options.binaryPath, path.join(nestedDir, options.executableName));

    // See `archiveCompanionEntries` for why the legacy paths are present but empty.
    for (const { relativePath, kind } of archiveCompanionEntries(liveCompanionRelativePaths)) {
      const destinationPath = path.join(nestedDir, relativePath);

      yield* fs.makeDirectory(path.dirname(destinationPath), { recursive: true });

      if (kind === 'placeholder') {
        yield* fs.writeFileString(destinationPath, '');
        continue;
      }

      yield* fs.copyFile(path.join(companionsDir, relativePath), destinationPath);
    }

    yield* fs.writeFileString(
      path.join(nestedDir, RELEASE_MANIFEST_FILENAME),
      serializeReleaseManifest(buildReleaseManifest(liveCompanionRelativePaths))
    );

    if (releaseTag) {
      yield* fs.writeFileString(path.join(nestedDir, 'release-tag.txt'), `${releaseTag}\n`);
    }
  });

export const packageBinaries = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const companionsDir = path.join(BINARIES_DIR, 'companions');
  const releaseTag = yield* optionalString('RELEASE_TAG');
  const entries = yield* fs.readDirectory(BINARIES_DIR);
  const binaries = RELEASE_TARGETS.map(({ artifact }) => artifact).filter(artifact =>
    entries.includes(compiledBinaryFileName(artifact))
  );

  if (binaries.length === 0) {
    yield* Console.error('No binaries found in dist/binaries/. Run build:binary:all first.');
    return yield* exitWithFailure;
  }

  // Only the live companions come from `companionsDir`. The legacy placeholders
  // are written straight into each archive and exist nowhere else.
  const liveCompanionRelativePaths =
    yield* collectExpectedRunCompanionAssetRelativePaths(companionsDir);

  for (const relativePath of liveCompanionRelativePaths) {
    const companionPath = path.join(companionsDir, relativePath);

    if (!(yield* fs.exists(companionPath))) {
      yield* Console.error(
        `Missing companion module ${companionPath}. Run build:binary:all before packaging.`
      );
      return yield* exitWithFailure;
    }
  }

  yield* Console.log(`Packaging ${binaries.length} binaries...`);

  for (const binary of binaries) {
    const binaryPath = path.join(BINARIES_DIR, compiledBinaryFileName(binary));
    const zipPath = path.join(BINARIES_DIR, `${binary}.zip`);
    const tarPath = binary.startsWith('composio-windows-')
      ? undefined
      : path.join(BINARIES_DIR, `${binary}.tar.xz`);
    // Create nested directory structure: <artifact>/<binary-name>
    const tempDir = path.join(BINARIES_DIR, `_pkg_${binary}`);
    const nestedDir = path.join(tempDir, binary);

    yield* fs.remove(zipPath, { force: true });
    yield* fs.remove(tempDir, { recursive: true, force: true });
    yield* writeArchiveTree({
      nestedDir,
      binaryPath,
      executableName: archiveExecutableName(binary),
      companionsDir,
      liveCompanionRelativePaths,
      releaseTag,
    });

    yield* run('zip', ['-r', path.resolve(zipPath), binary], { cwd: tempDir });

    if (tarPath) {
      yield* run('tar', ['-cJf', path.resolve(tarPath), binary], { cwd: tempDir });
    }

    yield* fs.remove(tempDir, { recursive: true, force: true });

    for (const archive of tarPath ? [zipPath, tarPath] : [zipPath]) {
      const archiveStat = yield* fs.stat(archive);
      const sizeMiB = (Number(archiveStat.size) / (1024 * 1024)).toFixed(1);

      yield* Console.log(`  ${path.basename(archive)} (${sizeMiB} MiB)`);
    }
  }

  yield* Console.log(`\nPackaged ${binaries.length} targets.`);
});

const command = Command.make('package-binaries', {}, () =>
  packageBinaries.pipe(Effect.provide(scriptLogging()))
).pipe(
  Command.withDescription(
    'Package each binary in dist/binaries into the ZIP and tar.xz release archives.'
  )
);

if (import.meta.main) runCommand(command, { print: 'log' });
