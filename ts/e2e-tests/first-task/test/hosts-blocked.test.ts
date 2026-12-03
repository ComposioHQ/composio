/**
 * The blocked outcomes of a host cell, each as its own HostError with the block attached, and
 * the preflight that predicts them. No key and no network: the host is a stand-in script on
 * PATH that only answers `--version`, and a cell is blocked before anything is downloaded.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as BunServices from '@effect/platform-bun/BunServices';
import { Effect, Layer } from 'effect';
import { FetchHttpClient } from 'effect/http';
import { firstTaskConfig, type HostConfig, type ModelConfig, modelByLabel } from '../src/config';
import { cellNameOf, hostBlockOf } from '../src/hosts/blocked';
import { hostsCacheRoot } from '../src/hosts/home';
import { preflightHost } from '../src/hosts/preflight';
import { hostRunnerLayer, runHostCell } from '../src/hosts/runner';
import { Endpoints, type HostCell, HostError, HostRunner, ModelError } from '../src/services';

const claude = firstTaskConfig.hosts.find(host => host.id === 'claude') as HostConfig;
const USER_KEY = firstTaskConfig.environment.userKeyEnv;

/** A real configured model under a label of its own, so a test never touches a real cell's cache. */
const testModel = (label: string): ModelConfig => ({
  ...(modelByLabel(claude.models[0] ?? '') as ModelConfig),
  label,
});

const cellOf = (label: string, model: ModelConfig = testModel(label)): HostCell => ({
  host: claude,
  model,
  condition: 'plugin',
  userTurns: ['Reply with the single word: ok'],
});

const endpoints = (has: { readonly provider: boolean; readonly userKey: boolean }) =>
  Layer.succeed(
    Endpoints,
    Endpoints.of({
      mode: 'live',
      composioBaseUrl: firstTaskConfig.environment.composioBaseUrl,
      composioWebUrl: firstTaskConfig.environment.composioWebUrl,
      providerBaseUrl: provider => firstTaskConfig.providers[provider].baseUrl,
      providerCredential: provider =>
        has.provider
          ? Effect.succeed('test-provider-credential')
          : Effect.fail(
              new ModelError({
                kind: 'missing-credential',
                model: provider,
                status: null,
                message: 'not set',
              })
            ),
      composioProjectKey: Effect.succeed('test-project-key'),
      composioUserKey: has.userKey
        ? Effect.succeed('test-user-key')
        : Effect.fail(
            new HostError({
              host: 'any',
              kind: 'missing-credential',
              message: `${USER_KEY} is not set`,
            })
          ),
    })
  );

const platform = Layer.mergeAll(BunServices.layer, FetchHttpClient.layer);

const blockOf = async (
  cell: HostCell,
  has: { readonly provider: boolean; readonly userKey: boolean }
) => {
  const error = await Effect.runPromise(
    runHostCell(cell, { composioLogin: 'required', allowMise: false }).pipe(
      Effect.scoped,
      Effect.flip,
      Effect.provide(Layer.mergeAll(platform, endpoints(has)))
    )
  );
  return { error, block: hostBlockOf(error) };
};

const LABELS = [
  'hosts-test-user-key',
  'hosts-test-provider',
  'hosts-test-version',
  'hosts-test-absent',
  'hosts-test-layer',
];

let scratch = '';
const originalPath = process.env.PATH;

/** Puts a stand-in `claude` that reports `version` first on PATH; `null` leaves no host on PATH at all. */
const installStandIn = async (version: string | null): Promise<void> => {
  if (version === null) {
    process.env.PATH = '/usr/bin:/bin';
    return;
  }
  const directory = await mkdtemp(`${scratch}/bin-`);
  await writeFile(`${directory}/${claude.binary}`, `#!/bin/sh\necho "${version} (stand-in)"\n`);
  await chmod(`${directory}/${claude.binary}`, 0o755);
  process.env.PATH = `${directory}:/usr/bin:/bin`;
};

beforeAll(async () => {
  scratch = await mkdtemp(`${tmpdir()}/first-task-hosts-blocked-`);
});

afterAll(async () => {
  process.env.PATH = originalPath;
  await rm(scratch, { recursive: true, force: true });
  for (const label of LABELS) {
    await rm(`${hostsCacheRoot}/${cellNameOf('claude', 'plugin', label)}`, {
      recursive: true,
      force: true,
    });
  }
  await rm(`${hostsCacheRoot}/preflight-claude-plugin`, { recursive: true, force: true });
});

describe('a host cell that cannot run', () => {
  test('no Composio user key: blocked on exactly that, before anything is installed', async () => {
    await installStandIn(claude.version);
    const { error, block } = await blockOf(cellOf('hosts-test-user-key'), {
      provider: true,
      userKey: false,
    });
    expect(error).toBeInstanceOf(HostError);
    expect(error).toMatchObject({ host: 'claude', kind: 'missing-credential' });
    expect(error.message).toContain(USER_KEY);
    expect(block).toMatchObject({
      reason: 'composio-user-key-missing',
      host: 'claude',
      credentialName: USER_KEY,
    });
    const home = `${hostsCacheRoot}/${cellNameOf('claude', 'plugin', 'hosts-test-user-key')}/home`;
    expect(await Bun.file(`${home}/.composio/composio`).exists()).toBe(false);
    expect(await Bun.file(`${home}/.local/bin/composio`).exists()).toBe(false);
  });

  test('no provider credential: the same HostError kind, told apart by its block', async () => {
    await installStandIn(claude.version);
    const { error, block } = await blockOf(cellOf('hosts-test-provider'), {
      provider: false,
      userKey: false,
    });
    expect(error.kind).toBe('missing-credential');
    expect(block).toMatchObject({
      reason: 'provider-credential-missing',
      credentialName: claude.credentialEnv,
    });
    expect(error.message).toContain(claude.credentialEnv);
  });

  test('the installed host is not the configured version', async () => {
    await installStandIn('0.0.1');
    const { error, block } = await blockOf(cellOf('hosts-test-version'), {
      provider: true,
      userKey: true,
    });
    expect(error.kind).toBe('version-mismatch');
    expect(block).toMatchObject({
      reason: 'version-mismatch',
      expected: claude.version,
      observed: '0.0.1',
    });
  });

  test('the host binary is not installed', async () => {
    await installStandIn(null);
    const { error, block } = await blockOf(cellOf('hosts-test-absent'), {
      provider: true,
      userKey: true,
    });
    expect(error.kind).toBe('not-installed');
    expect(block).toMatchObject({ reason: 'binary-not-installed', host: 'claude' });
  });

  test('a model with no catalog ID is refused before the host is looked for', async () => {
    await installStandIn(null);
    const unresolved = firstTaskConfig.models.find(model => model.catalogId === null);
    if (unresolved === undefined) return;
    const { block } = await blockOf(cellOf('unused', unresolved), {
      provider: true,
      userKey: true,
    });
    expect(block).toMatchObject({ reason: 'model-unresolved' });
  });

  test('the HostRunner layer reports the same block', async () => {
    await installStandIn(claude.version);
    const error = await Effect.runPromise(
      Effect.gen(function* () {
        const runner = yield* HostRunner;
        return yield* runner.run(cellOf('hosts-test-layer'));
      }).pipe(
        Effect.scoped,
        Effect.flip,
        Effect.provide(
          hostRunnerLayer({ composioLogin: 'required', allowMise: false }).pipe(
            Layer.provide(Layer.mergeAll(platform, endpoints({ provider: true, userKey: false })))
          )
        )
      )
    );
    expect(hostBlockOf(error)?.reason).toBe('composio-user-key-missing');
  });
});

describe('preflight', () => {
  const preflight = (has: { readonly provider: boolean; readonly userKey: boolean }) =>
    Effect.runPromise(
      preflightHost(claude, 'plugin').pipe(
        Effect.provide(Layer.mergeAll(BunServices.layer, endpoints(has)))
      )
    );

  test('reports an installed host, its version, and every reason a cell would be blocked', async () => {
    await installStandIn('0.0.1');
    const report = await preflight({ provider: true, userKey: false });
    expect(report).toMatchObject({
      host: 'claude',
      condition: 'plugin',
      installed: true,
      source: 'path',
      version: '0.0.1',
      versionMatchesConfig: false,
      providerCredentialPresent: true,
      composioUserKeyPresent: false,
    });
    // The stand-in documents none of the flags the runner passes, and has no plugin command.
    expect(report.canRunUnattended.ok).toBe(false);
    expect(report.canRunUnattended.detail).toContain('--output-format');
    expect(report.pluginInstallable).toBe(false);
    expect(report.models.map(model => model.label)).toEqual([...claude.models]);
    expect(report.blocked).toEqual([
      'version-mismatch',
      'composio-user-key-missing',
      'cannot-run-unattended',
      'setup-failed',
    ]);
  });

  test('reports a host that is not installed without failing', async () => {
    await installStandIn(null);
    const report = await preflight({ provider: false, userKey: false });
    expect(report).toMatchObject({
      installed: false,
      version: null,
      source: null,
      providerCredentialPresent: false,
    });
    expect(report.blocked).toEqual(['binary-not-installed']);
  });
});
