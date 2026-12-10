import { Clock, Effect, FileSystem, Path } from 'effect';
import { getDetachedWorkerSpawnArgs, spawnDetached } from './detached-process';
import { NodeOs } from './node-os';

export const SKILL_REFRESH_WORKER_FLAG = '--internal-skill-refresh-worker';
const REFRESH_INTERVAL_MS = 6 * 60 * 60 * 1000;
const REFRESH_COMMANDS = new Set(['execute', 'proxy', 'run']);

export const isSkillRefreshInvocation = (path: ReadonlyArray<string>): boolean =>
  path.length === 1 && path.some(command => REFRESH_COMMANDS.has(command));

const launchSkillRefresh = Effect.gen(function* () {
  const { command, args } = yield* getDetachedWorkerSpawnArgs(SKILL_REFRESH_WORKER_FLAG);

  yield* spawnDetached(command, args);
});

/** Claim one refresh attempt per interval across processes sharing a home directory. */
export const queueSkillRefresh = (launch = launchSkillRefresh) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const { homedir } = yield* NodeOs;
    const now = yield* Clock.currentTimeMillis;
    const slot = Math.floor(now / REFRESH_INTERVAL_MS);
    const directory = path.join(homedir, '.composio', 'skill-refresh');
    const stampPath = path.join(directory, `${slot}.stamp`);

    if (yield* fs.exists(stampPath)) return;

    yield* fs.makeDirectory(directory, { recursive: true });

    const claimed = yield* Effect.scoped(fs.open(stampPath, { flag: 'wx' })).pipe(
      Effect.as(true),
      Effect.orElseSucceed(() => false)
    );

    if (!claimed) return;

    yield* launch.pipe(
      Effect.catch(() => fs.remove(stampPath, { force: true }).pipe(Effect.ignore))
    );

    const stamps = yield* fs.readDirectory(directory);

    yield* Effect.forEach(
      stamps.filter(name => /^\d+\.stamp$/u.test(name) && Number(name.split('.')[0]) < slot - 1),
      name => fs.remove(path.join(directory, name), { force: true }).pipe(Effect.ignore),
      { discard: true }
    );
  }).pipe(Effect.ignore);
