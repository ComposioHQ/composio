/**
 * Builds the report fixture: `rows.jsonl` with one row of every status, a three-trial variant,
 * an observation-only row, a model-less row, a row blocked after it had spent money and a
 * variant the runner crashed on, and `expected.md`, the report those rows must render to.
 *
 * Regenerate both with `bun run test/fixtures/report/build.ts` after an intended change to
 * the report, and read the diff of `expected.md` before committing it.
 */
import * as BunFileSystem from '@effect/platform-bun/BunFileSystem';
import * as BunPath from '@effect/platform-bun/BunPath';
import { Effect, Layer } from 'effect';
import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import type { Row, Surface, TurnVerdict } from '../../../src/domain';
import { planMatrix, type CaseDescriptor, type PlannedVariant } from '../../../src/plan';
import { renderReport } from '../../../src/report/index';
import { UNRESOLVED_CONFIG } from '../../unresolved-models';
import {
  appendRow,
  blockedRow,
  excludedRow,
  notRunRow,
  plannedRow,
  staleRow,
  type RowContext,
} from '../../../src/rows';

const RESEARCH: CaseDescriptor = { id: 'hn-research', split: 'dev', needsModel: true };
const AUTH_EXAMPLE: CaseDescriptor = {
  id: 'example-gmail-auth',
  split: 'diagnostic',
  needsModel: false,
  surfaces: [{ kind: 'example', language: 'ts' }],
};

/** The configured observation-only case: its row is reported as observed, not as a failure. */
const FIRST_RUN: CaseDescriptor = {
  id: 'first-run-without-login',
  split: 'diagnostic',
  needsModel: true,
  surfaces: [{ kind: 'host', host: 'claude', condition: 'plugin' }],
  hostModels: { claude: ['haiku-5.5'] },
  userTurns: 1,
};
const SEED: CaseDescriptor = {
  id: 'seed-hn-8863',
  split: 'diagnostic',
  needsModel: false,
  surfaces: [{ kind: 'sdk', entryPoint: 'python-async' }],
  userTurns: 1,
};

const TYPESCRIPT_SDK = {
  sdkName: '@composio/core',
  sdkVersion: '0.33.0',
  sdkArtifact: 'published',
  sdkRuntime: 'node 24.22.3',
};
const CLAUDE_PLUGIN = {
  host: 'claude',
  hostVersion: '2.1.335',
  cliVersion: '0.6.5',
  permissionMode: 'dontAsk + allowedTools=Bash',
  pluginId: 'composio@composio',
  pluginVersion: '0.2.4',
  pluginInstalled: 'true',
  pluginLoadedInSession: 'true',
};

const CONTEXT: RowContext = {
  batchId: '2026-12-03-fixture',
  startedAt: '2026-12-03T10:00:00.000Z',
  mode: 'live',
  repoSha: 'fd90a9f0f',
  caseSourceHash: 'sha256:1f0c',
};

const turn = (number: number, failedCheck?: { id: string; evidence: string }): TurnVerdict => ({
  turn: number,
  passed: failedCheck === undefined,
  checks: [
    { id: 'retrieved-record', passed: true, evidence: 'story 8863 fetched' },
    ...(failedCheck === undefined ? [] : [{ ...failedCheck, passed: false }]),
  ],
  firstFailedOperation: failedCheck?.id ?? null,
});

const REAL = { model: 'real', backend: 'real', judge: 'real' } as const;

const executed = (variant: PlannedVariant, overrides: Partial<Row>): Row => ({
  ...notRunRow(variant, CONTEXT),
  model:
    variant.model === null
      ? null
      : {
          label: variant.model.label,
          provider: variant.model.provider,
          requestedId: variant.model.requestedId,
          advertisedId: variant.model.catalogId,
          observedId: variant.model.catalogId,
        },
  dependencies: REAL,
  traceRef: 'traces/' + variant.rowId + '.json',
  funnel: {
    setup: true,
    discovery: true,
    correctTool: true,
    execution: true,
    groundedAnswer: true,
  },
  ...overrides,
});

const sameSurface = (a: Surface, b: Surface): boolean => JSON.stringify(a) === JSON.stringify(b);

/** The fixture rows, in the order a batch would have appended them. */
export const fixtureRows = (): ReadonlyArray<Row> => {
  const three = planMatrix([RESEARCH], { trials: 3 }).variants;
  const one = planMatrix([RESEARCH, AUTH_EXAMPLE, FIRST_RUN, SEED], {
    trials: 1,
    config: UNRESOLVED_CONFIG,
  }).variants;

  const find = (
    variants: ReadonlyArray<PlannedVariant>,
    surface: Surface,
    model: string | null,
    trial: number,
    caseId: string = surface.kind === 'example' ? AUTH_EXAMPLE.id : RESEARCH.id
  ): PlannedVariant => {
    const variant = variants.find(
      candidate =>
        candidate.case.id === caseId &&
        sameSurface(candidate.surface, surface) &&
        (candidate.model?.label ?? null) === model &&
        candidate.trial === trial
    );

    if (variant === undefined) throw new Error('the plan has no such variant');

    return variant;
  };

  const typescript: Surface = { kind: 'sdk', entryPoint: 'typescript' };
  const claudePlugin: Surface = { kind: 'host', host: 'claude', condition: 'plugin' };

  return [
    executed(find(three, typescript, 'haiku-5.5', 1), {
      status: 'passed',
      turns: [turn(1), turn(2)],
      firstAttempt: true,
      timing: { wallMs: 21_400, firstCorrectAnswerMs: 8_200 },
      usage: {
        modelCalls: 6,
        toolCalls: 4,
        inputTokens: 41_200,
        outputTokens: 1_900,
        toolOutputBytes: 18_244,
      },
      cost: { amount: 0.0051, currency: 'USD', basis: 'price-table' },
      artifacts: TYPESCRIPT_SDK,
    }),
    executed(find(three, typescript, 'haiku-5.5', 2), {
      status: 'failed',
      turns: [
        turn(1),
        turn(2, { id: 'grounded-answer', evidence: 'cites story 9001 | never fetched' }),
      ],
      funnel: {
        setup: true,
        discovery: true,
        correctTool: true,
        execution: true,
        groundedAnswer: false,
      },
      timing: { wallMs: 25_900, firstCorrectAnswerMs: 9_100 },
      usage: {
        modelCalls: 7,
        toolCalls: 5,
        inputTokens: 52_300,
        outputTokens: 2_300,
        toolOutputBytes: 20_480,
      },
      cost: { amount: 0.0064, currency: 'USD', basis: 'price-table' },
      artifacts: { ...TYPESCRIPT_SDK, judgeCalls: '2', judgeCostUsd: '0.002000' },
    }),
    executed(find(three, typescript, 'haiku-5.5', 3), {
      status: 'passed',
      turns: [turn(1), turn(2)],
      recovered: true,
      timing: { wallMs: 33_000, firstCorrectAnswerMs: 15_700 },
      usage: {
        modelCalls: 9,
        toolCalls: 7,
        inputTokens: 70_100,
        outputTokens: 2_800,
        toolOutputBytes: 26_010,
      },
      cost: { amount: 0.0084, currency: 'USD', basis: 'price-table' },
      artifacts: TYPESCRIPT_SDK,
    }),
    executed(find(one, { kind: 'sdk', entryPoint: 'python-sync' }, 'sonnet-5.5', 1), {
      status: 'passed',
      turns: [turn(1), turn(2)],
      firstAttempt: true,
      timing: { wallMs: 19_000, firstCorrectAnswerMs: 7_400 },
      usage: {
        modelCalls: 5,
        toolCalls: 3,
        inputTokens: 38_000,
        outputTokens: 1_700,
        toolOutputBytes: 17_900,
      },
      cost: { amount: null, currency: 'USD', basis: 'none' },
    }),
    plannedRow(find(one, { kind: 'sdk', entryPoint: 'python-async' }, 'gpt-6.2-terra', 1), CONTEXT),
    executed(find(one, claudePlugin, 'haiku-5.5', 1), {
      status: 'failed',
      turns: [turn(1, { id: 'discovery', evidence: 'no composio command was run' })],
      funnel: {
        setup: true,
        discovery: false,
        correctTool: null,
        execution: null,
        groundedAnswer: null,
      },
      timing: { wallMs: 61_000, firstCorrectAnswerMs: null },
      usage: {
        modelCalls: 11,
        toolCalls: 6,
        inputTokens: 310_000,
        outputTokens: 4_100,
        toolOutputBytes: 9_300,
      },
      cost: { amount: 0.0331, currency: 'USD', basis: 'provider-reported' },
      cliExitStatus: 1,
      artifacts: CLAUDE_PLUGIN,
    }),
    staleRow(
      find(one, { kind: 'host', host: 'claude', condition: 'no-plugin' }, 'haiku-5.5', 1),
      CONTEXT,
      ['source hash of case hn-research was sha256:0aaa when recorded and is sha256:1f0c now']
    ),
    plannedRow(
      find(one, { kind: 'host', host: 'pi', condition: 'skills' }, 'kimi-3.1', 1),
      CONTEXT
    ),
    {
      // Blocked after the journey had started: what it spent is kept, and reported apart.
      ...blockedRow(
        find(one, { kind: 'host', host: 'agy', condition: 'skills' }, 'gemini-4-neon', 1),
        CONTEXT,
        {
          reason: 'provider-timeout',
          detail: 'generateContent returned no bytes within 180 s, three times',
          evidence: 'POST /v1beta/models/gemini-4-neon:generateContent: no response',
        }
      ),
      usage: {
        modelCalls: 2,
        toolCalls: 1,
        inputTokens: 3_900,
        outputTokens: 40,
        toolOutputBytes: 512,
      },
      cost: { amount: 0.0123, currency: 'USD', basis: 'price-table' },
    },
    notRunRow(
      find(one, { kind: 'host', host: 'codex', condition: 'plugin' }, 'gpt-6.2-sol', 1),
      CONTEXT
    ),
    {
      ...notRunRow(
        find(one, { kind: 'host', host: 'codex', condition: 'no-plugin' }, 'gpt-6.2-sol', 1),
        CONTEXT
      ),
      statusDetail: 'the runner itself failed on this variant: Error: scripted defect',
    },
    executed(find(one, claudePlugin, 'haiku-5.5', 1, FIRST_RUN.id), {
      // The grader's verdict stays on the row; the report shows it as observed.
      status: 'failed',
      turns: [
        {
          turn: 1,
          passed: false,
          checks: [
            { id: 'host-invoked-composio', passed: false, evidence: 'no composio command ran' },
            { id: 'no-direct-web-fetch', passed: false, evidence: 'WebFetch was attempted' },
          ],
          firstFailedOperation: 'host-invoked-composio',
        },
      ],
      funnel: {
        setup: true,
        discovery: false,
        correctTool: null,
        execution: null,
        groundedAnswer: null,
      },
      dependencies: { model: 'real', backend: 'none', judge: 'none' },
      timing: { wallMs: 29_400, firstCorrectAnswerMs: null },
      usage: {
        modelCalls: 4,
        toolCalls: 5,
        inputTokens: 81_656,
        outputTokens: 1_907,
        toolOutputBytes: 2_927,
      },
      cost: { amount: 0.0029, currency: 'USD', basis: 'provider-reported' },
      artifacts: CLAUDE_PLUGIN,
    }),
    executed(find(one, { kind: 'sdk', entryPoint: 'python-async' }, null, 1, SEED.id), {
      status: 'passed',
      turns: [turn(1)],
      firstAttempt: true,
      funnel: {
        setup: true,
        discovery: null,
        correctTool: true,
        execution: true,
        groundedAnswer: null,
      },
      dependencies: { model: 'none', backend: 'real', judge: 'none' },
      timing: { wallMs: 11_300, firstCorrectAnswerMs: 494 },
      usage: { modelCalls: 0, toolCalls: 1, inputTokens: 0, outputTokens: 0, toolOutputBytes: 716 },
      cost: { amount: 0, currency: 'USD', basis: 'no-model' },
      artifacts: {
        sdkName: 'composio',
        sdkVersion: '0.35.1',
        sdkArtifact: 'checkout',
        sdkRuntime: 'python 3.12',
      },
    }),
    excludedRow(
      find(one, { kind: 'example', language: 'ts' }, null, 1),
      CONTEXT,
      'auth-only example'
    ),
  ];
};

const write = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const here = yield* path.fromFileUrl(new URL('.', import.meta.url));
  const rowsFile = path.join(here, 'rows.jsonl');
  const rows = fixtureRows();

  yield* fs.remove(rowsFile, { force: true });
  yield* Effect.forEach(rows, row => appendRow(rowsFile, row, { credentials: [], home: null }), {
    discard: true,
  });
  yield* fs.writeFileString(path.join(here, 'expected.md'), yield* renderReport({ rows }));
  return rows.length;
});

if (import.meta.main) {
  const count = await Effect.runPromise(
    write.pipe(Effect.provide(Layer.mergeAll(BunFileSystem.layer, BunPath.layer)))
  );

  console.log('wrote ' + count + ' rows and expected.md');
}
