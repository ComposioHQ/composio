import { Clock, Effect, FileSystem, Option, Path, Result, Stream, String as Str } from 'effect';
import { APP_VERSION } from 'src/constants';
import { ChildProcess, ChildProcessSpawner } from 'effect/process';
import { captureServices } from 'src/effects/capture-services';
import { CLI_RELEASE_TAG_PREFIX } from 'src/utils/cli-release-version';
import {
  autoUpdateDecision,
  type CliInstallation,
  readSkipThrough,
  runningInstallation,
} from './auto-update';
import { NodeOs } from './node-os';
import { failedAttemptOf, readOutcome, shortReason, writeOutcome } from './auto-update-outcome';
import { acquireInstallLock, InstallLockHeld, InstallLockLost } from './install-lock';
import { sweepInstall } from './install-sweep';
import {
  normalizeCliReleaseVersion,
  resolveRecordedRunningCliVersion,
} from './run-companion-modules';
import { UpgradeBinary, UpgradeBinaryError, type UpgradeCandidate } from './upgrade-binary';

const VERSION_PROBE_TIMEOUT = '30 seconds';
const UPDATE_TIMEOUT = '15 minutes';

/**
 * Runs the downloaded executable before it replaces the installed one. Nobody is watching this
 * update, and an executable that cannot start here could not run `composio upgrade` to recover.
 */
const ensureCandidateRuns = ({ binaryPath, releaseTag }: UpgradeCandidate) =>
  Effect.gen(function* () {
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
    const { exitCode, version } = yield* Effect.gen(function* () {
      const probe = yield* spawner.spawn(
        ChildProcess.make(binaryPath, ['--version'], {
          env: { COMPOSIO_CLI_TELEMETRY_DISABLED: '1' },
          extendEnv: true,
        })
      );

      return yield* Effect.all(
        {
          exitCode: probe.exitCode,
          version: Stream.mkString(Stream.decodeText(probe.stdout)).pipe(Effect.map(Str.trim)),
        },
        { concurrency: 'unbounded' }
      );
    }).pipe(
      Effect.scoped,
      Effect.timeout(VERSION_PROBE_TIMEOUT),
      Effect.mapError(
        cause =>
          new UpgradeBinaryError({ cause, message: `The ${releaseTag} executable did not run` })
      )
    );

    if (exitCode !== 0 || version !== normalizeCliReleaseVersion(releaseTag)) {
      return yield* new UpgradeBinaryError({
        message: `The ${releaseTag} executable exited with ${exitCode} and reports version "${version}"`,
      });
    }
  });

const attemptUpdate = (installation: CliInstallation) =>
  Effect.gen(function* () {
    if ((yield* autoUpdateDecision(installation)) !== 'update') return;

    const services = yield* captureServices(
      ChildProcessSpawner.ChildProcessSpawner,
      FileSystem.FileSystem,
      Path.Path,
      NodeOs
    );
    const upgradeBinary = yield* UpgradeBinary;
    const path = yield* Path.Path;
    const installDir = path.dirname(installation.execPath);
    const choice = yield* upgradeBinary.autoUpdateCandidate({
      skipThrough: yield* readSkipThrough(installDir),
      failed: failedAttemptOf(yield* readOutcome(installDir)),
    });

    if (choice._tag === 'None') {
      yield* Effect.logDebug(`No automatic update to install: ${choice.reason}`);
      return;
    }

    const from = yield* resolveRecordedRunningCliVersion(installation.execPath, APP_VERSION);
    const attempt = yield* upgradeBinary
      .upgrade({
        tag: `${CLI_RELEASE_TAG_PREFIX}${choice.version}`,
        unattended: {
          probe: candidate => ensureCandidateRuns(candidate).pipe(Effect.provideContext(services)),
          // The download takes a while: the user may have turned updates off meanwhile.
          stillWanted: autoUpdateDecision(installation).pipe(
            Effect.map(decision => decision === 'update'),
            Effect.provideContext(services)
          ),
        },
      })
      .pipe(Effect.result);
    type Recorded = { readonly result: 'success' | 'failure'; readonly reason?: string };
    const outcome: Option.Option<Recorded> = Result.match(attempt, {
      // Nothing changed: another writer installed it, or the user turned updates off.
      onSuccess: installed =>
        installed === undefined ? Option.none() : Option.some({ result: 'success' as const }),
      // Another writer had the install; the next attempt starts over, with no backoff.
      onFailure: error =>
        error instanceof InstallLockHeld || error instanceof InstallLockLost
          ? Option.none()
          : Option.some({ result: 'failure' as const, reason: shortReason(error.message) }),
    });

    if (Option.isNone(outcome)) return;

    const at = new Date(yield* Clock.currentTimeMillis).toISOString();

    yield* Effect.scoped(
      Effect.andThen(
        acquireInstallLock(installDir),
        writeOutcome(installDir, {
          ...outcome.value,
          from: Option.getOrElse(from, () => 'unknown'),
          to: choice.version,
          at,
          shown: false,
        })
      )
    );
  });

/** Deletes what earlier upgrades left behind, unless another writer holds the install. */
const sweepLeftovers = (installation: CliInstallation) =>
  Effect.gen(function* () {
    const path = yield* Path.Path;
    const { homedir } = yield* NodeOs;
    const lock = yield* acquireInstallLock(path.dirname(installation.execPath));

    yield* sweepInstall(lock, path.join(homedir, '.composio'));
  }).pipe(Effect.scoped, Effect.ignore);

/**
 * Upgrades this install to the newest signed, soaked stable release it may take, records the
 * outcome for the next interactive command's notice, then deletes leftovers. It never fails or
 * prints: after a failure the installed CLI stays as it was, and that release is not tried again
 * for a day.
 */
export const runAutoUpdate = (installation: CliInstallation = runningInstallation()) =>
  attemptUpdate(installation).pipe(
    Effect.scoped,
    Effect.timeout(UPDATE_TIMEOUT),
    Effect.ignore,
    Effect.andThen(sweepLeftovers(installation))
  );
