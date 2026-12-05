/**
 * What becomes of a recorded cell. A recording of a graded run, passed or failed, is first
 * replayed as it would be in a pull request; only one whose replay uses every recorded turn
 * once and arrives at the live verdict is promoted to `fixtures/`. A failed live verdict is
 * promoted as such: the bundle then pins the failure, and a pull request replays it and
 * expects the same failing checks. Anything else (a run that was blocked instead of graded,
 * an incomplete recording, a replay that differs) is kept as evidence under
 * `results/<batch>/failed-evidence/`, where replay cannot pick it up.
 */
import { Effect, FileSystem, Path, Result, Schema } from 'effect';
import { Cassette } from '../backend/recorder';
import type { FirstTaskCase } from '../cases/types';
import type { Row } from '../domain';
import { CASSETTE_FILE, RECORDING_FILE } from '../endpoints';
import {
  FAILED_EVIDENCE_DIR,
  promoteRecording,
  writeFailedEvidence,
  type AimockFixtureFile,
  type Recording,
  type WireCaptures,
} from '../fixtures/bundle';
import { toolSchemaDigest } from '../fixtures/digest';
import { cassetteToBundle } from '../fixtures/reports';
import { gradedFieldsOf } from '../graders/derive';
import { WireCapture } from '../llm/wire-capture';
import type { BatchContext } from './context';
import { promptRevisionDigestOf, replayCell, REPRODUCED_ARTIFACT, sdkVersionOf } from './replay';
import type { Executed, SdkCellInput } from './sdk-cell';

const FixtureFile = Schema.fromJsonString(
  Schema.StructWithRest(Schema.Struct({ fixtures: Schema.Array(Schema.Unknown) }), [
    Schema.Record(Schema.String, Schema.Unknown),
  ])
);
const CassetteFile = Schema.fromJsonString(Cassette);
const WireCaptureFile = Schema.fromJsonString(WireCapture);

const describe = (error: { readonly message: string }): string => error.message;

/** Reads what the recorders wrote into `directory` and assembles the recording of the cell. */
export const recordingOf = (
  input: SdkCellInput,
  kase: FirstTaskCase,
  executed: Executed,
  directory: string,
  recordedAt: string
): Effect.Effect<Recording, string, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const { cell, context } = input;
    if (executed.captured.mode !== 'record') {
      return yield* Effect.fail(
        executed.captured.mode === 'unfinished'
          ? executed.captured.message
          : 'the cell did not run in record mode'
      );
    }
    const aimockFile = (channel: 'llm' | 'judge', present: boolean) =>
      present
        ? fs.readFileString(path.join(directory, channel, RECORDING_FILE)).pipe(
            Effect.flatMap(Schema.decodeUnknownEffect(FixtureFile)),
            Effect.map((file): Record<string, AimockFixtureFile> => ({ [RECORDING_FILE]: file })),
            Effect.mapError(describe)
          )
        : Effect.succeed<Record<string, AimockFixtureFile>>({});
    const { captured } = executed;
    /** The wire capture a recorder says it wrote, under the channel it belongs to. */
    const wireCaptureOf = (channel: 'llm' | 'judge') => {
      const written = captured[channel]?.wireCapture ?? null;
      return written === null
        ? Effect.succeed<WireCaptures>({})
        : fs.readFileString(written.file).pipe(
            Effect.flatMap(Schema.decodeUnknownEffect(WireCaptureFile)),
            Effect.map((capture): WireCaptures => ({ [channel]: capture })),
            Effect.mapError(describe)
          );
    };
    const cassette = yield* fs
      .readFileString(path.join(directory, CASSETTE_FILE))
      .pipe(Effect.flatMap(Schema.decodeUnknownEffect(CassetteFile)), Effect.mapError(describe));
    const verdict = Result.isSuccess(executed.graded) ? executed.graded.success : null;
    const { trace, tools } = executed.subject;
    const observed = trace.events.flatMap(event =>
      event.type === 'model' && event.observedModelId !== '' ? [event.observedModelId] : []
    )[0];
    return {
      meta: {
        rowId: cell.rowId,
        case: { id: cell.case.id, sourceHash: input.caseSourceHash },
        model:
          cell.model === null
            ? null
            : {
                label: cell.model.label,
                advertisedId: cell.model.catalogId,
                observedId: observed ?? null,
              },
        surface: cell.surface,
        userId: input.userId,
        ...(context.reference === undefined ? {} : { reference: context.reference }),
        versions: { sdk: yield* sdkVersionOf(cell), cli: null, host: null, plugin: null },
        toolSchemaDigest: toolSchemaDigest(tools),
        promptRevisionDigest: promptRevisionDigestOf(kase),
        recordedAt,
        provenance: { batchId: context.batchId, repoSha: context.repoSha },
      },
      llm: yield* aimockFile('llm', executed.captured.llm !== null),
      judge: yield* aimockFile('judge', executed.captured.judge !== null),
      wireCapture: { ...(yield* wireCaptureOf('llm')), ...(yield* wireCaptureOf('judge')) },
      backend: cassetteToBundle(cassette),
      trace,
      verdict: gradedFieldsOf(trace, verdict, { attempts: executed.attempts }),
    };
  });

/** What a row's `recording` artifact starts with once its bundle is in `fixtures/`. */
export const PROMOTED = 'promoted';

export interface Settled {
  /**
   * `promoted` for an accepted passing recording, `promoted (last live verdict: failed)` for
   * an accepted failing one, or why the recording was kept as evidence instead.
   */
  readonly recording: string;
  /** Where it was written, relative to the package directory. */
  readonly location: string | null;
}

/** Why a recording of a graded run still cannot be accepted, or null when it can be tried. */
const unacceptable = (executed: Pick<Executed, 'captured' | 'attempts'>): string | null => {
  if (executed.captured.mode !== 'record') return 'not a recording';
  const upstream = [
    ...(executed.captured.llm?.upstreamErrors ?? []),
    ...(executed.captured.judge?.upstreamErrors ?? []),
  ];
  if (upstream.length > 0) {
    return `${upstream.length} upstream model failure(s) were answered from the recorder's memory; record again`;
  }
  if (executed.captured.backend.unmatched.length > 0) {
    return `${executed.captured.backend.unmatched.length} backend request(s) got no upstream answer`;
  }
  if (executed.attempts > 1) {
    return `the cell needed ${executed.attempts} attempts, so the cassette holds requests of a failed one`;
  }
  return null;
};

/**
 * Promotes the recording of a graded run that replays to its live verdict; keeps every other
 * one as failed evidence. Never fails: the outcome is a note on the row.
 */
export const settleRecording = (params: {
  readonly input: SdkCellInput;
  readonly kase: FirstTaskCase;
  /** What the recorders reported and how many attempts the cell took. */
  readonly executed: Pick<Executed, 'captured' | 'attempts'>;
  readonly recording: Recording;
  /** The status of the live row: only `passed` and `failed` are verdicts a replay can reproduce. */
  readonly status: Row['status'];
}): Effect.Effect<Settled, never, FileSystem.FileSystem | Path.Path> => {
  const { input, kase, recording } = params;
  return settleRecordingWith({
    context: input.context,
    recording,
    status: params.status,
    refused: unacceptable(params.executed),
    replay: context =>
      replayCell({
        cell: input.cell,
        kase,
        context,
        caseSourceHash: input.caseSourceHash,
        writeTrace: false,
        now: new Date(recording.meta.recordedAt),
      }),
  });
};

/**
 * What `settleRecording` does for any surface: the surface says why its recorders' output
 * cannot be accepted (`refused`), and how a fresh recording is replayed (`replay`, handed a
 * replay context whose fixtures directory holds only the candidate).
 */
export const settleRecordingWith = <R>(params: {
  readonly context: BatchContext;
  readonly recording: Recording;
  /** The status of the live row: only `passed` and `failed` are verdicts a replay can reproduce. */
  readonly status: Row['status'];
  /** Why the recording cannot be accepted whatever its replay does, or null. */
  readonly refused: string | null;
  readonly replay: (context: BatchContext) => Effect.Effect<Row, never, R>;
}): Effect.Effect<Settled, never, FileSystem.FileSystem | Path.Path | R> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const { context, recording } = params;
    const relative = (target: string) => path.relative(context.packageRoot, target);

    const keepAsEvidence = (why: string) =>
      writeFailedEvidence(context.resultsRoot, recording).pipe(
        Effect.map(written => ({ recording: why, location: relative(written.dir) })),
        Effect.catch(error =>
          Effect.succeed({
            recording: `${why}; the evidence under ${FAILED_EVIDENCE_DIR}/ was not written: ${error.message}`,
            location: null,
          })
        )
      );

    if (params.status !== 'passed' && params.status !== 'failed') {
      return yield* keepAsEvidence(
        `kept as failed evidence: the live run was ${params.status}, not graded`
      );
    }
    if (recording.verdict.turns.length === 0) {
      return yield* keepAsEvidence('kept as failed evidence: the live run has no graded turn');
    }
    const refused = params.refused;
    if (refused !== null) return yield* keepAsEvidence(`not promoted: ${refused}`);

    // The candidate is replayed from a scratch fixtures directory, exactly as a pull request
    // would replay the committed one, before it may replace anything.
    const verified = yield* Effect.gen(function* () {
      const scratch = yield* fs.makeTempDirectoryScoped({ prefix: 'first-task-candidate-' });
      // Promoted into the scratch directory, so the candidate is indexed there as it will be.
      yield* promoteRecording(scratch, recording);
      return yield* params.replay({ ...context, mode: 'replay', fixturesRoot: scratch });
    }).pipe(Effect.scoped, Effect.result);
    if (Result.isFailure(verified)) {
      return yield* keepAsEvidence(`not promoted: ${verified.failure.message}`);
    }
    const replayRow = verified.success;
    const reproduced =
      replayRow.status === params.status &&
      replayRow.artifacts[REPRODUCED_ARTIFACT] === 'true' &&
      replayRow.artifacts.replayIssues === '0';
    if (!reproduced) {
      return yield* keepAsEvidence(
        `not promoted: the live run ${params.status} and the fresh recording replays as ${replayRow.status}${
          replayRow.statusDetail === undefined ? '' : ` (${replayRow.statusDetail})`
        }${replayRow.blocked === null ? '' : ` (${replayRow.blocked.reason}: ${replayRow.blocked.detail})`}`
      );
    }
    return yield* promoteRecording(context.fixturesRoot, recording).pipe(
      Effect.map(written => ({
        recording:
          params.status === 'passed' ? PROMOTED : `${PROMOTED} (last live verdict: failed)`,
        location: relative(written.dir),
      })),
      Effect.catch(error => keepAsEvidence(`not promoted: ${error.message}`))
    );
  });
