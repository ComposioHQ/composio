import * as BunPath from '@effect/platform-bun/BunPath';
import {
  Data,
  Effect,
  Match,
  Option,
  Predicate,
  Record as EffectRecord,
  Schedule,
  Scope,
  Stream,
  Context,
  Layer,
} from 'effect';
import { HttpClient, HttpClientResponse } from 'effect/http';
import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import { APP_VERSION } from '../constants';
import { DEBUG_CONFIG, GITHUB_CONFIG, type GitHubConfig } from 'src/config';
import { detectPlatform, type PlatformArch } from 'src/effects/detect-platform';
import { CompareSemverError, semverComparator } from 'src/effects/compare-semver';
import { ExpectedFailure } from 'src/effects/expected-failure';
import { fetchLatestCliRelease, GitHubRelease } from 'src/effects/resolve-cli-release';
import { parseChecksumsText, sha256Hex } from 'src/utils/checksums';
import { atomicReplaceFile, type AtomicReplaceError } from 'src/utils/atomic-replace';

// Note: `node:zlib` does not support Github's zip files
import { extractZipSafely } from 'src/utils/extract-zip-safely';
import { renderPrettyError } from './utils/pretty-error';
import { TerminalUI } from './terminal-ui';
import { NodeOs } from './node-os';
import { recordLatestStableRelease } from './update-check';
import {
  ArchiveCompanions,
  RELEASE_MANIFEST_FILENAME,
  RUN_COMPANION_RELEASE_TAG_FILENAME,
  resolveArchiveCompanions,
  resolveRecordedRunningCliVersion,
  resolveRunningCliReleaseTag,
  writeInstalledReleaseTag,
  type ReleaseManifest,
} from './run-companion-modules';

export class UpgradeBinaryError extends Data.TaggedError('services/UpgradeBinaryError')<{
  readonly cause?: unknown;
  readonly message?: string;
}> {}

export class UpgradeBelowMinimumError extends Data.TaggedError(
  'services/UpgradeBelowMinimumError'
)<{
  readonly message: string;
  readonly currentVersion: string;
  readonly minimumUpgradeFrom: string;
}> {
  get [ExpectedFailure]() {
    return true;
  }
}

const reinstallCommand = (platform: NodeJS.Platform) =>
  platform === 'win32'
    ? 'irm https://raw.githubusercontent.com/ComposioHQ/composio/next/install.ps1 | iex'
    : 'curl -fsSL https://composio.dev/install | sh';

/**
 * CLI binary name constant
 */
export const CLI_BINARY_NAME = 'composio';
// Older releases shipped macOS local-tool sidecars in this directory next to the
// binary. Current archives omit it, so upgrades remove what an old install left.
const LEGACY_LOCAL_TOOLS_DIRNAME = 'local-tools-binaries';

const getBinaryAssetName = (platformArch: PlatformArch) =>
  `${CLI_BINARY_NAME}-${platformArch.platform}-${platformArch.arch}.zip`;

const hasPlatformBinaryAsset = (release: GitHubRelease, platformArch: PlatformArch) =>
  release.assets.some(asset => asset.name === getBinaryAssetName(platformArch));

// Dependencies resolved once at service construction time and threaded
// through the module-level helpers below.
interface UpgradeBinaryContext {
  readonly httpClient: HttpClient.HttpClient;
  readonly fs: FileSystem.FileSystem;
  readonly path: Path.Path;
  readonly githubConfig: GitHubConfig;
  readonly platform: NodeJS.Platform;
}

/**
 * Fetch latest release from GitHub
 */
const fetchGitHubRelease = (
  { githubConfig, httpClient }: UpgradeBinaryContext,
  tag: string
): Effect.Effect<GitHubRelease, UpgradeBinaryError, never> =>
  Effect.gen(function* () {
    const encodedTag = encodeURIComponent(tag);
    const url = `${githubConfig.apiBaseUrl}/repos/${githubConfig.owner}/${githubConfig.repo}/releases/tags/${encodedTag}`;
    const fetchErrorMessage = `Failed to fetch tags/${tag} release from GitHub`;
    yield* Effect.logDebug(`GET ${url}`);

    const response = yield* httpClient.get(url).pipe(
      Effect.mapError(
        cause =>
          new UpgradeBinaryError({
            cause,
            message: fetchErrorMessage,
          })
      )
    );

    if (response.status < 200 || response.status >= 300) {
      const pretty = yield* response.json.pipe(
        Effect.map(json =>
          Predicate.isObject(json) ? renderPrettyError(EffectRecord.toEntries(json)) : ''
        ),
        Effect.catch(() => Effect.succeed(''))
      );

      const cause = pretty ? `HTTP ${response.status}\n${pretty}` : `HTTP ${response.status}`;
      return yield* Effect.fail(
        new UpgradeBinaryError({
          cause,
          message: fetchErrorMessage,
        })
      );
    }

    return yield* HttpClientResponse.schemaBodyJson(GitHubRelease)(response).pipe(
      Effect.mapError(
        cause =>
          new UpgradeBinaryError({
            cause,
            message: 'Failed to parse GitHub release JSON response',
          })
      )
    );
  });

const fetchLatestRelease = (
  ctx: UpgradeBinaryContext,
  platformArch: PlatformArch,
  options: {
    prerelease?: boolean;
    tag?: string;
  } = {}
): Effect.Effect<GitHubRelease, UpgradeBinaryError, NodeOs> =>
  Effect.gen(function* () {
    const { githubConfig, httpClient } = ctx;
    const prerelease = options.prerelease ?? false;
    const explicitTag = Option.fromNullishOr(options.tag ?? githubConfig.tag);
    const release = yield* explicitTag.pipe(
      Option.match({
        onNone: Effect.fn(function* () {
          yield* Effect.logDebug(
            `No tag specified, resolving latest package-scoped CLI ${prerelease ? 'beta' : 'stable'} release`
          );
          const latest = yield* fetchLatestCliRelease({
            assetDescription: getBinaryAssetName(platformArch),
            channel: prerelease ? 'beta' : 'stable',
            githubConfig,
            hasRequiredAsset: release => hasPlatformBinaryAsset(release, platformArch),
            httpClient,
          }).pipe(
            Effect.mapError(
              error =>
                new UpgradeBinaryError({
                  cause: error,
                  message: Match.value(error.reason).pipe(
                    Match.when('request', () => 'Failed to fetch releases from GitHub'),
                    Match.when('http-status', () => 'Failed to fetch releases from GitHub'),
                    Match.when('decode', () => 'Failed to parse GitHub releases JSON response'),
                    Match.when(
                      'not-found',
                      () =>
                        `Failed to determine latest CLI ${prerelease ? 'beta' : 'stable'} release from @composio/cli tags on GitHub`
                    ),
                    Match.when(
                      'compare',
                      () =>
                        `Failed to determine latest CLI ${prerelease ? 'beta' : 'stable'} release from @composio/cli tags on GitHub`
                    ),
                    Match.exhaustive
                  ),
                })
            )
          );

          yield* Effect.logDebug(`Resolved latest CLI release tag: ${latest.tag_name}`);
          // Only an unpinned stable lookup answers what the update-check cache stores.
          if (!prerelease) {
            yield* provideFsAndPath(ctx, recordLatestStableRelease(latest.tag_name));
          }
          return latest;
        }),
        onSome: Effect.fn(function* (tag) {
          yield* Effect.logDebug(`Using tag: ${tag}`);
          const release = yield* fetchGitHubRelease(ctx, tag);

          return release;
        }),
      })
    );
    return release;
  });

const provideFsAndPath = <A, E, R>(
  { fs, path }: Pick<UpgradeBinaryContext, 'fs' | 'path'>,
  effect: Effect.Effect<A, E, FileSystem.FileSystem | Path.Path | R>
) =>
  effect.pipe(
    Effect.provideService(FileSystem.FileSystem, fs),
    Effect.provideService(Path.Path, path)
  );

/**
 * Check if update is available
 */
const resolveCurrentReleaseIdentifier = (ctx: UpgradeBinaryContext, currentPath: string) =>
  provideFsAndPath(ctx, resolveRunningCliReleaseTag(currentPath, APP_VERSION));

const isUpdateAvailable = (
  release: GitHubRelease,
  currentReleaseIdentifier: string
): Effect.Effect<boolean, CompareSemverError | UpgradeBinaryError, never> =>
  Effect.gen(function* () {
    // Current version is older than latest
    const isVersionOutdated = (comparison: number) => comparison < 0;
    const comparison = yield* semverComparator(currentReleaseIdentifier, release.tag_name);
    return isVersionOutdated(comparison);
  });

type DownloadProgress = {
  readonly receivedBytes: number;
  readonly totalBytes: number | undefined;
};

type DownloadProgressReporter = (progress: DownloadProgress) => Effect.Effect<void>;

// Fast enough to look live, slow enough not to thrash the spinner.
const DOWNLOAD_PROGRESS_INTERVAL_MILLIS = 250;

const MEGABYTE = 1_000_000;

export const formatMegabytes = (bytes: number): string => `${(bytes / MEGABYTE).toFixed(1)} MB`;

/**
 * Human-readable transfer state. Falls back to a plain byte count when the
 * server never told us how large the asset is.
 */
export const formatDownloadProgress = ({ receivedBytes, totalBytes }: DownloadProgress): string => {
  if (totalBytes === undefined || totalBytes <= 0) {
    return `Downloading... ${formatMegabytes(receivedBytes)}`;
  }

  const percent = Math.min(100, Math.floor((receivedBytes / totalBytes) * 100));
  return `Downloading... ${percent}% (${formatMegabytes(receivedBytes)} / ${formatMegabytes(totalBytes)})`;
};

const resolveDownloadTotalBytes = (
  asset: { readonly size?: number },
  response: HttpClientResponse.HttpClientResponse
): number | undefined => {
  if (typeof asset.size === 'number' && asset.size > 0) {
    return asset.size;
  }

  const header = response.headers['content-length'];
  const parsed = header === undefined ? Number.NaN : Number.parseInt(header, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
};

/**
 * Download binary for current platform
 */
const downloadBinary = (
  { httpClient }: UpgradeBinaryContext,
  release: GitHubRelease,
  platformArch: PlatformArch,
  binaryName: string,
  onProgress: DownloadProgressReporter = () => Effect.void
): Effect.Effect<{ name: string; data: Uint8Array }, UpgradeBinaryError, never> =>
  Effect.gen(function* () {
    yield* Effect.logDebug(`Looking up binary for ${platformArch.platform}-${platformArch.arch}`);

    const asset = release.assets.find(asset => asset.name === binaryName);
    if (!asset) {
      return yield* Effect.fail(
        new UpgradeBinaryError({
          cause: `Binary not found: ${binaryName}`,
          message: `No binary available for ${platformArch.platform}-${platformArch.arch}`,
        })
      );
    }

    yield* Effect.logDebug(`Downloading ${asset.name}...`);

    const response = yield* Effect.gen(function* () {
      const resp = yield* httpClient.get(asset.browser_download_url).pipe(
        Effect.mapError(
          cause =>
            new UpgradeBinaryError({
              cause,
              message: `Failed to download binary: ${asset.name}`,
            })
        )
      );
      if (resp.status < 200 || resp.status >= 300) {
        return yield* Effect.fail(
          new UpgradeBinaryError({
            cause: `HTTP ${resp.status}`,
            message: `Failed to download binary: ${asset.name}`,
          })
        );
      }
      return resp;
    });

    // Streamed rather than buffered so the transfer can be reported as it runs:
    // these archives are hundreds of megabytes, and a silent multi-minute wait
    // is indistinguishable from a hung command.
    const totalBytes = resolveDownloadTotalBytes(asset, response);

    const parts: Array<Uint8Array> = [];
    let receivedBytes = 0;
    let lastReportedAt = 0;

    yield* response.stream.pipe(
      Stream.runForEach(chunk => {
        parts.push(chunk);
        receivedBytes += chunk.length;

        const now = Date.now();
        if (now - lastReportedAt < DOWNLOAD_PROGRESS_INTERVAL_MILLIS) {
          return Effect.void;
        }
        lastReportedAt = now;
        return onProgress({ receivedBytes, totalBytes });
      }),
      Effect.mapError(
        cause =>
          new UpgradeBinaryError({
            cause,
            message: 'Failed to read downloaded binary',
          })
      )
    );

    yield* onProgress({ receivedBytes, totalBytes: totalBytes ?? receivedBytes });

    const data = new Uint8Array(receivedBytes);
    let offset = 0;
    for (const part of parts) {
      data.set(part, offset);
      offset += part.length;
    }

    return {
      name: binaryName,
      data,
    };
  });

/**
 * Fetch checksums.txt from a release, if available.
 * Returns the parsed map of filename -> expected SHA-256 hash, or None if not found.
 */
const fetchChecksums = (
  { httpClient }: UpgradeBinaryContext,
  release: GitHubRelease
): Effect.Effect<Option.Option<Map<string, string>>, never, never> =>
  Effect.gen(function* () {
    const checksumsAsset = release.assets.find(a => a.name === 'checksums.txt');
    if (!checksumsAsset) {
      yield* Effect.logDebug('No checksums.txt found in release assets');
      return Option.none();
    }

    const response = yield* httpClient
      .get(checksumsAsset.browser_download_url)
      .pipe(Effect.catch(() => Effect.succeed(null)));

    if (!response || response.status < 200 || response.status >= 300) {
      yield* Effect.logDebug('Failed to download checksums.txt');
      return Option.none();
    }

    const text = yield* response.text.pipe(Effect.catch(() => Effect.succeed('')));
    if (!text) {
      return Option.none();
    }

    return Option.some(parseChecksumsText(text));
  });

/**
 * Verify SHA-256 checksum of downloaded data against expected hash.
 */
const verifyChecksum = (
  data: Uint8Array,
  expectedHash: string,
  fileName: string
): Effect.Effect<void, UpgradeBinaryError> =>
  Effect.gen(function* () {
    const actual = yield* Effect.tryPromise({
      try: () => sha256Hex(data),
      catch: error =>
        new UpgradeBinaryError({
          cause: error,
          message: 'Failed to compute SHA-256 checksum',
        }),
    });

    if (actual !== expectedHash) {
      return yield* Effect.fail(
        new UpgradeBinaryError({
          message: `Checksum mismatch for ${fileName}\n  Expected: ${expectedHash}\n  Actual:   ${actual}`,
        })
      );
    }

    yield* Effect.logDebug(`Checksum verified for ${fileName}`);
  });

/** Extract and validate a release archive inside a private temporary directory. */
const extractBinary = (
  { fs, path, platform }: UpgradeBinaryContext,
  { name, data }: { name: string; data: Uint8Array },
  tempDir: string
): Effect.Effect<{ binaryPath: string; packageDir: string }, UpgradeBinaryError, never> =>
  Effect.gen(function* () {
    const archivePath = path.join(tempDir, name);
    const isTarXz = name.endsWith('.tar.xz');
    const extractDir = path.join(tempDir, 'extract');
    const packageDir = path.join(extractDir, name.replace(/(?:\.zip|\.tar\.xz)$/u, ''));
    const binaryPath = path.join(
      packageDir,
      platform === 'win32' ? `${CLI_BINARY_NAME}.exe` : CLI_BINARY_NAME
    );

    yield* Effect.logDebug(`Extracting ${name} into ${extractDir}`);

    const archiveError = (message: string) => (cause: unknown) =>
      new UpgradeBinaryError({ cause, message });

    yield* fs
      .makeDirectory(extractDir, { recursive: true })
      .pipe(Effect.mapError(archiveError('Failed to create extract directory')));

    if (isTarXz) {
      const { readTarXzFiles } = yield* Effect.promise(() => import('./read-tar-xz-files'));
      const files = yield* Effect.tryPromise({
        try: () => readTarXzFiles(data, path.basename(packageDir)),
        catch: archiveError('Failed to read tar.xz archive'),
      });
      yield* Effect.forEach(
        files,
        ([name, file]) =>
          Effect.gen(function* () {
            const output = path.join(extractDir, name);
            const bytes = yield* Effect.tryPromise(() => file.arrayBuffer());
            yield* fs.makeDirectory(path.dirname(output), { recursive: true });
            yield* fs.writeFile(output, new Uint8Array(bytes));
          }),
        { discard: true }
      ).pipe(Effect.mapError(archiveError('Failed to extract tar.xz archive')));
    } else {
      yield* fs
        .writeFile(archivePath, data)
        .pipe(Effect.mapError(archiveError('Failed to write zip file')));
      yield* Effect.tryPromise({
        try: () => extractZipSafely(archivePath, extractDir),
        catch: archiveError('Failed to extract zip archive'),
      });
    }

    // Check if binary exists
    const exists = yield* fs.exists(binaryPath).pipe(Effect.catch(() => Effect.succeed(false)));

    if (!exists) {
      return yield* Effect.fail(
        new UpgradeBinaryError({
          cause: `Binary not found in archive: ${binaryPath}`,
          message: 'Extracted archive does not contain expected binary',
        })
      );
    }

    // Make executable
    yield* fs.chmod(binaryPath, 0o755).pipe(
      Effect.mapError(
        cause =>
          new UpgradeBinaryError({
            cause,
            message: 'Failed to make binary executable',
          })
      )
    );

    return {
      binaryPath,
      packageDir,
    };
  });

/**
 * Get current executable path
 */
const getCurrentExecutablePath = Effect.fn(function* () {
  // E.g., ~/.composio/composio
  const currentPath = process.execPath;

  const runtimesPaths: Array<string | null> = [Bun.which('bun'), Bun.which('node')];

  if (runtimesPaths.includes(currentPath)) {
    return yield* Effect.fail(
      new UpgradeBinaryError({
        cause: 'Currently using Composio CLI via Bun or Node.js runtime',
        message:
          'Cannot upgrade runtime binary. Please run the upgrade command from a self-contained Composio CLI binary.',
      })
    );
  }

  return currentPath;
});

/**
 * Replace current executable binary with the new target one.
 */
const mapAtomicReplaceError = (message: string) => (error: AtomicReplaceError) =>
  new UpgradeBinaryError({
    cause: error.cause,
    message: `${message}: ${error.message}`,
  });

const ensureUpgradeAllowedFrom = (
  { minimumUpgradeFrom }: ReleaseManifest,
  currentVersion: Option.Option<string>,
  platform: NodeJS.Platform
): Effect.Effect<void, UpgradeBelowMinimumError | UpgradeBinaryError> =>
  Effect.gen(function* () {
    if (Option.isNone(currentVersion)) {
      return yield* Effect.logDebug(
        `Running version unknown; not checking the archive's minimum of ${minimumUpgradeFrom}`
      );
    }
    const current = currentVersion.value;
    const comparison = yield* semverComparator(current, minimumUpgradeFrom).pipe(
      Effect.mapError(
        cause =>
          new UpgradeBinaryError({
            cause,
            message: `Cannot compare the running version ${current} with the release's minimum ${minimumUpgradeFrom}`,
          })
      )
    );
    if (comparison < 0) {
      return yield* new UpgradeBelowMinimumError({
        currentVersion: current,
        minimumUpgradeFrom,
        message: [
          `This release can only be installed over Composio CLI ${minimumUpgradeFrom} or newer, and this CLI is ${current}.`,
          'Reinstall the CLI to get it:',
          `  ${reinstallCommand(platform)}`,
        ].join('\n'),
      });
    }
  });

const syncInstalledReleaseManifest = (
  ctx: Pick<UpgradeBinaryContext, 'fs' | 'path'>,
  archiveCompanions: ArchiveCompanions,
  sourceDirectory: string,
  targetDirectory: string
) => {
  const installedManifestPath = ctx.path.join(targetDirectory, RELEASE_MANIFEST_FILENAME);
  if (ArchiveCompanions.$is('CompiledNames')(archiveCompanions)) {
    return ctx.fs.remove(installedManifestPath, { force: true }).pipe(
      Effect.mapError(
        cause =>
          new UpgradeBinaryError({
            cause,
            message: `Failed to remove the previous release manifest: ${installedManifestPath}`,
          })
      )
    );
  }
  return provideFsAndPath(
    ctx,
    atomicReplaceFile({
      sourcePath: ctx.path.join(sourceDirectory, RELEASE_MANIFEST_FILENAME),
      targetPath: installedManifestPath,
    })
  ).pipe(Effect.mapError(mapAtomicReplaceError('Failed to update installed release manifest')));
};

const replaceBinary = (
  ctx: Pick<UpgradeBinaryContext, 'fs' | 'path' | 'platform'>,
  sourcePath: string,
  targetPath: string,
  options: {
    releaseTag?: string;
    currentVersion: Option.Option<string>;
  }
): Effect.Effect<void, UpgradeBinaryError | UpgradeBelowMinimumError, Scope.Scope> =>
  Effect.gen(function* () {
    const { fs, path } = ctx;
    yield* Effect.logDebug(`Replacing binary: ${sourcePath} -> ${targetPath}`);

    const sourceDirectory = path.dirname(sourcePath);
    const targetDirectory = path.dirname(targetPath);
    const archiveCompanions = yield* provideFsAndPath(
      ctx,
      resolveArchiveCompanions(sourceDirectory)
    ).pipe(
      Effect.mapError(
        error =>
          new UpgradeBinaryError({
            cause: error.cause,
            message: `Downloaded binary package is invalid: ${error.message}. Reinstall the CLI: ${reinstallCommand(ctx.platform)}`,
          })
      )
    );
    if (ArchiveCompanions.$is('Manifest')(archiveCompanions)) {
      yield* ensureUpgradeAllowedFrom(
        archiveCompanions.manifest,
        options.currentVersion,
        ctx.platform
      );
    }

    const companionReplacements: Array<{
      readonly relativePath: string;
      readonly sourcePath: string;
      readonly targetPath: string;
    }> = [];

    for (const relativePath of archiveCompanions.relativePaths) {
      const sourceCompanion = path.join(sourceDirectory, relativePath);
      const sourceExists = yield* fs
        .exists(sourceCompanion)
        .pipe(Effect.catch(() => Effect.succeed(false)));

      if (!sourceExists) {
        return yield* Effect.fail(
          new UpgradeBinaryError({
            cause: `Missing companion module: ${sourceCompanion}`,
            message: 'Downloaded binary package is incomplete',
          })
        );
      }

      companionReplacements.push({
        relativePath,
        sourcePath: sourceCompanion,
        targetPath: path.join(targetDirectory, relativePath),
      });
    }

    if (ctx.platform === 'win32') {
      // Windows keeps the previous executable locked until its process has fully exited,
      // which can be a moment after an upgrade that just ran returns.
      yield* fs.remove(`${targetPath}.old`, { force: true }).pipe(
        Effect.retry({ times: 10, schedule: Schedule.spaced('200 millis') }),
        Effect.mapError(
          cause =>
            new UpgradeBinaryError({
              cause,
              message:
                'Could not remove the previous executable backup. Close other Composio processes and retry.',
            })
        )
      );
    }

    const releaseTag = options.releaseTag;
    const stagedReleaseTagPath = path.join(sourceDirectory, RUN_COMPANION_RELEASE_TAG_FILENAME);
    if (releaseTag) {
      yield* provideFsAndPath(ctx, writeInstalledReleaseTag(sourceDirectory, releaseTag)).pipe(
        Effect.mapError(
          error =>
            new UpgradeBinaryError({
              cause: error,
              message: 'Failed to update installed release metadata',
            })
        )
      );
    }

    for (const replacement of companionReplacements) {
      const {
        relativePath,
        sourcePath: sourceCompanion,
        targetPath: targetCompanion,
      } = replacement;
      yield* fs.makeDirectory(path.dirname(targetCompanion), { recursive: true }).pipe(
        Effect.mapError(
          cause =>
            new UpgradeBinaryError({
              cause,
              message: `Failed to create companion module directory: ${relativePath}`,
            })
        )
      );

      yield* provideFsAndPath(
        ctx,
        atomicReplaceFile({ sourcePath: sourceCompanion, targetPath: targetCompanion })
      ).pipe(
        Effect.mapError(
          mapAtomicReplaceError(`Failed to replace companion module: ${relativePath}`)
        )
      );
    }

    yield* syncInstalledReleaseManifest(ctx, archiveCompanions, sourceDirectory, targetDirectory);

    if (releaseTag) {
      yield* provideFsAndPath(
        ctx,
        atomicReplaceFile({
          sourcePath: stagedReleaseTagPath,
          targetPath: path.join(targetDirectory, RUN_COMPANION_RELEASE_TAG_FILENAME),
        })
      ).pipe(Effect.mapError(mapAtomicReplaceError('Failed to update installed release metadata')));
    }

    yield* provideFsAndPath(
      ctx,
      atomicReplaceFile({
        sourcePath,
        targetPath,
        mode: 0o755,
        backupPath: ctx.platform === 'win32' ? `${targetPath}.old` : undefined,
      })
    ).pipe(Effect.mapError(mapAtomicReplaceError('Failed to replace binary')));

    const legacyLocalToolsPath = path.join(targetDirectory, LEGACY_LOCAL_TOOLS_DIRNAME);
    yield* fs
      .remove(legacyLocalToolsPath, { recursive: true, force: true })
      .pipe(
        Effect.catch(cause =>
          Effect.logDebug(`Could not remove obsolete ${legacyLocalToolsPath}: ${String(cause)}`)
        )
      );
  });

/**
 * Main upgrade function
 */
const upgrade = (
  ctx: UpgradeBinaryContext,
  options: {
    prerelease?: boolean;
    tag?: string;
  } = {}
) =>
  Effect.gen(function* () {
    const ui = yield* TerminalUI;
    const upgradeTarget = yield* DEBUG_CONFIG.UPGRADE_TARGET;
    const currentPath = yield* getCurrentExecutablePath();
    const prerelease = options.prerelease ?? false;
    const explicitTag = options.tag;
    const currentReleaseIdentifier = yield* resolveCurrentReleaseIdentifier(ctx, currentPath);
    const currentVersion = yield* provideFsAndPath(
      ctx,
      resolveRecordedRunningCliVersion(currentPath, APP_VERSION)
    );
    yield* Effect.logDebug(`Current executable path: ${currentPath}`);
    yield* Effect.logDebug(`Current release identifier: ${currentReleaseIdentifier}`);

    yield* ui.intro('composio upgrade');

    // If local binary path is provided (for testing), use it directly
    if (upgradeTarget !== undefined) {
      yield* ui.log.info(`New local version available (current: ${currentReleaseIdentifier})`);
      yield* replaceBinary(ctx, upgradeTarget, currentPath, {
        releaseTag: explicitTag,
        currentVersion,
      });
      yield* ui.outro('Upgrade completed');
      return undefined;
    }

    const didUpgrade = yield* ui.useMakeSpinner('Checking for updates...', spinner =>
      Effect.gen(function* () {
        const platformArch = yield* detectPlatform;
        const release = yield* fetchLatestRelease(ctx, platformArch, {
          prerelease,
          tag: explicitTag,
        });
        if (!explicitTag) {
          const updateAvailable = yield* isUpdateAvailable(release, currentReleaseIdentifier);
          if (!updateAvailable) {
            yield* spinner.stop('You are already running the latest version!');
            return false;
          }
        } else if (release.tag_name === currentReleaseIdentifier) {
          yield* Effect.logDebug(`Already running ${release.tag_name}; re-installing as requested`);
        }

        yield* spinner.message(
          explicitTag
            ? `Installing ${release.tag_name} (current: ${currentReleaseIdentifier})...`
            : `New version available: ${release.tag_name} (current: ${currentReleaseIdentifier}). Downloading...`
        );

        const checksums = yield* fetchChecksums(ctx, release);
        const zipName = getBinaryAssetName(platformArch);
        const tarName = zipName.replace(/\.zip$/u, '.tar.xz');
        // The pilot only selects published, checksummed Unix archives. Existing
        // releases and Windows still use ZIP. A mismatched checksum fails the upgrade.
        const availableChecksums = Option.getOrUndefined(checksums);
        const archiveName =
          ctx.platform !== 'win32' &&
          availableChecksums?.has(tarName) &&
          release.assets.some(asset => asset.name === tarName)
            ? tarName
            : zipName;
        const { name, data } = yield* downloadBinary(
          ctx,
          release,
          platformArch,
          archiveName,
          progress => spinner.message(formatDownloadProgress(progress))
        );

        yield* spinner.message('Verifying checksum...');
        const expectedHash = availableChecksums?.get(name);
        if (expectedHash) {
          yield* verifyChecksum(data, expectedHash, name);
        } else if (availableChecksums) {
          yield* Effect.logDebug(`No checksum entry found for ${name} — skipping verification`);
        }

        yield* spinner.message('Extracting...');

        // The temporary directory is automatically cleaned up
        const tmpDir = yield* ctx.fs
          .makeTempDirectoryScoped({ prefix: `${CLI_BINARY_NAME}-upgrade` })
          .pipe(
            Effect.mapError(
              cause =>
                new UpgradeBinaryError({
                  cause,
                  message: 'Failed to create temporary directory',
                })
            )
          );

        const extractedBinary = yield* extractBinary(ctx, { name, data }, tmpDir);
        yield* replaceBinary(ctx, extractedBinary.binaryPath, currentPath, {
          releaseTag: release.tag_name,
          currentVersion,
        });

        yield* spinner.stop('Upgrade completed!');
        return release.tag_name;
      })
    );

    yield* ui.outro(
      didUpgrade ? 'Restart your terminal to use the new version.' : 'No upgrade needed.'
    );

    return didUpgrade || undefined; // release tag string, or undefined if no upgrade
  });

// Service to manage CLI binary upgrades
const makeUpgradeBinary = Effect.gen(function* () {
  const ctx: UpgradeBinaryContext = {
    httpClient: yield* HttpClient.HttpClient,
    fs: yield* FileSystem.FileSystem,
    path: yield* Path.Path,
    githubConfig: yield* GITHUB_CONFIG,
    platform: (yield* NodeOs).platform,
  };

  return {
    upgrade: (options: { prerelease?: boolean; tag?: string } = {}) => upgrade(ctx, options),
  } as const;
});

export type UpgradeBinaryShape = Effect.Success<typeof makeUpgradeBinary>;

export class UpgradeBinary extends Context.Service<UpgradeBinary, UpgradeBinaryShape>()(
  'services/UpgradeBinary'
) {
  static readonly Default = Layer.effect(UpgradeBinary, makeUpgradeBinary).pipe(
    Layer.provide(BunPath.layer)
  );
}
