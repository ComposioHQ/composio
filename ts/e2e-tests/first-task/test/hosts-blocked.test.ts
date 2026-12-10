/**
 * The blocked outcomes of a host variant, each as its own HostError with the block attached, and
 * the preflight that predicts them. No key and no network: the host is a stand-in script on
 * PATH that only answers `--version`, and a variant is blocked before anything is downloaded.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { chmod, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as BunServices from '@effect/platform-bun/BunServices';
import { Effect, Layer } from 'effect';
import { FetchHttpClient } from 'effect/http';
import { firstTaskConfig, type HostConfig, type ModelConfig, modelByLabel } from '../src/config';
import { variantNameOf, hostBlockOf } from '../src/hosts/blocked';
import { hostsCacheRoot } from '../src/hosts/home';
import { preflightHost } from '../src/hosts/preflight';
import { type HostRunOptions, hostRunnerLayer, runHostVariant } from '../src/hosts/runner';
import { Endpoints, type HostVariant, HostError, HostRunner, ModelError } from '../src/services';
import { UNLISTED_TERRA } from './unresolved-models';

/** The configured host with this ID, failing the test file when the config has none. */
const configuredHost = (id: HostConfig['id']): HostConfig => {
  const host = firstTaskConfig.hosts.find(each => each.id === id);

  if (host === undefined) throw new Error(`the config has no ${id} host`);

  return host;
};

const claude = configuredHost('claude');
const USER_KEY = firstTaskConfig.environment.userKeyEnv;

/**
 * The host at a version nobody has installed. A host that is not on PATH is still found when an
 * earlier run left the pinned version under `.cache/hosts/_tools`, so only a version that was
 * never installed is absent on every machine. No test here allows mise, and none has it on PATH.
 */
const absentClaude: HostConfig = { ...claude, version: '0.0.0-never-installed' };

/** A real configured model under a label of its own, so a test never touches a real variant's cache. */
const testModel = (label: string): ModelConfig => {
  const model = modelByLabel(claude.models[0] ?? '');

  if (model === undefined) throw new Error('the claude host has no configured model');

  return { ...model, label };
};

const variantOf = (
  label: string,
  model: ModelConfig = testModel(label),
  host: HostConfig = claude
): HostVariant => ({
  host,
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
  variant: HostVariant,
  has: { readonly provider: boolean; readonly userKey: boolean }
) => {
  const error = await Effect.runPromise(
    runHostVariant(variant, { composioLogin: 'required', allowMise: false }).pipe(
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
  'hosts-test-shared',
];

/** The directories of the runs kept under one name in `.cache/hosts`. */
const runsUnder = async (name: string): Promise<ReadonlyArray<string>> =>
  (await readdir(`${hostsCacheRoot}/${name}`)).map(run => `${hostsCacheRoot}/${name}/${run}`);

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

/** Removes what these tests leave in `.cache/hosts`. Run first too: the tests count a variant's runs. */
const removeRuns = async (): Promise<void> => {
  for (const label of LABELS) {
    await rm(`${hostsCacheRoot}/${variantNameOf('claude', 'plugin', label)}`, {
      recursive: true,
      force: true,
    });
  }

  await rm(`${hostsCacheRoot}/preflight-claude-plugin`, { recursive: true, force: true });
};

beforeAll(async () => {
  scratch = await mkdtemp(`${tmpdir()}/first-task-hosts-blocked-`);
  await removeRuns();
});

afterAll(async () => {
  process.env.PATH = originalPath;
  await rm(scratch, { recursive: true, force: true });
  await removeRuns();
});

describe('a host variant that cannot run', () => {
  test('no Composio user key: blocked on exactly that, before anything is installed', async () => {
    await installStandIn(claude.version);
    const { error, block } = await blockOf(variantOf('hosts-test-user-key'), {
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
    // The installer leaves a log whenever it runs.
    const runs = await runsUnder(variantNameOf('claude', 'plugin', 'hosts-test-user-key'));

    expect(runs).toHaveLength(1);
    expect(await readdir(`${runs[0]}/logs`)).toEqual([]);
  });

  test('runs of the same host, condition and model each get a directory of their own', async () => {
    await installStandIn(claude.version);
    const variant = variantOf('hosts-test-shared');
    const has = { provider: true, userKey: false };
    const blocks = await Promise.all([
      blockOf(variant, has),
      blockOf(variant, has),
      blockOf(variant, has),
    ]);

    // Each run got as far as checking the host in its own directory: none lost it to another.
    expect(blocks.map(({ block }) => block?.reason)).toEqual(
      blocks.map(() => 'composio-user-key-missing')
    );
    const runs = await runsUnder(variantNameOf('claude', 'plugin', 'hosts-test-shared'));

    expect(runs).toHaveLength(3);

    for (const run of runs) expect(await readdir(run)).toEqual(['logs']);
  });

  test('no provider credential: the same HostError kind, told apart by its block', async () => {
    await installStandIn(claude.version);
    const { error, block } = await blockOf(variantOf('hosts-test-provider'), {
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
    const { error, block } = await blockOf(variantOf('hosts-test-version'), {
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
    const { error, block } = await blockOf(
      variantOf('hosts-test-absent', testModel('hosts-test-absent'), absentClaude),
      {
        provider: true,
        userKey: true,
      }
    );

    expect(error.kind).toBe('not-installed');
    expect(block).toMatchObject({ reason: 'binary-not-installed', host: 'claude' });
  });

  test('a model with no catalog ID is refused before the host is looked for', async () => {
    await installStandIn(null);
    const { block } = await blockOf(variantOf('unused', UNLISTED_TERRA), {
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

        return yield* runner.run(variantOf('hosts-test-layer'));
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
  const preflight = (
    has: { readonly provider: boolean; readonly userKey: boolean },
    host: HostConfig = claude
  ) =>
    Effect.runPromise(
      preflightHost(host, 'plugin').pipe(
        Effect.provide(Layer.mergeAll(BunServices.layer, endpoints(has)))
      )
    );

  test('reports an installed host, its version, and every reason a variant would be blocked', async () => {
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
    const report = await preflight({ provider: false, userKey: false }, absentClaude);

    expect(report).toMatchObject({
      installed: false,
      version: null,
      source: null,
      providerCredentialPresent: false,
    });
    expect(report.blocked).toEqual(['binary-not-installed']);
  });
});
