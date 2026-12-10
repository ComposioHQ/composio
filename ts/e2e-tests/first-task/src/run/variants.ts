/**
 * The variant runner: one planned variant in, exactly one row out, whatever happens on the way.
 * Blocks the plan or the preflight already know cost nothing; everything else runs through
 * the surface's runner in the batch's mode.
 */
import type { Path } from 'effect';
import { Clock, Effect, FileSystem, Result, type Context } from 'effect';
import type { HttpClient } from 'effect/http';
import type { ChildProcessSpawner } from 'effect/process';
import { HOST_ONLY_CASES } from '../cases/first-run';
import { ALL_CASES, sourceHashOf } from '../cases/index';
import type { FirstTaskCase } from '../cases/types';
import type { Row } from '../domain';
import {
  endpointsRecord,
  LiveHttpClient,
  type Capture,
  type EndpointsError,
  type JudgeEndpoints,
} from '../endpoints';
import { usageOf } from '../graders/derive';
import { costOf, NO_COST, sumCosts } from '../model/pricing';
import {
  executableBlockOf,
  type BlockInfo,
  type ExecutableOptions,
  type PlannedVariant,
} from '../plan';
import { blockedRow, notRunRow } from '../rows';
import type { Endpoints } from '../services';
import type { VariantBlocked } from './classify';
import { rowContextOf, userIdOf, type BatchContext } from './context';
import { recordingOf, settleRecording } from './record';
import { replayVariant } from './replay';
import { executeSdkVariant, outcomeOf, rowOfExecuted, type SdkVariantInput } from './sdk-variant';
import { writeTraceFile } from './trace-file';

/** Every case a batch can run: the SDK registry and the host-only diagnostics. */
export const RUN_CASES: ReadonlyArray<FirstTaskCase> = [...ALL_CASES, ...HOST_ONLY_CASES];

export const runCaseById = (id: string): FirstTaskCase | undefined =>
  RUN_CASES.find(each => each.id === id);

/** The services a live or record batch reaches the outside world through. */
export type LiveServices = Endpoints | JudgeEndpoints | Capture | HttpClient.HttpClient;

export interface VariantRunner extends ExecutableOptions {
  readonly context: BatchContext;
  /** Built once per batch. Null in replay, which reaches nothing outside the process. */
  readonly live: Context.Context<LiveServices> | null;
}

type Platform = FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner;

const blockOfEndpointsError = (error: EndpointsError): BlockInfo =>
  error.message.endsWith(' is not set')
    ? {
        reason: 'missing-credential',
        detail: error.message,
        evidence: `${error.operation}: ${error.message}`,
      }
    : {
        reason: 'environment-unreachable',
        detail: `the recorders could not be ${error.operation === 'finish' ? 'finished' : 'started'}`,
        evidence: `${error.operation}: ${error.message}`,
      };

const blockOf = (error: VariantBlocked | EndpointsError): BlockInfo =>
  error._tag === 'first-task/VariantBlocked' ? error.block : blockOfEndpointsError(error);

/**
 * The row of a variant that was blocked after its journey had started: the block, plus what the
 * journey used and cost up to that point and the trace it left.
 */
const blockedAfterStart = (
  input: SdkVariantInput,
  error: VariantBlocked | EndpointsError
): Effect.Effect<Row, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const { variant, kase, context } = input;
    const row = blockedRow(variant, rowContextOf(context, input.caseSourceHash), blockOf(error));
    const trace = error._tag === 'first-task/VariantBlocked' ? error.trace : undefined;

    if (trace === undefined) return row;

    const usage = usageOf(trace);
    const model = variant.model;
    const traceRef = yield* writeTraceFile({
      variant,
      kase,
      context,
      caseSourceHash: input.caseSourceHash,
      trace,
      verdict: null,
    });

    return {
      ...row,
      usage: {
        modelCalls: usage.modelCalls,
        toolCalls: usage.toolCalls,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        toolOutputBytes: usage.toolOutputBytes,
      },
      cost:
        model === null
          ? NO_COST
          : sumCosts(
              trace.events.flatMap(event =>
                event.type === 'model'
                  ? [
                      costOf(
                        { inputTokens: event.inputTokens, outputTokens: event.outputTokens },
                        model
                      ),
                    ]
                  : []
              )
            ),
      dependencies: liveDependencies(input, 0),
      traceRef: Result.isSuccess(traceRef) ? traceRef.success : null,
    };
  });

const liveDependencies = (input: SdkVariantInput, judgeCalls: number): Row['dependencies'] => ({
  model: input.variant.model === null ? 'none' : 'real',
  backend: 'real',
  judge: judgeCalls === 0 ? 'none' : 'real',
});

const runSdkLive = (
  input: SdkVariantInput,
  live: Context.Context<LiveServices>
): Effect.Effect<Row, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const { variant, kase, context } = input;
    const executed = yield* executeSdkVariant(input).pipe(Effect.provide(live), Effect.result);

    if (Result.isFailure(executed)) return yield* blockedAfterStart(input, executed.failure);

    const ran = executed.success;
    const outcome = outcomeOf(input, ran);
    const verdict = Result.isSuccess(ran.graded) ? ran.graded.success : null;
    const traceRef = yield* writeTraceFile({
      variant,
      kase,
      context,
      caseSourceHash: input.caseSourceHash,
      trace: ran.subject.trace,
      verdict,
      tools: ran.subject.tools,
    });

    return rowOfExecuted(input, ran, {
      ...outcome,
      dependencies: liveDependencies(input, ran.judge.usages.length),
      traceRef: Result.isSuccess(traceRef) ? traceRef.success : null,
      spent: true,
      extraArtifacts: Result.isFailure(traceRef) ? { traceNote: traceRef.failure } : {},
    });
  });

const runSdkRecord = (
  input: SdkVariantInput,
  live: Context.Context<LiveServices>
): Effect.Effect<Row, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const { variant, kase, context } = input;
    const fs = yield* FileSystem.FileSystem;
    // The raw recordings are unscrubbed; they live only as long as this variant.
    const directory = yield* fs.makeTempDirectoryScoped({ prefix: 'first-task-recording-' });
    const executed = yield* executeSdkVariant(input).pipe(
      Effect.provide(
        endpointsRecord({
          directory,
          meta: { rowId: variant.rowId, case: variant.case.id, batchId: context.batchId },
        })
      ),
      Effect.provide(live),
      Effect.result
    );

    if (Result.isFailure(executed)) return yield* blockedAfterStart(input, executed.failure);

    const ran = executed.success;
    const outcome = outcomeOf(input, ran);
    const verdict = Result.isSuccess(ran.graded) ? ran.graded.success : null;
    const recordedAt = new Date(yield* Clock.currentTimeMillis).toISOString();
    const recording = yield* Effect.result(recordingOf(input, kase, ran, directory, recordedAt));
    const settled = Result.isFailure(recording)
      ? { recording: `not assembled: ${recording.failure}`, location: null }
      : yield* settleRecording({
          input,
          kase,
          executed: ran,
          recording: recording.success,
          status: outcome.status,
        });
    const traceRef = yield* writeTraceFile({
      variant,
      kase,
      context,
      caseSourceHash: input.caseSourceHash,
      trace: ran.subject.trace,
      verdict,
      tools: ran.subject.tools,
    });

    return rowOfExecuted(input, ran, {
      ...outcome,
      dependencies: liveDependencies(input, ran.judge.usages.length),
      traceRef: Result.isSuccess(traceRef) ? traceRef.success : null,
      spent: true,
      extraArtifacts: {
        aimockVersion: context.aimockVersion,
        recording: settled.recording,
        ...(settled.location === null ? {} : { recordingLocation: settled.location }),
        ...(Result.isFailure(traceRef) ? { traceNote: traceRef.failure } : {}),
      },
    });
  }).pipe(
    Effect.scoped,
    Effect.catch(error =>
      Effect.succeed(
        blockedRow(input.variant, rowContextOf(input.context, input.caseSourceHash), {
          reason: 'environment-unreachable',
          detail: 'no scratch directory to record into',
          evidence: error.message,
        })
      )
    )
  );

/**
 * Runs one planned variant and returns its row. It never fails: a variant that cannot run yields
 * a blocked row that says why.
 */
export const runPlannedVariant = (
  variant: PlannedVariant,
  runner: VariantRunner
): Effect.Effect<Row, never, Platform> =>
  Effect.gen(function* () {
    const { context, live } = runner;
    const kase = runCaseById(variant.case.id);

    if (kase === undefined) {
      return {
        ...notRunRow(variant, rowContextOf(context, '')),
        statusDetail: `case ${variant.case.id} is planned and not registered`,
      };
    }

    const caseSourceHash = sourceHashOf(kase);
    const rowContext = rowContextOf(context, caseSourceHash);
    const block = executableBlockOf(variant, context.mode, runner);

    if (block !== null) return blockedRow(variant, rowContext, block);

    if (context.mode === 'replay') {
      if (variant.surface.kind === 'cli-direct') {
        // The pinned CLI release is downloaded again, so this replay reaches GitHub; the
        // Composio backend and dashboard are the recorded cassettes.
        const { replayCliDirectRow } = yield* Effect.promise(
          () => import('./cli-direct-recording')
        );

        return yield* replayCliDirectRow({
          variant,
          kase,
          context,
          caseSourceHash,
          writeTrace: true,
          now: new Date(yield* Clock.currentTimeMillis),
        }).pipe(Effect.provide(LiveHttpClient));
      }

      if (variant.surface.kind === 'host') {
        // The pinned host and CLI are installed again, so this replay reaches the network for
        // them; the model, the judge, the backend and the dashboard are the recording.
        const { replayHostRow } = yield* Effect.promise(() => import('./host-recording'));

        return yield* replayHostRow({
          variant,
          kase,
          context,
          caseSourceHash,
          writeTrace: true,
          now: new Date(yield* Clock.currentTimeMillis),
        }).pipe(Effect.provide(LiveHttpClient));
      }

      const replayed = yield* replayVariant({
        variant,
        kase,
        context,
        caseSourceHash,
        writeTrace: true,
        now: new Date(yield* Clock.currentTimeMillis),
      });

      return {
        ...replayed,
        artifacts: { ...replayed.artifacts, aimockVersion: context.aimockVersion },
      };
    }

    const gated = context.gate(variant);

    if (gated !== null) return blockedRow(variant, rowContext, gated);

    if (live === null) {
      return yield* Effect.die(new Error(`${context.mode} mode needs the live services`));
    }

    if (variant.surface.kind === 'host') {
      const input = { variant, kase, context, caseSourceHash };

      if (context.mode === 'record') {
        const { recordHostRow } = yield* Effect.promise(() => import('./host-recording'));

        return yield* recordHostRow(input).pipe(Effect.provide(live));
      }

      const { runHostRow } = yield* Effect.promise(() => import('./host-variant'));

      return yield* runHostRow(input).pipe(Effect.provide(live));
    }

    if (variant.surface.kind === 'cli-direct') {
      const input = { variant, kase, context, caseSourceHash };

      if (context.mode === 'record') {
        const { recordCliDirectRow } = yield* Effect.promise(
          () => import('./cli-direct-recording')
        );

        return yield* recordCliDirectRow(input).pipe(Effect.provide(live));
      }

      const { runCliDirectRow } = yield* Effect.promise(() => import('./cli-direct-variant'));

      return yield* runCliDirectRow(input).pipe(Effect.provide(live));
    }

    if (variant.surface.kind !== 'sdk') {
      return {
        ...notRunRow(variant, rowContext),
        statusDetail: `the batch runner has no runner for surface ${variant.surface.kind}`,
      };
    }

    const input: SdkVariantInput = {
      variant,
      kase,
      context,
      userId: userIdOf(context.batchId, variant.rowId),
      caseSourceHash,
    };

    return yield* context.mode === 'record' ? runSdkRecord(input, live) : runSdkLive(input, live);
  });

/** The source hash a row records for a planned variant, or an empty string for an unregistered case. */
export const caseSourceHashOf = (variant: PlannedVariant): string => {
  const kase = runCaseById(variant.case.id);

  return kase === undefined ? '' : sourceHashOf(kase);
};
