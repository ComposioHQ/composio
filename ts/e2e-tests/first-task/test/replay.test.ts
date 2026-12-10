/**
 * Every recorded bundle replays, keyless and offline, through the current loop and graders,
 * the replay uses each recorded turn exactly once, and it arrives at the last live verdict:
 * a bundle recorded from a passing live run passes, and one recorded from a failing live run
 * fails on the same checks. A bundle that is stale, unmatched, partly unused or graded
 * differently fails here.
 */
import { describe, expect, test } from 'bun:test';
import * as BunServices from '@effect/platform-bun/BunServices';
import { Effect } from 'effect';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { firstTaskConfig } from '../src/config';
import type { Row } from '../src/domain';
import { checkIndex, MANIFEST_FILE } from '../src/fixtures/bundle';
import { describeCases, planMatrix } from '../src/plan';
import { RUN_CASES } from '../src/run/variants';
import {
  batchProblems,
  committedBundleRowIds,
  coverageOf,
  recordedElsewhere,
  reproducesLiveFailure,
} from '../src/run/replay';
import { committedFixtures, committedRowIds, readJson, replayRow } from './run-support';

const rowIds = committedRowIds();
/**
 * A host bundle replays a real agent CLI and can take minutes, so this file replays one per
 * host (the first CLI case by row ID), with an explicit opt-in on the recording OS.
 * A CLI control replay also needs opt-in because it installs the standalone CLI.
 */
const hostOf = (rowId: string): string | null => /__host-([a-z]+)-/.exec(rowId)?.[1] ?? null;
const cliFirst = (rowId: string): number => (rowId.startsWith('cli-') ? 0 : 1);
const hostsReplayHere =
  process.env.FIRST_TASK_REPLAY_HOSTS === '1' &&
  process.platform === firstTaskConfig.recording.hostPlatform;
const replayedHere = rowIds.filter(
  (rowId, _, all) =>
    (hostOf(rowId) === null &&
      (process.env.FIRST_TASK_REPLAY_CLI === '1' || !rowId.includes('__cli-direct__'))) ||
    (hostsReplayHere &&
      rowId ===
        all
          .filter(other => hostOf(other) === hostOf(rowId))
          .sort((a, b) => cliFirst(a) - cliFirst(b) || a.localeCompare(b))[0])
);
const credentialNames = [
  firstTaskConfig.environment.projectKeyEnv,
  firstTaskConfig.environment.userKeyEnv,
  ...Object.values(firstTaskConfig.providers).map(provider => provider.credentialEnv),
];
const manifestOf = (rowId: string) =>
  readJson<{
    model: { label: string } | null;
    lastLiveVerdict: { status: 'passed' | 'failed' };
    turns: { judge: ReadonlyArray<string> };
  }>(join(committedFixtures, rowId, MANIFEST_FILE));
const lastLive = (rowId: string): 'passed' | 'failed' => manifestOf(rowId).lastLiveVerdict.status;
/** The judge exchanges a bundle recorded, which its replay must serve. */
const judgeTurns = (rowId: string): ReadonlyArray<string> => manifestOf(rowId).turns.judge;

describe('recorded replay bundles', () => {
  test('at least one bundle is committed, and the index describes exactly what is there', async () => {
    expect(rowIds.length).toBeGreaterThan(0);
    const index = await Effect.runPromise(
      checkIndex(committedFixtures).pipe(Effect.provide(BunServices.layer))
    );

    expect(index).toEqual({ missing: [], unindexed: [], changed: [] });
    const indexed = await Effect.runPromise(
      committedBundleRowIds(committedFixtures).pipe(Effect.provide(BunServices.layer))
    );

    expect([...indexed].sort()).toEqual([...rowIds]);
  });

  test('at least one bundle replays a model and a judge', () => {
    // A model row alone does not show a judge replay: the bundle must hold a recorded judge
    // exchange. The per-bundle test below then requires that the replay served it.
    const judged = rowIds.filter(
      rowId => manifestOf(rowId).model !== null && judgeTurns(rowId).length > 0
    );

    expect(judged.length).toBeGreaterThan(0);
  });

  for (const rowId of replayedHere) {
    test(`${rowId} replays to its last live verdict with every turn used once`, async () => {
      // A replay must not depend on a key; none is given to it even when the shell has one.
      const saved = credentialNames.map(name => [name, process.env[name]] as const);

      for (const name of credentialNames) delete process.env[name];

      const row = await replayRow(rowId, committedFixtures, {
        allowHostVariants: hostsReplayHere,
        allowCliReplay: process.env.FIRST_TASK_REPLAY_CLI === '1',
      }).finally(() => {
        for (const [name, value] of saved) if (value !== undefined) process.env[name] = value;
      });
      const live = lastLive(rowId);

      expect({ status: row.status, blocked: row.blocked }).toEqual({ status: live, blocked: null });

      // A passing replay needs no explanation; a failing one says it is the recorded failure.
      // A CLI row that passed after recovering says how, as its live row did.
      if (live === 'passed' && row.surface.kind === 'cli-direct') {
        expect([undefined, 'the error was actionable and the corrected call succeeded']).toContain(
          row.statusDetail
        );
      } else if (live === 'passed') expect(row.statusDetail).toBeUndefined();
      else expect(row.statusDetail).toContain('reproduces the last live verdict');

      expect(row.mode).toBe('replay');
      expect(row.artifacts.lastLiveVerdict).toBe(live);
      expect(row.artifacts.replayIssues).toBe('0');
      expect(row.artifacts.replayedVerdictEqualsLastLive).toBe('true');
      expect(batchProblems({ mode: 'replay', rows: [row], indexedRowIds: rowIds })).toEqual([]);

      // A CLI row drives the user's own consumer project; the fresh-user facts are an SDK variant's.
      if (row.surface.kind === 'sdk') {
        expect(row.artifacts.connectedAccountsBefore).toBe('0');
        expect(new URL(row.artifacts.effectiveBaseUrl ?? '').hostname).toBe('127.0.0.1');
      } else if (row.surface.kind === 'cli-direct') {
        expect(row.artifacts.cliReplayDependencies).toContain('recorded cassettes');
      } else {
        expect(row.surface.kind).toBe('host');
      }

      expect(row.dependencies.backend).toBe('recorded');
      expect(row.dependencies.model).toBe(row.model === null ? 'none' : 'replayed');
      expect(row.dependencies.judge).toBe(judgeTurns(rowId).length > 0 ? 'replayed' : 'none');

      // Nothing is spent in a replay: no cost for a model, a known zero without one.
      // A CLI variant, live or replayed, spends nothing it meters: it reports no cost basis at all.
      if (row.surface.kind === 'sdk') expect(row.cost.amount).toBe(row.model === null ? 0 : null);
      else expect(row.cost).toMatchObject({ amount: null, basis: 'none' });

      expect(row.traceRef).not.toBeNull();
    }, 420_000);
  }
});

describe('what keeps a batch from being green', () => {
  const variants = planMatrix(describeCases(RUN_CASES).descriptors).variants;
  const sdkVariant = variants.find(
    variant => variant.surface.kind === 'sdk' && variant.model !== null
  );
  const hostVariant = variants.find(
    variant => variant.surface.kind === 'host' && variant.blocked === null
  );

  const base = (rowId: string, mode: Row['mode']): Row => ({
    rowId,
    batchId: 'b',
    startedAt: '2026-12-03T00:00:00.000Z',
    mode,
    repoSha: 'test',
    case: { id: 'c', split: 'dev', sourceHash: 'h' },
    environment: 'staging',
    surface: { kind: 'sdk', entryPoint: 'typescript' },
    model: null,
    trial: 1,
    status: 'passed',
    blocked: null,
    turns: [],
    firstAttempt: true,
    recovered: false,
    funnel: {
      setup: true,
      discovery: null,
      correctTool: null,
      execution: null,
      groundedAnswer: null,
    },
    artifacts: {},
    dependencies: { model: 'none', backend: 'recorded', judge: 'none' },
    timing: { wallMs: 1, firstCorrectAnswerMs: null },
    usage: { modelCalls: 0, toolCalls: 0, inputTokens: 0, outputTokens: 0, toolOutputBytes: 0 },
    cost: { amount: null, currency: 'USD', basis: 'none' },
    cliExitStatus: null,
    traceRef: null,
    rerun: 'x',
  });

  const blocked = (
    rowId: string,
    mode: Row['mode'],
    reason: 'no-recording' | 'missing-credential'
  ) =>
    ({
      ...base(rowId, mode),
      status: 'blocked',
      blocked: { reason, detail: 'd', evidence: 'e' },
    }) satisfies Row;

  const problems = (
    mode: Row['mode'],
    rows: ReadonlyArray<Row>,
    indexed: ReadonlyArray<string> = []
  ) => batchProblems({ mode, rows, indexedRowIds: indexed });

  test('a batch in which nothing was executed is not green, in any mode', () => {
    const allBlockedLive = [
      blocked('a', 'live', 'missing-credential'),
      blocked('b', 'live', 'missing-credential'),
    ];

    expect(problems('live', allBlockedLive)).toEqual([
      'no row was executed: 2 planned, 2 blocked, 0 excluded',
    ]);
    expect(problems('replay', [blocked('a', 'replay', 'no-recording')])).toHaveLength(1);
    // One executed row is enough: rows that were never recorded stay blocked and visible.
    expect(
      problems('replay', [base('a', 'replay'), blocked('b', 'replay', 'no-recording')])
    ).toEqual([]);
  });

  test('in replay, a blocked row that has a recorded bundle is not green', () => {
    const rows = [base('a', 'replay'), blocked('b', 'replay', 'no-recording')];

    expect(problems('replay', rows, ['a', 'b'])).toEqual([
      'b has a recorded bundle and was blocked (no-recording)',
    ]);
  });

  test('a failed replay row is green only when it reproduces a failed live verdict', () => {
    const failed: Row = { ...base('a', 'replay'), status: 'failed' };
    const reproduced: Row = {
      ...failed,
      artifacts: {
        lastLiveVerdict: 'failed',
        replayedVerdictEqualsLastLive: 'true',
        replayIssues: '0',
      },
    };

    expect(reproducesLiveFailure(reproduced)).toBe(true);
    expect(problems('replay', [reproduced])).toEqual([]);

    for (const artifacts of [
      { lastLiveVerdict: 'passed', replayedVerdictEqualsLastLive: 'false', replayIssues: '0' },
      { lastLiveVerdict: 'failed', replayedVerdictEqualsLastLive: 'false', replayIssues: '0' },
      { lastLiveVerdict: 'failed', replayedVerdictEqualsLastLive: 'true', replayIssues: '2' },
    ]) {
      const row: Row = { ...failed, artifacts };

      expect(reproducesLiveFailure(row)).toBe(false);
      expect(problems('replay', [row])).toEqual([
        '1 row(s) failed other than by reproducing a failed live verdict: a',
      ]);
    }

    // The same artifacts on a live row excuse nothing: a live failure is a failure.
    expect(problems('live', [{ ...reproduced, mode: 'live' }])).toEqual(['1 row(s) failed: a']);
  });

  test('stale and not-run rows are never green', () => {
    const stale: Row = { ...base('a', 'replay'), status: 'stale' };
    const notRun: Row = { ...base('b', 'replay'), status: 'not-run' };

    expect(problems('replay', [base('c', 'replay'), stale, notRun])).toEqual([
      '1 row(s) are stale: a',
      '1 row(s) are not-run: b',
    ]);
  });

  test('a whole-matrix replay answers for the variants it has no bundle for', () => {
    const matrix = ['a', 'b', 'c', 'd'];
    const rows = [
      base('a', 'replay'),
      blocked('b', 'replay', 'no-recording'),
      // A host variant whose bundle is replayed on another OS is blocked for that reason here.
      {
        ...blocked('c', 'replay', 'no-recording'),
        blocked: { reason: 'replay-platform-mismatch' as const, detail: 'd', evidence: 'e' },
      },
      // A row the config puts out of scope.
      { ...base('d', 'replay'), status: 'excluded' as const },
    ];

    expect(
      batchProblems({ mode: 'replay', rows, indexedRowIds: [], matrixRowIds: matrix })
    ).toEqual([
      '1 of 4 planned variant(s) have no recorded bundle, and this run replays the whole matrix: b',
    ]);
    // A scoped run answers only for the variants it planned: this batch is half the matrix.
    expect(
      batchProblems({
        mode: 'replay',
        rows: rows.slice(0, 2),
        indexedRowIds: [],
        matrixRowIds: matrix,
      })
    ).toEqual([]);
  });

  test('each planned variant has one standing, and only one of them is a gap', () => {
    const indexed = new Set(['recorded', 'unexercised']);

    expect(coverageOf(base('recorded', 'replay'), indexed)).toBe('recorded');
    expect(coverageOf(blocked('unexercised', 'replay', 'no-recording'), indexed)).toBe(
      'unexercised'
    );
    expect(coverageOf(blocked('gap', 'replay', 'no-recording'), indexed)).toBe('missing');
    expect(coverageOf({ ...base('out-of-scope', 'replay'), status: 'excluded' }, indexed)).toBe(
      'deliberately-unrecorded'
    );
    // A variant the plan blocks never reaches a recording: its own reason says so.
    expect(coverageOf(blocked('planned-block', 'replay', 'missing-credential'), indexed)).toBe(
      'deliberately-unrecorded'
    );
  });

  test('a host variant is only missing where its bundles are recorded', () => {
    const hostRow: Row = {
      ...blocked('host-variant', 'replay', 'no-recording'),
      surface: { kind: 'host', host: 'agy', condition: 'skills' },
    };
    const recording = firstTaskConfig.recording.hostPlatform;
    const elsewhere = recording === 'linux' ? 'darwin' : 'linux';

    // Off the recording OS its absence is expected, on it the variant is a gap in the corpus.
    expect(recordedElsewhere(hostRow.surface, elsewhere)).toBe(true);
    expect(recordedElsewhere(hostRow.surface, recording)).toBe(false);
    expect(recordedElsewhere({ kind: 'sdk', entryPoint: 'typescript' }, elsewhere)).toBe(false);
  });

  test('the coverage problem is about the matrix, not about the rows a run happens to cover', () => {
    // Rows that cover the whole matrix and one that ran: a hundred unrecorded variants beside one
    // verdict is what used to exit 0.
    const matrix = Array.from({ length: 12 }, (_, index) => `variant-${index}`);
    const rows: ReadonlyArray<Row> = matrix.map((rowId, index) =>
      index === 0 ? base(rowId, 'replay') : blocked(rowId, 'replay', 'no-recording')
    );
    const problems = batchProblems({
      mode: 'replay',
      rows,
      indexedRowIds: [],
      matrixRowIds: matrix,
    });

    expect(problems).toEqual([
      '11 of 12 planned variant(s) have no recorded bundle, and this run replays the whole matrix: variant-1, variant-2, variant-3, variant-4, variant-5, variant-6, variant-7, variant-8, variant-9, variant-10, variant-11',
    ]);
    // The same rows against a matrix one variant larger: the batch no longer claims all of it.
    expect(
      batchProblems({
        mode: 'replay',
        rows,
        indexedRowIds: [],
        matrixRowIds: [...matrix, 'variant-12'],
      })
    ).toEqual([]);
  });

  test('a host variant with no bundle is blocked as no-recording, before anything is installed', async () => {
    expect(hostVariant).toBeDefined();
    const empty = mkdtempSync(join(tmpdir(), 'first-task-host-empty-'));
    const disabled = await replayRow(hostVariant?.rowId ?? '', empty);

    expect(disabled.blocked?.reason).toBe('host-variants-not-enabled');
    const row = await replayRow(hostVariant?.rowId ?? '', empty, { allowHostVariants: true });

    expect(row.status).toBe('blocked');
    expect(row.blocked?.reason).toBe('no-recording');
    expect(row.artifacts).toEqual({});
  });

  test('an SDK row that was never recorded is blocked as no-recording', async () => {
    // Every planned SDK row has a recorded bundle, so the row is replayed from a fixtures
    // directory that holds none.
    const unrecorded = variants.find(
      variant =>
        variant.surface.kind === 'sdk' &&
        variant.blocked === null &&
        variant.rowId !== sdkVariant?.rowId
    );

    expect(unrecorded).toBeDefined();
    const empty = mkdtempSync(join(tmpdir(), 'first-task-no-bundles-'));
    const row = await replayRow(unrecorded?.rowId ?? '', empty);

    expect(row.status).toBe('blocked');
    expect(row.blocked?.reason).toBe('no-recording');
  });
});
