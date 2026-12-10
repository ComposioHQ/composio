/**
 * A clean home per variant, and the Composio CLI installed into it the published way.
 *
 * A variant's home starts empty. The host binary is exposed through a shim directory first, then
 * the published installer runs, because its `setup --target auto --yes --if-present` step only
 * configures hosts it can find on PATH at that moment.
 */
import { fileURLToPath } from 'node:url';
import { Clock, Effect, Option, Schema, Semaphore } from 'effect';
import * as FileSystem from 'effect/FileSystem';
import type { HttpClientResponse } from 'effect/http';
import { HttpClient } from 'effect/http';
import type { ChildProcessSpawner } from 'effect/process';
import type * as Scope from 'effect/Scope';
import { cachePath, privateCacheDirectory } from '../cache-paths';
import { firstTaskConfig, type HostCondition, type HostConfig, type HostId } from '../config';
import { HostError } from '../services';
import type { HostInstallation } from './descriptors';
import {
  binaryNotInstalled,
  publishedSetupFailed,
  setupFailed,
  timedOut,
  versionMismatch,
} from './blocked';
import {
  baseEnvironment,
  composioEnvironment,
  type ComposioTarget,
  hostConfigDirectory,
  type HostLayout,
  SYSTEM_PATH,
} from './environment';
import type { ProcessFailure } from '../process';
import { causeText, type Completed, type CommandSpec, run, shellQuote, tail } from '../process';

type Platform = FileSystem.FileSystem | ChildProcessSpawner.ChildProcessSpawner;

export const packageRoot: string = fileURLToPath(new URL('../../', import.meta.url)).replace(
  /\/$/,
  ''
);

/**
 * Where each run's logs are kept after it ends, one directory per run, grouped by variant. Kept
 * logs are not source files: the runs themselves live outside this repository, and a cache of
 * a few gigabytes inside the worktree is a trap for every tool that walks it. So this sits
 * in a private cache under the OS temp directory, where a kept run is found again on the same machine.
 * `FIRST_TASK_HOSTS_CACHE` overrides it; nothing prunes it yet, so remove it by hand.
 */
export const hostsCacheRoot = cachePath('hosts', process.env.FIRST_TASK_HOSTS_CACHE);

/**
 * Shared, read-only downloads: a mise-managed host binary and the verified CLI release. They
 * sit in the OS temp directory, not in this package: a host names its install directory in
 * what it shows the model (Pi points at its own README), and a path into this repository
 * invites the agent to read the suite's sources and recorded answers.
 */
export const hostToolsRoot = cachePath('tools');

const SETUP_TIMEOUT_SECONDS = 300;

export const sha256Hex = (bytes: Uint8Array): string =>
  new Bun.CryptoHasher('sha256').update(bytes).digest('hex');

/** The first `x.y.z` in a `--version` line, which is where all four hosts and the CLI put it. */
export const versionIn = (output: string): string | null =>
  /\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?/.exec(output)?.[0] ?? null;

/**
 * Runs a setup command, turning a process that could not start or overran into the variant's
 * `HostError`. A non-zero exit is returned: the caller knows what it means.
 */
export const runStep = (
  host: HostId,
  step: string,
  spec: Omit<CommandSpec, 'timeout'> & { readonly timeoutSeconds?: number }
): Effect.Effect<Completed, HostError, ChildProcessSpawner.ChildProcessSpawner> => {
  const seconds = spec.timeoutSeconds ?? SETUP_TIMEOUT_SECONDS;

  return run({ ...spec, timeout: `${seconds} seconds` }).pipe(
    Effect.mapError((failure: ProcessFailure) =>
      failure.reason === 'timeout'
        ? timedOut(host, step, seconds)
        : setupFailed(host, step, failure.message, causeText(failure.cause))
    )
  );
};

const orSetupFailure =
  (host: HostId, step: string) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, HostError, R> =>
    // A failure that already says what it is (a published-setup failure) keeps its own reason.
    Effect.mapError(effect, cause =>
      cause instanceof HostError ? cause : setupFailed(host, step, String(cause))
    );

/** The programs a CLI or an agent starts to show a page: macOS `open`, Linux `xdg-open`. */
export const BROWSER_OPENERS = ['open', 'xdg-open'] as const;
/** Where a variant's `open` writes what it was asked to show, one request per line, under the logs. */
export const BROWSER_LOG = 'browser-open.log';

/** The CLI release the config pins, as the CLI writes its own version. */
const pinnedCliVersion = (): string =>
  firstTaskConfig.cli.releaseTag.replace(/^@composio\/cli@/, '');

/**
 * Creates a run of the variant in a new directory under the OS temp directory: its root (home,
 * shims, logs, host config) and its working directory. Nothing of it sits inside this
 * repository, so neither the paths a host shows the model nor `which composio` lead the agent
 * to the suite's sources, fixtures and recorded answers. A directory of the same name under
 * `hostsCacheRoot/<variant>` receives the run's logs when the scope closes; the rest goes then,
 * the home included, because every home holds its own copy of the CLI. Nothing that exists is
 * reused or removed, so runs that share a variant name (trials, cases, two batches at once) never
 * touch each other's files.
 *
 * The home starts with the CLI's update-check state already written, as on the machine of
 * anyone who has used the CLI in the last day. Without it every variant's first `composio`
 * command asks GitHub's anonymous API for the release list, and a batch of variants from one IP
 * spends the 60 requests an hour that `composio setup --target claude` needs to install the
 * Claude Code skill.
 */
export const createLayout = (
  host: HostId,
  variant: string
): Effect.Effect<HostLayout, HostError, FileSystem.FileSystem | Scope.Scope> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const cache = yield* privateCacheDirectory(hostsCacheRoot).pipe(
      orSetupFailure(host, 'host-cache')
    );
    const runs = `${cache}/${variant}`;

    yield* fs.makeDirectory(runs, { recursive: true });
    const kept = yield* fs.makeTempDirectory({ directory: runs, prefix: 'run-' });
    // Removed with everything in it when the scope closes, after the logs are copied out below.
    const outside = yield* fs.realPath(
      yield* fs.makeTempDirectoryScoped({ directory: '/tmp', prefix: 'first-task-' })
    );
    const root = `${outside}/${kept.slice(kept.lastIndexOf('/') + 1)}`;
    const layout: HostLayout = {
      variant,
      root,
      home: `${root}/home`,
      bin: `${root}/bin`,
      logs: `${root}/logs`,
      work: `${outside}/work`,
      tmp: `${outside}/tmp`,
    };

    yield* Effect.addFinalizer(() =>
      Effect.ignore(fs.copy(layout.logs, `${kept}/logs`, { overwrite: true }))
    );
    // Codex refuses to start while CODEX_HOME names a directory that does not exist yet.
    const config = hostConfigDirectory(layout, host);

    for (const directory of [
      layout.home,
      layout.bin,
      layout.logs,
      layout.work,
      layout.tmp,
      config,
    ]) {
      yield* fs.makeDirectory(directory, { recursive: true });
    }

    yield* fs.makeDirectory(`${layout.home}/.composio`, { recursive: true });
    yield* fs.writeFileString(
      `${layout.home}/.composio/update-check.json`,
      JSON.stringify({
        lastChecked: new Date(yield* Clock.currentTimeMillis).toISOString(),
        latestVersion: pinnedCliVersion(),
      })
    );

    // `composio link`, `composio login` and a tool that needs a connection open a browser, and an
    // agent may do the same. A variant runs as the developer, so that page would open on their
    // screen and ask them for an account. The variant's `open` records the request and opens nothing.
    for (const opener of BROWSER_OPENERS) {
      yield* fs.writeFileString(
        `${layout.bin}/${opener}`,
        `#!/bin/sh\nprintf '%s\\n' "$*" >> ${shellQuote(`${layout.logs}/${BROWSER_LOG}`)}\nexit 0\n`
      );
      yield* fs.chmod(`${layout.bin}/${opener}`, 0o755);
    }

    return layout;
  }).pipe(orSetupFailure(host, 'clean-home'));

/**
 * Finds a program on the PATH of the process running the suite, as it is now. (`Bun.which`
 * without an explicit PATH keeps using the one the process started with.)
 */
export const onParentPath = (program: string): string | null =>
  Bun.which(program, { PATH: process.env.PATH ?? '' });

export interface LocatedBinary {
  /** The real file the shim executes. */
  readonly path: string;
  /** `path`: found on the developer's PATH. `mise`: installed by mise into this package's cache. */
  readonly source: 'path' | 'mise';
}

const miseEnvironment = (toolsRoot: string) => ({
  HOME: `${toolsRoot}/mise-home`,
  PATH: SYSTEM_PATH.join(':'),
  TERM: 'dumb',
  MISE_DATA_DIR: `${toolsRoot}/mise-data`,
  MISE_CACHE_DIR: `${toolsRoot}/mise-cache`,
  MISE_STATE_DIR: `${toolsRoot}/mise-state`,
  MISE_CONFIG_DIR: `${toolsRoot}/mise-config`,
  // An empty global config: the developer's own tools and its locked mode stay out of it.
  MISE_GLOBAL_CONFIG_FILE: `${toolsRoot}/mise-config/config.toml`,
  MISE_LOCKED: '0',
  MISE_YES: '1',
});

/** The developer's environment, without the names `process.env` types as possibly unset. */
const definedEnvironment = (): Readonly<Record<string, string>> =>
  Object.fromEntries(
    Object.entries(process.env).flatMap(([name, value]) =>
      value === undefined ? [] : [[name, value] as const]
    )
  );

/**
 * Installs the pinned host through mise into `hostToolsRoot` and returns the binary.
 * Nothing is activated globally: mise's data, cache, state and config all live in that directory.
 */
const locateWithMise = (
  host: HostConfig,
  mise: string,
  toolsRoot: string
): Effect.Effect<LocatedBinary, HostError, Platform> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;

    yield* Effect.gen(function* () {
      yield* fs.makeDirectory(`${toolsRoot}/mise-home`, { recursive: true });
      yield* fs.makeDirectory(`${toolsRoot}/mise-config`, { recursive: true });
      yield* fs.writeFileString(`${toolsRoot}/mise-config/config.toml`, '');
    }).pipe(orSetupFailure(host.id, 'mise-directories'));
    const located = yield* runStep(host.id, 'mise-install', {
      command: mise,
      args: ['x', `${host.binary}@${host.version}`, '--', 'sh', '-c', `command -v ${host.binary}`],
      env: miseEnvironment(toolsRoot),
      cwd: '/tmp',
      timeoutSeconds: 600,
    });
    const path = located.stdout.trim().split('\n').at(-1) ?? '';

    if (located.exitCode !== 0 || !path.startsWith('/')) {
      return yield* binaryNotInstalled(
        host.id,
        host.binary,
        `not on PATH, and \`mise x ${host.binary}@${host.version}\` failed: ${tail(located.stderr, 300)}`
      );
    }

    return {
      path: yield* fs.realPath(path).pipe(orSetupFailure(host.id, 'mise-install')),
      source: 'mise',
    };
  });

interface LocateOptions {
  readonly method: HostInstallation['method'];
  readonly allowMise: boolean;
  readonly skipPath?: boolean;
}

/**
 * Finds the host's real binary: on the developer's PATH, else through mise. The parent PATH is
 * read here only to find the file; the variant's PATH never contains it.
 */
export const locateHostBinary = (
  host: HostConfig,
  options: LocateOptions
): Effect.Effect<LocatedBinary, HostError, Platform> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const onPath = options.skipPath === true ? null : onParentPath(host.binary);

    if (onPath !== null) {
      // A mise shim is mise itself under the tool's name. Resolve the real binary through
      // `mise which` so a developer's installed version works inside a clean variant home.
      const real = yield* fs.realPath(onPath).pipe(Effect.orElseSucceed(() => onPath));

      if (!/(^|\/)mise$/.test(real)) return { path: onPath, source: 'path' as const };

      const resolved = yield* runStep(host.id, 'mise-which', {
        command: real,
        args: ['which', host.binary],
        env: definedEnvironment(),
        cwd: process.cwd(),
        timeoutSeconds: 15,
      }).pipe(Effect.orElseSucceed(() => null));
      const target = resolved !== null && resolved.exitCode === 0 ? resolved.stdout.trim() : '';

      if (target !== '' && !/(^|\/)mise$/.test(target)) {
        return { path: target, source: 'path' as const };
      }
    }

    if (options.method === 'path') {
      return yield* binaryNotInstalled(host.id, host.binary, 'not on PATH');
    }

    // An earlier run's mise install is reused without starting mise again.
    const toolsRoot = yield* privateCacheDirectory(hostToolsRoot).pipe(
      orSetupFailure(host.id, 'host-tools-cache')
    );
    const installed = `${toolsRoot}/mise-data/installs/${host.binary}/${host.version}`;

    for (const candidate of [`${installed}/${host.binary}`, `${installed}/bin/${host.binary}`]) {
      // On Linux, mise's npm layout has a directory named after the tool next to `bin/`.
      const isFile = yield* fs.stat(candidate).pipe(
        Effect.map(info => info.type === 'File'),
        Effect.orElseSucceed(() => false)
      );

      if (isFile) {
        return { path: candidate, source: 'mise' as const };
      }
    }

    const mise = onParentPath('mise');

    if (!options.allowMise || mise === null) {
      return yield* binaryNotInstalled(
        host.id,
        host.binary,
        mise === null ? 'not on PATH, and mise is not available to install it' : 'not on PATH'
      );
    }

    return yield* locateWithMise(host, mise, toolsRoot);
  });

export interface HostBinary extends LocatedBinary {
  readonly name: string;
  readonly version: string;
  /** Interpreters shimmed next to the host because its launcher is a script (`node` for Codex). */
  readonly interpreters: ReadonlyArray<string>;
}

const writeShim = (
  fs: FileSystem.FileSystem,
  directory: string,
  name: string,
  target: string
): Effect.Effect<void, unknown> =>
  Effect.gen(function* () {
    const shim = `${directory}/${name}`;

    yield* fs.writeFileString(shim, `#!/bin/sh\nexec ${shellQuote(target)} "$@"\n`);
    yield* fs.chmod(shim, 0o755);
  });

/**
 * Makes the host runnable inside the variant and checks its version against the config. Call this
 * before `installCli`: the installer only sets up hosts it finds.
 */
export const linkHostBinary = (
  layout: HostLayout,
  host: HostConfig,
  options: LocateOptions & { readonly enforceVersion: boolean }
): Effect.Effect<HostBinary, HostError, Platform> =>
  Effect.gen(function* () {
    const first = yield* linkLocated(layout, host, yield* locateHostBinary(host, options));
    // A host that updates itself in place (Claude Code does) can leave the developer's PATH on a
    // newer release than the pin. The pinned release is then installed through mise instead.
    const linked =
      options.enforceVersion &&
      first.version !== host.version &&
      first.source === 'path' &&
      options.allowMise &&
      options.method === 'path-or-mise'
        ? yield* linkLocated(
            layout,
            host,
            yield* locateHostBinary(host, { ...options, skipPath: true })
          )
        : first;

    if (options.enforceVersion && linked.version !== host.version) {
      return yield* versionMismatch(host.id, host.version, linked.version);
    }

    return linked;
  });

const linkLocated = (
  layout: HostLayout,
  host: HostConfig,
  located: LocatedBinary
): Effect.Effect<HostBinary, HostError, Platform> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const interpreters = yield* Effect.gen(function* () {
      yield* writeShim(fs, layout.bin, host.binary, located.path);
      const head = new TextDecoder().decode((yield* fs.readFile(located.path)).slice(0, 2));
      const node = head === '#!' ? onParentPath('node') : null;

      if (node === null) return [];

      yield* writeShim(fs, layout.bin, 'node', node);
      return ['node'];
    }).pipe(orSetupFailure(host.id, 'host-shim'));
    const reported = yield* runStep(host.id, 'host-version', {
      command: host.binary,
      args: ['--version'],
      env: baseEnvironment(layout, host.id),
      cwd: layout.work,
      timeoutSeconds: 60,
    });
    const version = versionIn(reported.stdout) ?? versionIn(reported.stderr);

    if (reported.exitCode !== 0 || version === null) {
      return yield* binaryNotInstalled(
        host.id,
        host.binary,
        `\`${host.binary} --version\` exited ${reported.exitCode}: ${tail(reported.stderr || reported.stdout, 300)}`
      );
    }

    return { ...located, name: host.binary, version, interpreters };
  });

/** What the release publishes for this platform, checked once per tag and cached. */
export const ReleaseFacts = Schema.Struct({
  releaseTag: Schema.String,
  archiveName: Schema.String,
  /** The line of the release's `checksums.txt` for `archiveName`, verbatim. */
  checksumLine: Schema.String,
  /** sha256 of the archive this machine downloaded. */
  archiveSha256: Schema.String,
  archiveMatchesChecksum: Schema.Boolean,
  /** sha256 of the `composio` executable inside that archive. */
  binarySha256: Schema.String,
});
export type ReleaseFacts = typeof ReleaseFacts.Type;

export const releaseArchiveName = (): string => {
  const arch = process.arch === 'arm64' ? 'aarch64' : 'x64';

  return `composio-${process.platform === 'darwin' ? 'darwin' : 'linux'}-${arch}.zip`;
};

/** The archive's line in a `checksums.txt` body (`<sha256>  <name>`), or null when it has none. */
export const checksumLineFor = (checksums: string, archiveName: string): string | null =>
  checksums
    .split('\n')
    .map(line => line.trim())
    .find(line => line.split(/\s+/)[1] === archiveName) ?? null;

const releaseAsset = (name: string): string =>
  `https://github.com/ComposioHQ/composio/releases/download/${firstTaskConfig.cli.releaseTag}/${name}`;

const ReleaseFactsJson = Schema.fromJsonString(ReleaseFacts);

/** Variants that start together check the release one at a time: the first downloads it, the rest read its cache. */
const checkingRelease = Semaphore.makeUnsafe(1);

/**
 * Downloads the release archive independently of the installer, compares it with the published
 * checksum, and hashes the executable inside. A variant's installed binary is then compared with
 * that hash, which ties what ran to what the release published.
 */
export const releaseFacts = (
  host: HostId,
  /** Where the checked facts are cached. Only a test names another place. */
  cacheRoot: string = hostToolsRoot
): Effect.Effect<ReleaseFacts, HostError, Platform | HttpClient.HttpClient> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const tag = firstTaskConfig.cli.releaseTag;
    const root = yield* privateCacheDirectory(cacheRoot);
    const directory = `${root}/release/${tag.replace(/[^0-9A-Za-z.-]+/g, '_')}`;
    const cached = `${directory}/facts.json`;
    const archiveName = releaseArchiveName();

    if (yield* fs.exists(cached)) {
      const facts = yield* Effect.option(
        Effect.flatMap(fs.readFileString(cached), Schema.decodeUnknownEffect(ReleaseFactsJson))
      );

      if (Option.isSome(facts) && facts.value.archiveName === archiveName) return facts.value;
    }

    const client = (yield* HttpClient.HttpClient).pipe(HttpClient.filterStatusOk);
    const checksums = yield* Effect.flatMap(client.get(releaseAsset('checksums.txt')), r => r.text);
    const checksumLine = checksumLineFor(checksums, archiveName);

    if (checksumLine === null) {
      return yield* publishedSetupFailed(
        host,
        'release-checksum',
        `checksums.txt of ${tag} has no line for ${archiveName}`,
        tail(checksums, 300)
      );
    }

    const archive = new Uint8Array(
      yield* Effect.flatMap(client.get(releaseAsset(archiveName)), r => r.arrayBuffer)
    );
    const archiveSha256 = sha256Hex(archive);

    // The archive is unpacked in a directory of this call's own, removed when the call ends:
    // another process checking the same release shares no file with it.
    yield* fs.makeDirectory(directory, { recursive: true });
    const scratch = yield* fs.makeTempDirectoryScoped({ directory, prefix: 'checking-' });

    yield* fs.makeDirectory(`${scratch}/bundle`);
    yield* fs.writeFile(`${scratch}/${archiveName}`, archive);
    const unzip = yield* run({
      command: '/usr/bin/unzip',
      args: ['-oq', `${scratch}/${archiveName}`, '-d', `${scratch}/bundle`],
      env: { PATH: SYSTEM_PATH.join(':') },
      cwd: scratch,
      timeout: '120 seconds',
    });

    if (unzip.exitCode !== 0) return yield* Effect.fail(`unzip failed: ${tail(unzip.stderr)}`);

    const binary = `${scratch}/bundle/${archiveName.replace(/\.zip$/, '')}/composio`;
    const facts: ReleaseFacts = {
      releaseTag: tag,
      archiveName,
      checksumLine,
      archiveSha256,
      archiveMatchesChecksum: checksumLine.split(/\s+/)[0] === archiveSha256,
      binarySha256: sha256Hex(yield* fs.readFile(binary)),
    };

    // The facts take their cached name in one rename, so a reader finds the whole file or none.
    yield* fs.writeFileString(
      `${scratch}/facts.json`,
      yield* Schema.encodeEffect(ReleaseFactsJson)(facts)
    );
    yield* fs.rename(`${scratch}/facts.json`, cached);
    return facts;
  }).pipe(Effect.scoped, checkingRelease.withPermits(1), orSetupFailure(host, 'release-checksum'));

/** What curl and the installer print when the release cannot be reached at all. */
const INSTALLER_OFFLINE =
  /could not resolve host|failed to connect|connection (?:timed out|refused|reset)|network is unreachable|curl: \((?:5|6|7|28|35|56)\)/i;

/**
 * What the CLI's `composio setup` prints when GitHub's API refused it a release. The CLI
 * reports a rate-limited (403 or 429) answer as "Release <tag> not found (HTTP 403)"; the
 * anonymous quota is per IP, so this machine running out of it is not the product failing.
 */
const INSTALLER_GITHUB_RATE_LIMITED =
  /(?:not found|releases from GitHub) \(HTTP (?:403|429)\)|API rate limit exceeded/i;

export interface CliInstall {
  readonly releaseTag: string;
  readonly version: string;
  /** `<home>/.composio/composio`: the executable the entry point links to. */
  readonly binaryPath: string;
  readonly binarySha256: string;
  readonly release: ReleaseFacts;
  /**
   * True when the installed executable is byte-identical to the one in the release archive.
   * `installCli` fails on any other, so an install that is returned always says true.
   */
  readonly binaryMatchesRelease: boolean;
  /** The published one-liner this install is equivalent to. */
  readonly command: string;
  readonly pluginSetup: 'default' | 'opt-out';
  readonly installerSha256: string;
}

/** The documented command for a condition, as a user would paste it. */
export const publishedInstallCommand = (condition: HostCondition): string => {
  const { installer, pluginOptOutEnv, releaseTag } = firstTaskConfig.cli;
  const shell =
    condition === 'no-plugin' || condition === 'no-skills' ? `${pluginOptOutEnv}=0 sh` : 'sh';

  return `curl -fsSL ${installer} | ${shell} -s -- ${releaseTag}`;
};

/**
 * Runs the published installer in the variant: default plugin setup for `plugin` (and for hosts
 * that have no plugin, where setup finds nothing to do), the documented opt-out for
 * `no-plugin`. The installer script is fetched once and piped to `sh`, as the docs show.
 */
const OrgList = Schema.fromJsonString(
  Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.optional(Schema.String) }))
);

/**
 * Chooses the organisation the CLI works in, which `composio login` asks a person to do in the
 * browser. A user key in the environment authenticates the CLI and selects no organisation, and
 * every command that needs a project then stops at "No current org configured". The variant takes
 * the key's organisation when it has exactly one, with the published `orgs switch`, which
 * writes the choice into the variant's own home. A logged-out variant is left as it is.
 */
export const selectOrg = (params: {
  readonly layout: HostLayout;
  readonly host: HostConfig;
  readonly composio: ComposioTarget;
}): Effect.Effect<string | null, HostError, Platform> =>
  Effect.gen(function* () {
    const { layout, host, composio } = params;

    if (composio.userKey === null) return null;

    const env = { ...baseEnvironment(layout, host.id), ...composioEnvironment(composio) };
    const listed = yield* runStep(host.id, 'composio-orgs-list', {
      command: 'composio',
      args: ['orgs', 'list'],
      env,
      cwd: layout.work,
      timeoutSeconds: 60,
    });
    const json = listed.stdout.split('\n').find(line => line.trimStart().startsWith('[')) ?? '';
    const orgs = yield* Effect.option(Schema.decodeUnknownEffect(OrgList)(json));

    if (listed.exitCode !== 0 || Option.isNone(orgs)) {
      return yield* setupFailed(
        host.id,
        'composio-orgs-list',
        `\`composio orgs list\` exited ${listed.exitCode} and listed no organisation`,
        tail(listed.stderr || listed.stdout, 300)
      );
    }

    const [only, ...others] = orgs.value;

    if (only === undefined || others.length > 0) {
      return yield* setupFailed(
        host.id,
        'composio-orgs-list',
        `the user key belongs to ${orgs.value.length} organisations; the variant needs exactly one to choose without a person`
      );
    }

    const switched = yield* runStep(host.id, 'composio-orgs-switch', {
      command: 'composio',
      args: ['orgs', 'switch', '--org-id', only.id],
      env,
      cwd: layout.work,
      timeoutSeconds: 60,
    });

    if (switched.exitCode !== 0) {
      return yield* setupFailed(
        host.id,
        'composio-orgs-switch',
        `\`composio orgs switch\` exited ${switched.exitCode}`,
        tail(switched.stderr || switched.stdout, 300)
      );
    }

    return only.id;
  });

export const installCli = (params: {
  readonly layout: HostLayout;
  readonly host: HostConfig;
  readonly condition: HostCondition;
  readonly composio: ComposioTarget;
  /** Where the release facts are cached. Only a test names another place. */
  readonly releaseCacheRoot?: string;
}): Effect.Effect<CliInstall, HostError, Platform | HttpClient.HttpClient> =>
  Effect.gen(function* () {
    const { layout, host, condition } = params;
    const fs = yield* FileSystem.FileSystem;
    const { installer, pluginOptOutEnv, releaseTag } = firstTaskConfig.cli;
    const release = yield* releaseFacts(host.id, params.releaseCacheRoot);

    if (!release.archiveMatchesChecksum) {
      return yield* publishedSetupFailed(
        host.id,
        'release-checksum',
        `${release.archiveName} hashes to ${release.archiveSha256}, the release publishes ${release.checksumLine}`
      );
    }

    const script = yield* (yield* HttpClient.HttpClient)
      .pipe(HttpClient.filterStatusOk)
      .get(installer)
      .pipe(
        Effect.flatMap((response: HttpClientResponse.HttpClientResponse) => response.text),
        orSetupFailure(host.id, 'composio-installer-download')
      );
    const optOut = condition === 'no-plugin' || condition === 'no-skills';
    const installed = yield* runStep(host.id, 'composio-installer', {
      command: '/bin/sh',
      args: ['-s', '--', releaseTag],
      stdin: script,
      // No user key here: the installer and `composio setup` need none, and login is a separate step.
      env: {
        ...baseEnvironment(layout, host.id),
        ...composioEnvironment({ ...params.composio, userKey: null }),
        ...(optOut && { [pluginOptOutEnv]: '0' }),
      },
      cwd: layout.work,
      timeoutSeconds: 600,
    });

    yield* fs
      .writeFileString(
        `${layout.logs}/composio-installer.log`,
        `${installed.stdout}\n--- stderr ---\n${installed.stderr}`
      )
      .pipe(orSetupFailure(host.id, 'installer-log'));

    if (installed.exitCode !== 0) {
      const output = tail(installed.stderr || installed.stdout);
      const printed = `${installed.stderr}\n${installed.stdout}`;

      // The installer downloads the release itself: when it could not reach it, the network failed, not the setup.
      if (INSTALLER_OFFLINE.test(printed)) {
        return yield* setupFailed(
          host.id,
          'composio-installer-network',
          `the published installer exited ${installed.exitCode} without reaching the release`,
          output
        );
      }

      if (INSTALLER_GITHUB_RATE_LIMITED.test(printed)) {
        return yield* setupFailed(
          host.id,
          'composio-installer-github-rate-limit',
          `the published installer exited ${installed.exitCode}: GitHub's API refused a release request, and its anonymous quota for this IP is likely spent`,
          output
        );
      }

      return yield* publishedSetupFailed(
        host.id,
        'composio-installer',
        `the published installer exited ${installed.exitCode}`,
        output
      );
    }

    const binaryPath = `${layout.home}/.composio/composio`;
    const binarySha256 = yield* fs.readFile(binaryPath).pipe(
      Effect.map(sha256Hex),
      Effect.mapError(() =>
        publishedSetupFailed(
          host.id,
          'composio-binary',
          'the installer exited 0 but left no ~/.composio/composio',
          tail(installed.stderr || installed.stdout)
        )
      )
    );

    if (binarySha256 !== release.binarySha256) {
      return yield* publishedSetupFailed(
        host.id,
        'composio-binary-checksum',
        `the installed executable hashes to ${binarySha256}; ${release.archiveName} of the release holds ${release.binarySha256}`
      );
    }

    const env = {
      ...baseEnvironment(layout, host.id),
      ...composioEnvironment({ ...params.composio, userKey: null }),
    };
    const entryPoint = Bun.which('composio', { PATH: env.PATH ?? '' });
    const resolved =
      entryPoint === null
        ? null
        : yield* fs.realPath(entryPoint).pipe(Effect.orElseSucceed(() => null));

    if (entryPoint !== `${layout.home}/.local/bin/composio` || resolved !== binaryPath) {
      return yield* publishedSetupFailed(
        host.id,
        'composio-binary-checksum',
        'composio on the variant PATH must resolve from ~/.local/bin/composio to the verified ~/.composio/composio'
      );
    }

    const reported = yield* runStep(host.id, 'composio-version', {
      command: entryPoint,
      args: ['--version'],
      env,
      cwd: layout.work,
      timeoutSeconds: 60,
    }).pipe(
      // The entry point the installer put on PATH is what could not be started.
      Effect.mapError(error =>
        publishedSetupFailed(
          host.id,
          'composio-version',
          'the installed `composio` entry point could not be run',
          error.message
        )
      )
    );
    const version = versionIn(reported.stdout);

    if (reported.exitCode !== 0 || version === null) {
      return yield* publishedSetupFailed(
        host.id,
        'composio-version',
        `\`composio --version\` exited ${reported.exitCode} through the installed entry point`,
        tail(reported.stderr || reported.stdout)
      );
    }

    if (`@composio/cli@${version}` !== releaseTag) {
      return yield* publishedSetupFailed(
        host.id,
        'composio-version',
        `the installer was asked for ${releaseTag} and the installed CLI reports @composio/cli@${version}`,
        tail(reported.stdout)
      );
    }

    if (optOut) {
      // Ensure no standalone Composio skill leaks into `no-plugin` or `no-skills` variants.
      for (const skillPath of [
        `${layout.home}/.agents/skills/composio-cli`,
        `${hostConfigDirectory(layout, host.id)}/skills/composio-cli`,
      ]) {
        yield* fs.remove(skillPath, { recursive: true, force: true }).pipe(Effect.ignore);
      }
    }

    return {
      releaseTag,
      version,
      binaryPath,
      binarySha256,
      release,
      binaryMatchesRelease: true,
      command: publishedInstallCommand(condition),
      pluginSetup: optOut ? 'opt-out' : 'default',
      installerSha256: sha256Hex(new TextEncoder().encode(script)),
    };
  });
