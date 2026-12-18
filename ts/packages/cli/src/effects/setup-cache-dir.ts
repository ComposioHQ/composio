import { Effect, FileSystem, Path } from 'effect';
import * as constants from 'src/constants';
import { APP_CONFIG } from 'src/config';
import { NodeOs } from 'src/services/node-os';

export const resolveCacheDir = Effect.gen(function* () {
  const path = yield* Path.Path;
  const os = yield* NodeOs;

  return (yield* APP_CONFIG.CACHE_DIR) ?? path.join(os.homedir, constants.USER_COMPOSIO_DIR);
});

export const setupCacheDir = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const cacheDir = yield* resolveCacheDir;

  yield* fs.makeDirectory(cacheDir, { recursive: true }).pipe(Effect.catch(() => Effect.void));

  return cacheDir;
});
