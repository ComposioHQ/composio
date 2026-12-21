import {
  Clock,
  Data,
  Duration,
  Effect,
  FileSystem,
  Option,
  Path,
  Predicate,
  Schedule,
} from 'effect';
import { ExpectedFailure } from 'src/effects/expected-failure';
import { NodeOs } from './node-os';

/**
 * The lock every writer of an install takes before it changes the install's files: the background
 * updater, `composio upgrade`, companion repair, `install.sh` and `install.ps1`. It is a
 * directory next to the executable, because creating a directory is atomic in sh, PowerShell and
 * Bun alike, and it holds an `owner` file naming its holder. A writer stages everything first and
 * holds the lock only for its renames, so a lock whose owner file is older than `STALE_AFTER` was
 * left by a writer that died, and the next writer breaks it.
 */
export const INSTALL_LOCK_NAME = '.composio-update.lock';
export const INSTALL_LOCK_OWNER_FILE = 'owner';

export const STALE_AFTER = Duration.minutes(2);

/** How long `composio upgrade` and companion repair wait for another writer. */
export const LOCK_WAIT = Duration.minutes(2);

const RETRY_EVERY = Duration.millis(500);

/** Another writer holds the lock. */
export class InstallLockHeld extends Data.TaggedError('services/InstallLockHeld')<{
  readonly installDir: string;
  /** Who holds it, as its owner file says. */
  readonly holder: string;
  readonly message: string;
}> {
  get [ExpectedFailure]() {
    return true;
  }
}

/** The lock could not be created or read, as in a read-only directory. */
export class InstallLockError extends Data.TaggedError('services/InstallLockError')<{
  readonly message: string;
  readonly cause?: unknown;
}> {}

/** Another writer took the lock over: this one must not rename anything more. */
export class InstallLockLost extends Data.TaggedError('services/InstallLockLost')<{
  readonly message: string;
}> {}

export interface InstallLock {
  readonly installDir: string;
  readonly token: string;
  /**
   * Fails when this writer no longer owns the lock, as after it slept long enough for another
   * writer to break it. Checked before every rename; a writer that fails it stops without
   * rolling back, because the install belongs to the new holder.
   */
  readonly fence: Effect.Effect<void, InstallLockLost>;
}

interface LockOwner {
  readonly token: string | undefined;
  readonly description: string;
}

/** Reads the `key value` lines `install.sh`, `install.ps1` and the CLI write alike. */
const parseOwner = (text: string): LockOwner => {
  const fields = new Map(
    text
      .split(/\r?\n/u)
      .map(line => line.trim())
      .filter(line => line.length > 0)
      .map(line => {
        const space = line.indexOf(' ');

        return space === -1
          ? ([line, ''] as const)
          : ([line.slice(0, space), line.slice(space + 1)] as const);
      })
  );
  const pid = fields.get('pid') ?? 'unknown';
  const host = fields.get('host') ?? 'unknown host';
  const startedAt = fields.get('started_at') ?? 'an unknown time';

  return {
    token: fields.get('token'),
    description: `process ${pid} on ${host}, started at ${startedAt}`,
  };
};

const ownerText = (token: string, host: string, startedAt: Date) =>
  [
    `token ${token}`,
    `pid ${process.pid}`,
    `host ${host}`,
    `started_at ${startedAt.toISOString()}`,
  ].join('\n') + '\n';

const lockPaths = (path: Path.Path, installDir: string) => {
  const directory = path.join(installDir, INSTALL_LOCK_NAME);

  return { directory, owner: path.join(directory, INSTALL_LOCK_OWNER_FILE) };
};

const isAlreadyExists = (error: unknown) =>
  Predicate.hasProperty(error, 'reason') && Predicate.isTagged(error.reason, 'AlreadyExists');

const readOwner = (fs: FileSystem.FileSystem, ownerPath: string) =>
  fs.readFileString(ownerPath).pipe(Effect.map(parseOwner), Effect.option);

const tryAcquire = (
  installDir: string,
  breakStale: boolean
): Effect.Effect<
  InstallLock,
  InstallLockHeld | InstallLockError,
  FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const hostname = Option.flatMapNullishOr(
      yield* Effect.serviceOption(NodeOs),
      os => os.hostname
    );
    const paths = lockPaths(path, installDir);
    const created = yield* fs.makeDirectory(paths.directory).pipe(Effect.result);

    if (created._tag === 'Success') {
      const token = crypto.randomUUID();
      const now = new Date(yield* Clock.currentTimeMillis);

      const host = Option.getOrElse(hostname, () => 'unknown host');

      yield* fs
        .writeFileString(paths.owner, ownerText(token, host, now))
        .pipe(
          Effect.catch(cause =>
            fs
              .remove(paths.directory, { recursive: true, force: true })
              .pipe(
                Effect.ignore,
                Effect.andThen(
                  new InstallLockError({
                    message: `Couldn't lock ${installDir} for the update.`,
                    cause,
                  })
                )
              )
          )
        );

      return {
        installDir,
        token,
        fence: Effect.gen(function* () {
          const owner = yield* readOwner(fs, paths.owner);

          if (Option.isSome(owner) && owner.value.token === token) return;

          return yield* new InstallLockLost({
            message: `Another composio update took over ${installDir}; this one stopped without changing anything more.`,
          });
        }),
      };
    }

    if (!isAlreadyExists(created.failure)) {
      return yield* new InstallLockError({
        message: `Couldn't lock ${installDir} for the update.`,
        cause: created.failure,
      });
    }

    const owner = yield* readOwner(fs, paths.owner);
    // A holder that has created the directory but not yet its owner file is as old as the directory.
    const info = yield* fs
      .stat(Option.isSome(owner) ? paths.owner : paths.directory)
      .pipe(Effect.option);
    const now = yield* Clock.currentTimeMillis;
    const modifiedAt = Option.flatMap(info, stat => stat.mtime);
    const stale = Option.match(modifiedAt, {
      // Gone since the directory was found: its holder just released it.
      onNone: () => true,
      onSome: date => now - date.getTime() > Duration.toMillis(STALE_AFTER),
    });

    if (stale && breakStale) {
      // Renamed before it is removed, so a writer that takes the lock meanwhile never loses it.
      const aside = path.join(installDir, `${INSTALL_LOCK_NAME}.stale-${crypto.randomUUID()}`);

      if (Option.isSome(info)) {
        yield* Effect.logDebug(`Breaking the stale update lock in ${installDir}`);
        yield* fs
          .rename(paths.directory, aside)
          .pipe(Effect.andThen(fs.remove(aside, { recursive: true, force: true })), Effect.ignore);
      }

      return yield* tryAcquire(installDir, false);
    }

    const holder = Option.match(owner, {
      onNone: () => 'a process that is starting',
      onSome: ({ description }) => description,
    });

    return yield* new InstallLockHeld({
      installDir,
      holder,
      message: `Another composio update (${holder}) is changing ${installDir}. Try again once it finishes.`,
    });
  });

/** Removes the lock if this writer still owns it; a lock another writer took over stays. */
const releaseLock = (lock: InstallLock) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const paths = lockPaths(path, lock.installDir);
    const owner = yield* readOwner(fs, paths.owner);

    if (Option.isNone(owner) || owner.value.token !== lock.token) {
      return yield* Effect.logDebug(`The update lock in ${lock.installDir} has another owner now`);
    }

    yield* fs.remove(paths.directory, { recursive: true, force: true });
  }).pipe(Effect.ignore);

export interface AcquireOptions {
  /**
   * Wait up to `LOCK_WAIT` for another writer, calling `onWait` once when one holds the lock.
   * Without it, a held lock fails at once.
   */
  readonly wait?: { readonly onWait: (holder: string) => Effect.Effect<void> };
}

/**
 * Takes the install lock for the rest of the scope. A lock left by a writer that died is broken;
 * a live one fails with `InstallLockHeld`, at once or after waiting.
 */
export const acquireInstallLock = (installDir: string, options: AcquireOptions = {}) =>
  Effect.acquireRelease(
    Effect.gen(function* () {
      const attempt = tryAcquire(installDir, true);
      const { wait } = options;

      if (wait === undefined) return yield* attempt;

      let notified = false;

      return yield* attempt.pipe(
        Effect.tapError(error => {
          if (error._tag !== 'services/InstallLockHeld' || notified) return Effect.void;

          notified = true;
          return wait.onWait(error.holder);
        }),
        Effect.retry({
          while: error => error._tag === 'services/InstallLockHeld',
          schedule: Schedule.spaced(RETRY_EVERY).pipe(Schedule.upTo({ duration: LOCK_WAIT })),
        })
      );
    }),
    releaseLock
  );
