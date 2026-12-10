/**
 * A replay has to fail for the right reason. Each test copies a recorded bundle, breaks one
 * thing in the copy, and shows the row that comes out: a failure the graders or the replay
 * check name, or a stale row. None of them may pass. The last group runs the command line
 * itself on a copy of the package, because what it prints and how it exits are part of what
 * a pull request sees.
 */
import { describe, expect, test } from 'bun:test';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as BunServices from '@effect/platform-bun/BunServices';
import { Effect } from 'effect';
import { sourceHashOf } from '../src/cases/index';
import { HN_8863 } from '../src/cases/expectations';
import { firstTaskConfig } from '../src/config';
import type { Row } from '../src/domain';
import { INDEX_FILE, readBundle, type Recording } from '../src/fixtures/bundle';
import { packageRoot } from '../src/hosts/home';
import { runCaseById } from '../src/run/variants';
import { settleRecording } from '../src/run/record';
import { batchProblems, reproducesLiveFailure } from '../src/run/replay';
import { failureOf, nextStepOf } from '../src/report/next-step';
import {
  variantOf,
  committedRowIds,
  copyBundle,
  failedChecks,
  readJson,
  reindex,
  replayContext,
  replayRow,
  reseal,
  writeJson,
} from './run-support';

const TIMEOUT = 180_000;
const rowIds = committedRowIds();

/** A model-less Hacker News lookup: the record comes straight out of the cassette. */
const lookupRow = rowIds.find(
  rowId =>
    rowId.startsWith('seed-hn-8863__') &&
    rowId.includes('sdk-typescript') &&
    rowId.includes('__no-model__')
);
/** A bundle with model turns, tool calls and a judge turn. */
// An SDK row: its model and judge are both recorded, which every fault below needs.
const modelRow = rowIds.find(rowId => rowId.includes('__sdk-') && !rowId.includes('__no-model__'));

interface FixtureFile {
  fixtures: Array<{
    firstTask?: { key: { turnIndex: number } };
    response: { toolCalls?: unknown };
  }>;
}

describe('faults a replay must catch', () => {
  test('the recorded bundles the faults are made from exist', () => {
    expect(lookupRow).toBeDefined();
    expect(modelRow).toBeDefined();
  });

  test(
    'wrong record: a cassette that returns another author fails the record check',
    async () => {
      const { root, dir } = copyBundle(lookupRow ?? '');
      const cassette = join(dir, 'backend.cassette.json');
      const text = JSON.stringify(readJson(cassette));

      expect(text).toContain(`"${HN_8863.by}"`);
      writeJson(cassette, JSON.parse(text.replaceAll(`"${HN_8863.by}"`, '"mallory"')));

      // The manifest notices an edited file before anything is replayed.
      const edited = await replayRow(lookupRow ?? '', root);

      expect(edited.status).toBe('stale');
      expect(edited.statusDetail).toContain('differs from the digest in the manifest');

      // A recording that genuinely held the other author reaches the grader, which refuses it.
      reseal(dir);
      const row = await replayRow(lookupRow ?? '', root);

      expect(row.status).toBe('failed');
      expect(failedChecks(row)).toContain('record-matches-expectation');
      const evidence = row.turns
        .flatMap(turn => turn.checks)
        .find(check => check.id === 'record-matches-expectation')?.evidence;

      expect(evidence).toContain('mallory');
      // The replay itself matched: the failure is the grader's, not a transport mismatch.
      expect(row.artifacts.replayIssues).toBe('0');
      expect(row.artifacts.replayedVerdictEqualsLastLive).toBe('false');
    },
    TIMEOUT
  );

  test(
    'missing required call: without the model turn that made the first tool call, nothing passes',
    async () => {
      const { root, dir } = copyBundle(modelRow ?? '');
      const file = join(dir, 'llm', 'recording.json');
      const recording = readJson<FixtureFile>(file);
      const first = recording.fixtures.findIndex(
        fixture =>
          fixture.firstTask?.key.turnIndex === 0 && fixture.response.toolCalls !== undefined
      );

      expect(first).toBeGreaterThanOrEqual(0);
      recording.fixtures.splice(first, 1);
      writeJson(file, recording);
      reseal(dir);

      const row = await replayRow(modelRow ?? '', root);

      expect(row.status).toBe('failed');
      expect(row.usage.toolCalls).toBe(0);
      expect(row.statusDetail).toContain('the replay did not match its recording');
      // The manifest still lists the turn, so the replay names it as missing from the bundle.
      expect(row.statusDetail).toMatch(/missing llm turn/);
      expect(row.statusDetail).toMatch(/unmatched llm turn/);
    },
    TIMEOUT
  );

  test(
    'empty trace: a bundle with no model turns cannot pass',
    async () => {
      const { root, dir } = copyBundle(modelRow ?? '');
      const file = join(dir, 'llm', 'recording.json');

      writeJson(file, { ...readJson<FixtureFile>(file), fixtures: [] });
      reseal(dir);

      const row = await replayRow(modelRow ?? '', root);

      expect(row.status).toBe('failed');
      expect(row.usage.modelCalls).toBe(0);
      expect(row.usage.toolCalls).toBe(0);
      expect(row.turns.every(turn => !turn.passed)).toBe(true);
      expect(row.firstAttempt).toBe(false);
    },
    TIMEOUT
  );

  test(
    'stale recording: a case whose source changed since the recording is stale, never passed',
    async () => {
      const { root, dir } = copyBundle(modelRow ?? '');
      const manifestFile = join(dir, 'manifest.json');
      const manifest = readJson<{ case: { sourceHash: string } }>(manifestFile);

      manifest.case.sourceHash = '0000000000000000';
      writeJson(manifestFile, manifest);
      // Promoted as it is, so the index is not what turns the row stale.
      reindex(root);

      const row = await replayRow(modelRow ?? '', root);

      expect(row.status).toBe('stale');
      expect(row.statusDetail).toMatch(/case/);
      expect(row.turns).toEqual([]);
      expect(row.usage.modelCalls).toBe(0);
    },
    TIMEOUT
  );
});

interface Interaction {
  id: string;
  path: string;
}

describe('a replay serves only what the manifest lists', () => {
  test(
    'a fixture file dropped into a channel directory is refused, never loaded',
    async () => {
      for (const channel of ['llm', 'judge'] as const) {
        const { root, dir } = copyBundle(lookupRow ?? '');

        mkdirSync(join(dir, channel), { recursive: true });
        writeJson(join(dir, channel, 'aaa-shadow.json'), { fixtures: [] });
        const row = await replayRow(lookupRow ?? '', root);

        expect(row.status).toBe('stale');
        expect(row.statusDetail).toContain(`${channel}/aaa-shadow.json`);
        expect(row.statusDetail).toContain('not listed in the manifest');
      }
    },
    TIMEOUT
  );

  test(
    'an unlisted judge file is refused before any recorded turn is replayed',
    async () => {
      const { root, dir } = copyBundle(modelRow ?? '');
      const listed = join(dir, 'judge', 'recording.json');
      const passing = readJson(listed);

      // The file AIMock would load first carries the original labels; the listed one is
      // left as recorded, so only the directory listing gives the extra file away.
      writeJson(join(dir, 'judge', 'aaa-shadow.json'), passing);
      const row = await replayRow(modelRow ?? '', root);

      expect(row.status).toBe('stale');
      expect(row.statusDetail).toContain('judge/aaa-shadow.json');
      expect(row.usage.modelCalls).toBe(0);
    },
    TIMEOUT
  );

  test(
    'an exchange added to the cassette that the manifest does not list fails the replay',
    async () => {
      const { root, dir } = copyBundle(lookupRow ?? '');
      const file = join(dir, 'backend.cassette.json');
      const cassette = readJson<{ interactions: Array<Interaction> }>(file);
      const first = cassette.interactions[0];

      if (first === undefined) throw new Error('the cassette has no interactions');

      const extra = `backend#${String(cassette.interactions.length).padStart(3, '0')}`;

      cassette.interactions.push({ ...first, id: extra, path: '/api/v3.1/never' });
      writeJson(file, cassette);
      reseal(dir);

      const row = await replayRow(lookupRow ?? '', root);

      expect(row.status).toBe('failed');
      expect(row.statusDetail).toContain(`unlisted backend turn ${extra}`);
      expect(row.artifacts.replayIssues).toBe('1');
    },
    TIMEOUT
  );

  test(
    'a model turn added to a listed fixture file that the manifest does not list fails the replay',
    async () => {
      const { root, dir } = copyBundle(modelRow ?? '');
      const file = join(dir, 'llm', 'recording.json');
      const recording = readJson<{
        fixtures: Array<{
          match: { turnIndex: number };
          firstTask: { id: string; key: { turnIndex: number } };
        }>;
      }>(file);
      const last = recording.fixtures.at(-1);

      if (last === undefined) throw new Error('the recording holds no model turn');

      const extra = structuredClone(last);

      extra.match.turnIndex = 9;
      extra.firstTask.key.turnIndex = 9;
      extra.firstTask.id = '009-extra';
      recording.fixtures.push(extra);
      writeJson(file, recording);
      reseal(dir);

      const row = await replayRow(modelRow ?? '', root);

      expect(row.status).toBe('failed');
      expect(row.statusDetail).toMatch(/unlisted llm turn/);
    },
    TIMEOUT
  );
});

describe('a replay consults the fixture index', () => {
  test(
    'an indexed bundle that is gone from disk is stale, not a row that was never recorded',
    async () => {
      const { root, dir } = copyBundle(lookupRow ?? '');

      rmSync(dir, { recursive: true });
      const row = await replayRow(lookupRow ?? '', root);

      expect(row.status).toBe('stale');
      expect(row.blocked).toBeNull();
      expect(row.statusDetail).toContain('bun run fixtures:fetch --force');
    },
    TIMEOUT
  );

  test(
    'a bundle the index does not list, or lists with another manifest, is stale',
    async () => {
      const unindexed = copyBundle(lookupRow ?? '');

      rmSync(join(unindexed.root, INDEX_FILE));
      const first = await replayRow(lookupRow ?? '', unindexed.root);

      expect(first.status).toBe('stale');
      expect(first.statusDetail).toContain('does not list it');

      const edited = copyBundle(lookupRow ?? '');
      const manifestFile = join(edited.dir, 'manifest.json');

      writeJson(manifestFile, {
        ...readJson<Record<string, unknown>>(manifestFile),
        userId: 'first-task-someone-else',
      });
      const second = await replayRow(lookupRow ?? '', edited.root);

      expect(second.status).toBe('stale');
      expect(second.statusDetail).toContain('edited after it was promoted');
    },
    TIMEOUT
  );

  test(
    'a recording dated in the future is stale even when the index agrees with it',
    async () => {
      const { root, dir } = copyBundle(lookupRow ?? '');
      const manifestFile = join(dir, 'manifest.json');

      writeJson(manifestFile, {
        ...readJson<Record<string, unknown>>(manifestFile),
        recordedAt: '2099-01-01T00:00:00.000Z',
      });
      reindex(root);
      const row = await replayRow(lookupRow ?? '', root);

      expect(row.status).toBe('stale');
      expect(row.statusDetail).toContain('recorded-in-future');
    },
    TIMEOUT
  );
});

describe('a bundle recorded from a failed live run', () => {
  /** The lookup bundle with a cassette that returns another author, sealed as recorded. */
  const wrongAuthor = (): { root: string; dir: string } => {
    const copy = copyBundle(lookupRow ?? '');
    const cassette = join(copy.dir, 'backend.cassette.json');
    const text = JSON.stringify(readJson(cassette));

    writeJson(cassette, JSON.parse(text.replaceAll(`"${HN_8863.by}"`, '"mallory"')));
    reseal(copy.dir);
    return copy;
  };

  /**
   * Rewrites the bundle's live verdict to what a failed live run of this trace would record: the
   * graded turns, funnel and first-attempt fields the replay of this bundle derives.
   */
  const recordVerdict = (
    dir: string,
    row: Pick<Row, 'turns' | 'funnel' | 'firstAttempt' | 'recovered'>
  ): void => {
    const verdictFile = join(dir, 'verdict.json');

    writeJson(verdictFile, {
      ...readJson<Record<string, unknown>>(verdictFile),
      passed: false,
      turns: row.turns,
      funnel: row.funnel,
      firstAttempt: row.firstAttempt,
      recovered: row.recovered,
    });
    const manifestFile = join(dir, 'manifest.json');
    const manifest = readJson<{ lastLiveVerdict: Record<string, unknown> }>(manifestFile);

    manifest.lastLiveVerdict = {
      ...manifest.lastLiveVerdict,
      status: 'failed',
      turns: row.turns.map(turn => ({ turn: turn.turn, passed: turn.passed })),
      firstAttempt: row.firstAttempt,
      recovered: row.recovered,
    };
    writeJson(manifestFile, manifest);
    reseal(dir);
  };

  test(
    'replays to the same failing checks, and that reproduction is not a batch failure',
    async () => {
      const { root, dir } = wrongAuthor();
      const live = await replayRow(lookupRow ?? '', root);

      expect(failedChecks(live)).toContain('record-matches-expectation');
      // Against a bundle that says the live run passed, this failure is a regression.
      expect(live.statusDetail).toContain('differs from the last live verdict (passed');
      expect(reproducesLiveFailure(live)).toBe(false);

      recordVerdict(dir, live);
      const row = await replayRow(lookupRow ?? '', root);

      expect(row.status).toBe('failed');
      expect(row.statusDetail).toContain('reproduces the last live verdict, which failed');
      expect(row.statusDetail).toContain('record-matches-expectation');
      expect(row.artifacts.lastLiveVerdict).toBe('failed');
      expect(row.artifacts.replayedVerdictEqualsLastLive).toBe('true');
      expect(row.artifacts.replayIssues).toBe('0');
      expect(failedChecks(row)).toEqual(failedChecks(live));
      expect(reproducesLiveFailure(row)).toBe(true);
      expect(batchProblems({ mode: 'replay', rows: [row], indexedRowIds: [row.rowId] })).toEqual(
        []
      );
    },
    TIMEOUT
  );

  test(
    'fails visibly when the replay no longer fails the way the live run did',
    async () => {
      const failing = wrongAuthor();
      const live = await replayRow(lookupRow ?? '', failing.root);
      // The recorded verdict says the live run failed, and the replay now passes.
      const passes = copyBundle(lookupRow ?? '');

      recordVerdict(passes.dir, live);
      const row = await replayRow(lookupRow ?? '', passes.root);

      expect(row.status).toBe('failed');
      expect(row.statusDetail).toContain('differs from the last live verdict (failed');
      expect(row.statusDetail).toContain('passed in the replay');
      expect(row.artifacts.replayedVerdictEqualsLastLive).toBe('false');
      expect(row.turns.every(turn => turn.passed)).toBe(true);
      expect(failureOf(row)).toEqual({ step: null, turn: null, check: null });
      expect(nextStepOf(row)).toContain('The replay disagrees with its recording');
      expect(reproducesLiveFailure(row)).toBe(false);
      expect(batchProblems({ mode: 'replay', rows: [row], indexedRowIds: [] })).toHaveLength(1);

      // It still fails, on another check than the one the live run failed.
      recordVerdict(failing.dir, {
        ...live,
        turns: live.turns.map(turn => ({
          ...turn,
          checks: turn.checks.map(check =>
            check.passed ? check : { ...check, id: 'some-other-check' }
          ),
        })),
      });
      const other = await replayRow(lookupRow ?? '', failing.root);

      expect(other.status).toBe('failed');
      expect(other.statusDetail).toContain('differs from the last live verdict (failed');
      expect(other.statusDetail).toContain('some-other-check');
      expect(reproducesLiveFailure(other)).toBe(false);
    },
    TIMEOUT
  );
});

describe('which recordings are promoted', () => {
  /** A bundle on disk as the recording it was written from, to settle it again. */
  const recordingFrom = (root: string, rowId: string): Promise<Recording> =>
    Effect.runPromise(
      readBundle(root, rowId).pipe(
        Effect.map((bundle): Recording => ({
          meta: {
            rowId: bundle.manifest.rowId,
            case: bundle.manifest.case,
            model: bundle.manifest.model,
            surface: bundle.manifest.surface,
            ...(bundle.manifest.userId !== undefined && { userId: bundle.manifest.userId }),
            versions: bundle.manifest.versions,
            toolSchemaDigest: bundle.manifest.toolSchemaDigest,
            promptRevisionDigest: bundle.manifest.promptRevisionDigest,
            recordedAt: bundle.manifest.recordedAt,
            provenance: { batchId: 'test-record', repoSha: bundle.manifest.provenance.repoSha },
          },
          llm: bundle.llm,
          backend: bundle.backend,
          judge: bundle.judge,
          trace: bundle.trace,
          verdict: {
            turns: bundle.verdict.turns,
            funnel: bundle.verdict.funnel,
            firstAttempt: bundle.verdict.firstAttempt,
            recovered: bundle.verdict.recovered,
          },
        })),
        Effect.provide(BunServices.layer)
      )
    );

  const complete = {
    captured: {
      mode: 'record',
      llm: null,
      judge: null,
      backend: { exchanges: 0, unmatched: [], unused: [] },
    },
    attempts: 1,
  } as const;

  const settle = (
    recording: Recording,
    status: Row['status'],
    executed: typeof complete | { captured: typeof complete.captured; attempts: number } = complete
  ) => {
    const rowId = recording.meta.rowId;
    const variant = variantOf(rowId);
    const kase = runCaseById(variant.case.id);

    if (kase === undefined) throw new Error(`${variant.case.id} is not registered`);

    const fixtures = mkdtempSync(join(tmpdir(), 'first-task-promoted-'));
    const context = replayContext(fixtures);

    return Effect.runPromise(
      settleRecording({
        input: {
          variant,
          kase,
          context,
          userId: recording.meta.userId ?? '',
          caseSourceHash: sourceHashOf(kase),
        },
        kase,
        executed,
        recording,
        status,
      }).pipe(
        Effect.map(settled => ({
          settled,
          fixtures,
          promoted: existsSync(join(fixtures, rowId, 'manifest.json')),
          evidence:
            existsSync(join(context.resultsRoot, context.batchId)) ||
            existsSync(join(context.resultsRoot, 'test-record', 'failed-evidence', rowId)),
        })),
        Effect.provide(BunServices.layer)
      )
    );
  };

  /** The lookup recording with a cassette that returns another author, and the verdict that earns. */
  const failedLive = async (): Promise<Recording> => {
    const { root, dir } = copyBundle(lookupRow ?? '');
    const cassette = join(dir, 'backend.cassette.json');
    const text = JSON.stringify(readJson(cassette));

    writeJson(cassette, JSON.parse(text.replaceAll(`"${HN_8863.by}"`, '"mallory"')));
    reseal(dir);
    const live = await replayRow(lookupRow ?? '', root);
    const recording = await recordingFrom(root, lookupRow ?? '');

    // The verdict a failed live run of this bundle earns: everything derived from its trace.
    return {
      ...recording,
      verdict: {
        turns: live.turns,
        funnel: live.funnel,
        firstAttempt: live.firstAttempt,
        recovered: live.recovered,
      },
    };
  };

  test(
    'a passing recording that replays cleanly is promoted and indexed',
    async () => {
      const recording = await recordingFrom(copyBundle(lookupRow ?? '').root, lookupRow ?? '');
      const { settled, fixtures, promoted } = await settle(recording, 'passed');

      expect(settled.recording).toBe('promoted');
      expect(promoted).toBe(true);
      expect((await replayRow(lookupRow ?? '', fixtures)).status).toBe('passed');
    },
    TIMEOUT
  );

  test(
    'a recording of a failed live run is promoted with its failed verdict, and replays to it',
    async () => {
      const recording = await failedLive();

      expect(recording.verdict.turns.some(turn => !turn.passed)).toBe(true);
      const { settled, fixtures, promoted } = await settle(recording, 'failed');

      expect(settled.recording).toBe('promoted (last live verdict: failed)');
      expect(promoted).toBe(true);
      const manifest = readJson<{
        lastLiveVerdict: { status: string; turns: Array<{ failedChecks: Array<string> }> };
      }>(join(fixtures, lookupRow ?? '', 'manifest.json'));

      expect(manifest.lastLiveVerdict.status).toBe('failed');
      expect(manifest.lastLiveVerdict.turns.flatMap(turn => turn.failedChecks)).toContain(
        'record-matches-expectation'
      );
      const row = await replayRow(lookupRow ?? '', fixtures);

      expect(row.status).toBe('failed');
      expect(reproducesLiveFailure(row)).toBe(true);
    },
    TIMEOUT
  );

  test(
    'a recording whose replay does not arrive at the live verdict is kept as evidence instead',
    async () => {
      // The live run is said to have failed, and the recording replays as a pass.
      const passing = await recordingFrom(copyBundle(lookupRow ?? '').root, lookupRow ?? '');
      const failing = await failedLive();
      const claimed = { ...passing, verdict: failing.verdict };
      const { settled, promoted } = await settle(claimed, 'failed');

      expect(promoted).toBe(false);
      expect(settled.recording).toContain('not promoted: the live run failed');
      expect(settled.recording).toContain('differs from the last live verdict');
      expect(settled.location).toContain('failed-evidence');
    },
    TIMEOUT
  );

  test(
    'a run that was blocked, or needed a second attempt, is never promoted',
    async () => {
      const recording = await recordingFrom(copyBundle(lookupRow ?? '').root, lookupRow ?? '');
      const blocked = await settle(recording, 'blocked');

      expect(blocked.promoted).toBe(false);
      expect(blocked.settled.recording).toContain('the live run was blocked, not graded');

      const retried = await settle(recording, 'passed', { ...complete, attempts: 2 });

      expect(retried.promoted).toBe(false);
      expect(retried.settled.recording).toContain('needed 2 attempts');
    },
    TIMEOUT
  );
});

const CANARY = 'sk-CANARY0123456789abcdefghijXYZ';
const credentialNames = [
  firstTaskConfig.environment.projectKeyEnv,
  firstTaskConfig.environment.userKeyEnv,
  ...Object.values(firstTaskConfig.providers).map(provider => provider.credentialEnv),
];

/**
 * The package as a pull request checks it out, in a scratch directory: sources, drivers and
 * fixtures are copied so a test can break them; dependencies and the SDK cache are shared.
 */
const packageCopy = (): string => {
  const copy = mkdtempSync(join(tmpdir(), 'first-task-package-'));

  for (const name of ['src', 'drivers', firstTaskConfig.recording.fixturesDir]) {
    cpSync(join(packageRoot, name), join(copy, name), { recursive: true });
  }

  for (const name of [
    'first-task.config.ts',
    'package.json',
    'tsconfig.json',
    'models.dev.prices.json',
    'fixtures.lock.json',
  ]) {
    cpSync(join(packageRoot, name), join(copy, name));
  }

  mkdirSync(join(packageRoot, '.cache'), { recursive: true });

  for (const name of ['node_modules', '.cache']) {
    if (existsSync(join(packageRoot, name))) symlinkSync(join(packageRoot, name), join(copy, name));
  }

  return copy;
};

interface Summary {
  problems: Array<string>;
  rows: Array<{ rowId: string; status: string; blocked: string | null; statusDetail?: string }>;
}

/** What the replay command did: its exit status, its output and the summary it printed. */
interface CliRun {
  exitCode: number;
  stdout: string;
  stderr: string;
  summary: Summary;
}

const replayCli = (copy: string, args: ReadonlyArray<string>): CliRun => {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      // The copy sits outside the repository, where a checkout SDK has no source to run.
      ([name]) => !credentialNames.includes(name) && name !== 'FIRST_TASK_SDK_SOURCE'
    )
  );
  const done = Bun.spawnSync(
    [process.execPath, 'run', 'src/bin.ts', 'run', '--mode', 'replay', ...args],
    { cwd: copy, env, stdout: 'pipe', stderr: 'pipe' }
  );
  const stdout = done.stdout.toString();
  const summary: Summary = JSON.parse(stdout);

  return { exitCode: done.exitCode, stdout, stderr: done.stderr.toString(), summary };
};

describe('the command line in replay mode', () => {
  test(
    'exits 0 for a recorded bundle that replays',
    () => {
      const ran = replayCli(packageCopy(), ['--row', lookupRow ?? '']);

      expect(ran.summary.rows.map(row => row.status)).toEqual(['passed']);
      expect(ran.summary.problems).toEqual([]);
      expect(ran.exitCode).toBe(0);
    },
    TIMEOUT
  );

  test(
    'prints what it wrote: a value the scanner redacts on disk is not printed in clear',
    () => {
      const copy = packageCopy();
      const fixtures = join(copy, firstTaskConfig.recording.fixturesDir);
      const manifestFile = join(fixtures, lookupRow ?? '', 'manifest.json');

      // The user ID reaches the replayer's miss message, and from there the row's detail.
      writeJson(manifestFile, {
        ...readJson<Record<string, unknown>>(manifestFile),
        userId: `${firstTaskConfig.userIdPrefix}${CANARY}`,
      });
      reindex(fixtures);

      const ran = replayCli(copy, ['--row', lookupRow ?? '']);

      expect(ran.exitCode).toBe(1);
      expect(ran.summary.rows[0]?.status).toBe('failed');
      // The miss names the query as a cassette keeps it: sanitized, then URL-encoded.
      expect(ran.summary.rows[0]?.statusDetail).toContain('%3Credacted%3Asecret-key%3E');
      expect(ran.stdout).not.toContain(CANARY);
      expect(ran.stderr).not.toContain(CANARY);
    },
    TIMEOUT
  );

  test(
    'exits non-zero when a recorded bundle is missing or was edited, instead of blocking the row',
    () => {
      const copy = packageCopy();
      const fixtures = join(copy, firstTaskConfig.recording.fixturesDir);
      const other = rowIds.find(
        rowId =>
          rowId !== lookupRow && rowId.includes('__no-model__') && rowId.includes('sdk-typescript')
      );

      expect(other).toBeDefined();
      rmSync(join(fixtures, other ?? ''), { recursive: true });
      const manifestFile = join(fixtures, lookupRow ?? '', 'manifest.json');

      writeJson(manifestFile, {
        ...readJson<Record<string, unknown>>(manifestFile),
        recordedAt: '2099-01-01T00:00:00.000Z',
      });

      const ran = replayCli(copy, [
        '--case',
        [lookupRow, other].map(rowId => (rowId ?? '').split('__')[0]).join(','),
        '--entry-point',
        'typescript',
      ]);
      const byId = new Map(ran.summary.rows.map(row => [row.rowId, row]));

      expect(byId.get(other ?? '')).toMatchObject({ status: 'stale', blocked: null });
      expect(byId.get(lookupRow ?? '')).toMatchObject({ status: 'stale', blocked: null });
      expect(ran.summary.problems.join('\n')).toContain('row(s) are stale');
      expect(ran.exitCode).toBe(1);
    },
    TIMEOUT
  );

  test(
    'exits non-zero when no row was executed, and names host rows with no bundle as not recorded',
    () => {
      // A copy with no host bundle, so every host row is one with nothing recorded.
      const copy = packageCopy();
      const fixtures = join(copy, firstTaskConfig.recording.fixturesDir);
      const index: { bundles: Array<unknown> } = JSON.parse(
        readFileSync(join(fixtures, INDEX_FILE), 'utf8')
      );

      index.bundles = index.bundles.filter(entry => !JSON.stringify(entry).includes('__host-'));

      for (const name of readdirSync(fixtures).filter(name => name.includes('__host-'))) {
        rmSync(join(fixtures, name), { recursive: true, force: true });
      }

      writeFileSync(join(fixtures, INDEX_FILE), `${JSON.stringify(index, null, 2)}\n`);
      const ran = replayCli(copy, ['--surface', 'host', '--allow-host-variants']);

      expect(ran.summary.rows.length).toBeGreaterThan(0);
      expect(ran.summary.rows.every(row => row.status === 'blocked')).toBe(true);
      expect(ran.summary.rows.some(row => row.blocked === 'no-recording')).toBe(true);
      expect(ran.summary.problems).toHaveLength(1);
      expect(ran.summary.problems[0]).toContain('no row was executed');
      expect(ran.exitCode).toBe(1);
    },
    TIMEOUT
  );
});
