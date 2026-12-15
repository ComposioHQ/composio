import { Database, SQLiteError } from 'bun:sqlite';
import { Effect, PlatformError, Predicate, Schedule } from 'effect';

// SQLite's writer lock is shared across processes and released by the OS on exit.
// The file holds no credentials. The login itself still lives in JSON or the keyring.
export const withCredentialLock = (path: string) => {
  const lockError = (cause: unknown) =>
    PlatformError.systemError({
      _tag: cause instanceof SQLiteError && cause.code === 'SQLITE_BUSY' ? 'Busy' : 'Unknown',
      module: 'ComposioUserContext',
      method: 'lock',
      pathOrDescriptor: path,
      cause,
    });

  return <A, E, R>(use: Effect.Effect<A, E, R>) =>
    Effect.acquireUseRelease(
      Effect.try({ try: () => new Database(path), catch: lockError }),
      db =>
        Effect.try({
          try: () => db.run('BEGIN IMMEDIATE'),
          catch: lockError,
        }).pipe(
          Effect.retry({
            while: error => Predicate.isTagged(error.reason, 'Busy'),
            schedule: Schedule.spaced('20 millis'),
            times: 250,
          }),
          Effect.andThen(use)
        ),
      db => Effect.sync(() => db.close())
    );
};
