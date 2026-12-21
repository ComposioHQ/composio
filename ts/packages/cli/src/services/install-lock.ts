import {
  Clock,
  Data,
  Duration,
  Effect,
  FileSystem,
  Option,
  Path,
  Predicate,
  Result,
  Schedule,
  Schema,
} from 'effect';
import type { PlatformError } from 'effect/PlatformError';
import { ExpectedFailure } from 'src/effects/expected-failure';
import { atomicReplaceFile, type AtomicReplaceError } from 'src/utils/atomic-replace';
import { isAlreadyExists } from 'src/utils/atomic-write';
import { NodeOs } from './node-os';

/**
 * The lock every writer of an install takes before it changes the install's files: the background
 * updater, `composio upgrade`, companion repair, `install.sh` and `install.ps1`. It is a
 * directory next to the executable, because creating a directory is atomic in sh, PowerShell and
 * Bun alike, and it holds an `owner` file naming its holder. A writer stages everything first and
 * holds the lock only for its renames, so a lock whose owner file is older than `STALE_AFTER` was
 * left by a writer that died, and the next writer breaks it.
 *
 * Breaking a stale lock, the same in every writer:
 *
 * 1. Read the token from the lock's `owner` file (empty when there is no owner file) and judge
 *    the lock stale: its `owner` file, or the directory itself while it has none, is older than
 *    `STALE_AFTER`.
 * 2. Rename the lock directory to a new name of its own, `.composio-update.lock.stale-<unique>`.
 * 3. Read the token from the renamed directory's `owner` file the same way. When it equals the
 *    token read in step 1 and the renamed directory is still stale by the rule of step 1, it is
 *    the lock that was judged stale: delete it and take the lock by creating the directory again.
 * 4. Otherwise another writer broke the stale lock and took a fresh one between steps 1 and 2.
 *    Give it back: when nothing is at the lock path, rename the directory back there; then delete
 *    the renamed directory if it is still there. Do not take the lock in this attempt: treat it as
 *    held. Should the fresh holder have lost its lock all the same, it stops at its next fence.
 *
 * A writer that takes the lock first finishes what a writer that lost it left half done: the
 * CLI's swap keeps a journal (`SWAP_JOURNAL_FILENAME`) of what it replaced, and every CLI writer
 * restores a journal left under another token before it does its own work.
 */
export const INSTALL_LOCK_NAME = '.composio-update.lock';
export const INSTALL_LOCK_OWNER_FILE = 'owner';

export const STALE_AFTER = Duration.minutes(2);

export const LOCK_WAIT = Duration.minutes(2);

const RETRY_EVERY = Duration.millis(500);

export class InstallLockHeld extends Data.TaggedError('services/InstallLockHeld')<{
  readonly installDir: string;
  readonly holder: string;
  readonly message: string;
}> {
  get [ExpectedFailure]() {
    return true;
  }
}

const isLockHeld = Predicate.isTagged('services/InstallLockHeld');

const isNotFound = (error: unknown) =>
  Predicate.hasProperty(error, 'reason') && Predicate.isTagged(error.reason, 'NotFound');

export class InstallLockError extends Data.TaggedError('services/InstallLockError')<{
  readonly message: string;
  readonly cause?: unknown;
}> {}

export class InstallLockLost extends Data.TaggedError('services/InstallLockLost')<{
  readonly message: string;
}> {}

export interface InstallLock {
  readonly installDir: string;
  readonly token: string;
  /**
   * Fails when this writer no longer owns the lock, as after it slept long enough for another
   * writer to break it. Checked before every rename; a writer that fails it stops without
   * rolling back, because the install belongs to the new holder, which restores the swap's
   * journal before its own work.
   */
  readonly fence: Effect.Effect<void, InstallLockLost>;
}

interface LockOwner {
  readonly token: string | undefined;
  readonly description: string;
}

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

const readOwner = (fs: FileSystem.FileSystem, ownerPath: string) =>
  fs.readFileString(ownerPath).pipe(Effect.map(parseOwner), Effect.option);

const tokenOf = (owner: Option.Option<LockOwner>) =>
  Option.getOrElse(
    Option.flatMapNullishOr(owner, ({ token }) => token),
    () => ''
  );

/** Whether the lock directory at `directory` is older than `STALE_AFTER`, by its owner file. */
const isStale = (fs: FileSystem.FileSystem, path: Path.Path, directory: string) =>
  Effect.gen(function* () {
    const ownerPath = path.join(directory, INSTALL_LOCK_OWNER_FILE);
    const stamped = (yield* fs.exists(ownerPath).pipe(Effect.orElseSucceed(() => false)))
      ? ownerPath
      : directory;
    const info = yield* fs.stat(stamped).pipe(Effect.option);
    const now = yield* Clock.currentTimeMillis;

    return Option.exists(
      Option.flatMap(info, stat => stat.mtime),
      date => now - date.getTime() > Duration.toMillis(STALE_AFTER)
    );
  });

/**
 * Steps 2 to 4 of breaking a stale lock (see the top of this file). True when the stale lock was
 * removed and the caller may take the lock; false when another writer holds it now.
 */
const breakStaleLock = (installDir: string, staleToken: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const paths = lockPaths(path, installDir);
    const aside = path.join(installDir, `${INSTALL_LOCK_NAME}.stale-${crypto.randomUUID()}`);
    const renamed = yield* fs.rename(paths.directory, aside).pipe(Effect.result);

    // Gone already: its holder released it, or another writer broke it first.
    if (Result.isFailure(renamed)) return true;

    const asideToken = tokenOf(yield* readOwner(fs, path.join(aside, INSTALL_LOCK_OWNER_FILE)));

    if (asideToken === staleToken && (yield* isStale(fs, path, aside))) {
      yield* fs.remove(aside, { recursive: true, force: true }).pipe(Effect.ignore);
      return true;
    }

    yield* Effect.logDebug(
      `Another writer took the update lock in ${installDir} before it was broken; giving it back`
    );

    if (!(yield* fs.exists(paths.directory).pipe(Effect.orElseSucceed(() => true)))) {
      yield* fs.rename(aside, paths.directory).pipe(Effect.ignore);
    }

    yield* fs.remove(aside, { recursive: true, force: true }).pipe(Effect.ignore);
    return false;
  });

const heldBy = (installDir: string, owner: Option.Option<LockOwner>) => {
  const holder = Option.match(owner, {
    onNone: () => 'a process that is starting',
    onSome: ({ description }) => description,
  });

  return new InstallLockHeld({
    installDir,
    holder,
    message: `Another Composio CLI update (${holder}) is changing ${installDir}. Try again once it finishes.`,
  });
};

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
    const host = Option.getOrElse(
      Option.flatMapNullishOr(yield* Effect.serviceOption(NodeOs), os => os.hostname),
      () => 'unknown host'
    );
    const paths = lockPaths(path, installDir);
    const created = yield* fs.makeDirectory(paths.directory).pipe(Effect.result);

    if (Result.isSuccess(created)) {
      const token = crypto.randomUUID();
      const now = new Date(yield* Clock.currentTimeMillis);
      // Created, never replaced: a writer that paused here past `STALE_AFTER` may find that
      // another broke this ownerless lock and wrote its own owner file, and that lock is theirs.
      // On any failure the directory stays, since it may be another writer's by now; left
      // without an owner, it goes stale and the next writer breaks it.
      const written = yield* fs
        .writeFileString(paths.owner, ownerText(token, host, now), { flag: 'wx' })
        .pipe(Effect.result);

      if (Result.isFailure(written)) {
        // The owner file exists, or the directory is gone: another writer broke this lock.
        if (isAlreadyExists(written.failure) || isNotFound(written.failure)) {
          return yield* heldBy(installDir, yield* readOwner(fs, paths.owner));
        }

        return yield* new InstallLockError({
          message: `Couldn't lock ${installDir} for the update.`,
          cause: written.failure,
        });
      }

      return {
        installDir,
        token,
        fence: Effect.gen(function* () {
          const owner = yield* readOwner(fs, paths.owner);

          if (Option.isSome(owner) && owner.value.token === token) return;

          return yield* new InstallLockLost({
            message: `Another Composio CLI update took over ${installDir}; this one stopped without changing anything more.`,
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
      if (Option.isNone(info)) return yield* tryAcquire(installDir, false);

      yield* Effect.logDebug(`Breaking the stale update lock in ${installDir}`);

      if (yield* breakStaleLock(installDir, tokenOf(owner))) {
        return yield* tryAcquire(installDir, false);
      }
    }

    if (stale) return yield* heldBy(installDir, yield* readOwner(fs, paths.owner));

    return yield* heldBy(installDir, owner);
  });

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

/**
 * Sits in the swap's `.composio-upgrade-*` backup folder in the install directory while a swap
 * runs. It names the lock token of the swap, the executable as it was before the swap, every
 * install file the swap is about to replace, with its backup in the same folder (null when the
 * file did not exist), and, on Windows, the name the running executable is about to be set aside
 * under. Paths are relative to the install directory.
 */
export const SWAP_JOURNAL_FILENAME = '.composio-swap-journal.json';

const SWAP_FOLDER_PREFIX = '.composio-upgrade-';

const FileIdentity = Schema.Struct({
  size: Schema.Number,
  mtimeMs: Schema.NullOr(Schema.Number),
  ino: Schema.NullOr(Schema.Number),
});
export type FileIdentity = typeof FileIdentity.Type;

export const SwapJournal = Schema.Struct({
  token: Schema.String,
  executable: Schema.String,
  executableBefore: Schema.NullOr(FileIdentity),
  entries: Schema.Array(
    Schema.Struct({ target: Schema.String, backup: Schema.NullOr(Schema.String) })
  ),
  executableAside: Schema.optional(Schema.String),
});
export type SwapJournal = typeof SwapJournal.Type;

const decodeSwapJournal = Schema.decodeUnknownEffect(Schema.fromJsonString(SwapJournal));

/** Size, modification time and inode: a rename of another file into place changes them. */
export const fileIdentity = (fs: FileSystem.FileSystem, target: string) =>
  fs.stat(target).pipe(
    Effect.map((info): FileIdentity => ({
      size: Number(info.size),
      mtimeMs: Option.getOrNull(Option.map(info.mtime, date => date.getTime())),
      ino: Option.getOrNull(Option.map(info.ino, Number)),
    }))
  );

/** A journal path that stays inside `directory`; anything else is refused. */
const insideOf = (path: Path.Path, directory: string, relative: string) => {
  const resolved = path.resolve(directory, relative);
  const back = path.relative(directory, resolved);

  return relative.length > 0 &&
    !path.isAbsolute(relative) &&
    back.length > 0 &&
    !back.startsWith('..') &&
    !path.isAbsolute(back)
    ? Option.some(resolved)
    : Option.none();
};

/**
 * Finishes the swap whose journal is in `folder`, then deletes the folder. A swap whose
 * executable was replaced had nothing left but this cleanup; any other is undone, newest file
 * first, so the install keeps the release it had. True once the folder is gone; false when a file
 * could not be put back, which leaves the folder for the next writer. `fence` is checked before
 * every change to the install, and fails the restore once another writer owns it.
 */
export const restoreSwap = (installDir: string, folder: string, fence: InstallLock['fence']) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const journal = yield* decodeSwapJournal(
      yield* fs.readFileString(path.join(folder, SWAP_JOURNAL_FILENAME))
    );
    const executable = insideOf(path, installDir, journal.executable);
    const now = yield* Option.match(executable, {
      onNone: () => Effect.succeedNone,
      onSome: file => fileIdentity(fs, file).pipe(Effect.option),
    });
    const before = journal.executableBefore;
    const finished =
      before !== null &&
      Option.exists(
        now,
        identity =>
          identity.size !== before.size ||
          identity.mtimeMs !== before.mtimeMs ||
          identity.ino !== before.ino
      );

    let restored = true;

    if (!finished) {
      yield* Effect.logDebug(`Undoing the unfinished swap recorded in ${folder}`);

      // A Windows swap renames the executable aside, then the new one into place. A writer that
      // died between the two left no executable: the one set aside goes back first.
      const aside =
        journal.executableAside === undefined
          ? Option.none<string>()
          : insideOf(path, installDir, journal.executableAside);

      if (
        Option.isSome(executable) &&
        Option.isNone(now) &&
        Option.isSome(aside) &&
        (yield* fs.exists(aside.value).pipe(Effect.orElseSucceed(() => false)))
      ) {
        yield* fence;
        restored = yield* fs.rename(aside.value, executable.value).pipe(
          Effect.as(true),
          Effect.catch(cause =>
            Effect.as(
              Effect.logDebug(`Could not restore ${executable.value}: ${String(cause)}`),
              false
            )
          )
        );
      }

      for (const { target, backup } of [...journal.entries].reverse()) {
        const targetPath = insideOf(path, installDir, target);
        const backupPath =
          backup === null || path.basename(backup) !== backup
            ? Option.none<string>()
            : insideOf(path, folder, backup);

        if (Option.isNone(targetPath) || (backup !== null && Option.isNone(backupPath))) {
          restored = false;
          continue;
        }

        const put: Effect.Effect<
          void,
          InstallLockLost | PlatformError | AtomicReplaceError,
          FileSystem.FileSystem | Path.Path
        > = Option.isNone(backupPath)
          ? Effect.andThen(fence, fs.remove(targetPath.value, { force: true }))
          : Effect.scoped(
              atomicReplaceFile({
                sourcePath: backupPath.value,
                targetPath: targetPath.value,
                fence,
              })
            );

        restored =
          (yield* put.pipe(
            Effect.as(true),
            Effect.catch(cause =>
              cause instanceof InstallLockLost
                ? Effect.fail(cause)
                : Effect.as(
                    Effect.logDebug(`Could not restore ${targetPath.value}: ${String(cause)}`),
                    false
                  )
            )
          )) && restored;
      }
    }

    if (!restored) return false;

    yield* fs.remove(folder, { recursive: true, force: true });
    return true;
  });

/**
 * Every swap folder in `installDir` that holds a journal, with the journal when it decodes. A
 * folder without one is a download's staging folder.
 */
export const readSwapJournals = (installDir: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const names = yield* fs.readDirectory(installDir).pipe(Effect.orElseSucceed(() => []));
    const found = yield* Effect.forEach(
      names.filter(name => name.startsWith(SWAP_FOLDER_PREFIX)),
      name =>
        Effect.gen(function* () {
          const folder = path.join(installDir, name);
          const text = yield* fs
            .readFileString(path.join(folder, SWAP_JOURNAL_FILENAME))
            .pipe(Effect.option);

          if (Option.isNone(text)) return Option.none();

          const journal = yield* decodeSwapJournal(text.value).pipe(Effect.option);

          return Option.some({ folder, journal });
        })
    );

    return found.flatMap(entry => (Option.isSome(entry) ? [entry.value] : []));
  });

/**
 * Restores every swap journal in the install that a writer other than `lock`'s left. Fails when
 * one could not be restored, keeping its journal for the next writer: a writer that went on would
 * back up files from two releases as its own swap's rollback.
 */
const restoreLeftSwaps = (lock: InstallLock) =>
  Effect.gen(function* () {
    const { installDir, token } = lock;
    const left = (yield* readSwapJournals(installDir)).filter(
      ({ journal }) => !Option.exists(journal, ({ token: owner }) => owner === token)
    );
    const unrestored = yield* Effect.filter(left, ({ folder }) =>
      restoreSwap(installDir, folder, lock.fence).pipe(
        Effect.map(restored => !restored),
        Effect.catch(cause =>
          cause instanceof InstallLockLost
            ? Effect.fail(cause)
            : Effect.as(
                Effect.logDebug(`Could not restore the swap in ${folder}: ${String(cause)}`),
                true
              )
        )
      )
    );

    if (unrestored.length > 0) {
      return yield* new InstallLockError({
        message: [
          `An earlier Composio CLI update of ${installDir} stopped partway, and its files could not be put back.`,
          `Its record stays in ${unrestored.map(({ folder }) => folder).join(', ')} for the next update to try again.`,
          'Reinstalling the CLI with the installer clears it.',
        ].join('\n'),
      });
    }
  }).pipe(
    // Another writer broke this lock while the swap was restored: it holds the install now.
    Effect.catchTag('services/InstallLockLost', () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;

        return yield* heldBy(
          lock.installDir,
          yield* readOwner(fs, lockPaths(path, lock.installDir).owner)
        );
      })
    )
  );

export interface AcquireOptions {
  /**
   * Wait up to `LOCK_WAIT` for another writer, calling `onWait` once when one holds the lock.
   * Without it, a held lock fails at once.
   */
  readonly wait?: { readonly onWait: (holder: string) => Effect.Effect<void> };
}

/**
 * Takes the install lock for the rest of the scope. A lock left by a writer that died is broken;
 * a live one fails with `InstallLockHeld`, at once or after waiting. Before it returns, it
 * finishes any swap another writer left half done (`restoreSwap`).
 */
export const acquireInstallLock = (installDir: string, options: AcquireOptions = {}) =>
  Effect.acquireRelease(
    Effect.gen(function* () {
      const attempt = tryAcquire(installDir, true).pipe(
        // A writer that lost the lock, or died, partway through a swap left its journal. A swap
        // that could not be put back keeps every writer out until one can.
        Effect.tap(lock => restoreLeftSwaps(lock).pipe(Effect.onError(() => releaseLock(lock))))
      );
      const { wait } = options;

      if (wait === undefined) return yield* attempt;

      let notified = false;

      return yield* attempt.pipe(
        Effect.tapError(error => {
          if (!isLockHeld(error) || notified) return Effect.void;

          notified = true;
          return wait.onWait(error.holder);
        }),
        Effect.retry({
          while: isLockHeld,
          schedule: Schedule.spaced(RETRY_EVERY).pipe(Schedule.upTo({ duration: LOCK_WAIT })),
        })
      );
    }),
    releaseLock
  );

/** Runs `effect` under the install lock, released when it ends. */
export const withInstallLock = <A, E, R>(
  installDir: string,
  effect: Effect.Effect<A, E, R>,
  options: AcquireOptions = {}
) => Effect.scoped(Effect.andThen(acquireInstallLock(installDir, options), effect));

/** What `composio upgrade` and companion repair print while they wait for another writer. */
export const waitingForWriterMessage = (holder: string, purpose = '') =>
  `Waiting up to ${Duration.toMinutes(LOCK_WAIT)} minutes for another Composio CLI update (${holder}) to finish${purpose}...`;
