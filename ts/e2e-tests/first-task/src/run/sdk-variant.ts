/**
 * One SDK variant, from a planned variant to what its row is built from: open the entry point as a
 * fresh user, prove where it points and that the user has no connected account, run the case,
 * grade it, and read what the recorders or replayers saw.
 *
 * Nothing here knows the mode. Live, record and replay differ only in the `Endpoints`,
 * `JudgeEndpoints`, `Capture` and `HttpClient` the caller provides.
 */
import type { FileSystem, Path } from 'effect';
import { Clock, Effect, Result } from 'effect';
import { HttpClient } from 'effect/http';
import { Judge, JudgeError, type CaseVerdict, type JudgeShape } from '../case';
import type { FirstTaskCase } from '../cases/types';
import { firstTaskConfig, modelByLabel, providerOf, type ModelConfig } from '../config';
import type { ModelTurn, Row, TokenUsage, ToolDefinition, Trace } from '../domain';
import { Capture, JudgeEndpoints, type Captured } from '../endpoints';
import { toolSchemaDigest } from '../fixtures/digest';
import { casePassed, firstCorrectAnswerMsOf, gradedFieldsOf, usageOf } from '../graders/derive';
import { makeModelJudge } from '../judge/model-judge';
import { runJourney } from '../core/agent-loop';
import { runFixedLookup } from '../loop/fixed-lookup';
import { limitsFromConfig } from '../loop/limits';
import { openConversation } from '../model/client';
import { costOf, NO_COST, sumCosts } from '../model/pricing';
import { makeTransport, policyFromConfig, type TransportPolicy } from '../model/transport';
import { rerunCommand, type PlannedVariant } from '../plan';
import { JUDGE_COST_ARTIFACT } from '../rows';
import { scrub, scrubJson } from '../scan/index';
import { SdkDriverLive, SdkRuntime, type SdkProcessIdentity } from '../sdk/driver';
import {
  Endpoints,
  type EndpointsShape,
  type ModelClientShape,
  type ModelConversation,
  type SdkSessionInfo,
} from '../services';
import {
  blockFromModelFailure,
  blockFromSdkError,
  blockFromTrace,
  VariantBlocked,
  modelFailureIn,
  silentFallbackOf,
} from './classify';
import type { BatchContext } from './context';

export interface SdkVariantInput {
  readonly variant: PlannedVariant;
  readonly kase: FirstTaskCase;
  readonly context: BatchContext;
  /** The staging user the session is opened for. A replay passes the recorded one. */
  readonly userId: string;
  /** The case's source hash, as rows and bundles record it. */
  readonly caseSourceHash: string;
}

/** What the subject did, before grading. */
export interface SubjectRun {
  readonly identity: SdkProcessIdentity;
  readonly session: SdkSessionInfo;
  readonly tools: ReadonlyArray<ToolDefinition>;
  readonly trace: Trace;
  readonly connectedAccountsBefore: number;
}

export interface JudgeUse {
  readonly model: ModelConfig | null;
  readonly usages: ReadonlyArray<TokenUsage>;
}

/** A variant that ran: the subject's run, its grade (or why grading failed) and the capture. */
export interface Executed {
  readonly subject: SubjectRun;
  readonly graded: Result.Result<CaseVerdict, string>;
  readonly judge: JudgeUse;
  readonly captured: Captured;
  readonly wallMs: number;
  readonly attempts: number;
}

type VariantServices =
  Endpoints | JudgeEndpoints | Capture | HttpClient.HttpClient | FileSystem.FileSystem | Path.Path;

/**
 * In record and replay mode the loop sees every model response through the scanner. A
 * recording is scrubbed before it is stored, so this is what makes the answer a replay grades
 * and puts to the judge identical to the one the live run graded.
 */
const scrubbed = (conversation: ModelConversation): ModelConversation => {
  const clean = <E>(turn: Effect.Effect<ModelTurn, E>): Effect.Effect<ModelTurn, E> =>
    Effect.map(turn, response => ({
      ...response,
      text: scrub(response.text),
      toolCalls: response.toolCalls.map(call => ({
        ...call,
        arguments: scrubJson(call.arguments),
      })),
    }));

  return {
    user: text => clean(conversation.user(text)),
    toolResults: results => clean(conversation.toolResults(results)),
  };
};

const runSubject = (
  input: SdkVariantInput
): Effect.Effect<SubjectRun, VariantBlocked, Endpoints | SdkRuntime | HttpClient.HttpClient> =>
  Effect.gen(function* () {
    const { variant, kase, userId } = input;
    const endpoints = yield* Endpoints;
    const runtime = yield* SdkRuntime;
    const http = yield* HttpClient.HttpClient;

    if (variant.surface.kind !== 'sdk') {
      return yield* Effect.die(new Error(`${variant.rowId} is not an SDK variant`));
    }

    const entryPointId = variant.surface.entryPoint;
    const entryPoint = firstTaskConfig.sdkEntryPoints.find(entry => entry.id === entryPointId);

    if (entryPoint === undefined) {
      return yield* Effect.die(new Error(`the config has no SDK entry point ${entryPointId}`));
    }

    const sdk = yield* runtime.start(entryPoint).pipe(Effect.mapError(blockFromSdkError));
    const connectedAccountsBefore = yield* sdk
      .connectedAccountCount(userId)
      .pipe(Effect.mapError(blockFromSdkError));

    if (connectedAccountsBefore !== 0) {
      return yield* new VariantBlocked({
        block: {
          reason: 'environment-unreachable',
          detail:
            'the initial environment does not hold: the fresh user already has connected accounts',
          evidence: `${connectedAccountsBefore} connected account(s) for ${userId} before the session was opened`,
        },
        retryable: false,
      });
    }

    const session = yield* sdk
      .openSession({ userId, toolkits: kase.session.toolkits, search: kase.session.search })
      .pipe(Effect.mapError(blockFromSdkError));
    const tools = yield* session.tools.pipe(Effect.mapError(blockFromSdkError));

    if (tools.length === 0) {
      return yield* new VariantBlocked({
        block: {
          reason: 'tool-catalog-missing',
          detail: 'the session offers no tools',
          evidence: `session ${session.info.sessionId} listed 0 tools for toolkits ${JSON.stringify(kase.session.toolkits)}`,
        },
        retryable: false,
      });
    }

    const base = { identity: sdk.identity, session: session.info, tools, connectedAccountsBefore };

    if (variant.model === null) {
      if (kase.fixedLookup === undefined) {
        return yield* Effect.die(
          new Error(`${kase.id} has no fixed lookup to run without a model`)
        );
      }

      const trace = yield* runFixedLookup({ session, lookup: kase.fixedLookup, guard: kase.guard });

      return { ...base, trace };
    }

    const model = variant.model;
    const transport = makeTransport(http, policyFromConfig());
    const conversation = yield* openConversation(transport, {
      model,
      system: firstTaskConfig.subject.systemPrompt,
      tools,
      maxOutputTokens: firstTaskConfig.budget.maxOutputTokensPerCall,
    }).pipe(
      Effect.provideService(Endpoints, endpoints),
      Effect.mapError(
        error =>
          new VariantBlocked({ block: blockFromModelFailure(error, 'subject'), retryable: false })
      )
    );
    const trace = yield* runJourney({
      conversation: endpoints.mode === 'live' ? conversation : scrubbed(conversation),
      session,
      tools,
      userTurns: kase.userTurns,
      guard: kase.guard,
      costOf: usage => costOf(usage, model).amount,
      limits: limitsFromConfig(),
    });

    return { ...base, trace };
  }).pipe(Effect.scoped);

/**
 * The configured judge over its own endpoints, counting what each of its requests used. The
 * endpoints decide what answers: the provider live, a recorder, or a strict replayer.
 */
/** A judge, and a reading of the model and token usage it has spent so far. */
export interface MeteredJudge {
  readonly judge: JudgeShape;
  readonly use: () => JudgeUse;
}

export const meteredJudge = (
  http: HttpClient.HttpClient,
  endpoints: EndpointsShape,
  policy: TransportPolicy = policyFromConfig()
): MeteredJudge => {
  const usages: Array<TokenUsage> = [];
  const model = modelByLabel(firstTaskConfig.judge.model) ?? null;
  const transport = makeTransport(http, policy);

  const metered = (conversation: ModelConversation): ModelConversation => ({
    user: text =>
      Effect.tap(conversation.user(text), turn => Effect.sync(() => usages.push(turn.usage))),
    toolResults: results =>
      Effect.tap(conversation.toolResults(results), turn =>
        Effect.sync(() => usages.push(turn.usage))
      ),
  });

  const client: ModelClientShape = {
    open: params =>
      openConversation(transport, params).pipe(
        Effect.provideService(Endpoints, endpoints),
        Effect.map(metered)
      ),
  };
  const judge: JudgeShape =
    model === null
      ? {
          label: ({ rubric }) =>
            Effect.fail(
              new JudgeError({
                rubric: rubric.id,
                message: `judge model ${firstTaskConfig.judge.model} is not in the config`,
              })
            ),
        }
      : makeModelJudge(client, { model, maxOutputTokens: firstTaskConfig.judge.maxOutputTokens });

  return { judge, use: () => ({ model, usages: [...usages] }) };
};

/**
 * Runs the variant once it is known to be runnable. An infrastructure failure of the entry
 * point is retried within `budget.infraRetries`; a journey that produced an answer never is.
 * In live and record mode a journey that ended on an infrastructure error is a block and is
 * not graded; in replay it is graded, because there the error is the replay not matching.
 */
export const executeSdkVariant = (
  input: SdkVariantInput
): Effect.Effect<Executed, VariantBlocked, VariantServices> =>
  Effect.gen(function* () {
    const endpoints = yield* Endpoints;
    const judgeEndpoints = yield* JudgeEndpoints;
    const capture = yield* Capture;
    const http = yield* HttpClient.HttpClient;
    const started = yield* Clock.currentTimeMillis;

    let attempts = 0;

    const once = Effect.suspend(() => {
      attempts += 1;
      return runSubject(input).pipe(
        Effect.flatMap(subject => {
          const infra = endpoints.mode === 'replay' ? null : blockFromTrace(subject.trace);

          return infra === null ? Effect.succeed(subject) : Effect.fail(infra);
        }),
        Effect.provide(SdkDriverLive)
      );
    });
    const subject = yield* once.pipe(
      Effect.retry({
        times: endpoints.mode === 'replay' ? 0 : firstTaskConfig.budget.infraRetries,
        while: error => error.retryable,
      })
    );
    const { judge, use } = meteredJudge(http, judgeEndpoints);
    const graded = yield* input.kase.grade(subject.trace).pipe(
      Effect.provideService(Judge, judge),
      Effect.mapError(error => `JudgeError for rubric ${error.rubric}: ${error.message}`),
      Effect.result
    );
    // A run whose recorders cannot report is still a run: the row keeps its trace and grade.
    const captured = yield* capture.finish.pipe(
      Effect.catch(error =>
        Effect.succeed<Captured>({ mode: 'unfinished', message: error.message })
      )
    );

    return {
      subject,
      graded,
      judge: use(),
      captured,
      wallMs: (yield* Clock.currentTimeMillis) - started,
      attempts,
    };
  });

const observedIdOf = (trace: Trace): string | null =>
  trace.events.flatMap(event =>
    event.type === 'model' && event.observedModelId !== '' ? [event.observedModelId] : []
  )[0] ?? null;

const judgeCostOf = ({ model, usages }: JudgeUse): Row['cost'] =>
  model === null ? NO_COST : sumCosts(usages.map(usage => costOf(usage, model)));

export { JUDGE_COST_ARTIFACT };

/** A row that ran with no model spent nothing on one: a known zero, not an unknown cost. */
const NO_MODEL_COST: Row['cost'] = {
  amount: 0,
  currency: firstTaskConfig.budget.currency,
  basis: 'no-model',
};

export interface RowParts {
  readonly status: Row['status'];
  readonly statusDetail?: string;
  readonly blocked: Row['blocked'];
  readonly dependencies: Row['dependencies'];
  readonly traceRef: string | null;
  readonly extraArtifacts?: Readonly<Record<string, string>>;
  /** False for a replay: nothing was spent, so the row carries no cost. */
  readonly spent: boolean;
}

/** The row of a variant that ran, every field from what was observed. */
export const rowOfExecuted = (input: SdkVariantInput, executed: Executed, parts: RowParts): Row => {
  const { variant, context } = input;
  const { subject, judge } = executed;
  const verdict = Result.isSuccess(executed.graded) ? executed.graded.success : null;
  const usage = usageOf(subject.trace);
  const model = variant.model;
  const subjectCost =
    model === null
      ? NO_MODEL_COST
      : sumCosts(
          subject.trace.events.flatMap(event =>
            event.type === 'model'
              ? [
                  costOf(
                    {
                      inputTokens: event.inputTokens,
                      outputTokens: event.outputTokens,
                      ...(event.reportedCost !== undefined && { reportedCost: event.reportedCost }),
                    },
                    model
                  ),
                ]
              : []
          )
        );
  const judgeCost = judgeCostOf(judge);

  return {
    rowId: variant.rowId,
    batchId: context.batchId,
    startedAt: context.startedAt,
    mode: context.mode,
    repoSha: context.repoSha,
    case: { id: variant.case.id, split: variant.case.split, sourceHash: input.caseSourceHash },
    environment: variant.environment,
    surface: variant.surface,
    model:
      model === null
        ? null
        : {
            label: model.label,
            provider: model.provider,
            requestedId: model.requestedId,
            advertisedId: model.catalogId,
            observedId: observedIdOf(subject.trace),
          },
    trial: variant.trial,
    status: parts.status,
    ...(parts.statusDetail !== undefined && { statusDetail: parts.statusDetail }),
    blocked: parts.blocked,
    ...gradedFieldsOf(subject.trace, verdict, { attempts: executed.attempts }),
    artifacts: {
      sdkName: subject.identity.sdkName,
      sdkVersion: subject.identity.sdkVersion,
      sdkArtifact: subject.identity.artifact,
      sdkRuntime: subject.identity.runtime,
      composioOrigin:
        context.mode === 'replay'
          ? 'recorded cassette on the loopback interface'
          : new URL(firstTaskConfig.environment.composioBaseUrl).origin,
      effectiveBaseUrl: subject.identity.effectiveBaseUrl,
      sessionId: subject.session.sessionId,
      userId: subject.session.userId,
      connectedAccountsBefore: String(subject.connectedAccountsBefore),
      toolSchemaDigest: toolSchemaDigest(subject.tools),
      sessionTools: subject.tools.map(tool => tool.name).join(','),
      largestToolResultBytes: String(usage.largestToolResultBytes),
      attempts: String(executed.attempts),
      ...(model !== null && { wire: providerOf(model).wire }),
      judgeModel: judge.usages.length === 0 ? 'not consulted' : (judge.model?.catalogId ?? ''),
      judgeCalls: String(judge.usages.length),
      ...(parts.spent &&
        judgeCost.amount !== null && { [JUDGE_COST_ARTIFACT]: judgeCost.amount.toFixed(6) }),
      ...parts.extraArtifacts,
    },
    dependencies: parts.dependencies,
    timing: {
      wallMs: executed.wallMs,
      firstCorrectAnswerMs:
        verdict === null ? null : firstCorrectAnswerMsOf(subject.trace, verdict),
    },
    usage: {
      modelCalls: usage.modelCalls,
      toolCalls: usage.toolCalls,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      toolOutputBytes: usage.toolOutputBytes,
    },
    // A replay spends nothing, so its cost is unknown, except where no model ran at all.
    cost: parts.spent || model === null ? subjectCost : NO_COST,
    cliExitStatus: null,
    traceRef: parts.traceRef,
    rerun: rerunCommand(variant.rowId, context.mode),
  };
};

/** How a variant that ran is judged, before any mode-specific step: block, pass or fail. */
export const outcomeOf = (
  input: SdkVariantInput,
  executed: Executed
): Pick<RowParts, 'status' | 'statusDetail' | 'blocked'> => {
  const { variant, context } = input;
  const fallback =
    variant.model === null || context.mode === 'replay'
      ? null
      : silentFallbackOf(variant.model, executed.subject.trace);

  if (fallback !== null) return { status: 'blocked', blocked: fallback };

  if (Result.isFailure(executed.graded)) {
    const message = executed.graded.failure;

    if (context.mode === 'replay') {
      return {
        status: 'failed',
        blocked: null,
        statusDetail: `the judge could not label the replayed answer: ${message}`,
      };
    }

    const failure = modelFailureIn(message);

    return {
      status: 'blocked',
      blocked:
        failure === null
          ? {
              reason: 'model-unavailable',
              detail: 'the judge returned no usable labels',
              evidence: message.slice(0, 600),
            }
          : blockFromModelFailure(failure, 'judge'),
    };
  }

  return { status: casePassed(executed.graded.success) ? 'passed' : 'failed', blocked: null };
};
