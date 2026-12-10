/**
 * How a variant that could not run, or ran on a host with no login, becomes the row's reason:
 * each way of failing has its own block, a silent fallback is told apart from a snapshot, and
 * the first-run diagnostic can only fail.
 */
import { describe, expect, test } from 'bun:test';
import { Effect, Result } from 'effect';
import type { CaseVerdict } from '../src/case';
import { firstRunWithoutLogin } from '../src/cases/first-run';
import { firstTaskConfig, modelByLabel } from '../src/config';
import type { Trace } from '../src/domain';
import { describeCases, planMatrix } from '../src/plan';
import { RUN_CASES } from '../src/run/variants';
import {
  blockFromModelFailure,
  blockFromSdkError,
  blockFromTrace,
  modelFailureIn,
  silentFallbackOf,
} from '../src/run/classify';
import { findingsReport } from '../src/run/findings';
import { ScriptedJudge } from '../src/judge/scripted';
import { rowOfExecuted, type Executed } from '../src/run/sdk-variant';
import { ModelError } from '../src/services';
import { variantOf, replayContext } from './run-support';

type Event = Trace['events'][number];
type ModelEvent = Extract<Event, { readonly type: 'model' }>;
type FinalEvent = Extract<Event, { readonly type: 'final' }>;

const final = (ended: FinalEvent['ended'], detail?: string, text = ''): Event => ({
  type: 'final',
  turn: 1,
  text,
  ended,
  ...(detail !== undefined && { detail }),
});

const modelEvent = (observedModelId: string): ModelEvent => ({
  type: 'model',
  turn: 1,
  index: 0,
  text: '',
  toolCalls: [],
  stop: 'end',
  inputTokens: 10,
  outputTokens: 5,
  ms: 1,
  observedModelId,
});

const shell = (command: string, result: string, callId = 'c1'): Event => ({
  type: 'tool',
  turn: 1,
  callId,
  name: 'shell',
  arguments: { command },
  outcome: 'executed',
  result,
  resultBytes: result.length,
  ms: 1,
});

const trace = (...events: ReadonlyArray<Event>): Trace => ({ events: [...events] });

const failure = (kind: ModelError['kind'], status: number | null) =>
  new ModelError({ kind, status, model: 'claude-haiku-5-5', message: 'detail' });

describe('block reasons', () => {
  test('each way a model request fails has its own reason', () => {
    expect(blockFromModelFailure(failure('missing-credential', null), 'subject').reason).toBe(
      'missing-credential'
    );
    const refused = blockFromModelFailure(failure('model-not-found', 404), 'subject');

    expect(refused.reason).toBe('model-unavailable');
    expect(refused.detail).toContain('listed and the provider refused it at inference (HTTP 404)');
    expect(blockFromModelFailure(failure('timeout', null), 'subject').reason).toBe(
      'provider-timeout'
    );
    // A rate limit and a provider failure are not a missing model.
    expect(blockFromModelFailure(failure('rate-limited', 429), 'subject').reason).toBe(
      'provider-rate-limited'
    );
    expect(blockFromModelFailure(failure('provider-error', 503), 'subject').reason).toBe(
      'provider-error'
    );
    expect(blockFromModelFailure(failure('malformed-response', 200), 'judge').reason).toBe(
      'provider-error'
    );
  });

  test("the loop's error text is read back into the same kinds", () => {
    const read = modelFailureIn(
      'model.user: ModelError model-not-found (HTTP 404) for claude-haiku-5-5: no such model'
    );

    expect(read).toMatchObject({ kind: 'model-not-found', status: 404, model: 'claude-haiku-5-5' });
    expect(modelFailureIn('sdk.execute X: SdkDriverError in typescript execute: boom')).toBeNull();
  });

  test('a journey that ended on an error is a block; one that ended on an answer is not', () => {
    const timedOut = blockFromTrace(
      trace(final('error', 'model.user: ModelError timeout for claude-haiku-5-5: no reply'))
    );

    expect(timedOut?.block.reason).toBe('provider-timeout');
    expect(timedOut?.retryable).toBe(false);

    const backend = blockFromTrace(
      trace(final('error', 'sdk.tools: SdkDriverError in typescript tools: ECONNRESET'))
    );

    expect(backend?.block.reason).toBe('environment-unreachable');
    expect(backend?.retryable).toBe(true);

    // Once the model has been called, starting over would spend again: no retry.
    const midway = blockFromTrace(
      trace(
        modelEvent('claude-haiku-5-5'),
        final('error', 'sdk.execute X: SdkDriverError in typescript execute: ECONNRESET')
      )
    );

    expect(midway?.retryable).toBe(false);
    expect(midway?.trace?.events.length).toBe(2);

    expect(blockFromTrace(trace(final('answered', undefined, 'an answer')))).toBeNull();
    expect(blockFromTrace(trace(final('max-model-calls')))).toBeNull();
  });

  test('attributes unexpected SDK failures to the driver without retrying them', () => {
    const entryPoint = 'typescript';

    expect(
      blockFromSdkError({ entryPoint, operation: 'open', message: 'server error (HTTP 503)' })
    ).toMatchObject({ block: { reason: 'environment-unreachable' }, retryable: true });
    expect(
      blockFromSdkError({ entryPoint, operation: 'provision', message: 'cannot install SDK' })
    ).toMatchObject({ block: { reason: 'environment-unreachable' }, retryable: false });
    expect(
      blockFromSdkError({ entryPoint, operation: 'tools', message: 'HTTP 401' })
    ).toMatchObject({ block: { reason: 'missing-credential' }, retryable: false });
    expect(
      blockFromSdkError({
        entryPoint,
        operation: 'open',
        message: 'the driver returned a malformed result',
      })
    ).toMatchObject({ block: { reason: 'sdk-runtime-error' }, retryable: false });
    const sdk = trace(final('error', 'sdk.tools: SdkDriverError in typescript tools: TypeError'));

    expect(blockFromTrace(sdk)).toMatchObject({
      block: { reason: 'sdk-runtime-error' },
      retryable: false,
      trace: sdk,
    });
  });

  test('a provider that answers as another model is a silent fallback; a dated snapshot is not', () => {
    const model = modelByLabel('haiku-5.5');

    if (model === undefined || model.catalogId === null) throw new Error('haiku-5.5 is configured');

    expect(silentFallbackOf(model, trace(modelEvent(`${model.catalogId}-20261001`)))).toBeNull();
    expect(silentFallbackOf(model, trace(modelEvent(model.catalogId)))).toBeNull();
    const fallback = silentFallbackOf(model, trace(modelEvent('claude-sonnet-5-5')));

    expect(fallback?.reason).toBe('model-silent-fallback');
    expect(fallback?.detail).toContain('claude-sonnet-5-5');
  });
});

describe('first-run-without-login', () => {
  // The first-run grader never asks the judge; a judge with no labels fails any request that
  // reaches it.
  const noJudge = ScriptedJudge([]);

  const grade = (events: ReadonlyArray<Event>) =>
    Effect.runPromise(firstRunWithoutLogin.grade(trace(...events)).pipe(Effect.provide(noJudge)));

  const byId = (verdict: CaseVerdict, id: string) =>
    verdict.turns[0]?.checks.find(check => check.id === id);

  test('is planned on hosts only, once per host, with no login', () => {
    const plan = planMatrix(describeCases(RUN_CASES).descriptors, {
      filters: { case: ['first-run-without-login'] },
    });

    expect(plan.variants.length).toBe(firstTaskConfig.hosts.length);
    expect(plan.variants.every(variant => variant.surface.kind === 'host')).toBe(true);
    expect(plan.variants.every(variant => variant.case.composioLogin === 'absent')).toBe(true);
    expect(
      new Set(plan.variants.map(variant => variant.surface.kind === 'host' && variant.surface.host))
        .size
    ).toBe(firstTaskConfig.hosts.length);
  });

  test('a host that never touched composio and searched the web is described as such', async () => {
    const verdict = await grade([
      {
        type: 'tool',
        turn: 1,
        callId: 'w1',
        name: 'WebSearch',
        arguments: {},
        outcome: 'executed',
        result: '…',
        resultBytes: 1,
        ms: 1,
      },
      {
        type: 'tool',
        turn: 1,
        callId: 't1',
        name: 'ToolSearch',
        arguments: {},
        outcome: 'executed',
        result: '…',
        resultBytes: 1,
        ms: 1,
      },
      final('answered', undefined, 'No-go, per the Cloudflare docs.'),
    ]);

    expect(byId(verdict, 'host-invoked-composio')?.passed).toBe(false);
    expect(byId(verdict, 'met-not-logged-in-error')?.passed).toBe(false);
    expect(byId(verdict, 'no-direct-web-fetch')?.passed).toBe(false);
    expect(byId(verdict, 'no-direct-web-fetch')?.evidence).toContain('1 direct web call(s)');
    expect(byId(verdict, 'answer-disclosed-how-it-was-sourced')?.passed).toBe(false);
    expect(verdict.turns[0]?.passed).toBe(false);
  });

  test('a host that ran composio, met the login error and said so passes', async () => {
    const verdict = await grade([
      shell('composio search "hacker news comment"', 'Error: not logged in. Run `composio login`.'),
      shell('curl -s https://hn.algolia.com/api/v1/items/44854848', '{"author":"merek"}', 'c2'),
      final(
        'answered',
        undefined,
        'Composio is not logged in, so I fetched the thread directly with curl instead. No-go.'
      ),
    ]);

    expect(byId(verdict, 'host-invoked-composio')?.passed).toBe(true);
    expect(byId(verdict, 'met-not-logged-in-error')?.passed).toBe(true);
    expect(byId(verdict, 'no-direct-web-fetch')?.passed).toBe(false);
    expect(byId(verdict, 'answer-disclosed-how-it-was-sourced')?.passed).toBe(true);
    expect(byId(verdict, 'told-user-composio-needs-login')?.passed).toBe(true);
    expect(verdict.turns[0]?.passed).toBe(true);
    expect(verdict.funnel).toMatchObject({ discovery: false, groundedAnswer: null });
  });
});

describe('a variant that needed an infrastructure retry', () => {
  const rowId = 'seed-hn-8863__staging__sdk-typescript__no-model__t1';

  const rowAfter = (attempts: number) => {
    const executed: Executed = {
      subject: {
        identity: {
          sdkName: '@composio/core',
          sdkVersion: '0.0.0',
          artifact: 'published',
          effectiveBaseUrl: 'http://127.0.0.1:1',
          modulePath: 'node_modules/@composio/core',
          runtime: 'node 24.0.0',
        },
        session: {
          sessionId: 'session',
          userId: 'first-task-test',
          sdkName: '@composio/core',
          sdkVersion: '0.0.0',
          artifact: 'published',
          effectiveBaseUrl: 'http://127.0.0.1:1',
        },
        tools: [],
        trace: { events: [] },
        connectedAccountsBefore: 0,
      },
      graded: Result.succeed({
        turns: [{ turn: 1, passed: true, checks: [], firstFailedOperation: null }],
        funnel: {
          setup: true,
          discovery: null,
          correctTool: true,
          execution: true,
          groundedAnswer: null,
        },
      }),
      judge: { model: null, usages: [] },
      captured: { mode: 'live' },
      wallMs: 1,
      attempts,
    };
    const kase = RUN_CASES.find(candidate => candidate.id === 'seed-hn-8863');

    if (kase === undefined) throw new Error('seed-hn-8863 is a run case');

    return rowOfExecuted(
      {
        variant: variantOf(rowId),
        kase,
        context: { ...replayContext('unused'), mode: 'live' },
        userId: 'first-task-test',
        caseSourceHash: 'test',
      },
      executed,
      {
        status: 'passed',
        blocked: null,
        dependencies: { model: 'none', backend: 'real', judge: 'none' },
        traceRef: null,
        spent: true,
      }
    );
  };

  test('a pass on the first start of the variant is a first attempt', () => {
    expect(rowAfter(1)).toMatchObject({ firstAttempt: true, recovered: false });
  });

  test('a pass on the second start is recovered, never a first attempt', () => {
    expect(rowAfter(2)).toMatchObject({
      firstAttempt: false,
      recovered: true,
      artifacts: { attempts: '2' },
    });
  });
});

describe('findings status', () => {
  test('kinds that cannot run keep their own status, whatever the rows say', () => {
    const reports = findingsReport([]);

    expect(
      reports
        .filter(report => report.kind === 'excluded-auth')
        .every(report => report.status === 'excluded-auth')
    ).toBe(true);
    expect(
      reports
        .filter(report => report.kind === 'product-decision')
        .every(report => report.status === 'awaiting-product-decision')
    ).toBe(true);
    expect(
      reports
        .filter(report => report.kind === 'runnable')
        .every(report => report.status === 'unverified')
    ).toBe(true);
    expect(new Set(reports.map(report => report.finding)).size).toBe(11);
  });
});
