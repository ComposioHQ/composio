import { createHash } from 'node:crypto';
import { mock, vi, test } from 'bun:test';
import { stubEnv, stubGlobal } from 'test/__utils__/test-state';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as BunServices from '@effect/platform-bun/BunServices';
import * as BunPath from '@effect/platform-bun/BunPath';
import { afterEach, describe, expect, it, layer } from '@voila.dev/effect-bun-test';
import { ConfigProvider, Effect, Fiber, FileSystem, Layer } from 'effect';
import * as TestClock from 'effect/testing/TestClock';
import { INSTALL_LOCK_NAME, installLockOwnerFile } from 'src/services/install-lock';
import { ReleaseKeys } from 'src/services/release-signature';
import { SignedReleaseVerifiers } from 'src/services/signed-release';
import { makeTestKey, manifestText, type TestSigningKey } from 'test/__utils__/release-signing';
import {
  listMissingInstalledRunCompanionModules,
  loadInstalledCompanionModule,
  repairMissingInstalledRunCompanionModules,
  RUN_COMPANION_LEGACY_PLACEHOLDER_RELATIVE_PATHS,
  RUN_COMPANION_MODULE_BASENAMES,
  RUN_COMPANION_MODULE_FILENAMES,
  RELEASE_MANIFEST_FILENAME,
  RUN_COMPANION_RELEASE_TAG_FILENAME,
  resolveRunCompanionModulePath,
  resolveBinaryAssetName,
} from 'src/services/run-companion-modules';

describe('Windows companion repair asset selection', () => {
  test.each([
    ['arm64', 'composio-windows-aarch64.zip'],
    ['x64', 'composio-windows-x64.zip'],
    ['ia32', undefined],
  ])('selects the release archive for %s', (arch, expected) => {
    expect(resolveBinaryAssetName({ platform: 'win32', arch })).toBe(expected);
  });
});

// Release builds pin the real keys; a test that signs provides its own.
const RepairServices = Layer.mergeAll(
  BunServices.layer,
  SignedReleaseVerifiers.Default.pipe(Layer.provide(ReleaseKeys.Default))
);

const extractZipMock = vi.fn();
await mock.module('extract-zip', () => ({ default: extractZipMock }));

const TEST_RELEASE_TAG = '@composio/cli@0.3.0-test';
const TEST_BINARY_ASSET_NAMES = [
  'composio-darwin-aarch64.zip',
  'composio-darwin-x64.zip',
  'composio-linux-aarch64.zip',
  'composio-linux-x64.zip',
  'composio-windows-x64.zip',
  'composio-windows-aarch64.zip',
];
const TEST_ARCHIVE = new Uint8Array([1]);
const TEST_ARCHIVE_SHA256 = createHash('sha256').update(TEST_ARCHIVE).digest('hex');
// A release archive ships the live companions plus the legacy placeholders.
const TEST_ARCHIVE_RELATIVE_PATHS = [
  ...RUN_COMPANION_MODULE_FILENAMES,
  ...RUN_COMPANION_LEGACY_PLACEHOLDER_RELATIVE_PATHS,
];

// What a complete install holds next to the executable.
const writeLiveCompanions = (installDirectory: string) => {
  fs.mkdirSync(path.join(installDirectory, 'services'));
  RUN_COMPANION_MODULE_FILENAMES.forEach(fileName => {
    fs.writeFileSync(
      path.join(installDirectory, fileName),
      `export * from "./services/${fileName}";\n`
    );
    fs.writeFileSync(path.join(installDirectory, 'services', fileName), 'export {};\n');
  });
};

// What an install upgraded from an older release still holds: every legacy
// placeholder, empty.
const writeLegacyPlaceholders = (installDirectory: string) => {
  RUN_COMPANION_LEGACY_PLACEHOLDER_RELATIVE_PATHS.forEach(relativePath => {
    const filePath = path.join(installDirectory, relativePath);

    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, '');
  });
};

/**
 * Serves the release, with `checksums` as its checksums.txt or as the status that file fails
 * with, and `files` as further assets. Any other URL is a 404.
 */
const stubRepairFetch = ({
  digest = `sha256:${TEST_ARCHIVE_SHA256}`,
  checksums,
  files = {},
}: {
  readonly digest?: string | null;
  readonly checksums?: string | number;
  readonly files?: Readonly<Record<string, string | Uint8Array<ArrayBuffer>>>;
} = {}) => {
  const assets = TEST_BINARY_ASSET_NAMES.map(name => ({
    name,
    digest,
    browser_download_url: `https://download.test/${name}`,
  }));

  if (checksums !== undefined) {
    const name = 'checksums.txt';

    assets.push({ name, digest: null, browser_download_url: `https://download.test/${name}` });
  }

  assets.push(
    ...Object.keys(files).map(name => ({
      name,
      digest: null,
      browser_download_url: `https://download.test/${name}`,
    }))
  );

  const respond = (url: string) => {
    const name = url.split('/').at(-1) ?? '';

    if (url.includes('/releases/tags/')) {
      return Response.json({ tag_name: TEST_RELEASE_TAG, assets });
    }

    if (name in files) return new Response(files[name]);

    if (name.endsWith('.zip')) return new Response(TEST_ARCHIVE);

    if (name !== 'checksums.txt' || checksums === undefined) {
      return new Response(null, { status: 404 });
    }

    return typeof checksums === 'number'
      ? new Response(null, { status: checksums })
      : new Response(checksums);
  };

  const fetchMock = vi.fn((url: string, _init?: BunFetchRequestInit) =>
    Promise.resolve(respond(url))
  );

  stubGlobal('fetch', fetchMock);
  stubEnv('COMPOSIO_GITHUB_TAG', TEST_RELEASE_TAG);
  return fetchMock;
};

const mockArchiveContents = (missingRelativePath?: string) => {
  extractZipMock.mockImplementation(
    async (archivePath: string, options: { readonly dir: string }) => {
      const packageDirectory = path.join(options.dir, path.parse(archivePath).name);

      TEST_ARCHIVE_RELATIVE_PATHS.filter(
        relativePath => relativePath !== missingRelativePath
      ).forEach(relativePath => {
        const filePath = path.join(packageDirectory, relativePath);

        fs.mkdirSync(path.dirname(filePath), { recursive: true });
        fs.writeFileSync(
          filePath,
          RUN_COMPANION_LEGACY_PLACEHOLDER_RELATIVE_PATHS.includes(relativePath)
            ? ''
            : `new:${relativePath}`
        );
      });
    }
  );
};

const mockManifestArchive = (relativePaths: ReadonlyArray<string>, manifest: unknown) => {
  extractZipMock.mockImplementation(
    async (archivePath: string, options: { readonly dir: string }) => {
      const packageDirectory = path.join(options.dir, path.parse(archivePath).name);

      relativePaths.forEach(relativePath => {
        const filePath = path.join(packageDirectory, relativePath);

        fs.mkdirSync(path.dirname(filePath), { recursive: true });
        fs.writeFileSync(filePath, `new:${relativePath}`);
      });
      fs.writeFileSync(
        path.join(packageDirectory, RELEASE_MANIFEST_FILENAME),
        JSON.stringify(manifest)
      );
    }
  );
};

const LIVE_COMPANIONS_WITH_BUNDLES = [
  'generation-runtime.mjs',
  'run-helpers-runtime.mjs',
  'services/generation-runtime.mjs',
  'services/run-helpers-runtime.mjs',
];

const listFilesRecursively = (directory: string): ReadonlyArray<string> =>
  fs
    .readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry =>
      path.relative(directory, path.join(entry.parentPath, entry.name)).replaceAll(path.sep, '/')
    )
    .sort();

describe('run-companion-modules', () => {
  afterEach(() => {
    extractZipMock.mockReset();
  });

  it('pins the legacy placeholder list to the ten paths released clients require', () => {
    expect(RUN_COMPANION_LEGACY_PLACEHOLDER_RELATIVE_PATHS).toEqual([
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
    ]);
  });

  it('keeps the legacy placeholders out of the live companion list', () => {
    expect(
      RUN_COMPANION_MODULE_FILENAMES.filter(fileName =>
        RUN_COMPANION_LEGACY_PLACEHOLDER_RELATIVE_PATHS.includes(fileName)
      )
    ).toEqual([]);
  });

  layer(RepairServices)(it => {
    it.effect(
      '[Given] an install with only the live companions and their bundles [Then] nothing needs repair',
      () =>
        Effect.gen(function* () {
          const installDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'composio-run-live-'));
          const execPath = path.join(installDirectory, 'composio');

          writeLiveCompanions(installDirectory);
          const fetchMock = stubRepairFetch();

          return yield* Effect.gen(function* () {
            expect(yield* listMissingInstalledRunCompanionModules(execPath)).toEqual([]);
            expect(
              yield* repairMissingInstalledRunCompanionModules({
                callerImportMetaUrl: 'file:///$bunfs/root/commands.mjs',
                execPath,
                appVersion: '0.0.0-test',
              })
            ).toEqual({ repaired: false });
            expect(fetchMock).not.toHaveBeenCalled();
          }).pipe(
            Effect.ensuring(
              Effect.sync(() => fs.rmSync(installDirectory, { recursive: true, force: true }))
            )
          );
        })
    );

    it.effect(
      '[Given] an install holding empty legacy placeholders [Then] it is not damaged and nothing is repaired',
      () =>
        Effect.gen(function* () {
          const installDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'composio-run-legacy-'));
          const execPath = path.join(installDirectory, 'composio');

          writeLiveCompanions(installDirectory);
          writeLegacyPlaceholders(installDirectory);
          const fetchMock = stubRepairFetch();

          return yield* Effect.gen(function* () {
            expect(yield* listMissingInstalledRunCompanionModules(execPath)).toEqual([]);
            expect(
              yield* repairMissingInstalledRunCompanionModules({
                callerImportMetaUrl: 'file:///$bunfs/root/commands.mjs',
                execPath,
                appVersion: '0.0.0-test',
              })
            ).toEqual({ repaired: false });
            expect(fetchMock).not.toHaveBeenCalled();
          }).pipe(
            Effect.ensuring(
              Effect.sync(() => fs.rmSync(installDirectory, { recursive: true, force: true }))
            )
          );
        })
    );

    it.effect('[Given] a missing run-helpers-runtime.mjs [Then] it is reported as missing', () =>
      Effect.gen(function* () {
        const installDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'composio-run-missing-'));
        const execPath = path.join(installDirectory, 'composio');

        writeLiveCompanions(installDirectory);
        fs.rmSync(path.join(installDirectory, 'run-helpers-runtime.mjs'));

        return yield* Effect.gen(function* () {
          expect(yield* listMissingInstalledRunCompanionModules(execPath)).toEqual([
            'run-helpers-runtime.mjs',
          ]);
        }).pipe(
          Effect.ensuring(
            Effect.sync(() => fs.rmSync(installDirectory, { recursive: true, force: true }))
          )
        );
      })
    );

    it.effect(
      '[Given] a missing companion wrapper [Then] repair restores the companions and leaves the archive placeholders behind',
      () => {
        const installDirectory = fs.mkdtempSync(
          path.join(os.tmpdir(), 'composio-run-repair-scope-')
        );
        const execPath = path.join(installDirectory, 'composio');

        stubRepairFetch();
        mockArchiveContents();

        return Effect.gen(function* () {
          const result = yield* repairMissingInstalledRunCompanionModules({
            callerImportMetaUrl: 'file:///$bunfs/root/commands.mjs',
            execPath,
            appVersion: '0.0.0-test',
          });

          expect(result).toEqual({ repaired: true, releaseTag: TEST_RELEASE_TAG });
          expect(fs.readdirSync(installDirectory).sort()).toEqual(
            [...RUN_COMPANION_MODULE_FILENAMES, RUN_COMPANION_RELEASE_TAG_FILENAME].sort()
          );
        }).pipe(
          Effect.ensuring(
            Effect.sync(() => fs.rmSync(installDirectory, { recursive: true, force: true }))
          )
        );
      }
    );

    it.effect(
      '[Given] only an unrelated companion is missing [Then] a scoped repair does nothing',
      () => {
        const installDirectory = fs.mkdtempSync(
          path.join(os.tmpdir(), 'composio-run-scoped-repair-')
        );
        const execPath = path.join(installDirectory, 'composio');

        fs.mkdirSync(path.join(installDirectory, 'services'));
        fs.writeFileSync(
          path.join(installDirectory, 'generation-runtime.mjs'),
          'export * from "./services/generation-runtime.mjs";\n'
        );
        fs.writeFileSync(path.join(installDirectory, 'services', 'generation-runtime.mjs'), '');
        const fetchMock = stubRepairFetch();

        return Effect.gen(function* () {
          expect(yield* listMissingInstalledRunCompanionModules(execPath)).not.toEqual([]);
          expect(
            yield* repairMissingInstalledRunCompanionModules({
              callerImportMetaUrl: 'file:///$bunfs/root/commands.mjs',
              execPath,
              appVersion: '0.0.0-test',
              companionBaseName: 'generation-runtime',
            })
          ).toEqual({ repaired: false });
          expect(fetchMock).not.toHaveBeenCalled();
        }).pipe(
          Effect.ensuring(
            Effect.sync(() => fs.rmSync(installDirectory, { recursive: true, force: true }))
          )
        );
      }
    );

    it.effect(
      '[Given] a companion wrapper whose bundle is missing [Then] a scoped repair restores it',
      () => {
        const installDirectory = fs.mkdtempSync(
          path.join(os.tmpdir(), 'composio-run-scoped-repair-')
        );
        const execPath = path.join(installDirectory, 'composio');

        fs.writeFileSync(
          path.join(installDirectory, 'generation-runtime.mjs'),
          'export * from "./services/generation-runtime.mjs";\n'
        );
        stubRepairFetch();
        mockArchiveContents();

        return Effect.gen(function* () {
          const result = yield* repairMissingInstalledRunCompanionModules({
            callerImportMetaUrl: 'file:///$bunfs/root/commands.mjs',
            execPath,
            appVersion: '0.0.0-test',
            companionBaseName: 'generation-runtime',
          });

          expect(result).toEqual({ repaired: true, releaseTag: TEST_RELEASE_TAG });
          expect(fs.existsSync(path.join(installDirectory, 'generation-runtime.mjs'))).toBe(true);
        }).pipe(
          Effect.ensuring(
            Effect.sync(() => fs.rmSync(installDirectory, { recursive: true, force: true }))
          )
        );
      }
    );

    it.effect.each([
      { scenario: 'no checksums.txt and no digest', release: { digest: null } },
      {
        scenario: 'a checksums.txt that cannot be downloaded and no digest',
        release: { digest: null, checksums: 503 },
      },
      {
        scenario: 'a checksums.txt without the archive',
        release: { checksums: `${TEST_ARCHIVE_SHA256}  unrelated.zip\n` },
      },
      {
        scenario: 'a malformed checksum',
        release: {
          checksums: TEST_BINARY_ASSET_NAMES.map(name => `not-a-sha256  ${name}\n`).join(''),
        },
      },
    ])('[Given] $scenario [Then] repair does not download the archive', ({ release }) => {
      const installDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'composio-run-unverified-'));
      const fetchMock = stubRepairFetch(release);

      return Effect.gen(function* () {
        const error = yield* Effect.flip(
          repairMissingInstalledRunCompanionModules({
            callerImportMetaUrl: 'file:///$bunfs/root/commands.mjs',
            execPath: path.join(installDirectory, 'composio'),
            appVersion: '0.0.0-test',
          })
        );

        expect(error.message).toContain('No valid SHA-256 checksum for composio-');
        expect(fetchMock.mock.calls.filter(([url]) => url.endsWith('.zip'))).toEqual([]);
        expect(fs.readdirSync(installDirectory)).toEqual([]);
      }).pipe(
        Effect.ensuring(
          Effect.sync(() => fs.rmSync(installDirectory, { recursive: true, force: true }))
        )
      );
    });

    it.effect('[Given] an archive that does not match [Then] repair does not unpack it', () => {
      const installDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'composio-run-mismatch-'));

      stubRepairFetch({ digest: `sha256:${'b'.repeat(64)}` });
      mockArchiveContents();

      return Effect.gen(function* () {
        const error = yield* Effect.flip(
          repairMissingInstalledRunCompanionModules({
            callerImportMetaUrl: 'file:///$bunfs/root/commands.mjs',
            execPath: path.join(installDirectory, 'composio'),
            appVersion: '0.0.0-test',
          })
        );

        expect(error.message).toContain('Checksum mismatch');
        expect(extractZipMock).not.toHaveBeenCalled();
        expect(fs.readdirSync(installDirectory)).toEqual([]);
      }).pipe(
        Effect.ensuring(
          Effect.sync(() => fs.rmSync(installDirectory, { recursive: true, force: true }))
        )
      );
    });

    it.effect('[Given] a complete archive [Then] repair atomically replaces companions', () => {
      const installDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'composio-run-repair-test-'));
      const execPath = path.join(installDirectory, 'composio');
      const companionRelativePath = RUN_COMPANION_MODULE_FILENAMES[0]!;
      const companionPath = path.join(installDirectory, companionRelativePath);
      const releaseTagPath = path.join(installDirectory, RUN_COMPANION_RELEASE_TAG_FILENAME);

      fs.mkdirSync(path.dirname(companionPath), { recursive: true });
      fs.writeFileSync(companionPath, 'old-companion');
      fs.writeFileSync(releaseTagPath, '@composio/cli@0.2.31\n');
      const originalCompanion = fs.statSync(companionPath);
      const fetchMock = stubRepairFetch();

      mockArchiveContents();

      return Effect.gen(function* () {
        const result = yield* repairMissingInstalledRunCompanionModules({
          callerImportMetaUrl: 'file:///$bunfs/root/commands.mjs',
          execPath,
          appVersion: '0.0.0-test',
        });

        expect(result).toEqual({ repaired: true, releaseTag: TEST_RELEASE_TAG });
        expect(fs.readFileSync(companionPath, 'utf8')).toBe(`new:${companionRelativePath}`);
        const replacedCompanion = fs.statSync(companionPath);

        expect(replacedCompanion.dev).toBe(originalCompanion.dev);
        expect(replacedCompanion.ino).not.toBe(originalCompanion.ino);
        expect(fs.readFileSync(releaseTagPath, 'utf8')).toBe(`${TEST_RELEASE_TAG}\n`);
        expect(fetchMock).toHaveBeenCalledTimes(2);
        expect(fetchMock.mock.calls.map(([, init]) => init?.tls)).toEqual([
          { rejectUnauthorized: true },
          { rejectUnauthorized: true },
        ]);
      }).pipe(
        Effect.ensuring(
          Effect.sync(() => fs.rmSync(installDirectory, { recursive: true, force: true }))
        )
      );
    });

    it.effect(
      '[Given] an archive with a manifest [Then] repair restores the files it lists and the manifest',
      () => {
        const installDirectory = fs.mkdtempSync(
          path.join(os.tmpdir(), 'composio-run-repair-manifest-')
        );
        const execPath = path.join(installDirectory, 'composio');
        const manifest = {
          schemaVersion: 1,
          minimumUpgradeFrom: '0.1.26',
          companions: LIVE_COMPANIONS_WITH_BUNDLES,
        };

        stubRepairFetch();
        mockManifestArchive(
          [...LIVE_COMPANIONS_WITH_BUNDLES, ...RUN_COMPANION_LEGACY_PLACEHOLDER_RELATIVE_PATHS],
          manifest
        );

        return Effect.gen(function* () {
          const result = yield* repairMissingInstalledRunCompanionModules({
            callerImportMetaUrl: 'file:///$bunfs/root/commands.mjs',
            execPath,
            appVersion: '0.0.0-test',
          });

          expect(result).toEqual({ repaired: true, releaseTag: TEST_RELEASE_TAG });
          expect(listFilesRecursively(installDirectory)).toEqual(
            [
              ...LIVE_COMPANIONS_WITH_BUNDLES,
              RELEASE_MANIFEST_FILENAME,
              RUN_COMPANION_RELEASE_TAG_FILENAME,
            ].sort()
          );
          expect(
            JSON.parse(
              fs.readFileSync(path.join(installDirectory, RELEASE_MANIFEST_FILENAME), 'utf8')
            )
          ).toEqual(manifest);
        }).pipe(
          Effect.ensuring(
            Effect.sync(() => fs.rmSync(installDirectory, { recursive: true, force: true }))
          )
        );
      }
    );

    it.effect('[Given] an archive with an invalid manifest [Then] repair restores nothing', () => {
      const installDirectory = fs.mkdtempSync(
        path.join(os.tmpdir(), 'composio-run-repair-manifest-')
      );
      const execPath = path.join(installDirectory, 'composio');

      stubRepairFetch();
      mockManifestArchive(LIVE_COMPANIONS_WITH_BUNDLES, {
        schemaVersion: 1,
        minimumUpgradeFrom: '0.1.26',
        companions: ['../outside.mjs'],
      });

      return Effect.gen(function* () {
        const error = yield* repairMissingInstalledRunCompanionModules({
          callerImportMetaUrl: 'file:///$bunfs/root/commands.mjs',
          execPath,
          appVersion: '0.0.0-test',
        }).pipe(Effect.flip);

        expect(error._tag).toBe('services/RunCompanionRepairError');
        expect(error.message).toContain(`broken ${RELEASE_MANIFEST_FILENAME}`);
        expect(fs.readdirSync(installDirectory)).toEqual([]);
      }).pipe(
        Effect.ensuring(
          Effect.sync(() => fs.rmSync(installDirectory, { recursive: true, force: true }))
        )
      );
    });

    it.effect('[Given] an incomplete archive [Then] repair preserves release metadata', () => {
      const installDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'composio-run-repair-test-'));
      const execPath = path.join(installDirectory, 'composio');
      const releaseTagPath = path.join(installDirectory, RUN_COMPANION_RELEASE_TAG_FILENAME);
      const previousReleaseTag = '@composio/cli@0.2.31\n';
      const missingRelativePath = RUN_COMPANION_MODULE_FILENAMES.at(-1)!;

      fs.writeFileSync(releaseTagPath, previousReleaseTag);
      stubRepairFetch();
      mockArchiveContents(missingRelativePath);

      return Effect.gen(function* () {
        const error = yield* repairMissingInstalledRunCompanionModules({
          callerImportMetaUrl: 'file:///$bunfs/root/commands.mjs',
          execPath,
          appVersion: '0.0.0-test',
        }).pipe(Effect.flip);

        expect(error.message).toContain(
          `missing ${missingRelativePath}; cannot restore the CLI's bundled support files`
        );
        expect(fs.readFileSync(releaseTagPath, 'utf8')).toBe(previousReleaseTag);
      }).pipe(
        Effect.ensuring(
          Effect.sync(() => fs.rmSync(installDirectory, { recursive: true, force: true }))
        )
      );
    });

    it.effect(
      '[Given] malformed release metadata [Then] repair rejects it before using release assets',
      () => {
        const installDirectory = fs.mkdtempSync(
          path.join(os.tmpdir(), 'composio-run-repair-test-')
        );
        const fetchMock = vi.fn().mockResolvedValue(
          new Response(JSON.stringify({ tag_name: 123, assets: 'invalid' }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          })
        );

        stubGlobal('fetch', fetchMock);

        return Effect.gen(function* () {
          const error = yield* repairMissingInstalledRunCompanionModules({
            callerImportMetaUrl: 'file:///$bunfs/root/commands.mjs',
            execPath: path.join(installDirectory, 'composio'),
            appVersion: '0.0.0-test',
          }).pipe(Effect.flip);

          expect(error.message).toContain("Unable to restore the CLI's bundled support files");
          expect(fetchMock).toHaveBeenCalledTimes(1);
        }).pipe(
          Effect.ensuring(
            Effect.sync(() => fs.rmSync(installDirectory, { recursive: true, force: true }))
          )
        );
      }
    );

    it.effect('[Given] COMPOSIO_GITHUB_* [Then] repair fetches that tag from that API', () => {
      const installDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'composio-run-repair-test-'));
      const fetchMock = vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ tag_name: 123, assets: 'invalid' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      );

      stubGlobal('fetch', fetchMock);
      stubEnv('COMPOSIO_GITHUB_TAG', '@composio/cli@8.8.8-test');
      stubEnv('COMPOSIO_GITHUB_API_BASE_URL', 'https://proxy.test');

      return Effect.gen(function* () {
        yield* repairMissingInstalledRunCompanionModules({
          callerImportMetaUrl: 'file:///$bunfs/root/commands.mjs',
          execPath: path.join(installDirectory, 'composio'),
          appVersion: '0.0.0-test',
        }).pipe(Effect.flip);

        expect(fetchMock).toHaveBeenCalledTimes(1);
        const [[requestUrl]] = fetchMock.mock.calls;

        expect(String(requestUrl)).toBe(
          'https://proxy.test/repos/ComposioHQ/composio/releases/tags/%40composio%2Fcli%408.8.8-test'
        );
      }).pipe(
        Effect.provideService(ConfigProvider.ConfigProvider, ConfigProvider.fromEnv()),
        Effect.ensuring(
          Effect.sync(() => fs.rmSync(installDirectory, { recursive: true, force: true }))
        )
      );
    });
  });
});

// Throwaway keys for this run.
const [betaKey, stableKey, recoveryKey] = await Promise.all([
  makeTestKey('beta'),
  makeTestKey('stable'),
  makeTestKey('recovery'),
]);
const TEST_KEYS = [betaKey.pinned, stableKey.pinned, recoveryKey.pinned];
// Fresh, so the verifiers `RepairServices` built over the real keys aren't reused.
const TestKeyVerifiers = Layer.fresh(SignedReleaseVerifiers.Default).pipe(
  Layer.provide(Layer.succeed(ReleaseKeys, TEST_KEYS))
);
const RUNNING_VERSION = TEST_RELEASE_TAG.slice('@composio/cli@'.length);

/**
 * An install with no companions whose tag names `installedVersion`, and whose executable is a
 * script that reports `diskVersion`, standing in for the compiled CLI.
 */
const makeInstall = ({
  installedVersion,
  diskVersion,
}: {
  readonly installedVersion: string;
  readonly diskVersion: string;
}) => {
  const installDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'composio-run-version-'));
  const execPath = path.join(installDirectory, 'composio');

  fs.writeFileSync(execPath, `#!/bin/sh\necho ${diskVersion}\n`, { mode: 0o755 });
  fs.writeFileSync(
    path.join(installDirectory, RUN_COMPANION_RELEASE_TAG_FILENAME),
    `@composio/cli@${installedVersion}\n`
  );

  const repair = repairMissingInstalledRunCompanionModules({
    callerImportMetaUrl: 'file:///$bunfs/root/commands.mjs',
    execPath,
    appVersion: RUNNING_VERSION,
    isReleaseBuild: true,
  });

  const readTag = () =>
    fs.readFileSync(path.join(installDirectory, RUN_COMPANION_RELEASE_TAG_FILENAME), 'utf8');

  const cleanUp = Effect.sync(() => fs.rmSync(installDirectory, { recursive: true, force: true }));

  return { installDirectory, repair, readTag, cleanUp };
};

/** A manifest for the running version listing `size` and `sha256` for every archive. */
const signedManifestFiles = (
  key: TestSigningKey,
  { size = TEST_ARCHIVE.byteLength, sha256 = TEST_ARCHIVE_SHA256 } = {}
) =>
  Effect.promise(async () => {
    const text = manifestText({
      version: RUNNING_VERSION,
      channel: 'beta',
      files: TEST_BINARY_ASSET_NAMES.map(name => [name, sha256, size] as const),
    });

    return {
      'cli-release-manifest.txt': text,
      'cli-release-manifest.txt.sig': new Uint8Array(await key.sign(text)),
    };
  });

describe('run companion repair and the installed version', () => {
  afterEach(() => {
    extractZipMock.mockReset();
  });

  layer(RepairServices)(it => {
    it.effect(
      '[Given] an install tagged newer than the running version [Then] repair writes nothing and asks for a restart',
      () => {
        const install = makeInstall({ installedVersion: '0.4.0', diskVersion: '0.4.0' });
        const fetchMock = stubRepairFetch();

        mockArchiveContents();

        return Effect.gen(function* () {
          const error = yield* Effect.flip(install.repair);

          expect(error.message).toContain(
            `composio 0.4.0 is installed, but this process is composio ${RUNNING_VERSION}`
          );
          expect(error.message).toContain('Restart the Composio CLI and try again.');
          expect(fetchMock).not.toHaveBeenCalled();
          expect(fs.readdirSync(install.installDirectory).sort()).toEqual([
            'composio',
            RUN_COMPANION_RELEASE_TAG_FILENAME,
          ]);
          expect(install.readTag()).toBe('@composio/cli@0.4.0\n');
        }).pipe(Effect.ensuring(install.cleanUp));
      }
    );

    it.effect(
      '[Given] a swap that stopped before replacing the running executable [Then] repair restores the running version',
      () => {
        const install = makeInstall({ installedVersion: '0.4.0', diskVersion: RUNNING_VERSION });

        stubRepairFetch();
        mockArchiveContents();

        return Effect.gen(function* () {
          expect(yield* install.repair).toEqual({ repaired: true, releaseTag: TEST_RELEASE_TAG });
          expect(install.readTag()).toBe(`${TEST_RELEASE_TAG}\n`);
          expect(
            fs.existsSync(path.join(install.installDirectory, 'run-helpers-runtime.mjs'))
          ).toBe(true);
        }).pipe(Effect.ensuring(install.cleanUp));
      }
    );

    it.effect(
      '[Given] another update holds the install lock [Then] repair waits for it, then restores nothing',
      () => {
        const install = makeInstall({ installedVersion: RUNNING_VERSION, diskVersion: '' });
        const lockDirectory = path.join(install.installDirectory, INSTALL_LOCK_NAME);

        stubRepairFetch();
        mockArchiveContents();
        fs.mkdirSync(lockDirectory);
        fs.writeFileSync(
          path.join(lockDirectory, installLockOwnerFile('theirs')),
          'token theirs\npid 4242\nhost elsewhere\n'
        );

        // A second at a time, so the repair's file and network work finishes in between.
        const advance = (seconds: number) =>
          Effect.forEach(
            Array.from({ length: seconds }),
            () =>
              TestClock.adjust('1 second').pipe(
                Effect.andThen(Effect.promise(() => new Promise(resolve => setTimeout(resolve, 5))))
              ),
            { discard: true }
          );

        return Effect.gen(function* () {
          const fiber = yield* Effect.forkChild(Effect.flip(install.repair));

          yield* advance(60);
          expect(fiber.pollUnsafe()).toBeUndefined();
          yield* advance(75);
          const error = yield* Fiber.join(fiber);

          expect(error.message).toContain('Another Composio CLI update (process 4242 on elsewhere');
          expect(install.readTag()).toBe(`@composio/cli@${RUNNING_VERSION}\n`);
          expect(
            fs.existsSync(path.join(install.installDirectory, 'run-helpers-runtime.mjs'))
          ).toBe(false);
        }).pipe(Effect.ensuring(install.cleanUp));
      }
    );

    it.effect(
      '[Given] another update takes the lock over while a file is staged [Then] repair renames nothing into place',
      () => {
        const install = makeInstall({ installedVersion: RUNNING_VERSION, diskVersion: '' });
        const ownerFile = path.join(
          install.installDirectory,
          INSTALL_LOCK_NAME,
          installLockOwnerFile('theirs')
        );
        // Simulate lock replacement while repair stages the first support file.
        const takenOverWhileStaging = Layer.effect(
          FileSystem.FileSystem,
          Effect.map(FileSystem.FileSystem, inner =>
            FileSystem.FileSystem.of({
              ...inner,
              copyFile: (from, to) =>
                inner.copyFile(from, to).pipe(
                  Effect.tap(() =>
                    to.includes('.composio-atomic-replace-')
                      ? Effect.sync(() => {
                          const dir = path.dirname(ownerFile);

                          fs.rmSync(dir, { recursive: true });
                          fs.mkdirSync(dir);
                          fs.writeFileSync(ownerFile, 'token theirs\npid 4242\nhost elsewhere\n');
                        })
                      : Effect.void
                  )
                ),
            })
          )
        ).pipe(Layer.provide(BunServices.layer));

        stubRepairFetch();
        mockArchiveContents();

        return Effect.gen(function* () {
          const error = yield* Effect.flip(
            install.repair.pipe(Effect.provide(takenOverWhileStaging))
          );

          expect(error.message).toContain('Another Composio CLI update took over');
          expect(listFilesRecursively(install.installDirectory)).toEqual([
            `${INSTALL_LOCK_NAME}/${installLockOwnerFile('theirs')}`,
            'composio',
            RUN_COMPANION_RELEASE_TAG_FILENAME,
          ]);
        }).pipe(Effect.ensuring(install.cleanUp));
      }
    );

    it.effect('[Given] an install of the running version [Then] repair still restores it', () => {
      const install = makeInstall({ installedVersion: RUNNING_VERSION, diskVersion: '9.9.9' });

      stubRepairFetch();
      mockArchiveContents();

      return Effect.gen(function* () {
        expect(yield* install.repair).toEqual({ repaired: true, releaseTag: TEST_RELEASE_TAG });
        expect(install.readTag()).toBe(`${TEST_RELEASE_TAG}\n`);
      }).pipe(Effect.ensuring(install.cleanUp));
    });

    it.effect(
      '[Given] a release with a signed manifest [Then] repair takes the hash from it over the asset digest',
      () => {
        const install = makeInstall({ installedVersion: RUNNING_VERSION, diskVersion: '' });

        mockArchiveContents();

        return Effect.gen(function* () {
          stubRepairFetch({
            digest: `sha256:${'b'.repeat(64)}`,
            files: yield* signedManifestFiles(betaKey),
          });

          expect(yield* install.repair).toEqual({ repaired: true, releaseTag: TEST_RELEASE_TAG });
        }).pipe(Effect.provide(TestKeyVerifiers), Effect.ensuring(install.cleanUp));
      }
    );

    it.effect.each([
      {
        scenario: 'a manifest signed by an untrusted key',
        files: () => signedManifestFiles(stableKey),
        message: "doesn't match the trusted release keys",
      },
      {
        scenario: 'an archive larger than its signed size',
        files: () => signedManifestFiles(betaKey, { size: 0 }),
        message: 'is larger than its signed size of 0 bytes',
      },
      {
        scenario: 'an archive that does not match its signed hash',
        files: () => signedManifestFiles(betaKey, { sha256: 'c'.repeat(64) }),
        message: "doesn't match its signed SHA-256",
      },
    ])('[Given] $scenario [Then] repair restores nothing', ({ files, message }) => {
      const install = makeInstall({ installedVersion: RUNNING_VERSION, diskVersion: '' });

      mockArchiveContents();

      return Effect.gen(function* () {
        stubRepairFetch({ files: yield* files() });

        const error = yield* Effect.flip(install.repair);

        expect(error.message).toContain(message);
        expect(extractZipMock).not.toHaveBeenCalled();
        expect(install.readTag()).toBe(`${TEST_RELEASE_TAG}\n`);
        expect(fs.readdirSync(install.installDirectory).sort()).toEqual([
          'composio',
          RUN_COMPANION_RELEASE_TAG_FILENAME,
        ]);
      }).pipe(Effect.provide(TestKeyVerifiers), Effect.ensuring(install.cleanUp));
    });
  });
});

describe('loadInstalledCompanionModule', () => {
  layer(RepairServices)(it => {
    it('registers the in-process companion alongside the run preload set', () => {
      expect(RUN_COMPANION_MODULE_BASENAMES).toEqual(
        expect.arrayContaining(['generation-runtime'])
      );
    });

    // From a checkout there is no `.mjs` next to an executable, so the loader
    // has to fall through to the `.ts` source next to `run-companion-modules.ts`.
    // The compiled-binary path (`dist/<name>.mjs` next to `process.execPath`)
    // is covered by the Docker E2E suite, which runs the real binary.
    it.effect('[Given] a source checkout [Then] it loads the module from its .ts source', () =>
      Effect.gen(function* () {
        const generation = yield* loadInstalledCompanionModule<
          typeof import('src/services/generation-runtime')
        >('generation-runtime', ['wrapInlineCodeForRun']);

        expect(generation.wrapInlineCodeForRun('1 + 1')).toBe('return (1 + 1);');
      })
    );

    it.effect('[Given] a module that cannot be loaded [Then] it fails with a typed error', () =>
      Effect.gen(function* () {
        const error = yield* loadInstalledCompanionModule('missing-companion-module', []).pipe(
          Effect.flip
        );

        expect(error._tag).toBe('services/RunCompanionRepairError');
        expect(error.message).toContain('missing-companion-module.mjs');
      })
    );

    it.effect(
      '[Given] a module from another release [Then] it fails with a typed error naming the missing export',
      () =>
        Effect.gen(function* () {
          const error = yield* loadInstalledCompanionModule<{
            readonly wrapInlineCodeForRun: unknown;
            readonly retiredExport: unknown;
          }>('generation-runtime', ['wrapInlineCodeForRun', 'retiredExport']).pipe(Effect.flip);

          expect(error._tag).toBe('services/RunCompanionRepairError');
          expect(error.message).toContain('generation-runtime');
          expect(error.message).toContain('missing retiredExport');
        })
    );
  });
});

describe('Windows compiled companion resolution', () => {
  it.effect('falls back beside the executable for a Windows Bun virtual module', () =>
    Effect.gen(function* () {
      const result = yield* resolveRunCompanionModulePath({
        callerImportMetaUrl: 'file:///B:/~BUN/root/commands.mjs',
        execPath: 'C:\\Users\\Example User\\.composio\\composio.exe',
        relativeNoExtensionFromCaller: '../../services/run-helpers-runtime',
      });

      expect(result).toBe('C:\\Users\\Example User\\.composio\\run-helpers-runtime.mjs');
    }).pipe(Effect.provide(BunPath.layerWin32), Effect.provide(BunServices.layer))
  );
});
