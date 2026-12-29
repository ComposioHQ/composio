import { setSystemTime, vi } from 'bun:test';
import { stubGlobal, stubValue } from 'test/__utils__/test-state';
import { afterAll, afterEach, beforeEach, describe, expect, it } from '@voila.dev/effect-bun-test';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  Clock,
  ConfigProvider,
  Deferred,
  Effect,
  Exit,
  Fiber,
  Layer,
  Option,
  Result,
  Schema,
} from 'effect';
import { CandidateChoice } from 'src/services/auto-update-candidate';
import * as TestClock from 'effect/testing/TestClock';
import { FetchHttpClient, HttpClient, HttpClientResponse } from 'effect/http';
import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import * as PlatformError from 'effect/PlatformError';
import * as BunFileSystem from '@effect/platform-bun/BunFileSystem';
import * as BunPath from '@effect/platform-bun/BunPath';
import * as BunServices from '@effect/platform-bun/BunServices';
import { startTestHttpServer } from 'test/__utils__/http-server';
import { getTerminalCapabilities, TerminalUI } from 'src/services/terminal-ui';
import {
  formatDownloadProgress,
  formatMegabytes,
  UpgradeBelowMinimumError,
  UpgradeBinary,
  UpgradeBinaryError,
  type UpgradeBinaryShape,
  FirstAutoUpdateRelease,
} from 'src/services/upgrade-binary';
import { UPDATE_POLICY_FILENAME, UPDATE_SKIP_FILENAME } from 'src/services/auto-update';
import { NodeOs } from 'src/services/node-os';
import {
  acquireInstallLock,
  INSTALL_LOCK_NAME,
  InstallLockHeld,
  InstallLockLost,
  installLockOwnerFile,
} from 'src/services/install-lock';
import { sweepInstall } from 'src/services/install-sweep';
import {
  collectExpectedRunCompanionAssetRelativePaths,
  RELEASE_MANIFEST_FILENAME,
  RUN_COMPANION_RELEASE_TAG_FILENAME,
} from 'src/services/run-companion-modules';
import { channelForVersion, ReleaseKeys, type PinnedKey } from 'src/services/release-signature';
import { ReleaseVerificationError, SigningFloor } from 'src/services/signed-release';
import {
  keyListText,
  makeTestKey,
  manifestText,
  stableIndexText,
  type ManifestFields,
  type TestSigningKey,
} from 'test/__utils__/release-signing';

/** What the upgrade warned in the current test. */
const uiWarnings: Array<string> = [];
beforeEach(() => {
  uiWarnings.length = 0;
});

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
      warn: message =>
        Effect.sync(() => {
          uiWarnings.push(message);
        }),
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

// Releases are resolved from the test server; a PATH install of composio must not be found.
beforeEach(() => {
  vi.spyOn(Bun, 'which').mockReturnValue(null);
});

const NodeOsTest = Layer.succeed(
  NodeOs,
  NodeOs.of({
    homedir: testHomedir,
    hostname: 'test-host',
    tmpdir: '/tmp',
    platform: 'darwin',
    arch: 'arm64',
  })
);

const TestPlatform = Layer.mergeAll(BunFileSystem.layer, BunPath.layer);

type UpgradeOptions = NonNullable<Parameters<UpgradeBinaryShape['upgrade']>[0]>;
type RequirementsOf<T> = T extends Effect.Effect<infer _A, infer _E, infer R> ? R : never;
type UpgradeRequirements =
  | RequirementsOf<ReturnType<UpgradeBinaryShape['upgrade']>>
  | RequirementsOf<ReturnType<UpgradeBinaryShape['autoUpdateCandidate']>>;

// Throwaway keys for this run; `rotatedStableKey` stands for the key a rotation brought in.
const [betaKey, stableKey, recoveryKey, rotatedStableKey] = await Promise.all([
  makeTestKey('beta'),
  makeTestKey('stable'),
  makeTestKey('recovery'),
  makeTestKey('stable'),
]);
const TEST_KEYS = [betaKey.pinned, stableKey.pinned, recoveryKey.pinned];

const makeUpgradeEffect = (
  configEntries: ReadonlyArray<[string, string]>,
  options?: UpgradeOptions,
  fileSystemLayer: Layer.Layer<FileSystem.FileSystem> = BunFileSystem.layer,
  nodeOsLayer: Layer.Layer<NodeOs> = NodeOsTest,
  httpClientLayer: Layer.Layer<HttpClient.HttpClient> = FetchHttpClient.layer,
  keysLayer: Layer.Layer<ReleaseKeys> = Layer.succeed(ReleaseKeys, TEST_KEYS)
) =>
  withUpgradeBinary(
    service => service.upgrade(options),
    configEntries,
    fileSystemLayer,
    nodeOsLayer,
    httpClientLayer,
    keysLayer
  );

/** Runs `use` against the real `UpgradeBinary` with the given layers. */
const withUpgradeBinary = <A, E>(
  use: (service: UpgradeBinaryShape) => Effect.Effect<A, E, UpgradeRequirements>,
  configEntries: ReadonlyArray<[string, string]>,
  fileSystemLayer: Layer.Layer<FileSystem.FileSystem>,
  nodeOsLayer: Layer.Layer<NodeOs>,
  httpClientLayer: Layer.Layer<HttpClient.HttpClient>,
  keysLayer: Layer.Layer<ReleaseKeys>
) =>
  Effect.gen(function* () {
    return yield* use(yield* UpgradeBinary);
  }).pipe(
    Effect.provide(UpgradeBinary.Default),
    Effect.provide(keysLayer),
    Effect.provide(httpClientLayer),
    Effect.provide(fileSystemLayer),
    Effect.provide(TerminalUINoop),
    Effect.provide(nodeOsLayer),
    Effect.provideService(
      ConfigProvider.ConfigProvider,
      ConfigProvider.fromEnv({ env: Object.fromEntries(configEntries) })
    ),
    // Only for its process spawner: the file system above stays the one the test chose.
    Effect.provide(BunServices.layer),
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
    Effect.map(FileSystem.FileSystem, fs =>
      FileSystem.FileSystem.of({
        ...fs,
        rename: (oldPath, newPath) =>
          newPath === failedTargetPath
            ? Effect.fail(
                PlatformError.systemError({
                  _tag: 'Busy',
                  module: 'FileSystem',
                  method: 'rename',
                  pathOrDescriptor: newPath,
                })
              )
            : fs.rename(oldPath, newPath),
      })
    )
  ).pipe(Layer.provide(BunFileSystem.layer));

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

/** Moves the test clock a second at a time, letting file and network work finish in between. */
const advanceSeconds = (seconds: number) =>
  Effect.forEach(
    Array.from({ length: seconds }),
    () =>
      TestClock.adjust('1 second').pipe(
        Effect.andThen(Effect.promise(() => new Promise(resolve => setTimeout(resolve, 5))))
      ),
    { discard: true }
  );

describe('UpgradeBinary', () => {
  describe.each([true, false])('Windows ARM64 archive available: %s', hasArm64Asset => {
    it.effect(
      `selects only the native Windows ARM64 upgrade archive (available: ${hasArm64Asset})`,
      () =>
        Effect.gen(function* () {
          const downloads: string[] = [];
          const apiBaseUrl = yield* startTestHttpServer((req, res) => {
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
        })
    );
  });

  it.effect('wraps non-2xx releases fetch failures with fetch context (no tag branch)', () =>
    Effect.gen(function* () {
      const apiBaseUrl = yield* startTestHttpServer((_req, res) => {
        res.writeHead(500, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ message: 'rate limited' }));
      });
      const error = yield* runUpgrade([['COMPOSIO_GITHUB_API_BASE_URL', apiBaseUrl]]);

      expect(error).toBeInstanceOf(UpgradeBinaryError);
      expect(error.message).toBe('Failed to fetch releases from GitHub');
      expect(String(error.cause)).toContain('HTTP 500');
    })
  );

  it.effect('wraps tagged release JSON parse failures with parse context (tag branch)', () =>
    Effect.gen(function* () {
      const apiBaseUrl = yield* startTestHttpServer((_req, res) => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end('not-json');
      });
      const error = yield* runUpgrade([
        ['COMPOSIO_GITHUB_API_BASE_URL', apiBaseUrl],
        ['COMPOSIO_GITHUB_TAG', 'v9.9.9'],
      ]);

      expect(error).toBeInstanceOf(UpgradeBinaryError);
      expect(error.message).toBe('Failed to parse GitHub release JSON response');
    })
  );

  it.effect('rejects structurally invalid tagged release JSON', () =>
    Effect.gen(function* () {
      const apiBaseUrl = yield* startTestHttpServer((_req, res) => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ tag_name: 42, assets: 'not-an-array' }));
      });
      const error = yield* runUpgrade([
        ['COMPOSIO_GITHUB_API_BASE_URL', apiBaseUrl],
        ['COMPOSIO_GITHUB_TAG', 'v9.9.9'],
      ]);

      expect(error).toBeInstanceOf(UpgradeBinaryError);
      expect(error.message).toBe('Failed to parse GitHub release JSON response');
    })
  );

  it.effect('URL-encodes slash-containing tags in tagged release request path', () => {
    let receivedPath: string | undefined;

    return Effect.gen(function* () {
      const apiBaseUrl = yield* startTestHttpServer((req, res) => {
        receivedPath = req.url;
        res.writeHead(500, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ message: 'forced failure' }));
      });
      const tag = '@composio/cli@0.1.24';
      const error = yield* runUpgrade([
        ['COMPOSIO_GITHUB_API_BASE_URL', apiBaseUrl],
        ['COMPOSIO_GITHUB_TAG', tag],
      ]);

      expect(error).toBeInstanceOf(UpgradeBinaryError);
      expect(receivedPath).toBe(
        `/repos/ComposioHQ/composio/releases/tags/${encodeURIComponent(tag)}`
      );
    });
  });

  it.effect('skips newer releases that do not contain a binary for the current platform', () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const installDir = yield* fs.makeTempDirectoryScoped({
        prefix: 'composio-upgrade-current-',
      });
      const fakeExecPath = path.join(installDir, 'composio');

      yield* fs.writeFileString(path.join(installDir, 'release-tag.txt'), '@composio/cli@0.2.14\n');
      stubValue(process, 'execPath', fakeExecPath);

      const apiBaseUrl = yield* startTestHttpServer((_req, res) => {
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
      const result = yield* runUpgradeSuccess([['COMPOSIO_GITHUB_API_BASE_URL', apiBaseUrl]]);

      expect(result).toBeUndefined();
    }).pipe(Effect.provide(TestPlatform))
  );

  it.effect('ignores prereleases when checking the stable channel', () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const installDir = yield* fs.makeTempDirectoryScoped({
        prefix: 'composio-upgrade-current-',
      });
      const fakeExecPath = path.join(installDir, 'composio');

      yield* fs.writeFileString(path.join(installDir, 'release-tag.txt'), '@composio/cli@0.2.17\n');
      stubValue(process, 'execPath', fakeExecPath);

      const apiBaseUrl = yield* startTestHttpServer((_req, res) => {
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
      const result = yield* runUpgradeSuccess([['COMPOSIO_GITHUB_API_BASE_URL', apiBaseUrl]]);

      expect(result).toBeUndefined();
    }).pipe(Effect.provide(TestPlatform))
  );

  it.effect('selects the latest prerelease when beta upgrades are requested', () =>
    Effect.gen(function* () {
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
      stubValue(process, 'execPath', fakeExecPath);

      const apiBaseUrl = yield* startTestHttpServer((_req, res) => {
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
      const error = yield* runUpgrade([['COMPOSIO_GITHUB_API_BASE_URL', apiBaseUrl]], {
        prerelease: true,
      });

      expect(error).toBeInstanceOf(UpgradeBinaryError);
      expect(error.message).toBe('Failed to download binary: composio-darwin-aarch64.zip');
      expect(String(error.cause)).toContain('beta-3.zip');
    }).pipe(Effect.provide(TestPlatform))
  );

  it.effect('replaces the binary during local-target upgrades', () =>
    Effect.gen(function* () {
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

      stubValue(process, 'execPath', fakeExecPath);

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
    }).pipe(Effect.provide(TestPlatform))
  );

  it.live('upgrades on Windows while an earlier set-aside executable is still locked', () =>
    Effect.gen(function* () {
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
      stubValue(process, 'execPath', fakeExecPath);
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

      yield* makeUpgradeEffect(
        [['DEBUG_OVERRIDE_UPGRADE_TARGET', sourceBinaryPath]],
        { tag: '@composio/cli@0.3.0' },
        lockedFileSystem,
        windowsOs
      );
      const setAside = (yield* fs.readDirectory(installDir)).filter(name =>
        name.startsWith('composio.exe.old-')
      );

      expect(yield* fs.readFileString(fakeExecPath)).toBe('new-binary');
      expect(yield* fs.readFileString(releaseTagPath)).toBe('@composio/cli@0.3.0\n');
      expect(
        yield* Effect.forEach(companions, name => fs.readFileString(path.join(installDir, name)))
      ).toEqual(companions.map(() => 'new-support'));
      expect(yield* fs.readFileString(backupPath)).toBe('locked-previous-binary');
      expect(
        yield* Effect.forEach(setAside, name => fs.readFileString(path.join(installDir, name)))
      ).toEqual(['old-binary']);
    }).pipe(Effect.provide(TestPlatform))
  );

  it.live('puts the Windows executable back when the upgrade died after setting it aside', () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const installDir = yield* fs.makeTempDirectoryScoped();
      const sourceDir = yield* fs.makeTempDirectoryScoped();
      const fakeExecPath = path.join(installDir, 'composio.exe');
      const sourceBinaryPath = path.join(sourceDir, 'composio.exe');
      const releaseTagPath = path.join(installDir, RUN_COMPANION_RELEASE_TAG_FILENAME);

      yield* fs.writeFileString(fakeExecPath, 'old-binary');
      yield* fs.writeFileString(sourceBinaryPath, 'new-binary');
      yield* fs.writeFileString(releaseTagPath, '@composio/cli@0.2.31\n');
      const companions = yield* collectExpectedRunCompanionAssetRelativePaths(sourceDir);

      yield* writeCompanionFiles(sourceDir, companions, 'new-support');
      yield* writeCompanionFiles(installDir, companions, 'old-support');
      stubValue(process, 'execPath', fakeExecPath);
      // The process dies between the two renames: the executable is aside, its successor not in.
      const diesAfterSettingAside = Layer.succeed(
        FileSystem.FileSystem,
        FileSystem.make({
          ...fs,
          rename: (from, to) =>
            from.includes('.composio-atomic-replace-') && to === fakeExecPath
              ? Effect.die('killed')
              : fs.rename(from, to),
        })
      );
      const windowsOs = Layer.succeed(
        NodeOs,
        NodeOs.of({ homedir: testHomedir, tmpdir: '/tmp', platform: 'win32', arch: 'x64' })
      );
      const exit = yield* makeUpgradeEffect(
        [['DEBUG_OVERRIDE_UPGRADE_TARGET', sourceBinaryPath]],
        { tag: '@composio/cli@0.3.0' },
        diesAfterSettingAside,
        windowsOs
      ).pipe(Effect.exit);

      expect(Exit.hasDies(exit)).toBe(true);
      expect(yield* fs.exists(fakeExecPath)).toBe(false);

      // The next writer to take the lock finishes what the dead one left.
      yield* Effect.scoped(acquireInstallLock(installDir));

      expect(yield* fs.readFileString(fakeExecPath)).toBe('old-binary');
      expect(yield* fs.readFileString(releaseTagPath)).toBe('@composio/cli@0.2.31\n');
      expect(
        yield* Effect.forEach(companions, name => fs.readFileString(path.join(installDir, name)))
      ).toEqual(companions.map(() => 'old-support'));
      expect(
        (yield* fs.readDirectory(installDir)).filter(
          name => name.startsWith('composio.exe.old') || name.startsWith('.composio-upgrade-')
        )
      ).toEqual([]);
    }).pipe(Effect.provide(TestPlatform))
  );

  it.effect('puts back companions and release metadata when replacing the binary fails', () =>
    Effect.gen(function* () {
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
      const companionRelativePaths =
        yield* collectExpectedRunCompanionAssetRelativePaths(sourceDir);

      yield* writeCompanionFiles(sourceDir, companionRelativePaths, 'new-support-file');
      const observedCompanionPath = path.join(installDir, companionRelativePaths[0]!);

      yield* fs.makeDirectory(path.dirname(observedCompanionPath), { recursive: true });
      yield* fs.writeFileString(observedCompanionPath, 'old-support-file');
      stubValue(process, 'execPath', fakeExecPath);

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
      expect(yield* fs.readFileString(observedCompanionPath)).toBe('old-support-file');
      expect(yield* fs.readFileString(releaseTagPath)).toBe('@composio/cli@0.2.31\n');
      // Companions that did not exist before are removed again.
      expect(
        yield* Effect.forEach(companionRelativePaths.slice(1), name =>
          fs.exists(path.join(installDir, name))
        )
      ).not.toContain(true);
    }).pipe(Effect.provide(TestPlatform))
  );

  it.effect('preflights every companion before changing installed files', () =>
    Effect.gen(function* () {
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

      stubValue(process, 'execPath', fakeExecPath);

      const error = yield* runUpgrade([['DEBUG_OVERRIDE_UPGRADE_TARGET', sourceBinaryPath]], {
        tag: '@composio/cli@0.3.0',
      });

      expect(error).toBeInstanceOf(UpgradeBinaryError);
      expect(error.message).toBe('Downloaded binary package is incomplete');
      expect(String(error.cause)).toContain(missingRelativePath);
      expect(yield* fs.readFileString(fakeExecPath)).toBe('old-binary');
      expect(yield* fs.readFileString(observedCompanionPath)).toBe('old-support-file');
      expect(yield* fs.readFileString(releaseTagPath)).toBe('@composio/cli@0.2.31\n');
    }).pipe(Effect.provide(TestPlatform))
  );

  it.effect('replaces the bundle target without replacing its entry-point symlink', () =>
    Effect.gen(function* () {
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

      stubValue(process, 'execPath', installedBinaryPath);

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
    }).pipe(Effect.provide(TestPlatform))
  );

  it.effect('uses the installed beta release tag when comparing beta updates', () =>
    Effect.gen(function* () {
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
      stubValue(process, 'execPath', fakeExecPath);

      const apiBaseUrl = yield* startTestHttpServer((_req, res) => {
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
      const error = yield* runUpgrade([['COMPOSIO_GITHUB_API_BASE_URL', apiBaseUrl]], {
        prerelease: true,
      });

      expect(error).toBeInstanceOf(UpgradeBinaryError);
      expect(error.message).toBe('Failed to download binary: composio-darwin-aarch64.zip');
      expect(String(error.cause)).toContain('beta-3.zip');
    }).pipe(Effect.provide(TestPlatform))
  );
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
      stubValue(process, 'execPath', execPath);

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

    /** Serves release 0.7.0; `signed` adds a manifest signed by the test stable key. */
    const serveRelease = (
      archives: ReadonlyArray<ServedArchive>,
      checksums?: string | number,
      signed = false
    ) =>
      Effect.gen(function* () {
        const downloads: Array<string> = [];
        const text = manifestText({
          version: '0.7.0',
          channel: 'stable',
          files: archives.map(({ name, data }) => [name, sha256(data), data.byteLength] as const),
        });
        const signature = yield* Effect.promise(() => stableKey.sign(text));
        const manifestFiles = signed
          ? new Map<string, string | Uint8Array>([
              ['cli-release-manifest.txt', text],
              ['cli-release-manifest.txt.sig', new Uint8Array(signature)],
            ])
          : new Map<string, string | Uint8Array>();
        const apiBaseUrl = yield* startTestHttpServer((req, res) => {
          const name = req.url?.slice('/download/'.length);
          const manifestFile = name === undefined ? undefined : manifestFiles.get(name);

          if (manifestFile !== undefined) {
            res.writeHead(200).end(manifestFile);
            return;
          }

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

          assets.push(
            ...[...manifestFiles.keys()].map(manifestName => ({
              name: manifestName,
              digest: undefined,
              browser_download_url: `${origin}/download/${manifestName}`,
            }))
          );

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
    ])('refuses to download an unverifiable archive $scenario', ({ checksums, digest }) =>
      Effect.gen(function* () {
        const install = yield* setUpInstalledCli('@composio/cli@0.6.0');
        const before = yield* snapshot(install);
        const release = yield* serveRelease([{ name: zipName, data: zip, digest }], checksums);
        const error = yield* runUpgrade(release.config, { tag: releaseTag });

        expect(error.message).toContain(`No valid SHA-256 checksum for ${zipName}`);
        expect(release.downloads).toEqual([]);
        expect(yield* snapshot(install)).toEqual(before);
      }).pipe(Effect.provide(TestPlatform))
    );

    it.effect('restores the previous update policy when the --pin swap fails', () =>
      Effect.gen(function* () {
        const install = yield* setUpInstalledCli('@composio/cli@0.6.0');
        const path = yield* Path.Path;
        const fs = yield* FileSystem.FileSystem;
        const release = yield* serveRelease([
          { name: zipName, data: zip, digest: `sha256:${sha256(zip)}` },
        ]);

        yield* fs.writeFileString(path.join(install.installDir, UPDATE_POLICY_FILENAME), 'auto\n');
        const error = yield* runUpgrade(
          release.config,
          { tag: releaseTag, pin: true },
          failRenameTo(path.join(install.installDir, 'composio'))
        );

        expect(error.message).toContain('Failed to replace binary');
        expect(yield* install.readInstalled(UPDATE_POLICY_FILENAME)).toBe('auto\n');
        expect(yield* install.readInstalled('composio')).toBe('old-binary');
      }).pipe(Effect.provide(TestPlatform))
    );

    it.effect('leaves the install unchanged when --pin cannot write the policy', () =>
      Effect.gen(function* () {
        const install = yield* setUpInstalledCli('@composio/cli@0.8.0');
        const release = yield* serveRelease([
          { name: zipName, data: zip, digest: `sha256:${sha256(zip)}` },
        ]);
        const before = yield* snapshot(install);
        const error = yield* runUpgrade(
          release.config,
          { tag: releaseTag, pin: true },
          failRenameTo(join(install.installDir, UPDATE_POLICY_FILENAME))
        );

        expect(error.message).toContain('Could not pin');
        expect(yield* snapshot(install)).toEqual(before);
      }).pipe(Effect.provide(TestPlatform))
    );

    it.effect('puts back the support files and tag when the executable swap fails', () =>
      Effect.gen(function* () {
        const install = yield* setUpInstalledCli('@composio/cli@0.6.0');
        const path = yield* Path.Path;
        const release = yield* serveRelease([
          { name: zipName, data: zip, digest: `sha256:${sha256(zip)}` },
        ]);
        const before = yield* snapshot(install);
        const error = yield* runUpgrade(
          release.config,
          { tag: releaseTag },
          failRenameTo(path.join(install.installDir, 'composio'))
        );

        expect(error.message).toContain('Failed to replace binary');
        expect(yield* snapshot(install)).toEqual(before);
      }).pipe(Effect.provide(TestPlatform))
    );

    it.effect('installs a ZIP with a GitHub asset digest and no checksums.txt', () =>
      Effect.gen(function* () {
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
      }).pipe(Effect.provide(TestPlatform))
    );

    const POLICIES = ['auto', 'pinned', 'off', undefined] as const;
    const SKIPS = [undefined, '0.6.5', '0.9.0'] as const;

    type Policy = (typeof POLICIES)[number];
    type Skip = string | undefined;
    const ACTIONS: ReadonlyArray<{
      readonly action: string;
      readonly installed: string;
      readonly options: UpgradeOptions;
      readonly policyAfter: (policy: Policy) => Policy;
      readonly skipAfter: (skip: Skip) => Skip;
    }> = [
      {
        action: 'composio upgrade',
        installed: releaseTag,
        options: {},
        policyAfter: policy => (policy === 'pinned' ? 'auto' : policy),
        skipAfter: () => undefined,
      },
      {
        action: 'composio upgrade <older>',
        installed: '@composio/cli@0.8.0',
        options: { tag: releaseTag },
        policyAfter: policy => policy,
        skipAfter: skip => (skip === '0.9.0' ? skip : '0.8.0'),
      },
      {
        action: 'composio upgrade <newer>',
        installed: '@composio/cli@0.6.0',
        options: { tag: releaseTag },
        policyAfter: policy => policy,
        skipAfter: skip => skip,
      },
      {
        action: 'composio upgrade <same>',
        installed: releaseTag,
        options: { tag: releaseTag },
        policyAfter: policy => policy,
        skipAfter: skip => skip,
      },
      {
        action: 'composio upgrade <older> --pin',
        installed: '@composio/cli@0.8.0',
        options: { tag: releaseTag, pin: true },
        policyAfter: () => 'pinned',
        skipAfter: skip => skip,
      },
      {
        action: 'composio upgrade --beta',
        installed: releaseTag,
        options: { prerelease: true },
        policyAfter: policy => policy,
        skipAfter: skip => skip,
      },
    ];
    const TRANSITIONS = ACTIONS.flatMap(action =>
      POLICIES.flatMap(policy => SKIPS.map(skip => ({ ...action, policy, skip })))
    );

    it.effect.each(TRANSITIONS)(
      '$action with policy $policy and skip $skip',
      ({ installed, options, policy, skip, policyAfter, skipAfter }) =>
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const path = yield* Path.Path;
          const install = yield* setUpInstalledCli(installed);
          const release = yield* serveRelease([
            { name: zipName, data: zip, digest: `sha256:${sha256(zip)}` },
          ]);
          // The newest stable is the one installed for a plain upgrade, and no beta is newer.
          const latest = yield* startTestHttpServer((_req, res) => {
            res.writeHead(200, { 'content-type': 'application/json' });
            res.end(
              JSON.stringify([
                {
                  tag_name: releaseTag,
                  assets: [{ name: zipName, browser_download_url: 'unused' }],
                },
                {
                  tag_name: '@composio/cli@0.7.0-beta.1',
                  prerelease: true,
                  assets: [{ name: zipName, browser_download_url: 'unused' }],
                },
              ])
            );
          });

          const read = (name: string) =>
            install.readInstalled(name).pipe(
              Effect.map(text => text.trim()),
              Effect.orElseSucceed(() => undefined)
            );

          if (policy !== undefined) {
            yield* fs.writeFileString(
              path.join(install.installDir, UPDATE_POLICY_FILENAME),
              `${policy}\n`
            );
          }

          if (skip !== undefined) {
            yield* fs.writeFileString(
              path.join(install.installDir, UPDATE_SKIP_FILENAME),
              `${skip}\n`
            );
          }

          yield* runUpgradeSuccess(
            options.tag === undefined ? [['COMPOSIO_GITHUB_API_BASE_URL', latest]] : release.config,
            options
          );

          expect({
            policy: yield* read(UPDATE_POLICY_FILENAME),
            skip: yield* read(UPDATE_SKIP_FILENAME),
          }).toEqual({ policy: policyAfter(policy), skip: skipAfter(skip) });
        }).pipe(Effect.provide(TestPlatform))
    );

    it.effect('going back records the skip before the swap, so a failed swap keeps it', () =>
      Effect.gen(function* () {
        const path = yield* Path.Path;
        const install = yield* setUpInstalledCli('@composio/cli@0.8.0');
        const release = yield* serveRelease([
          { name: zipName, data: zip, digest: `sha256:${sha256(zip)}` },
        ]);

        yield* runUpgrade(
          release.config,
          { tag: releaseTag },
          failRenameTo(path.join(install.installDir, 'composio'))
        );

        expect(yield* install.readInstalled(UPDATE_SKIP_FILENAME)).toBe('0.8.0\n');
        expect(yield* install.readInstalled('composio')).toBe('old-binary');
      }).pipe(Effect.provide(TestPlatform))
    );

    it.effect.each([
      { version: '0.6.0', warns: true },
      { version: '0.7.0', warns: false },
    ])(
      'installing $version below a first auto-updating 0.7.0 warns: $warns',
      ({ version, warns }) =>
        Effect.gen(function* () {
          const install = yield* setUpInstalledCli('@composio/cli@0.8.0');
          const tag = `@composio/cli@${version}`;
          const release = yield* serveRelease([
            { name: zipName, data: zip, digest: `sha256:${sha256(zip)}` },
          ]);

          yield* runUpgradeSuccess(release.config, { tag }).pipe(
            Effect.provideService(FirstAutoUpdateRelease, '0.7.0')
          );

          expect(uiWarnings.some(line => line.includes("won't update itself"))).toBe(warns);
          expect(yield* install.readInstalled('composio')).toBe('new-binary');
        }).pipe(Effect.provide(TestPlatform))
    );

    it.effect('leaves installed files unchanged when an unattended upgrade is refused', () =>
      Effect.gen(function* () {
        const install = yield* setUpInstalledCli('@composio/cli@0.6.0');
        const before = yield* snapshot(install);
        const release = yield* serveRelease(
          [{ name: zipName, data: zip, digest: `sha256:${sha256(zip)}` }],
          undefined,
          true
        );
        const error = yield* runUpgrade(release.config, {
          tag: releaseTag,
          unattended: {
            probe: candidate =>
              Effect.fail(new UpgradeBinaryError({ message: `refused ${candidate.releaseTag}` })),
            stillWanted: Effect.succeed(true),
          },
        });

        expect(error.message).toBe(`refused ${releaseTag}`);
        expect(yield* snapshot(install)).toEqual(before);
      }).pipe(Effect.provide(TestPlatform))
    );

    describe('under the install lock', () => {
      const unattended = (stillWanted: Effect.Effect<boolean> = Effect.succeed(true)) => ({
        probe: () => Effect.void,
        stillWanted,
      });

      const currentOwnerPath = (installDir: string) => {
        const directory = join(installDir, INSTALL_LOCK_NAME);
        const owners = readdirSync(directory).filter(name => name.startsWith('owner-'));

        expect(owners).toHaveLength(1);
        return join(directory, owners[0]);
      };

      const writeOtherOwner = (installDir: string) =>
        writeFileSync(
          join(installDir, INSTALL_LOCK_NAME, installLockOwnerFile('theirs')),
          'token theirs\npid 4242\nhost elsewhere\n'
        );

      /** Another process holds the lock, as if it started a moment ago. */
      const holdLock = (installDir: string) =>
        Effect.sync(() => {
          mkdirSync(join(installDir, INSTALL_LOCK_NAME));
          writeOtherOwner(installDir);
        });

      /** Simulate a replacement of the current writer's lock outside the normal protocol. */
      const takeLockOver = (installDir: string) =>
        Effect.sync(() => {
          rmSync(currentOwnerPath(installDir));
          writeOtherOwner(installDir);
        });

      it.live('gives up at once on a live lock when unattended', () =>
        Effect.gen(function* () {
          const install = yield* setUpInstalledCli('@composio/cli@0.6.0');
          const release = yield* serveRelease(
            [{ name: zipName, data: zip, digest: `sha256:${sha256(zip)}` }],
            undefined,
            true
          );

          yield* holdLock(install.installDir);
          const before = yield* snapshot(install);
          const startedAt = yield* Clock.currentTimeMillis;
          const error = yield* runUpgrade(release.config, {
            tag: releaseTag,
            unattended: unattended(),
          });

          expect(error).toBeInstanceOf(InstallLockHeld);
          expect((yield* Clock.currentTimeMillis) - startedAt).toBeLessThan(5_000);
          expect(yield* snapshot(install)).toEqual(before);
        }).pipe(Effect.provide(TestPlatform))
      );

      it.live('renames nothing once another writer took the lock over', () =>
        Effect.gen(function* () {
          const install = yield* setUpInstalledCli('@composio/cli@0.6.0');
          const release = yield* serveRelease(
            [{ name: zipName, data: zip, digest: `sha256:${sha256(zip)}` }],
            undefined,
            true
          );
          const before = yield* snapshot(install);
          const error = yield* runUpgrade(release.config, {
            tag: releaseTag,
            unattended: unattended(Effect.as(takeLockOver(install.installDir), true)),
          });

          expect(error).toBeInstanceOf(InstallLockLost);
          expect(
            (yield* snapshot(install)).filter(([file]) => !file?.startsWith(INSTALL_LOCK_NAME))
          ).toEqual(before);
        }).pipe(Effect.provide(TestPlatform))
      );

      it.live('renames nothing more once the lock is taken while the executable is staged', () =>
        Effect.gen(function* () {
          const install = yield* setUpInstalledCli('@composio/cli@0.6.0');
          const release = yield* serveRelease([
            { name: zipName, data: zip, digest: `sha256:${sha256(zip)}` },
          ]);
          // Copying the executable into its staging folder is where the holder sleeps.
          const stealWhileStaging = Layer.effect(
            FileSystem.FileSystem,
            Effect.map(FileSystem.FileSystem, fs =>
              FileSystem.FileSystem.of({
                ...fs,
                copyFile: (from, to) =>
                  fs
                    .copyFile(from, to)
                    .pipe(
                      Effect.tap(() =>
                        to.includes('.composio-atomic-replace-') && to.endsWith(`${'/'}composio`)
                          ? takeLockOver(install.installDir)
                          : Effect.void
                      )
                    ),
              })
            )
          ).pipe(Layer.provide(BunFileSystem.layer));
          const error = yield* runUpgrade(release.config, { tag: releaseTag }, stealWhileStaging);

          expect(error).toBeInstanceOf(InstallLockLost);
          expect(yield* install.readInstalled('composio')).toBe('old-binary');
        }).pipe(Effect.provide(TestPlatform))
      );

      it.live('stops at the next rename without rolling back when the lock is taken mid-swap', () =>
        Effect.gen(function* () {
          const install = yield* setUpInstalledCli('@composio/cli@0.6.0');
          const release = yield* serveRelease([
            { name: zipName, data: zip, digest: `sha256:${sha256(zip)}` },
          ]);
          const swapped: Array<string> = [];
          // The first file renamed into the install is a companion; the holder sleeps after it.
          const stealAfterFirstSwap = Layer.effect(
            FileSystem.FileSystem,
            Effect.map(FileSystem.FileSystem, fs =>
              FileSystem.FileSystem.of({
                ...fs,
                rename: (oldPath, newPath) =>
                  fs.rename(oldPath, newPath).pipe(
                    Effect.tap(() =>
                      newPath.startsWith(install.installDir) &&
                      !newPath.includes(INSTALL_LOCK_NAME) &&
                      swapped.length === 0
                        ? Effect.andThen(
                            Effect.sync(() => swapped.push(newPath)),
                            takeLockOver(install.installDir)
                          )
                        : Effect.void
                    )
                  ),
              })
            )
          ).pipe(Layer.provide(BunFileSystem.layer));
          const error = yield* runUpgrade(release.config, { tag: releaseTag }, stealAfterFirstSwap);

          expect(error).toBeInstanceOf(InstallLockLost);
          expect(swapped).toHaveLength(1);
          expect(swapped[0]).not.toBe(join(install.installDir, 'composio'));
          expect(yield* install.readInstalled('composio')).toBe('old-binary');
          expect(yield* install.readInstalled(RUN_COMPANION_RELEASE_TAG_FILENAME)).toBe(
            '@composio/cli@0.6.0\n'
          );
          expect(readFileSync(swapped[0] ?? '', 'utf8')).not.toBe('old-support');
        }).pipe(Effect.provide(TestPlatform))
      );

      /** Run once after a matching file is renamed into the install. */
      const afterFirstSwap = (
        installDir: string,
        afterFirst: (target: string) => Effect.Effect<void>,
        filename?: string
      ) =>
        Layer.effect(
          FileSystem.FileSystem,
          Effect.map(FileSystem.FileSystem, fs => {
            let first = true;

            return FileSystem.FileSystem.of({
              ...fs,
              rename: (oldPath, newPath) =>
                fs.rename(oldPath, newPath).pipe(
                  Effect.tap(() => {
                    if (!first || !newPath.startsWith(installDir)) return Effect.void;

                    if (newPath.includes(INSTALL_LOCK_NAME)) return Effect.void;

                    if (newPath.includes('.composio-upgrade-')) return Effect.void;

                    if (filename !== undefined && newPath !== join(installDir, filename)) {
                      return Effect.void;
                    }

                    first = false;
                    return afterFirst(newPath);
                  })
                ),
            });
          })
        ).pipe(Layer.provide(BunFileSystem.layer));

      it.live(
        'leaves legacy sidecars alone if the lock changes after publishing the executable',
        () =>
          Effect.gen(function* () {
            const install = yield* setUpInstalledCli('@composio/cli@0.6.0');
            const release = yield* serveRelease([
              { name: zipName, data: zip, digest: `sha256:${sha256(zip)}` },
            ]);
            const legacy = join(install.installDir, 'local-tools-binaries');

            mkdirSync(legacy);
            writeFileSync(join(legacy, 'tool'), 'keep');
            const error = yield* runUpgrade(
              release.config,
              { tag: releaseTag },
              afterFirstSwap(install.installDir, () => takeLockOver(install.installDir), 'composio')
            );

            expect(error).toBeInstanceOf(InstallLockLost);
            expect(yield* install.readInstalled('composio')).toBe('new-binary');
            expect(readFileSync(join(legacy, 'tool'), 'utf8')).toBe('keep');
          }).pipe(Effect.provide(TestPlatform))
      );

      it.live('restores an unfinished --pin swap before sweeping after the writer exits', () =>
        Effect.gen(function* () {
          const install = yield* setUpInstalledCli('@composio/cli@0.6.0');
          const release = yield* serveRelease([
            { name: zipName, data: zip, digest: `sha256:${sha256(zip)}` },
          ]);

          writeFileSync(join(install.installDir, UPDATE_POLICY_FILENAME), 'auto\n');
          const before = yield* snapshot(install);
          const sweepOnlyHolder = Effect.gen(function* () {
            const lock = yield* acquireInstallLock(install.installDir);

            yield* sweepInstall(lock, join(testHomedir, '.composio'));
          }).pipe(Effect.scoped, Effect.provide(TestPlatform), Effect.provide(NodeOsTest));

          const recoverThenSweep = (target: string) =>
            Effect.gen(function* () {
              const ago = new Date((yield* Clock.currentTimeMillis) - 3 * 60_000);
              const owner = currentOwnerPath(install.installDir);

              writeFileSync(
                owner,
                readFileSync(owner, 'utf8').replace(/^pid \d+$/m, 'pid 2147483647')
              );
              utimesSync(owner, ago, ago);
              expect(readFileSync(target, 'utf8')).toBe('pinned\n');
              yield* sweepOnlyHolder;
            }).pipe(Effect.orDie);

          const error = yield* runUpgrade(
            release.config,
            { tag: releaseTag, pin: true },
            afterFirstSwap(install.installDir, recoverThenSweep, UPDATE_POLICY_FILENAME)
          );

          expect(error).toBeInstanceOf(InstallLockLost);
          expect(yield* snapshot(install)).toEqual(before);
        }).pipe(Effect.provide(TestPlatform))
      );

      it.live('an interruption during the swap waits for it to finish', () =>
        Effect.gen(function* () {
          const install = yield* setUpInstalledCli('@composio/cli@0.6.0');
          const release = yield* serveRelease([
            { name: zipName, data: zip, digest: `sha256:${sha256(zip)}` },
          ]);
          const swapping = yield* Deferred.make<void>();
          const fiber = yield* Effect.forkChild(
            runUpgradeSuccess(
              release.config,
              { tag: releaseTag },
              afterFirstSwap(install.installDir, () =>
                Effect.andThen(Deferred.succeed(swapping, undefined), Effect.sleep('100 millis'))
              )
            )
          );

          yield* Deferred.await(swapping);
          yield* Fiber.interrupt(fiber);

          expect(yield* install.readInstalled('composio')).toBe('new-binary');
          expect(yield* install.readInstalled(RUN_COMPANION_RELEASE_TAG_FILENAME)).toBe(
            `${releaseTag}\n`
          );
          expect(
            (yield* install.installedFiles).filter(name => name.startsWith('.composio-upgrade-'))
          ).toEqual([]);
        }).pipe(Effect.provide(TestPlatform))
      );

      it.live('an interruption during a --pin swap still records the pin', () =>
        Effect.gen(function* () {
          const install = yield* setUpInstalledCli('@composio/cli@0.8.0');
          const release = yield* serveRelease([
            { name: zipName, data: zip, digest: `sha256:${sha256(zip)}` },
          ]);
          const swapping = yield* Deferred.make<void>();
          const fiber = yield* Effect.forkChild(
            runUpgradeSuccess(
              release.config,
              { tag: releaseTag, pin: true },
              afterFirstSwap(install.installDir, () =>
                Effect.andThen(Deferred.succeed(swapping, undefined), Effect.sleep('100 millis'))
              )
            )
          );

          yield* Deferred.await(swapping);
          yield* Fiber.interrupt(fiber);

          expect(yield* install.readInstalled('composio')).toBe('new-binary');
          expect(yield* install.readInstalled(UPDATE_POLICY_FILENAME)).toBe('pinned\n');
        }).pipe(Effect.provide(TestPlatform))
      );

      it.live('records --pin under the swap lock before publishing the executable', () =>
        Effect.gen(function* () {
          const install = yield* setUpInstalledCli('@composio/cli@0.8.0');
          const release = yield* serveRelease([
            { name: zipName, data: zip, digest: `sha256:${sha256(zip)}` },
          ]);
          const policyPath = join(install.installDir, UPDATE_POLICY_FILENAME);
          const execPath = join(install.installDir, 'composio');

          writeFileSync(policyPath, 'auto\n');
          const holders = new Map<string, string>();
          const recordHolder = Layer.effect(
            FileSystem.FileSystem,
            Effect.map(FileSystem.FileSystem, fs =>
              FileSystem.FileSystem.of({
                ...fs,
                rename: (oldPath, newPath) =>
                  Effect.andThen(
                    Effect.sync(() => {
                      if (newPath !== policyPath && newPath !== execPath) return;

                      if (newPath === execPath)
                        expect(readFileSync(policyPath, 'utf8')).toBe('pinned\n');

                      holders.set(
                        newPath,
                        readFileSync(currentOwnerPath(install.installDir), 'utf8')
                      );
                    }),
                    fs.rename(oldPath, newPath)
                  ),
              })
            )
          ).pipe(Layer.provide(BunFileSystem.layer));

          yield* runUpgradeSuccess(release.config, { tag: releaseTag, pin: true }, recordHolder);

          expect(yield* install.readInstalled(UPDATE_POLICY_FILENAME)).toBe('pinned\n');
          expect(holders.get(policyPath)).toEqual(expect.stringContaining('token '));
          expect(holders.get(policyPath)).toBe(holders.get(execPath));
        }).pipe(Effect.provide(TestPlatform))
      );

      it.live('a plain upgrade resumes automatic updates under the lock the swap holds', () =>
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const install = yield* setUpInstalledCli('@composio/cli@0.6.0');
          const policyPath = join(install.installDir, UPDATE_POLICY_FILENAME);
          const skipPath = join(install.installDir, UPDATE_SKIP_FILENAME);
          const execPath = join(install.installDir, 'composio');
          const latest = yield* startTestHttpServer((req, res) => {
            if (req.url === `/download/${zipName}`) {
              res.writeHead(200).end(zip);
              return;
            }

            res.writeHead(200, { 'content-type': 'application/json' });
            res.end(
              JSON.stringify([
                {
                  tag_name: releaseTag,
                  assets: [
                    {
                      name: zipName,
                      digest: `sha256:${sha256(zip)}`,
                      browser_download_url: `http://${req.headers.host}/download/${zipName}`,
                    },
                  ],
                },
              ])
            );
          });
          const holders = new Map<string, string>();

          const recordHolder = (target: string) =>
            Effect.sync(() => {
              if (target !== policyPath && target !== skipPath && target !== execPath) return;

              holders.set(target, readFileSync(currentOwnerPath(install.installDir), 'utf8'));
            });

          const recordingFs = Layer.effect(
            FileSystem.FileSystem,
            Effect.map(FileSystem.FileSystem, inner =>
              FileSystem.FileSystem.of({
                ...inner,
                rename: (oldPath, newPath) =>
                  Effect.andThen(recordHolder(newPath), inner.rename(oldPath, newPath)),
                remove: (target, options) =>
                  Effect.andThen(recordHolder(target), inner.remove(target, options)),
              })
            )
          ).pipe(Layer.provide(BunFileSystem.layer));

          yield* fs.writeFileString(policyPath, 'pinned\n');
          yield* fs.writeFileString(skipPath, '0.6.5\n');
          yield* runUpgradeSuccess([['COMPOSIO_GITHUB_API_BASE_URL', latest]], {}, recordingFs);

          expect(yield* install.readInstalled('composio')).toBe('new-binary');
          expect(yield* install.readInstalled(UPDATE_POLICY_FILENAME)).toBe('auto\n');
          expect(yield* fs.exists(skipPath)).toBe(false);
          expect(holders.get(execPath)).toEqual(expect.stringContaining('token '));
          expect(holders.get(policyPath)).toBe(holders.get(execPath));
          expect(holders.get(skipPath)).toBe(holders.get(execPath));
        }).pipe(Effect.provide(TestPlatform))
      );

      it.live.each([
        { executable: '0.6.0', swaps: true },
        { executable: '0.7.0', swaps: false },
      ])(
        'with the tag already at the target and an executable reporting $executable, swaps: $swaps',
        ({ executable, swaps }) =>
          Effect.gen(function* () {
            // A swap that stopped between the tag and the executable leaves this tag behind.
            const install = yield* setUpInstalledCli(releaseTag);
            const release = yield* serveRelease(
              [{ name: zipName, data: zip, digest: `sha256:${sha256(zip)}` }],
              undefined,
              true
            );
            const execPath = join(install.installDir, 'composio');

            writeFileSync(execPath, `#!/bin/sh\necho ${executable}\n`);
            chmodSync(execPath, 0o755);
            const result = yield* runUpgradeSuccess(release.config, {
              tag: releaseTag,
              unattended: unattended(),
            });

            expect(result).toBe(swaps ? releaseTag : undefined);
            expect((yield* install.readInstalled('composio')) === 'new-binary').toBe(swaps);
          }).pipe(Effect.provide(TestPlatform))
      );

      it.effect('makes composio upgrade wait for a live lock, then fail naming it', () =>
        Effect.gen(function* () {
          const install = yield* setUpInstalledCli('@composio/cli@0.6.0');
          const release = yield* serveRelease([
            { name: zipName, data: zip, digest: `sha256:${sha256(zip)}` },
          ]);

          yield* holdLock(install.installDir);
          const before = yield* snapshot(install);
          const fiber = yield* Effect.forkChild(runUpgrade(release.config, { tag: releaseTag }));

          yield* advanceSeconds(60);
          expect(fiber.pollUnsafe()).toBeUndefined();
          yield* advanceSeconds(75);
          const error = yield* Fiber.join(fiber);

          expect(error).toBeInstanceOf(InstallLockHeld);
          expect(error.message).toContain('Another Composio CLI update (process 4242 on elsewhere');
          expect(yield* snapshot(install)).toEqual(before);
        }).pipe(Effect.provide(TestPlatform))
      );
    });

    it.effect('leaves installed files unchanged when the manifest checksum mismatches', () =>
      Effect.gen(function* () {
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
      }).pipe(Effect.provide(TestPlatform))
    );

    it.effect(
      'leaves installed files unchanged when a checksummed tar.xz has a rejected path',
      () =>
        Effect.gen(function* () {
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
        }).pipe(Effect.provide(TestPlatform))
    );
  });

  it.effect('leaves companions the archive does not list in place when it downgrades', () =>
    Effect.gen(function* () {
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
    }).pipe(Effect.provide(TestPlatform))
  );

  it.effect('refuses an archive whose minimum version is above the running one', () =>
    Effect.gen(function* () {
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
    }).pipe(Effect.provide(TestPlatform))
  );

  it.effect('does not check the minimum version from a source build with no release tag', () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const install = yield* setUpLocalUpgrade('@composio/cli@0.4.0', RUN_HELPERS_ONLY);

      yield* fs.remove(path.join(install.installDir, RUN_COMPANION_RELEASE_TAG_FILENAME));
      yield* install.writeSourceManifest(manifestJson({ minimumUpgradeFrom: '99.0.0' }));

      yield* runUpgradeSuccess(install.upgradeConfig);

      expect(yield* install.readInstalled('composio')).toBe('new-binary');
    }).pipe(Effect.provide(TestPlatform))
  );

  it.effect('fails without touching the install when a listed companion is missing', () =>
    Effect.gen(function* () {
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
    }).pipe(Effect.provide(TestPlatform))
  );

  it.effect.each([
    { problem: 'a path that leaves the package', fields: { companions: ['../x'] } },
    { problem: 'an absolute path', fields: { companions: ['/etc/passwd'] } },
    { problem: 'an unknown schema version', fields: { schemaVersion: 2 } },
    { problem: 'a minimum that is not a version', fields: { minimumUpgradeFrom: 'latest' } },
    { problem: 'no companions', fields: { companions: [] } },
  ])('fails without touching the install when the manifest has $problem', ({ fields }) =>
    Effect.gen(function* () {
      const install = yield* setUpLocalUpgrade('@composio/cli@0.5.0', LIVE_COMPANIONS);

      yield* install.writeSourceManifest(manifestJson(fields));

      const error = yield* runUpgrade(install.upgradeConfig, { tag: '@composio/cli@0.6.0' });

      expect(error).toBeInstanceOf(UpgradeBinaryError);
      expect(error.message).toContain('Downloaded binary package is invalid');
      expect(yield* install.installedFiles).toEqual(UNCHANGED_INSTALL);
      expect(yield* install.readInstalled('composio')).toBe('old-binary');
    }).pipe(Effect.provide(TestPlatform))
  );

  it.effect('removes the installed manifest when the archive has none', () =>
    Effect.gen(function* () {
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
    }).pipe(Effect.provide(TestPlatform))
  );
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
      stubValue(process, 'execPath', path.join(installDir, 'composio'));

      const apiBaseUrl = yield* startTestHttpServer((req, res) => {
        res.writeHead(200, { 'content-type': 'application/json' });
        const taggedPrefix = '/repos/ComposioHQ/composio/releases/tags/';

        res.end(
          JSON.stringify(
            req.url?.startsWith(taggedPrefix)
              ? release(decodeURIComponent(req.url.slice(taggedPrefix.length)).split('@').at(-1)!)
              : [release('0.5.1-beta.1'), release('0.5.0'), release('0.4.5'), release('0.4.2')]
          )
        );
      });
      const config: Array<[string, string]> = [['COMPOSIO_GITHUB_API_BASE_URL', apiBaseUrl]];

      return config;
    });

  it.effect('records the live-resolved latest stable release', () => {
    // Only Date is faked: the upgrade awaits a real local HTTP server.
    setSystemTime(new Date('2026-10-21T16:20:00.000Z'));

    return Effect.gen(function* () {
      writeStaleState();
      const config = yield* setUpReleases('@composio/cli@0.5.0');
      const result = yield* runUpgradeSuccess(config);

      expect(result).toBeUndefined();
      expect(readCachedState()).toEqual({
        lastChecked: '2026-10-21T16:20:00.000Z',
        latestVersion: '0.5.0',
      });
    }).pipe(Effect.provide(TestPlatform));
  });

  it.effect.each([
    { target: 'a version argument', options: { tag: '@composio/cli@0.4.2' }, env: [] },
    {
      target: 'COMPOSIO_GITHUB_TAG',
      options: {},
      env: [['COMPOSIO_GITHUB_TAG', '@composio/cli@0.4.2']] as Array<[string, string]>,
    },
    { target: '--beta', options: { prerelease: true }, env: [] },
  ])('leaves the cache alone when $target picks the target', ({ options, env }) =>
    Effect.gen(function* () {
      writeStaleState();
      const config = yield* setUpReleases('@composio/cli@0.4.0');
      // The download is unreachable, so only the release lookup could have touched the cache.
      const exit = yield* Effect.exit(makeUpgradeEffect([...config, ...env], options));

      expect(Exit.isFailure(exit)).toBe(true);
      expect(readCachedState()).toEqual(staleState);
    }).pipe(Effect.provide(TestPlatform))
  );

  it.effect('still upgrades when the cache cannot be written', () =>
    Effect.gen(function* () {
      // A file where the cache directory should be makes every cache write fail.
      writeFileSync(updateCheckDir, 'not a directory');
      const config = yield* setUpReleases('@composio/cli@0.5.0');
      const result = yield* runUpgradeSuccess(config);

      expect(result).toBeUndefined();
      expect(readFileSync(updateCheckDir, 'utf8')).toBe('not a directory');
    }).pipe(Effect.provide(TestPlatform))
  );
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
  const INDEX_URL =
    'https://raw.githubusercontent.com/ComposioHQ/composio/cli-release-metadata/stable-index.txt';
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
    stubValue(process, 'execPath', path.join(installDir, 'composio'));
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

  it.effect('resolves the latest stable release from the metadata and download path', () =>
    Effect.gen(function* () {
      const tag = '@composio/cli@0.6.5';
      const { error, urls } = yield* upgradeWith({
        [METADATA_URL]: { status: 200, body: `${tag}\n` },
        ...manifestRoute(tag),
      });

      expect(error).toBeInstanceOf(UpgradeBinaryError);
      expect(urls.filter(url => !url.endsWith(BINARY))).toEqual([
        INDEX_URL,
        METADATA_URL,
        downloadUrl(tag, 'checksums.txt'),
        downloadUrl(tag, 'cli-release-manifest.txt'),
        downloadUrl(tag, 'checksums.txt'),
      ]);
      expect(urls).toContain(downloadUrl(tag, BINARY));
      expect(urls.some(url => url.startsWith('https://api.github.com/'))).toBe(false);
      expect(JSON.parse(readFileSync(updateCheckFile, 'utf8'))).toMatchObject({
        latestVersion: '0.6.5',
      });
    }).pipe(Effect.provide(TestPlatform))
  );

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
    ([, routes]) =>
      Effect.gen(function* () {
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
      }).pipe(Effect.provide(TestPlatform))
  );

  it.effect('resolves the beta channel through the releases API only', () =>
    Effect.gen(function* () {
      const { urls } = yield* upgradeWith(
        { [METADATA_URL]: { status: 200, body: '@composio/cli@0.6.5\n' } },
        { prerelease: true }
      );

      expect(urls).toEqual([RELEASES_URL]);
    }).pipe(Effect.provide(TestPlatform))
  );

  it.effect('reads a requested tag from the release download path', () =>
    Effect.gen(function* () {
      const tag = '@composio/cli@0.6.4';
      const { error, urls } = yield* upgradeWith(manifestRoute(tag), { tag });

      expect(error).toBeInstanceOf(UpgradeBinaryError);
      expect(urls).toContain(downloadUrl(tag, BINARY));
      expect(urls.some(url => url.startsWith('https://api.github.com/'))).toBe(false);
    }).pipe(Effect.provide(TestPlatform))
  );

  it.effect('falls back to the authenticated release API for a tag without checksums.txt', () =>
    Effect.gen(function* () {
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
    }).pipe(Effect.provide(TestPlatform))
  );
});

describe('UpgradeBinary signed releases', () => {
  const BINARY = 'composio-darwin-aarch64.zip';
  const METADATA = 'https://raw.githubusercontent.com/ComposioHQ/composio/cli-release-metadata/';
  const INDEX_URL = `${METADATA}stable-index.txt`;
  const KEY_LIST_URL = `${METADATA}release-keys.txt`;
  const LATEST_URL = `${METADATA}latest.txt`;
  const RELEASES_URL = 'https://api.github.com/repos/ComposioHQ/composio/releases?per_page=100';
  const MANIFEST = 'cli-release-manifest.txt';
  const zip = new Uint8Array(
    readFileSync(new URL('../../__fixtures__/upgrade.zip', import.meta.url))
  );
  const zipSha256 = createHash('sha256').update(zip).digest('hex');
  const PINNED = [betaKey.pinned, stableKey.pinned, recoveryKey.pinned];

  type Body = string | Uint8Array<ArrayBuffer> | (() => ReadableStream<Uint8Array<ArrayBuffer>>);
  type Routes = Record<string, { readonly status: number; readonly body: Body }>;

  /** `update-state.json`: the sequences it records, and any other field beside them. */
  const UpdateStateJson = Schema.fromJsonString(
    Schema.StructWithRest(
      Schema.Struct({ indexSequence: Schema.Number, keyListSequence: Schema.Number }),
      [Schema.Record(Schema.String, Schema.Unknown)]
    )
  );

  const tagOf = (version: string) => `@composio/cli@${version}`;

  const downloadUrl = (version: string, asset: string) =>
    `https://github.com/ComposioHQ/composio/releases/download/${encodeURIComponent(tagOf(version))}/${asset}`;

  /** A release on the download path whose checksums.txt names `checksum` for the ZIP. */
  const release = (version: string, checksum = '0'.repeat(64), body: Body = zip) =>
    ({
      [downloadUrl(version, 'checksums.txt')]: { status: 200, body: `${checksum}  ${BINARY}\n` },
      [downloadUrl(version, BINARY)]: { status: 200, body },
    }) satisfies Routes;

  const signed = (url: string, text: string, key: TestSigningKey) =>
    Effect.promise(async (): Promise<Routes> => ({
      [url]: { status: 200, body: text },
      [`${url}.sig`]: { status: 200, body: new Uint8Array(await key.sign(text)) },
    }));

  const manifest = (version: string, key: TestSigningKey, fields: Partial<ManifestFields> = {}) =>
    signed(
      downloadUrl(version, MANIFEST),
      manifestText({
        version,
        channel: channelForVersion(version),
        files: [[BINARY, zipSha256, zip.byteLength]],
        ...fields,
      }),
      key
    );

  const index = (sequence: number, releases: ReadonlyArray<string>, key: TestSigningKey) =>
    signed(INDEX_URL, stableIndexText(sequence, releases), key);

  const bodyOf = (body: Body) => (typeof body === 'function' ? body() : body);

  interface AgainstOptions {
    readonly options?: UpgradeOptions;
    readonly keys?: ReadonlyArray<PinnedKey>;
    readonly floor?: string;
    readonly state?: Record<string, unknown>;
  }

  /** Installs composio 0.6.0 and runs `composio upgrade` against `routes`. */
  const upgradeAgainst = (routes: Routes, against: AgainstOptions = {}) =>
    against06(routes, service => service.upgrade(against.options ?? {}), against);

  /** Installs composio 0.6.0 and runs `use` against `routes`. */
  const against06 = <A, E>(
    routes: Routes,
    use: (service: UpgradeBinaryShape) => Effect.Effect<A, E, UpgradeRequirements>,
    { keys = PINNED, floor, state }: AgainstOptions = {}
  ) =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const installDir = yield* fs.makeTempDirectoryScoped({ prefix: 'composio-signed-upgrade-' });
      const execPath = path.join(installDir, 'composio');

      yield* fs.writeFileString(execPath, 'old-binary');
      yield* fs.writeFileString(path.join(installDir, 'release-tag.txt'), '@composio/cli@0.6.0\n');

      if (state) {
        yield* fs.writeFileString(
          path.join(installDir, 'update-state.json'),
          JSON.stringify(state)
        );
      }

      stubValue(process, 'execPath', execPath);

      const requests: Array<string> = [];
      const github = Layer.succeed(
        HttpClient.HttpClient,
        HttpClient.make(request =>
          Effect.sync(() => {
            requests.push(request.url);
            const route = routes[request.url] ?? { status: 404, body: 'Not Found' };

            return HttpClientResponse.fromWeb(
              request,
              new Response(bodyOf(route.body), { status: route.status })
            );
          })
        )
      );
      const result = yield* withUpgradeBinary(
        use,
        [],
        BunFileSystem.layer,
        NodeOsTest,
        github,
        Layer.succeed(ReleaseKeys, keys)
      ).pipe(Effect.provideService(SigningFloor, floor), Effect.result);

      const read = (name: string) => fs.readFileString(path.join(installDir, name));

      const updateState = read('update-state.json').pipe(
        Effect.flatMap(Schema.decodeUnknownEffect(UpdateStateJson)),
        Effect.orElseSucceed(() => undefined)
      );

      return { result, requests, read, updateState };
    }).pipe(Effect.provide(TestPlatform));

  const failureOf = <A, E>(result: Result.Result<A, E>) => Result.getOrThrow(Result.flip(result));

  it.effect('installs the index head, trusting its manifest over checksums.txt', () =>
    Effect.gen(function* () {
      const { result, requests, read, updateState } = yield* upgradeAgainst({
        ...(yield* index(3, ['0.7.0', '0.6.0'], stableKey)),
        ...release('0.7.0', '0'.repeat(64)),
        ...(yield* manifest('0.7.0', stableKey)),
      });

      expect(result).toEqual(Result.succeed(tagOf('0.7.0')));
      expect(yield* read('composio')).toBe('new-binary');
      expect(yield* read('release-tag.txt')).toBe(`${tagOf('0.7.0')}\n`);
      expect(yield* updateState).toEqual({ indexSequence: 3, keyListSequence: 0 });
      expect(requests).not.toContain(LATEST_URL);
    })
  );

  it.effect('refuses a stable index signed by the beta key', () =>
    Effect.gen(function* () {
      const { result, requests, read } = yield* upgradeAgainst({
        ...(yield* index(1, ['0.7.0'], betaKey)),
        ...release('0.7.0'),
        ...(yield* manifest('0.7.0', stableKey)),
      });
      const error = failureOf(result);

      expect(error).toBeInstanceOf(ReleaseVerificationError);
      expect(error.message).toContain(
        "The signature on the list of stable Composio CLI releases doesn't match the trusted release keys."
      );
      expect(requests).toContain(KEY_LIST_URL);
      expect(requests).not.toContain(downloadUrl('0.7.0', BINARY));
      expect(yield* read('composio')).toBe('old-binary');
    })
  );

  it.effect('refuses a stable manifest signed by the beta key', () =>
    Effect.gen(function* () {
      const { result, requests, read } = yield* upgradeAgainst(
        { ...release('0.7.0'), ...(yield* manifest('0.7.0', betaKey)) },
        { options: { tag: tagOf('0.7.0') } }
      );

      expect(failureOf(result).message).toBe(
        "The signature on composio 0.7.0 doesn't match the trusted release keys. Nothing was installed. Retry later, or report this at https://github.com/ComposioHQ/composio/issues."
      );
      expect(requests).not.toContain(downloadUrl('0.7.0', BINARY));
      expect(yield* read('composio')).toBe('old-binary');
    })
  );

  it.effect('no longer takes a withdrawn release the index dropped as latest', () =>
    Effect.gen(function* () {
      const { result, requests } = yield* upgradeAgainst({
        [LATEST_URL]: { status: 200, body: `${tagOf('0.7.0')}\n` },
        ...(yield* index(4, ['0.6.5', '0.6.0'], stableKey)),
        ...release('0.7.0'),
        ...(yield* manifest('0.7.0', stableKey)),
        ...release('0.6.5'),
        ...(yield* manifest('0.6.5', stableKey)),
      });

      expect(result).toEqual(Result.succeed(tagOf('0.6.5')));
      expect(requests.some(url => url.includes(encodeURIComponent(tagOf('0.7.0'))))).toBe(false);
    })
  );

  it.effect('refuses a replayed index older than the one this install accepted', () =>
    Effect.gen(function* () {
      const { result, read, updateState } = yield* upgradeAgainst(
        {
          ...(yield* index(4, ['0.7.0', '0.6.5'], stableKey)),
          ...release('0.7.0'),
          ...(yield* manifest('0.7.0', stableKey)),
        },
        { state: { indexSequence: 5, keyListSequence: 0 } }
      );

      expect(failureOf(result).message).toContain('may be a replayed copy');
      expect(yield* read('composio')).toBe('old-binary');
      expect(yield* updateState).toEqual({ indexSequence: 5, keyListSequence: 0 });
    })
  );

  it.effect('refuses an exact stable version whose manifest is for the beta channel', () =>
    Effect.gen(function* () {
      const { result, read } = yield* upgradeAgainst(
        { ...release('0.7.0'), ...(yield* manifest('0.7.0', recoveryKey, { channel: 'beta' })) },
        { options: { tag: tagOf('0.7.0') } }
      );

      expect(failureOf(result).message).toContain(
        "The signed manifest for composio 0.7.0 doesn't match this release: The manifest is for the beta channel, not stable."
      );
      expect(yield* read('composio')).toBe('old-binary');
    })
  );

  it.effect('refuses an exact version whose manifest was changed after signing', () =>
    Effect.gen(function* () {
      const routes = { ...release('0.7.0'), ...(yield* manifest('0.7.0', stableKey)) };
      const tampered = manifestText({
        version: '0.7.0',
        channel: 'stable',
        files: [[BINARY, '1'.repeat(64), zip.byteLength]],
      });
      const { result, requests, read } = yield* upgradeAgainst(
        { ...routes, [downloadUrl('0.7.0', MANIFEST)]: { status: 200, body: tampered } },
        { options: { tag: tagOf('0.7.0') } }
      );

      expect(failureOf(result)).toBeInstanceOf(ReleaseVerificationError);
      expect(failureOf(result).message).toContain("The signature on composio 0.7.0 doesn't match");
      expect(requests).not.toContain(downloadUrl('0.7.0', BINARY));
      expect(yield* read('composio')).toBe('old-binary');
      expect(yield* read('release-tag.txt')).toBe('@composio/cli@0.6.0\n');
    })
  );

  it.effect('refuses an exact version whose manifest names another version', () =>
    Effect.gen(function* () {
      const { result } = yield* upgradeAgainst(
        { ...release('0.7.0'), ...(yield* manifest('0.7.0', stableKey, { version: '0.7.1' })) },
        { options: { tag: tagOf('0.7.0') } }
      );

      expect(failureOf(result).message).toContain('The manifest is for version 0.7.1, not 0.7.0.');
    })
  );

  it.effect('refuses a --beta release whose manifest is for the stable channel', () =>
    Effect.gen(function* () {
      const version = '0.8.0-beta.1';
      const { result, requests } = yield* upgradeAgainst(
        {
          [RELEASES_URL]: {
            status: 200,
            body: JSON.stringify([
              {
                tag_name: tagOf(version),
                prerelease: true,
                assets: [{ name: BINARY, browser_download_url: downloadUrl(version, BINARY) }],
              },
            ]),
          },
          ...release(version),
          ...(yield* manifest(version, recoveryKey, { channel: 'stable' })),
        },
        { options: { prerelease: true } }
      );

      expect(failureOf(result).message).toContain(
        'The manifest is for the stable channel, not beta.'
      );
      expect(requests).not.toContain(downloadUrl(version, BINARY));
    })
  );

  it.effect('falls back to checksums.txt for a release without a manifest', () =>
    Effect.gen(function* () {
      const { result, requests, read } = yield* upgradeAgainst(release('0.7.0', zipSha256), {
        options: { tag: tagOf('0.7.0') },
      });

      expect(result).toEqual(Result.succeed(tagOf('0.7.0')));
      expect(requests).toContain(downloadUrl('0.7.0', MANIFEST));
      expect(yield* read('composio')).toBe('new-binary');
    })
  );

  it.effect('fails instead of skipping a manifest that cannot be downloaded', () =>
    Effect.gen(function* () {
      const { result, read } = yield* upgradeAgainst(
        {
          ...release('0.7.0', zipSha256),
          [downloadUrl('0.7.0', MANIFEST)]: { status: 503, body: '' },
        },
        { options: { tag: tagOf('0.7.0') } }
      );

      expect(failureOf(result).message).toContain(
        "Couldn't download the signed manifest for composio 0.7.0: HTTP 503."
      );
      expect(yield* read('composio')).toBe('old-binary');
    })
  );

  describe('with a signing floor', () => {
    it.effect('refuses a release at or above the floor that has no manifest', () =>
      Effect.gen(function* () {
        const { result, requests } = yield* upgradeAgainst(release('0.7.0', zipSha256), {
          options: { tag: tagOf('0.7.0') },
          floor: '0.7.0',
        });

        expect(failureOf(result).message).toContain(
          'composio 0.7.0 has no signed manifest, and every release from 0.7.0 on must have one.'
        );
        expect(requests).not.toContain(downloadUrl('0.7.0', BINARY));
      })
    );

    it.effect('still installs an unsigned release below the floor by exact version', () =>
      Effect.gen(function* () {
        const { result } = yield* upgradeAgainst(release('0.6.5', zipSha256), {
          options: { tag: tagOf('0.6.5') },
          floor: '0.7.0',
        });

        expect(result).toEqual(Result.succeed(tagOf('0.6.5')));
      })
    );

    it.effect('refuses a latest answer below the floor', () =>
      Effect.gen(function* () {
        const { result, requests } = yield* upgradeAgainst(
          {
            [LATEST_URL]: { status: 200, body: `${tagOf('0.6.5')}\n` },
            ...release('0.6.5', zipSha256),
          },
          { floor: '0.7.0' }
        );

        expect(failureOf(result).message).toContain(
          'The latest stable Composio CLI release was reported as 0.6.5, older than 0.7.0'
        );
        expect(requests).not.toContain(downloadUrl('0.6.5', BINARY));
      })
    );
  });

  it.effect('stops a download that grows past its signed size', () =>
    Effect.gen(function* () {
      // Never ends on its own: only the size check can stop the download.
      const endless = () =>
        new ReadableStream<Uint8Array<ArrayBuffer>>({
          start: controller => controller.enqueue(zip),
          pull: controller => controller.enqueue(new Uint8Array(1024)),
        });

      const { result, read } = yield* upgradeAgainst(
        { ...release('0.7.0', zipSha256, endless), ...(yield* manifest('0.7.0', stableKey)) },
        { options: { tag: tagOf('0.7.0') } }
      );

      expect(failureOf(result).message).toContain(
        `The download of ${BINARY} is larger than its signed size of ${zip.byteLength} bytes.`
      );
      expect(yield* read('composio')).toBe('old-binary');
    })
  );

  it.effect('learns a rotated stable key from the recovery-signed key list', () =>
    Effect.gen(function* () {
      const listed = [betaKey.pinned, rotatedStableKey.pinned];
      const { result, updateState } = yield* upgradeAgainst(
        {
          ...(yield* signed(KEY_LIST_URL, keyListText(2, listed), recoveryKey)),
          ...(yield* index(7, ['0.7.0'], rotatedStableKey)),
          ...release('0.7.0'),
          ...(yield* manifest('0.7.0', rotatedStableKey)),
        },
        // This client pins only the stable key that was rotated out.
        { keys: PINNED }
      );

      expect(result).toEqual(Result.succeed(tagOf('0.7.0')));
      expect(yield* updateState).toEqual({ indexSequence: 7, keyListSequence: 2 });
    })
  );

  it.effect('refuses a key list not signed by the recovery key', () =>
    Effect.gen(function* () {
      const { result } = yield* upgradeAgainst({
        ...(yield* signed(KEY_LIST_URL, keyListText(2, [rotatedStableKey.pinned]), stableKey)),
        ...(yield* index(7, ['0.7.0'], rotatedStableKey)),
        ...release('0.7.0'),
      });

      expect(failureOf(result).message).toContain(
        "The signature on the list of stable Composio CLI releases doesn't match the trusted release keys."
      );
    })
  );

  it.effect('refuses latest.txt once an index this install accepted is no longer published', () =>
    Effect.gen(function* () {
      const { result, requests, read, updateState } = yield* upgradeAgainst(
        {
          [LATEST_URL]: { status: 200, body: `${tagOf('0.7.0')}\n` },
          ...release('0.7.0', zipSha256),
          ...(yield* manifest('0.7.0', stableKey)),
        },
        { state: { indexSequence: 5, keyListSequence: 0 } }
      );

      expect(failureOf(result).message).toBe(
        'This install already accepted a signed list of stable Composio CLI releases, but none is published now. Nothing was installed. Retry later, or report this at https://github.com/ComposioHQ/composio/issues.'
      );
      expect(requests).not.toContain(LATEST_URL);
      expect(requests).not.toContain(downloadUrl('0.7.0', BINARY));
      expect(yield* read('composio')).toBe('old-binary');
      expect(yield* updateState).toEqual({ indexSequence: 5, keyListSequence: 0 });
    })
  );

  it.effect('treats malformed stored sequences as none seen and keeps other fields', () =>
    Effect.gen(function* () {
      const { result, updateState } = yield* upgradeAgainst(
        {
          ...(yield* index(3, ['0.7.0'], stableKey)),
          ...release('0.7.0'),
          ...(yield* manifest('0.7.0', stableKey)),
        },
        { state: { indexSequence: '9', keyListSequence: -1, note: 'kept' } }
      );

      expect(result).toEqual(Result.succeed(tagOf('0.7.0')));
      expect(yield* updateState).toEqual({ indexSequence: 3, keyListSequence: 0, note: 'kept' });
    })
  );

  describe('when a listed release lacks this platform archive', () => {
    const releaseApiUrl = (version: string) =>
      `https://api.github.com/repos/ComposioHQ/composio/releases/tags/${encodeURIComponent(tagOf(version))}`;

    /** A release published without this platform's archive, on both the download path and API. */
    const releaseWithoutBinary = (version: string) =>
      ({
        [downloadUrl(version, 'checksums.txt')]: {
          status: 200,
          body: `${'0'.repeat(64)}  composio-linux-x64.zip\n`,
        },
        [releaseApiUrl(version)]: {
          status: 200,
          body: JSON.stringify({
            tag_name: tagOf(version),
            assets: [
              {
                name: 'composio-linux-x64.zip',
                browser_download_url: downloadUrl(version, 'composio-linux-x64.zip'),
              },
            ],
          }),
        },
      }) satisfies Routes;

    it.effect('installs the newest listed release that has it', () =>
      Effect.gen(function* () {
        const { result, requests, read } = yield* upgradeAgainst({
          ...(yield* index(6, ['0.7.1', '0.7.0', '0.6.0'], stableKey)),
          ...releaseWithoutBinary('0.7.1'),
          ...release('0.7.0'),
          ...(yield* manifest('0.7.0', stableKey)),
        });

        expect(result).toEqual(Result.succeed(tagOf('0.7.0')));
        expect(yield* read('composio')).toBe('new-binary');
        expect(requests).toContain(releaseApiUrl('0.7.1'));
        expect(requests).not.toContain(downloadUrl('0.7.1', MANIFEST));
        expect(requests).not.toContain(LATEST_URL);
      })
    );

    it.effect('fails when no listed release has it', () =>
      Effect.gen(function* () {
        const { result, requests, read } = yield* upgradeAgainst({
          ...(yield* index(6, ['0.7.1'], stableKey)),
          ...releaseWithoutBinary('0.7.1'),
        });

        expect(failureOf(result).message).toBe(
          `No release in the signed list of stable Composio CLI releases has ${BINARY}. Nothing was installed. Report this at https://github.com/ComposioHQ/composio/issues.`
        );
        expect(requests).not.toContain(LATEST_URL);
        expect(requests).not.toContain(RELEASES_URL);
        expect(yield* read('composio')).toBe('old-binary');
      })
    );
  });

  it.effect('resolves --beta to a beta, not a withdrawn stable flagged as a prerelease', () =>
    Effect.gen(function* () {
      const listed = (version: string) => ({
        tag_name: tagOf(version),
        prerelease: true,
        assets: [{ name: BINARY, browser_download_url: downloadUrl(version, BINARY) }],
      });

      const beta = '0.7.1-beta.3';
      const { result, requests } = yield* upgradeAgainst(
        {
          [RELEASES_URL]: { status: 200, body: JSON.stringify([listed('0.7.1'), listed(beta)]) },
          ...release('0.7.1'),
          ...(yield* manifest('0.7.1', stableKey)),
          ...release(beta),
          ...(yield* manifest(beta, betaKey)),
        },
        { options: { prerelease: true } }
      );

      expect(result).toEqual(Result.succeed(tagOf(beta)));
      expect(requests).not.toContain(downloadUrl('0.7.1', MANIFEST));
      expect(requests).not.toContain(downloadUrl('0.7.1', BINARY));
    })
  );
  describe('automatic update candidates', () => {
    const NONE = { skipThrough: Option.none(), failed: [] } as const;
    const unattended = { probe: () => Effect.void, stillWanted: Effect.succeed(true) };
    const atJanuary10 = TestClock.setTime(Date.parse('2027-01-10T00:00:00Z'));

    it.effect('installs the newest soaked release, unattended and by its exact tag', () =>
      Effect.gen(function* () {
        yield* atJanuary10;
        const { result, read } = yield* against06(
          {
            ...(yield* index(3, ['0.7.1', '0.7.0', '0.6.0'], stableKey)),
            ...(yield* manifest('0.7.1', stableKey, { releasedAt: '2027-01-09T00:00:00Z' })),
            ...(yield* manifest('0.7.0', stableKey)),
            ...release('0.7.0'),
          },
          service =>
            Effect.gen(function* () {
              const choice = yield* service.autoUpdateCandidate(NONE);

              expect(choice).toEqual(CandidateChoice.Chosen({ version: '0.7.0' }));
              return yield* service.upgrade({ tag: tagOf('0.7.0'), unattended });
            })
        );

        expect(result).toEqual(Result.succeed(tagOf('0.7.0')));
        expect(yield* read('composio')).toBe('new-binary');
        expect(yield* read('update-policy.txt').pipe(Effect.option)).toEqual(Option.none());
      })
    );

    it.effect('refuses an index older than one this install accepted', () =>
      Effect.gen(function* () {
        yield* atJanuary10;
        const { result, requests } = yield* against06(
          {
            ...(yield* index(4, ['0.7.0'], stableKey)),
            ...(yield* manifest('0.7.0', stableKey)),
          },
          service => service.autoUpdateCandidate(NONE),
          { state: { indexSequence: 5 } }
        );

        expect(failureOf(result)).toBeInstanceOf(ReleaseVerificationError);
        expect(requests).not.toContain(downloadUrl('0.7.0', MANIFEST));
      })
    );

    it.effect.each([
      {
        problem: 'signs another version',
        routes: () =>
          signed(
            downloadUrl('0.8.0', MANIFEST),
            manifestText({ version: '0.7.0', channel: 'stable', files: [[BINARY, zipSha256, 1]] }),
            stableKey
          ),
      },
      {
        problem: 'is for the beta channel',
        routes: () => manifest('0.8.0', recoveryKey, { channel: 'beta' }),
      },
      {
        problem: 'lists no archive for this platform',
        routes: () =>
          manifest('0.8.0', stableKey, { files: [['composio-other.zip', zipSha256, 1]] }),
      },
    ])('passes over an index entry whose manifest $problem', ({ routes }) =>
      Effect.gen(function* () {
        yield* atJanuary10;
        const { result } = yield* against06(
          {
            ...(yield* index(3, ['0.8.0', '0.7.0'], stableKey)),
            ...(yield* routes()),
            ...(yield* manifest('0.7.0', stableKey)),
          },
          service => service.autoUpdateCandidate(NONE)
        );

        expect(result).toEqual(Result.succeed(CandidateChoice.Chosen({ version: '0.7.0' })));
      })
    );

    it.effect('verifies an index signed by a rotated key once the key list names it', () =>
      Effect.gen(function* () {
        yield* atJanuary10;
        const listed = [betaKey.pinned, rotatedStableKey.pinned];
        const { result } = yield* against06(
          {
            ...(yield* signed(KEY_LIST_URL, keyListText(2, listed), recoveryKey)),
            ...(yield* index(7, ['0.7.0'], rotatedStableKey)),
            ...(yield* manifest('0.7.0', rotatedStableKey)),
          },
          service => service.autoUpdateCandidate(NONE)
        );

        expect(result).toEqual(Result.succeed(CandidateChoice.Chosen({ version: '0.7.0' })));
      })
    );

    it.effect('an automatic update refuses a release without a signed manifest', () =>
      Effect.gen(function* () {
        const { result, requests, read } = yield* upgradeAgainst(release('0.7.0', zipSha256), {
          options: { tag: tagOf('0.7.0'), unattended },
        });

        expect(failureOf(result).message).toBe(
          'composio 0.7.0 has no signed manifest, and automatic updates install only signed releases.'
        );
        expect(requests).not.toContain(downloadUrl('0.7.0', BINARY));
        expect(yield* read('composio')).toBe('old-binary');
      })
    );
  });
});
