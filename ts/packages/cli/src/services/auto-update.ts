import { Data, Effect, FileSystem, Option, Path, Predicate, Schema } from 'effect';
import semver from 'semver';
import { APP_CONFIG, GITHUB_CONFIG } from 'src/config';
import { IS_RELEASE_BUILD } from 'src/constants';
import { ExpectedFailure } from 'src/effects/expected-failure';
import { atomicWriteFileString } from 'src/utils/atomic-write';
import { getDetachedWorkerSpawnArgs, spawnDetached } from './detached-process';
import { withInstallLock } from './install-lock';
import { launchOncePerInterval } from './interval-claim';
import { NodeOs } from './node-os';

export const AUTO_UPDATE_WORKER_FLAG = '--internal-auto-update-worker';

/**
 * Sits next to the executable. The installers write `auto`, or `pinned` when asked for one
 * release, and keep `off`, which `composio upgrade --auto off` writes. A package manager's copy
 * has no such file.
 */
export const UPDATE_POLICY_FILENAME = 'update-policy.txt';

/**
 * Sits next to the executable: one version, at or below which the updater takes nothing.
 * `composio upgrade <older>` writes the version it leaves, so the updater does not bring it back.
 */
export const UPDATE_SKIP_FILENAME = 'update-skip.txt';

export type UpdatePolicy = 'auto' | 'pinned' | 'off';

const ATTEMPT_INTERVAL_MS = 6 * 60 * 60 * 1000;

/** A project's environment files. The CLI does not load them, but tools such as direnv may. */
const PROJECT_ENV_FILES = ['', '.development', '.production', '.test'].flatMap(mode => [
  `.env${mode}`,
  `.env${mode}.local`,
]);

/** Everything the decision to replace an install depends on. */
export const AutoUpdateFacts = Schema.Struct({
  releaseBuild: Schema.Boolean,
  noAutoUpdate: Schema.UndefinedOr(Schema.Boolean),
  ci: Schema.Boolean,
  container: Schema.Boolean,
  insideRunScript: Schema.Boolean,
  projectEnvFile: Schema.Boolean,
  releaseRequestedByEnv: Schema.Boolean,
  policy: Schema.Literals(['auto', 'pinned', 'off', 'absent']),
  defaultDirectory: Schema.Boolean,
  writable: Schema.Boolean,
});
export type AutoUpdateFacts = typeof AutoUpdateFacts.Type;

/** `update`, or the first reason the CLI may not replace this install without being asked. */
export const decideAutoUpdate = (facts: AutoUpdateFacts) => {
  if (!facts.releaseBuild) return 'source-build';

  if (facts.noAutoUpdate === true) return 'disabled';

  if (facts.policy === 'off') return 'off';

  // A CI job or a container image is a build: it keeps the version it was built with, and a
  // short-lived container would download every update again on each start.
  if (facts.noAutoUpdate === undefined && facts.ci) return 'ci';

  if (facts.noAutoUpdate === undefined && facts.container) return 'container';

  // A `composio run` script expects the commands it calls to keep one version throughout.
  if (facts.insideRunScript) return 'inside-run-script';

  // Nobody reviews an unattended download, so a project's settings must not affect it.
  if (facts.projectEnvFile) return 'project-env-file';

  if (facts.releaseRequestedByEnv || facts.policy === 'pinned') return 'pinned';

  // Installs from before the policy file existed are recognized by the installers' default path.
  if (facts.policy === 'absent' && !facts.defaultDirectory) return 'not-from-installer';

  return facts.writable ? 'update' : 'read-only';
};

export type AutoUpdateDecision = ReturnType<typeof decideAutoUpdate> | 'unknown';

export interface CliInstallation {
  readonly execPath: string;
  readonly workingDirectory: string;
  readonly releaseBuild: boolean;
  readonly containerMarkers: ReadonlyArray<string>;
}

/** Docker creates the first, Podman the second. containerd creates neither. */
const CONTAINER_MARKERS = ['/.dockerenv', '/run/.containerenv'];

export const runningInstallation = (): CliInstallation => ({
  execPath: process.execPath,
  workingDirectory: '.',
  releaseBuild: IS_RELEASE_BUILD,
  containerMarkers: CONTAINER_MARKERS,
});

const installFile = (installDir: string, name: string) =>
  Effect.map(Path.Path, path => path.join(installDir, name));

export const readPolicy = (installDir: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const text = (yield* fs.readFileString(
      yield* installFile(installDir, UPDATE_POLICY_FILENAME)
    )).trim();

    return text === 'auto' || text === 'off' ? text : 'pinned';
  }).pipe(
    Effect.catch(error =>
      Effect.succeed(
        Predicate.isTagged(error.reason, 'NotFound') ? ('absent' as const) : ('pinned' as const)
      )
    )
  );

const writeLine = (target: string, line: string) =>
  Effect.flatMap(FileSystem.FileSystem, fs =>
    atomicWriteFileString({ fs, target, contents: `${line}\n` })
  );

/** Callers hold the install lock. */
export const writeUpdatePolicy = (installDir: string, policy: UpdatePolicy) =>
  Effect.flatMap(installFile(installDir, UPDATE_POLICY_FILENAME), target =>
    writeLine(target, policy)
  );

/**
 * Records a plain `composio upgrade`: it lifts a pin and leaves `off` and `auto` alone, so it
 * never enrolls a copy the installers did not make. Callers hold the install lock.
 */
export const resumeUpdatePolicy = (installDir: string) =>
  Effect.gen(function* () {
    if ((yield* readPolicy(installDir)) !== 'pinned') return;

    yield* writeUpdatePolicy(installDir, 'auto');
  });

export const readSkipThrough = (installDir: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const text = (yield* fs.readFileString(
      yield* installFile(installDir, UPDATE_SKIP_FILENAME)
    )).trim();

    return Option.fromNullishOr(semver.valid(text));
  }).pipe(Effect.orElseSucceed(() => Option.none<string>()));

/**
 * Raises the skip threshold to `version`. It never lowers it, so going back twice does not bring
 * back the first version left. Callers hold the install lock.
 */
export const raiseSkipThrough = (installDir: string, version: string) =>
  Effect.gen(function* () {
    const current = yield* readSkipThrough(installDir);

    if (Option.exists(current, skip => semver.gte(skip, version))) return;

    yield* writeLine(yield* installFile(installDir, UPDATE_SKIP_FILENAME), version);
  });

/** Callers hold the install lock. */
export const clearSkipThrough = (installDir: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;

    yield* fs.remove(yield* installFile(installDir, UPDATE_SKIP_FILENAME), { force: true });
  });

const readFacts = ({
  execPath,
  workingDirectory,
  releaseBuild,
  containerMarkers,
}: CliInstallation) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const { homedir } = yield* NodeOs;
    const source = yield* GITHUB_CONFIG;
    const env = yield* APP_CONFIG.AUTO_UPDATE_ENV;
    const insideRunScript = (yield* APP_CONFIG.CLI_INVOCATION_ORIGIN) === 'run';
    const installDir = yield* fs.realPath(path.dirname(execPath));
    const { envFiles, markers, policy, writable } = yield* Effect.all(
      {
        envFiles: Effect.filter(
          PROJECT_ENV_FILES,
          name => fs.exists(path.join(workingDirectory, name)),
          { concurrency: 'unbounded' }
        ),
        markers: Effect.filter(containerMarkers, marker => fs.exists(marker), {
          concurrency: 'unbounded',
        }),
        policy: readPolicy(installDir),
        writable: fs.access(installDir, { writable: true }).pipe(
          Effect.as(true),
          Effect.orElseSucceed(() => false)
        ),
      },
      { concurrency: 'unbounded' }
    );
    // Only an install without a policy file is judged by its directory.
    const defaultDirectory =
      policy === 'absent' &&
      (yield* fs.realPath(path.join(homedir, '.composio')).pipe(
        Effect.map(directory => directory === installDir),
        Effect.orElseSucceed(() => false)
      ));

    return {
      releaseBuild,
      noAutoUpdate: env.noAutoUpdate,
      ci: env.ci,
      container: env.kubernetes || env.containerVariable || markers.length > 0,
      insideRunScript,
      projectEnvFile: envFiles.length > 0,
      releaseRequestedByEnv: source.tag !== undefined,
      policy,
      defaultDirectory,
      writable,
    } satisfies AutoUpdateFacts;
  });

export const autoUpdateDecision = (installation: CliInstallation) =>
  readFacts(installation).pipe(
    Effect.map(decideAutoUpdate),
    Effect.orElseSucceed(() => 'unknown' as const),
    Effect.tap(decision => Effect.logDebug(`Automatic update decision: ${decision}`))
  );

const launchAutoUpdate = Effect.gen(function* () {
  const { command, args } = yield* getDetachedWorkerSpawnArgs(AUTO_UPDATE_WORKER_FLAG);

  yield* spawnDetached(command, args);
});

/**
 * Starts the detached updater (`./auto-update-worker.ts`), at most once per interval, if this
 * install may update itself. The caller has already seen a newer stable release.
 */
export const queueAutoUpdate = (
  installation: CliInstallation = runningInstallation(),
  launch = launchAutoUpdate
) =>
  Effect.gen(function* () {
    if ((yield* autoUpdateDecision(installation)) !== 'update') return;

    yield* launchOncePerInterval({ name: 'auto-update', intervalMs: ATTEMPT_INTERVAL_MS, launch });
  });

export class AutoUpdateSwitchError extends Data.TaggedError('services/AutoUpdateSwitchError')<{
  readonly message: string;
  readonly cause?: unknown;
}> {
  get [ExpectedFailure]() {
    return true;
  }
}

/**
 * `composio upgrade --auto on|off`: records the choice for this install, under the install lock.
 * Turning updates on refuses an install the updater could never replace, and lifts a pin:
 * `liftedPin` says whether there was one, for the command to say so. `decision` is what the
 * updater would decide now, since the environment can still keep it from updating.
 */
export const switchAutoUpdate = (
  installation: CliInstallation,
  on: boolean,
  onWait: (holder: string) => Effect.Effect<void>
) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const installDir = yield* fs.realPath(path.dirname(installation.execPath));

    if (on) {
      const facts = yield* readFacts(installation);

      if (facts.policy === 'absent' && !facts.defaultDirectory) {
        return yield* new AutoUpdateSwitchError({
          message: `${installDir} was not installed by the Composio installer, so the CLI can't update it. Update it with the tool that installed it.`,
        });
      }

      if (!facts.writable) {
        return yield* new AutoUpdateSwitchError({
          message: `You can't write to ${installDir}, so the CLI can't update itself there.`,
        });
      }
    }

    const previous = yield* withInstallLock(
      installDir,
      Effect.gen(function* () {
        const policy = yield* readPolicy(installDir);

        yield* writeUpdatePolicy(installDir, on ? 'auto' : 'off');
        return policy;
      }),
      { wait: { onWait } }
    );

    return {
      decision: yield* autoUpdateDecision(installation),
      liftedPin: on && previous === 'pinned',
    };
  }).pipe(
    Effect.catchTags({
      PlatformError: cause =>
        Effect.fail(
          new AutoUpdateSwitchError({
            cause,
            message: `Could not record the update policy: ${cause.message}`,
          })
        ),
      'services/InstallLockError': cause =>
        Effect.fail(
          new AutoUpdateSwitchError({
            cause,
            message: `Could not record the update policy: ${cause.message}`,
          })
        ),
    })
  );
