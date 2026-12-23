import type { Scope } from 'effect';
import { Data, Effect, FileSystem, Path, Predicate, Schedule } from 'effect';

export class AtomicReplaceError extends Data.TaggedError('utils/AtomicReplaceError')<{
  readonly targetPath: string;
  readonly message: string;
  readonly cause: unknown;
}> {}

type AtomicReplaceFileOptions<E> = {
  readonly sourcePath: string;
  readonly targetPath: string;
  readonly mode?: number;
  /**
   * Move an in-use Windows executable aside, to this new name, before installing its replacement.
   * The install sweep deletes it once the process using it has exited.
   */
  readonly backupPath?: string;
  /**
   * Checked once the copy is staged, right before the first rename that touches `targetPath`
   * (with `backupPath`, the rename aside, which the rename into place follows at once). When it
   * fails, nothing is renamed and the replacement fails with its error. A writer paused between
   * this check and the rename can still rename after the check would have failed: only a lock
   * heartbeat could close that.
   */
  readonly fence?: Effect.Effect<void, E>;
};

export const atomicReplaceFile = <E = never>({
  sourcePath,
  targetPath,
  mode,
  backupPath,
  fence = Effect.void,
}: AtomicReplaceFileOptions<E>): Effect.Effect<
  void,
  AtomicReplaceError | E,
  FileSystem.FileSystem | Path.Path | Scope.Scope
> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;

    const replaceFailed = (cause: unknown) =>
      new AtomicReplaceError({
        targetPath,
        message: `Failed to replace file at ${targetPath}`,
        cause,
      });

    const { stagedPath, setAside } = yield* Effect.gen(function* () {
      const stagingDirectory = yield* fs.makeTempDirectoryScoped({
        directory: path.dirname(targetPath),
        prefix: '.composio-atomic-replace-',
      });
      const staged = path.join(stagingDirectory, path.basename(targetPath));

      yield* fs.copyFile(sourcePath, staged);

      if (mode !== undefined) {
        yield* fs.chmod(staged, mode);
      }

      return {
        stagedPath: staged,
        setAside: backupPath !== undefined && (yield* fs.exists(targetPath)),
      };
    }).pipe(Effect.mapError(replaceFailed));

    yield* fence;

    if (backupPath === undefined || !setAside) {
      return yield* fs.rename(stagedPath, targetPath).pipe(Effect.mapError(replaceFailed));
    }

    // A loaded Windows executable cannot be overwritten, but it can be renamed. Its old image
    // stays under `backupPath` until the process using it has exited.
    yield* Effect.uninterruptible(
      fs.rename(targetPath, backupPath).pipe(
        // Windows can briefly lock the new executable after a preceding upgrade.
        Effect.retry({
          times: 10,
          schedule: Schedule.spaced('200 millis'),
          while: error => Predicate.isTagged(error.reason, 'Busy'),
        }),
        Effect.andThen(
          fs
            .rename(stagedPath, targetPath)
            .pipe(
              Effect.catch(cause =>
                fs.rename(backupPath, targetPath).pipe(Effect.andThen(Effect.fail(cause)))
              )
            )
        )
      )
    ).pipe(Effect.mapError(replaceFailed));
  });
