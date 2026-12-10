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

import process from 'node:process';
import { Config, ConfigProvider, Console, Effect, Logger, Layer, References } from 'effect';
import * as BunServices from '@effect/platform-bun/BunServices';
import * as BunRuntime from '@effect/platform-bun/BunRuntime';
import { teardown } from './_shared';
import { $ } from 'bun';
import { readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  collectExpectedRunCompanionAssetRelativePaths,
  RELEASE_MANIFEST_FILENAME,
} from '../src/services/run-companion-modules';
import {
  archiveCompanionEntries,
  archiveExecutableName,
  buildReleaseManifest,
  compiledBinaryFileName,
  RELEASE_TARGETS,
  serializeReleaseManifest,
} from './_release-artifacts';

const BINARIES_DIR = './dist/binaries';
const COMPANIONS_DIR = path.join(BINARIES_DIR, 'companions');
const RELEASE_TAG = process.env.RELEASE_TAG?.trim();

export function packageBinaries() {
  return Effect.gen(function* () {
    const entries = yield* Effect.tryPromise(() => readdir(BINARIES_DIR));
    const binaries = RELEASE_TARGETS.map(({ artifact }) => artifact).filter(artifact =>
      entries.includes(compiledBinaryFileName(artifact))
    );

    if (binaries.length === 0) {
      yield* Console.error('No binaries found in dist/binaries/. Run build:binary:all first.');
      process.exitCode = 1;
      return;
    }

    // Only the live companions come from `COMPANIONS_DIR`. The legacy placeholders
    // are written straight into each archive and exist nowhere else.
    const liveCompanionRelativePaths =
      yield* collectExpectedRunCompanionAssetRelativePaths(COMPANIONS_DIR);

    for (const relativePath of liveCompanionRelativePaths) {
      const companionPath = path.join(COMPANIONS_DIR, relativePath);
      const exists = yield* Effect.tryPromise(() => Bun.file(companionPath).exists());

      if (!exists) {
        yield* Console.error(
          `Missing companion module ${companionPath}. Run build:binary:all before packaging.`
        );
        process.exitCode = 1;
        return;
      }
    }

    yield* Console.log(`Packaging ${binaries.length} binaries...`);

    // See `archiveCompanionEntries` for why the legacy paths are present but empty.
    const companionEntries = archiveCompanionEntries(liveCompanionRelativePaths);
    const releaseManifest = serializeReleaseManifest(
      buildReleaseManifest(liveCompanionRelativePaths)
    );

    for (const binary of binaries) {
      const binaryPath = path.join(BINARIES_DIR, compiledBinaryFileName(binary));
      const zipPath = path.join(BINARIES_DIR, `${binary}.zip`);
      const tarPath = binary.startsWith('composio-windows-')
        ? undefined
        : path.join(BINARIES_DIR, `${binary}.tar.xz`);
      // Create nested directory structure: <artifact>/<binary-name>
      const tempDir = path.join(BINARIES_DIR, `_pkg_${binary}`);
      const nestedDir = path.join(tempDir, binary);

      yield* Effect.tryPromise(async () => {
        await $`rm -f ${zipPath}`.quiet();
        await $`rm -rf ${tempDir}`.quiet();
        await $`mkdir -p ${nestedDir}`.quiet();
        await $`cp ${binaryPath} ${path.join(nestedDir, archiveExecutableName(binary))}`.quiet();

        for (const { relativePath, kind } of companionEntries) {
          const destinationPath = path.join(nestedDir, relativePath);

          await $`mkdir -p ${path.dirname(destinationPath)}`.quiet();

          if (kind === 'placeholder') {
            await writeFile(destinationPath, '');
            continue;
          }

          await $`cp ${path.join(COMPANIONS_DIR, relativePath)} ${destinationPath}`.quiet();
        }

        await writeFile(path.join(nestedDir, RELEASE_MANIFEST_FILENAME), releaseManifest, 'utf8');

        if (RELEASE_TAG) {
          await writeFile(path.join(nestedDir, 'release-tag.txt'), `${RELEASE_TAG}\n`, 'utf8');
        }

        await $`zip -r ${path.resolve(zipPath)} ${binary}`.cwd(tempDir).quiet();

        if (tarPath) {
          await $`tar -cJf ${path.resolve(tarPath)} ${binary}`.cwd(tempDir).quiet();
        }

        await $`rm -rf ${tempDir}`.quiet();
      });

      for (const archive of tarPath ? [zipPath, tarPath] : [zipPath]) {
        const archiveStat = yield* Effect.tryPromise(() => stat(archive));
        const sizeMiB = (archiveStat.size / (1024 * 1024)).toFixed(1);

        yield* Console.log(`  ${path.basename(archive)} (${sizeMiB} MiB)`);
      }
    }

    yield* Console.log(`\nPackaged ${binaries.length} targets.`);
  });
}

const ConfigLive = Effect.gen(function* () {
  const logLevel = yield* Config.LogLevel('COMPOSIO_LOG_LEVEL').pipe(Config.withDefault('Info'));

  return Layer.succeed(References.MinimumLogLevel, logLevel);
}).pipe(Layer.unwrap, Layer.merge(ConfigProvider.layer(ConfigProvider.fromEnv())));

if (require.main === module) {
  packageBinaries().pipe(
    Effect.provide(ConfigLive),
    Effect.provide(Logger.layer([Logger.consolePretty()])),
    Effect.provide(BunServices.layer),
    Effect.scoped,
    Effect.map(() => ({ message: 'Process completed successfully.' })),
    BunRuntime.runMain({
      teardown,
    })
  );
}
