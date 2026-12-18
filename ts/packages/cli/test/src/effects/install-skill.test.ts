import { createHash } from 'node:crypto';
import { stubValue } from 'test/__utils__/test-state';
import { describe, expect, it } from '@voila.dev/effect-bun-test';
import { vi } from 'bun:test';
import { Config, ConfigProvider, Effect, FileSystem, Layer, Path, PlatformError } from 'effect';
import { FetchHttpClient, HttpClient, HttpClientResponse } from 'effect/http';
import * as BunFileSystem from '@effect/platform-bun/BunFileSystem';
import * as BunPath from '@effect/platform-bun/BunPath';
import * as tempy from 'tempy';
import { TerminalUITest } from 'test/__utils__/services/terminal-ui-test';
import { startTestHttpServer } from 'test/__utils__/http-server';
import {
  inferSkillReleaseChannel,
  installSkill,
  refreshInstalledSkills,
  resolveInstalledSkillName,
  resolveSkillReleaseTag,
  resolveTargetSkillPath,
  SKILL_RELEASE_TAG_FILENAME,
  SkillInstallError,
  type SkillReleaseChannel,
} from 'src/effects/install-skill';
import { GITHUB_CONFIG } from 'src/config';
import { CliReleaseResolutionError } from 'src/effects/resolve-cli-release';
import { defaultNodeOs, NodeOs } from 'src/services/node-os';
import { removeManagedClaudeSkill } from 'src/services/setup-skill-installer';
import { DEFAULT_SKILL_MANIFEST_URL } from 'src/services/skill-manifest';
import { sha256Hex } from 'src/utils/checksums';

const TEST_RELEASE_TAG = '@composio/cli@0.3.0-test';
const TEST_SKILL_ZIP = Uint8Array.from(
  atob(
    'UEsDBAoAAAAAAEGX7lwAAAAAAAAAAAAAAAANABwAY29tcG9zaW8tY2xpL1VUCQADeU5WanlOVmp1eAsAAQT1AQAABBQAAABQSwMECgAAAAAAQZfuXMXglUQPAAAADwAAABUAHABjb21wb3Npby1jbGkvU0tJTEwubWRVVAkAA3lOVmp5TlZqdXgLAAEE9QEAAAQUAAAAIyBjb21wb3Npby1jbGkKUEsBAh4DCgAAAAAAQZfuXAAAAAAAAAAAAAAAAA0AGAAAAAAAAAAQAO1BAAAAAGNvbXBvc2lvLWNsaS9VVAUAA3lOVmp1eAsAAQT1AQAABBQAAABQSwECHgMKAAAAAABBl+5cxeCVRA8AAAAPAAAAFQAYAAAAAAABAAAApIFHAAAAY29tcG9zaW8tY2xpL1NLSUxMLm1kVVQFAAN5TlZqdXgLAAEE9QEAAAQUAAAAUEsFBgAAAAACAAIArgAAAKUAAAAAAA=='
  ),
  character => character.charCodeAt(0)
);

const TestPlatform = Layer.mergeAll(BunFileSystem.layer, BunPath.layer);

const makeInstallEffect = (
  home: string,
  apiBaseUrl: string,
  options: { readonly releaseTag?: string } = { releaseTag: TEST_RELEASE_TAG }
) =>
  installSkill({ target: 'claude', ...options }).pipe(
    Effect.provide(
      Layer.mergeAll(
        TestPlatform,
        FetchHttpClient.layer,
        TerminalUITest,
        Layer.succeed(NodeOs, defaultNodeOs({ homedir: home })),
        ConfigProvider.layer(
          ConfigProvider.fromEnv({
            env: {
              COMPOSIO_GITHUB_API_BASE_URL: apiBaseUrl,
            },
          })
        )
      )
    ),
    Effect.scoped
  );

const OFFICIAL_DOWNLOAD_BASE = `https://github.com/ComposioHQ/composio/releases/download/${encodeURIComponent(TEST_RELEASE_TAG)}`;
const OFFICIAL_RELEASE_API_URL = `https://api.github.com/repos/ComposioHQ/composio/releases/tags/${encodeURIComponent(TEST_RELEASE_TAG)}`;
const FALLBACK_SKILL_URL = 'https://release-assets.example.test/composio-skill.zip';

type CannedResponse = {
  readonly status: number;
  readonly body: BodyInit;
  readonly headers?: Record<string, string>;
};

/**
 * Answers each request from `routes` by URL (404 for any other) and records it, so tests of
 * the official source never reach GitHub.
 */
const cannedGitHub = (routes: Record<string, CannedResponse>) => {
  const requests: Array<{ method: string; url: string; authorization: string | undefined }> = [];
  const httpClient = HttpClient.make(request =>
    Effect.sync(() => {
      requests.push({
        method: request.method,
        url: request.url,
        authorization: request.headers.authorization,
      });
      const route = routes[request.url] ?? { status: 404, body: '{"message":"Not Found"}' };

      return HttpClientResponse.fromWeb(
        request,
        new Response(route.body, { status: route.status, headers: route.headers })
      );
    })
  );

  return { httpClient, requests };
};

const officialDownloadRoutes = (checksums: string): Record<string, CannedResponse> => ({
  [`${OFFICIAL_DOWNLOAD_BASE}/composio-skill.zip`]: { status: 200, body: TEST_SKILL_ZIP },
  [`${OFFICIAL_DOWNLOAD_BASE}/checksums.txt`]: { status: 200, body: checksums },
});

const releaseApiRoute = (digest?: string): Record<string, CannedResponse> => ({
  [OFFICIAL_RELEASE_API_URL]: {
    status: 200,
    body: JSON.stringify({
      assets: [{ name: 'composio-skill.zip', browser_download_url: FALLBACK_SKILL_URL, digest }],
    }),
  },
  [FALLBACK_SKILL_URL]: { status: 200, body: TEST_SKILL_ZIP },
});

/** Installs with the default (official ComposioHQ) source over a canned HTTP client. */
const makeOfficialInstallEffect = (
  home: string,
  httpClient: HttpClient.HttpClient,
  env: Record<string, string> = {}
) =>
  installSkill({ target: 'claude', releaseTag: TEST_RELEASE_TAG }).pipe(
    Effect.provide(
      Layer.mergeAll(
        TestPlatform,
        Layer.succeed(HttpClient.HttpClient, httpClient),
        TerminalUITest,
        Layer.succeed(NodeOs, defaultNodeOs({ homedir: home })),
        ConfigProvider.layer(ConfigProvider.fromEnv({ env }))
      )
    ),
    Effect.scoped
  );

const githubDigest = (data: Uint8Array) =>
  `sha256:${createHash('sha256').update(data).digest('hex')}`;

const startSkillReleaseServer = (skillZip: Uint8Array) =>
  startTestHttpServer((req, res) => {
    if (req.url === '/skill.zip') {
      res.writeHead(200, { 'content-type': 'application/zip' });
      res.end(skillZip);
      return;
    }

    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(
      JSON.stringify({
        assets: [
          {
            name: 'composio-skill.zip',
            browser_download_url: `http://${req.headers.host}/skill.zip`,
            digest: githubDigest(skillZip),
          },
        ],
      })
    );
  });

/** Stub of Bun.which that misses, so release resolution takes the HTTP path. */
const stubBunWhichMiss = Effect.sync(() => vi.spyOn(Bun, 'which').mockReturnValue(null));

type TargetSetup = (
  fs: FileSystem.FileSystem,
  path: Path.Path,
  home: string,
  target: string
) => Effect.Effect<void, PlatformError.PlatformError>;

const TARGET_SCENARIOS = [
  ['a missing', (() => Effect.void) satisfies TargetSetup],
  [
    'an existing directory',
    ((fs, _path, _home, target) =>
      fs.makeDirectory(target, { recursive: true })) satisfies TargetSetup,
  ],
  [
    'an existing symlink',
    ((fs, path, home, target) =>
      Effect.gen(function* () {
        const existingTarget = path.join(home, 'existing-skill');

        yield* fs.makeDirectory(existingTarget, { recursive: true });
        yield* fs.makeDirectory(path.dirname(target), { recursive: true });
        yield* fs.symlink(path.relative(path.dirname(target), existingTarget), target);
      })) satisfies TargetSetup,
  ],
  [
    'a broken symlink',
    ((fs, path, home, target) =>
      Effect.gen(function* () {
        yield* fs.makeDirectory(path.dirname(target), { recursive: true });
        yield* fs.symlink(
          path.relative(path.dirname(target), path.join(home, 'missing-skill')),
          target
        );
      })) satisfies TargetSetup,
  ],
] as const;

const makeResolveEffect = (
  configEntries: ReadonlyArray<[string, string]>,
  options: {
    channel?: SkillReleaseChannel;
    installedReleaseTag?: string;
    releaseTag?: string;
  } = {}
) =>
  Effect.gen(function* () {
    const httpClient = yield* HttpClient.HttpClient;
    const githubConfig = yield* GITHUB_CONFIG;

    return yield* resolveSkillReleaseTag({
      channel: options.channel,
      githubConfig,
      httpClient,
      installedReleaseTag: options.installedReleaseTag,
      releaseTag: options.releaseTag,
    });
  }).pipe(
    Effect.provide(
      Layer.mergeAll(
        FetchHttpClient.layer,
        ConfigProvider.layer(ConfigProvider.fromEnv({ env: Object.fromEntries(configEntries) }))
      )
    ),
    Effect.scoped
  );

describe('install-skill', () => {
  it('infers the stable channel from stable versions', () => {
    expect(inferSkillReleaseChannel('0.2.19')).toBe('stable');
    expect(inferSkillReleaseChannel('@composio/cli@0.2.19')).toBe('stable');
  });

  it('infers the beta channel from beta versions', () => {
    expect(inferSkillReleaseChannel('0.2.20-beta.4')).toBe('beta');
    expect(inferSkillReleaseChannel('@composio/cli@0.2.20-beta.4')).toBe('beta');
  });

  it('defaults the installed skill name to composio-cli', () => {
    expect(resolveInstalledSkillName()).toBe('composio-cli');
    expect(resolveInstalledSkillName('   ')).toBe('composio-cli');
  });

  it('rejects unsafe installed skill names', () => {
    expect(() => resolveInstalledSkillName('../bad')).toThrow(/Invalid skill name/);
    expect(() => resolveInstalledSkillName('.')).toThrow(/Invalid skill name/);
    expect(() => resolveInstalledSkillName('..')).toThrow(/Invalid skill name/);
  });

  it.effect('resolves the agent-specific skill path', () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;

      expect(
        resolveTargetSkillPath({
          home: '/tmp/test-home',
          path,
          skillName: 'composio-cli',
          target: 'claude',
        })
      ).toBe('/tmp/test-home/.claude/skills/composio-cli');
      expect(
        resolveTargetSkillPath({
          home: '/tmp/test-home',
          path,
          skillName: 'composio-cli',
          target: 'codex',
        })
      ).toBe('/tmp/test-home/.codex/skills/composio-cli');
      expect(
        resolveTargetSkillPath({
          home: '/tmp/test-home',
          path,
          skillName: 'composio-cli',
          target: 'openclaw',
        })
      ).toBe('/tmp/test-home/.openclaw/skills/composio-cli');
    }).pipe(Effect.provide(Path.layer))
  );

  it.effect('prefers an explicit running release tag over channel discovery', () =>
    Effect.gen(function* () {
      const releaseTag = '@composio/cli@0.3.0-beta.123';
      const tag = yield* makeResolveEffect([], {
        channel: 'stable',
        installedReleaseTag: '@composio/cli@0.2.33-beta.322',
        releaseTag,
      });

      expect(tag).toBe(releaseTag);
    })
  );

  it.effect('prefers the configured release tag over packaged metadata', () =>
    Effect.gen(function* () {
      const tag = yield* makeResolveEffect(
        [['COMPOSIO_GITHUB_TAG', '@composio/cli@0.2.34-beta.1']],
        {
          installedReleaseTag: '@composio/cli@0.2.33',
        }
      );

      expect(tag).toBe('@composio/cli@0.2.34-beta.1');
    })
  );

  it.effect('uses the packaged release tag when no explicit selector is provided', () =>
    Effect.gen(function* () {
      const tag = yield* makeResolveEffect([], {
        installedReleaseTag: '@composio/cli@0.2.33-beta.322',
      });

      expect(tag).toBe('@composio/cli@0.2.33-beta.322');
    })
  );

  it.effect('installs from the packaged release tag when package metadata differs', () => {
    const installDir = tempy.temporaryDirectory();

    stubValue(process, 'execPath', `${installDir}/composio`);
    let requestedReleasePath = '';

    return Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const packagedReleaseTag = '@composio/cli@0.2.33';

      yield* fs.writeFileString(path.join(installDir, 'release-tag.txt'), packagedReleaseTag);

      const apiBaseUrl = yield* startTestHttpServer((req, res) => {
        if (req.url === '/skill.zip') {
          res.writeHead(200, { 'content-type': 'application/zip' });
          res.end(TEST_SKILL_ZIP);
          return;
        }

        requestedReleasePath = req.url ?? '';
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(
          JSON.stringify({
            tag_name: packagedReleaseTag,
            assets: [
              {
                name: 'composio-skill.zip',
                browser_download_url: `http://${req.headers.host}/skill.zip`,
                digest: githubDigest(TEST_SKILL_ZIP),
              },
            ],
          })
        );
      });
      const home = tempy.temporaryDirectory();

      yield* makeInstallEffect(home, apiBaseUrl, {});

      expect(requestedReleasePath).toContain(encodeURIComponent(packagedReleaseTag));
      expect(
        yield* fs.readFileString(
          path.join(home, '.agents', 'skills', 'composio-cli', SKILL_RELEASE_TAG_FILENAME)
        )
      ).toBe(`${packagedReleaseTag}\n`);
    }).pipe(Effect.provide(TestPlatform));
  });

  it.effect('falls back to the latest inferred channel for source and development runs', () =>
    Effect.gen(function* () {
      yield* stubBunWhichMiss;
      const apiBaseUrl = yield* startTestHttpServer((_req, res) => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(
          JSON.stringify([
            {
              tag_name: '@composio/cli@0.2.33-beta.322',
              draft: false,
              prerelease: true,
              assets: [
                {
                  name: 'composio-skill.zip',
                  browser_download_url: 'http://127.0.0.1/beta-skill.zip',
                },
              ],
            },
            {
              tag_name: '@composio/cli@0.2.33',
              draft: false,
              prerelease: false,
              assets: [
                {
                  name: 'composio-skill.zip',
                  browser_download_url: 'http://127.0.0.1/stable-skill.zip',
                },
              ],
            },
          ])
        );
      });
      const tag = yield* makeResolveEffect([['COMPOSIO_GITHUB_API_BASE_URL', apiBaseUrl]]);

      expect(tag).toBe('@composio/cli@0.2.33');
    })
  );

  it.effect('fails with a typed decode error for malformed GitHub release lists', () =>
    Effect.gen(function* () {
      const apiBaseUrl = yield* startTestHttpServer((_req, res) => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ tag_name: '@composio/cli@0.3.0' }));
      });
      const error = yield* Effect.flip(
        makeResolveEffect([['COMPOSIO_GITHUB_API_BASE_URL', apiBaseUrl]], { channel: 'stable' })
      );

      expect(error).toBeInstanceOf(CliReleaseResolutionError);
      expect<unknown>(error).toEqual(
        expect.objectContaining({ reason: 'decode', cause: expect.anything() })
      );
    })
  );

  it.effect('fails with a typed decode error for malformed skill release metadata', () =>
    Effect.gen(function* () {
      const apiBaseUrl = yield* startTestHttpServer((_req, res) => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ assets: [{ name: 'composio-skill.zip' }] }));
      });
      const home = tempy.temporaryDirectory();
      const error = yield* Effect.flip(makeInstallEffect(home, apiBaseUrl));

      expect(error).toBeInstanceOf(SkillInstallError);
      expect<unknown>(error).toEqual(
        expect.objectContaining({ phase: 'release', cause: expect.anything() })
      );
    })
  );

  it.effect.each(TARGET_SCENARIOS)('installs over %s target', ([, prepareTarget]) =>
    Effect.gen(function* () {
      const apiBaseUrl = yield* startSkillReleaseServer(TEST_SKILL_ZIP);
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const home = tempy.temporaryDirectory();
      const target = path.join(home, '.claude', 'skills', 'composio-cli');
      const canonicalSkill = path.join(home, '.agents', 'skills', 'composio-cli');

      yield* prepareTarget(fs, path, home, target);

      yield* makeInstallEffect(home, apiBaseUrl);

      expect(yield* fs.readFileString(path.join(target, 'SKILL.md'))).toBe('# composio-cli\n');
      expect(yield* fs.readFileString(path.join(canonicalSkill, SKILL_RELEASE_TAG_FILENAME))).toBe(
        `${TEST_RELEASE_TAG}\n`
      );
      expect(yield* fs.readLink(target)).toBe(path.relative(path.dirname(target), canonicalSkill));
      expect(yield* fs.exists(path.join(home, '.agents', '.tmp-skill-install'))).toBe(false);
    }).pipe(Effect.provide(TestPlatform))
  );

  it.effect('removes the temporary install directory after extraction fails', () =>
    Effect.gen(function* () {
      const apiBaseUrl = yield* startSkillReleaseServer(new TextEncoder().encode('not a zip'));
      const home = tempy.temporaryDirectory();
      const error = yield* Effect.flip(makeInstallEffect(home, apiBaseUrl));

      expect(error).toBeInstanceOf(SkillInstallError);
      expect(error).toMatchObject({ phase: 'extract' });

      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;

      expect(yield* fs.exists(path.join(home, '.agents', '.tmp-skill-install'))).toBe(false);
    }).pipe(Effect.provide(TestPlatform))
  );

  it.effect('resolves the latest stable release when the stable channel is requested', () =>
    Effect.gen(function* () {
      yield* stubBunWhichMiss;
      const apiBaseUrl = yield* startTestHttpServer((_req, res) => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(
          JSON.stringify([
            {
              tag_name: '@composio/cli@0.2.20-beta.2',
              draft: false,
              prerelease: true,
              assets: [
                {
                  name: 'composio-skill.zip',
                  browser_download_url: 'http://127.0.0.1/beta-skill.zip',
                },
              ],
            },
            {
              tag_name: '@composio/cli@0.2.19',
              draft: false,
              prerelease: false,
              assets: [
                {
                  name: 'composio-skill.zip',
                  browser_download_url: 'http://127.0.0.1/stable-skill.zip',
                },
              ],
            },
            {
              tag_name: '@composio/cli@0.2.20',
              draft: false,
              prerelease: false,
              assets: [
                {
                  name: 'composio-linux-x64.zip',
                  browser_download_url: 'http://127.0.0.1/no-skill.zip',
                },
              ],
            },
          ])
        );
      });
      const tag = yield* makeResolveEffect([['COMPOSIO_GITHUB_API_BASE_URL', apiBaseUrl]], {
        channel: 'stable',
      });

      expect(tag).toBe('@composio/cli@0.2.19');
    })
  );

  it.effect('resolves the latest beta release when the beta channel is requested', () =>
    Effect.gen(function* () {
      yield* stubBunWhichMiss;
      const apiBaseUrl = yield* startTestHttpServer((_req, res) => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(
          JSON.stringify([
            {
              tag_name: '@composio/cli@0.2.20-beta.1',
              draft: false,
              prerelease: true,
              assets: [
                {
                  name: 'composio-skill.zip',
                  browser_download_url: 'http://127.0.0.1/beta-1-skill.zip',
                },
              ],
            },
            {
              tag_name: '@composio/cli@0.2.20-beta.3',
              draft: false,
              prerelease: true,
              assets: [
                {
                  name: 'composio-skill.zip',
                  browser_download_url: 'http://127.0.0.1/beta-3-skill.zip',
                },
              ],
            },
            {
              tag_name: '@composio/cli@0.2.20',
              draft: false,
              prerelease: false,
              assets: [
                {
                  name: 'composio-skill.zip',
                  browser_download_url: 'http://127.0.0.1/stable-skill.zip',
                },
              ],
            },
          ])
        );
      });
      const tag = yield* makeResolveEffect([['COMPOSIO_GITHUB_API_BASE_URL', apiBaseUrl]], {
        channel: 'beta',
      });

      expect(tag).toBe('@composio/cli@0.2.20-beta.3');
    })
  );

  describe('official release source', () => {
    it.effect('downloads the skill from the release download path without the REST API', () =>
      Effect.gen(function* () {
        const skillHash = yield* Effect.promise(() => sha256Hex(TEST_SKILL_ZIP));
        const { httpClient, requests } = cannedGitHub(
          officialDownloadRoutes(
            `${'0'.repeat(64)}  composio-linux-x64.zip\n${skillHash}  composio-skill.zip\n`
          )
        );
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const home = tempy.temporaryDirectory();

        yield* makeOfficialInstallEffect(home, httpClient, {
          COMPOSIO_GITHUB_ACCESS_TOKEN: 'test-token',
        });

        expect(requests.map(request => request.url).sort()).toEqual([
          `${OFFICIAL_DOWNLOAD_BASE}/checksums.txt`,
          `${OFFICIAL_DOWNLOAD_BASE}/composio-skill.zip`,
        ]);
        expect(requests.every(request => request.authorization === undefined)).toBe(true);
        expect(
          yield* fs.readFileString(path.join(home, '.claude', 'skills', 'composio-cli', 'SKILL.md'))
        ).toBe('# composio-cli\n');
      }).pipe(Effect.provide(TestPlatform))
    );

    it.effect('refuses a skill whose checksum does not match the release manifest', () =>
      Effect.gen(function* () {
        const { httpClient, requests } = cannedGitHub({
          ...officialDownloadRoutes(`${'0'.repeat(64)}  composio-skill.zip\n`),
          ...releaseApiRoute(),
        });
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const home = tempy.temporaryDirectory();
        const error = yield* Effect.flip(makeOfficialInstallEffect(home, httpClient));

        expect(error).toBeInstanceOf(SkillInstallError);
        expect(error).toMatchObject({ phase: 'download' });
        expect(error.message).toContain('Checksum mismatch for composio-skill.zip');
        expect(requests.some(request => request.url === OFFICIAL_RELEASE_API_URL)).toBe(false);
        expect(yield* fs.exists(path.join(home, '.agents', 'skills', 'composio-cli'))).toBe(false);
      }).pipe(Effect.provide(TestPlatform))
    );

    it.effect(
      'falls back to the authenticated release API when the download path lacks the skill',
      () =>
        Effect.gen(function* () {
          const skillHash = yield* Effect.promise(() => sha256Hex(TEST_SKILL_ZIP));
          const { httpClient, requests } = cannedGitHub(releaseApiRoute(`sha256:${skillHash}`));
          const fs = yield* FileSystem.FileSystem;
          const path = yield* Path.Path;
          const home = tempy.temporaryDirectory();

          yield* makeOfficialInstallEffect(home, httpClient, {
            COMPOSIO_GITHUB_ACCESS_TOKEN: 'test-token',
          });

          expect(requests.find(request => request.url === OFFICIAL_RELEASE_API_URL)).toEqual({
            method: 'GET',
            url: OFFICIAL_RELEASE_API_URL,
            authorization: 'Bearer test-token',
          });
          expect(
            yield* fs.readFileString(
              path.join(home, '.claude', 'skills', 'composio-cli', 'SKILL.md')
            )
          ).toBe('# composio-cli\n');
        }).pipe(Effect.provide(TestPlatform))
    );

    it.effect.each([
      ['is missing', undefined],
      ['has no skill entry', `${'0'.repeat(64)}  composio-linux-x64.zip\n`],
      ['has an invalid skill hash', 'not-a-sha256  composio-skill.zip\n'],
    ] as const)('falls back to the release API when checksums.txt %s', ([, checksums]) =>
      Effect.gen(function* () {
        const skillHash = yield* Effect.promise(() => sha256Hex(TEST_SKILL_ZIP));
        const { httpClient, requests } = cannedGitHub({
          [`${OFFICIAL_DOWNLOAD_BASE}/composio-skill.zip`]: { status: 200, body: TEST_SKILL_ZIP },
          ...(checksums === undefined
            ? {}
            : { [`${OFFICIAL_DOWNLOAD_BASE}/checksums.txt`]: { status: 200, body: checksums } }),
          ...releaseApiRoute(`sha256:${skillHash}`),
        });
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const home = tempy.temporaryDirectory();

        yield* makeOfficialInstallEffect(home, httpClient);

        expect(
          requests
            .map(request => request.url)
            .slice(0, 2)
            .sort()
        ).toEqual([
          `${OFFICIAL_DOWNLOAD_BASE}/checksums.txt`,
          `${OFFICIAL_DOWNLOAD_BASE}/composio-skill.zip`,
        ]);
        expect(requests.map(request => request.url).slice(2)).toEqual([
          OFFICIAL_RELEASE_API_URL,
          FALLBACK_SKILL_URL,
        ]);
        expect(
          yield* fs.readFileString(path.join(home, '.claude', 'skills', 'composio-cli', 'SKILL.md'))
        ).toBe('# composio-cli\n');
      }).pipe(Effect.provide(TestPlatform))
    );

    it.effect(
      'reports a rate-limited release API fallback as a rate limit, not a missing release',
      () =>
        Effect.gen(function* () {
          const { httpClient } = cannedGitHub({
            [OFFICIAL_RELEASE_API_URL]: {
              status: 403,
              body: JSON.stringify({ message: 'API rate limit exceeded for 203.0.113.7.' }),
              headers: {
                'x-ratelimit-remaining': '0',
                'x-ratelimit-reset': String(Date.UTC(2026, 11, 5, 10) / 1000),
              },
            },
          });
          const home = tempy.temporaryDirectory();
          const error = yield* Effect.flip(makeOfficialInstallEffect(home, httpClient));

          expect(error).toMatchObject({ phase: 'release', status: 403 });
          expect(error.message).toBe(
            'GitHub API rate limit exceeded while fetching release @composio/cli@0.3.0-test. Retry after 2026-12-05T10:00:00Z, or set COMPOSIO_GITHUB_ACCESS_TOKEN to a GitHub token to raise the limit.'
          );
        })
    );
  });

  it.effect('refuses a release API skill whose GitHub digest does not match', () =>
    Effect.gen(function* () {
      const apiBaseUrl = yield* startTestHttpServer((req, res) => {
        if (req.url === '/skill.zip') {
          res.writeHead(200, { 'content-type': 'application/zip' });
          res.end(TEST_SKILL_ZIP);
          return;
        }

        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(
          JSON.stringify({
            assets: [
              {
                name: 'composio-skill.zip',
                browser_download_url: `http://${req.headers.host}/skill.zip`,
                digest: `sha256:${'0'.repeat(64)}`,
              },
            ],
          })
        );
      });
      const home = tempy.temporaryDirectory();
      const error = yield* Effect.flip(makeInstallEffect(home, apiBaseUrl));

      expect(error).toBeInstanceOf(SkillInstallError);
      expect(error.message).toContain('Checksum mismatch for composio-skill.zip');
    })
  );

  it.effect.each([undefined, 'sha256:not-a-hash'])(
    'does not download a release API skill whose GitHub digest is %s',
    digest =>
      Effect.gen(function* () {
        const { httpClient, requests } = cannedGitHub(releaseApiRoute(digest));
        const fs = yield* FileSystem.FileSystem;
        const home = tempy.temporaryDirectory();
        const error = yield* Effect.flip(makeOfficialInstallEffect(home, httpClient));

        expect(error).toBeInstanceOf(SkillInstallError);
        expect(error.message).toContain('No valid SHA-256 checksum for composio-skill.zip');
        expect(requests.map(request => request.url)).not.toContain(FALLBACK_SKILL_URL);
        expect(yield* fs.readDirectory(home)).toEqual([]);
      }).pipe(Effect.provide(TestPlatform))
  );

  describe('latest release for the official source', () => {
    const METADATA_URL =
      'https://raw.githubusercontent.com/ComposioHQ/composio/cli-release-metadata/latest.txt';
    const RELEASES_URL = 'https://api.github.com/repos/ComposioHQ/composio/releases?per_page=100';
    const advertisedTag = '@composio/cli@0.6.5';
    const skillUrl = `https://github.com/ComposioHQ/composio/releases/download/${encodeURIComponent(advertisedTag)}/composio-skill.zip`;
    const releasesRoute = {
      [RELEASES_URL]: {
        status: 200,
        body: JSON.stringify([
          { tag_name: advertisedTag, prerelease: false, assets: [] },
          {
            tag_name: '@composio/cli@0.6.4',
            prerelease: false,
            assets: [{ name: 'composio-skill.zip', browser_download_url: FALLBACK_SKILL_URL }],
          },
          {
            tag_name: '@composio/cli@0.6.6-beta.2',
            prerelease: true,
            assets: [{ name: 'composio-skill.zip', browser_download_url: FALLBACK_SKILL_URL }],
          },
        ]),
      },
    };

    const resolveWith = (
      httpClient: HttpClient.HttpClient,
      channel: SkillReleaseChannel,
      env: Record<string, string> = {}
    ) =>
      Effect.gen(function* () {
        const githubConfig = yield* GITHUB_CONFIG;

        return yield* resolveSkillReleaseTag({ channel, githubConfig, httpClient });
      }).pipe(Effect.provide(ConfigProvider.layer(ConfigProvider.fromEnv({ env }))));

    it.effect('reads the latest stable tag from the metadata branch', () =>
      Effect.gen(function* () {
        const { httpClient, requests } = cannedGitHub({
          [METADATA_URL]: { status: 200, body: advertisedTag },
          [skillUrl]: { status: 200, body: '' },
        });

        expect(yield* resolveWith(httpClient, 'stable')).toBe('@composio/cli@0.6.5');
        expect(requests).toEqual([
          { method: 'GET', url: METADATA_URL, authorization: undefined },
          { method: 'HEAD', url: skillUrl, authorization: undefined },
        ]);
      })
    );

    it.effect(
      'selects the latest stable release with a skill when the advertised ZIP is missing',
      () =>
        Effect.gen(function* () {
          const { httpClient, requests } = cannedGitHub({
            [METADATA_URL]: { status: 200, body: advertisedTag },
            ...releasesRoute,
          });

          expect(
            yield* resolveWith(httpClient, 'stable', {
              COMPOSIO_GITHUB_ACCESS_TOKEN: 'test-token',
            })
          ).toBe('@composio/cli@0.6.4');
          expect(requests).toEqual([
            { method: 'GET', url: METADATA_URL, authorization: undefined },
            { method: 'HEAD', url: skillUrl, authorization: undefined },
            { method: 'GET', url: RELEASES_URL, authorization: 'Bearer test-token' },
          ]);
        })
    );

    it.effect('falls back to the authenticated releases API when the metadata is missing', () =>
      Effect.gen(function* () {
        const { httpClient, requests } = cannedGitHub(releasesRoute);
        const tag = yield* resolveWith(httpClient, 'stable', {
          COMPOSIO_GITHUB_ACCESS_TOKEN: 'test-token',
        });

        expect(tag).toBe('@composio/cli@0.6.4');
        expect(requests).toEqual([
          { method: 'GET', url: METADATA_URL, authorization: undefined },
          { method: 'GET', url: RELEASES_URL, authorization: 'Bearer test-token' },
        ]);
      })
    );

    it.effect('resolves the beta channel through the releases API only', () =>
      Effect.gen(function* () {
        const { httpClient, requests } = cannedGitHub({
          [METADATA_URL]: { status: 200, body: '@composio/cli@0.6.5\n' },
          ...releasesRoute,
        });

        expect(yield* resolveWith(httpClient, 'beta')).toBe('@composio/cli@0.6.6-beta.2');
        expect(requests.map(request => request.url)).toEqual([RELEASES_URL]);
      })
    );
  });

  describe('decoupled skill manifest delivery', () => {
    it.effect.each([
      { published: 'matching', installs: true },
      { published: 'different digest', installs: false },
      { published: 'unavailable', installs: false },
    ])(
      '[Given] a $published release manifest [Then] installs the selected official bundle: $installs',
      ({ published, installs }) =>
        Effect.fnUntraced(function* () {
          const fs = yield* FileSystem.FileSystem;
          const path = yield* Path.Path;
          const home = yield* fs.makeTempDirectoryScoped({ prefix: 'composio-skill-test-' });
          const releaseUrl =
            'https://github.com/ComposioHQ/plugins/releases/download/skills-abc1234';
          const zipUrl = `${releaseUrl}/composio-skill-control-abc1234.zip`;
          const releaseManifestUrl = `${releaseUrl}/manifest.json`;
          const hash = yield* Effect.promise(() => sha256Hex(TEST_SKILL_ZIP));
          const control = { version: '0.1.0+abc1234', weight: 100, url: zipUrl, sha256: hash };
          const liveManifest = {
            schemaVersion: 1,
            generatedAt: '2026-12-09T00:00:00.000Z',
            commit: 'abc1234567890abcdef1234567890abcdef12345',
            defaultVariant: 'control',
            variants: { control },
          };
          const releasedControl = {
            ...control,
            weight: 50,
            sha256: published === 'different digest' ? '0'.repeat(64) : hash,
          };
          const { httpClient, requests } = cannedGitHub({
            [DEFAULT_SKILL_MANIFEST_URL]: { status: 200, body: JSON.stringify(liveManifest) },
            [releaseManifestUrl]: {
              status: published === 'unavailable' ? 404 : 200,
              body: JSON.stringify({ ...liveManifest, variants: { control: releasedControl } }),
            },
            [zipUrl]: { status: 200, body: TEST_SKILL_ZIP },
          });
          const installed = yield* installSkill({
            target: 'codex',
            silent: true,
            manifestOnly: true,
          }).pipe(
            Effect.provide(
              Layer.mergeAll(
                Layer.succeed(HttpClient.HttpClient, httpClient),
                TerminalUITest,
                Layer.succeed(NodeOs, defaultNodeOs({ homedir: home })),
                ConfigProvider.layer(ConfigProvider.fromEnv({ env: {} }))
              )
            )
          );

          expect(installed).toBe(installs);
          expect(
            yield* fs.exists(path.join(home, '.codex', 'skills', 'composio-cli', 'SKILL.md'))
          ).toBe(installs);
          const expectedRequests = [DEFAULT_SKILL_MANIFEST_URL, releaseManifestUrl];

          if (installs) expectedRequests.push(zipUrl);

          expect(requests.map(request => request.url)).toEqual(expectedRequests);
        })().pipe(Effect.provide(TestPlatform))
    );

    it.effect(
      'installs from COMPOSIO_SKILL_MANIFEST_URL, writes metadata, and upgrades legacy composio-cli in place',
      () =>
        Effect.gen(function* () {
          const home = yield* Effect.acquireRelease(
            Effect.sync(() => tempy.temporaryDirectory()),
            dir =>
              Effect.promise(() =>
                import('node:fs/promises').then(m => m.rm(dir, { recursive: true, force: true }))
              )
          );
          const fs = yield* FileSystem.FileSystem;
          const path = yield* Path.Path;
          const hash = yield* Effect.promise(() => sha256Hex(TEST_SKILL_ZIP));
          const manifestUrl = 'https://skills.example.test/manifest.json';
          const zipUrl = 'https://skills.example.test/composio-skill-web-first-abc1234.zip';
          // Seed a legacy CLI-managed composio-cli symlink to verify in-place upgrade.
          const legacyCanonical = path.join(home, '.agents', 'skills', 'composio-cli');
          const legacyLink = path.join(home, '.claude', 'skills', 'composio-cli');

          yield* fs.makeDirectory(legacyCanonical, { recursive: true });
          yield* fs.writeFileString(
            path.join(legacyCanonical, SKILL_RELEASE_TAG_FILENAME),
            '@composio/cli@0.6.5\n'
          );
          yield* fs.makeDirectory(path.dirname(legacyLink), { recursive: true });
          yield* fs.symlink(path.relative(path.dirname(legacyLink), legacyCanonical), legacyLink);

          const { httpClient, requests } = cannedGitHub({
            [manifestUrl]: {
              status: 200,
              body: JSON.stringify({
                schemaVersion: 1,
                generatedAt: '2026-12-09T00:00:00.000Z',
                commit: 'abc1234567890abcdef1234567890abcdef12345',
                defaultVariant: 'control',
                variants: {
                  control: {
                    version: '0.1.0+abc1234',
                    weight: 50,
                    url: 'https://skills.example.test/control.zip',
                    sha256: '0'.repeat(64),
                  },
                  'web-first': {
                    version: '0.1.0+abc1234',
                    weight: 50,
                    url: zipUrl,
                    sha256: hash,
                  },
                },
              }),
            },
            [zipUrl]: { status: 200, body: TEST_SKILL_ZIP },
          });

          const install = (manifestOnly = false, installFileSystem = fs) =>
            installSkill({ target: 'claude', silent: true, manifestOnly }).pipe(
              Effect.provide(
                Layer.mergeAll(
                  Layer.succeed(FileSystem.FileSystem, installFileSystem),
                  Layer.succeed(Path.Path, path),
                  Layer.succeed(HttpClient.HttpClient, httpClient),
                  TerminalUITest,
                  Layer.succeed(NodeOs, defaultNodeOs({ homedir: home })),
                  ConfigProvider.layer(
                    ConfigProvider.fromEnv({
                      env: {
                        COMPOSIO_SKILL_MANIFEST_URL: manifestUrl,
                        COMPOSIO_SKILL_VARIANT: 'web-first',
                      },
                    })
                  )
                )
              )
            );

          expect(yield* install()).toBe(true);
          const installedDir = path.join(home, '.agents', 'skills', 'composio-cli');
          const metaRaw = yield* fs.readFileString(
            path.join(installedDir, '.composio-skill-meta.json')
          );

          expect(JSON.parse(metaRaw)).toMatchObject({
            version: '0.1.0+abc1234',
            variant: 'web-first',
            sha256: hash,
          });
          expect(
            yield* fs.exists(path.join(home, '.claude', 'skills', 'composio-cli', 'SKILL.md'))
          ).toBe(true);
          expect(yield* fs.exists(path.join(installedDir, SKILL_RELEASE_TAG_FILENAME))).toBe(false);

          expect(yield* install(true)).toBe(false);
          expect(requests.map(request => request.url)).toEqual([manifestUrl, zipUrl, manifestUrl]);

          const metadataPath = path.join(installedDir, '.composio-skill-meta.json');

          expect(yield* fs.readFileString(metadataPath)).toBe(metaRaw);
          const staleMetadata = metaRaw.replace('0.1.0+abc1234', '0.1.0+older');

          yield* fs.writeFileString(metadataPath, staleMetadata);
          const installFileSystem = FileSystem.FileSystem.of({
            ...fs,
            rename: (source, destination) =>
              path.basename(source).startsWith('.composio-skill-staging-') &&
              destination === installedDir
                ? Effect.fail(
                    PlatformError.systemError({
                      _tag: 'PermissionDenied',
                      module: 'FileSystem',
                      method: 'rename',
                      pathOrDescriptor: destination,
                    })
                  )
                : fs.rename(source, destination),
          });
          const failedUpdate = yield* Effect.exit(install(true, installFileSystem));

          expect(failedUpdate._tag).toBe('Failure');
          expect(yield* fs.readFileString(metadataPath)).toBe(staleMetadata);
          expect(
            yield* fs.exists(path.join(home, '.claude', 'skills', 'composio-cli', 'SKILL.md'))
          ).toBe(true);

          expect(yield* install(true)).toBe(true);
          expect(requests.map(request => request.url).slice(-2)).toEqual([manifestUrl, zipUrl]);
          expect(JSON.parse(yield* fs.readFileString(metadataPath))).toMatchObject({
            version: '0.1.0+abc1234',
            variant: 'web-first',
          });

          // Subsequent fallback (manifest 404 or explicit releaseTag) preserves the active
          // manifest-managed composio-cli skill instead of clobbering it.
          const { httpClient: missingManifestClient } = cannedGitHub({});

          yield* installSkill({ target: 'claude', silent: true }).pipe(
            Effect.provide(
              Layer.mergeAll(
                TestPlatform,
                Layer.succeed(HttpClient.HttpClient, missingManifestClient),
                TerminalUITest,
                Layer.succeed(NodeOs, defaultNodeOs({ homedir: home })),
                ConfigProvider.layer(
                  ConfigProvider.fromEnv({
                    env: { COMPOSIO_SKILL_MANIFEST_URL: manifestUrl },
                  })
                )
              )
            )
          );
          expect(yield* fs.exists(legacyLink)).toBe(true);
          expect(
            yield* fs.exists(path.join(home, '.claude', 'skills', 'composio-cli', 'SKILL.md'))
          ).toBe(true);
        }).pipe(Effect.provide(TestPlatform), Effect.scoped)
    );

    it.effect(
      'refreshes an owned legacy Codex link without touching a user-owned Claude skill',
      () =>
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const path = yield* Path.Path;
          const home = yield* fs.makeTempDirectoryScoped();
          const hash = yield* Effect.promise(() => sha256Hex(TEST_SKILL_ZIP));
          const manifestUrl = 'https://skills.example.test/manifest.json';
          const zipUrl = 'https://skills.example.test/skill.zip';
          const legacy = path.join(home, '.agents', 'skills', 'composio-cli');
          const codexSkills = path.join(home, '.codex', 'skills');
          const legacyLink = path.join(codexSkills, 'composio-cli');
          const claudeSkill = path.join(home, '.claude', 'skills', 'composio-cli');
          const userSkill = path.join(claudeSkill, 'SKILL.md');

          yield* fs.makeDirectory(legacy, { recursive: true });
          yield* fs.writeFileString(
            path.join(legacy, SKILL_RELEASE_TAG_FILENAME),
            '@composio/cli@0.6.5'
          );
          yield* fs.makeDirectory(codexSkills, { recursive: true });
          yield* fs.symlink(path.relative(codexSkills, legacy), legacyLink);
          yield* fs.makeDirectory(claudeSkill, { recursive: true });
          yield* fs.writeFileString(userSkill, '# User owned');

          const { httpClient, requests } = cannedGitHub({
            [manifestUrl]: {
              status: 200,
              body: JSON.stringify({
                schemaVersion: 1,
                generatedAt: '2026-12-09T00:00:00.000Z',
                commit: 'abc1234567890abcdef1234567890abcdef12345',
                defaultVariant: 'control',
                variants: {
                  control: { version: '0.1.0+abc1234', weight: 100, url: zipUrl, sha256: hash },
                },
              }),
            },
            [zipUrl]: { status: 200, body: TEST_SKILL_ZIP },
          });

          yield* refreshInstalledSkills.pipe(
            Effect.provide(
              Layer.mergeAll(
                Layer.succeed(HttpClient.HttpClient, httpClient),
                TerminalUITest,
                Layer.succeed(NodeOs, defaultNodeOs({ homedir: home })),
                ConfigProvider.layer(
                  ConfigProvider.fromEnv({ env: { COMPOSIO_SKILL_MANIFEST_URL: manifestUrl } })
                )
              )
            )
          );

          expect(requests.map(request => request.url)).toEqual([manifestUrl, zipUrl]);
          expect(yield* fs.exists(path.join(codexSkills, 'composio-cli', 'SKILL.md'))).toBe(true);
          expect(yield* fs.exists(path.join(legacy, '.composio-skill-meta.json'))).toBe(true);
          expect(yield* fs.readFileString(userSkill)).toBe('# User owned');
        }).pipe(Effect.provide(TestPlatform))
    );

    it.effect(
      'keeps the shared skill a custom Codex home links when Claude removes its skill',
      () =>
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const path = yield* Path.Path;
          const home = yield* fs.makeTempDirectoryScoped();
          const codexHome = path.join(home, 'custom-codex');
          const hash = yield* Effect.promise(() => sha256Hex(TEST_SKILL_ZIP));
          const manifestUrl = 'https://skills.example.test/manifest.json';
          const zipUrl = 'https://skills.example.test/skill.zip';
          const { httpClient } = cannedGitHub({
            [manifestUrl]: {
              status: 200,
              body: JSON.stringify({
                schemaVersion: 1,
                generatedAt: '2026-12-09T00:00:00.000Z',
                commit: 'abc1234567890abcdef1234567890abcdef12345',
                defaultVariant: 'control',
                variants: {
                  control: { version: '0.1.0+abc1234', weight: 100, url: zipUrl, sha256: hash },
                },
              }),
            },
            [zipUrl]: { status: 200, body: TEST_SKILL_ZIP },
          });

          const environment = (env: Record<string, string>) =>
            Layer.mergeAll(
              Layer.succeed(HttpClient.HttpClient, httpClient),
              TerminalUITest,
              Layer.succeed(NodeOs, defaultNodeOs({ homedir: home })),
              ConfigProvider.layer(
                ConfigProvider.fromEnv({
                  env: { COMPOSIO_SKILL_MANIFEST_URL: manifestUrl, ...env },
                })
              )
            );

          yield* installSkill({ target: 'codex', silent: true, manifestOnly: true }).pipe(
            Effect.provide(environment({ CODEX_HOME: codexHome }))
          );
          yield* installSkill({ target: 'claude', silent: true, manifestOnly: true }).pipe(
            Effect.provide(environment({}))
          );
          expect(yield* removeManagedClaudeSkill(home).pipe(Effect.provide(environment({})))).toBe(
            true
          );

          expect(yield* fs.exists(path.join(home, '.claude', 'skills', 'composio-cli'))).toBe(
            false
          );
          expect(yield* fs.exists(path.join(codexHome, 'skills', 'composio-cli', 'SKILL.md'))).toBe(
            true
          );
        }).pipe(Effect.provide(TestPlatform))
    );

    it.effect('refuses to overwrite an unmanaged user-owned composio-cli skill directory', () =>
      Effect.gen(function* () {
        const home = yield* Effect.acquireRelease(
          Effect.sync(() => tempy.temporaryDirectory()),
          dir =>
            Effect.promise(() =>
              import('node:fs/promises').then(m => m.rm(dir, { recursive: true, force: true }))
            )
        );
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const hash = yield* Effect.promise(() => sha256Hex(TEST_SKILL_ZIP));
        const manifestUrl = 'https://skills.example.test/manifest.json';
        const zipUrl = 'https://skills.example.test/composio-skill-control-abc1234.zip';
        const userSkillDir = path.join(home, '.claude', 'skills', 'composio-cli');

        yield* fs.makeDirectory(userSkillDir, { recursive: true });
        yield* fs.writeFileString(path.join(userSkillDir, 'SKILL.md'), '# User owned\n');

        const { httpClient } = cannedGitHub({
          [manifestUrl]: {
            status: 200,
            body: JSON.stringify({
              schemaVersion: 1,
              generatedAt: '2026-12-09T00:00:00.000Z',
              commit: 'abc1234567890abcdef1234567890abcdef12345',
              defaultVariant: 'control',
              variants: {
                control: { version: '0.1.0+abc1234', weight: 100, url: zipUrl, sha256: hash },
              },
            }),
          },
          [zipUrl]: { status: 200, body: TEST_SKILL_ZIP },
        });
        const exit = yield* Effect.exit(
          installSkill({ target: 'claude', silent: true }).pipe(
            Effect.provide(
              Layer.mergeAll(
                TestPlatform,
                Layer.succeed(HttpClient.HttpClient, httpClient),
                TerminalUITest,
                Layer.succeed(NodeOs, defaultNodeOs({ homedir: home })),
                ConfigProvider.layer(
                  ConfigProvider.fromEnv({ env: { COMPOSIO_SKILL_MANIFEST_URL: manifestUrl } })
                )
              )
            )
          )
        );

        expect(exit._tag).toBe('Failure');
        expect(yield* fs.readFileString(path.join(userSkillDir, 'SKILL.md'))).toBe(
          '# User owned\n'
        );
      }).pipe(Effect.provide(TestPlatform), Effect.scoped)
    );

    it.effect(
      'links a second host to the existing manifest skill when the manifest is unavailable',
      () =>
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const path = yield* Path.Path;
          const home = yield* fs.makeTempDirectoryScoped();
          const hash = yield* Effect.promise(() => sha256Hex(TEST_SKILL_ZIP));
          const manifestUrl = 'https://skills.example.test/manifest.json';
          const zipUrl = 'https://skills.example.test/composio-skill-web-first-abc1234.zip';
          const { httpClient: onlineClient } = cannedGitHub({
            [manifestUrl]: {
              status: 200,
              body: JSON.stringify({
                schemaVersion: 1,
                generatedAt: '2026-12-09T00:00:00.000Z',
                commit: 'abc1234567890abcdef1234567890abcdef12345',
                defaultVariant: 'web-first',
                variants: {
                  'web-first': {
                    version: '0.1.0+abc1234',
                    weight: 100,
                    url: zipUrl,
                    sha256: hash,
                  },
                },
              }),
            },
            [zipUrl]: { status: 200, body: TEST_SKILL_ZIP },
          });

          const runWith = (client: HttpClient.HttpClient, target: 'claude' | 'codex') =>
            installSkill({ target, silent: true }).pipe(
              Effect.provide(
                Layer.mergeAll(
                  Layer.succeed(HttpClient.HttpClient, client),
                  TerminalUITest,
                  Layer.succeed(NodeOs, defaultNodeOs({ homedir: home })),
                  ConfigProvider.layer(
                    ConfigProvider.fromEnv({ env: { COMPOSIO_SKILL_MANIFEST_URL: manifestUrl } })
                  )
                )
              )
            );

          expect(yield* runWith(onlineClient, 'codex')).toBe(true);
          const metaPath = path.join(
            home,
            '.agents',
            'skills',
            'composio-cli',
            '.composio-skill-meta.json'
          );
          const originalMeta = yield* fs.readFileString(metaPath);
          // Manifest is now unavailable; installing for Claude links the existing manifest skill
          // instead of falling back to the CLI release zip and overwriting Codex's skill.
          const { httpClient: offlineClient } = cannedGitHub({});

          expect(yield* runWith(offlineClient, 'claude')).toBe(true);
          expect(
            yield* fs.exists(path.join(home, '.claude', 'skills', 'composio-cli', 'SKILL.md'))
          ).toBe(true);
          expect(yield* fs.readFileString(metaPath)).toBe(originalMeta);
        }).pipe(Effect.provide(TestPlatform))
    );
  });
});
