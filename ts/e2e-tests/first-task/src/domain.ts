/**
 * The vocabulary every part of the suite shares: what a subject did (a trace), and what
 * the suite concluded about it (a row). Runners produce traces, graders read them, and
 * the report reads rows. Nothing here performs I/O.
 */
import { Schema } from 'effect';

export type JsonObject = { readonly [key: string]: unknown };

/**
 * The key under which tool arguments that are not a JSON object travel, verbatim, from a wire
 * adapter to the loop. The loop answers such a call with an error result instead of executing it.
 */
export const UNPARSED_ARGUMENTS_KEY = '__unparsed_arguments__';

/** A tool as the model sees it. `inputSchema` is JSON Schema. */
export interface ToolDefinition {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: JsonObject;
}

/** A call the model issued. `id` is the provider's own tool-call ID. */
export interface ToolCall {
  readonly id: string;
  readonly name: string;
  readonly arguments: JsonObject;
}

export interface ToolResult {
  readonly callId: string;
  readonly name: string;
  /** What the model is shown: the tool's JSON response as text. */
  readonly content: string;
  readonly isError: boolean;
}

export interface TokenUsage {
  readonly inputTokens: number;
  readonly outputTokens: number;
  /** Cost the provider reported for this request, when it reports one (OpenRouter). */
  readonly reportedCost?: number;
}

export type StopReason = 'tool_use' | 'end' | 'max_tokens' | 'other';

/** One model response. */
export interface ModelTurn {
  readonly text: string;
  readonly toolCalls: ReadonlyArray<ToolCall>;
  readonly stop: StopReason;
  /** The model ID the provider echoed in this response. Compared with the advertised ID. */
  readonly observedModelId: string;
  readonly usage: TokenUsage;
}

/** Which of the two user messages an event belongs to. Turn 2 is the correction. */
export type UserTurn = 1 | 2;

export const TraceEvent = Schema.Union([
  Schema.Struct({
    type: Schema.Literal('user'),
    turn: Schema.Number,
    text: Schema.String,
  }),
  Schema.Struct({
    type: Schema.Literal('model'),
    turn: Schema.Number,
    /** Position of this model call within the user turn, from 0. */
    index: Schema.Number,
    text: Schema.String,
    toolCalls: Schema.Array(
      Schema.Struct({
        id: Schema.String,
        name: Schema.String,
        arguments: Schema.Record(Schema.String, Schema.Unknown),
      })
    ),
    stop: Schema.Literals(['tool_use', 'end', 'max_tokens', 'other']),
    observedModelId: Schema.String,
    inputTokens: Schema.Number,
    outputTokens: Schema.Number,
    reportedCost: Schema.optional(Schema.Number),
    ms: Schema.Number,
  }),
  Schema.Struct({
    type: Schema.Literal('tool'),
    turn: Schema.Number,
    callId: Schema.String,
    /** The tool the subject called: a session tool for SDK cells, `shell` for hosts. */
    name: Schema.String,
    arguments: Schema.Record(Schema.String, Schema.Unknown),
    /**
     * `executed`: the call ran and returned. `blocked`: the read-only guard refused it
     * before execution. `error`: it ran and failed, or could not be dispatched.
     */
    outcome: Schema.Literals(['executed', 'blocked', 'error']),
    /** Process exit status, for shell calls. */
    exitCode: Schema.optional(Schema.Number),
    result: Schema.String,
    resultBytes: Schema.Number,
    ms: Schema.Number,
  }),
  Schema.Struct({
    type: Schema.Literal('final'),
    turn: Schema.Number,
    /** The answer the user would read for this turn. */
    text: Schema.String,
    /** Why the turn ended: the model answered, or a limit cut it off. */
    ended: Schema.Literals([
      'answered',
      'max-model-calls',
      'max-tokens',
      'timeout',
      'budget',
      'error',
    ]),
    detail: Schema.optional(Schema.String),
  }),
]);
export type TraceEvent = typeof TraceEvent.Type;

export const Trace = Schema.Struct({
  events: Schema.Array(TraceEvent),
});
export type Trace = typeof Trace.Type;

/** One grader assertion. `evidence` quotes what decided it, short enough to read in a table. */
export const Check = Schema.Struct({
  id: Schema.String,
  passed: Schema.Boolean,
  evidence: Schema.String,
  /** Diagnostic checks give partial credit in the breakdown and never decide the verdict. */
  diagnostic: Schema.optional(Schema.Boolean),
});
export type Check = typeof Check.Type;

/** The activation funnel. `null` means the step was never reached. */
export const Funnel = Schema.Struct({
  setup: Schema.NullOr(Schema.Boolean),
  discovery: Schema.NullOr(Schema.Boolean),
  correctTool: Schema.NullOr(Schema.Boolean),
  execution: Schema.NullOr(Schema.Boolean),
  groundedAnswer: Schema.NullOr(Schema.Boolean),
});
export type Funnel = typeof Funnel.Type;

export const TurnVerdict = Schema.Struct({
  turn: Schema.Number,
  passed: Schema.Boolean,
  checks: Schema.Array(Check),
  /** What went wrong first as the turn ran: a refused or failed tool call, else the first failed check. */
  firstFailedOperation: Schema.NullOr(Schema.String),
  /** The first decisive check that failed, in the grader's check order. */
  firstFailedCheck: Schema.optional(Schema.NullOr(Schema.String)),
});
export type TurnVerdict = typeof TurnVerdict.Type;

export const BlockReason = Schema.Literals([
  'missing-credential',
  'model-not-listed',
  'model-ambiguous',
  'model-unavailable',
  'model-silent-fallback',
  'provider-timeout',
  'provider-rate-limited',
  'provider-error',
  'cell-timeout',
  'host-not-installed',
  'host-version-mismatch',
  'host-cannot-run-unattended',
  'condition-not-established',
  /** A run that would start a coding-agent host without --allow-host-cells. */
  'host-cells-not-enabled',
  /** A replay that would install a standalone CLI without --allow-cli-replay. */
  'cli-replay-not-enabled',
  'environment-unreachable',
  'tool-catalog-missing',
  'budget-exhausted',
  /** The batch's own wall clock passed, or the process was signalled, before this cell started. */
  'batch-cut-short',
  'replay-transport-unsupported',
  'replay-not-implemented',
  'replay-platform-mismatch',
  'reference-changed',
  'no-recording',
]);
export type BlockReason = typeof BlockReason.Type;

/**
 * `passed` / `failed`: the case ran and was graded. `blocked`: a named precondition kept it
 * from running. `excluded`: out of scope by rule (auth-only examples). `stale`: a recording
 * no longer matches what it was recorded from. `not-run`: planned, never started.
 */
export const RowStatus = Schema.Literals([
  'passed',
  'failed',
  'blocked',
  'excluded',
  'stale',
  'not-run',
]);
export type RowStatus = typeof RowStatus.Type;

export const Surface = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal('sdk'),
    entryPoint: Schema.Literals(['typescript', 'python-sync', 'python-async']),
  }),
  Schema.Struct({
    kind: Schema.Literal('host'),
    host: Schema.Literals(['claude', 'codex', 'agy', 'pi']),
    condition: Schema.Literals(['plugin', 'no-plugin', 'default']),
  }),
  /** A deterministic invocation with no model: the control when a host fails. */
  Schema.Struct({ kind: Schema.Literal('cli-direct') }),
  Schema.Struct({ kind: Schema.Literal('rest') }),
  Schema.Struct({ kind: Schema.Literal('example'), language: Schema.String }),
]);
export type Surface = typeof Surface.Type;

/** Whether each dependency of a run was the real service or a stand-in. */
export const Dependencies = Schema.Struct({
  model: Schema.Literals(['real', 'replayed', 'none']),
  backend: Schema.Literals(['real', 'recorded', 'fake', 'none']),
  judge: Schema.Literals(['real', 'replayed', 'none']),
});
export type Dependencies = typeof Dependencies.Type;

/**
 * One machine-readable result: case × environment × model × surface × condition × trial.
 * `rowId` is stable across batches so a matrix cell can be compared and rerun.
 */
export const Row = Schema.Struct({
  rowId: Schema.String,
  batchId: Schema.String,
  startedAt: Schema.String,
  mode: Schema.Literals(['live', 'record', 'replay']),
  repoSha: Schema.String,
  case: Schema.Struct({
    id: Schema.String,
    split: Schema.Literals(['dev', 'held-out', 'diagnostic']),
    /** Hash of the request text, initial environment and scorer revision. */
    sourceHash: Schema.String,
  }),
  environment: Schema.String,
  surface: Surface,
  model: Schema.NullOr(
    Schema.Struct({
      label: Schema.String,
      provider: Schema.String,
      requestedId: Schema.String,
      advertisedId: Schema.NullOr(Schema.String),
      observedId: Schema.NullOr(Schema.String),
    })
  ),
  trial: Schema.Number,
  status: RowStatus,
  /**
   * Why the row has its status when no check or block says so: the reasons a recording is
   * stale, the rule that excludes a row, how a replay departed from its recording.
   */
  statusDetail: Schema.optional(Schema.String),
  blocked: Schema.NullOr(
    Schema.Struct({ reason: BlockReason, detail: Schema.String, evidence: Schema.String })
  ),
  turns: Schema.Array(TurnVerdict),
  /** True when every turn passed with no failed or blocked tool call on the way. */
  firstAttempt: Schema.Boolean,
  /** True when the case passed after at least one failed tool call. */
  recovered: Schema.Boolean,
  funnel: Funnel,
  artifacts: Schema.Record(Schema.String, Schema.String),
  dependencies: Dependencies,
  timing: Schema.Struct({
    wallMs: Schema.Number,
    /** Time from the first user message to the first passing answer. */
    firstCorrectAnswerMs: Schema.NullOr(Schema.Number),
    /**
     * How `firstCorrectAnswerMs` was measured. `event-durations` (also when absent): the sum
     * of the model and tool durations in the trace. `turn-wall-clock`: from the start of the
     * first turn to the end of the first passing one, for hosts, whose events carry no
     * comparable durations.
     */
    timingBasis: Schema.optional(Schema.Literals(['event-durations', 'turn-wall-clock'])),
  }),
  usage: Schema.Struct({
    /** Null when the surface reports no count of model requests (Codex reports turns only). */
    modelCalls: Schema.NullOr(Schema.Number),
    toolCalls: Schema.Number,
    inputTokens: Schema.Number,
    outputTokens: Schema.Number,
    toolOutputBytes: Schema.Number,
  }),
  cost: Schema.Struct({
    amount: Schema.NullOr(Schema.Number),
    currency: Schema.Literal('USD'),
    /** `no-model`: the row ran without a model, so its cost is a known zero. */
    basis: Schema.Literals(['provider-reported', 'price-table', 'mixed', 'none', 'no-model']),
  }),
  cliExitStatus: Schema.NullOr(Schema.Number),
  /** Path of the sanitized trace, relative to the batch directory. */
  traceRef: Schema.NullOr(Schema.String),
  /** The command that reruns exactly this row. */
  rerun: Schema.String,
});
export type Row = typeof Row.Type;

/** `case/environment/surface/model/trial`, lower-case, safe as a file name. */
export const rowIdOf = (parts: {
  readonly caseId: string;
  readonly environment: string;
  readonly surface: Surface;
  readonly modelLabel: string | null;
  readonly trial: number;
}): string => {
  const surface =
    parts.surface.kind === 'sdk'
      ? `sdk-${parts.surface.entryPoint}`
      : parts.surface.kind === 'host'
        ? `host-${parts.surface.host}-${parts.surface.condition}`
        : parts.surface.kind === 'example'
          ? `example-${parts.surface.language}`
          : parts.surface.kind;
  return [
    parts.caseId,
    parts.environment,
    surface,
    parts.modelLabel ?? 'no-model',
    `t${parts.trial}`,
  ]
    .join('__')
    .toLowerCase()
    .replace(/[^a-z0-9_.-]+/g, '-');
};
