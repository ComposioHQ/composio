import { expect } from 'bun:test';
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import * as BunFileSystem from '@effect/platform-bun/BunFileSystem';
import { Effect, FileSystem, Layer } from 'effect';
import * as TestClock from 'effect/testing/TestClock';
import { INSTALL_LOCK_NAME, installLockOwnerFile } from 'src/services/install-lock';

/** Let pending file and network operations finish between ticks of the test clock. */
export const advanceSeconds = (seconds: number) =>
  Effect.forEach(
    Array.from({ length: seconds }),
    () => TestClock.adjust('1 second').pipe(Effect.andThen(Effect.promise(() => Bun.sleep(5)))),
    { discard: true }
  );

/** Another writer, either already active or taking over during a file operation. */
export const otherWriter = (installDir: string) => {
  const lockDir = join(installDir, INSTALL_LOCK_NAME);
  const ownerFile = join(lockDir, installLockOwnerFile('theirs'));

  const currentOwner = () => {
    const owners = readdirSync(lockDir).filter(name => name.startsWith('owner-'));

    expect(owners).toHaveLength(1);
    return join(lockDir, owners[0]);
  };

  const writeOwner = () => writeFileSync(ownerFile, 'token theirs\npid 4242\nhost elsewhere\n');

  const hold = Effect.sync(() => {
    mkdirSync(lockDir);
    writeOwner();
  });
  const takeOver = Effect.sync(() => {
    rmSync(currentOwner());
    writeOwner();
  });

  return { lockDir, ownerFile, currentOwner, hold, takeOver };
};

/** Replace the owner after a real staging copy, before the next rename. */
export const takeOverWhileStaging = (installDir: string, filename?: string) => {
  const { takeOver } = otherWriter(installDir);

  return Layer.effect(
    FileSystem.FileSystem,
    Effect.map(FileSystem.FileSystem, fs =>
      FileSystem.FileSystem.of({
        ...fs,
        copyFile: (from, to) =>
          fs
            .copyFile(from, to)
            .pipe(
              Effect.tap(() =>
                to.includes('.composio-atomic-replace-') &&
                (filename === undefined || basename(to) === filename)
                  ? takeOver
                  : Effect.void
              )
            ),
      })
    )
  ).pipe(Layer.provide(BunFileSystem.layer));
};
