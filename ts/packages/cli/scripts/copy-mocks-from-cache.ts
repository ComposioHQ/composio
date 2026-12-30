import { Config, Console, Effect, FileSystem, Path } from 'effect';
import { Command } from 'effect/cli';
import { runCommand } from '../../../../scripts/lib/runtime';
import { CACHE_FILES } from '../src/services/composio-clients-cached';
import { setupCacheDir } from '../src/effects/setup-cache-dir';
import { NodeOs } from '../src/services/node-os';
import { scriptLogging } from './_logging';

/**
 * Usage: `bun scripts/copy-mocks-from-cache.ts`.
 *
 * Copies cached mock responses from the cache directory to the specified mocks directory.
 */
export const copyMocksFromCache = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const defaultMocksDir = path.resolve('test', '__mocks__');
  const cacheDir = yield* setupCacheDir;
  const mocksDir = yield* Config.String('COMPOSIO_MOCKS_DIR').pipe(
    Config.withDefault(defaultMocksDir)
  );

  yield* Effect.logDebug(`Copying mocks to ${mocksDir}`);

  for (const [key, cacheFileName] of Object.entries(CACHE_FILES)) {
    const cacheFilePath = path.join(cacheDir, cacheFileName);
    const mocksFilePath = path.join(mocksDir, cacheFileName);

    yield* Effect.logDebug(`Copying ${key} from ${cacheFilePath}`);

    const cacheFileExists = yield* fs.exists(cacheFilePath).pipe(Effect.orElseSucceed(() => false));

    if (!cacheFileExists) {
      yield* Effect.logWarning(`Cache file ${cacheFilePath} does not exist, skipping.`);
      continue;
    }

    yield* fs.copyFile(cacheFilePath, mocksFilePath);
  }

  yield* Console.log('Cached responses successfully copied into mocks folder:', mocksDir);
});

const command = Command.make('copy-mocks-from-cache', {}, () =>
  copyMocksFromCache.pipe(Effect.provide(scriptLogging()), Effect.provide(NodeOs.Default))
).pipe(
  Command.withDescription(
    'Copy the cached API responses into test/__mocks__ (or COMPOSIO_MOCKS_DIR).'
  )
);

if (import.meta.main) runCommand(command, { print: 'log' });
