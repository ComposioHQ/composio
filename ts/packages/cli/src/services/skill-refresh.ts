import { Effect } from 'effect';
import { getDetachedWorkerSpawnArgs, spawnDetached } from './detached-process';
import { launchOncePerInterval } from './interval-claim';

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
  launchOncePerInterval({ name: 'skill-refresh', intervalMs: REFRESH_INTERVAL_MS, launch });
