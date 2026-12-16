import { Effect, FileSystem, Path, Stream, String as Str } from 'effect';
import { ChildProcess, ChildProcessSpawner } from 'effect/process';
import { captureServices } from 'src/effects/capture-services';
import { autoUpdateDecision, type CliInstallation, runningInstallation } from './auto-update';
import { NodeOs } from './node-os';
import { normalizeCliReleaseVersion, readInstalledReleaseTag } from './run-companion-modules';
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

/**
 * Upgrades this install to the latest stable release. It never fails or prints: the installed
 * CLI stays as it was, the update notice keeps pointing to `composio upgrade`, and a later
 * command tries again.
 */
export const runAutoUpdate = (installation: CliInstallation = runningInstallation()) =>
  Effect.gen(function* () {
    if ((yield* autoUpdateDecision(installation)) !== 'update') return;

    const path = yield* Path.Path;
    const services = yield* captureServices(
      ChildProcessSpawner.ChildProcessSpawner,
      FileSystem.FileSystem,
      Path.Path,
      NodeOs
    );
    const upgradeBinary = yield* UpgradeBinary;
    const readInstalledTag = readInstalledReleaseTag(installation.execPath);
    const initialTag = yield* readInstalledTag;
    // The download takes a while: the user may have pinned, upgraded, or reinstalled meanwhile.
    const ensureInstallUnchanged = Effect.gen(function* () {
      const decision = yield* autoUpdateDecision(installation);

      if (decision === 'update' && (yield* readInstalledTag) === initialTag) return;

      return yield* new UpgradeBinaryError({
        message: `${path.dirname(installation.execPath)} changed during the update`,
      });
    });

    yield* upgradeBinary.upgrade({
      confirmUnattended: candidate =>
        ensureCandidateRuns(candidate).pipe(
          Effect.andThen(ensureInstallUnchanged),
          Effect.provideContext(services)
        ),
    });
  }).pipe(Effect.scoped, Effect.timeout(UPDATE_TIMEOUT), Effect.ignore);
