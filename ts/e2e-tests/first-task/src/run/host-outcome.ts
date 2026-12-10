/**
 * What a host run's outcome means for its row, apart from grading: the failed row of a broken
 * published setup, the blocked row of a condition the session did not establish, and the time
 * a host took, which only the wall clock of its turns can say.
 */
import type { CaseVerdict } from '../case';
import type { Row } from '../domain';
import { clip } from '../graders/text';
import type { HostBlock } from '../hosts/blocked';
import type { ConditionState } from '../hosts/condition';
import { publishedInstallCommand } from '../hosts/home';
import type { BlockInfo, PlannedVariant } from '../plan';
import { notRunRow, type RowContext } from '../rows';
import type { HostRun } from '../services';

/** How much of a block's evidence a row quotes, in characters. */
const EVIDENCE_LIMIT = 600;

/** What a row says where the host exposes no figure: never a zero. */
export const NOT_REPORTED = 'not reported by host';

/** The check and first-failed-operation ID of a published-setup step. */
export const setupOperationOf = (step: string): string => `setup:${step}`;

/**
 * The row of a variant whose published Composio setup failed: installer, installed CLI, or plugin
 * setup. The variant ran as far as a first-time user would get, so it is a failure at the funnel's
 * first step, not a blocked row.
 */
export const setupFailedRow = (params: {
  readonly variant: PlannedVariant;
  readonly rowContext: RowContext;
  readonly block: HostBlock;
  readonly message: string;
  readonly wallMs: number;
}): Row => {
  const { variant, block } = params;
  const step = block.step ?? 'setup';
  const operation = setupOperationOf(step);
  const condition = variant.surface.kind === 'host' ? variant.surface.condition : 'no-plugin';

  return {
    ...notRunRow(variant, params.rowContext),
    status: 'failed',
    statusDetail: clip(params.message, 300),
    turns: [
      {
        turn: 1,
        passed: false,
        checks: [
          {
            id: operation,
            passed: false,
            evidence: clip(
              [block.observed, block.evidence]
                .filter(part => part !== undefined && part !== '')
                .join(' | '),
              EVIDENCE_LIMIT
            ),
          },
        ],
        firstFailedOperation: operation,
      },
    ],
    funnel: {
      setup: false,
      discovery: null,
      correctTool: null,
      execution: null,
      groundedAnswer: null,
    },
    artifacts: {
      host: block.host,
      condition,
      setupStep: step,
      cliInstallCommand: publishedInstallCommand(condition),
    },
    timing: { wallMs: params.wallMs, firstCorrectAnswerMs: null },
  };
};

/** The block of a run whose session did not establish the condition the variant stands for. */
export const conditionBlockOf = (state: ConditionState): BlockInfo | null =>
  state.established
    ? null
    : {
        reason: 'condition-not-established',
        detail: state.detail,
        evidence: clip(state.evidence, EVIDENCE_LIMIT),
      };

/**
 * Wall-clock time from the start of the first turn to the end of the first passing turn. Null
 * when no turn passed, or when the run carries no timing for the turns involved: an unmeasured
 * time is never reported as zero.
 */
export const firstCorrectAnswerWallMs = (
  turnTimings: HostRun['turnTimings'],
  verdict: CaseVerdict
): number | null => {
  const passing = verdict.turns.find(turn => turn.passed);

  if (passing === undefined || turnTimings === undefined) return null;

  const first = turnTimings.find(timing => timing.turn === 1);
  const last = turnTimings.find(timing => timing.turn === passing.turn);

  return first === undefined || last === undefined ? null : last.endedAtMs - first.startedAtMs;
};
