/**
 * One real-host variant: a clean home, the published Composio setup for the condition, every
 * user turn in one session, graded with the same case graders as an SDK variant. Shell commands
 * the host ran are the tool events the graders read.
 */
import type { FileSystem, Path } from 'effect';
import { Clock, Effect, Result } from 'effect';
import { HttpClient } from 'effect/http';
import type { ChildProcessSpawner } from 'effect/process';
import { Judge, type CaseVerdict, type JudgeShape } from '../case';
import type { FirstTaskCase } from '../cases/types';
import { firstTaskConfig, modelByLabel, type ModelConfig } from '../config';
import type { Row, TokenUsage } from '../domain';
import { JudgeEndpoints } from '../endpoints';
import {
  CLI_OPERATIONS_ARTIFACT,
  hostOperations,
  operationsArtifact,
} from '../graders/cli-operations';
import { casePassed, gradedFieldsOf, usageOf } from '../graders/derive';
import { HOST_DESCRIPTORS } from '../hosts/descriptors';
import { publishedSetupFailureOf } from '../hosts/blocked';
import { conditionStateOf } from '../hosts/condition';
import { runHostVariant } from '../hosts/runner';
import { makeModelJudge } from '../judge/model-judge';
import { sameModel } from '../model/catalog';
import { openConversation } from '../model/client';
import { costOf, NO_COST, sumCosts } from '../model/pricing';
import { makeTransport, policyFromConfig } from '../model/transport';
import { rerunCommand, type BlockInfo, type PlannedVariant } from '../plan';
import { blockedRow } from '../rows';
import { Endpoints, type ModelConversation } from '../services';
import { blockFromHostError, blockFromModelFailure, modelFailureIn } from './classify';
import { rowContextOf, type BatchContext } from './context';
import {
  conditionBlockOf,
  firstCorrectAnswerWallMs,
  NOT_REPORTED,
  setupFailedRow,
} from './host-outcome';
import { JUDGE_COST_ARTIFACT } from './sdk-variant';
import { writeTraceFile } from './trace-file';

const rowStatusOf = (
  blocked: BlockInfo | null,
  passed: boolean
): 'blocked' | 'passed' | 'failed' => {
  if (blocked !== null) return 'blocked';

  return passed ? 'passed' : 'failed';
};

export interface HostVariantInput {
  readonly variant: PlannedVariant;
  readonly kase: FirstTaskCase;
  readonly context: BatchContext;
  readonly caseSourceHash: string;
  /** What drives the host. The real runner, unless a test stands in for it. */
  readonly drive?: typeof runHostVariant;
  /** False when a fresh recording is replayed only to decide whether it may be promoted. */
  readonly writeTrace?: boolean;
}

type HostServices =
  | Endpoints
  | JudgeEndpoints
  | HttpClient.HttpClient
  | FileSystem.FileSystem
  | Path.Path
  | ChildProcessSpawner.ChildProcessSpawner;

export const runHostRow = (input: HostVariantInput): Effect.Effect<Row, never, HostServices> =>
  Effect.gen(function* () {
    const { variant, kase, context } = input;
    const rowContext = rowContextOf(context, input.caseSourceHash);
    const surface = variant.surface;
    const model = variant.model;

    if (surface.kind !== 'host' || model === null) {
      return yield* Effect.die(new Error(`${variant.rowId} is not a host variant with a model`));
    }

    const host = firstTaskConfig.hosts.find(candidate => candidate.id === surface.host);

    if (host === undefined) {
      return yield* Effect.die(new Error(`the config has no host ${surface.host}`));
    }

    const endpoints = yield* Endpoints;
    const judgeEndpoints = yield* JudgeEndpoints;
    const http = yield* HttpClient.HttpClient;
    const login = variant.case.composioLogin ?? 'required';
    const { userKeyEnv, projectKeyEnv } = firstTaskConfig.environment;

    // Checked before anything is installed or any model is called.
    if (login === 'required' && Result.isFailure(yield* Effect.result(endpoints.composioUserKey))) {
      return blockedRow(variant, rowContext, {
        reason: 'missing-credential',
        detail: `${userKeyEnv} is not set. The Composio CLI logs in with a user API key only; the project key in ${projectKeyEnv} cannot stand in for it, so the host has no way to reach Composio.`,
        evidence: `${userKeyEnv}: absent from the environment of this batch`,
      });
    }

    const providerKey = yield* Effect.result(endpoints.providerCredential(model.provider));

    if (Result.isFailure(providerKey)) {
      return blockedRow(
        variant,
        rowContext,
        blockFromModelFailure(providerKey.failure, host.title)
      );
    }

    const started = yield* Clock.currentTimeMillis;
    const ran = yield* (input.drive ?? runHostVariant)(
      { host, model, condition: surface.condition, userTurns: kase.userTurns },
      { composioLogin: login, allowMise: true }
    ).pipe(Effect.scoped, Effect.result);
    const wallMs = (yield* Clock.currentTimeMillis) - started;

    if (Result.isFailure(ran)) {
      // Composio's own setup breaking is the first thing a user would hit: a failure, not a block.
      const setup = publishedSetupFailureOf(ran.failure);

      return setup === null
        ? blockedRow(variant, rowContext, blockFromHostError(ran.failure))
        : setupFailedRow({
            variant,
            rowContext,
            block: setup,
            message: ran.failure.message,
            wallMs,
          });
    }

    const run = ran.success;
    // A run whose session was not the condition it is filed under is not graded: its verdict
    // would be attributed to the wrong side of the plugin comparison.
    const conditionBlock = conditionBlockOf(conditionStateOf(surface.condition, run.artifacts));
    const judgeUsages: Array<TokenUsage> = [];
    const judgeModel: ModelConfig | null = modelByLabel(firstTaskConfig.judge.model) ?? null;
    const transport = makeTransport(http, policyFromConfig());

    const metered = (conversation: ModelConversation): ModelConversation => ({
      user: text =>
        Effect.tap(conversation.user(text), turn =>
          Effect.sync(() => judgeUsages.push(turn.usage))
        ),
      toolResults: results =>
        Effect.tap(conversation.toolResults(results), turn =>
          Effect.sync(() => judgeUsages.push(turn.usage))
        ),
    });

    let graded: Result.Result<CaseVerdict, string>;

    if (conditionBlock !== null) {
      graded = Result.fail('not graded: the condition was not established');
    } else if (judgeModel === null) {
      graded = Result.fail(`judge model ${firstTaskConfig.judge.model} is not in the config`);
    } else {
      graded = yield* kase.grade(run.trace).pipe(
        Effect.provideService(
          Judge,
          makeModelJudge(
            {
              open: params =>
                openConversation(transport, params).pipe(
                  Effect.provideService(Endpoints, judgeEndpoints),
                  Effect.map(metered)
                ),
            },
            { model: judgeModel, maxOutputTokens: firstTaskConfig.judge.maxOutputTokens }
          ) satisfies JudgeShape
        ),
        Effect.mapError(error => `JudgeError for rubric ${error.rubric}: ${error.message}`),
        Effect.result
      );
    }

    const verdict = Result.isSuccess(graded) ? graded.success : null;
    const fallback: BlockInfo | null =
      model.catalogId !== null &&
      run.observedModelId !== null &&
      run.observedModelId !== '' &&
      !sameModel(model.catalogId, run.observedModelId.replace(/^.*\//, '')) &&
      !sameModel(model.catalogId, run.observedModelId)
        ? {
            reason: 'model-silent-fallback',
            detail: `${host.title} was asked for ${model.catalogId} and reported ${run.observedModelId}`,
            evidence: `observed model ID from the host's own session record: ${run.observedModelId}`,
          }
        : null;
    const judgeBlock: BlockInfo | null = Result.isFailure(graded)
      ? (() => {
          const failure = modelFailureIn(graded.failure);

          return failure === null
            ? {
                reason: 'model-unavailable' as const,
                detail: 'the judge returned no usable labels',
                evidence: graded.failure.slice(0, 600),
              }
            : blockFromModelFailure(failure, 'judge');
        })()
      : null;
    const blocked = conditionBlock ?? fallback ?? judgeBlock;
    const passed = verdict !== null && casePassed(verdict);
    const traceRef =
      input.writeTrace === false
        ? Result.fail('not kept: a verification replay')
        : yield* writeTraceFile({
            variant,
            kase,
            context,
            caseSourceHash: input.caseSourceHash,
            trace: run.trace,
            verdict,
            artifacts: run.artifacts,
          });
    const usage = usageOf(run.trace);
    const descriptor = HOST_DESCRIPTORS[host.id];
    const modelEvents = run.trace.events.flatMap(event => (event.type === 'model' ? [event] : []));
    // Every model request sends input tokens, so an event with no tokens and no charge is one
    // the host reported no usage for (a Codex turn that completes without `usage`).
    const unmetered = modelEvents.filter(
      event =>
        event.inputTokens === 0 && event.outputTokens === 0 && event.reportedCost === undefined
    ).length;
    // Pricing those zeros would record a paid call as a measured USD 0, so the sum is unknown.
    const tokenCost =
      unmetered > 0
        ? NO_COST
        : sumCosts(
            modelEvents.map(event =>
              costOf({ inputTokens: event.inputTokens, outputTokens: event.outputTokens }, model)
            )
          );
    const judgeCost =
      judgeModel === null ? NO_COST : sumCosts(judgeUsages.map(each => costOf(each, judgeModel)));

    return {
      rowId: variant.rowId,
      batchId: context.batchId,
      startedAt: context.startedAt,
      mode: context.mode,
      repoSha: context.repoSha,
      case: { id: variant.case.id, split: variant.case.split, sourceHash: input.caseSourceHash },
      environment: variant.environment,
      surface,
      model: {
        label: model.label,
        provider: model.provider,
        requestedId: model.requestedId,
        advertisedId: model.catalogId,
        observedId: run.observedModelId,
      },
      trial: variant.trial,
      status: rowStatusOf(blocked, passed),
      blocked,
      ...gradedFieldsOf(run.trace, verdict),
      artifacts: {
        ...run.artifacts,
        [CLI_OPERATIONS_ARTIFACT]: operationsArtifact(hostOperations(run.trace)),
        // What the host itself reports per call. Where it reports nothing, the row says so
        // instead of carrying a zero that would read as a measurement.
        perCallTiming:
          descriptor.perCallTiming === 'none' ? NOT_REPORTED : descriptor.perCallTiming,
        modelCallCount:
          descriptor.modelCallGranularity === 'call' ? String(usage.modelCalls) : NOT_REPORTED,
        turnWallClockMs:
          run.turnTimings === undefined
            ? NOT_REPORTED
            : JSON.stringify(run.turnTimings.map(timing => timing.endedAtMs - timing.startedAtMs)),
        largestToolResultBytes: String(usage.largestToolResultBytes),
        // The row's token counts cannot be null; this says when a zero in them is not a count.
        ...(unmetered !== 0 && {
          tokenUsage: `${NOT_REPORTED} for ${unmetered} of ${modelEvents.length} model event(s)`,
        }),
        judgeModel: judgeUsages.length === 0 ? 'not consulted' : (judgeModel?.catalogId ?? ''),
        judgeCalls: String(judgeUsages.length),
        ...(judgeCost.amount !== null && { [JUDGE_COST_ARTIFACT]: judgeCost.amount.toFixed(6) }),
        ...(Result.isFailure(traceRef) &&
          input.writeTrace !== false && { traceNote: traceRef.failure }),
      },
      dependencies: {
        model: 'real',
        backend: login === 'absent' ? 'none' : 'real',
        judge: judgeUsages.length === 0 ? 'none' : 'real',
      },
      // A host's events carry no comparable durations (Codex reports none at all), so the time
      // to the first correct answer is the wall clock of the turns, never a sum of event times.
      timing: {
        wallMs,
        firstCorrectAnswerMs:
          verdict === null ? null : firstCorrectAnswerWallMs(run.turnTimings, verdict),
        timingBasis: 'turn-wall-clock',
      },
      usage: {
        modelCalls: descriptor.modelCallGranularity === 'call' ? usage.modelCalls : null,
        toolCalls: usage.toolCalls,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        toolOutputBytes: usage.toolOutputBytes,
      },
      cost:
        run.costReported !== null
          ? {
              amount: run.costReported,
              currency: firstTaskConfig.budget.currency,
              basis: 'provider-reported',
            }
          : tokenCost,
      cliExitStatus: run.cliExitStatus,
      traceRef: Result.isSuccess(traceRef) ? traceRef.success : null,
      rerun: rerunCommand(variant.rowId, context.mode),
    };
  });
