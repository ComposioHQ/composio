/**
 * `regrade` accepts a scorer change offline: it grades the stored traces of a batch again,
 * serves the judge from the exchanges recorded for the same run, and rewrites a row, its trace
 * verdict and its bundle only when the verdict or the case source hash moved. Every test runs
 * on a batch and a fixtures directory built in a temporary directory from recorded bundles,
 * with no key and no network.
 */
import { describe, expect, test } from 'bun:test';
import * as BunServices from '@effect/platform-bun/BunServices';
import { Effect, FileSystem, Layer, PlatformError, Schema } from 'effect';
import { createHash } from 'node:crypto';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { sourceHashOf } from '../src/cases/index';
import { firstTaskConfig } from '../src/config';
import { Row, type Trace, type TurnVerdict } from '../src/domain';
import {
  checkIndex,
  EVIDENCE_FILE,
  FAILED_EVIDENCE_DIR,
  INDEX_FILE,
  MANIFEST_FILE,
  readBundle,
} from '../src/fixtures/bundle';
import type { LiveVerdict, Manifest } from '../src/fixtures/manifest';
import { packageRoot } from '../src/hosts/home';
import { notRunRow } from '../src/rows';
import { runCaseById } from '../src/run/variants';
import {
  flippedChecks,
  recordedInputsProblem,
  REGRADED_ARTIFACT,
  regradeBatch,
} from '../src/run/regrade';
import {
  variantOf,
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
/** A recorded bundle whose grader asked the judge, and one that ran with no model. */
const judged = committed.find(
  rowId => manifestOf(join(committedFixtures, rowId)).turns.judge.length > 0
);
const seed = committed.find(rowId => rowId.includes('__no-model__'));
/** A recorded bundle of a run with a model that passed on checks alone, with no judge. */
const deterministic = committed.find(rowId => {
  const manifest = manifestOf(join(committedFixtures, rowId));

  return (
    manifest.model !== null &&
    manifest.turns.judge.length === 0 &&
    manifest.lastLiveVerdict.status === 'passed'
  );
});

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
  const variant = variantOf(manifest.rowId);

  return {
    ...notRunRow(variant, {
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
      model: variant.model === null ? 'none' : 'real',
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
    readdirSync(root, { recursive: true, encoding: 'utf8' })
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

/**
 * A file system on which no file of the given name can be put in place: neither written
 * directly nor renamed into, which is how an atomic replacement ends. Everything else is the
 * real one.
 */
const cannotPutInPlace = (name: string) =>
  Layer.effect(
    FileSystem.FileSystem,
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;

      const refused = (method: string, target: string) =>
        Effect.fail(
          PlatformError.systemError({
            _tag: 'Unknown',
            module: 'FileSystem',
            method,
            pathOrDescriptor: target,
            description: 'no space left on device',
          })
        );

      const overrides: Pick<FileSystem.FileSystem, 'writeFileString' | 'writeFile' | 'rename'> = {
        writeFileString: (file, data, options) =>
          basename(file) === name
            ? refused('writeFileString', file)
            : fs.writeFileString(file, data, options),
        writeFile: (file, data, options) =>
          basename(file) === name ? refused('writeFile', file) : fs.writeFile(file, data, options),
        rename: (from, to) => (basename(to) === name ? refused('rename', to) : fs.rename(from, to)),
      };

      return { ...fs, ...overrides };
    })
  );

/** A regrade that fails where a file of the given name would be put in place. Returns the failure. */
const regradeCutOffAt = (batch: Batch, name: string) =>
  Effect.runPromise(
    regradeBatch({
      batchDir: batch.batchDir,
      fixturesRoot: batch.fixturesRoot,
      at: AT,
      progress: () => undefined,
    }).pipe(Effect.flip, Effect.provide(cannotPutInPlace(name)), Effect.provide(BunServices.layer))
  );

interface StoredEvents {
  events: Array<{ type: string; text?: string; arguments?: Record<string, unknown> }>;
}

/** Edits the `trace.json` of a bundle copy. The caller reseals the bundle. */
const editBundleTrace = (dir: string, edit: (trace: StoredEvents) => void): void => {
  const file = join(dir, 'trace.json');
  const trace = readJson<StoredEvents>(file);

  edit(trace);
  writeJson(file, trace);
};

/** Leaves a bundle copy under an older case source hash, with every file digest in line. */
const underAnOlderHash = (dir: string): void => {
  const manifest = manifestOf(dir);

  writeJson(join(dir, MANIFEST_FILE), {
    ...manifest,
    case: { ...manifest.case, sourceHash: OLD_HASH },
  });
  reseal(dir);
};

const decodeRowLine = Schema.decodeUnknownSync(Schema.fromJsonString(Row));

const rowsOf = (batch: Batch): ReadonlyArray<Row> =>
  readFileSync(batch.rowsFile, 'utf8')
    .split('\n')
    .filter(line => line !== '')
    .map(line => decodeRowLine(line));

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
  test('the recorded bundles offer a judged row and a row with no model to regrade', () => {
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
    // SAFETY: the regrade command prints the same summary object this test got from
    // regradeBatch above, as JSON; the test then reads only its needsLiveRerun row IDs.
    const printed = JSON.parse(ran.stdout.toString()) as typeof summary;

    expect(printed.needsLiveRerun.map(row => row.rowId)).toEqual([rowId]);
    expect(snapshot(batch.root)).toEqual(before);
  }, 120_000);

  test('a run that was sent another request than the case now makes needs a live rerun', async () => {
    const rowId = deterministic ?? '';
    // The recording predates a change of the case's request: the subject was asked something else.
    const batch = batchOf([rowId], dir => {
      editBundleTrace(dir, trace => {
        const asked = trace.events.find(event => event.type === 'user');

        if (asked === undefined) throw new Error(`${rowId} holds no user message`);

        asked.text = `${asked.text ?? ''} Answer in one word.`;
      });
      underAnOlderHash(dir);
    });
    const before = snapshot(batch.root);
    const summary = await regrade(batch);

    expect(summary).toMatchObject({
      regraded: 0,
      unchanged: [],
      rehashed: [],
      changed: [],
      bundlesUpdated: [],
    });
    expect(summary.needsLiveRerun.map(row => row.rowId)).toEqual([rowId]);
    expect(summary.needsLiveRerun[0]?.reason).toContain('user turn 1');
    expect(snapshot(batch.root)).toEqual(before);
  }, 60_000);

  test('a run in another session than the case now opens needs a live rerun', async () => {
    const rowId = deterministic ?? '';
    const batch = batchOf([rowId], underAnOlderHash);
    // The recording predates the toolkit restriction: the subject ran in an unrestricted session.
    const file = traceFileOf(batch, rowId);
    const stored = readJson<{ case: { session: unknown } }>(file);

    writeJson(file, {
      ...stored,
      case: { ...stored.case, session: { toolkits: null, search: true } },
    });
    const before = snapshot(batch.root);
    const summary = await regrade(batch);

    expect(summary).toMatchObject({ regraded: 0, rehashed: [], changed: [], bundlesUpdated: [] });
    expect(summary.needsLiveRerun.map(row => row.rowId)).toEqual([rowId]);
    expect(summary.needsLiveRerun[0]?.reason).toContain('session');
    expect(snapshot(batch.root)).toEqual(before);
  }, 60_000);

  test('a run with no model that executed another lookup than the case holds needs a live rerun', async () => {
    const rowId = seed ?? '';
    const batch = batchOf([rowId], dir => {
      editBundleTrace(dir, trace => {
        const call = trace.events.find(event => event.type === 'tool');

        if (call === undefined) throw new Error(`${rowId} holds no tool call`);

        call.arguments = {
          ...call.arguments,
          tools: [{ tool_slug: 'ANOTHER_TOOL', arguments: {} }],
        };
      });
      underAnOlderHash(dir);
    });
    const before = snapshot(batch.root);
    const summary = await regrade(batch);

    expect(summary).toMatchObject({ regraded: 0, rehashed: [], changed: [], bundlesUpdated: [] });
    expect(summary.needsLiveRerun.map(row => row.rowId)).toEqual([rowId]);
    expect(summary.needsLiveRerun[0]?.reason).toContain('lookup');
    expect(snapshot(batch.root)).toEqual(before);
  }, 60_000);

  test("a trace file that is another batch's is not graded for the row", async () => {
    const rowId = deterministic ?? '';
    const batch = batchOf([rowId], underAnOlderHash);
    const file = traceFileOf(batch, rowId);

    writeJson(file, { ...readJson<object>(file), batchId: 'another-batch' });
    const before = snapshot(batch.root);
    const summary = await regrade(batch);

    expect(summary).toMatchObject({ regraded: 0, rehashed: [], changed: [], bundlesUpdated: [] });
    expect(summary.needsLiveRerun.map(row => row.rowId)).toEqual([rowId]);
    expect(summary.needsLiveRerun[0]?.reason).toContain('batchId');
    expect(snapshot(batch.root)).toEqual(before);
  }, 60_000);

  test('a bundle of the same batch that holds another run than the stored trace is left alone', async () => {
    const rowId = deterministic ?? '';
    const batch = batchOf([rowId], underAnOlderHash);
    const bundleDir = join(batch.fixturesRoot, rowId);
    // The row was recorded a second time under the same batch ID. The second run answered
    // otherwise and was kept as failed evidence, and its trace took the place of the first's.
    const evidenceDir = join(batch.batchDir, FAILED_EVIDENCE_DIR, rowId);

    cpSync(bundleDir, evidenceDir, { recursive: true });
    renameSync(join(evidenceDir, MANIFEST_FILE), join(evidenceDir, EVIDENCE_FILE));
    editBundleTrace(evidenceDir, trace => {
      const said = trace.events.filter(event => event.type === 'model').at(-1);
      const final = trace.events.filter(event => event.type === 'final').at(-1);

      if (said === undefined || final === undefined) throw new Error(`${rowId} holds no answer`);

      said.text = 'I could not find that item.';
      final.text = 'I could not find that item.';
    });
    const evidence = readJson<{ files: Array<{ path: string; sha256: string; bytes: number }> }>(
      join(evidenceDir, EVIDENCE_FILE)
    );

    writeJson(join(evidenceDir, EVIDENCE_FILE), {
      ...evidence,
      files: evidence.files.map(listed => {
        const bytes = readFileSync(join(evidenceDir, ...listed.path.split('/')));

        return {
          path: listed.path,
          sha256: createHash('sha256').update(bytes).digest('hex'),
          bytes: bytes.byteLength,
        };
      }),
    });
    const file = traceFileOf(batch, rowId);

    writeJson(file, {
      ...readJson<object>(file),
      trace: readJson(join(evidenceDir, 'trace.json')),
    });
    const bundleBefore = snapshot(bundleDir);
    const indexBefore = readFileSync(join(batch.fixturesRoot, INDEX_FILE), 'utf8');
    const summary = await regrade(batch);

    // The first run's bundle keeps its verdict: the stored trace is not the run it recorded.
    expect(summary.bundlesUpdated).toEqual([]);
    expect(snapshot(bundleDir)).toEqual(bundleBefore);
    expect(readFileSync(join(batch.fixturesRoot, INDEX_FILE), 'utf8')).toBe(indexBefore);
    // The row is graded on its own run, the second one.
    expect(summary.needsLiveRerun).toEqual([]);
    expect(summary.changed.map(row => row.rowId)).toEqual([rowId]);
    expect(summary.changed[0]?.after.status).toBe('failed');
    expect(rowsOf(batch)[0]?.status).toBe('failed');
  }, 60_000);

  test.each([INDEX_FILE, MANIFEST_FILE])(
    'a regrade cut off before %s is in place is finished by running it again',
    async cutOffAt => {
      const rowId = judged ?? '';
      const batch = batchOf([seed ?? '', rowId], dir => {
        if (dir.endsWith(rowId)) asGradedByAnOlderScorer(dir);
      });
      const live = verdictOf(join(committedFixtures, rowId));
      const kase = runCaseById(manifestOf(join(committedFixtures, rowId)).case.id);
      const currentHash = kase === undefined ? '' : sourceHashOf(kase);
      const rowsBefore = readFileSync(batch.rowsFile, 'utf8');
      const fixturesBefore = snapshot(batch.fixturesRoot);
      const failure = await regradeCutOffAt(batch, cutOffAt);

      expect(failure._tag).toBe('first-task/RegradeError');
      // The bundle was touched, the index does not vouch for it, and the rows were not reached.
      expect(snapshot(batch.fixturesRoot)).not.toEqual(fixturesBefore);
      expect(readFileSync(batch.rowsFile, 'utf8')).toBe(rowsBefore);

      const summary = await regrade(batch);

      expect(summary.needsLiveRerun).toEqual([]);
      expect(summary.bundlesUpdated).toEqual([rowId]);
      expect(summary.changed.map(row => row.rowId)).toEqual([rowId]);
      expect(
        await Effect.runPromise(
          checkIndex(batch.fixturesRoot).pipe(Effect.provide(BunServices.layer))
        )
      ).toEqual({ missing: [], unindexed: [], changed: [] });
      expect(manifestOf(join(batch.fixturesRoot, rowId)).case.sourceHash).toBe(currentHash);
      expect(outcomeOf(verdictOf(join(batch.fixturesRoot, rowId)).turns)).toEqual(
        outcomeOf(live.turns)
      );
      expect(rowsOf(batch)[1]?.case.sourceHash).toBe(currentHash);
      expect(readdirSync(batch.batchDir).sort()).toEqual(['rows.jsonl', 'traces']);
      // Every file of the bundle is the one its manifest lists again.
      const bundle = await Effect.runPromise(
        readBundle(batch.fixturesRoot, rowId).pipe(Effect.provide(BunServices.layer))
      );

      expect(bundle.verdict.passed).toBe(live.passed);
      expect(bundle.manifest.regradedAt).toBe(AT);

      const again = await regrade(batch);

      expect(again).toMatchObject({ changed: [], rehashed: [], bundlesUpdated: [] });
      expect([...again.unchanged].sort()).toEqual([rowId, seed ?? ''].sort());
    },
    240_000
  );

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

describe('recordedInputsProblem', () => {
  const kase = {
    userTurns: ['Look up item 8863.', 'Now give me only its title.'],
    session: { toolkits: ['hackernews'], search: true },
    fixedLookup: { slug: 'HACKERNEWS_GET_ITEM', arguments: { id: 8863 } },
  };
  const withModel: Pick<Row, 'model'> = {
    model: {
      label: 'model',
      provider: 'provider',
      requestedId: 'model',
      advertisedId: 'model',
      observedId: 'model',
    },
  };

  const user = (turn: number, text: string): Trace['events'][number] => ({
    type: 'user',
    turn,
    text,
  });

  const final = (
    turn: number,
    ended: 'answered' | 'max-model-calls' | 'timeout'
  ): Trace['events'][number] => ({ type: 'final', turn, text: '', ended });

  const lookup = (tools: unknown): Trace['events'][number] => ({
    type: 'tool',
    turn: 1,
    callId: 'fixed-lookup',
    name: 'COMPOSIO_MULTI_EXECUTE_TOOL',
    arguments: { tools, sync_response_to_workbench: false },
    outcome: 'executed',
    result: '{}',
    resultBytes: 2,
    ms: 1,
  });

  const stored = (events: Trace['events'], session: unknown = kase.session) => ({
    trace: { events },
    storedCase: { id: 'case', session },
  });

  const [first = '', second = ''] = kase.userTurns;

  test('a run that was sent every turn of the case in its session has the case as its inputs', () => {
    expect(
      recordedInputsProblem(
        kase,
        withModel,
        stored([user(1, first), final(1, 'answered'), user(2, second), final(2, 'answered')])
      )
    ).toBeNull();
  });

  test('a run that a limit stopped before the later turns was still a run of the case', () => {
    expect(
      recordedInputsProblem(kase, withModel, stored([user(1, first), final(1, 'max-model-calls')]))
    ).toBeNull();
    expect(recordedInputsProblem(kase, withModel, stored([user(1, first)]))).toBeNull();
  });

  test('a run that answered every turn it was sent ran a case with fewer turns', () => {
    expect(
      recordedInputsProblem(kase, withModel, stored([user(1, first), final(1, 'answered')]))
    ).toContain('1 user turn');
  });

  test('another request, an extra turn, or no recorded request is not the case', () => {
    expect(
      recordedInputsProblem(
        kase,
        withModel,
        stored([user(1, first), final(1, 'answered'), user(2, 'Something else.')])
      )
    ).toContain('user turn 2');
    expect(
      recordedInputsProblem(
        { ...kase, userTurns: [first] },
        withModel,
        stored([user(1, first), final(1, 'answered'), user(2, second), final(2, 'answered')])
      )
    ).toContain('2 user turn');
    expect(recordedInputsProblem(kase, withModel, stored([final(1, 'timeout')]))).toContain(
      'no user message'
    );
  });

  test('another toolkit restriction, another search setting, or no recorded session is not the case', () => {
    const events = [user(1, first), final(1, 'answered'), user(2, second), final(2, 'answered')];

    for (const session of [
      { toolkits: null, search: true },
      { toolkits: ['hackernews', 'github'], search: true },
      { toolkits: ['hackernews'], search: false },
      null,
    ]) {
      expect(recordedInputsProblem(kase, withModel, stored(events, session))).toContain('session');
    }

    expect(
      recordedInputsProblem(kase, withModel, { trace: { events }, storedCase: { id: 'case' } })
    ).toContain('session');
    const unrestricted = { toolkits: null, search: true };

    expect(
      recordedInputsProblem(
        { ...kase, session: unrestricted },
        withModel,
        stored(events, unrestricted)
      )
    ).toBeNull();
  });

  test("a run with no model is a run of the case when it executed the case's fixed lookup", () => {
    const noModel = { model: null };
    const sent = [{ tool_slug: kase.fixedLookup.slug, arguments: kase.fixedLookup.arguments }];

    expect(recordedInputsProblem(kase, noModel, stored([lookup(sent)]))).toBeNull();
    expect(
      recordedInputsProblem(
        kase,
        noModel,
        stored([lookup([{ tool_slug: kase.fixedLookup.slug, arguments: { id: 1 } }])])
      )
    ).toContain('lookup');
    expect(recordedInputsProblem(kase, noModel, stored([final(1, 'timeout')]))).toContain('lookup');
    expect(
      recordedInputsProblem({ ...kase, fixedLookup: undefined }, noModel, stored([lookup(sent)]))
    ).toContain('lookup');
  });
});
