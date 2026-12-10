/**
 * Replays one recorded variant. The recording is checked against the fixture index and for
 * staleness first; a fresh one is served to the CURRENT loop and graders through AIMock and
 * the backend replayer, with no key and no upstream. The replay must then have used every
 * recorded turn exactly once and arrived at the last live verdict: a bundle whose live run
 * failed is expected to fail again, on the same checks.
 */
import { Effect, FileSystem, Layer, Path, Result, type Scope } from 'effect';
import type { PlatformError } from 'effect/PlatformError';
import type { FirstTaskCase } from '../cases/types';
import { firstTaskConfig, modelByLabel, providerOf } from '../config';
import type { Row } from '../domain';
import { endpointsReplay, LoopbackOnlyHttpClient } from '../endpoints';
import {
  BundleError,
  INDEX_FILE,
  isFixtureFileName,
  readIndexedBundle,
  type Bundle,
  readIndex,
  type AimockFixtureFile,
  type IndexState,
} from '../fixtures/bundle';
import { digestOf, toolSchemaDigest } from '../fixtures/digest';
import { checkBundle, failedCheckIds } from '../fixtures/manifest';
import { referenceArtifacts, restsOnReference } from '../fixtures/reference';
import { replayIssues, verdictDifferences } from '../fixtures/replay';
import { aimockChannelReport, backendChannelReport, cassetteFromBundle } from '../fixtures/reports';
import { gradedFieldsOf } from '../graders/derive';
import { replaySupport, type ReplayReport as AimockReplayReport } from '../llm/aimock';
import {
  isCapturedWire,
  WIRE_CAPTURE_FILE,
  wireCaptureBundleFile,
  type WireCapture,
} from '../llm/wire-capture';
import {
  CLI_REPLAY_REASON,
  describeCases,
  HOST_VARIANTS_REASON,
  planMatrix,
  type BlockInfo,
  type PlannedVariant,
} from '../plan';
import { blockedRow, staleRow, type RowContext } from '../rows';
import { describeArtifact } from '../sdk/driver';
import { RUN_CASES } from './variants';
import { rowContextOf, type BatchContext } from './context';
import { executeSdkVariant, outcomeOf, rowOfExecuted, type SdkVariantInput } from './sdk-variant';
import { writeTraceFile } from './trace-file';

/** Digest of everything besides the case that shapes a recording: the subject prompt and the judge. */
export const promptRevisionDigestOf = (kase: FirstTaskCase): string =>
  digestOf({
    system: firstTaskConfig.subject.systemPrompt,
    judgeModel: modelByLabel(firstTaskConfig.judge.model)?.catalogId ?? null,
    judgeMaxOutputTokens: firstTaskConfig.judge.maxOutputTokens,
    rubrics: kase.rubrics.map(rubric => [rubric.id, rubric.revision]),
  });

/** The version of the SDK artifact a variant runs: the pinned release, or what the checkout declares. */
export const sdkVersionOf = (variant: PlannedVariant): Effect.Effect<string | null> => {
  const surface = variant.surface;

  if (surface.kind !== 'sdk') return Effect.succeed(null);

  const entryPoint = firstTaskConfig.sdkEntryPoints.find(entry => entry.id === surface.entryPoint);

  return entryPoint === undefined
    ? Effect.succeed(null)
    : describeArtifact(entryPoint).pipe(
        Effect.map((label): string | null => `${label.kind}:${label.version}`),
        Effect.orElseSucceed(() => null)
      );
};

/**
 * A scratch directory holding exactly the given fixture files of one channel. AIMock loads
 * every file of the directory it is given, so it is never given a bundle's own directory,
 * only what was read and checked against the manifest. A channel with no recorded turn still
 * gets its (empty) directory and its replayer, so that a request on it is refused and reported.
 * Every name must be a plain fixture file name: one with a directory part would be written
 * outside the scratch directory, so nothing is staged when any name is not. The channel's
 * wire capture, when the bundle has one, is staged under the name the replayer reads it by,
 * which no fixture file may have.
 */
export const stageFixtureFiles = (
  channel: 'llm' | 'judge',
  files: Readonly<Record<string, AimockFixtureFile>>,
  wireCapture?: WireCapture
): Effect.Effect<
  string,
  PlatformError | BundleError,
  Scope.Scope | FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const invalid = Object.keys(files).find(
      name => !isFixtureFileName(name) || name === WIRE_CAPTURE_FILE
    );

    if (invalid !== undefined) {
      return yield* new BundleError({
        kind: 'invalid-name',
        rowId: '',
        path: `${channel}/${invalid}`,
        message: `${channel}/${invalid} is not a plain .json fixture file name`,
      });
    }

    const directory = yield* fs.makeTempDirectoryScoped({
      prefix: `first-task-replay-${channel}-`,
    });

    yield* Effect.forEach(
      Object.entries(files),
      ([name, content]) => fs.writeFileString(path.join(directory, name), JSON.stringify(content)),
      { discard: true }
    );

    if (wireCapture !== undefined) {
      yield* fs.writeFileString(
        path.join(directory, WIRE_CAPTURE_FILE),
        JSON.stringify(wireCapture)
      );
    }

    return directory;
  });

export interface ReplayInput {
  readonly variant: PlannedVariant;
  readonly kase: FirstTaskCase;
  readonly context: BatchContext;
  readonly caseSourceHash: string;
  /** False when a fresh recording is replayed only to decide whether it may be promoted. */
  readonly writeTrace: boolean;
  /** The moment bundles are aged against. */
  readonly now: Date;
}

/**
 * The row artifact of a replay whose model responses were the provider's recorded bodies
 * and not the ones AIMock rebuilds: which file they came from, and what they restore.
 */
export const WIRE_CAPTURE_ARTIFACT = 'replayWireCapture';

export const wireCaptureArtifact = (
  reports: Readonly<Record<'llm' | 'judge', AimockReplayReport>>
): Readonly<Record<string, string>> => {
  const lines = (['llm', 'judge'] as const).flatMap(channel => {
    const used = reports[channel].wireCapture;

    if (used === null) return [];

    const lost = isCapturedWire(used.wire) ? replaySupport[used.wire].lost : [];

    return [
      `${wireCaptureBundleFile(channel)} v${used.version}: ${used.served.length} ${used.wire} response(s) served as the provider sent them when recorded, not as AIMock rebuilds them` +
        (lost.length === 0 ? '' : `; from the recording, not from AIMock: ${lost.join('; ')}`),
    ];
  });

  return lines.length === 0 ? {} : { [WIRE_CAPTURE_ARTIFACT]: lines.join(' | ') };
};

/** The row artifact that says whether a replay arrived at the last live verdict. */
export const REPRODUCED_ARTIFACT = 'replayedVerdictEqualsLastLive';

/** The block of a replay row that was never recorded. */
const noRecordingBlock = (rowId: string): BlockInfo => {
  const fixtures = firstTaskConfig.recording.fixturesDir;

  return {
    reason: 'no-recording',
    detail:
      'this variant has no recording. Run it with --mode live, or run bun run fixtures:fetch if fixtures/ is empty',
    evidence: `${fixtures}/${rowId}/manifest.json is absent and ${fixtures}/${INDEX_FILE} does not list the row`,
  };
};

/**
 * The block of a host row replayed on an OS other than the one its bundles are recorded on,
 * or null when it may replay here.
 */
export const hostPlatformBlock = (
  variant: Pick<PlannedVariant, 'surface'>,
  platform: string = process.platform,
  recordedOn: string = firstTaskConfig.recording.hostPlatform
): BlockInfo | null => {
  if (variant.surface.kind !== 'host' || platform === recordedOn) return null;

  return {
    reason: 'replay-platform-mismatch',
    detail: `host bundles are recorded on ${recordedOn} and this replay runs on ${platform}`,
    evidence: 'the system tools a host variant finds on PATH differ by OS',
  };
};

/** Why a row whose bundle the index and the disk disagree about is not replayed. */
const indexStateProblem = (rowId: string, state: Exclude<IndexState, 'ok' | 'absent'>): string => {
  const fixtures = firstTaskConfig.recording.fixturesDir;

  return {
    missing: `${fixtures}/${INDEX_FILE} lists a bundle for this row and ${fixtures}/${rowId}/manifest.json is absent: record the row again, or restore the pinned release with bun run fixtures:fetch --force, which replaces all of fixtures/ and drops bundles recorded since`,
    unindexed: `${fixtures}/${rowId} is on disk and ${fixtures}/${INDEX_FILE} does not list it: the bundle was added without promoting it`,
    changed: `${fixtures}/${rowId}/manifest.json is not the manifest ${fixtures}/${INDEX_FILE} lists: the bundle was edited after it was promoted`,
  }[state];
};

/** Applies the same index and bundle checks before any replay surface starts. */
export const loadReplayBundle = (
  root: string,
  variant: PlannedVariant,
  context: RowContext
): Effect.Effect<Bundle, Row, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const checked = yield* Effect.result(readIndexedBundle(root, variant.rowId));

    if (Result.isFailure(checked)) {
      const index = firstTaskConfig.recording.fixturesDir + '/' + INDEX_FILE;

      return yield* Effect.fail(
        staleRow(variant, context, [`${index} cannot be checked: ${checked.failure.message}`])
      );
    }

    if (checked.success.state === 'absent') {
      return yield* Effect.fail(blockedRow(variant, context, noRecordingBlock(variant.rowId)));
    }

    if (checked.success.state !== 'ok') {
      return yield* Effect.fail(
        staleRow(variant, context, [indexStateProblem(variant.rowId, checked.success.state)])
      );
    }

    const read = checked.success.bundle;

    if (Result.isFailure(read)) {
      const error = read.failure;

      return yield* Effect.fail(
        staleRow(variant, context, [
          `the bundle cannot be read (${error.kind}${error.path === null ? '' : ` in ${error.path}`}): ${error.message}`,
        ])
      );
    }

    return read.success;
  });

export const replayVariant = (
  input: ReplayInput
): Effect.Effect<Row, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const { variant, kase, context } = input;
    const rowContext = rowContextOf(context, input.caseSourceHash);
    const loaded = yield* Effect.result(
      loadReplayBundle(context.fixturesRoot, variant, rowContext)
    );

    if (Result.isFailure(loaded)) return loaded.failure;

    const bundle = loaded.success;
    const wire = variant.model === null ? null : providerOf(variant.model).wire;
    const { manifest } = bundle;

    // AIMock's fixtures alone do not replay this wire faithfully: without the provider's
    // bodies the row would report rebuilt responses as if they were the recorded ones.
    if (
      wire !== null &&
      isCapturedWire(wire) &&
      bundle.present.llm.length > 0 &&
      bundle.wireCapture.llm === undefined
    ) {
      return staleRow(variant, rowContext, [
        `the bundle has no ${wireCaptureBundleFile('llm')}: a recording on the ${wire} wire replays only with the provider's own response bodies (AIMock loses: ${replaySupport[wire].lost.join('; ')}); record the row again`,
      ]);
    }

    const freshness = checkBundle(manifest, {
      now: input.now,
      caseSourceHash: input.caseSourceHash,
      // The tools a replayed session offers come out of the cassette, so they are compared
      // after the replay, against what the current SDK and schema reduction make of them.
      toolSchemaDigest: manifest.toolSchemaDigest,
      sdkVersion: yield* sdkVersionOf(variant),
      modelAdvertisedId: variant.model?.catalogId ?? null,
      promptRevisionDigest: promptRevisionDigestOf(kase),
    });

    if (freshness.status === 'stale') {
      return staleRow(
        variant,
        rowContext,
        freshness.reasons.map(reason => `${reason.code}: ${reason.detail}`)
      );
    }

    if (manifest.userId === undefined) {
      return staleRow(variant, rowContext, ['the manifest records no user ID to replay as']);
    }

    const sdkInput: SdkVariantInput = {
      variant,
      kase,
      context,
      userId: manifest.userId,
      caseSourceHash: input.caseSourceHash,
    };
    const replayed = yield* Effect.gen(function* () {
      const cassette = yield* cassetteFromBundle(variant.rowId, bundle.backend);

      return yield* executeSdkVariant(sdkInput).pipe(
        Effect.provide(
          Layer.merge(
            endpointsReplay({
              llmDirectory: yield* stageFixtureFiles('llm', bundle.llm, bundle.wireCapture.llm),
              judgeDirectory: yield* stageFixtureFiles(
                'judge',
                bundle.judge,
                bundle.wireCapture.judge
              ),
              cassette,
            }),
            LoopbackOnlyHttpClient
          )
        )
      );
    }).pipe(Effect.scoped, Effect.result);
    const recordingFacts = {
      recordedAt: manifest.recordedAt,
      recordedInBatch: manifest.provenance.batchId,
      recordedAtRepoSha: manifest.provenance.repoSha,
      recordingFormat: String(manifest.format),
      lastLiveVerdict: manifest.lastLiveVerdict.status,
      ...(restsOnReference(kase) && referenceArtifacts(manifest.reference)),
    };

    if (Result.isFailure(replayed)) {
      const error = replayed.failure;
      const detail =
        error._tag === 'first-task/VariantBlocked'
          ? `${error.block.reason}: ${error.block.detail} (${error.block.evidence})`
          : error.message;

      return {
        ...staleRow(variant, rowContext, []),
        status: 'failed',
        statusDetail: `the recording could not be replayed: ${detail}`,
        artifacts: recordingFacts,
        dependencies: {
          model: variant.model === null ? 'none' : 'replayed',
          backend: 'recorded',
          judge: 'none',
        },
      };
    }

    const executed = replayed.success;

    if (executed.captured.mode !== 'replay') {
      return {
        ...staleRow(variant, rowContext, []),
        status: 'failed',
        statusDetail: `the replayers could not report what they served: ${
          executed.captured.mode === 'unfinished'
            ? executed.captured.message
            : executed.captured.mode
        }`,
        artifacts: recordingFacts,
        dependencies: {
          model: variant.model === null ? 'none' : 'replayed',
          backend: 'recorded',
          judge: 'none',
        },
      };
    }

    const issues = replayIssues(bundle, {
      llm: aimockChannelReport(bundle.present.llm, executed.captured.llm),
      judge: aimockChannelReport(bundle.present.judge, executed.captured.judge),
      backend: backendChannelReport(bundle.present.backend, executed.captured.backend),
    });
    const toolDrift = [...executed.captured.llm.toolDrift, ...executed.captured.judge.toolDrift];
    const digestNow = toolSchemaDigest(executed.subject.tools);
    const outcome = outcomeOf(sdkInput, executed);
    const verdict = Result.isSuccess(executed.graded) ? executed.graded.success : null;
    // The whole headline, not only the per-turn verdicts: `regrade` compares `firstAttempt` and
    // `recovered` too, and the two acceptance paths must agree about "the same verdict".
    // The headline is derived exactly as `rowOfExecuted` derives it, so the comparison cannot
    // drift from the row it is grading.
    const graded =
      verdict === null
        ? null
        : gradedFieldsOf(executed.subject.trace, verdict, { attempts: executed.attempts });
    const differences = verdictDifferences(bundle.verdict, graded);
    const equalsLive = differences.length === 0;
    const mismatch =
      issues.length === 0
        ? null
        : 'the replay did not match its recording: ' +
          issues.map(issue => `${issue.kind} ${issue.channel} turn ${issue.turn}`).join('; ');
    const drift =
      mismatch === null && (toolDrift.length > 0 || digestNow !== manifest.toolSchemaDigest)
        ? `tool-schema-changed: the tool definitions the subject is given differ from the recorded ones (digest ${manifest.toolSchemaDigest ?? 'none'} when recorded, ${digestNow} now)`
        : null;
    // A verdict that is not the live one fails whichever way it differs: a bundle recorded
    // from a failed live run that now passes is as wrong as a passing one that now fails.
    const diverged =
      mismatch === null && drift === null && verdict !== null && !equalsLive
        ? `the replayed verdict differs from the last live verdict (${manifest.lastLiveVerdict.status}, recorded ${manifest.recordedAt}): ${differences.join('; ')}`
        : null;
    const reproducedFailure =
      verdict !== null && equalsLive && outcome.status === 'failed'
        ? `reproduces the last live verdict, which failed on ${manifest.recordedAt}: ${verdict.turns
            .filter(turn => !turn.passed)
            .map(turn => `turn ${turn.turn} (${failedCheckIds(turn).join(', ')})`)
            .join('; ')}`
        : undefined;

    const replayedStatus = (): Row['status'] => {
      if (mismatch !== null) return 'failed';

      if (drift !== null) return 'stale';

      return diverged !== null ? 'failed' : outcome.status;
    };

    const status = replayedStatus();
    const statusDetail = mismatch ?? drift ?? diverged ?? reproducedFailure ?? outcome.statusDetail;
    const traceRef = input.writeTrace
      ? yield* writeTraceFile({
          variant,
          kase,
          context,
          caseSourceHash: input.caseSourceHash,
          trace: executed.subject.trace,
          verdict,
          tools: executed.subject.tools,
          artifacts: recordingFacts,
        })
      : Result.fail('not kept: a verification replay');

    return rowOfExecuted(sdkInput, executed, {
      status,
      ...(statusDetail !== undefined && { statusDetail }),
      blocked: status === 'blocked' ? outcome.blocked : null,
      dependencies: {
        model: variant.model === null ? 'none' : 'replayed',
        backend: 'recorded',
        judge: bundle.present.judge.length === 0 ? 'none' : 'replayed',
      },
      traceRef: Result.isSuccess(traceRef) ? traceRef.success : null,
      spent: false,
      extraArtifacts: {
        ...recordingFacts,
        [REPRODUCED_ARTIFACT]: String(equalsLive),
        replayIssues: String(issues.length),
        ...wireCaptureArtifact(executed.captured),
        ...(Result.isFailure(traceRef) && input.writeTrace && { traceNote: traceRef.failure }),
      },
    });
  });

/** A row that ran to a verdict of its own, whichever it was. */
const ranToVerdict = (row: Row): boolean => row.status === 'passed' || row.status === 'failed';

/**
 * A failed replay row that is the expected outcome: the bundle was recorded from a live run
 * that failed, and the replay used every recorded turn once and failed on the same checks.
 */
export const reproducesLiveFailure = (row: Row): boolean =>
  row.mode === 'replay' &&
  row.status === 'failed' &&
  row.artifacts.lastLiveVerdict === 'failed' &&
  row.artifacts[REPRODUCED_ARTIFACT] === 'true' &&
  row.artifacts.replayIssues === '0';

/**
 * Why a finished batch must not be reported as green; empty when it may be.
 *
 * - A failed, stale or not-run row. In replay a failed row counts only when it is not the
 *   reproduction of a failed live verdict: the model failing the case is what the matrix
 *   shows, and the replay doing so again is the replay working.
 * - No row ran at all: a batch in which everything is blocked proves nothing.
 * - In replay, a blocked row that `indexedRowIds` (the recorded bundles) holds a bundle for:
 *   a bundle that exists and was not exercised.
 * - In replay, a run of the whole matrix in which planned variants have no recorded bundle at
 *   all. One row with a verdict beside a hundred variants that were never recorded is not a green
 *   replay of the matrix. A variant that is deliberately not recorded (`RecordingCoverage`) is
 *   expected, and a scoped rerun answers for its own variants only.
 */
export interface BatchProblemParams {
  readonly mode: Row['mode'];
  readonly rows: ReadonlyArray<Row>;
  readonly indexedRowIds: ReadonlyArray<string>;
  /**
   * Every row ID of the matrix this run is measured against. Defaults to the plan the checkout
   * makes. A batch whose rows cover all of it claims to replay the whole matrix, and is then
   * answerable for the variants that have no bundle at all; a batch that covers part of it says
   * nothing about the rest.
   */
  readonly matrixRowIds?: ReadonlyArray<string>;
}

/**
 * Where a planned variant stands with the recorded bundles, named so the gate can be read:
 *
 * - `deliberately-unrecorded`: no bundle is expected. A host variant on another OS
 *   (`replay-platform-mismatch`), a row the config puts out of scope (`excluded`), and a variant
 *   the plan already blocks (its row carries that block's own reason, never `no-recording`).
 * - `missing`: a variant of this matrix that should have a bundle and has none.
 * - `unexercised`: a recorded bundle that was not exercised, because its row did not run.
 */
export type RecordingCoverage = 'deliberately-unrecorded' | 'missing' | 'unexercised';

/**
 * A host variant's bundles are recorded on one OS, and a host variant that was never recorded is
 * reported as `no-recording` wherever the replay runs (`host-recording.ts` checks the index
 * before the platform). So the platform is what tells the two apart: on this OS its absence is
 * expected, on the recording OS it is a gap.
 */
export const recordedElsewhere = (
  surface: Row['surface'],
  platform: string = process.platform
): boolean => surface.kind === 'host' && platform !== firstTaskConfig.recording.hostPlatform;

/** Where one row stands with the recorded bundles: `recorded`, or one of the three others. */
export const coverageOf = (
  row: Row,
  indexed: ReadonlySet<string>,
  platform: string = process.platform
): RecordingCoverage | 'recorded' => {
  const reason = row.blocked?.reason;

  if (indexed.has(row.rowId)) {
    return row.status === 'blocked' &&
      reason !== 'replay-platform-mismatch' &&
      reason !== HOST_VARIANTS_REASON &&
      reason !== CLI_REPLAY_REASON
      ? 'unexercised'
      : 'recorded';
  }

  if (
    row.status === 'excluded' ||
    reason === 'replay-platform-mismatch' ||
    recordedElsewhere(row.surface, platform)
  ) {
    return 'deliberately-unrecorded';
  }

  // A variant the plan already blocks carries that block's own reason and is never recorded.
  return reason === 'no-recording' ? 'missing' : 'deliberately-unrecorded';
};

export const batchProblems = (params: BatchProblemParams): ReadonlyArray<string> => {
  const { mode, rows, indexedRowIds } = params;

  const count = (status: Row['status']) => rows.filter(row => row.status === status).length;

  const failed = rows.filter(row => row.status === 'failed' && !reproducesLiveFailure(row));
  const indexed = new Set(indexedRowIds);
  // Live and record batches say nothing about bundles: their rows are the run itself.
  const standing = mode === 'replay' ? rows.map(row => coverageOf(row, indexed)) : [];
  const unexercised = rows.filter((_, index) => standing[index] === 'unexercised');
  const matrix = mode === 'replay' ? (params.matrixRowIds ?? wholeMatrixRowIds()) : [];
  const covered = new Set(rows.map(row => row.rowId));
  const claimsWholeMatrix = matrix.length > 0 && matrix.every(rowId => covered.has(rowId));
  // `missing`: only a run that claims the whole matrix is answerable for the variants it never
  // had a bundle for. What `deliberately-unrecorded` covers never reaches this list.
  const missing = claimsWholeMatrix ? rows.filter((_, index) => standing[index] === 'missing') : [];

  return [
    ...(failed.length === 0
      ? []
      : [
          `${failed.length} row(s) failed${mode === 'replay' ? ' other than by reproducing a failed live verdict' : ''}: ${failed.map(row => row.rowId).join(', ')}`,
        ]),
    ...(['stale', 'not-run'] as const).flatMap(status =>
      count(status) === 0
        ? []
        : [
            `${count(status)} row(s) are ${status}: ${rows
              .filter(row => row.status === status)
              .map(row => row.rowId)
              .join(', ')}`,
          ]
    ),
    ...(rows.some(ranToVerdict)
      ? []
      : [
          `no row was executed: ${rows.length} planned, ${count('blocked')} blocked, ${count('excluded')} excluded`,
        ]),
    ...unexercised.map(
      row =>
        `${row.rowId} has a recorded bundle and was blocked (${row.blocked?.reason ?? 'no reason given'})`
    ),
    ...(missing.length === 0
      ? []
      : [
          `${missing.length} of ${matrix.length} planned variant(s) have no recorded bundle, and this run replays the whole matrix: ${missing
            .map(row => row.rowId)
            .join(', ')}`,
        ]),
  ];
};

/**
 * Every variant the planner makes for this checkout, before any filter. Read here, at call time,
 * because the planner's cases live in `./variants`, which imports this module.
 */
const wholeMatrixRowIds = (): ReadonlyArray<string> =>
  planMatrix(describeCases(RUN_CASES).descriptors).variants.map(variant => variant.rowId);

/** Row IDs of the recorded bundles, as `index.json` lists them. Empty when it cannot be read. */
export const committedBundleRowIds = (
  fixturesRoot: string
): Effect.Effect<ReadonlyArray<string>, never, FileSystem.FileSystem | Path.Path> =>
  readIndex(fixturesRoot).pipe(
    Effect.map(index => index.bundles.map(entry => entry.rowId)),
    Effect.orElseSucceed((): ReadonlyArray<string> => [])
  );
