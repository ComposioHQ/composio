import { Clock, Effect, FileSystem, Path } from 'effect';
import type { DetachedProcessSpawnError } from './detached-process';
import { NodeOs } from './node-os';

/**
 * Runs `launch` at most once per interval across processes sharing a home directory: the first
 * process to create this interval's stamp under `~/.composio/<name>/` wins. A failed launch
 * gives the claim back, so the next command retries. Never fails.
 */
export const launchOncePerInterval = <R>({
  name,
  intervalMs,
  launch,
}: {
  readonly name: string;
  readonly intervalMs: number;
  readonly launch: Effect.Effect<void, DetachedProcessSpawnError, R>;
}) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const { homedir } = yield* NodeOs;
    const now = yield* Clock.currentTimeMillis;
    const slot = Math.floor(now / intervalMs);
    const directory = path.join(homedir, '.composio', name);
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
      stamps.filter(stamp => /^\d+\.stamp$/u.test(stamp) && Number(stamp.split('.')[0]) < slot - 1),
      stamp => fs.remove(path.join(directory, stamp), { force: true }).pipe(Effect.ignore),
      { discard: true }
    );
  }).pipe(Effect.ignore);
