/** Row fields that follow from a trace and its verdict. */
import type { CaseVerdict } from '../case';
import type { Funnel, Trace, TurnVerdict } from '../domain';
import { effectiveCalls } from './evidence';

/** A case passes when it has at least one graded turn and every turn passed. */
export const casePassed = (verdict: CaseVerdict): boolean =>
  verdict.turns.length > 0 && verdict.turns.every(turn => turn.passed);

/**
 * Calls that did not go cleanly: refused, failed, a call inside an executed batch that came
 * back unsuccessful, and a sandbox variant whose Composio helper reported an error.
 */
const troubledCalls = (trace: Trace): number =>
  effectiveCalls(trace).filter(call => call.troubled).length;

export interface RunFacts {
  /** How many times the variant was started before it produced this trace. More than one is a retry. */
  readonly attempts?: number;
}

const retried = (facts: RunFacts): boolean => (facts.attempts ?? 1) > 1;

/** Every turn passed, on the first run of the variant, and no tool call failed or was blocked on the way. */
export const firstAttemptOf = (trace: Trace, verdict: CaseVerdict, facts: RunFacts = {}): boolean =>
  casePassed(verdict) && troubledCalls(trace) === 0 && !retried(facts);

/** The case passed after at least one tool call failed or was blocked, or after a retry of the variant. */
export const recoveredOf = (trace: Trace, verdict: CaseVerdict, facts: RunFacts = {}): boolean =>
  casePassed(verdict) && (troubledCalls(trace) > 0 || retried(facts));

/** The funnel of a run that reached the subject and was never graded. */
const UNGRADED_FUNNEL: Funnel = {
  setup: true,
  discovery: null,
  correctTool: null,
  execution: null,
  groundedAnswer: null,
};

/** What grading alone decides about a row, and about the verdict a bundle keeps. */
export interface GradedFields {
  readonly turns: ReadonlyArray<TurnVerdict>;
  readonly firstAttempt: boolean;
  readonly recovered: boolean;
  readonly funnel: Funnel;
}

/**
 * The graded fields of a run, from its trace and verdict. Live variants, recordings and an
 * offline regrade all derive them here, so a regraded row is the row the runner would have
 * written. A run with no verdict has no graded turn and passed nothing.
 */
export const gradedFieldsOf = (
  trace: Trace,
  verdict: CaseVerdict | null,
  facts: RunFacts = {}
): GradedFields =>
  verdict === null
    ? { turns: [], firstAttempt: false, recovered: false, funnel: UNGRADED_FUNNEL }
    : {
        turns: [...verdict.turns],
        firstAttempt: firstAttemptOf(trace, verdict, facts),
        recovered: recoveredOf(trace, verdict, facts),
        funnel: verdict.funnel,
      };

/** What went wrong first in the first failed turn, as `turn N: operation`. */
export const firstFailedOperationOf = (verdict: CaseVerdict): string | null => {
  const failed = verdict.turns.find(turn => !turn.passed);

  return failed === undefined ? null : `turn ${failed.turn}: ${failed.firstFailedOperation}`;
};

/** The first failed decisive check across turns, as `turn N: check-id`. */
export const firstFailedCheckOf = (verdict: CaseVerdict): string | null => {
  const failed = verdict.turns.find(turn => !turn.passed);

  if (failed === undefined) return null;

  const check =
    failed.firstFailedCheck ??
    failed.checks.find(each => !each.passed && each.diagnostic !== true)?.id ??
    null;

  return `turn ${failed.turn}: ${check}`;
};

/**
 * Model and tool time from the first user message to the end of the first passing turn. The
 * trace records durations, not timestamps, so time spent between events is not included.
 */
export const firstCorrectAnswerMsOf = (trace: Trace, verdict: CaseVerdict): number | null => {
  const passing = verdict.turns.find(turn => turn.passed);

  if (passing === undefined) return null;

  let total = 0;

  for (const event of trace.events) {
    if (event.turn > passing.turn) break;

    if (event.type === 'model' || event.type === 'tool') total += event.ms;
  }

  return total;
};

export interface TraceUsage {
  readonly modelCalls: number;
  readonly toolCalls: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly toolOutputBytes: number;
  /** The largest single tool result, in bytes. */
  readonly largestToolResultBytes: number;
  /** Sum of the costs the provider reported, or `null` when it reported none. */
  readonly reportedCost: number | null;
}

export const usageOf = (trace: Trace): TraceUsage => {
  const usage = {
    modelCalls: 0,
    toolCalls: 0,
    inputTokens: 0,
    outputTokens: 0,
    toolOutputBytes: 0,
    largestToolResultBytes: 0,
  };

  let reportedCost: number | null = null;

  for (const event of trace.events) {
    if (event.type === 'model') {
      usage.modelCalls += 1;
      usage.inputTokens += event.inputTokens;
      usage.outputTokens += event.outputTokens;

      if (event.reportedCost !== undefined) reportedCost = (reportedCost ?? 0) + event.reportedCost;
    }

    if (event.type === 'tool') {
      usage.toolCalls += 1;
      usage.toolOutputBytes += event.resultBytes;
      usage.largestToolResultBytes = Math.max(usage.largestToolResultBytes, event.resultBytes);
    }
  }

  return { ...usage, reportedCost };
};
