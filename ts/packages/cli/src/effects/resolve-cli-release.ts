import { Data, Effect, Option, Schema } from 'effect';
import type { HttpClient } from 'effect/http';
import { HttpClientResponse } from 'effect/http';
import { semverComparator } from 'src/effects/compare-semver';
import { GITHUB_REPO, type CliReleaseChannel } from 'src/constants';
import type { GitHubConfig } from 'src/config';
import { channelForVersion } from 'src/services/release-signature';
import { parseChecksumsText } from 'src/utils/checksums';

export const GitHubReleaseAsset = Schema.Struct({
  name: Schema.NonEmptyString,
  browser_download_url: Schema.NonEmptyString,
  // Present on every real GitHub asset; optional so a release payload that omits
  // it still decodes and the download simply reports progress without a total.
  size: Schema.optional(Schema.Number),
  digest: Schema.optional(Schema.NullOr(Schema.String)),
});
export type GitHubReleaseAsset = typeof GitHubReleaseAsset.Type;
export const GitHubReleaseAssets = Schema.Array(GitHubReleaseAsset);

export const GitHubRelease = Schema.Struct({
  tag_name: Schema.NonEmptyString,
  prerelease: Schema.optional(Schema.Boolean),
  draft: Schema.optional(Schema.Boolean),
  assets: GitHubReleaseAssets,
});
export type GitHubRelease = typeof GitHubRelease.Type;

// Decoded per element: the endpoint returns up to 100 releases spanning the
// whole repo, and one deviant entry (a draft mid-upload with a null asset
// URL) must not fail resolution for the well-formed CLI releases.
const RawGitHubReleases = Schema.Array(Schema.Unknown);
const decodeGitHubRelease = Schema.decodeUnknownOption(GitHubRelease);

export class CliReleaseResolutionError extends Data.TaggedError(
  'effects/CliReleaseResolutionError'
)<{
  readonly cause?: unknown;
  readonly message: string;
  readonly reason: 'request' | 'http-status' | 'rate-limit' | 'decode' | 'not-found' | 'compare';
  readonly status?: number;
}> {}

export type GitHubRepoConfig = Pick<GitHubConfig, 'apiBaseUrl'> & {
  /** Sent as a bearer token on release API requests, which raises GitHub's rate limit. */
  readonly accessToken?: string | undefined;
};

/**
 * Whether releases come from github.com with no API override, the source whose release
 * download path the CLI may build itself (as `install.sh` does). A custom
 * `COMPOSIO_GITHUB_API_BASE_URL` stays on the release API.
 */
export const isOfficialReleaseSource = (githubConfig: GitHubRepoConfig): boolean =>
  githubConfig.apiBaseUrl === GITHUB_REPO.API_BASE_URL;

/** The release API's collection for the CLI's repository; `/tags/<tag>` names one release. */
export const releasesApiUrl = ({ apiBaseUrl }: Pick<GitHubConfig, 'apiBaseUrl'>): string =>
  `${apiBaseUrl}/repos/${GITHUB_REPO.OWNER}/${GITHUB_REPO.REPO}/releases`;

/**
 * The download URL GitHub gives a release asset. Downloads are served outside the REST API,
 * so they do not spend its rate limit.
 */
export const releaseAssetDownloadUrl = ({
  assetName,
  tag,
}: {
  assetName: string;
  tag: string;
}): string =>
  `https://github.com/${GITHUB_REPO.OWNER}/${GITHUB_REPO.REPO}/releases/download/${encodeURIComponent(tag)}/${encodeURIComponent(assetName)}`;

/**
 * The `cli-release-metadata` branch, written only by the stable release workflow. Served by
 * raw.githubusercontent.com, outside the REST API's rate limit.
 */
export const CLI_RELEASE_METADATA_BASE_URL = `https://raw.githubusercontent.com/${GITHUB_REPO.OWNER}/${GITHUB_REPO.REPO}/cli-release-metadata/`;

/**
 * The latest stable CLI tag, kept on the metadata branch by
 * `.github/scripts/cli-release/update-release-metadata.sh`. Beta releases never move it.
 */
export const CLI_RELEASE_METADATA_URL = `${CLI_RELEASE_METADATA_BASE_URL}latest.txt`;

const STABLE_CLI_RELEASE_TAG_PATTERN = /^@composio\/cli@\d+\.\d+\.\d+$/u;

/**
 * The tag `latest.txt` names, accepted as `install.sh` accepts it: a single line holding a
 * stable `@composio/cli@X.Y.Z` tag, carriage returns and trailing newlines ignored.
 */
export const parseLatestStableReleaseMetadata = (body: string): Option.Option<string> => {
  const content = body.replaceAll('\r', '').replace(/\n+$/u, '');

  return !content.includes('\n') && STABLE_CLI_RELEASE_TAG_PATTERN.test(content)
    ? Option.some(content)
    : Option.none();
};

export const isSuccessStatus = (status: number) => status >= 200 && status < 300;

/**
 * The latest stable tag from `latest.txt`, for the official source only (callers check
 * `isOfficialReleaseSource`). None when the file is unreachable or malformed, so the caller
 * falls back to the release API.
 */
export const fetchLatestStableTagFromMetadata = (
  httpClient: HttpClient.HttpClient
): Effect.Effect<Option.Option<string>> =>
  Effect.gen(function* () {
    const tag = yield* downloadText(httpClient, CLI_RELEASE_METADATA_URL).pipe(
      Effect.map(Option.flatMap(parseLatestStableReleaseMetadata))
    );

    yield* Option.match(tag, {
      onNone: () =>
        Effect.logDebug('CLI release metadata is unavailable; using the GitHub release API'),
      onSome: value => Effect.logDebug(`CLI release metadata names ${value}`),
    });
    return tag;
  });

/** The body of a 2xx response to a GET of `url`, or None when the request or status failed. */
const downloadText = (
  httpClient: HttpClient.HttpClient,
  url: string
): Effect.Effect<Option.Option<string>> =>
  httpClient.get(url).pipe(
    Effect.flatMap(response =>
      isSuccessStatus(response.status)
        ? Effect.map(response.text, Option.some)
        : Effect.succeed(Option.none<string>())
    ),
    Effect.catch(() => Effect.succeed(Option.none<string>()))
  );

/**
 * A release read from its download path alone: the assets its `checksums.txt` lists, each at
 * its deterministic download URL. Official releases list every asset there, so it stands in
 * for the release API's asset list. None when the manifest is unavailable or lists nothing.
 */
export const fetchReleaseFromDownloadPath = ({
  httpClient,
  tag,
}: {
  httpClient: HttpClient.HttpClient;
  tag: string;
}): Effect.Effect<Option.Option<GitHubRelease>> =>
  downloadText(httpClient, releaseAssetDownloadUrl({ assetName: 'checksums.txt', tag })).pipe(
    Effect.map(
      Option.flatMap((text): Option.Option<GitHubRelease> => {
        const manifest = parseChecksumsText(text);

        return manifest.size === 0
          ? Option.none()
          : Option.some({
              tag_name: tag,
              prerelease: tag.includes('-'),
              draft: false,
              assets: [...manifest.keys(), 'checksums.txt'].map(assetName => ({
                name: assetName,
                browser_download_url: releaseAssetDownloadUrl({ assetName, tag }),
              })),
            });
      })
    )
  );

const GITHUB_API_HEADERS = { accept: 'application/vnd.github+json' } as const;

const fetchGitHubApi = (
  httpClient: HttpClient.HttpClient,
  githubConfig: GitHubRepoConfig,
  url: string
) =>
  httpClient.get(url, {
    headers: githubConfig.accessToken
      ? { ...GITHUB_API_HEADERS, authorization: `Bearer ${githubConfig.accessToken}` }
      : GITHUB_API_HEADERS,
  });

const RATE_LIMIT_MESSAGE = /rate limit/iu;

const formatRateLimitReset = (headers: HttpClientResponse.HttpClientResponse['headers']) => {
  const resetSeconds = Number(headers['x-ratelimit-reset']);

  if (Number.isFinite(resetSeconds) && resetSeconds > 0) {
    return `after ${new Date(resetSeconds * 1000).toISOString().replace(/\.\d{3}Z$/u, 'Z')}`;
  }

  const retryAfterSeconds = Number(headers['retry-after']);

  if (Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0) {
    return `in ${retryAfterSeconds} seconds`;
  }

  return 'later';
};

/**
 * Fails with the error for a non-2xx release API response. GitHub reports an exhausted rate limit
 * as a 429, or as a 403 with `x-ratelimit-remaining: 0` or a rate-limit message, which
 * must not read as a missing release.
 */
const releaseApiStatusError = ({
  action,
  githubConfig,
  httpStatusMessage,
  response,
}: {
  action: string;
  githubConfig: GitHubRepoConfig;
  httpStatusMessage: string;
  response: HttpClientResponse.HttpClientResponse;
}) =>
  Effect.gen(function* () {
    const { headers, status } = response;
    const rateLimited =
      status === 429 ||
      (status === 403 &&
        (headers['x-ratelimit-remaining'] === '0' ||
          RATE_LIMIT_MESSAGE.test(yield* response.text.pipe(Effect.orElseSucceed(() => '')))));

    if (!rateLimited) {
      return yield* new CliReleaseResolutionError({
        message: httpStatusMessage,
        reason: 'http-status',
        status,
      });
    }

    const tokenHint = githubConfig.accessToken
      ? ''
      : ', or set COMPOSIO_GITHUB_ACCESS_TOKEN to a GitHub token to raise the limit';

    return yield* new CliReleaseResolutionError({
      message: `GitHub API rate limit exceeded while ${action}. Retry ${formatRateLimitReset(headers)}${tokenHint}.`,
      reason: 'rate-limit',
      status,
    });
  });

export const CLI_RELEASE_TAG_PATTERN = /^@composio\/cli@\d+\.\d+\.\d+.*$/;

/** The version a `@composio/cli@<version>` tag names. */
const cliReleaseVersion = (tag: string): string => tag.slice(tag.lastIndexOf('@') + 1);

// Lenient where a mirror may omit fields: only the assets are required.
const GitHubReleaseByTag = Schema.Struct({
  tag_name: Schema.optional(Schema.NonEmptyString),
  prerelease: Schema.optional(Schema.Boolean),
  draft: Schema.optional(Schema.Boolean),
  assets: GitHubReleaseAssets,
});

export const fetchCliReleaseByTag = ({
  githubConfig,
  httpClient,
  tag,
}: {
  githubConfig: GitHubRepoConfig;
  httpClient: HttpClient.HttpClient;
  tag: string;
}) =>
  Effect.gen(function* () {
    const releaseUrl = `${releasesApiUrl(githubConfig)}/tags/${encodeURIComponent(tag)}`;
    const releaseResponse = yield* fetchGitHubApi(httpClient, githubConfig, releaseUrl).pipe(
      Effect.mapError(
        cause =>
          new CliReleaseResolutionError({
            cause,
            message: `Failed to fetch release ${tag}`,
            reason: 'request',
          })
      )
    );

    if (releaseResponse.status < 200 || releaseResponse.status >= 300) {
      return yield* releaseApiStatusError({
        action: `fetching release ${tag}`,
        githubConfig,
        httpStatusMessage:
          releaseResponse.status === 404
            ? `Release ${tag} not found (HTTP 404)`
            : `Failed to fetch release ${tag} (HTTP ${releaseResponse.status})`,
        response: releaseResponse,
      });
    }

    return yield* HttpClientResponse.schemaBodyJson(GitHubReleaseByTag)(releaseResponse).pipe(
      Effect.map((release): GitHubRelease => ({ ...release, tag_name: release.tag_name ?? tag })),
      Effect.mapError(
        cause =>
          new CliReleaseResolutionError({
            cause,
            message: `Failed to decode release ${tag}`,
            reason: 'decode',
          })
      )
    );
  });

export const fetchLatestCliRelease = ({
  assetDescription,
  channel,
  githubConfig,
  hasRequiredAsset,
  httpClient,
}: {
  assetDescription: string;
  channel: CliReleaseChannel;
  githubConfig: GitHubRepoConfig;
  hasRequiredAsset: (release: GitHubRelease) => boolean;
  httpClient: HttpClient.HttpClient;
}) =>
  Effect.gen(function* () {
    const releaseUrl = `${releasesApiUrl(githubConfig)}?per_page=100`;
    const releaseResponse = yield* fetchGitHubApi(httpClient, githubConfig, releaseUrl).pipe(
      Effect.mapError(
        cause =>
          new CliReleaseResolutionError({
            cause,
            message: `Failed to fetch ${channel} releases from GitHub`,
            reason: 'request',
          })
      )
    );

    if (releaseResponse.status < 200 || releaseResponse.status >= 300) {
      return yield* releaseApiStatusError({
        action: `fetching ${channel} releases`,
        githubConfig,
        httpStatusMessage: `Failed to fetch ${channel} releases from GitHub (HTTP ${releaseResponse.status})`,
        response: releaseResponse,
      });
    }

    const rawReleases = yield* HttpClientResponse.schemaBodyJson(RawGitHubReleases)(
      releaseResponse
    ).pipe(
      Effect.mapError(
        cause =>
          new CliReleaseResolutionError({
            cause,
            message: 'Failed to decode GitHub releases response',
            reason: 'decode',
          })
      )
    );
    const releases = rawReleases.flatMap(entry =>
      Option.match(decodeGitHubRelease(entry), {
        onNone: () => [],
        onSome: release => [release],
      })
    );

    if (releases.length < rawReleases.length) {
      yield* Effect.logDebug(
        `Skipped ${rawReleases.length - releases.length} malformed GitHub release entries.`
      );
    }

    const prerelease = channel === 'beta';
    const matchingReleases = releases.filter(
      release =>
        (release.prerelease === undefined
          ? prerelease === false
          : release.prerelease === prerelease) &&
        // A stable release flagged prerelease, as a withdrawn one is, never answers the beta channel.
        (!prerelease || channelForVersion(cliReleaseVersion(release.tag_name)) === 'beta') &&
        release.draft !== true &&
        CLI_RELEASE_TAG_PATTERN.test(release.tag_name) &&
        hasRequiredAsset(release)
    );

    if (matchingReleases.length === 0) {
      return yield* Effect.fail(
        new CliReleaseResolutionError({
          message: `No ${channel} CLI releases found with ${assetDescription}`,
          reason: 'not-found',
        })
      );
    }

    let latest = matchingReleases[0];

    for (const release of matchingReleases.slice(1)) {
      const comparison = yield* semverComparator(latest.tag_name, release.tag_name).pipe(
        Effect.mapError(
          cause =>
            new CliReleaseResolutionError({
              cause,
              message: `Failed to compare release versions: ${latest.tag_name} and ${release.tag_name}`,
              reason: 'compare',
            })
        )
      );

      if (comparison < 0) {
        latest = release;
      }
    }

    return latest;
  });
