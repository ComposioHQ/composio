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
  /** Checked before each rename, including retries and rollback. */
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

    const publish = fs.rename(stagedPath, targetPath).pipe(Effect.mapError(replaceFailed));

    if (backupPath === undefined || !setAside) return yield* Effect.andThen(fence, publish);

    // Windows can briefly lock an executable after an upgrade. Check ownership on each retry.
    const moveAside = Effect.andThen(
      fence,
      fs.rename(targetPath, backupPath).pipe(Effect.mapError(replaceFailed))
    ).pipe(
      Effect.retry({
        times: 10,
        schedule: Schedule.spaced('200 millis'),
        while: error =>
          error instanceof AtomicReplaceError &&
          Predicate.hasProperty(error.cause, 'reason') &&
          Predicate.isTagged(error.cause.reason, 'Busy'),
      })
    );

    const restore = Effect.andThen(
      fence,
      fs.rename(backupPath, targetPath).pipe(Effect.mapError(replaceFailed))
    );

    yield* Effect.uninterruptible(
      moveAside.pipe(
        Effect.andThen(fence),
        Effect.andThen(publish.pipe(Effect.tapError(() => restore)))
      )
    );
  });
