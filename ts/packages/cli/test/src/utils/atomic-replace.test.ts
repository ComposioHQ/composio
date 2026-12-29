import * as BunFileSystem from '@effect/platform-bun/BunFileSystem';
import * as BunPath from '@effect/platform-bun/BunPath';
import { describe, expect, layer } from '@voila.dev/effect-bun-test';
import { Clock, Effect, Fiber, FileSystem, Layer, Option, Path, PlatformError } from 'effect';
import { TestClock } from 'effect/testing';
import { AtomicReplaceError, atomicReplaceFile } from 'src/utils/atomic-replace';

const TestPlatform = Layer.mergeAll(BunFileSystem.layer, BunPath.layer);

describe('atomic replace', () => {
  layer(TestPlatform)(it => {
    it.effect('replaces an existing file without modifying its open inode', () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const directory = yield* fs.makeTempDirectoryScoped();
        const sourcePath = path.join(directory, 'source');
        const targetPath = path.join(directory, 'target');

        yield* fs.writeFileString(sourcePath, 'new contents');
        yield* fs.writeFileString(targetPath, 'old contents');

        const before = yield* fs.stat(targetPath);
        const oldTarget = yield* fs.open(targetPath);

        yield* Effect.scoped(atomicReplaceFile({ sourcePath, targetPath }));
        const after = yield* fs.stat(targetPath);
        const openContents = yield* oldTarget.readAlloc('old contents'.length);

        expect(yield* fs.readFileString(targetPath)).toBe('new contents');
        expect(after.dev).toBe(before.dev);
        expect(Option.getOrThrow(after.ino)).not.toBe(Option.getOrThrow(before.ino));
        expect(new TextDecoder().decode(Option.getOrThrow(openContents))).toBe('old contents');
        expect((yield* fs.readDirectory(directory)).sort()).toEqual(['source', 'target']);
      })
    );

    it.effect('creates an executable target when mode is provided', () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const directory = yield* fs.makeTempDirectoryScoped();
        const sourcePath = path.join(directory, 'source');
        const targetPath = path.join(directory, 'target');

        yield* fs.writeFileString(sourcePath, 'binary');

        yield* Effect.scoped(atomicReplaceFile({ sourcePath, targetPath, mode: 0o755 }));

        expect(yield* fs.readFileString(targetPath)).toBe('binary');
        expect((yield* fs.stat(targetPath)).mode & 0o777).toBe(0o755);
        expect((yield* fs.readDirectory(directory)).sort()).toEqual(['source', 'target']);
      })
    );

    it.effect('keeps the old executable beside the new one under the backup name', () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const directory = yield* fs.makeTempDirectoryScoped();
        const sourcePath = path.join(directory, 'source');
        const targetPath = path.join(directory, 'composio.exe');
        const backupPath = `${targetPath}.old`;

        yield* fs.writeFileString(sourcePath, 'new binary');
        yield* fs.writeFileString(targetPath, 'old binary');

        yield* Effect.scoped(atomicReplaceFile({ sourcePath, targetPath, backupPath }));

        expect(yield* fs.readFileString(targetPath)).toBe('new binary');
        expect(yield* fs.readFileString(backupPath)).toBe('old binary');
        expect((yield* fs.readDirectory(directory)).sort()).toEqual([
          'composio.exe',
          'composio.exe.old',
          'source',
        ]);
      })
    );

    it.effect.each([
      {
        name: 'waits for a briefly busy executable before replacing it',
        reason: 'Busy',
        failures: 2,
        attempts: 3,
      },
      {
        name: 'fails after bounded retries when an executable stays busy',
        reason: 'Busy',
        failures: Infinity,
        attempts: 11,
      },
      {
        name: 'does not retry a permission failure when moving an executable',
        reason: 'PermissionDenied',
        failures: Infinity,
        attempts: 1,
      },
    ] as const)('$name', scenario =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const directory = yield* fs.makeTempDirectoryScoped();
        const sourcePath = path.join(directory, 'source');
        const targetPath = path.join(directory, 'composio.exe');
        const backupPath = `${targetPath}.old`;

        yield* fs.writeFileString(sourcePath, 'new binary');
        yield* fs.writeFileString(targetPath, 'old binary');
        const lockedError = PlatformError.systemError({
          _tag: scenario.reason,
          module: 'FileSystem',
          method: 'rename',
          pathOrDescriptor: targetPath,
        });
        const attemptTimes: number[] = [];
        const lockedFs = FileSystem.make({
          ...fs,
          rename: (from, to) =>
            Effect.gen(function* () {
              if (from === targetPath && to === backupPath) {
                attemptTimes.push(yield* Clock.currentTimeMillis);

                if (attemptTimes.length <= scenario.failures) {
                  return yield* Effect.fail(lockedError);
                }
              }

              return yield* fs.rename(from, to);
            }),
        });
        const fiber = yield* Effect.scoped(
          atomicReplaceFile({ sourcePath, targetPath, backupPath })
        ).pipe(
          Effect.provideService(FileSystem.FileSystem, lockedFs),
          Effect.result,
          Effect.forkChild
        );
        // Filesystem operations use the host event loop. Keep advancing the
        // clock until they finish and the retry schedule has run.
        const driveClock = TestClock.adjust('3 seconds').pipe(
          Effect.andThen(TestClock.withLive(Effect.sleep('1 millis'))),
          Effect.forever
        );
        const result = yield* Effect.raceFirst(Fiber.join(fiber), driveClock);

        expect(attemptTimes).toHaveLength(scenario.attempts);
        const firstAttempt = attemptTimes[0];

        expect(attemptTimes.map(time => time - firstAttempt)).toEqual(
          Array.from({ length: scenario.attempts }, (_, index) => index * 200)
        );

        if (scenario.failures === 2) {
          expect(yield* fs.readFileString(targetPath)).toBe('new binary');
          expect(yield* fs.readFileString(backupPath)).toBe('old binary');
        } else {
          const error = yield* Effect.flip(Effect.fromResult(result));

          expect(error).toBeInstanceOf(AtomicReplaceError);
          expect(error.cause).toBe(lockedError);
          expect(yield* fs.readFileString(targetPath)).toBe('old binary');
          expect(yield* fs.exists(backupPath)).toBe(false);
        }

        expect((yield* fs.readDirectory(directory)).sort()).toEqual(
          scenario.failures === 2
            ? ['composio.exe', 'composio.exe.old', 'source']
            : ['composio.exe', 'source']
        );
      })
    );

    it.effect('restores the old executable when placing its staged replacement fails', () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const directory = yield* fs.makeTempDirectoryScoped();
        const sourcePath = path.join(directory, 'source');
        const targetPath = path.join(directory, 'composio.exe');
        const backupPath = `${targetPath}.old`;

        yield* fs.writeFileString(sourcePath, 'new binary');
        yield* fs.writeFileString(targetPath, 'old binary');
        const failingFs = FileSystem.make({
          ...fs,
          rename: (from, to) => {
            return from.includes('.composio-atomic-replace-') && to === targetPath
              ? fs.rename(path.join(directory, 'missing'), to)
              : fs.rename(from, to);
          },
        });
        const error = yield* Effect.flip(
          Effect.scoped(atomicReplaceFile({ sourcePath, targetPath, backupPath })).pipe(
            Effect.provideService(FileSystem.FileSystem, failingFs)
          )
        );

        expect(error).toBeInstanceOf(AtomicReplaceError);
        expect(yield* fs.readFileString(targetPath)).toBe('old binary');
        expect(yield* fs.exists(backupPath)).toBe(false);
      })
    );

    it.effect.each([
      { name: 'a file', backup: false },
      { name: 'a Windows executable', backup: true },
    ])('checks the fence once $name is staged, and renames nothing when it fails', ({ backup }) =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const directory = yield* fs.makeTempDirectoryScoped();
        const sourcePath = path.join(directory, 'source');
        const targetPath = path.join(directory, 'composio.exe');
        const staged: Array<ReadonlyArray<string>> = [];

        yield* fs.writeFileString(sourcePath, 'new binary');
        yield* fs.writeFileString(targetPath, 'old binary');

        const fence = Effect.gen(function* () {
          const staging = (yield* Effect.orDie(fs.readDirectory(directory))).filter(name =>
            name.startsWith('.composio-atomic-replace-')
          );

          staged.push(
            yield* Effect.orDie(
              Effect.forEach(staging, name =>
                fs.readFileString(path.join(directory, name, 'composio.exe'))
              )
            )
          );

          return yield* Effect.fail('lock lost' as const);
        });
        const error = yield* Effect.flip(
          Effect.scoped(
            atomicReplaceFile({
              sourcePath,
              targetPath,
              backupPath: backup ? `${targetPath}.old` : undefined,
              fence,
            })
          )
        );

        expect(error).toBe('lock lost');
        expect(staged).toEqual([['new binary']]);
        expect(yield* fs.readFileString(targetPath)).toBe('old binary');
        expect((yield* fs.readDirectory(directory)).sort()).toEqual(['composio.exe', 'source']);
      })
    );

    it.effect('leaves the backup for recovery if ownership changes between Windows renames', () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const directory = yield* fs.makeTempDirectoryScoped();
        const sourcePath = path.join(directory, 'source');
        const targetPath = path.join(directory, 'composio.exe');
        const backupPath = `${targetPath}.old`;

        yield* fs.writeFileString(sourcePath, 'new binary');
        yield* fs.writeFileString(targetPath, 'old binary');
        let checks = 0;
        const fence = Effect.gen(function* () {
          checks++;

          if (!(yield* Effect.orDie(fs.exists(backupPath)))) return;

          yield* Effect.orDie(fs.writeFileString(targetPath, 'successor'));
          return yield* Effect.fail('lock lost');
        });
        const error = yield* Effect.flip(
          Effect.scoped(atomicReplaceFile({ sourcePath, targetPath, backupPath, fence }))
        );

        expect(error).toBe('lock lost');
        expect(checks).toBe(2);
        expect(yield* fs.readFileString(targetPath)).toBe('successor');
        expect(yield* fs.readFileString(backupPath)).toBe('old binary');
      })
    );

    it.effect('preserves the target and cleans staging when the source is missing', () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const directory = yield* fs.makeTempDirectoryScoped();
        const sourcePath = path.join(directory, 'missing');
        const targetPath = path.join(directory, 'target');

        yield* fs.writeFileString(targetPath, 'old contents');

        const error = yield* Effect.flip(
          Effect.scoped(atomicReplaceFile({ sourcePath, targetPath }))
        );

        expect(error).toBeInstanceOf(AtomicReplaceError);
        expect(error.targetPath).toBe(targetPath);
        expect(error.cause).toBeDefined();
        expect(yield* fs.readFileString(targetPath)).toBe('old contents');
        expect(yield* fs.readDirectory(directory)).toEqual(['target']);
      })
    );
  });
});
