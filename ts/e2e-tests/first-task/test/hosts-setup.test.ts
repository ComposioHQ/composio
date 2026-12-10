/**
 * Composio's published setup failing is told apart from the harness failing. The installer,
 * the release archive and its checksums are stand-ins served by a canned HTTP client, so
 * nothing is downloaded: each test runs the real `installCli` over one way setup can break.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as BunServices from '@effect/platform-bun/BunServices';
import { Effect, Layer } from 'effect';
import { HttpClient, HttpClientResponse } from 'effect/http';
import { firstTaskConfig, type HostConfig } from '../src/config';
import { hostBlockOf, publishedSetupFailureOf } from '../src/hosts/blocked';
import {
  createLayout,
  hostsCacheRoot,
  installCli,
  packageRoot,
  releaseArchiveName,
  releaseFacts,
} from '../src/hosts/home';
import { type HostInventory, pluginSetupFault } from '../src/hosts/inventory';
import { blockFromHostError } from '../src/run/classify';
import type { HostError } from '../src/services';

/** The configured host with this ID, failing the test file when the config has none. */
const configuredHost = (id: HostConfig['id']): HostConfig => {
  const host = firstTaskConfig.hosts.find(each => each.id === id);

  if (host === undefined) throw new Error(`the config has no ${id} host`);

  return host;
};

const claude = configuredHost('claude');
const { installer, releaseTag } = firstTaskConfig.cli;
const VERSION = releaseTag.replace(/^.*@/, '');
const VARIANTS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm'].map(
  name => `hosts-test-setup-${name}`
);
/** The executable the stand-in release publishes, which is also what a faithful installer leaves. */
const RELEASED_BODY = `echo "${VERSION}"`;
const RELEASED_BINARY = `#!/bin/sh\n${RELEASED_BODY}\n`;

let scratch = '';
let archive = new Uint8Array(new ArrayBuffer(0));

const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

const archiveFor = async (binary: string) => {
  const directory = await mkdtemp(`${scratch}/archive-`);
  const name = releaseArchiveName().replace(/\.zip$/, '');

  await mkdir(`${directory}/${name}`);
  await writeFile(`${directory}/${name}/composio`, binary);
  const zipped = Bun.spawnSync(['/usr/bin/zip', '-qr', `${name}.zip`, name], {
    cwd: directory,
  });

  if (zipped.exitCode !== 0) throw new Error('the stand-in release archive was not built');

  return new Uint8Array(await readFile(`${directory}/${name}.zip`));
};

beforeAll(async () => {
  scratch = await mkdtemp(`${tmpdir()}/first-task-hosts-setup-`);
  archive = await archiveFor(RELEASED_BINARY);
});

afterAll(async () => {
  await rm(scratch, { recursive: true, force: true });

  for (const variant of VARIANTS)
    await rm(`${hostsCacheRoot}/${variant}`, { recursive: true, force: true });
});

interface Published {
  /** The installer script the documented URL serves; null answers 503. */
  readonly installer: string | null;
  /** The sha256 the release's checksums.txt publishes for the archive. */
  readonly checksum?: string;
  readonly archive?: Uint8Array<ArrayBuffer>;
}

/** Serves the release assets and the installer; any other URL is a 404. `requested` collects every URL asked for. */
const published = (served: Published, requested: Array<string> = []) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request, url) =>
      Effect.sync(() => {
        const target = url.toString();
        const release = served.archive ?? archive;

        requested.push(target);

        const reply = (body: BodyInit, status = 200) =>
          HttpClientResponse.fromWeb(request, new Response(body, { status }));

        if (target.endsWith('/checksums.txt')) {
          return reply(`${served.checksum ?? sha256(release)}  ${releaseArchiveName()}\n`);
        }

        if (target.endsWith(`/${releaseArchiveName()}`)) return reply(release);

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

const install = (variant: string, served: Published) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const layout = yield* createLayout(claude.id, `hosts-test-setup-${variant}`);

      return yield* installCli({
        layout,
        host: claude,
        condition: 'plugin',
        composio: {
          baseUrl: firstTaskConfig.environment.composioBaseUrl,
          webUrl: firstTaskConfig.environment.composioWebUrl,
          userKey: null,
        },
        releaseCacheRoot: `${scratch}/release-${variant}`,
      });
    }).pipe(
      Effect.scoped,
      Effect.result,
      Effect.provide(Layer.mergeAll(BunServices.layer, published(served)))
    )
  );

const failureOf = async (variant: string, served: Published): Promise<HostError> => {
  const result = await install(variant, served);

  if (result._tag === 'Success') throw new Error(`setup ${variant} was expected to fail`);

  return result.failure;
};

describe("Composio's published setup failing is a product failure", () => {
  test('the stand-in release and installer install cleanly, so the failures below are the planted ones', async () => {
    const result = await install('a', { installer: installing(RELEASED_BODY) });

    expect(result._tag).toBe('Success');

    if (result._tag === 'Success') {
      expect(result.success).toMatchObject({
        releaseTag,
        version: VERSION,
        binarySha256: sha256(new TextEncoder().encode(RELEASED_BINARY)),
        binaryMatchesRelease: true,
      });
      expect(result.success.release.archiveMatchesChecksum).toBe(true);
    }
  });

  test('a finished run keeps its logs and gives its home back', async () => {
    const result = await install('j', { installer: installing(RELEASED_BODY) });

    if (result._tag !== 'Success') throw new Error('setup j was expected to succeed');

    const root = result.success.binaryPath.replace(/\/home\/\.composio\/composio$/, '');

    // The run happened outside the repository, and its home is gone.
    expect(root.startsWith(packageRoot)).toBe(false);
    expect(existsSync(root)).toBe(false);
    // Its logs were kept under .cache, in a directory of the same run name.
    const runs = await readdir(`${hostsCacheRoot}/hosts-test-setup-j`);

    expect(runs).toEqual([root.slice(root.lastIndexOf('/') + 1)]);
    const kept = `${hostsCacheRoot}/hosts-test-setup-j/${runs[0]}`;

    expect(await readdir(kept)).toEqual(['logs']);
    expect(await readdir(`${kept}/logs`)).toEqual(['composio-installer.log']);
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

  test("the installer finds the CLI's update check already done", async () => {
    // A variant's first `composio` command would otherwise ask GitHub for the release list.
    const result = await install('l', {
      installer: `test -f "$HOME/.composio/update-check.json" || exit 9\n${installing(RELEASED_BODY)}`,
    });

    expect(result._tag).toBe('Success');
  });

  test('the installer exits 0 and leaves no binary', async () => {
    const error = await failureOf('c', { installer: 'echo "Installed composio"' });

    expect(publishedSetupFailureOf(error)).toMatchObject({ step: 'composio-binary' });
  });

  test('the installed CLI fails its version check', async () => {
    const body = 'echo "composio: cannot execute binary file" >&2\nexit 126';
    const error = await failureOf('d', {
      installer: installing(body),
      archive: await archiveFor(`#!/bin/sh\n${body}\n`),
    });
    const block = publishedSetupFailureOf(error);

    expect(block).toMatchObject({ step: 'composio-version' });
    expect(block?.observed).toContain('exited 126');
  });

  test('the installed CLI reports another version than the one asked for', async () => {
    const body = 'echo "0.0.1"';
    const error = await failureOf('e', {
      installer: installing(body),
      archive: await archiveFor(`#!/bin/sh\n${body}\n`),
    });
    const block = publishedSetupFailureOf(error);

    expect(block).toMatchObject({ step: 'composio-version' });
    expect(block?.observed).toContain('@composio/cli@0.0.1');
    // This is not the host's version, so it is not a version-mismatch block.
    expect(error.kind).toBe('setup-failed');
  });

  test('the installed CLI reports the version asked for and is not the released executable', async () => {
    const other = `${RELEASED_BODY}\n# built from other sources`;
    const error = await failureOf('i', { installer: installing(other) });
    const block = publishedSetupFailureOf(error);

    expect(block).toMatchObject({ step: 'composio-binary-checksum', publishedSetup: true });
    expect(block?.observed).toContain(sha256(new TextEncoder().encode(`#!/bin/sh\n${other}\n`)));
    expect(block?.observed).toContain(sha256(new TextEncoder().encode(RELEASED_BINARY)));
    expect(error.kind).toBe('setup-failed');
  });

  test('the harness rejects an unrelated PATH entry point before executing it', async () => {
    const marker = `${scratch}/entry-executed`;
    const error = await failureOf('m', {
      installer: [
        installing(RELEASED_BODY),
        'rm "$HOME/.local/bin/composio"',
        'cat > "$HOME/.local/bin/composio" <<\'EOF\'',
        '#!/bin/sh',
        `touch '${marker}'`,
        RELEASED_BODY,
        'EOF',
        'chmod +x "$HOME/.local/bin/composio"',
      ].join('\n'),
    });
    const block = publishedSetupFailureOf(error);

    expect(block).toMatchObject({ step: 'composio-binary-checksum' });
    expect(block?.observed).toContain('composio on the variant PATH must resolve');
    expect(existsSync(marker)).toBe(false);
  });

  test('the release archive does not match its published checksum', async () => {
    const error = await failureOf('f', {
      installer: installing(RELEASED_BODY),
      checksum: 'f'.repeat(64),
    });
    const block = publishedSetupFailureOf(error);

    expect(block).toMatchObject({ step: 'release-checksum' });
    expect(block?.observed).toContain(sha256(archive));
  });
});

describe('the release checked by variants that start together', () => {
  test('is downloaded once, and every variant reads the same facts', async () => {
    const cacheRoot = `${scratch}/release-shared`;
    const requested: Array<string> = [];
    const facts = await Effect.runPromise(
      Effect.all(
        Array.from({ length: 6 }, () => releaseFacts(claude.id, cacheRoot)),
        { concurrency: 'unbounded' }
      ).pipe(
        Effect.provide(Layer.mergeAll(BunServices.layer, published({ installer: null }, requested)))
      )
    );

    expect(facts).toHaveLength(6);

    for (const each of facts) {
      expect(each).toEqual({
        releaseTag,
        archiveName: releaseArchiveName(),
        checksumLine: `${sha256(archive)}  ${releaseArchiveName()}`,
        archiveSha256: sha256(archive),
        archiveMatchesChecksum: true,
        binarySha256: sha256(new TextEncoder().encode(RELEASED_BINARY)),
      });
    }

    expect(requested.filter(target => target.endsWith(`/${releaseArchiveName()}`))).toHaveLength(1);
    // Nothing of the preparation is left next to the cached facts.
    const [tag] = await readdir(`${cacheRoot}/release`);

    expect(await readdir(`${cacheRoot}/release/${tag}`)).toEqual(['facts.json']);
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

  test("GitHub's API refused the release on its rate limit", async () => {
    const error = await failureOf('k', {
      installer: [
        installing(RELEASED_BODY),
        'echo "Composio setup was unsuccessful. Installing the Claude Code CLI skill failed: Release @composio/cli@0.6.5 not found (HTTP 403)." >&2',
        'echo "error: Composio CLI was installed, but agent plugin setup failed." >&2',
        'exit 1',
      ].join('\n'),
    });

    expect(publishedSetupFailureOf(error)).toBeNull();
    expect(hostBlockOf(error)).toMatchObject({ step: 'composio-installer-github-rate-limit' });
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
    expect(pluginSetupFault('skills', null, inventory([]))).toBeNull();
    expect(pluginSetupFault('plugin', 'composio@composio', inventory([], false))).toBeNull();
  });
});
