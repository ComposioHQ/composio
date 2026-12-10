/**
 * The row of a host variant, from what the host run reported: a broken published setup is a
 * failure at the funnel's first step, a session that was not the variant's condition is blocked
 * with what the session said, and the time to the first correct answer is the wall clock of the
 * turns. No key, no network and no host: a stand-in drives the variant with parsed fixture streams.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as BunServices from '@effect/platform-bun/BunServices';
import { Effect, Layer, Schema } from 'effect';
import { FetchHttpClient } from 'effect/http';
import { firstRunWithoutLogin } from '../src/cases/first-run';
import { sourceHashOf } from '../src/cases/index';
import { firstTaskConfig } from '../src/config';
import { Row } from '../src/domain';
import { JudgeEndpoints } from '../src/endpoints';
import {
  binaryNotInstalled,
  publishedSetupFailed,
  setupFailed,
  versionMismatch,
} from '../src/hosts/blocked';
import { CONDITION_ARTIFACTS, conditionStateOf } from '../src/hosts/condition';
import { describeCases, planMatrix, type PlannedVariant } from '../src/plan';
import { RUN_CASES } from '../src/run/variants';
import type { BatchContext } from '../src/run/context';
import { parseCodexStream } from '../src/hosts/codex-stream';
import { subjectCostOf } from '../src/report/metrics';
import { runHostRow } from '../src/run/host-variant';
import { Endpoints, type EndpointsShape, type HostError, type HostRun } from '../src/services';
import { type FixtureHost, traceOfStream } from './fixtures/hosts/load';

let results = '';

beforeAll(async () => {
  results = await mkdtemp(`${tmpdir()}/first-task-host-variant-`);
});

afterAll(async () => {
  await rm(results, { recursive: true, force: true });
});

const endpoints: EndpointsShape = {
  mode: 'live',
  composioBaseUrl: firstTaskConfig.environment.composioBaseUrl,
  composioWebUrl: firstTaskConfig.environment.composioWebUrl,
  providerBaseUrl: provider => firstTaskConfig.providers[provider].baseUrl,
  providerCredential: () => Effect.succeed('test-provider-credential'),
  composioProjectKey: Effect.succeed('test-project-key'),
  composioUserKey: Effect.succeed('test-user-key'),
};

const services = Layer.mergeAll(
  BunServices.layer,
  FetchHttpClient.layer,
  Layer.succeed(Endpoints, Endpoints.of(endpoints)),
  Layer.succeed(JudgeEndpoints, JudgeEndpoints.of(endpoints))
);

const context = (): BatchContext => ({
  batchId: 'host-variant-test',
  startedAt: '2026-12-03T00:00:00.000Z',
  mode: 'live',
  repoSha: 'test',
  packageRoot: results,
  resultsRoot: results,
  fixturesRoot: results,
  gate: () => null,
  aimockVersion: 'test',
  progress: () => {},
});

/** The first-run variant of a host: its published-setup condition, its cheapest model, no login. */
const variantOf = (host: FixtureHost): PlannedVariant => {
  const variant = planMatrix(describeCases(RUN_CASES).descriptors, {
    filters: { case: [firstRunWithoutLogin.id], host: [host] },
  }).variants[0];

  if (variant === undefined) throw new Error(`no first-run variant is planned for ${host}`);

  return variant;
};

const rowOf = (host: FixtureHost, outcome: Effect.Effect<HostRun, HostError>): Promise<Row> =>
  Effect.runPromise(
    runHostRow({
      variant: variantOf(host),
      kase: firstRunWithoutLogin,
      context: context(),
      caseSourceHash: sourceHashOf(firstRunWithoutLogin),
      drive: () => outcome,
    }).pipe(Effect.provide(services))
  );

/** What the runner reports about the condition of a Claude Code plugin variant. */
const pluginArtifacts = (loaded: string): Record<string, string> => ({
  host: 'claude',
  condition: 'plugin',
  [CONDITION_ARTIFACTS.pluginId]: 'composio@composio',
  [CONDITION_ARTIFACTS.pluginLoaded]: loaded,
  [CONDITION_ARTIFACTS.pluginLoadedSource]: "the session's own init event",
  [CONDITION_ARTIFACTS.permissionMode]: 'dontAsk + allowedTools=Bash,WebSearch,WebFetch',
  [CONDITION_ARTIFACTS.sessionPermissionMode]: 'dontAsk',
  [CONDITION_ARTIFACTS.conditionDifferences]: '["skill:composio-cli","hook:settings:SessionStart"]',
  sessionPlugins: loaded === 'true' ? '["composio@composio#0.2.4"]' : '[]',
  pluginInstalled: 'true',
  pluginEnabled: 'true',
});

const ran = async (
  host: FixtureHost,
  stream: string,
  artifacts: Record<string, string>,
  turnTimings?: HostRun['turnTimings']
): Promise<HostRun> => ({
  trace: await traceOfStream(host, stream),
  artifacts,
  cliExitStatus: 1,
  observedModelId: null,
  costReported: null,
  ...(turnTimings === undefined ? {} : { turnTimings }),
});

describe('a published setup that failed', () => {
  test.each([
    ['composio-installer', 'the published installer exited 3'],
    ['composio-binary', 'the installer exited 0 but left no ~/.composio/composio'],
    ['composio-version', '`composio --version` exited 2 through the installed entry point'],
    ['composio-binary-checksum', 'the installed executable hashes to aa; the release holds bb'],
    ['release-checksum', 'the archive hashes to aa, the release publishes bb'],
    [
      'plugin-setup',
      'the installer exited 0 and the host lists composio@composio as not installed',
    ],
  ] as const)('%s is a failed row whose funnel stops at setup', async (step, detail) => {
    const row = await rowOf(
      'claude',
      Effect.fail(publishedSetupFailed('claude', step, detail, 'error: unsupported platform'))
    );

    expect(row.status).toBe('failed');
    expect(row.blocked).toBeNull();
    expect(row.funnel).toEqual({
      setup: false,
      discovery: null,
      correctTool: null,
      execution: null,
      groundedAnswer: null,
    });
    expect(row.turns[0]).toMatchObject({ passed: false, firstFailedOperation: `setup:${step}` });
    expect(row.turns[0]?.checks[0]?.evidence).toContain(detail);
    expect(row.statusDetail).toContain(step);
    expect(row.artifacts).toMatchObject({ setupStep: step, host: 'claude', condition: 'plugin' });
    expect(row.artifacts.cliInstallCommand).toContain(firstTaskConfig.cli.releaseTag);
    expect(() => Schema.decodeUnknownSync(Row)(row)).not.toThrow();
  });

  test('a harness or network failure during setup stays blocked', async () => {
    const offline = await rowOf(
      'claude',
      Effect.fail(
        setupFailed('claude', 'composio-installer-network', 'curl: (6) Could not resolve host')
      )
    );

    expect(offline).toMatchObject({
      status: 'blocked',
      blocked: { reason: 'environment-unreachable' },
    });
    expect(offline.funnel.setup).toBeNull();
    const absent = await rowOf(
      'claude',
      Effect.fail(binaryNotInstalled('claude', 'claude', 'not on PATH'))
    );

    expect(absent.blocked?.reason).toBe('host-not-installed');
  });

  test('a host at another version than the config pins has its own reason', async () => {
    const row = await rowOf('claude', Effect.fail(versionMismatch('claude', '2.1.335', '2.0.0')));

    expect(row).toMatchObject({ status: 'blocked', blocked: { reason: 'host-version-mismatch' } });
    expect(row.blocked?.evidence).toContain('2.0.0');
  });
});

describe('the condition the session reported', () => {
  test('a plugin variant whose session loaded no plugin is blocked with the session evidence', async () => {
    const row = await rowOf(
      'claude',
      Effect.promise(() => ran('claude', 'first-run-login', pluginArtifacts('false')))
    );

    expect(row).toMatchObject({
      status: 'blocked',
      blocked: { reason: 'condition-not-established' },
    });
    expect(row.blocked?.detail).toContain('plugin');
    expect(row.blocked?.detail).toContain('not loaded');
    expect(row.blocked?.evidence).toContain('pluginLoadedInSession=false');
    expect(row.blocked?.evidence).toContain('sessionPlugins=[]');
    // The run is kept as evidence and is not graded.
    expect(row.turns).toEqual([]);
    expect(row.traceRef).not.toBeNull();
    expect(row.usage.toolCalls).toBe(2);
  });

  test('a session that does not say whether the plugin loaded is blocked too', async () => {
    const row = await rowOf(
      'claude',
      Effect.promise(() => ran('claude', 'first-run-login', pluginArtifacts('unknown')))
    );

    expect(row.blocked).toMatchObject({ reason: 'condition-not-established' });
    expect(row.blocked?.detail).toContain('could not be confirmed');
  });

  test('a session that matches the condition is graded', async () => {
    const row = await rowOf(
      'claude',
      Effect.promise(() => ran('claude', 'first-run-login', pluginArtifacts('true')))
    );

    expect(row).toMatchObject({ status: 'passed', blocked: null });
  });

  test('the report can read plugin state, permission mode and the other differences', () => {
    expect(conditionStateOf('plugin', pluginArtifacts('true'))).toMatchObject({
      established: true,
      pluginId: 'composio@composio',
      pluginLoaded: 'true',
      pluginLoadedSource: "the session's own init event",
      permissionMode: 'dontAsk + allowedTools=Bash,WebSearch,WebFetch',
      sessionPermissionMode: 'dontAsk',
      conditionDifferences: ['skill:composio-cli', 'hook:settings:SessionStart'],
    });
    expect(conditionStateOf('no-plugin', pluginArtifacts('true')).established).toBe(false);
    expect(conditionStateOf('no-plugin', pluginArtifacts('false')).established).toBe(true);
    expect(
      conditionStateOf('skills', { [CONDITION_ARTIFACTS.pluginLoaded]: 'not-applicable' })
    ).toMatchObject({ established: true, pluginId: null, conditionDifferences: [] });
    expect(conditionStateOf('plugin', {})).toMatchObject({
      established: false,
      pluginLoaded: 'unknown',
      pluginLoadedSource: 'not reported by host',
    });
  });
});

describe('time and call counts on a host', () => {
  test('time to the first correct answer is the wall clock of the turns', async () => {
    const row = await rowOf(
      'claude',
      Effect.promise(() =>
        ran('claude', 'first-run-login', pluginArtifacts('true'), [
          { turn: 1, startedAtMs: 1_000, endedAtMs: 43_500 },
        ])
      )
    );

    expect(row.status).toBe('passed');
    // Claude Code's events carry no model durations: their sum is 0, the turn took 42.5 s.
    expect(row.timing).toMatchObject({
      firstCorrectAnswerMs: 42_500,
      timingBasis: 'turn-wall-clock',
    });
    expect(row.artifacts).toMatchObject({
      perCallTiming: 'tool-calls-only',
      modelCallCount: '3',
      turnWallClockMs: '[42500]',
    });
    expect(row.usage.modelCalls).toBe(3);
  });

  test('a host that reports neither per-call timing nor a call count gets null, never 0', async () => {
    const row = await rowOf(
      'codex',
      Effect.promise(() =>
        ran(
          'codex',
          'first-run-web',
          {
            [CONDITION_ARTIFACTS.pluginId]: 'composio@composio',
            [CONDITION_ARTIFACTS.pluginLoaded]: 'true',
          },
          [{ turn: 1, startedAtMs: 0, endedAtMs: 9_000 }]
        )
      )
    );

    expect(row.status).toBe('failed');
    expect(row.usage.modelCalls).toBeNull();
    expect(row.timing.firstCorrectAnswerMs).toBeNull();
    expect(row.artifacts).toMatchObject({
      perCallTiming: 'not reported by host',
      modelCallCount: 'not reported by host',
    });
    expect(() => Schema.decodeUnknownSync(Row)(row)).not.toThrow();
  });

  test('a passing run with no measured turns has no time, not a zero', async () => {
    const row = await rowOf(
      'claude',
      Effect.promise(() => ran('claude', 'first-run-login', pluginArtifacts('true')))
    );

    expect(row.status).toBe('passed');
    expect(row.timing.firstCorrectAnswerMs).toBeNull();
    expect(row.artifacts.turnWallClockMs).toBe('not reported by host');
  });
});

describe('the cost of a host run', () => {
  const artifacts = {
    [CONDITION_ARTIFACTS.pluginId]: 'composio@composio',
    [CONDITION_ARTIFACTS.pluginLoaded]: 'true',
  };

  /** The captured Codex turn, with the `usage` of its `turn.completed` event kept or removed. */
  const codexRun = async (usage: 'reported' | 'absent', costReported: number | null = null) => {
    const text = await Bun.file(
      `${import.meta.dir}/fixtures/hosts/codex-first-run-web.jsonl`
    ).text();
    const lines = text.split('\n').map(line => {
      if (usage === 'reported' || !line.includes('"turn.completed"')) return line;

      const { usage: _removed, ...event } = JSON.parse(line);

      return JSON.stringify(event);
    });
    const run: HostRun = {
      trace: { events: parseCodexStream(lines, 1).events },
      artifacts,
      cliExitStatus: 1,
      observedModelId: null,
      costReported,
    };

    return rowOf('codex', Effect.succeed(run));
  };

  test('reported tokens are priced from the price table', async () => {
    const row = await codexRun('reported');

    expect(row.usage.inputTokens).toBeGreaterThan(0);
    expect(row.cost.basis).toBe('price-table');
    expect(row.cost.amount ?? 0).toBeGreaterThan(0);
    expect(row.artifacts.tokenUsage).toBeUndefined();
  });

  test('a turn that completed without usage has an unknown cost, not USD 0', async () => {
    const row = await codexRun('absent');

    expect(row.status).toBe('failed');
    expect(row.usage).toMatchObject({ inputTokens: 0, outputTokens: 0 });
    expect(row.cost).toMatchObject({ amount: null, basis: 'none' });
    expect(subjectCostOf(row)).toBeNull();
    expect(row.artifacts.tokenUsage).toBe('not reported by host for 1 of 1 model event(s)');
    expect(() => Schema.decodeUnknownSync(Row)(row)).not.toThrow();
  });

  test('a charge the host reported stands when usage is missing', async () => {
    const row = await codexRun('absent', 0.0125);

    expect(row.cost).toMatchObject({ amount: 0.0125, basis: 'provider-reported' });
  });
});
