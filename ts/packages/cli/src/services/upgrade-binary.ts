import * as BunPath from '@effect/platform-bun/BunPath';
import type { Scope } from 'effect';
import { Clock, Data, Effect, Match, Option, Stream, Context, Layer } from 'effect';
import type { HttpClientResponse } from 'effect/http';
import { HttpClient } from 'effect/http';
import { ChildProcessSpawner } from 'effect/process';
import semver from 'semver';
import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import { APP_VERSION, CLI_FIRST_AUTO_UPDATE_RELEASE } from '../constants';
import { DEBUG_CONFIG, GITHUB_CONFIG, type GitHubConfig } from 'src/config';
import { detectPlatform, type PlatformArch } from 'src/effects/detect-platform';
import type { CompareSemverError } from 'src/effects/compare-semver';
import { semverComparator } from 'src/effects/compare-semver';
import { ExpectedFailure } from 'src/effects/expected-failure';
import {
  fetchCliReleaseByTag,
  fetchLatestCliRelease,
  fetchLatestStableTagFromMetadata,
  fetchReleaseFromDownloadPath,
  isOfficialReleaseSource,
  releaseAssetDownloadUrl,
  type GitHubRelease,
  type GitHubReleaseAsset,
} from 'src/effects/resolve-cli-release';
import { verifyCertificates } from 'src/effects/verify-certificates';
import { CLI_RELEASE_TAG_PREFIX } from 'src/utils/cli-release-version';
import { parseChecksumsText, publishedSha256, readSha256, sha256Hex } from 'src/utils/checksums';
import { atomicReplaceFile, type AtomicReplaceError } from 'src/utils/atomic-replace';
import { atomicWriteFileString } from 'src/utils/atomic-write';

// Note: `node:zlib` does not support Github's zip files
import { extractZipSafely } from 'src/utils/extract-zip-safely';
import {
  clearSkipThrough,
  raiseSkipThrough,
  resumeUpdatePolicy,
  writeUpdatePolicy,
} from './auto-update';
import {
  CandidateChoice,
  chooseCandidate,
  type FailedAttempt,
  ManifestCheck,
} from './auto-update-candidate';
import {
  acquireInstallLock,
  type AcquireOptions,
  fileIdentity,
  InstallLockError,
  type InstallLock,
  InstallLockLost,
  restoreSwap,
  SWAP_JOURNAL_FILENAME,
  type SwapJournal,
  waitingForWriterMessage,
} from './install-lock';
import { sweepInstall } from './install-sweep';
import { TerminalUI } from './terminal-ui';
import { NodeOs } from './node-os';
import { recordLatestStableRelease } from './update-check';
import {
  ArchiveCompanions,
  RELEASE_MANIFEST_FILENAME,
  RUN_COMPANION_RELEASE_TAG_FILENAME,
  normalizeCliReleaseTag,
  normalizeCliReleaseVersion,
  readExecutableVersion,
  resolveArchiveCompanions,
  resolveRecordedRunningCliVersion,
  resolveRunningCliReleaseTag,
  writeInstalledReleaseTag,
  type ReleaseManifest,
} from './run-companion-modules';
import { channelForVersion, type ManifestFile, type ReleaseManifestV1 } from './release-signature';
import {
  archiveLargerThanSigned,
  concatChunks,
  ensureLatestAtOrAboveFloor,
  ensureUnsignedAllowed,
  fetchSignedFileWith,
  fetchStableIndex,
  fetchVerifiedManifest,
  manifestLocation,
  officialManifestLocation,
  ReleaseVerificationError,
  signedArchive,
  stableReleasesFromIndex,
  verifySignedArchive,
  SignedReleaseVerifiers,
  type SignedReleaseVerifier,
  type SignedReleaseVerifiersShape,
} from './signed-release';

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

/** A downloaded release, verified and unpacked, that has not replaced the installed one yet. */
export interface UpgradeCandidate {
  readonly binaryPath: string;
  readonly releaseTag: string;
}

interface UpgradeOptions {
  readonly prerelease?: boolean;
  readonly tag?: string;
  /** Keep `tag` installed: the background updater leaves a pinned install alone. */
  readonly pin?: boolean;
  /** Set by the background updater, which no one watches. */
  readonly unattended?: {
    /** Checks the staged release before the install lock is taken. Failing it changes nothing. */
    readonly probe: (candidate: UpgradeCandidate) => Effect.Effect<void, UpgradeBinaryError>;
    /**
     * Checked under the install lock, before the first rename: whether the install still takes
     * automatic updates. The user may have turned them off during the download.
     */
    readonly stillWanted: Effect.Effect<boolean>;
  };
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

const archiveNames = (platformArch: PlatformArch) => {
  const zipName = getBinaryAssetName(platformArch);

  return { zipName, tarName: zipName.replace(/\.zip$/u, '.tar.xz') };
};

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
  readonly verifiers: SignedReleaseVerifiersShape;
  readonly spawner: ChildProcessSpawner.ChildProcessSpawner['Service'];
  readonly nodeOs: NodeOs['Service'];
}

/**
 * The release a tag names, with its assets, for the official source read from the release
 * download path when its checksums.txt lists this platform's binary. None otherwise.
 */
const fetchOfficialReleaseFromDownloadPath = (
  { githubConfig, httpClient }: UpgradeBinaryContext,
  tag: string,
  platformArch: PlatformArch
): Effect.Effect<Option.Option<GitHubRelease>> =>
  isOfficialReleaseSource(githubConfig)
    ? fetchReleaseFromDownloadPath({ httpClient, tag }).pipe(
        Effect.map(Option.filter(release => hasPlatformBinaryAsset(release, platformArch)))
      )
    : Effect.succeedNone;

/**
 * Fetch the release a tag names: from the official release download path, outside the REST
 * API's rate limit, when it has this platform's binary, otherwise from the release API.
 */
const fetchGitHubRelease = (
  ctx: UpgradeBinaryContext,
  tag: string,
  platformArch: PlatformArch
): Effect.Effect<GitHubRelease, UpgradeBinaryError, never> =>
  Effect.gen(function* () {
    const { githubConfig, httpClient } = ctx;
    const direct = yield* fetchOfficialReleaseFromDownloadPath(ctx, tag, platformArch);

    return yield* Option.match(direct, {
      onSome: Effect.succeed,
      onNone: () =>
        fetchCliReleaseByTag({ githubConfig, httpClient, tag }).pipe(
          Effect.mapError(
            error =>
              new UpgradeBinaryError({
                cause: error,
                message: Match.value(error.reason).pipe(
                  Match.when('rate-limit', () => error.message),
                  Match.when('decode', () => 'Failed to parse GitHub release JSON response'),
                  Match.orElse(() => `Failed to fetch tags/${tag} release from GitHub`)
                ),
              })
          )
        ),
    });
  });

/**
 * The latest release from the release metadata or API, as before the signed stable index: the
 * stable tag `latest.txt` names on the official source, else the release API's newest release.
 */
const fetchLatestUnindexedRelease = (
  ctx: UpgradeBinaryContext,
  platformArch: PlatformArch,
  prerelease: boolean
): Effect.Effect<GitHubRelease, UpgradeBinaryError> =>
  Effect.gen(function* () {
    const { githubConfig, httpClient } = ctx;
    // The metadata branch tracks stable releases of the official source only.
    const metadataTag =
      !prerelease && isOfficialReleaseSource(githubConfig)
        ? yield* fetchLatestStableTagFromMetadata(httpClient)
        : Option.none<string>();
    const fromMetadata = yield* Option.match(metadataTag, {
      onNone: () => Effect.succeedNone,
      onSome: tag => fetchOfficialReleaseFromDownloadPath(ctx, tag, platformArch),
    });
    const fetchLatestFromApi = fetchLatestCliRelease({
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
              Match.when('rate-limit', () => error.message),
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

    return yield* Option.match(fromMetadata, {
      onSome: Effect.succeed,
      onNone: () => fetchLatestFromApi,
    });
  });

/**
 * The newest release the signed stable index lists that ships this platform's archive. A
 * release published without it, as when one platform's build failed verification, is passed
 * over for the next listed one.
 */
const fetchNewestIndexedRelease = (
  ctx: UpgradeBinaryContext,
  versions: ReadonlyArray<string>,
  platformArch: PlatformArch
): Effect.Effect<GitHubRelease, UpgradeBinaryError> =>
  Effect.gen(function* () {
    const assetName = getBinaryAssetName(platformArch);

    for (const version of versions) {
      const release = yield* fetchGitHubRelease(ctx, normalizeCliReleaseTag(version), platformArch);

      if (hasPlatformBinaryAsset(release, platformArch)) return release;

      yield* Effect.logDebug(`${release.tag_name} has no ${assetName}; trying an older release`);
    }

    return yield* new UpgradeBinaryError({
      message: `No release in the signed list of stable Composio CLI releases has ${assetName}. Nothing was installed. Report this at https://github.com/ComposioHQ/composio/issues.`,
    });
  });

const fetchLatestRelease = (
  ctx: UpgradeBinaryContext,
  verifier: SignedReleaseVerifier,
  platformArch: PlatformArch,
  options: {
    prerelease?: boolean;
    tag?: string;
  } = {}
) =>
  Effect.gen(function* () {
    const { githubConfig } = ctx;
    const prerelease = options.prerelease ?? false;
    const explicitTag = Option.fromNullishOr(options.tag ?? githubConfig.tag);
    const release = yield* explicitTag.pipe(
      Option.match({
        onNone: Effect.fn(function* () {
          yield* Effect.logDebug(
            `No tag specified, resolving latest package-scoped CLI ${prerelease ? 'beta' : 'stable'} release`
          );
          // The signed stable index answers "latest" wherever it is published.
          let indexed = Option.none<ReadonlyArray<string>>();

          if (!prerelease && isOfficialReleaseSource(githubConfig)) {
            indexed = yield* provideFsAndPath(ctx, stableReleasesFromIndex(verifier));
          }

          const latest = yield* Option.match(indexed, {
            onSome: versions => fetchNewestIndexedRelease(ctx, versions, platformArch),
            onNone: () => fetchLatestUnindexedRelease(ctx, platformArch, prerelease),
          });

          yield* Effect.logDebug(`Resolved latest CLI release tag: ${latest.tag_name}`);

          // Only an unpinned stable lookup answers what the update-check cache stores.
          if (!prerelease) {
            yield* ensureLatestAtOrAboveFloor(normalizeCliReleaseVersion(latest.tag_name));
            yield* provideFsAndPath(ctx, recordLatestStableRelease(latest.tag_name));
          }

          return latest;
        }),
        onSome: Effect.fn(function* (tag) {
          yield* Effect.logDebug(`Using tag: ${tag}`);
          const release = yield* fetchGitHubRelease(ctx, tag, platformArch);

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
  asset: GitHubReleaseAsset,
  onProgress: DownloadProgressReporter,
  signed: Option.Option<ManifestFile>
): Effect.Effect<Uint8Array, UpgradeBinaryError | ReleaseVerificationError> =>
  Effect.gen(function* () {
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
      Stream.mapError(
        cause =>
          new UpgradeBinaryError({
            cause,
            message: 'Failed to read downloaded binary',
          })
      ),
      Stream.runForEach(chunk => {
        parts.push(chunk);
        receivedBytes += chunk.length;

        // Stop reading as soon as the server sends more than was signed.
        if (Option.isSome(signed) && receivedBytes > signed.value.size) {
          return Effect.fail(archiveLargerThanSigned(asset.name, signed.value));
        }

        const now = Date.now();

        if (now - lastReportedAt < DOWNLOAD_PROGRESS_INTERVAL_MILLIS) {
          return Effect.void;
        }

        lastReportedAt = now;
        return onProgress({ receivedBytes, totalBytes });
      })
    );

    yield* onProgress({ receivedBytes, totalBytes: totalBytes ?? receivedBytes });

    return concatChunks(parts, receivedBytes);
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

    return yield* response.text.pipe(Effect.option, Effect.map(Option.map(parseChecksumsText)));
  });

interface SelectedArchive {
  readonly asset: GitHubReleaseAsset;
  readonly sha256: string;
  /** The manifest entry the download must match, when the release is signed. */
  readonly signed: Option.Option<ManifestFile>;
}

const noBinaryFor = (platformArch: PlatformArch, assetName: string) =>
  new UpgradeBinaryError({
    cause: `Binary not found: ${assetName}`,
    message: `No binary available for ${platformArch.platform}-${platformArch.arch}`,
  });

/**
 * The archive a signed manifest lists for this platform, with the size and hash it signed;
 * checksums.txt and GitHub's asset digest no longer apply.
 */
const selectSignedArchive = (
  ctx: UpgradeBinaryContext,
  release: GitHubRelease,
  manifest: ReleaseManifestV1,
  platformArch: PlatformArch
): Effect.Effect<SelectedArchive, UpgradeBinaryError | ReleaseVerificationError> =>
  Effect.gen(function* () {
    const { zipName, tarName } = archiveNames(platformArch);
    const name = ctx.platform !== 'win32' && manifest.files.has(tarName) ? tarName : zipName;
    const file = yield* signedArchive(manifest, name);
    const listed = release.assets.find(asset => asset.name === name);
    const url =
      listed?.browser_download_url ??
      (isOfficialReleaseSource(ctx.githubConfig)
        ? releaseAssetDownloadUrl({ assetName: name, tag: release.tag_name })
        : undefined);

    if (url === undefined) return yield* noBinaryFor(platformArch, name);

    return {
      asset: { name, browser_download_url: url, size: file.size },
      sha256: file.sha256,
      signed: Option.some(file),
    };
  });

/** The archive for this platform and the hash checksums.txt, or GitHub's digest, publishes. */
const selectChecksummedArchive = (
  ctx: UpgradeBinaryContext,
  release: GitHubRelease,
  platformArch: PlatformArch
): Effect.Effect<SelectedArchive, UpgradeBinaryError> =>
  Effect.gen(function* () {
    const checksums = Option.getOrUndefined(yield* fetchChecksums(ctx, release));
    const { zipName, tarName } = archiveNames(platformArch);
    const tarAsset =
      ctx.platform !== 'win32' && readSha256(checksums?.get(tarName))
        ? release.assets.find(asset => asset.name === tarName)
        : undefined;
    const asset = tarAsset ?? release.assets.find(asset => asset.name === zipName);

    if (!asset) return yield* noBinaryFor(platformArch, zipName);

    const sha256 = publishedSha256(asset, checksums);

    if (!sha256) {
      return yield* new UpgradeBinaryError({
        message: `No valid SHA-256 checksum for ${asset.name} in ${release.tag_name}. Retry the upgrade or choose another release.`,
      });
    }

    return { asset, sha256, signed: Option.none() };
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

/** `mapAtomicReplaceError` for a fenced replacement, whose `InstallLockLost` passes through. */
const mapFencedReplaceError =
  (message: string) =>
  (error: AtomicReplaceError | InstallLockLost): UpgradeBinaryError | InstallLockLost =>
    error instanceof InstallLockLost ? error : mapAtomicReplaceError(message)(error);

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
  targetDirectory: string,
  fence: InstallLock['fence']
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
      fence,
    })
  ).pipe(Effect.mapError(mapFencedReplaceError('Failed to update installed release manifest')));
};

/**
 * Saves each install file before a swap replaces it, and puts them back. Backups and the journal
 * that lists them (`SWAP_JOURNAL_FILENAME`) live in a `.composio-upgrade-*` folder next to the
 * files. The journal is written before each rename, so a swap that stops partway, because its
 * writer lost the lock, died or was killed, leaves a record the next lock holder restores. The
 * scope removes the folder unless such a record is left.
 */
const makeSwapJournal = (
  ctx: Pick<UpgradeBinaryContext, 'fs' | 'path'>,
  options: {
    readonly directory: string;
    readonly executable: string;
    readonly token: string;
    readonly fence: InstallLock['fence'];
  }
) =>
  Effect.gen(function* () {
    const { fs, path } = ctx;
    const { directory } = options;
    const entries: Array<{ readonly target: string; readonly backup: string | null }> = [];

    // Set once the journal on disk lists a file about to be renamed; cleared once nothing is left
    // for another writer to restore.
    let pending = false;
    const backupDirectory = yield* Effect.acquireRelease(
      fs.makeTempDirectory({ directory, prefix: '.composio-upgrade-' }),
      folder =>
        pending
          ? Effect.logDebug(`Left the unfinished swap in ${folder} for the next writer to restore`)
          : fs.remove(folder, { recursive: true, force: true }).pipe(Effect.ignore)
    ).pipe(
      Effect.mapError(
        cause =>
          new UpgradeBinaryError({
            cause,
            message: `Failed to create a backup folder in ${directory}`,
          })
      )
    );
    const executableBefore = Option.getOrNull(
      yield* fileIdentity(fs, options.executable).pipe(Effect.option)
    );

    let executableAside: string | undefined;
    const writeJournal = Effect.suspend(() =>
      atomicWriteFileString({
        fs,
        target: path.join(backupDirectory, SWAP_JOURNAL_FILENAME),
        contents: `${JSON.stringify({
          token: options.token,
          executable: path.relative(directory, options.executable),
          executableBefore,
          entries,
          executableAside,
        } satisfies SwapJournal)}\n`,
      })
    );

    const save = (target: string) =>
      Effect.gen(function* () {
        const relative = path.relative(directory, target);

        if (entries.some(entry => entry.target === relative)) return;

        if (!(yield* fs.exists(target))) {
          entries.push({ target: relative, backup: null });
        } else {
          const backup = String(entries.length);

          yield* fs.copyFile(target, path.join(backupDirectory, backup));
          entries.push({ target: relative, backup });
        }

        yield* writeJournal;
        pending = true;
      }).pipe(
        Effect.mapError(
          cause =>
            new UpgradeBinaryError({
              cause,
              message: `Failed to save ${target} before replacing it`,
            })
        )
      );

    /**
     * Records the name the executable is about to be set aside under (Windows), so a writer that
     * dies between that rename and the next leaves a journal that puts the executable back.
     */
    const setAside = (backupPath: string) =>
      Effect.gen(function* () {
        executableAside = path.relative(directory, backupPath);
        yield* writeJournal;
        pending = true;
      }).pipe(
        Effect.mapError(
          cause =>
            new UpgradeBinaryError({
              cause,
              message: `Failed to record that ${options.executable} is set aside`,
            })
        )
      );

    /** Newest first; a file that did not exist before is removed. */
    const restore = Effect.suspend(() =>
      pending
        ? restoreSwap(directory, backupDirectory, options.fence).pipe(
            Effect.provideService(FileSystem.FileSystem, fs),
            Effect.provideService(Path.Path, path),
            Effect.catch(cause =>
              Effect.as(
                Effect.logDebug(
                  `Could not restore the swap in ${backupDirectory}: ${String(cause)}`
                ),
                false
              )
            ),
            Effect.map(restored => {
              pending = !restored;
            })
          )
        : Effect.void
    );
    /** The executable is in place: the swap is done, and nothing is left to restore. */
    const commit = Effect.sync(() => {
      pending = false;
    });

    return { save, setAside, restore, commit };
  });

const replaceBinary = (
  ctx: Pick<UpgradeBinaryContext, 'fs' | 'path' | 'platform'>,
  sourcePath: string,
  targetPath: string,
  options: {
    releaseTag?: string;
    currentVersion: Option.Option<string>;
    /** The install lock this swap runs under, checked before every rename. */
    lock: InstallLock;
  }
): Effect.Effect<
  void,
  UpgradeBinaryError | UpgradeBelowMinimumError | InstallLockLost,
  Scope.Scope
> =>
  Effect.gen(function* () {
    const { fs, path } = ctx;
    const { fence } = options.lock;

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

    // What each rename replaces is saved first. A swap that fails partway puts it back, so the
    // install keeps one release's files; one that lost the lock leaves its journal, and the new
    // holder restores it before doing anything else.
    const journal = yield* makeSwapJournal(ctx, {
      directory: targetDirectory,
      executable: targetPath,
      token: options.lock.token,
      fence,
    });

    yield* Effect.gen(function* () {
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

        yield* fence;
        yield* journal.save(targetCompanion);
        yield* provideFsAndPath(
          ctx,
          atomicReplaceFile({ sourcePath: sourceCompanion, targetPath: targetCompanion, fence })
        ).pipe(
          Effect.mapError(
            mapFencedReplaceError(`Failed to replace companion module: ${relativePath}`)
          )
        );
      }

      yield* fence;
      yield* journal.save(path.join(targetDirectory, RELEASE_MANIFEST_FILENAME));
      yield* syncInstalledReleaseManifest(
        ctx,
        archiveCompanions,
        sourceDirectory,
        targetDirectory,
        fence
      );

      if (releaseTag) {
        const installedTagPath = path.join(targetDirectory, RUN_COMPANION_RELEASE_TAG_FILENAME);

        yield* fence;
        yield* journal.save(installedTagPath);
        yield* provideFsAndPath(
          ctx,
          atomicReplaceFile({
            sourcePath: stagedReleaseTagPath,
            targetPath: installedTagPath,
            fence,
          })
        ).pipe(
          Effect.mapError(mapFencedReplaceError('Failed to update installed release metadata'))
        );
      }

      // A name of its own: one still locked from an earlier upgrade can't block this one.
      const backupPath =
        ctx.platform === 'win32'
          ? `${targetPath}.old-${yield* Clock.currentTimeMillis}-${crypto.randomUUID().slice(0, 8)}`
          : undefined;

      yield* fence;

      if (backupPath !== undefined) yield* journal.setAside(backupPath);

      // Fenced again once the executable is staged: copying it takes long enough for this writer
      // to lose the lock meanwhile.
      yield* provideFsAndPath(
        ctx,
        atomicReplaceFile({ sourcePath, targetPath, mode: 0o755, backupPath, fence })
      ).pipe(Effect.mapError(mapFencedReplaceError('Failed to replace binary')));
      yield* journal.commit;
    }).pipe(
      Effect.tapError(error =>
        error instanceof InstallLockLost ? Effect.void : Effect.andThen(fence, journal.restore)
      ),
      // An interruption, such as the background updater's time limit, waits for the swap to end:
      // stopping between two renames would leave files from two releases.
      Effect.uninterruptible
    );

    const legacyLocalToolsPath = path.join(targetDirectory, LEGACY_LOCAL_TOOLS_DIRNAME);

    yield* fs
      .remove(legacyLocalToolsPath, { recursive: true, force: true })
      .pipe(
        Effect.catch(cause =>
          Effect.logDebug(`Could not remove obsolete ${legacyLocalToolsPath}: ${String(cause)}`)
        )
      );
  });

const provideLockServices = <A, E, R>(
  ctx: UpgradeBinaryContext,
  effect: Effect.Effect<A, E, FileSystem.FileSystem | Path.Path | NodeOs | R>
) => provideFsAndPath(ctx, effect).pipe(Effect.provideService(NodeOs, ctx.nodeOs));

/**
 * Takes the install lock for the rest of the scope. `composio upgrade` waits for another writer
 * with a message; the background updater (no `wait`) gives up at once.
 */
const lockInstall = (ctx: UpgradeBinaryContext, installDir: string, options: AcquireOptions) =>
  provideLockServices(ctx, acquireInstallLock(installDir, options)).pipe(
    Effect.mapError(error =>
      error instanceof InstallLockError
        ? new UpgradeBinaryError({ cause: error.cause, message: error.message })
        : error
    )
  );

const installedExecutableVersion = (ctx: UpgradeBinaryContext, execPath: string) =>
  readExecutableVersion(execPath).pipe(
    Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, ctx.spawner)
  );

/**
 * Records `--pin` under the swap's own lock, before it is released, so no background update can
 * replace the release between the swap and the pin.
 */
const recordPin = (ctx: UpgradeBinaryContext, lock: InstallLock) =>
  lock.fence.pipe(
    Effect.andThen(provideFsAndPath(ctx, writeUpdatePolicy(lock.installDir, 'pinned'))),
    Effect.as(true),
    Effect.catch(cause =>
      Effect.as(Effect.logDebug(`Could not record the pin: ${String(cause)}`), false)
    )
  );

/**
 * Records a plain `composio upgrade`: it lifts a pin and forgets the versions a go-back skipped.
 * Run under the swap's own lock, so a version another command chose meanwhile comes after it.
 */
const resumeAutoUpdates = (ctx: UpgradeBinaryContext, lock: InstallLock) =>
  lock.fence.pipe(
    Effect.andThen(
      provideFsAndPath(
        ctx,
        Effect.andThen(resumeUpdatePolicy(lock.installDir), clearSkipThrough(lock.installDir))
      )
    ),
    Effect.as(true),
    Effect.catch(cause =>
      Effect.as(Effect.logDebug(`Could not resume automatic updates: ${String(cause)}`), false)
    )
  );

const reportPinned = (tag: string, recorded: boolean) =>
  Effect.gen(function* () {
    const ui = yield* TerminalUI;

    yield* recorded
      ? ui.log.info(
          `Pinned to ${tag}. Run \`composio upgrade\` without a version to resume automatic updates.`
        )
      : ui.log.warn(`Could not pin ${tag}. Set COMPOSIO_NO_AUTO_UPDATE=1 to keep this release.`);
  });

interface CandidateInput {
  readonly skipThrough: Option.Option<string>;
  readonly failed: ReadonlyArray<FailedAttempt>;
}

/**
 * The release the background updater should install, from the signed stable index. Only the
 * manifests the walk reaches are fetched; one that is missing or does not verify is passed over.
 * Fails when the index itself does not verify, or is older than one this install accepted.
 */
const autoUpdateCandidate = (ctx: UpgradeBinaryContext, input: CandidateInput) =>
  Effect.gen(function* () {
    const currentPath = yield* getCurrentExecutablePath();
    const installed = yield* provideFsAndPath(
      ctx,
      resolveRecordedRunningCliVersion(currentPath, APP_VERSION)
    );

    if (Option.isNone(installed) || semver.valid(installed.value) === null) {
      yield* Effect.logDebug('The installed version is unknown; not choosing an update');
      return CandidateChoice.None({ reason: 'up-to-date' });
    }

    const verifier = yield* ctx.verifiers.forInstall({
      fetch: fetchSignedFileWith(ctx.httpClient),
      installDir: ctx.path.dirname(currentPath),
    });
    const index = yield* provideFsAndPath(ctx, fetchStableIndex(verifier));

    if (Option.isNone(index)) return CandidateChoice.None({ reason: 'unverified' });

    const assetName = getBinaryAssetName(yield* detectPlatform);
    const now = new Date(yield* Clock.currentTimeMillis);

    const checkManifest = (version: string) =>
      provideFsAndPath(
        ctx,
        fetchVerifiedManifest(
          verifier,
          Option.some(officialManifestLocation(`${CLI_RELEASE_TAG_PREFIX}${version}`)),
          { version, channel: 'stable' }
        )
      ).pipe(
        Effect.map(
          Option.match({
            onNone: () => ManifestCheck.Unsigned(),
            onSome: manifest => ManifestCheck.Verified({ manifest }),
          })
        ),
        Effect.catch(error =>
          Effect.as(
            Effect.logDebug(`Passing over composio ${version}: ${error.message}`),
            ManifestCheck.Refused({ reason: error.message })
          )
        )
      );

    return yield* chooseCandidate(
      {
        releases: index.value.releases,
        installed: installed.value,
        skipThrough: input.skipThrough,
        failed: input.failed,
        now,
        assetNames: [assetName],
      },
      checkManifest
    );
  });

export const FirstAutoUpdateRelease = Context.Reference<string | undefined>(
  'services/FirstAutoUpdateRelease',
  { defaultValue: () => CLI_FIRST_AUTO_UPDATE_RELEASE }
);

const warnIfBeforeAutoUpdates = (tag: string) =>
  Effect.gen(function* () {
    const first = yield* FirstAutoUpdateRelease;
    const version = normalizeCliReleaseVersion(tag);

    if (first === undefined || semver.valid(version) === null || semver.gte(version, first)) return;

    yield* (yield* TerminalUI).log.warn(
      `composio ${version} predates automatic updates and won't update itself. Run \`composio upgrade\` to get the latest release.`
    );
  });

const upgrade = (ctx: UpgradeBinaryContext, options: UpgradeOptions = {}) =>
  Effect.gen(function* () {
    const ui = yield* TerminalUI;
    const { unattended } = options;
    const attended = unattended === undefined;
    const waitWithMessage: AcquireOptions = {
      wait: { onWait: holder => ui.log.info(waitingForWriterMessage(holder)) },
    };
    const upgradeTarget = yield* DEBUG_CONFIG.UPGRADE_TARGET;
    const currentPath = yield* getCurrentExecutablePath();
    const prerelease = options.prerelease ?? false;
    const explicitTag = options.tag;
    const installDir = ctx.path.dirname(currentPath);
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
      yield* Effect.scoped(
        Effect.gen(function* () {
          const lock = yield* lockInstall(ctx, installDir, waitWithMessage);

          yield* replaceBinary(ctx, upgradeTarget, currentPath, {
            releaseTag: explicitTag,
            currentVersion,
            lock,
          });
        })
      );
      yield* ui.outro('Upgrade completed');
      return undefined;
    }

    const verifier = yield* ctx.verifiers.forInstall({
      fetch: fetchSignedFileWith(ctx.httpClient),
      installDir,
    });
    const pinning = attended && explicitTag !== undefined && options.pin === true;
    // An automatic update, a named version and `--beta` leave the policy as it was.
    const resuming = attended && explicitTag === undefined && !prerelease;

    let pinRecorded = false;
    // Whether the lock that checked for, or made, the swap also resumed automatic updates.
    let resumed = Option.none<boolean>();
    const didUpgrade = yield* ui.useMakeSpinner('Checking for updates...', spinner =>
      Effect.gen(function* () {
        const platformArch = yield* detectPlatform;
        const release = yield* fetchLatestRelease(ctx, verifier, platformArch, {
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

        const version = normalizeCliReleaseVersion(release.tag_name);
        const isLatestLookup = (explicitTag ?? ctx.githubConfig.tag) === undefined;
        const signedManifest = yield* provideFsAndPath(
          ctx,
          fetchVerifiedManifest(
            verifier,
            manifestLocation(release, isOfficialReleaseSource(ctx.githubConfig)),
            {
              version,
              // `--beta` asks for a beta, whatever the resolved tag looks like.
              channel: prerelease && isLatestLookup ? 'beta' : channelForVersion(version),
            }
          )
        );
        const selected = yield* Option.match(signedManifest, {
          onSome: manifest => selectSignedArchive(ctx, release, manifest, platformArch),
          onNone: () =>
            attended
              ? Effect.andThen(
                  ensureUnsignedAllowed(version),
                  selectChecksummedArchive(ctx, release, platformArch)
                )
              : Effect.fail(
                  new ReleaseVerificationError({
                    message: `composio ${version} has no signed manifest, and automatic updates install only signed releases.`,
                  })
                ),
        });
        const { asset, signed } = selected;
        const data = yield* downloadBinary(
          ctx,
          asset,
          progress => spinner.message(formatDownloadProgress(progress)),
          signed
        );

        yield* spinner.message('Verifying checksum...');
        yield* Option.match(signed, {
          onSome: file => verifySignedArchive(data, asset.name, file),
          onNone: () => verifyChecksum(data, selected.sha256, asset.name),
        });

        yield* spinner.message('Extracting...');

        // Staged next to the executable: its --version probe works where /tmp is mounted noexec,
        // and the swap is a rename on one volume. A staging folder left by a crash is swept.
        const tmpDir = yield* ctx.fs
          .makeTempDirectoryScoped({
            directory: installDir,
            prefix: '.composio-upgrade-',
          })
          .pipe(
            Effect.mapError(
              cause =>
                new UpgradeBinaryError({
                  cause,
                  message: 'Failed to create temporary directory',
                })
            )
          );
        const extractedBinary = yield* extractBinary(ctx, { name: asset.name, data }, tmpDir);

        if (unattended !== undefined) {
          yield* unattended.probe({
            binaryPath: extractedBinary.binaryPath,
            releaseTag: release.tag_name,
          });
        }

        const swapped = yield* Effect.scoped(
          Effect.gen(function* () {
            const lock = yield* lockInstall(
              ctx,
              installDir,
              attended
                ? { wait: { onWait: holder => spinner.message(waitingForWriterMessage(holder)) } }
                : {}
            );
            // The executable is the truth: a swap that stopped halfway left a tag that differs
            // from it, and this swap redoes it.
            const onDisk = yield* installedExecutableVersion(ctx, currentPath);
            const target = normalizeCliReleaseVersion(release.tag_name);
            const alreadyInstalled = Option.exists(
              onDisk,
              version => semver.valid(target) !== null && semver.gte(version, target)
            );

            // Another writer installed this release, or a newer one, while this one downloaded.
            // A requested version is installed again as asked.
            if (alreadyInstalled && (explicitTag === undefined || !attended)) {
              if (resuming) resumed = Option.some(yield* resumeAutoUpdates(ctx, lock));

              return false;
            }

            if (unattended !== undefined && !(yield* unattended.stillWanted)) return false;

            const left = Option.orElse(onDisk, () => currentVersion);
            const leaving = Option.filter(
              left,
              version =>
                semver.valid(target) !== null &&
                semver.valid(version) !== null &&
                semver.lt(target, version)
            );

            // Going back: the updater must not bring back the version left, so the skip is
            // written before the swap, and a swap that fails leaves it in place.
            if (attended && options.pin !== true && Option.isSome(leaving)) {
              yield* lock.fence;
              yield* provideFsAndPath(ctx, raiseSkipThrough(installDir, leaving.value)).pipe(
                Effect.mapError(
                  cause =>
                    new UpgradeBinaryError({
                      cause,
                      message: `Could not record that automatic updates should skip ${leaving.value}`,
                    })
                )
              );
            }

            // The policy is written under the swap's lock and in its uninterruptible step: an
            // interruption can't keep the release without its policy, and a version another
            // command chooses meanwhile waits for both.
            yield* Effect.uninterruptible(
              Effect.gen(function* () {
                yield* replaceBinary(ctx, extractedBinary.binaryPath, currentPath, {
                  releaseTag: release.tag_name,
                  currentVersion: left,
                  lock,
                });

                if (pinning) pinRecorded = yield* recordPin(ctx, lock);

                if (resuming) resumed = Option.some(yield* resumeAutoUpdates(ctx, lock));
              })
            );

            yield* sweepInstall(lock, ctx.path.join(ctx.nodeOs.homedir, '.composio')).pipe(
              Effect.provideService(FileSystem.FileSystem, ctx.fs),
              Effect.provideService(Path.Path, ctx.path)
            );
            return true;
          })
        );

        if (!swapped) {
          yield* spinner.stop(`${release.tag_name} is already installed.`);
          return false;
        }

        yield* spinner.stop('Upgrade completed!');
        return release.tag_name;
      })
    );

    if (pinning) {
      yield* reportPinned(explicitTag, pinRecorded);
    } else if (resuming) {
      // Already the latest release, so no swap took the lock.
      const lifted = yield* Option.match(resumed, {
        onSome: Effect.succeed,
        onNone: () =>
          Effect.scoped(
            Effect.flatMap(lockInstall(ctx, installDir, waitWithMessage), lock =>
              resumeAutoUpdates(ctx, lock)
            )
          ).pipe(Effect.orElseSucceed(() => false)),
      });

      if (!lifted) yield* ui.log.warn(`Could not resume automatic updates in ${installDir}.`);
    }

    if (attended && explicitTag !== undefined && didUpgrade !== false) {
      yield* warnIfBeforeAutoUpdates(explicitTag);
    }

    yield* ui.outro(
      didUpgrade ? 'Restart your terminal to use the new version.' : 'No upgrade needed.'
    );

    return didUpgrade || undefined; // release tag string, or undefined if no upgrade
  });

// Service to manage CLI binary upgrades
const makeUpgradeBinary = Effect.gen(function* () {
  const ctx: UpgradeBinaryContext = {
    httpClient: verifyCertificates(yield* HttpClient.HttpClient),
    fs: yield* FileSystem.FileSystem,
    path: yield* Path.Path,
    githubConfig: yield* GITHUB_CONFIG,
    platform: (yield* NodeOs).platform,
    verifiers: yield* SignedReleaseVerifiers,
    spawner: yield* ChildProcessSpawner.ChildProcessSpawner,
    nodeOs: yield* NodeOs,
  };

  return {
    upgrade: (options: UpgradeOptions = {}) => upgrade(ctx, options),
    autoUpdateCandidate: (input: CandidateInput) => autoUpdateCandidate(ctx, input),
  } as const;
});

export type UpgradeBinaryShape = Effect.Success<typeof makeUpgradeBinary>;

export class UpgradeBinary extends Context.Service<UpgradeBinary, UpgradeBinaryShape>()(
  'services/UpgradeBinary'
) {
  static readonly Default = Layer.effect(UpgradeBinary, makeUpgradeBinary).pipe(
    Layer.provide(Layer.mergeAll(BunPath.layer, SignedReleaseVerifiers.Default))
  );
}
