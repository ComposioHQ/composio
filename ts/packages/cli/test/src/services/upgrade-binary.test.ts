import { afterAll, afterEach, describe, expect, it, vi } from '@effect/vitest';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ConfigProvider, Effect, Exit, Layer, Option } from 'effect';
import { FetchHttpClient, HttpClient, HttpClientResponse } from 'effect/http';
import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import * as PlatformError from 'effect/PlatformError';
import * as BunFileSystem from '@effect/platform-bun/BunFileSystem';
import * as BunPath from '@effect/platform-bun/BunPath';
import { withHttpServer } from 'test/__utils__/http-server';
import { getTerminalCapabilities, TerminalUI } from 'src/services/terminal-ui';
import {
  formatDownloadProgress,
  formatMegabytes,
  UpgradeBelowMinimumError,
  UpgradeBinary,
  UpgradeBinaryError,
} from 'src/services/upgrade-binary';
import { NodeOs } from 'src/services/node-os';
import {
  collectExpectedRunCompanionAssetRelativePaths,
  RELEASE_MANIFEST_FILENAME,
  RUN_COMPANION_RELEASE_TAG_FILENAME,
} from 'src/services/run-companion-modules';

const TerminalUINoop = Layer.succeed(
  TerminalUI,
  TerminalUI.of({
    capabilities: Effect.succeed(
      getTerminalCapabilities({
        stdin: { isTTY: false },
        stdout: { isTTY: false },
        stderr: { isTTY: false },
      })
    ),
    output: () => Effect.void,
    stdoutClosed: Effect.never,
    error: () => Effect.void,
    intro: () => Effect.void,
    outro: () => Effect.void,
    log: {
      info: () => Effect.void,
      success: () => Effect.void,
      warn: () => Effect.void,
      error: () => Effect.void,
      step: () => Effect.void,
      message: () => Effect.void,
    },
    note: () => Effect.void,
    select: (_message, options) => Effect.succeed(options[0].value),
    confirm: () => Effect.succeed(true),
    withSpinner: (_message, effect) => effect,
    useMakeSpinner: (_message, use) =>
      use({
        message: () => Effect.void,
        stop: () => Effect.void,
        error: () => Effect.void,
      }),
  })
);

// A private home directory: stable-channel lookups record the update-check cache under it.
const testHomedir = mkdtempSync(join(tmpdir(), 'composio-upgrade-home-'));
const updateCheckDir = join(testHomedir, '.composio');
const updateCheckFile = join(updateCheckDir, 'update-check.json');
afterEach(() => rmSync(updateCheckDir, { recursive: true, force: true }));
afterAll(() => rmSync(testHomedir, { recursive: true, force: true }));

const NodeOsTest = Layer.succeed(
  NodeOs,
  NodeOs.of({
    homedir: testHomedir,
    tmpdir: '/tmp',
    platform: 'darwin',
    arch: 'arm64',
  })
);

const TestPlatform = Layer.mergeAll(BunFileSystem.layer, BunPath.layer);

type UpgradeOptions = {
  readonly prerelease?: boolean;
  readonly tag?: string;
};

const makeUpgradeEffect = (
  configEntries: ReadonlyArray<[string, string]>,
  options?: UpgradeOptions,
  fileSystemLayer: Layer.Layer<FileSystem.FileSystem> = BunFileSystem.layer,
  nodeOsLayer: Layer.Layer<NodeOs> = NodeOsTest,
  httpClientLayer: Layer.Layer<HttpClient.HttpClient> = FetchHttpClient.layer
) =>
  Effect.gen(function* () {
    const service = yield* UpgradeBinary;
    return yield* service.upgrade(options);
  }).pipe(
    Effect.provide(UpgradeBinary.Default),
    Effect.provide(httpClientLayer),
    Effect.provide(fileSystemLayer),
    Effect.provide(TerminalUINoop),
    Effect.provide(nodeOsLayer),
    Effect.provideService(
      ConfigProvider.ConfigProvider,
      ConfigProvider.fromEnv({ env: Object.fromEntries(configEntries) })
    ),
    Effect.scoped
  );

const runUpgrade = (
  configEntries: ReadonlyArray<[string, string]>,
  options?: UpgradeOptions,
  fileSystemLayer?: Layer.Layer<FileSystem.FileSystem>
) => makeUpgradeEffect(configEntries, options, fileSystemLayer).pipe(Effect.flip);

const runUpgradeSuccess = (
  configEntries: ReadonlyArray<[string, string]>,
  options?: UpgradeOptions,
  fileSystemLayer?: Layer.Layer<FileSystem.FileSystem>
) => makeUpgradeEffect(configEntries, options, fileSystemLayer);

const failRenameTo = (failedTargetPath: string) =>
  Layer.effect(
    FileSystem.FileSystem,
    Effect.map(
      FileSystem.FileSystem,
      fs =>
        new Proxy(fs, {
          get(target, property, receiver) {
            if (property !== 'rename') {
              return Reflect.get(target, property, receiver);
            }

            return (oldPath: string, newPath: string) =>
              newPath === failedTargetPath
                ? Effect.fail(
                    PlatformError.systemError({
                      _tag: 'Busy',
                      module: 'FileSystem',
                      method: 'rename',
                      pathOrDescriptor: newPath,
                    })
                  )
                : target.rename(oldPath, newPath);
          },
        })
    )
  ).pipe(Layer.provide(BunFileSystem.layer));

/**
 * Bridge the promise-based `withHttpServer` harness into a scoped Effect:
 * acquisition starts the server and yields its base URL, and closing the
 * test scope lets `withHttpServer` run its teardown path.
 */
const scopedHttpServer = (handler: Parameters<typeof withHttpServer>[0]) =>
  Effect.acquireRelease(
    Effect.promise(
      () =>
        new Promise<{ baseUrl: string; release: () => void; closed: Promise<void> }>(
          (resolveAcquire, rejectAcquire) => {
            let release!: () => void;
            const released = new Promise<void>(resolve => {
              release = resolve;
            });
            const closed = withHttpServer(handler, baseUrl => {
              resolveAcquire({ baseUrl, release, closed });
              return released;
            });
            closed.catch(rejectAcquire);
          }
        )
    ),
    ({ release, closed }) =>
      Effect.promise(() => {
        release();
        return closed;
      })
  ).pipe(Effect.map(({ baseUrl }) => baseUrl));

const restoreStubsAndMocks = Effect.sync(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Write each companion file of a binary package under `sourceDir` with `contents`. */
const writeCompanionFiles = (
  sourceDir: string,
  relativePaths: ReadonlyArray<string>,
  contents: string
) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    yield* Effect.forEach(relativePaths, relativePath =>
      Effect.gen(function* () {
        const companionPath = path.join(sourceDir, relativePath);
        yield* fs.makeDirectory(path.dirname(companionPath), { recursive: true });
        yield* fs.writeFileString(companionPath, contents);
      })
    );
  });

const MISMATCHING_SHA256 = '0'.repeat(64);

describe('UpgradeBinary', () => {
  describe.each([true, false])('Windows ARM64 archive available: %s', hasArm64Asset => {
    it.effect(
      `selects only the native Windows ARM64 upgrade archive (available: ${hasArm64Asset})`,
      () => {
        vi.stubGlobal('Bun', { which: vi.fn(() => null) });
        return Effect.gen(function* () {
          const downloads: string[] = [];
          const apiBaseUrl = yield* scopedHttpServer((req, res) => {
            if (req.url?.startsWith('/download/')) {
              downloads.push(req.url);
              res.writeHead(404);
              res.end();
              return;
            }
            const names = ['composio-windows-x64.zip'];
            if (hasArm64Asset) names.push('composio-windows-aarch64.zip');
            res.writeHead(200, { 'content-type': 'application/json' });
            res.end(
              JSON.stringify({
                tag_name: '@composio/cli@9.9.9',
                assets: names.map(name => ({
                  name,
                  browser_download_url: `http://${req.headers.host}/download/${name}`,
                  digest: `sha256:${MISMATCHING_SHA256}`,
                })),
              })
            );
          });
          const windowsOs = Layer.succeed(
            NodeOs,
            NodeOs.of({
              homedir: testHomedir,
              tmpdir: '/tmp',
              platform: 'win32',
              arch: 'arm64',
            })
          );
          const error = yield* makeUpgradeEffect(
            [['COMPOSIO_GITHUB_API_BASE_URL', apiBaseUrl]],
            { tag: '@composio/cli@9.9.9' },
            BunFileSystem.layer,
            windowsOs
          ).pipe(Effect.flip);
          expect(error).toBeInstanceOf(UpgradeBinaryError);
          expect(downloads).toEqual(
            hasArm64Asset ? ['/download/composio-windows-aarch64.zip'] : []
          );
          expect(`${String(error.cause)} ${error.message}`).toContain(
            'composio-windows-aarch64.zip'
          );
        }).pipe(Effect.ensuring(restoreStubsAndMocks));
      }
    );
  });

  it.effect('wraps non-2xx releases fetch failures with fetch context (no tag branch)', () => {
    vi.stubGlobal('Bun', { which: vi.fn(() => null) });

    return Effect.gen(function* () {
      const apiBaseUrl = yield* scopedHttpServer((_req, res) => {
        res.writeHead(500, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ message: 'rate limited' }));
      });

      const error = yield* runUpgrade([
        ['COMPOSIO_GITHUB_API_BASE_URL', apiBaseUrl],
        ['COMPOSIO_GITHUB_OWNER', 'test-owner'],
        ['COMPOSIO_GITHUB_REPO', 'test-repo'],
      ]);

      expect(error).toBeInstanceOf(UpgradeBinaryError);
      expect(error.message).toBe('Failed to fetch releases from GitHub');
      expect(String(error.cause)).toContain('HTTP 500');
    }).pipe(Effect.ensuring(restoreStubsAndMocks));
  });

  it.effect('wraps tagged release JSON parse failures with parse context (tag branch)', () => {
    vi.stubGlobal('Bun', { which: vi.fn(() => null) });

    return Effect.gen(function* () {
      const apiBaseUrl = yield* scopedHttpServer((_req, res) => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end('not-json');
      });

      const error = yield* runUpgrade([
        ['COMPOSIO_GITHUB_API_BASE_URL', apiBaseUrl],
        ['COMPOSIO_GITHUB_OWNER', 'test-owner'],
        ['COMPOSIO_GITHUB_REPO', 'test-repo'],
        ['COMPOSIO_GITHUB_TAG', 'v9.9.9'],
      ]);

      expect(error).toBeInstanceOf(UpgradeBinaryError);
      expect(error.message).toBe('Failed to parse GitHub release JSON response');
    }).pipe(Effect.ensuring(restoreStubsAndMocks));
  });

  it.effect('rejects structurally invalid tagged release JSON', () => {
    vi.stubGlobal('Bun', { which: vi.fn(() => null) });

    return Effect.gen(function* () {
      const apiBaseUrl = yield* scopedHttpServer((_req, res) => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ tag_name: 42, assets: 'not-an-array' }));
      });

      const error = yield* runUpgrade([
        ['COMPOSIO_GITHUB_API_BASE_URL', apiBaseUrl],
        ['COMPOSIO_GITHUB_OWNER', 'test-owner'],
        ['COMPOSIO_GITHUB_REPO', 'test-repo'],
        ['COMPOSIO_GITHUB_TAG', 'v9.9.9'],
      ]);

      expect(error).toBeInstanceOf(UpgradeBinaryError);
      expect(error.message).toBe('Failed to parse GitHub release JSON response');
    }).pipe(Effect.ensuring(restoreStubsAndMocks));
  });

  it.effect('URL-encodes slash-containing tags in tagged release request path', () => {
    vi.stubGlobal('Bun', { which: vi.fn(() => null) });
    let receivedPath: string | undefined;

    return Effect.gen(function* () {
      const apiBaseUrl = yield* scopedHttpServer((req, res) => {
        receivedPath = req.url;
        res.writeHead(500, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ message: 'forced failure' }));
      });

      const tag = '@composio/cli@0.1.24';
      const error = yield* runUpgrade([
        ['COMPOSIO_GITHUB_API_BASE_URL', apiBaseUrl],
        ['COMPOSIO_GITHUB_OWNER', 'test-owner'],
        ['COMPOSIO_GITHUB_REPO', 'test-repo'],
        ['COMPOSIO_GITHUB_TAG', tag],
      ]);

      expect(error).toBeInstanceOf(UpgradeBinaryError);
      expect(receivedPath).toBe(
        `/repos/test-owner/test-repo/releases/tags/${encodeURIComponent(tag)}`
      );
    }).pipe(Effect.ensuring(restoreStubsAndMocks));
  });

  it.effect('skips newer releases that do not contain a binary for the current platform', () => {
    vi.stubGlobal('Bun', { which: vi.fn(() => null) });

    return Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const installDir = yield* fs.makeTempDirectoryScoped({
        prefix: 'composio-upgrade-current-',
      });
      const fakeExecPath = path.join(installDir, 'composio');
      yield* fs.writeFileString(path.join(installDir, 'release-tag.txt'), '@composio/cli@0.2.14\n');
      vi.spyOn(process, 'execPath', 'get').mockReturnValue(fakeExecPath);

      const apiBaseUrl = yield* scopedHttpServer((_req, res) => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(
          JSON.stringify([
            {
              tag_name: '@composio/cli@0.2.15',
              draft: false,
              prerelease: false,
              assets: [
                {
                  name: 'composio-linux-x64.zip',
                  browser_download_url: 'http://127.0.0.1/unused-linux.zip',
                },
              ],
            },
            {
              tag_name: '@composio/cli@0.2.14',
              draft: false,
              prerelease: false,
              assets: [
                {
                  name: 'composio-darwin-aarch64.zip',
                  browser_download_url: 'http://127.0.0.1/current-darwin.zip',
                },
              ],
            },
          ])
        );
      });

      const result = yield* runUpgradeSuccess([
        ['COMPOSIO_GITHUB_API_BASE_URL', apiBaseUrl],
        ['COMPOSIO_GITHUB_OWNER', 'test-owner'],
        ['COMPOSIO_GITHUB_REPO', 'test-repo'],
      ]);

      expect(result).toBeUndefined();
    }).pipe(Effect.provide(TestPlatform), Effect.ensuring(restoreStubsAndMocks));
  });

  it.effect('ignores prereleases when checking the stable channel', () => {
    vi.stubGlobal('Bun', { which: vi.fn(() => null) });

    return Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const installDir = yield* fs.makeTempDirectoryScoped({
        prefix: 'composio-upgrade-current-',
      });
      const fakeExecPath = path.join(installDir, 'composio');
      yield* fs.writeFileString(path.join(installDir, 'release-tag.txt'), '@composio/cli@0.2.17\n');
      vi.spyOn(process, 'execPath', 'get').mockReturnValue(fakeExecPath);

      const apiBaseUrl = yield* scopedHttpServer((_req, res) => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(
          JSON.stringify([
            {
              tag_name: '@composio/cli@0.2.18-beta.9',
              draft: false,
              prerelease: true,
              assets: [
                {
                  name: 'composio-darwin-aarch64.zip',
                  browser_download_url: 'http://127.0.0.1/beta.zip',
                },
              ],
            },
            {
              tag_name: '@composio/cli@0.2.17',
              draft: false,
              prerelease: false,
              assets: [
                {
                  name: 'composio-darwin-aarch64.zip',
                  browser_download_url: 'http://127.0.0.1/stable.zip',
                },
              ],
            },
          ])
        );
      });

      const result = yield* runUpgradeSuccess([
        ['COMPOSIO_GITHUB_API_BASE_URL', apiBaseUrl],
        ['COMPOSIO_GITHUB_OWNER', 'test-owner'],
        ['COMPOSIO_GITHUB_REPO', 'test-repo'],
      ]);

      expect(result).toBeUndefined();
    }).pipe(Effect.provide(TestPlatform), Effect.ensuring(restoreStubsAndMocks));
  });

  it.effect('selects the latest prerelease when beta upgrades are requested', () => {
    vi.stubGlobal('Bun', { which: vi.fn(() => null) });

    return Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const installDir = yield* fs.makeTempDirectoryScoped({
        prefix: 'composio-beta-select-',
      });
      const fakeExecPath = path.join(installDir, 'composio');
      yield* fs.writeFileString(
        path.join(installDir, 'release-tag.txt'),
        '@composio/cli@0.1.0-beta.0\n'
      );
      vi.spyOn(process, 'execPath', 'get').mockReturnValue(fakeExecPath);

      const apiBaseUrl = yield* scopedHttpServer((_req, res) => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(
          JSON.stringify([
            {
              tag_name: '@composio/cli@0.2.19-beta.1',
              draft: false,
              prerelease: true,
              assets: [
                {
                  name: 'composio-darwin-aarch64.zip',
                  browser_download_url: 'http://127.0.0.1/beta-1.zip',
                },
              ],
            },
            {
              tag_name: '@composio/cli@0.2.19-beta.3',
              draft: false,
              prerelease: true,
              assets: [
                {
                  name: 'composio-darwin-aarch64.zip',
                  browser_download_url: 'http://127.0.0.1/beta-3.zip',
                  digest: `sha256:${MISMATCHING_SHA256}`,
                },
              ],
            },
            {
              tag_name: '@composio/cli@0.2.17',
              draft: false,
              prerelease: false,
              assets: [
                {
                  name: 'composio-darwin-aarch64.zip',
                  browser_download_url: 'http://127.0.0.1/stable.zip',
                },
              ],
            },
          ])
        );
      });

      const error = yield* runUpgrade(
        [
          ['COMPOSIO_GITHUB_API_BASE_URL', apiBaseUrl],
          ['COMPOSIO_GITHUB_OWNER', 'test-owner'],
          ['COMPOSIO_GITHUB_REPO', 'test-repo'],
        ],
        { prerelease: true }
      );

      expect(error).toBeInstanceOf(UpgradeBinaryError);
      expect(error.message).toBe('Failed to download binary: composio-darwin-aarch64.zip');
      expect(String(error.cause)).toContain('beta-3.zip');
    }).pipe(Effect.provide(TestPlatform), Effect.ensuring(restoreStubsAndMocks));
  });

  it.effect('replaces the binary during local-target upgrades', () => {
    vi.stubGlobal('Bun', { which: vi.fn(() => null) });

    return Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const installDir = yield* fs.makeTempDirectoryScoped({
        prefix: 'composio-local-upgrade-target-',
      });
      const sourceDir = yield* fs.makeTempDirectoryScoped({
        prefix: 'composio-local-upgrade-source-',
      });
      const fakeExecPath = path.join(installDir, 'composio');
      const sourceBinaryPath = path.join(sourceDir, 'composio');
      const legacyLocalToolsPath = path.join(installDir, 'local-tools-binaries');

      yield* fs.writeFileString(fakeExecPath, 'old-binary');
      yield* fs.writeFileString(sourceBinaryPath, 'new-binary');
      yield* fs.makeDirectory(path.join(legacyLocalToolsPath, 'peekaboo'), { recursive: true });
      yield* fs.writeFileString(path.join(legacyLocalToolsPath, 'peekaboo', 'peekaboo'), 'old');
      const originalBinaryInfo = yield* fs.stat(fakeExecPath);

      vi.spyOn(process, 'execPath', 'get').mockReturnValue(fakeExecPath);

      const companionRelativePaths =
        yield* collectExpectedRunCompanionAssetRelativePaths(sourceDir);
      yield* writeCompanionFiles(sourceDir, companionRelativePaths, 'support-file');

      const result = yield* runUpgradeSuccess([
        ['DEBUG_OVERRIDE_UPGRADE_TARGET', sourceBinaryPath],
      ]);

      expect(result).toBeUndefined();
      expect(yield* fs.readFileString(fakeExecPath)).toBe('new-binary');
      const replacedBinaryInfo = yield* fs.stat(fakeExecPath);
      expect(replacedBinaryInfo.dev).toBe(originalBinaryInfo.dev);
      expect(Option.getOrThrow(replacedBinaryInfo.ino)).not.toBe(
        Option.getOrThrow(originalBinaryInfo.ino)
      );
      expect(replacedBinaryInfo.mode & 0o777).toBe(0o755);
      expect(yield* fs.exists(legacyLocalToolsPath)).toBe(false);
    }).pipe(Effect.provide(TestPlatform), Effect.ensuring(restoreStubsAndMocks));
  });

  // Live clock: the upgrade waits out a briefly locked backup before giving up.
  it.live('preserves the Windows bundle when a previous executable backup is locked', () => {
    vi.stubGlobal('Bun', { which: vi.fn(() => null) });

    return Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const installDir = yield* fs.makeTempDirectoryScoped();
      const sourceDir = yield* fs.makeTempDirectoryScoped();
      const fakeExecPath = path.join(installDir, 'composio.exe');
      const sourceBinaryPath = path.join(sourceDir, 'composio.exe');
      const backupPath = `${fakeExecPath}.old`;
      const releaseTagPath = path.join(installDir, RUN_COMPANION_RELEASE_TAG_FILENAME);
      yield* fs.writeFileString(fakeExecPath, 'old-binary');
      yield* fs.writeFileString(sourceBinaryPath, 'new-binary');
      yield* fs.writeFileString(backupPath, 'locked-previous-binary');
      yield* fs.writeFileString(releaseTagPath, '@composio/cli@0.2.31\n');
      const companions = yield* collectExpectedRunCompanionAssetRelativePaths(sourceDir);
      yield* writeCompanionFiles(sourceDir, companions, 'new-support');
      yield* writeCompanionFiles(installDir, companions, 'old-support');
      vi.spyOn(process, 'execPath', 'get').mockReturnValue(fakeExecPath);
      const lockedFileSystem = Layer.succeed(
        FileSystem.FileSystem,
        FileSystem.make({
          ...fs,
          remove: (target, options) =>
            target === backupPath
              ? Effect.fail(
                  PlatformError.systemError({
                    _tag: 'Busy',
                    module: 'FileSystem',
                    method: 'remove',
                    pathOrDescriptor: target,
                  })
                )
              : fs.remove(target, options),
        })
      );
      const windowsOs = Layer.succeed(
        NodeOs,
        NodeOs.of({
          homedir: testHomedir,
          tmpdir: '/tmp',
          platform: 'win32',
          arch: 'x64',
        })
      );
      const error = yield* makeUpgradeEffect(
        [['DEBUG_OVERRIDE_UPGRADE_TARGET', sourceBinaryPath]],
        { tag: '@composio/cli@0.3.0' },
        lockedFileSystem,
        windowsOs
      ).pipe(Effect.flip);

      expect(yield* fs.readFileString(fakeExecPath)).toBe('old-binary');
      expect(yield* fs.readFileString(releaseTagPath)).toBe('@composio/cli@0.2.31\n');
      expect(yield* fs.readFileString(path.join(installDir, companions[0]!))).toBe('old-support');
      expect(error).toBeInstanceOf(UpgradeBinaryError);
      expect(error.message).toContain('Close other Composio processes');
    }).pipe(Effect.provide(TestPlatform), Effect.ensuring(restoreStubsAndMocks));
  });

  it.effect('commits companions and release metadata before replacing the binary', () => {
    vi.stubGlobal('Bun', { which: vi.fn(() => null) });

    return Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const installDir = yield* fs.makeTempDirectoryScoped({
        prefix: 'composio-ordered-upgrade-target-',
      });
      const sourceDir = yield* fs.makeTempDirectoryScoped({
        prefix: 'composio-ordered-upgrade-source-',
      });
      const fakeExecPath = path.join(installDir, 'composio');
      const sourceBinaryPath = path.join(sourceDir, 'composio');
      const releaseTagPath = path.join(installDir, RUN_COMPANION_RELEASE_TAG_FILENAME);
      const newReleaseTag = '@composio/cli@0.3.0';
      yield* fs.writeFileString(fakeExecPath, 'old-binary');
      yield* fs.writeFileString(sourceBinaryPath, 'new-binary');
      yield* fs.writeFileString(releaseTagPath, '@composio/cli@0.2.31\n');
      const originalReleaseTagInfo = yield* fs.stat(releaseTagPath);

      const companionRelativePaths =
        yield* collectExpectedRunCompanionAssetRelativePaths(sourceDir);
      yield* writeCompanionFiles(sourceDir, companionRelativePaths, 'new-support-file');
      const observedCompanionPath = path.join(installDir, companionRelativePaths[0]!);
      yield* fs.makeDirectory(path.dirname(observedCompanionPath), { recursive: true });
      yield* fs.writeFileString(observedCompanionPath, 'old-support-file');
      vi.spyOn(process, 'execPath', 'get').mockReturnValue(fakeExecPath);

      const error = yield* runUpgrade(
        [['DEBUG_OVERRIDE_UPGRADE_TARGET', sourceBinaryPath]],
        { tag: newReleaseTag },
        failRenameTo(fakeExecPath)
      );

      expect(error).toBeInstanceOf(UpgradeBinaryError);
      expect(error.message).toBe(
        `Failed to replace binary: Failed to replace file at ${fakeExecPath}`
      );
      expect(error.cause).toBeInstanceOf(PlatformError.PlatformError);
      expect((error.cause as PlatformError.PlatformError).reason).toBeInstanceOf(
        PlatformError.SystemError
      );
      expect(yield* fs.readFileString(fakeExecPath)).toBe('old-binary');
      expect(yield* fs.readFileString(observedCompanionPath)).toBe('new-support-file');
      expect(yield* fs.readFileString(releaseTagPath)).toBe(`${newReleaseTag}\n`);
      const replacedReleaseTagInfo = yield* fs.stat(releaseTagPath);
      expect(Option.getOrThrow(replacedReleaseTagInfo.ino)).not.toBe(
        Option.getOrThrow(originalReleaseTagInfo.ino)
      );
    }).pipe(Effect.provide(TestPlatform), Effect.ensuring(restoreStubsAndMocks));
  });

  it.effect('preflights every companion before changing installed files', () => {
    vi.stubGlobal('Bun', { which: vi.fn(() => null) });

    return Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const installDir = yield* fs.makeTempDirectoryScoped({
        prefix: 'composio-incomplete-upgrade-target-',
      });
      const sourceDir = yield* fs.makeTempDirectoryScoped({
        prefix: 'composio-incomplete-upgrade-source-',
      });
      const fakeExecPath = path.join(installDir, 'composio');
      const sourceBinaryPath = path.join(sourceDir, 'composio');
      const releaseTagPath = path.join(installDir, RUN_COMPANION_RELEASE_TAG_FILENAME);
      yield* fs.writeFileString(fakeExecPath, 'old-binary');
      yield* fs.writeFileString(sourceBinaryPath, 'new-binary');
      yield* fs.writeFileString(releaseTagPath, '@composio/cli@0.2.31\n');

      const companionRelativePaths =
        yield* collectExpectedRunCompanionAssetRelativePaths(sourceDir);
      const missingRelativePath = companionRelativePaths.at(-1)!;
      yield* writeCompanionFiles(
        sourceDir,
        companionRelativePaths.slice(0, -1),
        'new-support-file'
      );
      const observedCompanionPath = path.join(installDir, companionRelativePaths[0]!);
      yield* fs.makeDirectory(path.dirname(observedCompanionPath), { recursive: true });
      yield* fs.writeFileString(observedCompanionPath, 'old-support-file');

      vi.spyOn(process, 'execPath', 'get').mockReturnValue(fakeExecPath);

      const error = yield* runUpgrade([['DEBUG_OVERRIDE_UPGRADE_TARGET', sourceBinaryPath]], {
        tag: '@composio/cli@0.3.0',
      });

      expect(error).toBeInstanceOf(UpgradeBinaryError);
      expect(error.message).toBe('Downloaded binary package is incomplete');
      expect(String(error.cause)).toContain(missingRelativePath);
      expect(yield* fs.readFileString(fakeExecPath)).toBe('old-binary');
      expect(yield* fs.readFileString(observedCompanionPath)).toBe('old-support-file');
      expect(yield* fs.readFileString(releaseTagPath)).toBe('@composio/cli@0.2.31\n');
    }).pipe(Effect.provide(TestPlatform), Effect.ensuring(restoreStubsAndMocks));
  });

  it.effect('replaces the bundle target without replacing its entry-point symlink', () => {
    vi.stubGlobal('Bun', { which: vi.fn(() => null) });

    return Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const installDir = yield* fs.makeTempDirectoryScoped({
        prefix: 'composio-symlink-upgrade-target-',
      });
      const binDir = yield* fs.makeTempDirectoryScoped({
        prefix: 'composio-symlink-upgrade-entry-',
      });
      const sourceDir = yield* fs.makeTempDirectoryScoped({
        prefix: 'composio-symlink-upgrade-source-',
      });
      const installedBinaryPath = path.join(installDir, 'composio');
      const entryPointPath = path.join(binDir, 'composio');
      const sourceBinaryPath = path.join(sourceDir, 'composio');

      yield* fs.writeFileString(installedBinaryPath, 'old-binary');
      yield* fs.writeFileString(sourceBinaryPath, 'new-binary');
      yield* fs.symlink(installedBinaryPath, entryPointPath);
      const originalLinkTarget = yield* fs.readLink(entryPointPath);
      vi.spyOn(process, 'execPath', 'get').mockReturnValue(installedBinaryPath);

      const companionRelativePaths =
        yield* collectExpectedRunCompanionAssetRelativePaths(sourceDir);
      yield* writeCompanionFiles(sourceDir, companionRelativePaths, 'support-file');

      const result = yield* runUpgradeSuccess([
        ['DEBUG_OVERRIDE_UPGRADE_TARGET', sourceBinaryPath],
      ]);

      expect(result).toBeUndefined();
      expect(yield* fs.readFileString(installedBinaryPath)).toBe('new-binary');
      expect(yield* fs.readLink(entryPointPath)).toBe(originalLinkTarget);
      expect(yield* fs.exists(entryPointPath)).toBe(true);
    }).pipe(Effect.provide(TestPlatform), Effect.ensuring(restoreStubsAndMocks));
  });

  it.effect('uses the installed beta release tag when comparing beta updates', () => {
    vi.stubGlobal('Bun', { which: vi.fn(() => null) });

    return Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const installDir = yield* fs.makeTempDirectoryScoped({
        prefix: 'composio-beta-upgrade-',
      });
      const fakeExecPath = path.join(installDir, 'composio');
      yield* fs.writeFileString(
        path.join(installDir, 'release-tag.txt'),
        '@composio/cli@0.2.17-beta.1\n'
      );
      vi.spyOn(process, 'execPath', 'get').mockReturnValue(fakeExecPath);

      const apiBaseUrl = yield* scopedHttpServer((_req, res) => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(
          JSON.stringify([
            {
              tag_name: '@composio/cli@0.2.17-beta.3',
              draft: false,
              prerelease: true,
              assets: [
                {
                  name: 'composio-darwin-aarch64.zip',
                  browser_download_url: 'http://127.0.0.1/beta-3.zip',
                  digest: `sha256:${MISMATCHING_SHA256}`,
                },
              ],
            },
          ])
        );
      });

      const error = yield* runUpgrade(
        [
          ['COMPOSIO_GITHUB_API_BASE_URL', apiBaseUrl],
          ['COMPOSIO_GITHUB_OWNER', 'test-owner'],
          ['COMPOSIO_GITHUB_REPO', 'test-repo'],
        ],
        { prerelease: true }
      );

      expect(error).toBeInstanceOf(UpgradeBinaryError);
      expect(error.message).toBe('Failed to download binary: composio-darwin-aarch64.zip');
      expect(String(error.cause)).toContain('beta-3.zip');
    }).pipe(Effect.provide(TestPlatform), Effect.ensuring(restoreStubsAndMocks));
  });
});

describe('UpgradeBinary installed files', () => {
  const LIVE_COMPANIONS = [
    'generation-runtime.mjs',
    'run-helpers-runtime.mjs',
    'services/generation-runtime.mjs',
    'services/run-helpers-runtime.mjs',
  ];
  // An archive from a release that dropped the generation runtime.
  const RUN_HELPERS_ONLY = ['run-helpers-runtime.mjs', 'services/run-helpers-runtime.mjs'];

  const manifestJson = (fields: Record<string, unknown> = {}) =>
    `${JSON.stringify(
      { schemaVersion: 1, minimumUpgradeFrom: '0.1.26', companions: RUN_HELPERS_ONLY, ...fields },
      null,
      2
    )}\n`;

  const setUpInstalledCli = (installedTag: string) =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const installDir = yield* fs.makeTempDirectoryScoped({
        prefix: 'composio-manifest-install-',
      });
      const execPath = path.join(installDir, 'composio');
      yield* fs.writeFileString(execPath, 'old-binary');
      yield* fs.writeFileString(
        path.join(installDir, RUN_COMPANION_RELEASE_TAG_FILENAME),
        `${installedTag}\n`
      );
      yield* writeCompanionFiles(installDir, LIVE_COMPANIONS, 'old-support');
      vi.spyOn(process, 'execPath', 'get').mockReturnValue(execPath);

      const installedFiles = Effect.gen(function* () {
        const entries = yield* fs.readDirectory(installDir, { recursive: true });
        const files = yield* Effect.filter(entries, entry =>
          Effect.map(fs.stat(path.join(installDir, entry)), info => info.type === 'File')
        );
        return files.map(entry => entry.replaceAll(path.sep, '/')).sort();
      });
      const readInstalled = (relativePath: string) =>
        fs.readFileString(path.join(installDir, relativePath));
      return { installDir, installedFiles, readInstalled };
    });

  const setUpLocalUpgrade = (installedTag: string, archiveFiles: ReadonlyArray<string>) =>
    Effect.gen(function* () {
      const install = yield* setUpInstalledCli(installedTag);
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const sourceDir = yield* fs.makeTempDirectoryScoped({ prefix: 'composio-manifest-source-' });
      const sourceBinaryPath = path.join(sourceDir, 'composio');
      yield* fs.writeFileString(sourceBinaryPath, 'new-binary');
      yield* writeCompanionFiles(sourceDir, archiveFiles, 'new-support');
      const writeSourceManifest = (contents: string) =>
        fs.writeFileString(path.join(sourceDir, RELEASE_MANIFEST_FILENAME), contents);
      const upgradeConfig: Array<[string, string]> = [
        ['DEBUG_OVERRIDE_UPGRADE_TARGET', sourceBinaryPath],
      ];
      return { ...install, upgradeConfig, writeSourceManifest };
    });

  const UNCHANGED_INSTALL = [
    RUN_COMPANION_RELEASE_TAG_FILENAME,
    'composio',
    ...LIVE_COMPANIONS,
  ].sort();

  describe('remote archives', () => {
    const zipName = 'composio-darwin-aarch64.zip';
    const tarName = 'composio-darwin-aarch64.tar.xz';
    const releaseTag = '@composio/cli@0.7.0';
    const zip = readFileSync(new URL('../../__fixtures__/upgrade.zip', import.meta.url));
    const sha256 = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');

    interface ServedArchive {
      readonly name: string;
      readonly data: Uint8Array;
      readonly digest?: string | null;
    }

    const serveRelease = (archives: ReadonlyArray<ServedArchive>, checksums?: string | number) =>
      Effect.gen(function* () {
        const downloads: Array<string> = [];
        const apiBaseUrl = yield* scopedHttpServer((req, res) => {
          const name = req.url?.slice('/download/'.length);
          if (req.url?.startsWith('/download/')) {
            if (name === 'checksums.txt') {
              res.writeHead(typeof checksums === 'number' ? checksums : 200);
              res.end(typeof checksums === 'string' ? checksums : undefined);
              return;
            }
            const archive = archives.find(asset => asset.name === name);
            if (!archive) {
              res.writeHead(404).end();
              return;
            }
            downloads.push(archive.name);
            res.writeHead(200).end(archive.data);
            return;
          }

          const origin = `http://${req.headers.host}`;
          const assets = archives.map(archive => ({
            name: archive.name,
            digest: archive.digest,
            browser_download_url: `${origin}/download/${archive.name}`,
          }));
          if (checksums !== undefined) {
            assets.push({
              name: 'checksums.txt',
              digest: undefined,
              browser_download_url: `${origin}/download/checksums.txt`,
            });
          }
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ tag_name: releaseTag, assets }));
        });
        const config: Array<[string, string]> = [['COMPOSIO_GITHUB_API_BASE_URL', apiBaseUrl]];
        return { config, downloads };
      });

    const snapshot = (install: Effect.Success<ReturnType<typeof setUpInstalledCli>>) =>
      Effect.flatMap(install.installedFiles, paths =>
        Effect.forEach(paths, path =>
          Effect.map(install.readInstalled(path), bytes => [path, bytes])
        )
      );

    it.effect.each([
      { scenario: 'without checksums.txt', checksums: undefined, digest: null },
      { scenario: 'when checksums.txt cannot be downloaded', checksums: 503, digest: 'invalid' },
      {
        scenario: 'when checksums.txt omits the selected ZIP',
        checksums: `${sha256(zip)}  unrelated.zip\n`,
        digest: `sha256:${sha256(zip)}`,
      },
      {
        scenario: 'when checksums.txt has a malformed entry',
        checksums: `not-a-sha256  ${zipName}\n`,
        digest: `sha256:${sha256(zip)}`,
      },
    ])('refuses to download an unverifiable archive $scenario', ({ checksums, digest }) => {
      vi.stubGlobal('Bun', { which: vi.fn(() => null) });

      return Effect.gen(function* () {
        const install = yield* setUpInstalledCli('@composio/cli@0.6.0');
        const before = yield* snapshot(install);
        const release = yield* serveRelease([{ name: zipName, data: zip, digest }], checksums);

        const error = yield* runUpgrade(release.config, { tag: releaseTag });

        expect(error.message).toContain(`No valid SHA-256 checksum for ${zipName}`);
        expect(release.downloads).toEqual([]);
        expect(yield* snapshot(install)).toEqual(before);
      }).pipe(Effect.provide(TestPlatform), Effect.ensuring(restoreStubsAndMocks));
    });

    it.effect('installs a ZIP with a GitHub asset digest and no checksums.txt', () => {
      vi.stubGlobal('Bun', { which: vi.fn(() => null) });

      return Effect.gen(function* () {
        const install = yield* setUpInstalledCli('@composio/cli@0.6.0');
        const release = yield* serveRelease([
          { name: zipName, data: zip, digest: `sha256:${sha256(zip)}` },
        ]);

        yield* runUpgradeSuccess(release.config, { tag: releaseTag });

        expect(release.downloads).toEqual([zipName]);
        expect(yield* install.readInstalled('composio')).toBe('new-binary');
        expect(yield* install.readInstalled(RUN_COMPANION_RELEASE_TAG_FILENAME)).toBe(
          `${releaseTag}\n`
        );
      }).pipe(Effect.provide(TestPlatform), Effect.ensuring(restoreStubsAndMocks));
    });

    it.effect('leaves installed files unchanged when the manifest checksum mismatches', () => {
      vi.stubGlobal('Bun', { which: vi.fn(() => null) });

      return Effect.gen(function* () {
        const install = yield* setUpInstalledCli('@composio/cli@0.6.0');
        const before = yield* snapshot(install);
        const release = yield* serveRelease(
          [{ name: zipName, data: zip, digest: `sha256:${sha256(zip)}` }],
          `${MISMATCHING_SHA256}  ${zipName}\n`
        );

        const error = yield* runUpgrade(release.config, { tag: releaseTag });

        expect(error.message).toContain(`Checksum mismatch for ${zipName}`);
        expect(release.downloads).toEqual([zipName]);
        expect(yield* snapshot(install)).toEqual(before);
      }).pipe(Effect.provide(TestPlatform), Effect.ensuring(restoreStubsAndMocks));
    });

    it.effect(
      'leaves installed files unchanged when a checksummed tar.xz has a rejected path',
      () => {
        // The reader's tests use Bun directly. Vitest runs this service test under Node.
        vi.stubGlobal('Bun', {
          which: vi.fn(() => null),
          Archive: class {
            files() {
              return Promise.resolve(
                new Map([
                  ['composio-darwin-aarch64/composio', new Blob(['candidate'])],
                  ['unexpected-root/composio', new Blob(['candidate'])],
                ])
              );
            }
          },
        });

        return Effect.gen(function* () {
          const tar = readFileSync(
            new URL('../../__fixtures__/invalid-upgrade.tar.xz', import.meta.url)
          );
          const install = yield* setUpInstalledCli('@composio/cli@0.6.0');
          const before = yield* snapshot(install);
          const release = yield* serveRelease(
            [
              { name: tarName, data: tar },
              { name: zipName, data: zip },
            ],
            `${sha256(tar)}  ${tarName}\n${sha256(zip)}  ${zipName}\n`
          );

          const error = yield* runUpgrade(release.config, { tag: releaseTag });

          expect(error.message).toBe('Failed to read tar.xz archive');
          expect(error.cause).toMatchObject({
            message: 'Invalid release archive path: unexpected-root/composio',
          });
          expect(release.downloads).toEqual([tarName]);
          expect(yield* snapshot(install)).toEqual(before);
        }).pipe(Effect.provide(TestPlatform), Effect.ensuring(restoreStubsAndMocks));
      }
    );
  });

  it.effect('leaves companions the archive does not list in place when it downgrades', () => {
    vi.stubGlobal('Bun', { which: vi.fn(() => null) });

    return Effect.gen(function* () {
      const install = yield* setUpLocalUpgrade('@composio/cli@0.6.0', RUN_HELPERS_ONLY);
      yield* install.writeSourceManifest(manifestJson());

      yield* runUpgradeSuccess(install.upgradeConfig, { tag: '@composio/cli@0.5.0' });

      expect(yield* install.installedFiles).toEqual(
        [...UNCHANGED_INSTALL, RELEASE_MANIFEST_FILENAME].sort()
      );
      expect(yield* install.readInstalled('composio')).toBe('new-binary');
      expect(yield* install.readInstalled('services/run-helpers-runtime.mjs')).toBe('new-support');
      expect(yield* install.readInstalled('services/generation-runtime.mjs')).toBe('old-support');
      expect(yield* install.readInstalled(RELEASE_MANIFEST_FILENAME)).toBe(manifestJson());
      expect(yield* install.readInstalled(RUN_COMPANION_RELEASE_TAG_FILENAME)).toBe(
        '@composio/cli@0.5.0\n'
      );
    }).pipe(Effect.provide(TestPlatform), Effect.ensuring(restoreStubsAndMocks));
  });

  it.effect('refuses an archive whose minimum version is above the running one', () => {
    vi.stubGlobal('Bun', { which: vi.fn(() => null) });

    return Effect.gen(function* () {
      const install = yield* setUpLocalUpgrade('@composio/cli@0.4.0', LIVE_COMPANIONS);
      yield* install.writeSourceManifest(
        manifestJson({ minimumUpgradeFrom: '0.5.0', companions: LIVE_COMPANIONS })
      );

      const error = yield* runUpgrade(install.upgradeConfig, { tag: '@composio/cli@0.9.0' });

      expect(error).toBeInstanceOf(UpgradeBelowMinimumError);
      expect(error).toMatchObject({ currentVersion: '0.4.0', minimumUpgradeFrom: '0.5.0' });
      expect(error.message).toContain('curl -fsSL https://composio.dev/install | sh');
      expect(yield* install.installedFiles).toEqual(UNCHANGED_INSTALL);
      expect(yield* install.readInstalled('composio')).toBe('old-binary');
      expect(yield* install.readInstalled('run-helpers-runtime.mjs')).toBe('old-support');
      expect(yield* install.readInstalled(RUN_COMPANION_RELEASE_TAG_FILENAME)).toBe(
        '@composio/cli@0.4.0\n'
      );
    }).pipe(Effect.provide(TestPlatform), Effect.ensuring(restoreStubsAndMocks));
  });

  it.effect('does not check the minimum version from a source build with no release tag', () => {
    vi.stubGlobal('Bun', { which: vi.fn(() => null) });

    return Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const install = yield* setUpLocalUpgrade('@composio/cli@0.4.0', RUN_HELPERS_ONLY);
      yield* fs.remove(path.join(install.installDir, RUN_COMPANION_RELEASE_TAG_FILENAME));
      yield* install.writeSourceManifest(manifestJson({ minimumUpgradeFrom: '99.0.0' }));

      yield* runUpgradeSuccess(install.upgradeConfig);

      expect(yield* install.readInstalled('composio')).toBe('new-binary');
    }).pipe(Effect.provide(TestPlatform), Effect.ensuring(restoreStubsAndMocks));
  });

  it.effect('fails without touching the install when a listed companion is missing', () => {
    vi.stubGlobal('Bun', { which: vi.fn(() => null) });

    return Effect.gen(function* () {
      const install = yield* setUpLocalUpgrade('@composio/cli@0.5.0', ['run-helpers-runtime.mjs']);
      yield* install.writeSourceManifest(manifestJson());

      const error = yield* runUpgrade(install.upgradeConfig, { tag: '@composio/cli@0.6.0' });

      expect(error).toBeInstanceOf(UpgradeBinaryError);
      expect(error.message).toBe('Downloaded binary package is incomplete');
      expect(String((error as UpgradeBinaryError).cause)).toContain(
        'services/run-helpers-runtime.mjs'
      );
      expect(yield* install.installedFiles).toEqual(UNCHANGED_INSTALL);
      expect(yield* install.readInstalled('composio')).toBe('old-binary');
      expect(yield* install.readInstalled('run-helpers-runtime.mjs')).toBe('old-support');
    }).pipe(Effect.provide(TestPlatform), Effect.ensuring(restoreStubsAndMocks));
  });

  it.effect.each([
    { problem: 'a path that leaves the package', fields: { companions: ['../x'] } },
    { problem: 'an absolute path', fields: { companions: ['/etc/passwd'] } },
    { problem: 'an unknown schema version', fields: { schemaVersion: 2 } },
    { problem: 'a minimum that is not a version', fields: { minimumUpgradeFrom: 'latest' } },
    { problem: 'no companions', fields: { companions: [] } },
  ])('fails without touching the install when the manifest has $problem', ({ fields }) => {
    vi.stubGlobal('Bun', { which: vi.fn(() => null) });

    return Effect.gen(function* () {
      const install = yield* setUpLocalUpgrade('@composio/cli@0.5.0', LIVE_COMPANIONS);
      yield* install.writeSourceManifest(manifestJson(fields));

      const error = yield* runUpgrade(install.upgradeConfig, { tag: '@composio/cli@0.6.0' });

      expect(error).toBeInstanceOf(UpgradeBinaryError);
      expect(error.message).toContain('Downloaded binary package is invalid');
      expect(yield* install.installedFiles).toEqual(UNCHANGED_INSTALL);
      expect(yield* install.readInstalled('composio')).toBe('old-binary');
    }).pipe(Effect.provide(TestPlatform), Effect.ensuring(restoreStubsAndMocks));
  });

  it.effect('removes the installed manifest when the archive has none', () => {
    vi.stubGlobal('Bun', { which: vi.fn(() => null) });

    return Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const install = yield* setUpLocalUpgrade('@composio/cli@0.6.0', LIVE_COMPANIONS);
      yield* fs.writeFileString(
        path.join(install.installDir, RELEASE_MANIFEST_FILENAME),
        manifestJson()
      );
      yield* fs.writeFileString(path.join(install.installDir, 'run-subagent-shared.mjs'), '');

      yield* runUpgradeSuccess(install.upgradeConfig, { tag: '@composio/cli@0.4.2' });

      expect(yield* install.installedFiles).toEqual(
        [...UNCHANGED_INSTALL, 'run-subagent-shared.mjs'].sort()
      );
      expect(yield* install.readInstalled('composio')).toBe('new-binary');
      expect(yield* install.readInstalled('generation-runtime.mjs')).toBe('new-support');
    }).pipe(Effect.provide(TestPlatform), Effect.ensuring(restoreStubsAndMocks));
  });
});

describe('UpgradeBinary update-check cache', () => {
  // The cache that misled the user: written before 0.5.0 was released.
  const staleState = { lastChecked: '2026-10-21T14:31:56.646Z', latestVersion: '0.4.5' };

  const writeStaleState = () => {
    mkdirSync(updateCheckDir, { recursive: true });
    writeFileSync(updateCheckFile, JSON.stringify(staleState));
  };

  const readCachedState = (): unknown => JSON.parse(readFileSync(updateCheckFile, 'utf8'));

  const release = (version: string) => ({
    tag_name: `@composio/cli@${version}`,
    draft: false,
    prerelease: version.includes('-'),
    assets: [
      {
        name: 'composio-darwin-aarch64.zip',
        browser_download_url: `http://127.0.0.1/${version}.zip`,
      },
    ],
  });

  /** Serves the release list, plus any single release by tag, and installs `currentTag`. */
  const setUpReleases = (currentTag: string) =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const installDir = yield* fs.makeTempDirectoryScoped({ prefix: 'composio-upgrade-cache-' });
      yield* fs.writeFileString(path.join(installDir, 'release-tag.txt'), `${currentTag}\n`);
      vi.spyOn(process, 'execPath', 'get').mockReturnValue(path.join(installDir, 'composio'));

      const apiBaseUrl = yield* scopedHttpServer((req, res) => {
        res.writeHead(200, { 'content-type': 'application/json' });
        const taggedPrefix = '/repos/test-owner/test-repo/releases/tags/';
        res.end(
          JSON.stringify(
            req.url?.startsWith(taggedPrefix)
              ? release(decodeURIComponent(req.url.slice(taggedPrefix.length)).split('@').at(-1)!)
              : [release('0.5.1-beta.1'), release('0.5.0'), release('0.4.5'), release('0.4.2')]
          )
        );
      });

      return [
        ['COMPOSIO_GITHUB_API_BASE_URL', apiBaseUrl],
        ['COMPOSIO_GITHUB_OWNER', 'test-owner'],
        ['COMPOSIO_GITHUB_REPO', 'test-repo'],
      ] as Array<[string, string]>;
    });

  it.effect('records the live-resolved latest stable release', () => {
    vi.stubGlobal('Bun', { which: vi.fn(() => null) });
    // Only Date is faked: the upgrade awaits a real local HTTP server.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-21T16:20:00.000Z'));

    return Effect.gen(function* () {
      writeStaleState();
      const config = yield* setUpReleases('@composio/cli@0.5.0');

      const result = yield* runUpgradeSuccess(config);

      expect(result).toBeUndefined();
      expect(readCachedState()).toEqual({
        lastChecked: '2026-10-21T16:20:00.000Z',
        latestVersion: '0.5.0',
      });
    }).pipe(
      Effect.provide(TestPlatform),
      Effect.ensuring(Effect.sync(() => vi.useRealTimers())),
      Effect.ensuring(restoreStubsAndMocks)
    );
  });

  it.effect.each([
    { target: 'a version argument', options: { tag: '@composio/cli@0.4.2' }, env: [] },
    {
      target: 'COMPOSIO_GITHUB_TAG',
      options: {},
      env: [['COMPOSIO_GITHUB_TAG', '@composio/cli@0.4.2']] as Array<[string, string]>,
    },
    { target: '--beta', options: { prerelease: true }, env: [] },
  ])('leaves the cache alone when $target picks the target', ({ options, env }) => {
    vi.stubGlobal('Bun', { which: vi.fn(() => null) });

    return Effect.gen(function* () {
      writeStaleState();
      const config = yield* setUpReleases('@composio/cli@0.4.0');

      // The download is unreachable, so only the release lookup could have touched the cache.
      const exit = yield* Effect.exit(makeUpgradeEffect([...config, ...env], options));

      expect(Exit.isFailure(exit)).toBe(true);
      expect(readCachedState()).toEqual(staleState);
    }).pipe(Effect.provide(TestPlatform), Effect.ensuring(restoreStubsAndMocks));
  });

  it.effect('still upgrades when the cache cannot be written', () => {
    vi.stubGlobal('Bun', { which: vi.fn(() => null) });

    return Effect.gen(function* () {
      // A file where the cache directory should be makes every cache write fail.
      writeFileSync(updateCheckDir, 'not a directory');
      const config = yield* setUpReleases('@composio/cli@0.5.0');

      const result = yield* runUpgradeSuccess(config);

      expect(result).toBeUndefined();
      expect(readFileSync(updateCheckDir, 'utf8')).toBe('not a directory');
    }).pipe(Effect.provide(TestPlatform), Effect.ensuring(restoreStubsAndMocks));
  });
});

describe('formatDownloadProgress', () => {
  it('reports percent and both sizes when the total is known', () => {
    expect(formatDownloadProgress({ receivedBytes: 142_000_000, totalBytes: 338_000_000 })).toBe(
      'Downloading... 42% (142.0 MB / 338.0 MB)'
    );
  });

  it('reports bytes alone when the server never sent a size', () => {
    expect(formatDownloadProgress({ receivedBytes: 12_500_000, totalBytes: undefined })).toBe(
      'Downloading... 12.5 MB'
    );
  });

  it('treats a zero total as unknown rather than dividing by it', () => {
    expect(formatDownloadProgress({ receivedBytes: 1_000_000, totalBytes: 0 })).toBe(
      'Downloading... 1.0 MB'
    );
  });

  it('never exceeds 100% when more bytes arrive than announced', () => {
    expect(formatDownloadProgress({ receivedBytes: 400_000_000, totalBytes: 338_000_000 })).toBe(
      'Downloading... 100% (400.0 MB / 338.0 MB)'
    );
  });

  it('formats megabytes to one decimal place', () => {
    expect(formatMegabytes(0)).toBe('0.0 MB');
    expect(formatMegabytes(338_027_339)).toBe('338.0 MB');
  });
});

describe('UpgradeBinary official release source', () => {
  const METADATA_URL =
    'https://raw.githubusercontent.com/ComposioHQ/composio/cli-release-metadata/latest.txt';
  const RELEASES_URL = 'https://api.github.com/repos/ComposioHQ/composio/releases?per_page=100';
  const downloadUrl = (tag: string, asset: string) =>
    `https://github.com/ComposioHQ/composio/releases/download/${encodeURIComponent(tag)}/${asset}`;
  const BINARY = 'composio-darwin-aarch64.zip';
  const manifestRoute = (tag: string) => ({
    [downloadUrl(tag, 'checksums.txt')]: {
      status: 200,
      body: `${MISMATCHING_SHA256}  ${BINARY}\n${MISMATCHING_SHA256}  composio-skill.zip\n`,
    },
  });
  const rateLimitedRoute = (url: string) => ({
    [url]: {
      status: 403,
      body: JSON.stringify({ message: 'API rate limit exceeded for 203.0.113.7.' }),
      headers: { 'x-ratelimit-remaining': '0' },
    },
  });

  /**
   * Answers each request from `routes` by URL (404 for any other) and records it. The binary
   * download is never routed, so each upgrade stops after resolving its release.
   */
  const cannedGitHub = (
    routes: Record<string, { status: number; body: string; headers?: Record<string, string> }>
  ) => {
    const requests: Array<{ url: string; authorization: string | undefined }> = [];
    const layer = Layer.succeed(
      HttpClient.HttpClient,
      HttpClient.make(request =>
        Effect.sync(() => {
          requests.push({ url: request.url, authorization: request.headers.authorization });
          const route = routes[request.url] ?? { status: 404, body: 'Not Found' };
          return HttpClientResponse.fromWeb(
            request,
            new Response(route.body, { status: route.status, headers: route.headers })
          );
        })
      )
    );
    return { layer, requests };
  };

  /** Installs `@composio/cli@0.6.0` as the running release. */
  const installCurrentRelease = Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const installDir = yield* fs.makeTempDirectoryScoped({ prefix: 'composio-upgrade-official-' });
    yield* fs.writeFileString(path.join(installDir, 'release-tag.txt'), '@composio/cli@0.6.0\n');
    vi.spyOn(process, 'execPath', 'get').mockReturnValue(path.join(installDir, 'composio'));
  });

  const upgradeWith = (
    routes: Parameters<typeof cannedGitHub>[0],
    options?: UpgradeOptions,
    env: ReadonlyArray<[string, string]> = []
  ) =>
    Effect.gen(function* () {
      yield* installCurrentRelease;
      const github = cannedGitHub(routes);
      const error = yield* makeUpgradeEffect(
        env,
        options,
        BunFileSystem.layer,
        NodeOsTest,
        github.layer
      ).pipe(Effect.flip);
      return { error, urls: github.requests.map(request => request.url), github };
    });

  it.effect('resolves the latest stable release from the metadata and download path', () => {
    vi.stubGlobal('Bun', { which: vi.fn(() => null) });

    return Effect.gen(function* () {
      const tag = '@composio/cli@0.6.5';
      const { error, urls } = yield* upgradeWith({
        [METADATA_URL]: { status: 200, body: `${tag}\n` },
        ...manifestRoute(tag),
      });

      expect(error).toBeInstanceOf(UpgradeBinaryError);
      expect(urls.filter(url => !url.endsWith(BINARY))).toEqual([
        METADATA_URL,
        downloadUrl(tag, 'checksums.txt'),
        downloadUrl(tag, 'checksums.txt'),
      ]);
      expect(urls).toContain(downloadUrl(tag, BINARY));
      expect(urls.some(url => url.startsWith('https://api.github.com/'))).toBe(false);
      expect(JSON.parse(readFileSync(updateCheckFile, 'utf8'))).toMatchObject({
        latestVersion: '0.6.5',
      });
    }).pipe(Effect.provide(TestPlatform), Effect.ensuring(restoreStubsAndMocks));
  });

  it.effect.each([
    ['missing', {}],
    ['malformed', { [METADATA_URL]: { status: 200, body: '<!DOCTYPE html>' } }],
    [
      'without this platform',
      {
        [METADATA_URL]: { status: 200, body: '@composio/cli@0.6.5\n' },
        [downloadUrl('@composio/cli@0.6.5', 'checksums.txt')]: {
          status: 200,
          body: `${MISMATCHING_SHA256}  composio-linux-x64.zip\n`,
        },
      },
    ],
  ] as const)(
    'falls back to the authenticated releases API when the metadata release is %s',
    ([, routes]) => {
      vi.stubGlobal('Bun', { which: vi.fn(() => null) });

      return Effect.gen(function* () {
        const { error, github } = yield* upgradeWith(
          { ...routes, ...rateLimitedRoute(RELEASES_URL) },
          {},
          [['COMPOSIO_GITHUB_ACCESS_TOKEN', 'test-token']]
        );

        expect(github.requests.at(-1)).toEqual({
          url: RELEASES_URL,
          authorization: 'Bearer test-token',
        });
        expect(error.message).toContain('GitHub API rate limit exceeded');
      }).pipe(Effect.provide(TestPlatform), Effect.ensuring(restoreStubsAndMocks));
    }
  );

  it.effect('resolves the beta channel through the releases API only', () => {
    vi.stubGlobal('Bun', { which: vi.fn(() => null) });

    return Effect.gen(function* () {
      const { urls } = yield* upgradeWith(
        { [METADATA_URL]: { status: 200, body: '@composio/cli@0.6.5\n' } },
        { prerelease: true }
      );

      expect(urls).toEqual([RELEASES_URL]);
    }).pipe(Effect.provide(TestPlatform), Effect.ensuring(restoreStubsAndMocks));
  });

  it.effect('reads a requested tag from the release download path', () => {
    vi.stubGlobal('Bun', { which: vi.fn(() => null) });

    return Effect.gen(function* () {
      const tag = '@composio/cli@0.6.4';
      const { error, urls } = yield* upgradeWith(manifestRoute(tag), { tag });

      expect(error).toBeInstanceOf(UpgradeBinaryError);
      expect(urls).toContain(downloadUrl(tag, BINARY));
      expect(urls.some(url => url.startsWith('https://api.github.com/'))).toBe(false);
    }).pipe(Effect.provide(TestPlatform), Effect.ensuring(restoreStubsAndMocks));
  });

  it.effect('falls back to the authenticated release API for a tag without checksums.txt', () => {
    vi.stubGlobal('Bun', { which: vi.fn(() => null) });

    return Effect.gen(function* () {
      const tag = '@composio/cli@0.6.4';
      const tagUrl = `https://api.github.com/repos/ComposioHQ/composio/releases/tags/${encodeURIComponent(tag)}`;
      const { error, github } = yield* upgradeWith(rateLimitedRoute(tagUrl), { tag }, [
        ['COMPOSIO_GITHUB_ACCESS_TOKEN', 'test-token'],
      ]);

      expect(github.requests).toEqual([
        { url: downloadUrl(tag, 'checksums.txt'), authorization: undefined },
        { url: tagUrl, authorization: 'Bearer test-token' },
      ]);
      expect(error.message).toBe(
        'GitHub API rate limit exceeded while fetching release @composio/cli@0.6.4. Retry later.'
      );
    }).pipe(Effect.provide(TestPlatform), Effect.ensuring(restoreStubsAndMocks));
  });
});
