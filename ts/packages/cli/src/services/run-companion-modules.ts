// Companion-module asset resolution and self-repair helpers shared by the CLI runtime,
// the bundled `composio run` companion modules, and the binary build scripts. Every
// helper is an Effect over the @effect/platform FileSystem/Path services; consumers
// outside the CLI runtime (companion runtimes, scripts) provide their own platform layers.
import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import type { PlatformError, Duration } from 'effect';
import { Data, Effect, Option, Schema, Stream } from 'effect';
import { ChildProcess } from 'effect/process';
import { ChildProcessSpawner } from 'effect/process/ChildProcessSpawner';
import semver from 'semver';
import { extractZipSafely } from 'src/utils/extract-zip-safely';
import { APP_VERSION, IS_RELEASE_BUILD } from 'src/constants';
import { GitHubRelease, releasesApiUrl } from 'src/effects/resolve-cli-release';
import { VERIFY_CERTIFICATES } from 'src/effects/verify-certificates';
import { GITHUB_CONFIG } from 'src/config';
import { atomicReplaceFile } from 'src/utils/atomic-replace';
import { parseChecksumsText, publishedSha256, sha256Hex } from 'src/utils/checksums';
import { CLI_RELEASE_TAG_PREFIX } from 'src/utils/cli-release-version';
import {
  archiveLargerThanSigned,
  ensureUnsignedAllowed,
  fetchVerifiedManifest,
  manifestLocation,
  readAtMost,
  readSignedFileResponse,
  signedArchive,
  SignedFileFetchError,
  SignedReleaseVerifiers,
  verifySignedArchive,
  type FetchSignedFile,
} from './signed-release';
import { acquireInstallLock, waitingForWriterMessage } from './install-lock';

// Modules the binary build bundles separately (`dist/<name>.mjs` next to the
// executable) instead of into the executable itself. The first one is what
// `composio run` preloads into the script it spawns. The last one is loaded into
// the CLI's own process, on demand, through `loadInstalledCompanionModule`: it
// carries the TypeScript compiler, which was 44% of the executable's JavaScript
// and cost every command parse time even though only `generate` and `run`
// reach it.
export const RUN_COMPANION_MODULE_BASENAMES: ReadonlyArray<string> = [
  'run-helpers-runtime',
  'generation-runtime',
];

export const RUN_COMPANION_MODULE_FILENAMES = RUN_COMPANION_MODULE_BASENAMES.map(
  name => `${name}.mjs`
);

export const RUN_COMPANION_RELEASE_TAG_FILENAME = 'release-tag.txt';

export const RELEASE_MANIFEST_FILENAME = 'release-manifest.json';

export const RELEASE_MANIFEST_SCHEMA_VERSION = 1;

// Paths the removed `experimental_subAgent` helper used to ship. Release archives
// keep them as zero-byte files because every stable CLI from 0.2.12 to 0.4.2
// verifies a downloaded upgrade package against its own copy of this list, by
// existence only, and refuses a package that lacks any of them.
//
// Frozen: nothing derives it from live code, so it must not change while those
// clients can still upgrade. It stays out of `RUN_COMPANION_MODULE_BASENAMES`,
// which drives the bundler; packaging is the only writer, so installs and source
// checkouts never require these files.
// `.github/scripts/cli-release/verify-archive-companions.sh` carries the same list.
export const RUN_COMPANION_LEGACY_PLACEHOLDER_RELATIVE_PATHS: ReadonlyArray<string> = [
  'run-subagent-shared.mjs',
  'run-subagent-acp.mjs',
  'run-subagent-legacy.mjs',
  'run-subagent-output-mcp.mjs',
  'acp-adapters/claude-code-acp.mjs',
  'acp-adapters/cli.js',
  'acp-adapters/codex/darwin-arm64/codex-acp',
  'acp-adapters/codex/darwin-x64/codex-acp',
  'acp-adapters/codex/linux-arm64/codex-acp',
  'acp-adapters/codex/linux-x64/codex-acp',
];

const isArchiveRelativePath = (value: string): boolean =>
  !value.startsWith('/') &&
  !value.includes('\\') &&
  !/^[A-Za-z]:/.test(value) &&
  value.split('/').every(segment => segment !== '' && segment !== '.' && segment !== '..');

const ArchiveRelativePath = Schema.String.check(
  Schema.makeFilter(isArchiveRelativePath, {
    expected: 'a relative POSIX path with no empty, "." or ".." segments',
  })
);

const isSortedAndUnique = (values: ReadonlyArray<string>): boolean =>
  values.every((value, index) => index === 0 || values[index - 1]! < value);

/**
 * What a release archive says it contains, written by packaging as
 * `release-manifest.json` next to the executable. A client that reads it checks
 * the download against `companions` instead of the companion names compiled
 * into itself, so a later archive can drop a file without breaking upgrades.
 *
 * Adding a field keeps schema version 1, since decoding ignores unknown keys. A
 * change an older reader would misread bumps the version, and a client refuses a
 * version it does not know.
 */
export const ReleaseManifest = Schema.Struct({
  schemaVersion: Schema.Literal(RELEASE_MANIFEST_SCHEMA_VERSION),
  /** The earliest CLI version that may upgrade to this archive. */
  minimumUpgradeFrom: Schema.String.check(
    Schema.makeFilter(value => semver.valid(value) === value, { expected: 'a semver version' })
  ),
  companions: Schema.NonEmptyArray(ArchiveRelativePath).check(
    Schema.makeFilter(isSortedAndUnique, { expected: 'sorted, unique paths' })
  ),
});
export type ReleaseManifest = typeof ReleaseManifest.Type;

const ReleaseManifestVersion = Schema.fromJsonString(
  Schema.Struct({ schemaVersion: Schema.Unknown })
);
const ReleaseManifestFromJson = Schema.fromJsonString(ReleaseManifest);

export class ReleaseManifestError extends Data.TaggedError('services/ReleaseManifestError')<{
  readonly message: string;
  readonly cause?: unknown;
}> {}

export type ArchiveCompanions = Data.TaggedEnum<{
  Manifest: { readonly manifest: ReleaseManifest; readonly relativePaths: ReadonlyArray<string> };
  CompiledNames: { readonly relativePaths: ReadonlyArray<string> };
}>;
export const ArchiveCompanions = Data.taggedEnum<ArchiveCompanions>();

const manifestError = (message: string) => (cause: unknown) =>
  new ReleaseManifestError({ message, cause });

const decodeReleaseManifest = (
  text: string
): Effect.Effect<ReleaseManifest, ReleaseManifestError> =>
  Effect.gen(function* () {
    const { schemaVersion } = yield* Schema.decodeUnknownEffect(ReleaseManifestVersion)(text).pipe(
      Effect.mapError(manifestError(`${RELEASE_MANIFEST_FILENAME} is not valid JSON`))
    );

    if (schemaVersion !== RELEASE_MANIFEST_SCHEMA_VERSION) {
      return yield* new ReleaseManifestError({
        message: `${RELEASE_MANIFEST_FILENAME} has schema version ${String(schemaVersion)}, which this CLI cannot read`,
      });
    }

    return yield* Schema.decodeUnknownEffect(ReleaseManifestFromJson)(text).pipe(
      Effect.mapError(manifestError(`${RELEASE_MANIFEST_FILENAME} is invalid`))
    );
  });

/**
 * Resolves what the release package extracted at `packageDir` provides. A
 * manifest that is present but unreadable or invalid fails: the archive is
 * broken, and guessing from compiled names could install a partial release.
 */
export const resolveArchiveCompanions = (
  packageDir: string
): Effect.Effect<ArchiveCompanions, ReleaseManifestError, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const manifestText = yield* fs
      .readFileString(path.join(packageDir, RELEASE_MANIFEST_FILENAME), 'utf8')
      .pipe(
        Effect.map(Option.some),
        Effect.catchReason('PlatformError', 'NotFound', () => Effect.succeed(Option.none())),
        Effect.mapError(manifestError(`Cannot read ${RELEASE_MANIFEST_FILENAME}`))
      );

    if (Option.isNone(manifestText)) {
      return ArchiveCompanions.CompiledNames({
        relativePaths: yield* collectExpectedRunCompanionAssetRelativePaths(packageDir),
      });
    }

    const manifest = yield* decodeReleaseManifest(manifestText.value);

    return ArchiveCompanions.Manifest({ manifest, relativePaths: manifest.companions });
  });

export class RunCompanionRepairError extends Data.TaggedError('services/RunCompanionRepairError')<{
  readonly message: string;
  readonly cause?: unknown;
}> {}

const relativeImportPattern =
  /(?:import\s+(?:[^'"]+?\s+from\s+)?|export\s+(?:\*\s+from\s+|\{[^}]+\}\s+from\s+)|import\s*\()\s*["'](\.{1,2}\/[^"']+?\.mjs)["']/g;

const isImportGraphFile = (relativePath: string) => /\.(?:m?js|ts)$/.test(relativePath);

const fileExists = (fs: FileSystem.FileSystem, filePath: string) =>
  fs.exists(filePath).pipe(Effect.orElseSucceed(() => false));

export const isBunVirtualPath = (filePath: string): boolean =>
  /^(?:\/?[A-Za-z]:)?[/\\]\$bunfs[/\\]/.test(filePath) ||
  /^\/?[A-Za-z]:[/\\]~BUN[/\\]/.test(filePath);

const filePathFromUrl = (path: Path.Path, url: string): Effect.Effect<string> =>
  Schema.decodeUnknownEffect(Schema.URLFromString)(url).pipe(
    Effect.flatMap(path.fromFileUrl),
    Effect.orDie
  );

const collectRelativeImportPaths = ({
  fs,
  path,
  rootDir,
  relativePath,
  collected,
  recordMissingPaths = false,
}: {
  fs: FileSystem.FileSystem;
  path: Path.Path;
  rootDir: string;
  relativePath: string;
  collected: Set<string>;
  recordMissingPaths?: boolean;
}): Effect.Effect<void> =>
  Effect.gen(function* () {
    const normalizedRelativePath = relativePath.replaceAll(path.sep, '/');

    if (collected.has(normalizedRelativePath)) {
      return;
    }

    const absolutePath = path.join(rootDir, normalizedRelativePath);
    const exists = yield* fileExists(fs, absolutePath);

    if (!exists && !recordMissingPaths) {
      return;
    }

    collected.add(normalizedRelativePath);

    if (!exists) {
      return;
    }

    if (!isImportGraphFile(normalizedRelativePath)) {
      return;
    }

    const source = yield* Effect.orDie(fs.readFileString(absolutePath, 'utf8'));

    for (const match of source.matchAll(relativeImportPattern)) {
      const specifier = match[1];

      if (!specifier) {
        continue;
      }

      const dependencyRelativePath = path
        .relative(rootDir, path.resolve(path.dirname(absolutePath), specifier))
        .replaceAll(path.sep, '/');

      yield* collectRelativeImportPaths({
        fs,
        path,
        rootDir,
        relativePath: dependencyRelativePath,
        collected,
        recordMissingPaths,
      });
    }
  });

/**
 * Relative paths an install rooted at `rootDir` is expected to contain: the
 * companion wrappers and every relative import reachable from them.
 */
export const collectExpectedRunCompanionAssetRelativePaths = (
  rootDir: string
): Effect.Effect<ReadonlyArray<string>, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const collected = new Set<string>();

    for (const fileName of RUN_COMPANION_MODULE_FILENAMES) {
      yield* collectRelativeImportPaths({
        fs,
        path,
        rootDir,
        relativePath: fileName,
        collected,
        recordMissingPaths: true,
      });
    }

    return [...collected].sort();
  });

export const resolveBinaryAssetName = ({
  platform = process.platform,
  arch = process.arch,
}: {
  platform?: NodeJS.Platform;
  arch?: string;
}) => {
  switch (`${platform}-${arch}`) {
    case 'darwin-arm64':
      return 'composio-darwin-aarch64.zip';
    case 'darwin-x64':
      return 'composio-darwin-x64.zip';
    case 'linux-x64':
      return 'composio-linux-x64.zip';
    case 'linux-arm64':
      return 'composio-linux-aarch64.zip';
    case 'win32-arm64':
      return 'composio-windows-aarch64.zip';
    case 'win32-x64':
      return 'composio-windows-x64.zip';
    default:
      return undefined;
  }
};

const readTextFileIfPresent = (fs: FileSystem.FileSystem, filePath: string) =>
  Effect.gen(function* () {
    const exists = yield* fileExists(fs, filePath);

    if (!exists) {
      return undefined;
    }

    const value = (yield* Effect.orDie(fs.readFileString(filePath, 'utf8'))).trim();

    return value.length > 0 ? value : undefined;
  });

export const readInstalledReleaseTag = (
  execPath: string
): Effect.Effect<string | undefined, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;

    return yield* readTextFileIfPresent(
      fs,
      path.join(path.dirname(execPath), RUN_COMPANION_RELEASE_TAG_FILENAME)
    );
  });

export const normalizeCliReleaseVersion = (releaseIdentifier: string): string => {
  const trimmed = releaseIdentifier.trim();

  if (trimmed.startsWith(CLI_RELEASE_TAG_PREFIX)) {
    return trimmed.slice(CLI_RELEASE_TAG_PREFIX.length);
  }

  if (/^v\d+\.\d+\.\d+(?:[-+].*)?$/.test(trimmed)) {
    return trimmed.slice(1);
  }

  return trimmed;
};

export const normalizeCliReleaseTag = (releaseIdentifier: string): string =>
  `${CLI_RELEASE_TAG_PREFIX}${normalizeCliReleaseVersion(releaseIdentifier)}`;

export const resolveInstalledCliVersion = (
  execPath: string,
  fallbackVersion: string
): Effect.Effect<string, never, FileSystem.FileSystem | Path.Path> =>
  Effect.map(readInstalledReleaseTag(execPath), releaseTag =>
    normalizeCliReleaseVersion(releaseTag ?? fallbackVersion)
  );

export const resolveInstalledCliReleaseTag = (
  execPath: string,
  fallbackVersion: string
): Effect.Effect<string, never, FileSystem.FileSystem | Path.Path> =>
  Effect.map(readInstalledReleaseTag(execPath), releaseTag =>
    normalizeCliReleaseTag(releaseTag ?? fallbackVersion)
  );

export const resolveRunningCliVersion = (
  execPath: string,
  appVersion: string,
  isReleaseBuild = IS_RELEASE_BUILD
): Effect.Effect<string, never, FileSystem.FileSystem | Path.Path> =>
  isReleaseBuild
    ? Effect.succeed(normalizeCliReleaseVersion(appVersion))
    : resolveInstalledCliVersion(execPath, appVersion);

export const resolveRecordedRunningCliVersion = (
  execPath: string,
  appVersion: string,
  isReleaseBuild = IS_RELEASE_BUILD
): Effect.Effect<Option.Option<string>, never, FileSystem.FileSystem | Path.Path> =>
  isReleaseBuild
    ? Effect.succeed(Option.some(normalizeCliReleaseVersion(appVersion)))
    : Effect.map(readInstalledReleaseTag(execPath), releaseTag =>
        Option.map(Option.fromNullishOr(releaseTag), normalizeCliReleaseVersion)
      );

export const resolveRunningCliReleaseTag = (
  execPath: string,
  appVersion: string,
  isReleaseBuild = IS_RELEASE_BUILD
): Effect.Effect<string, never, FileSystem.FileSystem | Path.Path> =>
  Effect.map(
    resolveRunningCliVersion(execPath, appVersion, isReleaseBuild),
    normalizeCliReleaseTag
  );

export const writeInstalledReleaseTag = (
  installDir: string,
  releaseTag: string
): Effect.Effect<void, PlatformError.PlatformError, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;

    yield* fs.writeFileString(
      path.join(installDir, RUN_COMPANION_RELEASE_TAG_FILENAME),
      `${releaseTag}\n`
    );
  });

/**
 * The companion wrappers and their import graph, listed when missing.
 *
 * `composio run` preloads `run-helpers-runtime` into the spawned child, and the
 * CLI loads the in-process ones on demand, so a missing one really is a broken
 * install and justifies the self-repair download.
 */
export const listMissingInstalledRunCompanionModules = (
  execPath: string
): Effect.Effect<ReadonlyArray<string>, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const installDirectory = path.dirname(execPath);
    const expectedRelativePaths =
      yield* collectExpectedRunCompanionAssetRelativePaths(installDirectory);

    return yield* Effect.filter(expectedRelativePaths, relativePath =>
      Effect.map(fileExists(fs, path.join(installDirectory, relativePath)), exists => !exists)
    );
  });

/**
 * The files one companion needs next to the executable: its wrapper and every
 * relative import reachable from it, listed when missing.
 */
const listMissingInstalledCompanionModuleFiles = (
  execPath: string,
  baseName: string
): Effect.Effect<ReadonlyArray<string>, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const installDirectory = path.dirname(execPath);
    const collected = new Set<string>();

    yield* collectRelativeImportPaths({
      fs,
      path,
      rootDir: installDirectory,
      relativePath: `${baseName}.mjs`,
      collected,
      recordMissingPaths: true,
    });
    return yield* Effect.filter([...collected], relativePath =>
      Effect.map(fileExists(fs, path.join(installDirectory, relativePath)), exists => !exists)
    );
  });

const fetchGitHubJson = async <A, I>(
  schema: Schema.Codec<A, I>,
  {
    url,
    accessToken,
    fetchErrorMessage,
  }: {
    url: string;
    accessToken?: string;
    fetchErrorMessage: string;
  }
): Promise<A> => {
  const headers = new Headers({
    Accept: 'application/vnd.github+json',
    'User-Agent': 'composio-cli-run-repair',
  });

  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);

  const response = await fetch(url, { ...VERIFY_CERTIFICATES, headers });

  if (!response.ok) {
    const body = await response.text().catch(() => '');

    throw new Error(`${fetchErrorMessage} (HTTP ${response.status}${body ? `: ${body}` : ''})`);
  }

  return Schema.decodeUnknownPromise(schema)(await response.json());
};

const fetchChecksums = async ({
  release,
  accessToken,
}: {
  release: GitHubRelease;
  accessToken?: string;
}) => {
  const checksumsAsset = release.assets.find(asset => asset.name === 'checksums.txt');

  if (!checksumsAsset) {
    return undefined;
  }

  const response = await fetch(checksumsAsset.browser_download_url, {
    ...VERIFY_CERTIFICATES,
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
  });

  if (!response.ok) {
    return undefined;
  }

  return parseChecksumsText(await response.text());
};

const verifyChecksum = async ({
  data,
  expectedHash,
  fileName,
}: {
  data: Uint8Array;
  expectedHash: string;
  fileName: string;
}) => {
  const actualHash = await sha256Hex(data);

  if (actualHash !== expectedHash) {
    throw new Error(
      `Checksum mismatch while repairing ${fileName}\n  Expected: ${expectedHash}\n  Actual:   ${actualHash}`
    );
  }
};

const toRepairError = (error: unknown) =>
  new RunCompanionRepairError({
    message: error instanceof Error ? error.message : String(error),
    cause: error,
  });

// COMPOSIO_GITHUB_TAG pins the release used for self-repair.
const resolveRepairReleaseTag = ({
  pinnedTag,
  execPath,
  appVersion,
  isReleaseBuild,
}: {
  pinnedTag: string | undefined;
  execPath: string;
  appVersion: string;
  isReleaseBuild: boolean;
}) =>
  pinnedTag === undefined
    ? resolveRunningCliReleaseTag(execPath, appVersion, isReleaseBuild)
    : Effect.succeed(pinnedTag);

/**
 * Runs `<execPath> --version` with telemetry off and returns its exit code and stdout. Fails when
 * it cannot start or does not finish within `timeout`.
 */
export const probeExecutableVersion = (execPath: string, timeout: Duration.Input) =>
  Effect.gen(function* () {
    const spawner = yield* ChildProcessSpawner;
    const probe = yield* spawner.spawn(
      ChildProcess.make(execPath, ['--version'], {
        env: { COMPOSIO_CLI_TELEMETRY_DISABLED: '1' },
        extendEnv: true,
      })
    );

    return yield* Effect.all(
      {
        exitCode: probe.exitCode,
        stdout: Stream.mkString(
          Stream.decodeText(probe.stdout.pipe(Stream.drainFork(probe.stderr)))
        ),
      },
      { concurrency: 'unbounded' }
    );
  }).pipe(Effect.scoped, Effect.timeout(timeout));

/** The version the executable at `execPath` reports, or None when it doesn't answer. */
export const readExecutableVersion = (
  execPath: string
): Effect.Effect<Option.Option<string>, never, ChildProcessSpawner> =>
  probeExecutableVersion(execPath, '10 seconds').pipe(
    Effect.option,
    Effect.map(
      Option.flatMap(({ stdout }) => {
        const version = normalizeCliReleaseVersion(stdout);

        return semver.valid(version) === null ? Option.none() : Option.some(version);
      })
    )
  );

/**
 * Refuses to repair an install whose tag names another version than the running one: another
 * release owns it now, and its files would not match this process. The exception is an
 * executable on disk that still reports the running version, left by a swap that stopped
 * before replacing it; the repair then restores this version's files and tag.
 */
const ensureInstallRunsThisVersion = ({
  execPath,
  appVersion,
  isReleaseBuild,
}: {
  execPath: string;
  appVersion: string;
  isReleaseBuild: boolean;
}): Effect.Effect<
  void,
  RunCompanionRepairError,
  FileSystem.FileSystem | Path.Path | ChildProcessSpawner
> =>
  Effect.gen(function* () {
    // A source build has no release version of its own to compare.
    if (!isReleaseBuild) return;

    const installedTag = yield* readInstalledReleaseTag(execPath);

    if (installedTag === undefined) return;

    const running = normalizeCliReleaseVersion(appVersion);
    const installed = normalizeCliReleaseVersion(installedTag);

    if (installed === running) return;

    const onDisk = yield* readExecutableVersion(execPath);

    if (Option.isSome(onDisk) && onDisk.value === running) {
      return yield* Effect.logDebug(
        `The install's tag names ${installed}, but its executable is still ${running}; restoring ${running}`
      );
    }

    return yield* new RunCompanionRepairError({
      message: [
        `composio ${installed} is installed, but this process is composio ${running}, so its bundled support files can't be restored from here. Nothing was changed.`,
        'Restart the Composio CLI and try again.',
      ].join('\n'),
    });
  });

const authorizationHeaders = (accessToken: string | undefined) =>
  accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined;

const responseBody = <E>(response: Response, onError: (cause: unknown) => E) =>
  Stream.fromReadableStream({
    evaluate: () => response.body ?? new ReadableStream<Uint8Array>(),
    onError,
  });

/** `FetchSignedFile` over the global `fetch`, which repair uses for every download. */
const fetchSignedFileWithFetch =
  (accessToken: string | undefined): FetchSignedFile =>
  (url, maxBytes) =>
    Effect.tryPromise({
      try: () => fetch(url, { ...VERIFY_CERTIFICATES, headers: authorizationHeaders(accessToken) }),
      catch: cause => new SignedFileFetchError({ url, message: 'the request failed', cause }),
    }).pipe(
      Effect.flatMap(response =>
        readSignedFileResponse(
          url,
          maxBytes,
          response.status,
          responseBody(response, cause => cause),
          () => void response.body?.cancel()
        )
      )
    );

/**
 * Restores a packaged install whose companion wrappers went missing, from the
 * release archive of the running version. The archive's legacy placeholders are
 * not companions and are left behind.
 */
export const repairMissingInstalledRunCompanionModules = ({
  callerImportMetaUrl,
  execPath,
  appVersion,
  companionBaseName,
  isReleaseBuild = IS_RELEASE_BUILD,
}: {
  callerImportMetaUrl: string;
  execPath: string;
  appVersion: string;
  /**
   * Repair only when this companion's own files are missing, rather than when
   * any companion file is. The repair still restores the full set.
   */
  companionBaseName?: string;
  isReleaseBuild?: boolean;
}): Effect.Effect<
  { readonly repaired: false } | { readonly repaired: true; readonly releaseTag: string },
  RunCompanionRepairError | PlatformError.PlatformError,
  FileSystem.FileSystem | Path.Path | SignedReleaseVerifiers | ChildProcessSpawner
> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const currentFilePath = yield* filePathFromUrl(path, callerImportMetaUrl);

    if (!isBunVirtualPath(currentFilePath)) {
      return { repaired: false as const };
    }

    const missingModules =
      companionBaseName === undefined
        ? yield* listMissingInstalledRunCompanionModules(execPath)
        : yield* listMissingInstalledCompanionModuleFiles(execPath, companionBaseName);

    if (missingModules.length === 0) {
      return { repaired: false as const };
    }

    yield* ensureInstallRunsThisVersion({ execPath, appVersion, isReleaseBuild });

    const githubConfig = yield* Effect.orDie(GITHUB_CONFIG);
    const releaseTag = yield* resolveRepairReleaseTag({
      pinnedTag: githubConfig.tag,
      execPath,
      appVersion,
      isReleaseBuild,
    });
    const encodedTag = encodeURIComponent(releaseTag);
    const release = yield* Effect.tryPromise({
      try: () =>
        fetchGitHubJson(GitHubRelease, {
          url: `${releasesApiUrl(githubConfig)}/tags/${encodedTag}`,
          accessToken: githubConfig.accessToken,
          fetchErrorMessage: `Failed to fetch release metadata for ${releaseTag} while repairing run companion modules`,
        }),
      catch: error =>
        new RunCompanionRepairError({
          message: [
            `Unable to restore the CLI's bundled support files for ${releaseTag}.`,
            error instanceof Error ? error.message : String(error),
            `Reinstall the CLI, or set COMPOSIO_GITHUB_TAG to the exact release tag for this build and try again.`,
          ].join('\n'),
          cause: error,
        }),
    });
    const assetName = resolveBinaryAssetName({});

    if (!assetName) {
      return yield* Effect.fail(
        new RunCompanionRepairError({
          message: `Unsupported platform for run companion repair: ${process.platform}-${process.arch}`,
        })
      );
    }

    const asset = release.assets.find(candidate => candidate.name === assetName);

    if (!asset) {
      return yield* Effect.fail(
        new RunCompanionRepairError({
          message: `Release ${release.tag_name} does not contain ${assetName}; cannot restore run companion modules.`,
        })
      );
    }

    const installDirectory = path.dirname(execPath);
    const version = normalizeCliReleaseVersion(releaseTag);
    const verifiers = yield* SignedReleaseVerifiers;
    const verifier = yield* verifiers.forInstall({
      fetch: fetchSignedFileWithFetch(githubConfig.accessToken),
      installDir: installDirectory,
    });
    // The release API lists every asset, so a manifest it doesn't list was never published.
    const signed = yield* fetchVerifiedManifest(verifier, manifestLocation(release, false), {
      version,
    }).pipe(
      Effect.flatMap(
        Option.match({
          onSome: manifest => Effect.map(signedArchive(manifest, asset.name), Option.some),
          onNone: () => Effect.as(ensureUnsignedAllowed(version), Option.none()),
        })
      ),
      Effect.mapError(toRepairError)
    );
    const expectedHash = yield* Option.match(signed, {
      onSome: file => Effect.succeed(file.sha256),
      onNone: () =>
        Effect.tryPromise({
          try: () => fetchChecksums({ release, accessToken: githubConfig.accessToken }),
          catch: toRepairError,
        }).pipe(Effect.map(checksums => publishedSha256(asset, checksums))),
    });

    if (!expectedHash) {
      return yield* Effect.fail(
        new RunCompanionRepairError({
          message: `No valid SHA-256 checksum for ${asset.name} in ${release.tag_name}; cannot restore run companion modules. Try again, or reinstall the CLI.`,
        })
      );
    }

    const archiveResponse = yield* Effect.tryPromise({
      try: () =>
        fetch(asset.browser_download_url, {
          ...VERIFY_CERTIFICATES,
          headers: authorizationHeaders(githubConfig.accessToken),
        }),
      catch: toRepairError,
    });

    if (!archiveResponse.ok) {
      void archiveResponse.body?.cancel();
      return yield* new RunCompanionRepairError({
        message: `Failed to download ${asset.name} from ${release.tag_name} while repairing run companion modules (HTTP ${archiveResponse.status}).`,
      });
    }

    // A signed download stops as soon as it grows past its signed size.
    const signedFile = Option.getOrUndefined(signed);
    const maxBytes = signedFile?.size ?? Infinity;
    const archiveData = yield* readAtMost(
      responseBody(archiveResponse, toRepairError),
      maxBytes,
      () =>
        toRepairError(
          signedFile === undefined
            ? new Error(`${asset.name} is too large`)
            : archiveLargerThanSigned(asset.name, signedFile)
        )
    );

    yield* Option.match(signed, {
      onSome: file =>
        verifySignedArchive(archiveData, asset.name, file).pipe(Effect.mapError(toRepairError)),
      onNone: () =>
        Effect.tryPromise({
          try: () => verifyChecksum({ data: archiveData, expectedHash, fileName: asset.name }),
          catch: toRepairError,
        }),
    });

    return yield* Effect.scoped(
      Effect.gen(function* () {
        const tempDirectory = yield* fs.makeTempDirectoryScoped({
          prefix: 'composio-run-repair-',
        });
        const archivePath = path.join(tempDirectory, asset.name);
        const extractDirectory = path.join(tempDirectory, 'extract');
        const packageDirectory = path.join(extractDirectory, path.parse(asset.name).name);

        yield* fs.writeFile(archivePath, archiveData);
        yield* fs.makeDirectory(extractDirectory, { recursive: true });
        yield* Effect.tryPromise({
          try: () => extractZipSafely(archivePath, extractDirectory),
          catch: toRepairError,
        });

        const archiveCompanions = yield* resolveArchiveCompanions(packageDirectory).pipe(
          Effect.mapError(
            error =>
              new RunCompanionRepairError({
                message: `Release ${release.tag_name} has a broken ${RELEASE_MANIFEST_FILENAME} (${error.message}); cannot restore the CLI's bundled support files. Reinstall the CLI and try again.`,
                cause: error,
              })
          )
        );
        const restoredRelativePaths = ArchiveCompanions.$is('Manifest')(archiveCompanions)
          ? [...archiveCompanions.relativePaths, RELEASE_MANIFEST_FILENAME]
          : archiveCompanions.relativePaths;
        const lock = yield* acquireInstallLock(installDirectory, {
          wait: {
            onWait: holder =>
              Effect.logWarning(
                waitingForWriterMessage(holder, " before restoring the CLI's support files")
              ),
          },
        }).pipe(Effect.mapError(toRepairError));
        const fence = lock.fence.pipe(Effect.mapError(toRepairError));

        // Another writer may have replaced the install while this process waited or downloaded.
        yield* ensureInstallRunsThisVersion({ execPath, appVersion, isReleaseBuild });

        for (const relativePath of restoredRelativePaths) {
          const sourcePath = path.join(packageDirectory, relativePath);
          const sourceExists = yield* fileExists(fs, sourcePath);

          if (!sourceExists) {
            return yield* Effect.fail(
              new RunCompanionRepairError({
                message: `Release ${release.tag_name} is missing ${relativePath}; cannot restore the CLI's bundled support files.`,
              })
            );
          }

          const targetPath = path.join(installDirectory, relativePath);

          yield* fs.makeDirectory(path.dirname(targetPath), { recursive: true });
          yield* fence;
          // Fenced again once the copy is staged: copying takes long enough to lose the lock.
          yield* atomicReplaceFile({ sourcePath, targetPath, fence }).pipe(
            Effect.mapError(error =>
              error instanceof RunCompanionRepairError
                ? error
                : new RunCompanionRepairError({
                    message: [
                      `Unable to restore the CLI's bundled support files for ${releaseTag}.`,
                      error.message,
                      `Reinstall the CLI, or set COMPOSIO_GITHUB_TAG to the exact release tag for this build and try again.`,
                    ].join('\n'),
                    cause: error.cause,
                  })
            )
          );
        }

        yield* fence;
        yield* writeInstalledReleaseTag(installDirectory, release.tag_name);
        return {
          repaired: true as const,
          releaseTag: release.tag_name,
        };
      })
    );
  });

export const resolveRunCompanionModulePath = ({
  callerImportMetaUrl,
  execPath,
  relativeNoExtensionFromCaller,
}: {
  callerImportMetaUrl: string;
  execPath: string;
  relativeNoExtensionFromCaller: string;
}): Effect.Effect<string, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const currentFilePath = yield* filePathFromUrl(path, callerImportMetaUrl);
    const currentDirectory = path.dirname(currentFilePath);
    const executableDirectory = path.dirname(execPath);
    const baseName = path.basename(relativeNoExtensionFromCaller);
    const candidates = [
      path.resolve(currentDirectory, `${relativeNoExtensionFromCaller}.ts`),
      path.resolve(currentDirectory, `${relativeNoExtensionFromCaller}.js`),
      path.resolve(currentDirectory, 'services', `${baseName}.mjs`),
      path.resolve(currentDirectory, 'services', `${baseName}.js`),
      path.resolve(currentDirectory, `${baseName}.mjs`),
      path.resolve(currentDirectory, `${baseName}.js`),
      path.resolve(executableDirectory, `${baseName}.mjs`),
      path.resolve(executableDirectory, `${baseName}.js`),
    ];
    const found = yield* Effect.findFirst(candidates, candidate => fileExists(fs, candidate));

    return Option.getOrElse(found, () =>
      isBunVirtualPath(currentFilePath)
        ? path.resolve(executableDirectory, `${baseName}.mjs`)
        : path.resolve(currentDirectory, `${baseName}.mjs`)
    );
  });

/**
 * Loads one of the in-process companion modules (see the note on
 * `RUN_COMPANION_MODULE_BASENAMES`) and returns its exports.
 *
 * Resolution is the same as for the `run` companions: the `.ts` source next to
 * this file when running from a checkout (tests, `bun run src/bin.ts`), the
 * `.mjs` bundle next to the executable in a packaged install.
 *
 * A packaged install missing this module's own files goes through the
 * release-archive repair `composio run` uses before the import. Files of other
 * companions do not trigger it, so an offline repair failure cannot block a
 * module that is already in place. The repair has to come first: Bun keeps a
 * failed or already-loaded import in its module registry, so importing again
 * after a repair can still see the old result.
 *
 * A module that loads but lacks one of `requiredExports` is a file left behind
 * by a different release; it fails with a typed error asking for a reinstall.
 *
 * The specifier is computed at runtime on purpose: a literal `import('./x')`
 * would make the bundler fold the module back into the executable, which is the
 * exact thing these modules exist to avoid.
 *
 * `M` is the module's type; pass `typeof import('src/services/<name>')`, which
 * is type-only and leaves no import behind.
 */
export const loadInstalledCompanionModule = <M>(
  baseName: string,
  requiredExports: ReadonlyArray<keyof M & string>
): Effect.Effect<
  M,
  RunCompanionRepairError | PlatformError.PlatformError,
  FileSystem.FileSystem | Path.Path | SignedReleaseVerifiers | ChildProcessSpawner
> =>
  Effect.gen(function* () {
    const path = yield* Path.Path;
    const callerImportMetaUrl = import.meta.url;
    const execPath = process.execPath;

    yield* repairMissingInstalledRunCompanionModules({
      callerImportMetaUrl,
      execPath,
      appVersion: APP_VERSION,
      companionBaseName: baseName,
    });

    const modulePath = yield* resolveRunCompanionModulePath({
      callerImportMetaUrl,
      execPath,
      relativeNoExtensionFromCaller: `./${baseName}`,
    });
    const fileName = path.basename(modulePath);
    const moduleUrl = yield* Effect.orDie(path.toFileUrl(modulePath));
    // A rejected import means the file resolved above is missing or unloadable:
    // a broken install. It stays a typed failure so callers can report it, or
    // fall back, instead of crashing with a stack trace.
    const exports = yield* Effect.tryPromise({
      try: () => import(moduleUrl.href) as Promise<Record<string, unknown>>,
      catch: cause =>
        new RunCompanionRepairError({
          message: `Unable to load the CLI's bundled support file ${fileName}. Reinstall the CLI and try again.`,
          cause,
        }),
    });
    const missingExports = requiredExports.filter(name => !(name in exports));

    if (missingExports.length > 0) {
      return yield* new RunCompanionRepairError({
        message: `The CLI's bundled support file ${fileName} does not match this CLI (missing ${missingExports.join(', ')}). Reinstall the CLI and try again.`,
      });
    }

    return exports as M;
  });
