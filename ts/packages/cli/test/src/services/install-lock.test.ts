import * as BunServices from '@effect/platform-bun/BunServices';
import { describe, expect, it } from '@voila.dev/effect-bun-test';
import { Clock, Effect, Exit, Fiber, FileSystem, Layer, Path, Scope } from 'effect';
import * as TestClock from 'effect/testing/TestClock';
import {
  acquireInstallLock,
  INSTALL_LOCK_NAME,
  INSTALL_LOCK_OWNER_FILE,
  InstallLockHeld,
  InstallLockLost,
} from 'src/services/install-lock';
import { defaultNodeOs, NodeOs } from 'src/services/node-os';

const TestServices = Layer.mergeAll(
  BunServices.layer,
  Layer.succeed(NodeOs, { ...defaultNodeOs({ homedir: '/nonexistent' }), hostname: 'test-host' })
);

const setUp = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const installDir = yield* fs.makeTempDirectoryScoped({ prefix: 'composio-install-lock-' });
  const lockDir = path.join(installDir, INSTALL_LOCK_NAME);
  const ownerFile = path.join(lockDir, INSTALL_LOCK_OWNER_FILE);

  /** Ages the owner file, as if its holder had slept that long since writing it. */
  const age = (ageMs: number) =>
    Effect.gen(function* () {
      const at = new Date((yield* Clock.currentTimeMillis) - ageMs);

      yield* fs.utimes(ownerFile, at, at);
    });

  /** A lock another process took just now, or `ageMs` ago. */
  const lockedBySomeoneElse = (ageMs?: number) =>
    Effect.gen(function* () {
      yield* fs.makeDirectory(lockDir);
      yield* fs.writeFileString(ownerFile, 'token theirs\npid 4242\nhost elsewhere\n');
      if (ageMs !== undefined) yield* age(ageMs);
    });

  const ownerToken = fs
    .readFileString(ownerFile)
    .pipe(Effect.map(text => /^token (\S+)$/mu.exec(text)?.[1]));

  return { fs, path, installDir, lockDir, ownerFile, lockedBySomeoneElse, age, ownerToken };
});

/** Moves the test clock a second at a time, letting the lock's file reads finish in between. */
const advance = (seconds: number) =>
  Effect.forEach(
    Array.from({ length: seconds }),
    () =>
      TestClock.adjust('1 second').pipe(
        Effect.andThen(Effect.promise(() => new Promise(resolve => setTimeout(resolve, 5))))
      ),
    { discard: true }
  );

describe('acquireInstallLock', () => {
  it.live('lets exactly one of two concurrent writers in', () =>
    Effect.gen(function* () {
      const { installDir } = yield* setUp;
      const results = yield* Effect.all(
        [Effect.exit(acquireInstallLock(installDir)), Effect.exit(acquireInstallLock(installDir))],
        { concurrency: 'unbounded' }
      );
      const won = results.filter(Exit.isSuccess);
      const held = results.filter(
        exit => Exit.isFailure(exit) && exit.cause.toString().includes('InstallLockHeld')
      );

      expect(won).toHaveLength(1);
      expect(held).toHaveLength(1);
    }).pipe(Effect.scoped, Effect.provide(TestServices))
  );

  it.live('breaks a lock whose owner wrote it 3 minutes ago, and takes it', () =>
    Effect.gen(function* () {
      const { fs, installDir, lockedBySomeoneElse, ownerToken } = yield* setUp;

      yield* lockedBySomeoneElse(3 * 60_000);
      const lock = yield* acquireInstallLock(installDir);

      expect(yield* ownerToken).toBe(lock.token);
      expect((yield* fs.readDirectory(installDir)).sort()).toEqual([INSTALL_LOCK_NAME]);
    }).pipe(Effect.scoped, Effect.provide(TestServices))
  );

  it.live('respects a lock written 30 seconds ago', () =>
    Effect.gen(function* () {
      const { installDir, lockedBySomeoneElse, ownerToken } = yield* setUp;

      yield* lockedBySomeoneElse(30_000);
      const error = yield* Effect.flip(acquireInstallLock(installDir));

      expect(error).toBeInstanceOf(InstallLockHeld);
      expect(error.message).toContain('process 4242 on elsewhere');
      expect(yield* ownerToken).toBe('theirs');
    }).pipe(Effect.scoped, Effect.provide(TestServices))
  );

  it.live('fails the fence of a holder whose lock was broken while it slept', () =>
    Effect.gen(function* () {
      const { installDir, age } = yield* setUp;
      const sleeper = yield* acquireInstallLock(installDir);

      yield* sleeper.fence;
      yield* age(3 * 60_000);
      const next = yield* acquireInstallLock(installDir);

      expect(yield* Effect.flip(sleeper.fence)).toBeInstanceOf(InstallLockLost);
      yield* next.fence;
    }).pipe(Effect.scoped, Effect.provide(TestServices))
  );

  it.live('leaves a lock another writer took over when the first one releases', () =>
    Effect.gen(function* () {
      const { installDir, age, ownerToken } = yield* setUp;
      const outer = yield* Scope.make();
      const next = yield* Effect.scoped(
        Effect.gen(function* () {
          yield* acquireInstallLock(installDir);
          yield* age(3 * 60_000);

          // Taken in a scope that stays open after the first holder releases.
          return yield* acquireInstallLock(installDir).pipe(Scope.provide(outer));
        })
      );

      expect(yield* ownerToken).toBe(next.token);
      yield* Scope.close(outer, Exit.void);
    }).pipe(Effect.scoped, Effect.provide(TestServices))
  );

  it.live('removes its own lock when the scope closes', () =>
    Effect.gen(function* () {
      const { fs, installDir, lockDir } = yield* setUp;

      yield* Effect.scoped(acquireInstallLock(installDir));
      expect(yield* fs.exists(lockDir)).toBe(false);
      yield* Effect.scoped(acquireInstallLock(installDir));
    }).pipe(Effect.scoped, Effect.provide(TestServices))
  );

  it.effect('waits for a live lock, then fails naming the other update after 2 minutes', () =>
    Effect.gen(function* () {
      const { installDir, lockedBySomeoneElse } = yield* setUp;
      const waits: Array<string> = [];

      yield* lockedBySomeoneElse();
      const fiber = yield* Effect.forkChild(
        Effect.scoped(
          acquireInstallLock(installDir, {
            wait: { onWait: holder => Effect.sync(() => waits.push(holder)) },
          })
        ).pipe(Effect.flip)
      );

      yield* advance(60);
      expect(fiber.pollUnsafe()).toBeUndefined();
      expect(waits).toHaveLength(1);
      yield* advance(75);
      const error = yield* Fiber.join(fiber);

      expect(error).toBeInstanceOf(InstallLockHeld);
      expect(error.message).toContain('Another Composio CLI update (process 4242 on elsewhere');
      expect(waits).toEqual([expect.stringContaining('process 4242')]);
    }).pipe(Effect.scoped, Effect.provide(TestServices))
  );

  it.effect('takes the lock once the other writer releases it during the wait', () =>
    Effect.gen(function* () {
      const { fs, installDir, lockDir, lockedBySomeoneElse } = yield* setUp;

      yield* lockedBySomeoneElse();
      const fiber = yield* Effect.forkChild(
        Effect.scoped(
          Effect.map(
            acquireInstallLock(installDir, { wait: { onWait: () => Effect.void } }),
            lock => lock.token
          )
        )
      );

      yield* advance(10);
      yield* fs.remove(lockDir, { recursive: true });
      yield* advance(2);
      expect(yield* Fiber.join(fiber)).toEqual(expect.any(String));
    }).pipe(Effect.scoped, Effect.provide(TestServices))
  );
});
