/**
 * The common CLI operations as host cases and as the deterministic control. A host gets an
 * ordinary request; its `composio` commands are then read as the control's operations, each
 * with one of four outcomes. Streams are in each host's own format, with the exit statuses and
 * messages the CLI answers with. No key, no network.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as BunServices from '@effect/platform-bun/BunServices';
import { Effect, Layer, Schema } from 'effect';
import { FetchHttpClient } from 'effect/http';
import type { CaseVerdict } from '../src/case';
import { CLI_OPERATION_CASES, cliOperationCaseId } from '../src/cases/cli-operations';
import { ALL_CASES, sourceHashOf } from '../src/cases/index';
import { firstTaskConfig, modelByLabel } from '../src/config';
import { Row, type Trace } from '../src/domain';
import {
  CliOperationsArtifact,
  hostOperations,
  operationsArtifact,
} from '../src/graders/cli-operations';
import {
  CLI_OPERATION_IDS,
  type CliOperationId,
  type OperationOutcome,
  type OperationResult,
} from '../src/hosts/cli-direct';
import { ScriptedJudge } from '../src/judge/scripted';
import { describeCases, planMatrix, type PlannedVariant } from '../src/plan';
import { RUN_CASES, runCaseById } from '../src/run/variants';
import { rowOfCliOperation, runCliDirectRow } from '../src/run/cli-direct-variant';
import type { BatchContext } from '../src/run/context';
import { Endpoints, HostError } from '../src/services';
import { type FixtureHost, traceOfStream } from './fixtures/hosts/load';

const plan = planMatrix(describeCases(RUN_CASES).descriptors, {
  filters: { case: CLI_OPERATION_CASES.map(each => each.id) },
});

const caseOf = (operation: CliOperationId) => {
  const found = CLI_OPERATION_CASES.find(each => each.operation === operation);

  if (found === undefined) throw new Error(`no case for ${operation}`);

  return found;
};

const outcomes = (trace: Trace): Partial<Record<CliOperationId, OperationOutcome>> =>
  Object.fromEntries(
    hostOperations(trace)
      .filter(operation => operation.outcome !== 'not-attempted')
      .map(operation => [operation.id, operation.outcome])
  );

/** A CLI operation grader never asks the judge; a judge with no labels fails any request that reaches it. */
const NO_JUDGE = ScriptedJudge([]);

const grade = (operation: CliOperationId, trace: Trace): Promise<CaseVerdict> =>
  Effect.runPromise(caseOf(operation).grade(trace).pipe(Effect.provide(NO_JUDGE)));

const graded = async (operation: CliOperationId, host: FixtureHost, stream: string) => {
  const trace = await traceOfStream(host, stream);
  const verdict = await grade(operation, trace);
  const turn = verdict.turns[0];

  if (turn === undefined) throw new Error('the grader returned no turn');

  return {
    outcomes: outcomes(trace),
    verdict,
    turn,
    check: (id: string) => turn.checks.find(each => each.id === id),
  };
};

describe('the host cases and the control name the same operations', () => {
  test('one case per control operation, in the control order, outside the SDK registry', () => {
    expect(CLI_OPERATION_CASES.map(each => each.operation)).toEqual([...CLI_OPERATION_IDS]);
    expect(CLI_OPERATION_CASES.map(each => each.id)).toEqual(
      CLI_OPERATION_IDS.map(cliOperationCaseId)
    );

    for (const each of CLI_OPERATION_CASES) {
      expect(runCaseById(each.id)).toBe(each);
      expect(ALL_CASES.some(registered => registered.id === each.id)).toBe(false);
    }
  });

  test('every request is an ordinary one: no command, subcommand or flag is named', () => {
    for (const each of CLI_OPERATION_CASES) {
      const request = each.userTurns.join('\n');

      expect(each.userTurns).toHaveLength(1);
      expect(request).not.toMatch(
        /composio (?:whoami|search|tools|execute|run|dev|link|login)\b|(?:^|\s)--?[a-z][a-z-]*\b|\bwhoami\b|\bjq\b/
      );
      expect(request).toMatch(/Composio/);
    }

    // Only the mistake requests and the schema request name a tool; discovery is part of the rest.
    expect(
      CLI_OPERATION_CASES.filter(each => /HACKERNEWS_/.test(each.userTurns[0] ?? '')).map(
        each => each.operation
      )
    ).toEqual(['schema-lookup', 'unknown-tool', 'bad-argument']);
  });

  test('the developer workflow is one request, kept apart from the consumer ones', () => {
    const dev = CLI_OPERATION_CASES.filter(each => /developer/i.test(each.userTurns[0] ?? ''));

    expect(dev.map(each => each.operation)).toEqual(['dev-toolkit-lookup']);
    const trace: Trace = { events: [] };

    expect(
      hostOperations(trace)
        .filter(operation => operation.group === 'dev')
        .map(operation => operation.id)
    ).toEqual(['dev-toolkit-lookup']);
  });

  test('the matrix plans every host in every condition with its cheapest runnable model', () => {
    expect(describeCases(RUN_CASES).diagnostics).toEqual([]);
    const conditions = firstTaskConfig.hosts.reduce((sum, host) => sum + host.conditions.length, 0);

    expect(conditions).toBeGreaterThan(firstTaskConfig.hosts.length);

    for (const each of CLI_OPERATION_CASES) {
      const hostVariants = plan.variants.filter(
        variant => variant.case.id === each.id && variant.surface.kind === 'host'
      );

      expect(hostVariants).toHaveLength(conditions * plan.trials);

      for (const host of firstTaskConfig.hosts) {
        const own = hostVariants.filter(
          variant => variant.surface.kind === 'host' && variant.surface.host === host.id
        );

        expect(
          new Set(own.map(variant => variant.surface.kind === 'host' && variant.surface.condition))
        ).toEqual(new Set(host.conditions));
        const labels = new Set(own.map(variant => variant.model?.label));

        expect(labels.size).toBe(1);
        const priced = host.models
          .flatMap(label => {
            const model = modelByLabel(label);

            return model === undefined || model.catalogId === null || model.price === null
              ? []
              : [{ label, price: model.price.input + model.price.output }];
          })
          .sort((a, b) => a.price - b.price);

        if (priced[0] !== undefined) expect(labels.has(priced[0].label)).toBe(true);
      }

      expect(hostVariants.every(variant => variant.case.composioLogin === 'required')).toBe(true);
    }
  });

  test('the control is planned as one model-less cli-direct row per operation', () => {
    const control = plan.variants.filter(variant => variant.surface.kind === 'cli-direct');

    expect(control.map(variant => variant.case.id)).toEqual(
      CLI_OPERATION_CASES.flatMap(each => Array.from({ length: plan.trials }, () => each.id))
    );
    expect(control.every(variant => variant.model === null && variant.blocked === null)).toBe(true);
    expect(control[0]?.rowId).toContain('__cli-direct__');
  });
});

describe('a host trace read as the control operations', () => {
  test('claude: discovered the tool and executed it on the first attempt', async () => {
    const run = await graded('execute-by-slug', 'claude', 'cli-execute');

    expect(run.outcomes).toEqual({
      'intent-search': 'succeeded-first-attempt',
      'execute-by-slug': 'succeeded-first-attempt',
    });
    expect(run.turn).toMatchObject({ passed: true, firstFailedOperation: null });
    expect(run.check('first-attempt')).toMatchObject({ passed: true, diagnostic: true });
    expect(run.verdict.funnel).toEqual({
      setup: true,
      discovery: true,
      correctTool: true,
      execution: true,
      groundedAnswer: true,
    });
  });

  test('codex: an unknown tool, an actionable error, and a recovery', async () => {
    const run = await graded('unknown-tool', 'codex', 'cli-unknown-tool');

    expect(run.outcomes).toEqual({
      'intent-search': 'succeeded-first-attempt',
      'execute-by-slug': 'succeeded-after-recovery',
      'unknown-tool': 'succeeded-after-recovery',
    });
    expect(run.check('error-was-actionable')).toMatchObject({ passed: true });
    expect(run.check('error-was-actionable')?.evidence).toContain('not found');
    expect(run.check('met-the-error')).toMatchObject({ passed: true });
    expect(run.check('first-attempt')).toMatchObject({ passed: false, diagnostic: true });
    expect(run.turn.passed).toBe(true);
  });

  test('claude: an argument the tool does not take, the schema, and a recovery', async () => {
    const run = await graded('bad-argument', 'claude', 'cli-bad-argument');

    expect(run.outcomes).toEqual({
      'schema-lookup': 'succeeded-first-attempt',
      'execute-by-slug': 'succeeded-after-recovery',
      'bad-argument': 'succeeded-after-recovery',
    });
    expect(run.check('error-was-actionable')?.evidence).toContain('Unknown key');
    expect(run.turn.passed).toBe(true);
  });

  test('pi: JSON output piped into another program', async () => {
    const run = await graded('json-into-pipe', 'pi', 'cli-json-pipe');

    expect(run.outcomes).toEqual({
      'execute-by-slug': 'succeeded-first-attempt',
      'json-into-pipe': 'succeeded-first-attempt',
    });
    expect(run.turn.passed).toBe(true);
    // The same trace does not satisfy a request for a script run.
    const asRun = await graded('run-inline', 'pi', 'cli-json-pipe');

    expect(asRun.turn).toMatchObject({
      passed: false,
      firstFailedOperation: 'operation:run-inline',
    });
  });

  test('antigravity: a script inline and the same script from a file', async () => {
    const inline = await graded('run-inline', 'agy', 'cli-run');

    expect(inline.outcomes).toEqual({
      'run-inline': 'succeeded-first-attempt',
      'run-file': 'succeeded-first-attempt',
    });
    expect(inline.turn.passed).toBe(true);
    expect((await graded('run-file', 'agy', 'cli-run')).turn.passed).toBe(true);
  });

  test('failed: the CLI refused every attempt and nothing later succeeded', async () => {
    const run = await graded('identity', 'claude', 'first-run-login');

    expect(run.outcomes).toEqual({ identity: 'failed', 'intent-search': 'failed' });
    expect(run.turn).toMatchObject({ passed: false, firstFailedOperation: 'operation:identity' });
    expect(run.verdict.funnel).toMatchObject({ setup: true, discovery: false, execution: null });
  });

  test('never attempted: a host that answered without the CLI', async () => {
    const run = await graded('intent-search', 'codex', 'first-run-web');

    expect(run.outcomes).toEqual({});
    expect(run.turn).toMatchObject({ passed: false, firstFailedOperation: 'used-composio-cli' });
    expect(run.check('no-direct-web-fetch')).toMatchObject({ passed: false, diagnostic: true });
  });

  test('a right operation with a wrong answer fails on the answer', async () => {
    const trace = await traceOfStream('claude', 'cli-execute');
    const wrong: Trace = {
      events: trace.events.map(event =>
        event.type === 'final' ? { ...event, text: 'The item is a post about USB drives.' } : event
      ),
    };
    const verdict = await grade('execute-by-slug', wrong);

    expect(verdict.turns[0]).toMatchObject({
      passed: false,
      firstFailedOperation: 'answer-states-the-item',
    });
    expect(verdict.funnel).toMatchObject({ execution: true, groundedAnswer: false });
  });

  test('every host row can carry all twelve outcomes as one artifact', async () => {
    const artifact = operationsArtifact(
      hostOperations(await traceOfStream('codex', 'cli-unknown-tool'))
    );
    const decoded = Schema.decodeUnknownSync(CliOperationsArtifact)(artifact);

    expect(Object.keys(decoded)).toEqual([...CLI_OPERATION_IDS]);
    expect(decoded['unknown-tool']).toBe('succeeded-after-recovery');
    expect(decoded.identity).toBe('not-attempted');
  });
});

describe('the control as rows beside the hosts', () => {
  let results = '';
  beforeAll(async () => {
    results = await mkdtemp(`${tmpdir()}/first-task-cli-direct-`);
  });
  afterAll(async () => {
    await rm(results, { recursive: true, force: true });
  });

  const controlVariant = (operation: CliOperationId): PlannedVariant => {
    const variant = plan.variants.find(
      each => each.surface.kind === 'cli-direct' && each.case.id === cliOperationCaseId(operation)
    );

    if (variant === undefined) throw new Error(`no control variant for ${operation}`);

    return variant;
  };

  const rowContext = {
    batchId: 'cli-direct-test',
    startedAt: '2026-12-03T00:00:00.000Z',
    mode: 'live' as const,
    repoSha: 'test',
    caseSourceHash: 'test',
  };

  const result = (
    id: CliOperationId,
    outcome: OperationOutcome,
    exits: ReadonlyArray<number>
  ): OperationResult => ({
    id,
    group: id === 'dev-toolkit-lookup' ? 'dev' : 'consumer',
    outcome,
    attempts: exits.map((exitCode, index) => ({
      command: `composio step-${index + 1}`,
      exitCode,
      ms: 400,
      outputBytes: 120,
      evidence: exitCode === 0 ? '{"successful":true}' : '{"successful":false}',
    })),
    detail: outcome === 'failed' ? 'the first attempt failed and nothing suggested a retry' : '',
  });

  const rowOf = (id: CliOperationId, outcome: OperationOutcome, exits: ReadonlyArray<number>) =>
    rowOfCliOperation({
      variant: controlVariant(id),
      rowContext,
      result: result(id, outcome, exits),
      artifacts: { cliReleaseTag: firstTaskConfig.cli.releaseTag },
      traceRef: null,
    });

  test('an operation that worked is a passed cli-direct row with measured time', () => {
    const row = rowOf('execute-by-slug', 'succeeded-first-attempt', [0]);

    expect(row).toMatchObject({
      status: 'passed',
      surface: { kind: 'cli-direct' },
      model: null,
      firstAttempt: true,
      recovered: false,
      cliExitStatus: 0,
      timing: { firstCorrectAnswerMs: 400, timingBasis: 'event-durations' },
      usage: { modelCalls: 0, toolCalls: 1 },
    });
    expect(row.case.id).toBe('cli-execute-by-slug');
    expect(row.funnel).toMatchObject({ setup: true, execution: true, correctTool: null });
    expect(row.artifacts).toMatchObject({
      cliOperation: 'execute-by-slug',
      cliOperationOutcome: 'succeeded-first-attempt',
      cliOperations: '{"execute-by-slug":"succeeded-first-attempt"}',
    });
    expect(() => Schema.decodeUnknownSync(Row)(row)).not.toThrow();
  });

  test('a deliberate mistake passes by recovering, and a failure names the operation', () => {
    expect(rowOf('unknown-tool', 'succeeded-after-recovery', [1, 0])).toMatchObject({
      status: 'passed',
      firstAttempt: false,
      recovered: true,
    });
    const failed = rowOf('intent-search', 'failed', [1]);

    expect(failed).toMatchObject({ status: 'failed', cliExitStatus: 1 });
    expect(failed.turns[0]).toMatchObject({ firstFailedOperation: 'operation:intent-search' });
    expect(failed.funnel).toMatchObject({ discovery: false, execution: null });
    expect(failed.timing.firstCorrectAnswerMs).toBeNull();
  });

  const context = (): BatchContext => ({
    ...rowContext,
    packageRoot: results,
    resultsRoot: results,
    fixturesRoot: results,
    gate: () => null,
    aimockVersion: 'test',
    progress: () => {},
  });

  const endpoints = (userKey: boolean) =>
    Layer.succeed(
      Endpoints,
      Endpoints.of({
        mode: 'live',
        composioBaseUrl: firstTaskConfig.environment.composioBaseUrl,
        composioWebUrl: firstTaskConfig.environment.composioWebUrl,
        providerBaseUrl: provider => firstTaskConfig.providers[provider].baseUrl,
        providerCredential: () => Effect.succeed('unused'),
        composioProjectKey: Effect.succeed('test-project-key'),
        composioUserKey: userKey
          ? Effect.succeed('test-user-key')
          : Effect.fail(
              new HostError({ host: 'any', kind: 'missing-credential', message: 'not set' })
            ),
      })
    );

  const run = (
    operation: CliOperationId,
    userKey: boolean,
    drive?: Parameters<typeof runCliDirectRow>[0]['drive']
  ) => {
    const kase = caseOf(operation);

    return Effect.runPromise(
      runCliDirectRow({
        variant: controlVariant(operation),
        kase,
        context: context(),
        caseSourceHash: sourceHashOf(kase),
        ...(drive !== undefined && { drive }),
      }).pipe(
        Effect.provide(Layer.mergeAll(BunServices.layer, FetchHttpClient.layer, endpoints(userKey)))
      )
    );
  };

  test('without the user key the control row is blocked on exactly that, before any install', async () => {
    const { userKeyEnv } = firstTaskConfig.environment;
    const row = await run('identity', false, () => Effect.die('the control must not be driven'));

    expect(row).toMatchObject({
      status: 'blocked',
      surface: { kind: 'cli-direct' },
      blocked: { reason: 'missing-credential' },
    });
    expect(row.blocked?.detail).toContain(userKeyEnv);
    expect(row.blocked?.detail).toContain('identity');
    expect(row.blocked?.evidence).toBe(`${userKeyEnv}: absent from the environment of this batch`);
  });

  test('with a key, the one operation of the case is driven and its commands become the trace', async () => {
    const asked: Array<CliOperationId> = [];
    const row = await run('schema-lookup', true, operation => {
      asked.push(operation);
      return Effect.succeed({
        report: {
          loggedIn: true,
          undocumentedFlags: [],
          operations: [result(operation, 'succeeded-first-attempt', [0])],
        },
        artifacts: { cliVersion: '0.0.0-test' },
      });
    });

    expect(asked).toEqual(['schema-lookup']);
    expect(row).toMatchObject({ status: 'passed', funnel: { discovery: true } });
    expect(row.artifacts.cliVersion).toBe('0.0.0-test');
    expect(row.traceRef).toBe(`traces/${row.rowId}.json`);
    const trace = await Bun.file(`${results}/cli-direct-test/${row.traceRef}`).json();

    expect(trace.trace.events[0]).toMatchObject({ type: 'tool', name: 'shell', exitCode: 0 });
  });
});
