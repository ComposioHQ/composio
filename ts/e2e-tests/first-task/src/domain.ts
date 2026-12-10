/** The product matrix's measurements and row identity. */
import { Schema } from 'effect';

export * from './core/trace';

/** Which of the two user messages an event belongs to. Turn 2 is the correction. */
export type UserTurn = 1 | 2;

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
  'variant-timeout',
  'host-not-installed',
  'host-version-mismatch',
  'host-cannot-run-unattended',
  'condition-not-established',
  /** A run that would start a coding-agent host without --allow-host-variants. */
  'host-variants-not-enabled',
  /** A replay that would install a standalone CLI without --allow-cli-replay. */
  'cli-replay-not-enabled',
  'environment-unreachable',
  'sdk-runtime-error',
  'tool-catalog-missing',
  'budget-exhausted',
  /** The batch's own wall clock passed, or the process was signalled, before this variant started. */
  'batch-cut-short',
  'replay-transport-unsupported',
  'replay-not-implemented',
  'replay-platform-mismatch',
  'reference-changed',
  'fixture-drift',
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
    host: Schema.Literals(['claude', 'codex', 'agy', 'pi', 'opencode']),
    condition: Schema.Literals(['plugin', 'no-plugin', 'skills', 'no-skills']),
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
 * `rowId` is stable across batches so a matrix variant can be compared and rerun.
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
