import { advanceSeconds, otherWriter, takeOverWhileStaging } from 'test/__utils__/install-lock';
import * as BunServices from '@effect/platform-bun/BunServices';
import { expect, layer } from '@voila.dev/effect-bun-test';
import * as TestClock from 'effect/testing/TestClock';
import { Clock, Deferred, Effect, Exit, Fiber, FileSystem, Layer, Path, Scope } from 'effect';
import {
  acquireInstallLock,
  fileIdentity,
  INSTALL_LOCK_NAME,
  installLockOwnerFile,
  InstallLockError,
  InstallLockHeld,
  SWAP_JOURNAL_FILENAME,
  type SwapJournal,
} from 'src/services/install-lock';
import { defaultNodeOs, NodeOs } from 'src/services/node-os';

const TestServices = Layer.mergeAll(
  BunServices.layer,
  Layer.succeed(NodeOs, { ...defaultNodeOs({ homedir: '/nonexistent' }), hostname: 'test-host' })
);

const setUp = Effect.gen(function* () {
  // Start above the Unix epoch so we can backdate real files on every platform.
  yield* TestClock.setTime(1_000_000);
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const installDir = yield* fs.makeTempDirectoryScoped({ prefix: 'composio-install-lock-' });
  const { lockDir, ownerFile, hold, currentOwner } = otherWriter(installDir);

  /** Ages the owner file, as if its holder had slept that long since writing it. */
  const age = (ageMs: number) =>
    Effect.gen(function* () {
      const at = new Date((yield* Clock.currentTimeMillis) - ageMs);

      yield* fs.utimes(currentOwner(), at, at);
    });

  /** A lock another process took just now, or `ageMs` ago. */
  const lockedBySomeoneElse = (ageMs?: number, dead = false) =>
    Effect.gen(function* () {
      if (dead) {
        yield* fs.makeDirectory(lockDir);
        yield* fs.writeFileString(ownerFile, 'token theirs\npid 2147483647\nhost test-host\n');
      } else {
        yield* hold;
      }

      if (ageMs !== undefined) yield* age(ageMs);
    });

  const ownerToken = Effect.suspend(() => fs.readFileString(currentOwner())).pipe(
    Effect.map(text => /^token (\S+)$/mu.exec(text)?.[1])
  );

  return { fs, path, installDir, lockDir, ownerFile, lockedBySomeoneElse, age, ownerToken };
});

layer(TestServices)('acquireInstallLock', it => {
  it.effect('lets exactly one of two concurrent writers in', () =>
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
    })
  );

  it.effect('reclaims a 3-minute-old lock after the local process exits', () =>
    Effect.gen(function* () {
      const { fs, installDir, lockedBySomeoneElse, ownerToken } = yield* setUp;

      yield* lockedBySomeoneElse(3 * 60_000, true);
      const lock = yield* acquireInstallLock(installDir);

      expect(yield* ownerToken).toBe(lock.token);
      expect((yield* fs.readDirectory(installDir)).sort()).toEqual([INSTALL_LOCK_NAME]);
    })
  );

  it.effect('keeps a 30-second-old lock even if the local process exited', () =>
    Effect.gen(function* () {
      const { installDir, lockedBySomeoneElse, ownerToken } = yield* setUp;

      yield* lockedBySomeoneElse(30_000, true);
      const error = yield* Effect.flip(acquireInstallLock(installDir));

      expect(error).toBeInstanceOf(InstallLockHeld);
      expect(error.message).toContain('process 2147483647 on test-host');
      expect(yield* ownerToken).toBe('theirs');
    })
  );

  it.effect('leaves an old lock on a different host alone', () =>
    Effect.gen(function* () {
      const { installDir, lockedBySomeoneElse, ownerToken } = yield* setUp;

      yield* lockedBySomeoneElse(3 * 60_000);
      expect(yield* Effect.flip(acquireInstallLock(installDir))).toBeInstanceOf(InstallLockHeld);
      expect(yield* ownerToken).toBe('theirs');
    })
  );

  it.effect('keeps a paused writer in control after the stale threshold', () =>
    Effect.gen(function* () {
      const { installDir, age, ownerToken } = yield* setUp;
      const writer = yield* acquireInstallLock(installDir);

      yield* writer.fence;
      yield* age(3 * 60_000);
      const contender = yield* Effect.exit(acquireInstallLock(installDir));

      expect(Exit.isFailure(contender)).toBe(true);
      expect(yield* ownerToken).toBe(writer.token);
      yield* writer.fence;
    })
  );

  it.effect('recognizes the same machine after a rename and a reused PID', () =>
    Effect.gen(function* () {
      const { fs, installDir, age, ownerToken } = yield* setUp;
      const writer = yield* acquireInstallLock(installDir);
      const file = otherWriter(installDir).currentOwner();
      const claim = (yield* fs.readFileString(file)).replace('host test-host', 'host old-name');

      expect(claim).toMatch(/^machine [a-f0-9]{64}$/mu);
      const reused = claim.replace(/^birth .+$/mu, 'birth ' + '0'.repeat(64));
      const remote = reused.replace(/^machine .+$/mu, 'machine ' + '0'.repeat(64));
      const invalid = claim.replace(/^birth .+$/mu, 'birth corrupt');
      const clone = reused.replace(/^boot .*$/mu, 'boot ' + '0'.repeat(64));
      const deadHere = clone.replace(/^pid .+$/mu, 'pid 2147483647');

      yield* Effect.forEach([claim, remote, invalid, clone, deadHere], live =>
        Effect.gen(function* () {
          yield* fs.writeFileString(file, live);
          yield* age(3 * 60_000);
          expect(yield* Effect.flip(acquireInstallLock(installDir))).toBeInstanceOf(
            InstallLockHeld
          );
          yield* writer.fence;
        })
      );

      const local =
        process.platform === 'win32' ? reused.replace('host old-name', 'host test-host') : reused;

      yield* fs.writeFileString(file, local);
      yield* age(3 * 60_000);
      const next = yield* acquireInstallLock(installDir);

      expect(yield* ownerToken).toBe(next.token);
    })
  );

  it.effect('interrupts a waiting writer without releasing the holder', () =>
    Effect.gen(function* () {
      const { installDir, lockedBySomeoneElse, ownerToken } = yield* setUp;
      const waiting = yield* Deferred.make<void>();

      yield* lockedBySomeoneElse();
      const waiter = yield* Effect.forkChild(
        Effect.scoped(
          acquireInstallLock(installDir, {
            wait: { onWait: () => Deferred.succeed(waiting, undefined).pipe(Effect.asVoid) },
          })
        )
      );

      yield* Deferred.await(waiting);
      yield* Fiber.interrupt(waiter);
      expect(yield* ownerToken).toBe('theirs');
    })
  );

  it.effect('leaves a lock another writer took over when the first one releases', () =>
    Effect.gen(function* () {
      const { fs, installDir, lockDir, ownerToken } = yield* setUp;
      const outer = yield* Scope.make();
      const next = yield* Effect.scoped(
        Effect.gen(function* () {
          yield* acquireInstallLock(installDir);
          yield* fs.remove(lockDir, { recursive: true });

          // Taken in a scope that stays open after the first holder releases.
          return yield* acquireInstallLock(installDir).pipe(Scope.provide(outer));
        })
      );

      expect(yield* ownerToken).toBe(next.token);
      yield* Scope.close(outer, Exit.void);
    })
  );

  it.effect('removes its own lock when the scope closes', () =>
    Effect.gen(function* () {
      const { fs, installDir, lockDir } = yield* setUp;

      yield* Effect.scoped(acquireInstallLock(installDir));
      expect(yield* fs.exists(lockDir)).toBe(false);
      yield* Effect.scoped(acquireInstallLock(installDir));
    })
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

      yield* advanceSeconds(60);
      expect(fiber.pollUnsafe()).toBeUndefined();
      expect(waits).toHaveLength(1);
      yield* advanceSeconds(75);
      const error = yield* Fiber.join(fiber);

      expect(error).toBeInstanceOf(InstallLockHeld);
      expect(error.message).toContain('Another Composio CLI update (process 4242 on elsewhere');
      expect(waits).toEqual([expect.stringContaining('process 4242')]);
    })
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

      yield* advanceSeconds(10);
      yield* fs.remove(lockDir, { recursive: true });
      yield* advanceSeconds(2);
      expect(yield* Fiber.join(fiber)).toEqual(expect.any(String));
    })
  );
});

layer(TestServices)('breaking a stale lock', it => {
  it.effect('cannot unlink a successor that arrives just before stale cleanup', () =>
    Effect.gen(function* () {
      const { fs, path, installDir, lockDir, ownerFile, lockedBySomeoneElse, ownerToken } =
        yield* setUp;

      yield* lockedBySomeoneElse(3 * 60_000, true);
      const racingFs = FileSystem.FileSystem.of({
        ...fs,
        remove: (target, options) =>
          Effect.gen(function* () {
            if (target === ownerFile) {
              yield* fs.remove(lockDir, { recursive: true });
              yield* fs.makeDirectory(lockDir);
              yield* fs.writeFileString(
                path.join(lockDir, installLockOwnerFile('fresh')),
                'token fresh\npid 5151\nhost elsewhere\n'
              );
            }

            return yield* fs.remove(target, options);
          }),
      });
      const error = yield* Effect.flip(
        acquireInstallLock(installDir).pipe(Effect.provideService(FileSystem.FileSystem, racingFs))
      );

      expect(error).toBeInstanceOf(InstallLockHeld);
      expect(yield* ownerToken).toBe('fresh');
      expect(yield* fs.readDirectory(installDir)).toEqual([INSTALL_LOCK_NAME]);
    })
  );

  it.effect('publishes the whole claim at once and cannot overwrite a racing writer', () =>
    Effect.gen(function* () {
      const { fs, installDir, lockDir, ownerToken, lockedBySomeoneElse } = yield* setUp;
      const racingFs = FileSystem.FileSystem.of({
        ...fs,
        rename: (from, to) =>
          Effect.gen(function* () {
            if (to === lockDir) {
              expect(yield* fs.readDirectory(from)).toEqual([expect.stringMatching(/^owner-/)]);
              yield* lockedBySomeoneElse();
            }

            yield* fs.rename(from, to);
          }),
      });
      const error = yield* Effect.flip(
        acquireInstallLock(installDir).pipe(Effect.provideService(FileSystem.FileSystem, racingFs))
      );

      expect(error).toBeInstanceOf(InstallLockHeld);
      expect(yield* ownerToken).toBe('theirs');
      expect(yield* fs.readDirectory(installDir)).toEqual([INSTALL_LOCK_NAME]);
    })
  );

  it.effect('breaks a stale lock that has no owner file', () =>
    Effect.gen(function* () {
      const { fs, installDir, lockDir, ownerToken } = yield* setUp;
      const at = new Date((yield* Clock.currentTimeMillis) - 3 * 60_000);

      yield* fs.makeDirectory(lockDir);
      yield* fs.utimes(lockDir, at, at);
      const lock = yield* acquireInstallLock(installDir);

      expect(yield* ownerToken).toBe(lock.token);
    })
  );
});

layer(TestServices)('a swap journal left in the install', it => {
  /** An install whose swap from `old` stopped after it replaced `helper.mjs` and added `added.mjs`. */
  const leftSwap = () =>
    Effect.gen(function* () {
      const { fs, path, installDir } = yield* setUp;
      const folder = path.join(installDir, '.composio-upgrade-left');
      const executable = path.join(installDir, 'composio');

      const read = (name: string) =>
        fs.readFileString(path.join(installDir, name)).pipe(Effect.orElseSucceed(() => 'absent'));

      yield* fs.writeFileString(executable, 'old-binary');
      yield* fs.writeFileString(path.join(installDir, 'helper.mjs'), 'new-support');
      yield* fs.writeFileString(path.join(installDir, 'added.mjs'), 'new-support');
      yield* fs.makeDirectory(folder);
      yield* fs.writeFileString(path.join(folder, '0'), 'old-support');
      yield* fs.writeFileString(
        path.join(folder, SWAP_JOURNAL_FILENAME),
        JSON.stringify({
          token: 'theirs',
          executable: 'composio',
          executableBefore: yield* fileIdentity(fs, executable),
          entries: [
            { target: 'helper.mjs', backup: '0' },
            { target: 'added.mjs', backup: null },
          ],
        } satisfies SwapJournal)
      );

      return { fs, path, installDir, folder, executable, read };
    });

  it.effect('is undone by the next writer before it gets the lock', () =>
    Effect.gen(function* () {
      const { fs, installDir, folder, read } = yield* leftSwap();

      yield* Effect.scoped(acquireInstallLock(installDir));

      expect(yield* read('helper.mjs')).toBe('old-support');
      expect(yield* read('added.mjs')).toBe('absent');
      expect(yield* read('composio')).toBe('old-binary');
      expect(yield* fs.exists(folder)).toBe(false);
    })
  );

  it.effect('is only cleared once the executable was replaced, since the swap had finished', () =>
    Effect.gen(function* () {
      const { fs, path, installDir, folder, executable, read } = yield* leftSwap();
      const staged = path.join(installDir, 'staged');

      yield* fs.writeFileString(staged, 'new-binary');
      yield* fs.rename(staged, executable);
      yield* Effect.scoped(acquireInstallLock(installDir));

      expect(yield* read('helper.mjs')).toBe('new-support');
      expect(yield* read('added.mjs')).toBe('new-support');
      expect(yield* fs.exists(folder)).toBe(false);
    })
  );

  it.effect('recovers an interrupted Windows install but keeps a completed one', () =>
    Effect.gen(function* () {
      const { fs, path, installDir } = yield* setUp;
      const folder = path.join(installDir, '.composio-upgrade-ABC123');
      const executableAside = 'composio.exe.old-1767225600000-abcdef12';
      const binary = path.join(installDir, 'composio.exe');
      const tag = path.join(installDir, 'release-tag.txt');
      const prepare = Effect.gen(function* () {
        yield* fs.makeDirectory(folder);
        yield* fs.writeFileString(path.join(installDir, executableAside), 'previous executable');
        yield* fs.writeFileString(tag, 'new');
        yield* fs.writeFileString(path.join(folder, '0'), 'previous');
        yield* fs.writeFileString(
          path.join(folder, SWAP_JOURNAL_FILENAME),
          JSON.stringify({
            token: 'install-ps1-123',
            executable: 'composio.exe',
            executableBefore: null,
            executableAside,
            executableMovedFirst: true,
            entries: [{ target: 'release-tag.txt', backup: '0' }],
          } satisfies SwapJournal)
        );
      });

      yield* prepare;
      // A temporarily unreadable backup must not strand the executable or lose the retry.
      const backup = path.join(folder, '0');

      yield* fs.rename(backup, backup + '.busy');
      expect(yield* Effect.flip(acquireInstallLock(installDir))).toBeInstanceOf(InstallLockError);
      expect(yield* fs.readFileString(binary)).toBe('previous executable');
      yield* fs.rename(backup + '.busy', backup);
      yield* Effect.scoped(acquireInstallLock(installDir));
      expect(yield* fs.readFileString(binary)).toBe('previous executable');
      expect(yield* fs.readFileString(tag)).toBe('previous');
      expect(yield* fs.exists(folder)).toBe(false);

      yield* prepare;
      // A retry can finish before it has cleaned up the first install's journal.
      yield* fs.writeFileString(binary, 'new executable');
      yield* Effect.scoped(acquireInstallLock(installDir));
      expect(yield* fs.readFileString(binary)).toBe('new executable');
      expect(yield* fs.readFileString(tag)).toBe('new');
      expect(yield* fs.exists(folder)).toBe(false);
    })
  );

  it.effect('touches nothing outside the install directory', () =>
    Effect.gen(function* () {
      const { fs, path, installDir, folder } = yield* leftSwap();
      const outsideName = `${path.basename(installDir)}-outside.txt`;
      const outside = path.join(path.dirname(installDir), outsideName);

      yield* Effect.acquireRelease(fs.writeFileString(outside, 'theirs'), () =>
        fs.remove(outside, { force: true }).pipe(Effect.ignore)
      );
      yield* fs.writeFileString(
        path.join(folder, SWAP_JOURNAL_FILENAME),
        JSON.stringify({
          token: 'theirs',
          executable: 'composio',
          executableBefore: yield* fileIdentity(fs, path.join(installDir, 'composio')),
          entries: [
            { target: `../${outsideName}`, backup: null },
            { target: 'helper.mjs', backup: '../../escape' },
          ],
        } satisfies SwapJournal)
      );

      const error = yield* Effect.flip(Effect.scoped(acquireInstallLock(installDir)));

      expect(error).toBeInstanceOf(InstallLockError);
      expect(yield* fs.readFileString(outside)).toBe('theirs');
      expect(yield* fs.readFileString(path.join(installDir, 'helper.mjs'))).toBe('new-support');
      expect(yield* fs.exists(folder)).toBe(true);
    })
  );

  it.effect('keeps every writer out, and its journal, until it can be put back', () =>
    Effect.gen(function* () {
      const { fs, path, installDir, folder, read } = yield* leftSwap();
      const backup = path.join(folder, '0');

      // The backup can't be read for now, so helper.mjs can't be put back.
      yield* fs.rename(backup, `${backup}.away`);
      const error = yield* Effect.flip(Effect.scoped(acquireInstallLock(installDir)));

      expect(error).toBeInstanceOf(InstallLockError);
      expect(error.message).toContain(folder);
      expect(yield* read('helper.mjs')).toBe('new-support');
      expect(yield* fs.exists(path.join(folder, SWAP_JOURNAL_FILENAME))).toBe(true);
      // The lock is released for the next writer, which tries again.
      expect(yield* fs.exists(path.join(installDir, INSTALL_LOCK_NAME))).toBe(false);

      yield* fs.rename(`${backup}.away`, backup);
      yield* Effect.scoped(acquireInstallLock(installDir));

      expect(yield* read('helper.mjs')).toBe('old-support');
      expect(yield* fs.exists(folder)).toBe(false);
    })
  );

  it.effect('stops putting files back once another writer takes the lock over', () =>
    Effect.gen(function* () {
      const { fs, path, installDir, folder, read } = yield* leftSwap();
      const { ownerFile } = otherWriter(installDir);
      const error = yield* Effect.flip(
        Effect.scoped(acquireInstallLock(installDir)).pipe(
          Effect.provide(takeOverWhileStaging(installDir))
        )
      );

      expect(error).toBeInstanceOf(InstallLockHeld);
      expect(yield* read('helper.mjs')).toBe('new-support');
      expect(yield* fs.exists(folder)).toBe(true);
      expect(yield* fs.readFileString(ownerFile)).toContain('token theirs');
    })
  );
});
