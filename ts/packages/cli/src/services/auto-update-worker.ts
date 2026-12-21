import { Clock, type Duration, Effect, FileSystem, Option, Path, Predicate, Result } from 'effect';
import semver from 'semver';
import { APP_VERSION } from 'src/constants';
import { ChildProcessSpawner } from 'effect/process';
import { captureServices } from 'src/effects/capture-services';
import { CLI_RELEASE_TAG_PREFIX } from 'src/utils/cli-release-version';
import {
  autoUpdateDecision,
  type CliInstallation,
  readSkipThrough,
  runningInstallation,
} from './auto-update';
import { NodeOs } from './node-os';
import {
  failedAttemptsOf,
  failuresToCarry,
  readOutcome,
  shortReason,
  type UpdateOutcome,
  writeOutcome,
} from './auto-update-outcome';
import {
  acquireInstallLock,
  InstallLockHeld,
  InstallLockLost,
  withInstallLock,
} from './install-lock';
import { sweepInstall } from './install-sweep';
import {
  normalizeCliReleaseVersion,
  probeExecutableVersion,
  readExecutableVersion,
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
    const { exitCode, stdout } = yield* probeExecutableVersion(
      binaryPath,
      VERSION_PROBE_TIMEOUT
    ).pipe(
      Effect.mapError(
        cause =>
          new UpgradeBinaryError({ cause, message: `The ${releaseTag} executable did not run` })
      )
    );
    const version = stdout.trim();

    if (exitCode !== 0 || version !== normalizeCliReleaseVersion(releaseTag)) {
      return yield* new UpgradeBinaryError({
        message: `The ${releaseTag} executable exited with ${exitCode} and reports version "${version}"`,
      });
    }
  });

type Recorded = Pick<UpdateOutcome, 'result' | 'reason'>;

/**
 * What a timed-out attempt did. The swap's renames finish even when the time limit interrupts
 * them, so the release may be installed all the same: the installed executable says.
 */
const timedOutOutcome = (execPath: string, version: string) =>
  Effect.map(readExecutableVersion(execPath), (onDisk): Recorded =>
    Option.exists(onDisk, installed => installed === version)
      ? { result: 'success' }
      : { result: 'failure', reason: 'The update timed out' }
  );

const attemptUpdate = (installation: CliInstallation, timeout: Duration.Input) =>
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
    const choice = yield* upgradeBinary
      .autoUpdateCandidate({
        skipThrough: yield* readSkipThrough(installDir),
        failed: failedAttemptsOf(yield* readOutcome(installDir)),
      })
      .pipe(Effect.timeout(timeout));

    if (Predicate.isTagged(choice, 'None')) {
      yield* Effect.logDebug(`No automatic update to install: ${choice.reason}`);
      return;
    }

    const from = yield* resolveRecordedRunningCliVersion(installation.execPath, APP_VERSION);
    const attempt = yield* upgradeBinary
      .upgrade({
        tag: `${CLI_RELEASE_TAG_PREFIX}${choice.version}`,
        unattended: {
          probe: candidate => ensureCandidateRuns(candidate).pipe(Effect.provideContext(services)),
          // The download takes a while: the user may have turned updates off, or gone back to
          // an older release, which now skips this one.
          stillWanted: Effect.all([
            autoUpdateDecision(installation),
            readSkipThrough(installDir),
          ]).pipe(
            Effect.map(
              ([decision, skipThrough]) =>
                decision === 'update' &&
                !Option.exists(
                  skipThrough,
                  skip => semver.valid(choice.version) === null || semver.lte(choice.version, skip)
                )
            ),
            Effect.provideContext(services)
          ),
        },
      })
      .pipe(Effect.timeoutOption(timeout), Effect.result);
    const outcome: Option.Option<Recorded> = yield* Result.match(attempt, {
      onSuccess: Option.match({
        onNone: () =>
          Effect.map(timedOutOutcome(installation.execPath, choice.version), Option.some),
        // Nothing changed: another writer installed it, or the user no longer wants it.
        onSome: installed =>
          Effect.succeed(
            installed === undefined ? Option.none() : Option.some<Recorded>({ result: 'success' })
          ),
      }),
      // Another writer had the install; the next attempt starts over, with no backoff.
      onFailure: error =>
        Effect.succeed(
          error instanceof InstallLockHeld || error instanceof InstallLockLost
            ? Option.none()
            : Option.some<Recorded>({ result: 'failure', reason: shortReason(error.message) })
        ),
    });

    if (Option.isNone(outcome)) return;

    const now = new Date(yield* Clock.currentTimeMillis);

    // The record is the only memory of a failure, and of the notice the user is owed, so the
    // worker waits for another writer rather than lose it: no one is waiting on this process.
    yield* withInstallLock(
      installDir,
      Effect.gen(function* () {
        const recentFailures = failuresToCarry(yield* readOutcome(installDir), choice.version, now);
        const record: UpdateOutcome = {
          ...outcome.value,
          from: Option.getOrElse(from, () => 'unknown'),
          to: choice.version,
          at: now.toISOString(),
          shown: false,
        };

        yield* writeOutcome(
          installDir,
          recentFailures.length === 0 ? record : { ...record, recentFailures }
        );
      }),
      { wait: { onWait: () => Effect.void } }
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
 * for a day. An upgrade that outlives `timeout` is stopped and recorded like any other attempt.
 */
export const runAutoUpdate = (
  installation: CliInstallation = runningInstallation(),
  timeout: Duration.Input = UPDATE_TIMEOUT
) =>
  attemptUpdate(installation, timeout).pipe(
    Effect.scoped,
    Effect.ignore,
    Effect.andThen(sweepLeftovers(installation))
  );
