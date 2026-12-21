import { Effect, FileSystem, Path, Schema } from 'effect';
import { APP_CONFIG, GITHUB_CONFIG } from 'src/config';
import { IS_RELEASE_BUILD } from 'src/constants';
import { getDetachedWorkerSpawnArgs, spawnDetached } from './detached-process';
import { launchOncePerInterval } from './interval-claim';
import { NodeOs } from './node-os';

export const AUTO_UPDATE_WORKER_FLAG = '--internal-auto-update-worker';

/**
 * Sits next to the executable. The installers write `auto`, or `pinned` when asked for one
 * release; a package manager's copy has no such file.
 */
export const UPDATE_POLICY_FILENAME = 'update-policy.txt';

const ATTEMPT_INTERVAL_MS = 6 * 60 * 60 * 1000;

/** Files Bun loads from the working directory into the environment before the CLI starts. */
const PROJECT_ENV_FILES = ['', '.development', '.production', '.test'].flatMap(mode => [
  `.env${mode}`,
  `.env${mode}.local`,
]);

/** Everything the decision to replace an install depends on. */
export const AutoUpdateFacts = Schema.Struct({
  releaseBuild: Schema.Boolean,
  /** `COMPOSIO_NO_AUTO_UPDATE`: unset, or set to turn updates off (`true`) or on (`false`). */
  noAutoUpdate: Schema.UndefinedOr(Schema.Boolean),
  ci: Schema.Boolean,
  container: Schema.Boolean,
  insideRunScript: Schema.Boolean,
  projectEnvFile: Schema.Boolean,
  releaseRequestedByEnv: Schema.Boolean,
  policy: Schema.Literals(['auto', 'pinned', 'absent']),
  defaultDirectory: Schema.Boolean,
  writable: Schema.Boolean,
});
export type AutoUpdateFacts = typeof AutoUpdateFacts.Type;

/** `update`, or the first reason the CLI may not replace this install without being asked. */
export const decideAutoUpdate = (facts: AutoUpdateFacts) => {
  if (!facts.releaseBuild) return 'source-build';

  if (facts.noAutoUpdate === true) return 'disabled';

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

/** The executable the updater would replace, and where it was started. */
export interface CliInstallation {
  readonly execPath: string;
  readonly workingDirectory: string;
  readonly releaseBuild: boolean;
  /** Files whose presence means the CLI runs in a container. */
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

const policyPath = (installDir: string) =>
  Effect.map(Path.Path, path => path.join(installDir, UPDATE_POLICY_FILENAME));

/** A file that cannot be read or understood counts as a pin. */
const readPolicy = (installDir: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const file = yield* policyPath(installDir);

    if (!(yield* fs.exists(file))) return 'absent';

    return (yield* fs.readFileString(file)).trim() === 'auto' ? 'auto' : 'pinned';
  }).pipe(Effect.orElseSucceed(() => 'pinned' as const));

/**
 * Records what `composio upgrade` was asked for. Naming a release pins it. A plain upgrade only
 * lifts a pin, so it never enrolls a copy the installers did not make.
 */
export const recordUpdatePolicy = (installDir: string, policy: 'auto' | 'pinned') =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;

    if (policy === 'auto' && (yield* readPolicy(installDir)) !== 'pinned') return;

    yield* fs.writeFileString(yield* policyPath(installDir), `${policy}\n`);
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
    const envFiles = yield* Effect.filter(PROJECT_ENV_FILES, name =>
      fs.exists(path.join(workingDirectory, name))
    );
    const markers = yield* Effect.filter(containerMarkers, marker => fs.exists(marker));
    const installDir = yield* fs.realPath(path.dirname(execPath));
    const defaultDir = fs.realPath(path.join(homedir, '.composio'));

    return {
      releaseBuild,
      noAutoUpdate: env.noAutoUpdate,
      ci: env.ci,
      container: env.kubernetes || env.containerVariable || markers.length > 0,
      insideRunScript: (yield* APP_CONFIG.CLI_INVOCATION_ORIGIN) === 'run',
      projectEnvFile: envFiles.length > 0,
      releaseRequestedByEnv: source.tag !== undefined,
      policy: yield* readPolicy(installDir),
      defaultDirectory: yield* defaultDir.pipe(
        Effect.map(directory => directory === installDir),
        Effect.orElseSucceed(() => false)
      ),
      writable: yield* fs.access(installDir, { writable: true }).pipe(
        Effect.as(true),
        Effect.orElseSucceed(() => false)
      ),
    } satisfies AutoUpdateFacts;
  });

/** Facts that cannot be read, such as an invalid environment variable, also block the update. */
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
