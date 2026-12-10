/**
 * Where a row stopped and what to look at next. The report's "By case" section and the
 * `run`/`eval` progress lines use these, and the README's "How to reason about a failure"
 * table says the same thing at length.
 */
import type { Row } from '../domain';
import { firstFailureOf } from '../run/defects';
import { FUNNEL_STEPS } from './metrics';

export interface Failure {
  /** The first funnel step the row missed, or null when only a case-specific check failed. */
  readonly step: string | null;
  readonly turn: number | null;
  /** The failed check or operation, or null when no turn was graded. */
  readonly check: string | null;
}

export const failureOf = (row: Row): Failure => {
  const failure = firstFailureOf(row);

  return {
    step: FUNNEL_STEPS.find(step => row.funnel[step.key] === false)?.key ?? null,
    turn: failure.turn,
    check: failure.operation === 'no-graded-turn' ? null : failure.operation,
  };
};

/** `correctTool / turn 2 / pick-search`: the failure in one short line. */
export const describeFailure = (row: Row): string => {
  const { step, turn, check } = failureOf(row);

  return [step, turn === null ? null : `turn ${turn}`, check]
    .filter(part => part !== null)
    .join(' / ');
};

const NEXT_BY_STEP = new Map<string, string>([
  ['setup', "Check Composio's install path, or the host's plugin or skill setup."],
  ['discovery', 'Check tool search, and what the session tells the model.'],
  ['correctTool', "Check search ranking, tool descriptions and the session's toolkits."],
  [
    'execution',
    'Check the tool, its arguments or auth. On a host, compare the cli-direct control to tell a CLI defect from a model failure.',
  ],
  [
    'groundedAnswer',
    "Check the model or the prompt. Read the failed check's evidence and the trace.",
  ],
]);

/** The replay runner's own reasons for failing a row whose recording it could not reproduce. */
const REPLAY_DISAGREEMENT =
  /the replay did not match its recording|the replayed verdict differs from the last live verdict/;

const replayDisagrees = (row: Row): boolean =>
  row.mode === 'replay' && REPLAY_DISAGREEMENT.test(row.statusDetail ?? '');

/** The first thing to look at for a row that did not pass, or null for a pass. */
export const nextStepOf = (row: Row): string | null => {
  switch (row.status) {
    case 'passed':
      return null;
    case 'failed': {
      if (replayDisagrees(row)) {
        return "The replay disagrees with its recording. Read the row's detail, and refresh the bundle if the recording is out of date.";
      }

      const { step, check } = failureOf(row);

      if (step !== null) return NEXT_BY_STEP.get(step) ?? null;

      return check === null
        ? "No graded check failed. Read the row's detail."
        : 'Read the case-specific check that failed and its evidence.';
    }
    case 'blocked':
      return 'Fix the precondition the reason names, then rerun the row.';
    case 'stale':
      return 'Refresh the bundle, or regrade it after a grader-only change.';
    case 'excluded':
      return 'Nothing. The plan excludes this variant on purpose.';
    case 'not-run':
      return 'Rerun the row. A runner failure is a defect in the suite.';
  }
};
