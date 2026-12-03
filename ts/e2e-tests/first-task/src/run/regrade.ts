/**
 * Accepts a scorer change offline. Every graded row of a batch has its stored trace graded
 * again by the CURRENT graders, with no model, no backend and no key: the judge is served
 * strictly from the exchanges recorded for that same run. A row whose verdict or case source
 * hash moved is rewritten where it stands, with its trace file's verdict and, when the run
 * was promoted, its bundle's verdict and manifest, so that a replay accepts the bundle again.
 *
 * What a regrade never touches: the recorded model turns, the backend cassette, the judge
 * exchanges, the trace events, and everything a row measured (cost, usage, wall time,
 * dependencies). A row the recordings cannot answer for (the judge is asked something no
 * recorded exchange answers) is left exactly as it was and reported as needing a live rerun.
 */
import { Data, Effect, FileSystem, Path, Result } from 'effect';
import { HttpClient } from 'effect/http';
import { Judge, type CaseVerdict } from '../case';
import { sourceHashOf } from '../cases/index';
import type { FirstTaskCase } from '../cases/types';
import type { Funnel, Row, Trace, TurnVerdict } from '../domain';
import { LoopbackOnlyHttpClient, startJudgeReplay } from '../endpoints';
import {
  EVIDENCE_FILE,
  FAILED_EVIDENCE_DIR,
  INDEX_FILE,
  indexStateOf,
  prepareRegrade,
  readBundle,
  readFailedEvidence,
  reindexBundles,
  writeRegrade,
  type Bundle,
  type PreparedRegrade,
} from '../fixtures/bundle';
import { stableStringify } from '../fixtures/digest';
import { REGRADED_ARTIFACT, regradedOf } from '../regraded';
import { replayIssues } from '../fixtures/replay';
import { aimockChannelReport } from '../fixtures/reports';
import {
  casePassed,
  firstCorrectAnswerMsOf,
  firstFailedCheckOf,
  gradedFieldsOf,
  type GradedFields,
} from '../graders/derive';
import type { ReplayReport as AimockReplayReport } from '../llm/aimock';
import { policyFromConfig } from '../model/transport';
import { observationCaseIds } from '../plan';
import { latestRows, readRows, replaceRows, rowLine } from '../rows';
import { runCaseById } from './cells';
import { promptRevisionDigestOf, stageFixtureFiles } from './replay';
import { meteredJudge } from './sdk-cell';
import { readTraceFile, regradedTraceText } from './trace-file';

const ROWS_FILE = 'rows.jsonl';

/** The row artifact that says a row's verdict is a regrade's: when, between which source hashes, and what flipped. */

/** The regrade itself could not run. Nothing was written. */
export { REGRADED_ARTIFACT } from '../regraded';

export class RegradeError extends Data.TaggedError('first-task/RegradeError')<{
  readonly rowId: string | null;
  readonly message: string;
  readonly cause?: unknown;
}> {}

export interface RegradeInput {
  /** `results/<batch>`: the directory holding `rows.jsonl`, `traces/` and `failed-evidence/`. */
  readonly batchDir: string;
  /** Where the batch's promoted bundles live. */
  readonly fixturesRoot: string;
  /** The moment the regrade is stamped with, as an ISO timestamp. */
  readonly at: string;
  /** Progress lines, for a person watching. Never machine output. */
  readonly progress: (line: string) => void;
}

export interface VerdictBrief {
  readonly status: 'passed' | 'failed';
  /** `turn N: check-id` of the first decisive check that failed, or null for a pass. */
  readonly firstFailedCheck: string | null;
}

/** The checks of one turn that failed on one side of a regrade and not on the other. */
export interface FlippedChecks {
  readonly turn: number;
  readonly checks: ReadonlyArray<string>;
}

/** Flips on top of earlier flips: a check that flipped back is no longer changed. */
const mergeFlips = (
  earlier: ReadonlyArray<FlippedChecks>,
  later: ReadonlyArray<FlippedChecks>
): ReadonlyArray<FlippedChecks> =>
  [...new Set([...earlier, ...later].map(each => each.turn))]
    .sort((a, b) => a - b)
    .flatMap(turn => {
      const before = new Set(earlier.find(each => each.turn === turn)?.checks ?? []);
      const after = new Set(later.find(each => each.turn === turn)?.checks ?? []);
      const checks = [...new Set([...before, ...after])].filter(
        id => before.has(id) !== after.has(id)
      );
      return checks.length === 0 ? [] : [{ turn, checks }];
    });

export interface RegradeSummary {
  readonly batch: string;
  readonly regradedAt: string;
  /** Rows in the batch, one per row ID. */
  readonly rows: number;
  /** Rows whose stored trace was graded again. */
  readonly regraded: number;
  /** Graded again with the same result under the same source hash: nothing was written. */
  readonly unchanged: ReadonlyArray<string>;
  /** Graded again to the same verdict and stored under the current source hash. */
  readonly rehashed: ReadonlyArray<string>;
  /** Graded again to another verdict. */
  readonly changed: ReadonlyArray<{
    readonly rowId: string;
    readonly before: VerdictBrief;
    readonly after: VerdictBrief;
    readonly flipped: ReadonlyArray<FlippedChecks>;
  }>;
  /** Bundles whose verdict and manifest were brought in line, by row ID. */
  readonly bundlesUpdated: ReadonlyArray<string>;
  /** Rows the recordings cannot answer for. Left untouched; any entry makes the command exit 1. */
  readonly needsLiveRerun: ReadonlyArray<{ readonly rowId: string; readonly reason: string }>;
  /** Rows that are not regraded, by why. */
  readonly notRegraded: Readonly<Record<NotRegraded, number>>;
}

/**
 * `ungraded`: blocked, stale, excluded or never run. `observation`: an observation-only case.
 * `no-trace`: no stored trace to grade. `replayed`: a replay row, which `run --mode replay`
 * produces again. `surface`: not graded by a case grader (the `cli-direct` control, examples).
 * `unregistered-case`: the case is no longer in the registry.
 */
type NotRegraded =
  'ungraded' | 'observation' | 'no-trace' | 'replayed' | 'surface' | 'unregistered-case';

const notRegradedReason = (row: Row, observation: ReadonlySet<string>): NotRegraded | null => {
  if (row.status !== 'passed' && row.status !== 'failed') return 'ungraded';
  if (observation.has(row.case.id)) return 'observation';
  if (row.traceRef === null) return 'no-trace';
  if (row.mode === 'replay') return 'replayed';
  if (row.surface.kind !== 'sdk' && row.surface.kind !== 'host') return 'surface';
  return runCaseById(row.case.id) === undefined ? 'unregistered-case' : null;
};

/** IDs of every check a turn failed, diagnostic ones included. */
const failedIn = (turn: TurnVerdict | undefined): ReadonlySet<string> =>
  new Set((turn?.checks ?? []).filter(check => !check.passed).map(check => check.id));

/** Per turn, the checks that failed before and pass now, or the other way round. */
export const flippedChecks = (
  before: ReadonlyArray<TurnVerdict>,
  after: ReadonlyArray<TurnVerdict>
): ReadonlyArray<FlippedChecks> =>
  [...new Set([...before, ...after].map(turn => turn.turn))]
    .sort((a, b) => a - b)
    .flatMap(turn => {
      const then = failedIn(before.find(each => each.turn === turn));
      const now = failedIn(after.find(each => each.turn === turn));
      const checks = [...new Set([...then, ...now])].filter(id => then.has(id) !== now.has(id));
      return checks.length === 0 ? [] : [{ turn, checks }];
    });

interface Grading extends GradedFields {
  readonly status: Row['status'];
}

/** The same verdict: status, per-turn pass, failed checks of every kind, and funnel. */
const sameVerdict = (
  a: Pick<Grading, 'status' | 'turns' | 'funnel'>,
  b: Pick<Grading, 'status' | 'turns' | 'funnel'>
): boolean =>
  a.status === b.status &&
  a.turns.length === b.turns.length &&
  a.turns.every(
    (turn, index) => turn.turn === b.turns[index]?.turn && turn.passed === b.turns[index]?.passed
  ) &&
  flippedChecks(a.turns, b.turns).length === 0 &&
  stableStringify(a.funnel) === stableStringify(b.funnel);

const sameGrading = (a: Grading, b: Grading): boolean =>
  sameVerdict(a, b) && a.firstAttempt === b.firstAttempt && a.recovered === b.recovered;

const briefOf = (grading: {
  readonly status: Row['status'];
  readonly turns: ReadonlyArray<TurnVerdict>;
  readonly funnel: Funnel;
}): VerdictBrief => ({
  status: grading.status === 'passed' ? 'passed' : 'failed',
  firstFailedCheck: firstFailedCheckOf({ turns: grading.turns, funnel: grading.funnel }),
});

/** The recording a row's judge exchanges come from, and whether it is a promoted bundle. */
type Recording =
  | { readonly kind: 'bundle'; readonly bundle: Bundle }
  | { readonly kind: 'evidence'; readonly bundle: Bundle }
  | { readonly kind: 'none' };

type Located = Result.Result<Recording, string>;

/**
 * Finds what was recorded for a row in its own run: the bundle in `fixtures/` when the
 * manifest says this batch recorded it, else the failed evidence the batch kept. A bundle
 * the index does not vouch for is not used, and neither is another batch's.
 */
const locateRecording = (
  input: RegradeInput,
  row: Row
): Effect.Effect<Located, RegradeError, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const broken = (cause: { readonly message: string }) =>
      new RegradeError({ rowId: row.rowId, message: cause.message, cause });
    const state = yield* indexStateOf(input.fixturesRoot, row.rowId).pipe(Effect.mapError(broken));
    if (state !== 'ok' && state !== 'absent') {
      return Result.fail(
        `${path.basename(input.fixturesRoot)}/${row.rowId} is not the bundle ${INDEX_FILE} lists (${state}): restore the committed bundle or record the row again`
      );
    }
    if (state === 'ok') {
      const read = yield* Effect.result(readBundle(input.fixturesRoot, row.rowId));
      if (Result.isFailure(read)) {
        return Result.fail(
          `the bundle cannot be read (${read.failure.kind}): ${read.failure.message}`
        );
      }
      if (read.success.manifest.provenance.batchId === row.batchId) {
        return Result.succeed({ kind: 'bundle', bundle: read.success });
      }
    }
    const batchId = path.basename(input.batchDir);
    const evidence = path.join(input.batchDir, FAILED_EVIDENCE_DIR, row.rowId, EVIDENCE_FILE);
    if (!(yield* fs.exists(evidence).pipe(Effect.mapError(broken)))) {
      return Result.succeed({ kind: 'none' });
    }
    const kept = yield* Effect.result(
      readFailedEvidence(path.dirname(input.batchDir), batchId, row.rowId)
    );
    return Result.isFailure(kept)
      ? Result.fail(
          `the failed evidence cannot be read (${kept.failure.kind}): ${kept.failure.message}`
        )
      : Result.succeed({ kind: 'evidence', bundle: kept.success });
  });

/**
 * Grades a stored trace with the case's current grader. The judge is the configured one over
 * a strict replayer that holds only `judgeFiles`; no request is retried, because a replayer
 * that refused a question refuses it again.
 */
const gradeOffline = (
  rowId: string,
  kase: FirstTaskCase,
  trace: Trace,
  judgeFiles: Bundle['judge']
): Effect.Effect<
  { readonly graded: Result.Result<CaseVerdict, string>; readonly judge: AimockReplayReport },
  RegradeError,
  FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function* () {
    const http = yield* HttpClient.HttpClient;
    const replay = yield* startJudgeReplay(yield* stageFixtureFiles('judge', judgeFiles));
    const { judge } = meteredJudge(http, replay.endpoints, { ...policyFromConfig(), retries: 0 });
    const graded = yield* kase.grade(trace).pipe(
      Effect.provideService(Judge, judge),
      Effect.mapError(error => `JudgeError for rubric ${error.rubric}: ${error.message}`),
      Effect.result
    );
    return { graded, judge: yield* replay.report };
  }).pipe(
    Effect.scoped,
    Effect.provide(LoopbackOnlyHttpClient),
    Effect.mapError(
      cause =>
        new RegradeError({
          rowId,
          message: `the judge replayer could not be started: ${cause.message}`,
          cause,
        })
    )
  );

/**
 * Why the judge's recorded exchanges do not carry this regrade, or null when they do. A
 * question with no recorded answer always disqualifies. For a bundle, so does anything a
 * replay would then report: a recorded exchange left unused or served twice.
 */
const judgeProblem = (
  recording: Recording,
  graded: Result.Result<CaseVerdict, string>,
  judge: AimockReplayReport
): string | null => {
  if (judge.unmatched.length > 0) {
    const why =
      recording.kind === 'none'
        ? 'no judge exchange was kept for this row'
        : 'the rubric, the judge prompt or the answer put to the judge is not the recorded one';
    return `${judge.unmatched.length} judge request(s) have no recorded exchange (${why}): ${judge.unmatched.join('; ')}`;
  }
  if (Result.isFailure(graded)) {
    return `the judge could not label the stored answer offline: ${graded.failure}`;
  }
  if (judge.toolDrift.length > 0) {
    return `the label tool the judge is given differs from the recorded one (${judge.toolDrift.join(', ')})`;
  }
  if (recording.kind !== 'bundle') return null;
  const { bundle } = recording;
  const issues = replayIssues(
    {
      manifest: {
        rowId: bundle.manifest.rowId,
        turns: { llm: [], backend: [], judge: bundle.manifest.turns.judge },
      },
      present: { llm: [], backend: [], judge: bundle.present.judge },
    },
    { judge: aimockChannelReport(bundle.present.judge, judge) }
  );
  return issues.length === 0
    ? null
    : `the bundle would no longer replay: ${issues.map(issue => `${issue.kind} judge turn ${issue.turn}`).join('; ')}`;
};

/**
 * Time to the first correct answer under the new verdict. An SDK row's is a sum of the event
 * durations the stored trace holds, so it follows the verdict exactly. A host's was read off
 * the wall clock of its turns, which the trace does not hold: it stands while the same turn
 * is the first to pass, and is unmeasured otherwise.
 */
const firstCorrectAnswerMsAfter = (row: Row, trace: Trace, verdict: CaseVerdict): number | null => {
  if (row.timing.timingBasis !== 'turn-wall-clock') return firstCorrectAnswerMsOf(trace, verdict);
  const firstPassing = (turns: ReadonlyArray<TurnVerdict>) => turns.find(turn => turn.passed)?.turn;
  return firstPassing(row.turns) === firstPassing(verdict.turns)
    ? row.timing.firstCorrectAnswerMs
    : null;
};

type Outcome =
  | { readonly kind: 'needs-live-rerun'; readonly rowId: string; readonly reason: string }
  | { readonly kind: 'unchanged'; readonly rowId: string }
  | {
      readonly kind: 'regraded';
      readonly rowId: string;
      readonly before: VerdictBrief;
      readonly after: VerdictBrief;
      readonly flipped: ReadonlyArray<FlippedChecks>;
      readonly verdictChanged: boolean;
      /** The row to store, with the trace file that goes with it; null when the row stands. */
      readonly row: {
        readonly next: Row;
        readonly traceFile: string;
        readonly traceText: string;
      } | null;
      /** The bundle to store; null when the row has none or it already holds this verdict. */
      readonly bundle: PreparedRegrade | null;
    };

/** Grades one row again and lays out what would be written for it. Writes nothing. */
const regradeRow = (
  input: RegradeInput,
  row: Row,
  kase: FirstTaskCase
): Effect.Effect<Outcome, RegradeError, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const path = yield* Path.Path;
    const { rowId } = row;
    const rerun = (reason: string): Outcome => ({ kind: 'needs-live-rerun', rowId, reason });
    const traceFile = path.join(input.batchDir, ...(row.traceRef ?? '').split('/'));
    const stored = yield* Effect.result(readTraceFile(traceFile));
    if (Result.isFailure(stored)) return rerun(stored.failure);
    const located = yield* locateRecording(input, row);
    if (Result.isFailure(located)) return rerun(located.failure);
    const recording = located.success;
    const promptRevision = promptRevisionDigestOf(kase);
    if (
      recording.kind !== 'none' &&
      recording.bundle.manifest.promptRevisionDigest !== promptRevision
    ) {
      return rerun(
        `the subject prompt, the judge model or a rubric revision changed since the recording (prompt revision digest ${recording.bundle.manifest.promptRevisionDigest ?? 'none'} then, ${promptRevision} now)`
      );
    }

    const { trace } = stored.success;
    const { graded, judge } = yield* gradeOffline(
      rowId,
      kase,
      trace,
      recording.kind === 'none' ? {} : recording.bundle.judge
    );
    const problem = judgeProblem(recording, graded, judge);
    if (problem !== null || Result.isFailure(graded)) return rerun(problem ?? 'not graded');

    const verdict = graded.success;
    const attempts = Number(row.artifacts.attempts ?? '1');
    const now: Grading = {
      status: casePassed(verdict) ? 'passed' : 'failed',
      ...gradedFieldsOf(trace, verdict, { attempts: Number.isFinite(attempts) ? attempts : 1 }),
    };
    const caseSourceHash = sourceHashOf(kase);
    const verdictChanged = !sameVerdict(row, now);
    const rowStands = sameGrading(row, now) && row.case.sourceHash === caseSourceHash;
    const promoted = recording.kind === 'bundle' ? recording.bundle : null;
    const bundleStands =
      promoted === null ||
      (promoted.manifest.case.sourceHash === caseSourceHash &&
        sameGrading(
          { ...promoted.verdict, status: promoted.verdict.passed ? 'passed' : 'failed' },
          now
        ));
    if (rowStands && bundleStands) return { kind: 'unchanged', rowId };

    const flipped = flippedChecks(row.turns, now.turns);
    const earlier = regradedOf(row);
    const next: Row = {
      ...row,
      case: { ...row.case, sourceHash: caseSourceHash },
      ...now,
      artifacts: {
        ...row.artifacts,
        [REGRADED_ARTIFACT]: JSON.stringify({
          at: input.at,
          fromSourceHash: earlier?.fromSourceHash ?? row.case.sourceHash,
          toSourceHash: caseSourceHash,
          liveStatus: earlier?.liveStatus ?? row.status,
          changed: mergeFlips(earlier?.changed ?? [], flipped),
        }),
      },
      timing: {
        ...row.timing,
        firstCorrectAnswerMs: firstCorrectAnswerMsAfter(row, trace, verdict),
      },
    };
    // Everything a row would have written passes the scrub and scan here, before any file of
    // any row is touched.
    const prepared = yield* Effect.gen(function* () {
      if (!rowStands) yield* rowLine(ROWS_FILE, next);
      return {
        traceText: rowStands
          ? null
          : yield* regradedTraceText(
              stored.success,
              { caseSourceHash, verdict },
              row.traceRef ?? rowId
            ),
        bundle:
          promoted === null || bundleStands
            ? null
            : yield* prepareRegrade(promoted, {
                caseSourceHash,
                verdict: now,
                regradedAt: input.at,
              }),
      };
    }).pipe(Effect.result);
    if (Result.isFailure(prepared)) {
      return rerun(`the regraded row cannot be stored: ${prepared.failure.message}`);
    }
    const { traceText, bundle } = prepared.success;
    return {
      kind: 'regraded',
      rowId,
      before: briefOf(row),
      after: briefOf(now),
      flipped,
      verdictChanged,
      row: traceText === null ? null : { next, traceFile, traceText },
      bundle,
    };
  });

/** How many rows are graded at once. Each holds one loopback replayer for the judge. */
const CONCURRENCY = 6;

/**
 * Regrades a batch. Every row is graded and laid out first; files are written only after the
 * last row is, bundles before rows, so an interrupted regrade is finished by running it again.
 */
export const regradeBatch = (
  input: RegradeInput
): Effect.Effect<RegradeSummary, RegradeError, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const failed = (rowId: string | null) => (cause: { readonly message: string }) =>
      new RegradeError({ rowId, message: cause.message, cause });
    const rowsFile = path.join(input.batchDir, ROWS_FILE);
    const rows = latestRows(yield* readRows(rowsFile).pipe(Effect.mapError(failed(null))));
    const observation = observationCaseIds();
    const notRegraded: Record<NotRegraded, number> = {
      ungraded: 0,
      observation: 0,
      'no-trace': 0,
      replayed: 0,
      surface: 0,
      'unregistered-case': 0,
    };
    const graded = rows.flatMap(row => {
      const reason = notRegradedReason(row, observation);
      const kase = runCaseById(row.case.id);
      if (reason !== null || kase === undefined) {
        notRegraded[reason ?? 'unregistered-case'] += 1;
        return [];
      }
      return [{ row, kase }];
    });
    input.progress(
      `regrade ${path.basename(input.batchDir)}: ${graded.length} graded row(s) of ${rows.length}`
    );

    const outcomes = yield* Effect.forEach(
      graded,
      ({ row, kase }) =>
        Effect.tap(regradeRow(input, row, kase), outcome =>
          Effect.sync(() =>
            input.progress(
              outcome.kind === 'needs-live-rerun'
                ? `needs live rerun  ${outcome.rowId}  ${outcome.reason.slice(0, 200)}`
                : outcome.kind === 'unchanged'
                  ? `unchanged         ${outcome.rowId}`
                  : outcome.verdictChanged
                    ? `changed           ${outcome.rowId}  ${outcome.before.status} (${outcome.before.firstFailedCheck ?? 'no failed check'}) -> ${outcome.after.status} (${outcome.after.firstFailedCheck ?? 'no failed check'})`
                    : `rehashed          ${outcome.rowId}`
            )
          )
        ),
      { concurrency: CONCURRENCY }
    );
    const regraded = outcomes.flatMap(outcome => (outcome.kind === 'regraded' ? [outcome] : []));

    const bundles = regraded.flatMap(outcome => (outcome.bundle === null ? [] : [outcome.bundle]));
    yield* Effect.forEach(bundles, writeRegrade, { discard: true }).pipe(
      Effect.mapError(failed(null))
    );
    if (bundles.length > 0) {
      yield* reindexBundles(
        input.fixturesRoot,
        bundles.map(bundle => bundle.rowId)
      ).pipe(Effect.mapError(failed(null)));
    }
    const stored = regraded.flatMap(outcome => (outcome.row === null ? [] : [outcome.row]));
    yield* Effect.forEach(stored, each => fs.writeFileString(each.traceFile, each.traceText), {
      discard: true,
    }).pipe(Effect.mapError(failed(null)));
    if (stored.length > 0) {
      yield* replaceRows(
        rowsFile,
        stored.map(each => each.next)
      ).pipe(Effect.mapError(failed(null)));
    }

    return {
      batch: path.basename(input.batchDir),
      regradedAt: input.at,
      rows: rows.length,
      regraded: outcomes.filter(outcome => outcome.kind !== 'needs-live-rerun').length,
      unchanged: outcomes.flatMap(outcome => (outcome.kind === 'unchanged' ? [outcome.rowId] : [])),
      rehashed: regraded.flatMap(outcome => (outcome.verdictChanged ? [] : [outcome.rowId])),
      changed: regraded.flatMap(outcome =>
        outcome.verdictChanged
          ? [
              {
                rowId: outcome.rowId,
                before: outcome.before,
                after: outcome.after,
                flipped: outcome.flipped,
              },
            ]
          : []
      ),
      bundlesUpdated: bundles.map(bundle => bundle.rowId),
      needsLiveRerun: outcomes.flatMap(outcome =>
        outcome.kind === 'needs-live-rerun'
          ? [{ rowId: outcome.rowId, reason: outcome.reason }]
          : []
      ),
      notRegraded,
    };
  });
