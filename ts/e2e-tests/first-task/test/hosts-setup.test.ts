/**
 * Composio's published setup failing is told apart from the harness failing. The installer,
 * the release archive and its checksums are stand-ins served by a canned HTTP client, so
 * nothing is downloaded: each test runs the real `installCli` over one way setup can break.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as BunServices from '@effect/platform-bun/BunServices';
import { Effect, Layer } from 'effect';
import { HttpClient, HttpClientResponse } from 'effect/http';
import { firstTaskConfig, type HostConfig } from '../src/config';
import { hostBlockOf, publishedSetupFailureOf } from '../src/hosts/blocked';
import { createLayout, hostsCacheRoot, installCli, releaseArchiveName } from '../src/hosts/home';
import { type HostInventory, pluginSetupFault } from '../src/hosts/inventory';
import { blockFromHostError } from '../src/run/classify';
import type { HostError } from '../src/services';

const claude = firstTaskConfig.hosts.find(host => host.id === 'claude') as HostConfig;
const { installer, releaseTag } = firstTaskConfig.cli;
const VERSION = releaseTag.replace(/^.*@/, '');
const CELLS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map(name => `hosts-test-setup-${name}`);

let scratch = '';
let archive = new Uint8Array(new ArrayBuffer(0));

const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

beforeAll(async () => {
  scratch = await mkdtemp(`${tmpdir()}/first-task-hosts-setup-`);
  const name = releaseArchiveName().replace(/\.zip$/, '');
  await mkdir(`${scratch}/zip/${name}`, { recursive: true });
  await writeFile(`${scratch}/zip/${name}/composio`, '#!/bin/sh\necho stand-in\n');
  const zipped = Bun.spawnSync(['/usr/bin/zip', '-qr', `${scratch}/${name}.zip`, name], {
    cwd: `${scratch}/zip`,
  });
  if (zipped.exitCode !== 0) throw new Error('the stand-in release archive was not built');
  const file = await readFile(`${scratch}/${name}.zip`);
  archive = new Uint8Array(new ArrayBuffer(file.byteLength));
  archive.set(file);
});

afterAll(async () => {
  await rm(scratch, { recursive: true, force: true });
  for (const cell of CELLS) await rm(`${hostsCacheRoot}/${cell}`, { recursive: true, force: true });
});

interface Published {
  /** The installer script the documented URL serves; null answers 503. */
  readonly installer: string | null;
  /** The sha256 the release's checksums.txt publishes for the archive. */
  readonly checksum?: string;
}

/** Serves the release assets and the installer; any other URL is a 404. */
const published = (served: Published) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request, url) =>
      Effect.sync(() => {
        const target = url.toString();
        const reply = (body: BodyInit, status = 200) =>
          HttpClientResponse.fromWeb(request, new Response(body, { status }));
        if (target.endsWith('/checksums.txt')) {
          return reply(`${served.checksum ?? sha256(archive)}  ${releaseArchiveName()}\n`);
        }
        if (target.endsWith(`/${releaseArchiveName()}`)) return reply(archive);
        if (target === installer) {
          return served.installer === null ? reply('unavailable', 503) : reply(served.installer);
        }
        return reply('not found', 404);
      })
    )
  );

/** An installer that leaves a `composio` entry point which runs `body`. */
const installing = (body: string): string =>
  [
    'mkdir -p "$HOME/.composio" "$HOME/.local/bin"',
    `cat > "$HOME/.composio/composio" <<'EOF'`,
    '#!/bin/sh',
    body,
    'EOF',
    'chmod +x "$HOME/.composio/composio"',
    'ln -sf "$HOME/.composio/composio" "$HOME/.local/bin/composio"',
  ].join('\n');

const install = (cell: string, served: Published) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const layout = yield* createLayout(claude.id, `hosts-test-setup-${cell}`);
      return yield* installCli({
        layout,
        host: claude,
        condition: 'plugin',
        composio: {
          baseUrl: firstTaskConfig.environment.composioBaseUrl,
          webUrl: firstTaskConfig.environment.composioWebUrl,
          userKey: null,
        },
        releaseCacheRoot: `${scratch}/release-${cell}`,
      });
    }).pipe(
      Effect.scoped,
      Effect.result,
      Effect.provide(Layer.mergeAll(BunServices.layer, published(served)))
    )
  );

const failureOf = async (cell: string, served: Published): Promise<HostError> => {
  const result = await install(cell, served);
  if (result._tag === 'Success') throw new Error(`setup ${cell} was expected to fail`);
  return result.failure;
};

describe("Composio's published setup failing is a product failure", () => {
  test('the stand-in release and installer install cleanly, so the failures below are the planted ones', async () => {
    const result = await install('a', { installer: installing(`echo "${VERSION}"`) });
    expect(result._tag).toBe('Success');
    if (result._tag === 'Success') {
      expect(result.success).toMatchObject({ releaseTag, version: VERSION });
      expect(result.success.release.archiveMatchesChecksum).toBe(true);
    }
  });

  test('the installer exits non-zero', async () => {
    const error = await failureOf('b', {
      installer: 'echo "error: unsupported platform" >&2\nexit 3',
    });
    const block = publishedSetupFailureOf(error);
    expect(block).toMatchObject({ step: 'composio-installer', publishedSetup: true });
    expect(block?.observed).toContain('exited 3');
    expect(block?.evidence).toContain('unsupported platform');
  });

  test('the installer exits 0 and leaves no binary', async () => {
    const error = await failureOf('c', { installer: 'echo "Installed composio"' });
    expect(publishedSetupFailureOf(error)).toMatchObject({ step: 'composio-binary' });
  });

  test('the installed CLI fails its version check', async () => {
    const error = await failureOf('d', {
      installer: installing('echo "composio: cannot execute binary file" >&2\nexit 126'),
    });
    const block = publishedSetupFailureOf(error);
    expect(block).toMatchObject({ step: 'composio-version' });
    expect(block?.observed).toContain('exited 126');
  });

  test('the installed CLI reports another version than the one asked for', async () => {
    const error = await failureOf('e', { installer: installing('echo "0.0.1"') });
    const block = publishedSetupFailureOf(error);
    expect(block).toMatchObject({ step: 'composio-version' });
    expect(block?.observed).toContain('@composio/cli@0.0.1');
    // This is not the host's version, so it is not a version-mismatch block.
    expect(error.kind).toBe('setup-failed');
  });

  test('the release archive does not match its published checksum', async () => {
    const error = await failureOf('f', {
      installer: installing(`echo "${VERSION}"`),
      checksum: 'f'.repeat(64),
    });
    const block = publishedSetupFailureOf(error);
    expect(block).toMatchObject({ step: 'release-checksum' });
    expect(block?.observed).toContain(sha256(archive));
  });
});

describe('the harness failing during setup stays blocked', () => {
  test('the installer could not reach the release', async () => {
    const error = await failureOf('g', {
      installer: 'echo "curl: (6) Could not resolve host: github.com" >&2\nexit 6',
    });
    expect(publishedSetupFailureOf(error)).toBeNull();
    expect(hostBlockOf(error)).toMatchObject({ step: 'composio-installer-network' });
    expect(blockFromHostError(error).reason).toBe('environment-unreachable');
  });

  test('the installer script could not be downloaded', async () => {
    const error = await failureOf('h', { installer: null });
    expect(publishedSetupFailureOf(error)).toBeNull();
    expect(hostBlockOf(error)).toMatchObject({ step: 'composio-installer-download' });
    expect(blockFromHostError(error).reason).toBe('environment-unreachable');
  });
});

describe('plugin setup checked against what the host lists', () => {
  const inventory = (plugins: HostInventory['plugins'], listed = true): HostInventory => ({
    listed,
    plugins,
    marketplaces: [],
    skills: [],
    hooks: [],
    mcpServers: [],
    shellProfiles: [],
  });
  const plugin = (enabled: boolean): HostInventory['plugins'][number] => ({
    id: 'composio@composio',
    version: '0.2.4',
    revision: null,
    enabled,
  });

  test('a default install that left no enabled plugin is a plugin-setup failure', () => {
    expect(pluginSetupFault('plugin', 'composio@composio', inventory([]))).toMatchObject({
      step: 'plugin-setup',
    });
    expect(
      pluginSetupFault('plugin', 'composio@composio', inventory([plugin(false)]))?.detail
    ).toContain('disabled');
    expect(pluginSetupFault('plugin', 'composio@composio', inventory([plugin(true)]))).toBeNull();
  });

  test('an opt-out that installed the plugin anyway is a plugin-opt-out failure', () => {
    expect(
      pluginSetupFault('no-plugin', 'composio@composio', inventory([plugin(true)]))
    ).toMatchObject({ step: 'plugin-opt-out' });
    expect(pluginSetupFault('no-plugin', 'composio@composio', inventory([]))).toBeNull();
  });

  test('a host with no plugin, or one whose listing could not be read, is not judged', () => {
    expect(pluginSetupFault('default', null, inventory([]))).toBeNull();
    expect(pluginSetupFault('plugin', 'composio@composio', inventory([], false))).toBeNull();
  });
});
