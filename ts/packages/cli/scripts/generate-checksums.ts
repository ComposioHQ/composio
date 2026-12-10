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
 */

import process from 'node:process';
import { Config, ConfigProvider, Console, Effect, Logger, Layer, References } from 'effect';
import * as BunServices from '@effect/platform-bun/BunServices';
import * as BunRuntime from '@effect/platform-bun/BunRuntime';
import { teardown } from './_teardown';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const BINARIES_DIR = './dist/binaries';

export function generateChecksums() {
  return Effect.gen(function* () {
    const entries = yield* Effect.tryPromise(() => readdir(BINARIES_DIR));
    const archives = entries.filter(entry => /(?:\.zip|\.tar\.xz)$/u.test(entry)).sort();

    if (archives.length === 0) {
      yield* Console.error('No archives found in dist/binaries/. Run build:binary:package first.');
      process.exitCode = 1;
      return;
    }

    yield* Console.log(`Generating checksums for ${archives.length} archives...`);

    const lines: string[] = [];

    for (const archive of archives) {
      const filePath = path.join(BINARIES_DIR, archive);
      const data = yield* Effect.tryPromise(() => readFile(filePath));
      const hashBuffer = yield* Effect.tryPromise(() => crypto.subtle.digest('SHA-256', data));
      const hash = Array.from(new Uint8Array(hashBuffer))
        .map(b => b.toString(16).padStart(2, '0'))
        .join('');

      lines.push(`${hash}  ${archive}`);
      yield* Console.log(`  ${hash}  ${archive}`);
    }

    const checksumsPath = path.join(BINARIES_DIR, 'checksums.txt');

    yield* Effect.tryPromise(() => writeFile(checksumsPath, lines.join('\n') + '\n'));

    yield* Console.log(`\nWritten: ${checksumsPath}`);
  });
}

const ConfigLive = Effect.gen(function* () {
  const logLevel = yield* Config.LogLevel('COMPOSIO_LOG_LEVEL').pipe(Config.withDefault('Info'));

  return Layer.succeed(References.MinimumLogLevel, logLevel);
}).pipe(Layer.unwrap, Layer.merge(ConfigProvider.layer(ConfigProvider.fromEnv())));

if (require.main === module) {
  generateChecksums().pipe(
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
