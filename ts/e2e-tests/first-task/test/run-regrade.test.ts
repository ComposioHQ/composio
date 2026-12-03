/**
 * `regrade` accepts a scorer change offline: it grades the stored traces of a batch again,
 * serves the judge from the exchanges recorded for the same run, and rewrites a row, its trace
 * verdict and its bundle only when the verdict or the case source hash moved. Every test runs
 * on a batch and a fixtures directory built in a temporary directory from committed bundles,
 * with no key and no network.
 */
import { describe, expect, test } from 'bun:test';
import * as BunServices from '@effect/platform-bun/BunServices';
import { Effect } from 'effect';
import { createHash } from 'node:crypto';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sourceHashOf } from '../src/cases/index';
import { firstTaskConfig } from '../src/config';
import type { Row, Trace, TurnVerdict } from '../src/domain';
import { checkIndex, INDEX_FILE, MANIFEST_FILE } from '../src/fixtures/bundle';
import type { LiveVerdict, Manifest } from '../src/fixtures/manifest';
import { packageRoot } from '../src/hosts/home';
import { notRunRow } from '../src/rows';
import { runCaseById } from '../src/run/cells';
import { flippedChecks, REGRADED_ARTIFACT, regradeBatch } from '../src/run/regrade';
import {
  cellOf,
  committedFixtures,
  committedRowIds,
  readJson,
  reindex,
  replayRow,
  reseal,
  writeJson,
} from './run-support';

const AT = '2026-12-04T00:00:00.000Z';
const OLD_HASH = '0000000000000000';

const manifestOf = (dir: string): Manifest => readJson<Manifest>(join(dir, MANIFEST_FILE));
const verdictOf = (dir: string): LiveVerdict => readJson<LiveVerdict>(join(dir, 'verdict.json'));

const committed = committedRowIds().filter(rowId => rowId.includes('__sdk-typescript__'));
/** A committed bundle whose grader asked the judge, and one that ran with no model. */
const judged = committed.find(
  rowId => manifestOf(join(committedFixtures, rowId)).turns.judge.length > 0
);
const seed = committed.find(rowId => rowId.includes('__no-model__'));

interface Batch {
  readonly root: string;
  readonly batchDir: string;
  readonly fixturesRoot: string;
  readonly rowsFile: string;
}

const traceFileOf = (batch: Batch, rowId: string): string =>
  join(batch.batchDir, 'traces', `${rowId}.json`);

/** The row a record batch wrote for a bundle: graded live, with the bundle's verdict. */
const liveRow = (dir: string): Row => {
  const manifest = manifestOf(dir);
  const verdict = verdictOf(dir);
  const cell = cellOf(manifest.rowId);
  return {
    ...notRunRow(cell, {
      batchId: manifest.provenance.batchId,
      startedAt: manifest.recordedAt,
      mode: 'record',
      repoSha: manifest.provenance.repoSha,
      caseSourceHash: manifest.case.sourceHash,
    }),
    status: verdict.passed ? 'passed' : 'failed',
    turns: verdict.turns,
    firstAttempt: verdict.firstAttempt,
    recovered: verdict.recovered,
    funnel: verdict.funnel,
    artifacts: { attempts: '1' },
    dependencies: {
      model: cell.model === null ? 'none' : 'real',
      backend: 'real',
      judge: manifest.turns.judge.length === 0 ? 'none' : 'real',
    },
    timing: { wallMs: 1000, firstCorrectAnswerMs: null },
    traceRef: `traces/${manifest.rowId}.json`,
  };
};

/**
 * A batch directory and a fixtures directory holding private copies of the given committed
 * bundles, as the record batch that promoted them left things. `before` edits a bundle copy
 * first, so the row and the trace file are written from the edited bundle.
 */
const batchOf = (rowIds: ReadonlyArray<string>, before?: (dir: string) => void): Batch => {
  const root = mkdtempSync(join(tmpdir(), 'first-task-regrade-'));
  const fixturesRoot = join(root, firstTaskConfig.recording.fixturesDir);
  const batchDir = join(root, 'results', 'recorded');
  mkdirSync(join(batchDir, 'traces'), { recursive: true });
  const batch = { root, batchDir, fixturesRoot, rowsFile: join(batchDir, 'rows.jsonl') };
  const lines = rowIds.map(rowId => {
    const dir = join(fixturesRoot, rowId);
    cpSync(join(committedFixtures, rowId), dir, { recursive: true });
    before?.(dir);
    const manifest = manifestOf(dir);
    const verdict = verdictOf(dir);
    const kase = runCaseById(manifest.case.id);
    writeJson(traceFileOf(batch, rowId), {
      rowId,
      batchId: manifest.provenance.batchId,
      mode: 'record',
      repoSha: manifest.provenance.repoSha,
      case: {
        id: manifest.case.id,
        title: kase?.title ?? '',
        sourceHash: manifest.case.sourceHash,
        session: kase?.session ?? null,
      },
      surface: manifest.surface,
      model: manifest.model,
      sessionTools: [],
      artifacts: {},
      trace: readJson(join(dir, 'trace.json')),
      verdict: { turns: verdict.turns, funnel: verdict.funnel },
    });
    return JSON.stringify(liveRow(dir));
  });
  writeFileSync(batch.rowsFile, `${lines.join('\n')}\n`);
  reindex(fixturesRoot);
  return batch;
};

/** Every file under a directory with the digest of its bytes. */
const snapshot = (root: string): Readonly<Record<string, string>> =>
  Object.fromEntries(
    (readdirSync(root, { recursive: true }) as Array<string>)
      .filter(entry => statSync(join(root, entry)).isFile())
      .sort()
      .map(entry => [
        entry,
        createHash('sha256')
          .update(readFileSync(join(root, entry)))
          .digest('hex'),
      ])
  );

const regrade = (batch: Batch) =>
  Effect.runPromise(
    regradeBatch({
      batchDir: batch.batchDir,
      fixturesRoot: batch.fixturesRoot,
      at: AT,
      progress: () => undefined,
    }).pipe(Effect.provide(BunServices.layer))
  );

const rowsOf = (batch: Batch): ReadonlyArray<Row> =>
  readFileSync(batch.rowsFile, 'utf8')
    .split('\n')
    .filter(line => line !== '')
    .map(line => JSON.parse(line) as Row);

const failedIds = (turn: TurnVerdict): ReadonlyArray<string> =>
  turn.checks.filter(check => !check.passed).map(check => check.id);

const outcomeOf = (turns: ReadonlyArray<TurnVerdict>) =>
  turns.map(turn => ({ turn: turn.turn, passed: turn.passed, failed: failedIds(turn) }));

/**
 * Rewrites a bundle copy into what an earlier scorer would have left: an older case source
 * hash, and a first turn in which one deciding check has the opposite outcome. Returns the
 * check that was inverted.
 */
const asGradedByAnOlderScorer = (dir: string): string => {
  const verdict = verdictOf(dir);
  const [first, ...rest] = verdict.turns;
  if (first === undefined) throw new Error(`${dir} holds no graded turn`);
  const decisive = first.checks.filter(check => check.diagnostic !== true);
  const inverted = decisive.find(check => !check.passed) ?? decisive[0];
  if (inverted === undefined) throw new Error(`${dir} holds no deciding check`);
  const checks = first.checks.map(check =>
    check === inverted ? { ...check, passed: !check.passed } : check
  );
  const turn: TurnVerdict = {
    ...first,
    checks,
    passed: checks.every(check => check.passed || check.diagnostic === true),
  };
  const turns = [turn, ...rest];
  const passed = turns.every(each => each.passed);
  writeJson(join(dir, 'verdict.json'), { ...verdict, passed, turns });
  const manifest = manifestOf(dir);
  writeJson(join(dir, MANIFEST_FILE), {
    ...manifest,
    case: { ...manifest.case, sourceHash: OLD_HASH },
    lastLiveVerdict: {
      ...manifest.lastLiveVerdict,
      status: passed ? 'passed' : 'failed',
      turns: turns.map(each => ({
        turn: each.turn,
        passed: each.passed,
        failedChecks: each.checks
          .filter(check => !check.passed && check.diagnostic !== true)
          .map(check => check.id),
      })),
    },
  });
  reseal(dir);
  return inverted.id;
};

describe('regrade', () => {
  test('the committed bundles offer a judged row and a row with no model to regrade', () => {
    expect(judged).toBeDefined();
    expect(seed).toBeDefined();
  });

  test('an unchanged grader and source hash write nothing', async () => {
    const batch = batchOf([seed ?? '', judged ?? '']);
    const before = snapshot(batch.root);

    const summary = await regrade(batch);

    expect(summary.needsLiveRerun).toEqual([]);
    expect(summary).toMatchObject({
      rows: 2,
      regraded: 2,
      rehashed: [],
      changed: [],
      bundlesUpdated: [],
    });
    expect([...summary.unchanged].sort()).toEqual([judged ?? '', seed ?? ''].sort());
    expect(snapshot(batch.root)).toEqual(before);
  }, 60_000);

  test('an older source hash and an older verdict are brought in line, and the bundle then replays clean', async () => {
    const rowId = judged ?? '';
    const live = verdictOf(join(committedFixtures, rowId));
    const kase = runCaseById(manifestOf(join(committedFixtures, rowId)).case.id);
    const currentHash = kase === undefined ? '' : sourceHashOf(kase);
    let inverted = '';
    const batch = batchOf([seed ?? '', rowId], dir => {
      if (dir.endsWith(rowId)) inverted = asGradedByAnOlderScorer(dir);
    });
    const dir = join(batch.fixturesRoot, rowId);
    const before = snapshot(batch.root);
    const linesBefore = readFileSync(batch.rowsFile, 'utf8').split('\n');
    const traceBefore = readJson<{ trace: Trace }>(traceFileOf(batch, rowId));
    const older = verdictOf(dir);
    expect(outcomeOf(older.turns)).not.toEqual(outcomeOf(live.turns));

    const summary = await regrade(batch);

    expect(summary.needsLiveRerun).toEqual([]);
    expect(summary.unchanged).toEqual([seed ?? '']);
    expect(summary.bundlesUpdated).toEqual([rowId]);
    expect(summary.changed).toEqual([
      {
        rowId,
        before: expect.objectContaining({ status: older.passed ? 'passed' : 'failed' }),
        after: expect.objectContaining({ status: live.passed ? 'passed' : 'failed' }),
        flipped: [{ turn: 1, checks: [inverted] }],
      },
    ]);

    // The row: rewritten where it stood, graded fields and hash only, with what flipped.
    const linesAfter = readFileSync(batch.rowsFile, 'utf8').split('\n');
    expect(linesAfter.length).toBe(linesBefore.length);
    expect(linesAfter[0]).toBe(linesBefore[0] ?? '');
    const rows = rowsOf(batch);
    expect(rows.map(row => row.rowId)).toEqual([seed ?? '', rowId]);
    const row = rows[1];
    expect(row?.status).toBe(live.passed ? 'passed' : 'failed');
    expect(outcomeOf(row?.turns ?? [])).toEqual(outcomeOf(live.turns));
    expect(row?.funnel).toEqual(live.funnel);
    expect(row?.case.sourceHash).toBe(currentHash);
    expect(JSON.parse(row?.artifacts[REGRADED_ARTIFACT] ?? '{}')).toEqual({
      at: AT,
      fromSourceHash: OLD_HASH,
      toSourceHash: currentHash,
      liveStatus: expect.any(String),
      changed: [{ turn: 1, checks: [inverted] }],
    });
    expect({ ...row, artifacts: {}, case: null, timing: null }).toMatchObject({
      mode: 'record',
      dependencies: { backend: 'real' },
      usage: { modelCalls: 0 },
      cost: { amount: null },
      traceRef: `traces/${rowId}.json`,
    });
    expect(row?.timing.wallMs).toBe(1000);

    // The trace file: the verdict and its source hash moved, the events did not.
    const traceAfter = readJson<{
      trace: Trace;
      case: { sourceHash: string };
      verdict: { turns: ReadonlyArray<TurnVerdict> };
    }>(traceFileOf(batch, rowId));
    expect(traceAfter.trace).toEqual(traceBefore.trace);
    expect(traceAfter.case.sourceHash).toBe(currentHash);
    expect(outcomeOf(traceAfter.verdict.turns)).toEqual(outcomeOf(live.turns));

    // The bundle: verdict and manifest moved, every recorded file kept its bytes.
    const manifest = manifestOf(dir);
    expect(manifest.case.sourceHash).toBe(currentHash);
    expect(manifest.regradedAt).toBe(AT);
    expect(manifest.lastLiveVerdict.status).toBe(live.passed ? 'passed' : 'failed');
    expect(verdictOf(dir)).toMatchObject({
      source: 'live',
      batchId: live.batchId,
      recordedAt: live.recordedAt,
      passed: live.passed,
      firstAttempt: live.firstAttempt,
      recovered: live.recovered,
    });
    expect(outcomeOf(verdictOf(dir).turns)).toEqual(outcomeOf(live.turns));
    const after = snapshot(batch.root);
    const rewritten = Object.keys(after).filter(file => after[file] !== before[file]);
    const fixtures = firstTaskConfig.recording.fixturesDir;
    expect(Object.keys(after)).toEqual(Object.keys(before));
    expect(rewritten.sort()).toEqual(
      [
        join(fixtures, INDEX_FILE),
        join(fixtures, rowId, MANIFEST_FILE),
        join(fixtures, rowId, 'verdict.json'),
        join('results', 'recorded', 'rows.jsonl'),
        join('results', 'recorded', 'traces', `${rowId}.json`),
      ].sort()
    );
    expect(
      await Effect.runPromise(
        checkIndex(batch.fixturesRoot).pipe(Effect.provide(BunServices.layer))
      )
    ).toEqual({ missing: [], unindexed: [], changed: [] });

    // The same replay a pull request runs: fresh, every turn used once, the regraded verdict.
    const replayed = await replayRow(rowId, batch.fixturesRoot);
    expect({ status: replayed.status, blocked: replayed.blocked }).toEqual({
      status: live.passed ? 'passed' : 'failed',
      blocked: null,
    });
    expect(replayed.artifacts.replayIssues).toBe('0');
    expect(replayed.artifacts.replayedVerdictEqualsLastLive).toBe('true');

    // A second regrade finds nothing left to do.
    const again = await regrade(batch);
    expect(again).toMatchObject({ changed: [], rehashed: [], bundlesUpdated: [] });
    expect([...again.unchanged].sort()).toEqual([rowId, seed ?? ''].sort());
    expect(snapshot(batch.root)).toEqual(after);
  }, 240_000);

  test('a judge request with no recorded exchange needs a live rerun, writes nothing and exits non-zero', async () => {
    const rowId = judged ?? '';
    const batch = batchOf([rowId]);
    // The stored answer is not the one the judge was asked about when the run was recorded.
    const file = traceFileOf(batch, rowId);
    const stored = readJson<{ trace: { events: Array<{ type: string; text?: string }> } }>(file);
    const final = [...stored.trace.events].reverse().find(event => event.type === 'final');
    if (final === undefined) throw new Error(`${rowId} holds no final answer`);
    final.text = `${final.text ?? ''} One more sentence the recording never saw.`;
    writeJson(file, stored);
    const before = snapshot(batch.root);

    const summary = await regrade(batch);

    expect(summary).toMatchObject({ regraded: 0, unchanged: [], changed: [], bundlesUpdated: [] });
    expect(summary.needsLiveRerun).toHaveLength(1);
    expect(summary.needsLiveRerun[0]?.rowId).toBe(rowId);
    expect(summary.needsLiveRerun[0]?.reason).toContain('have no recorded exchange');
    expect(snapshot(batch.root)).toEqual(before);

    // The command itself: the same summary on stdout, exit status 1, and no key in its environment.
    const credentials = new Set([
      firstTaskConfig.environment.projectKeyEnv,
      firstTaskConfig.environment.userKeyEnv,
      ...Object.values(firstTaskConfig.providers).map(provider => provider.credentialEnv),
    ]);
    const ran = Bun.spawnSync(
      [
        process.execPath,
        'run',
        'src/bin.ts',
        'regrade',
        '--batch',
        batch.batchDir,
        '--fixtures',
        batch.fixturesRoot,
      ],
      {
        cwd: packageRoot,
        env: Object.fromEntries(
          Object.entries(process.env).filter(([name]) => !credentials.has(name))
        ),
      }
    );
    expect(ran.exitCode).toBe(1);
    const printed = JSON.parse(ran.stdout.toString()) as typeof summary;
    expect(printed.needsLiveRerun.map(row => row.rowId)).toEqual([rowId]);
    expect(snapshot(batch.root)).toEqual(before);
  }, 120_000);

  test('flipped checks are the ones that failed on one side only, diagnostic ones included', () => {
    const turn = (passed: ReadonlyArray<boolean>): TurnVerdict => ({
      turn: 1,
      passed: passed[0] === true,
      checks: [
        { id: 'decisive', passed: passed[0] === true, evidence: '' },
        { id: 'diagnostic', passed: passed[1] === true, evidence: '', diagnostic: true },
        { id: 'steady', passed: false, evidence: '' },
      ],
      firstFailedOperation: null,
    });
    expect(flippedChecks([turn([false, true])], [turn([true, false])])).toEqual([
      { turn: 1, checks: ['decisive', 'diagnostic'] },
    ]);
    expect(flippedChecks([turn([true, true])], [turn([true, true])])).toEqual([]);
  });
});
