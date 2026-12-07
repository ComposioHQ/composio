import { test } from 'bun:test';
import { describe, expect, it } from '@voila.dev/effect-bun-test';
import { Effect, Option } from 'effect';
import { HttpClient, HttpClientResponse } from 'effect/http';
import {
  CLI_RELEASE_METADATA_URL,
  fetchCliReleaseByTag,
  fetchLatestCliRelease,
  fetchLatestStableTagFromMetadata,
  fetchReleaseFromDownloadPath,
  parseLatestStableReleaseMetadata,
  type GitHubRelease,
} from 'src/effects/resolve-cli-release';

const githubConfig = {
  apiBaseUrl: 'https://api.github.test',
  owner: 'ComposioHQ',
  repo: 'composio',
};

const stubHttpClient = (body: unknown) =>
  HttpClient.make(request =>
    Effect.succeed(
      HttpClientResponse.fromWeb(
        request,
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
    )
  );

/** Answers every request with one canned response and records each request's headers. */
const recordingHttpClient = (
  status: number,
  body: unknown,
  headers: Record<string, string> = {}
) => {
  const requests: Array<{ url: string; headers: Readonly<Record<string, string>> }> = [];
  const httpClient = HttpClient.make(request =>
    Effect.sync(() => {
      requests.push({ url: request.url, headers: request.headers });
      return HttpClientResponse.fromWeb(
        request,
        new Response(JSON.stringify(body), {
          status,
          headers: { 'Content-Type': 'application/json', ...headers },
        })
      );
    })
  );
  return { httpClient, requests };
};

const RATE_LIMIT_RESET_SECONDS = Date.UTC(2026, 11, 5, 10, 0, 0) / 1000;
const RATE_LIMIT_HEADERS = {
  'x-ratelimit-remaining': '0',
  'x-ratelimit-reset': String(RATE_LIMIT_RESET_SECONDS),
};

const hasRequiredAsset = (release: GitHubRelease) =>
  release.assets.some(asset => asset.name === 'composio-darwin-arm64');

describe('fetchLatestCliRelease', () => {
  it.effect('skips malformed release entries instead of failing resolution', () =>
    Effect.gen(function* () {
      const malformedDraft = {
        tag_name: '@composio/cli@0.3.0',
        draft: true,
        assets: [{ name: 'composio-darwin-arm64', browser_download_url: null }],
      };
      const wellFormed = {
        tag_name: '@composio/cli@0.2.9',
        prerelease: false,
        assets: [
          { name: 'composio-darwin-arm64', browser_download_url: 'https://example.test/cli' },
        ],
      };
      const unrelated = { something: 'else entirely' };

      const latest = yield* fetchLatestCliRelease({
        assetDescription: 'darwin-arm64 binary',
        channel: 'stable',
        githubConfig,
        hasRequiredAsset,
        httpClient: stubHttpClient([malformedDraft, unrelated, wellFormed]),
      });

      expect(latest.tag_name).toBe('@composio/cli@0.2.9');
    })
  );

  it.effect('still fails with a decode error when the body is not an array', () =>
    Effect.gen(function* () {
      const failure = yield* fetchLatestCliRelease({
        assetDescription: 'darwin-arm64 binary',
        channel: 'stable',
        githubConfig,
        hasRequiredAsset,
        httpClient: stubHttpClient({ message: 'rate limited' }),
      }).pipe(Effect.flip);

      expect(failure.reason).toBe('decode');
    })
  );

  it.effect('reports not-found when every entry is malformed', () =>
    Effect.gen(function* () {
      const failure = yield* fetchLatestCliRelease({
        assetDescription: 'darwin-arm64 binary',
        channel: 'stable',
        githubConfig,
        hasRequiredAsset,
        httpClient: stubHttpClient([{ tag_name: '' }, { assets: 'nope' }]),
      }).pipe(Effect.flip);

      expect(failure.reason).toBe('not-found');
    })
  );
});

describe('fetchCliReleaseByTag', () => {
  const tag = '@composio/cli@0.6.4';

  it.effect('sends the configured GitHub token as a bearer token', () =>
    Effect.gen(function* () {
      const { httpClient, requests } = recordingHttpClient(200, { assets: [] });

      yield* fetchCliReleaseByTag({
        githubConfig: { ...githubConfig, accessToken: 'test-token' },
        httpClient,
        tag,
      });

      expect(requests).toHaveLength(1);
      expect(requests[0]?.url).toBe(
        `https://api.github.test/repos/ComposioHQ/composio/releases/tags/${encodeURIComponent(tag)}`
      );
      expect(requests[0]?.headers.authorization).toBe('Bearer test-token');
    })
  );

  it.effect('sends no authorization header without a token', () =>
    Effect.gen(function* () {
      const { httpClient, requests } = recordingHttpClient(200, { assets: [] });

      yield* fetchCliReleaseByTag({ githubConfig, httpClient, tag });

      expect(requests[0]?.headers.authorization).toBeUndefined();
    })
  );

  it.effect(
    'reports an exhausted rate limit with its reset time instead of a missing release',
    () =>
      Effect.gen(function* () {
        const { httpClient } = recordingHttpClient(
          403,
          { message: 'API rate limit exceeded for 203.0.113.7.' },
          RATE_LIMIT_HEADERS
        );

        const failure = yield* fetchCliReleaseByTag({ githubConfig, httpClient, tag }).pipe(
          Effect.flip
        );

        expect(failure).toMatchObject({ reason: 'rate-limit', status: 403 });
        expect(failure.message).toBe(
          'GitHub API rate limit exceeded while fetching release @composio/cli@0.6.4. Retry after 2026-12-05T10:00:00Z, or set COMPOSIO_GITHUB_ACCESS_TOKEN to a GitHub token to raise the limit.'
        );
        expect(failure.message).not.toContain('not found');
      })
  );

  it.effect('recognizes a rate-limit message on a 403 without rate-limit headers', () =>
    Effect.gen(function* () {
      const { httpClient } = recordingHttpClient(403, {
        message: 'You have exceeded a secondary rate limit.',
      });

      const failure = yield* fetchCliReleaseByTag({
        githubConfig: { ...githubConfig, accessToken: 'test-token' },
        httpClient,
        tag,
      }).pipe(Effect.flip);

      expect(failure.reason).toBe('rate-limit');
      expect(failure.message).toBe(
        'GitHub API rate limit exceeded while fetching release @composio/cli@0.6.4. Retry later.'
      );
    })
  );

  it.effect('keeps a forbidden response without a rate-limit signal as an HTTP failure', () =>
    Effect.gen(function* () {
      const { httpClient } = recordingHttpClient(403, { message: 'Resource not accessible' });

      const failure = yield* fetchCliReleaseByTag({ githubConfig, httpClient, tag }).pipe(
        Effect.flip
      );

      expect(failure).toMatchObject({ reason: 'http-status', status: 403 });
      expect(failure.message).toBe('Failed to fetch release @composio/cli@0.6.4 (HTTP 403)');
    })
  );

  it.effect('reports a 404 as a missing release', () =>
    Effect.gen(function* () {
      const { httpClient } = recordingHttpClient(404, { message: 'Not Found' });

      const failure = yield* fetchCliReleaseByTag({ githubConfig, httpClient, tag }).pipe(
        Effect.flip
      );

      expect(failure).toMatchObject({ reason: 'http-status', status: 404 });
      expect(failure.message).toBe('Release @composio/cli@0.6.4 not found (HTTP 404)');
    })
  );
});

describe('fetchLatestCliRelease authentication and rate limits', () => {
  it.effect('sends the configured GitHub token as a bearer token', () =>
    Effect.gen(function* () {
      const { httpClient, requests } = recordingHttpClient(200, [
        {
          tag_name: '@composio/cli@0.2.9',
          prerelease: false,
          assets: [
            { name: 'composio-darwin-arm64', browser_download_url: 'https://example.test/cli' },
          ],
        },
      ]);

      yield* fetchLatestCliRelease({
        assetDescription: 'darwin-arm64 binary',
        channel: 'stable',
        githubConfig: { ...githubConfig, accessToken: 'test-token' },
        hasRequiredAsset,
        httpClient,
      });

      expect(requests[0]?.headers.authorization).toBe('Bearer test-token');
    })
  );

  it.effect('reports a 429 as a rate limit with its retry delay', () =>
    Effect.gen(function* () {
      const { httpClient } = recordingHttpClient(
        429,
        { message: 'Too Many Requests' },
        { 'retry-after': '60' }
      );

      const failure = yield* fetchLatestCliRelease({
        assetDescription: 'darwin-arm64 binary',
        channel: 'stable',
        githubConfig,
        hasRequiredAsset,
        httpClient,
      }).pipe(Effect.flip);

      expect(failure).toMatchObject({ reason: 'rate-limit', status: 429 });
      expect(failure.message).toBe(
        'GitHub API rate limit exceeded while fetching stable releases. Retry in 60 seconds, or set COMPOSIO_GITHUB_ACCESS_TOKEN to a GitHub token to raise the limit.'
      );
    })
  );
});

describe('parseLatestStableReleaseMetadata', () => {
  test.each([
    ['@composio/cli@0.6.5', '@composio/cli@0.6.5'],
    ['@composio/cli@0.6.5\n', '@composio/cli@0.6.5'],
    ['@composio/cli@0.6.5\r\n', '@composio/cli@0.6.5'],
  ])('accepts %j', (body, tag) => {
    expect(parseLatestStableReleaseMetadata(body)).toEqual(Option.some(tag));
  });

  test.each([
    ['a second line', '@composio/cli@0.6.5\n@composio/cli@0.6.4\n'],
    ['a beta tag', '@composio/cli@0.6.6-beta.1\n'],
    ['another package', '@composio/core@0.6.5\n'],
    ['surrounding whitespace', ' @composio/cli@0.6.5\n'],
    ['an HTML page', '<!DOCTYPE html><html></html>'],
    ['an empty file', ''],
  ])('rejects %s', (_label, body) => {
    expect(parseLatestStableReleaseMetadata(body)).toEqual(Option.none());
  });
});

/** Answers each request from `routes` by URL (404 for any other) and records the URLs. */
const routedHttpClient = (routes: Record<string, { status: number; body: string }>) => {
  const urls: string[] = [];
  const httpClient = HttpClient.make(request =>
    Effect.sync(() => {
      urls.push(request.url);
      const route = routes[request.url] ?? { status: 404, body: 'Not Found' };
      return HttpClientResponse.fromWeb(
        request,
        new Response(route.body, { status: route.status })
      );
    })
  );
  return { httpClient, urls };
};

describe('fetchLatestStableTagFromMetadata', () => {
  it.effect('reads the latest stable tag from the metadata branch', () =>
    Effect.gen(function* () {
      const { httpClient, urls } = routedHttpClient({
        [CLI_RELEASE_METADATA_URL]: { status: 200, body: '@composio/cli@0.6.5\n' },
      });

      expect(yield* fetchLatestStableTagFromMetadata(httpClient)).toEqual(
        Option.some('@composio/cli@0.6.5')
      );
      expect(urls).toEqual([
        'https://raw.githubusercontent.com/ComposioHQ/composio/cli-release-metadata/latest.txt',
      ]);
    })
  );

  it.effect.each([
    ['missing', { status: 404, body: 'Not Found' }],
    ['malformed', { status: 200, body: '<!DOCTYPE html><html></html>' }],
  ] as const)('returns None when the metadata is %s', ([, route]) =>
    Effect.gen(function* () {
      const { httpClient } = routedHttpClient({ [CLI_RELEASE_METADATA_URL]: route });

      expect(yield* fetchLatestStableTagFromMetadata(httpClient)).toEqual(Option.none());
    })
  );
});

describe('fetchReleaseFromDownloadPath', () => {
  const tag = '@composio/cli@0.6.5';
  const base = `https://github.com/ComposioHQ/composio/releases/download/${encodeURIComponent(tag)}`;

  it.effect('lists the assets checksums.txt names at their download URLs', () =>
    Effect.gen(function* () {
      const { httpClient, urls } = routedHttpClient({
        [`${base}/checksums.txt`]: {
          status: 200,
          body: `${'a'.repeat(64)}  composio-darwin-aarch64.zip\n${'b'.repeat(64)}  composio-skill.zip\n`,
        },
      });

      const release = yield* fetchReleaseFromDownloadPath({
        githubConfig: {
          apiBaseUrl: 'https://api.github.com',
          owner: 'ComposioHQ',
          repo: 'composio',
        },
        httpClient,
        tag,
      });

      expect(release).toEqual(
        Option.some({
          tag_name: tag,
          prerelease: false,
          draft: false,
          assets: ['composio-darwin-aarch64.zip', 'composio-skill.zip', 'checksums.txt'].map(
            name => ({ name, browser_download_url: `${base}/${name}` })
          ),
        })
      );
      expect(urls).toEqual([`${base}/checksums.txt`]);
    })
  );

  it.effect('returns None when the release has no checksums.txt', () =>
    Effect.gen(function* () {
      const { httpClient } = routedHttpClient({});

      const release = yield* fetchReleaseFromDownloadPath({
        githubConfig: {
          apiBaseUrl: 'https://api.github.com',
          owner: 'ComposioHQ',
          repo: 'composio',
        },
        httpClient,
        tag,
      });

      expect(release).toEqual(Option.none());
    })
  );
});
