import { Clock, Duration, Effect, FileSystem, Option, Path } from 'effect';
import { SWAP_JOURNAL_FILENAME, type InstallLock } from './install-lock';
import {
  ArchiveCompanions,
  resolveArchiveCompanions,
  RUN_COMPANION_LEGACY_PLACEHOLDER_RELATIVE_PATHS,
} from './run-companion-modules';

/**
 * Deletes what composio leaves behind in an install directory and in `~/.composio`. The install
 * directory may be shared with the user's own files, as `~/bin` is, so only names composio
 * creates are matched. `install.sh`'s `.composio-install.*` folder is left alone: it is kept
 * only after a rollback failed, for a person to look at.
 */

interface SweepRule {
  readonly where: 'install' | 'home';
  readonly matches: (name: string) => boolean;
  /** Younger entries may belong to a writer still at work. */
  readonly olderThan: Duration.Duration;
  /** A folder holding this file is kept whatever its age. */
  readonly keepWhenHolding?: string;
}

const HOUR = Duration.hours(1);

export const SWEEP_RULES: ReadonlyArray<SweepRule> = [
  // Windows executables set aside by an upgrade. Deleting one still in use fails; the next sweep
  // tries again.
  {
    where: 'install',
    matches: name => name === 'composio.exe.old' || name.startsWith('composio.exe.old-'),
    olderThan: Duration.zero,
  },
  {
    where: 'install',
    matches: name => name.startsWith('.composio-atomic-replace-'),
    olderThan: HOUR,
  },
  // A backup folder that still holds its swap journal is the only way to put an unfinished swap
  // back; the next writer to take the lock restores and removes it.
  {
    where: 'install',
    matches: name => name.startsWith('.composio-upgrade-'),
    olderThan: HOUR,
    keepWhenHolding: SWAP_JOURNAL_FILENAME,
  },
  { where: 'home', matches: name => name.includes('.composio-tmp.'), olderThan: HOUR },
];

const removeQuietly = (target: string) =>
  Effect.flatMap(FileSystem.FileSystem, fs =>
    fs
      .remove(target, { recursive: true, force: true })
      .pipe(Effect.catch(cause => Effect.logDebug(`Left ${target} in place: ${String(cause)}`)))
  );

const sweepDirectory = (directory: string, rules: ReadonlyArray<SweepRule>) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const now = yield* Clock.currentTimeMillis;
    const names = yield* fs.readDirectory(directory).pipe(Effect.orElseSucceed(() => []));

    yield* Effect.forEach(
      names,
      name =>
        Effect.gen(function* () {
          const rule = rules.find(candidate => candidate.matches(name));

          if (rule === undefined) return;

          const target = path.join(directory, name);

          if (Duration.isZero(rule.olderThan)) return yield* removeQuietly(target);

          const modified = yield* fs.stat(target).pipe(
            Effect.map(info =>
              Option.getOrElse(
                Option.map(info.mtime, time => time.getTime()),
                () => 0
              )
            ),
            Effect.orElseSucceed(() => now)
          );

          if (now - modified < Duration.toMillis(rule.olderThan)) return;

          if (rule.keepWhenHolding !== undefined) {
            const held = yield* fs
              .exists(path.join(target, rule.keepWhenHolding))
              .pipe(Effect.orElseSucceed(() => true));

            if (held) return;
          }

          yield* removeQuietly(target);
        }),
      { discard: true }
    );
  });

const removeIfEmpty = (directory: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const entries = yield* fs.readDirectory(directory).pipe(Effect.option);

    if (Option.exists(entries, names => names.length === 0)) yield* removeQuietly(directory);
  });

/**
 * Old releases shipped placeholder companions that later archives drop. One goes once the
 * installed `release-manifest.json` no longer lists it; without a readable manifest, nothing does.
 */
const sweepLegacyCompanions = (installDir: string) =>
  Effect.gen(function* () {
    const path = yield* Path.Path;
    const installed = yield* resolveArchiveCompanions(installDir).pipe(Effect.option);

    if (Option.isNone(installed) || !ArchiveCompanions.$is('Manifest')(installed.value)) return;

    const listed = new Set(installed.value.relativePaths);
    const dropped = RUN_COMPANION_LEGACY_PLACEHOLDER_RELATIVE_PATHS.filter(
      relativePath => !listed.has(relativePath)
    );

    yield* Effect.forEach(
      dropped,
      relativePath => removeQuietly(path.join(installDir, relativePath)),
      { discard: true }
    );

    const directories = [
      ...new Set(
        dropped.flatMap(relativePath => {
          const segments = relativePath.split('/').slice(0, -1);

          return segments.map((_, index) => segments.slice(0, index + 1).join('/'));
        })
      ),
    ].sort((a, b) => b.split('/').length - a.split('/').length);

    yield* Effect.forEach(
      directories,
      directory => removeIfEmpty(path.join(installDir, directory)),
      {
        discard: true,
      }
    );
  });

/**
 * Runs every rule. Taking the install lock is the caller's job, and the `lock` argument makes it
 * impossible to forget. Never fails: what can't be deleted now is tried again next time.
 */
export const sweepInstall = (lock: InstallLock, homeComposioDir: string) =>
  Effect.gen(function* () {
    yield* sweepDirectory(
      lock.installDir,
      SWEEP_RULES.filter(rule => rule.where === 'install')
    );
    yield* sweepDirectory(
      homeComposioDir,
      SWEEP_RULES.filter(rule => rule.where === 'home')
    );
    yield* sweepLegacyCompanions(lock.installDir);
  }).pipe(Effect.ignore);
