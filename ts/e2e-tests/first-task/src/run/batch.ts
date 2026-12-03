/**
 * The batch runner. It schedules planned cells with bounded concurrency, model-less cells
 * first, stops starting cells with a model once the batch has spent its budget, bounds each
 * cell's wall time, and writes exactly one row per planned cell: a cell that was never started
 * still gets its row.
 */
import { Cause, Effect, Exit, Option } from 'effect';
import { firstTaskConfig } from '../config';
import type { Row } from '../domain';
import type { PlannedCell } from '../plan';
import { blockedRow, JUDGE_COST_ARTIFACT, notRunRow, type RowContext } from '../rows';

export interface BatchBudget {
  readonly concurrency: number;
  /**
   * In `budget.currency`. No cell with a model starts once the rows written so far have cost
   * this much. A model-less cell costs nothing and always starts.
   */
  readonly maxBatchCost: number;
  /** A cell still running after this long is cut off and its row says so. */
  readonly cellWallTimeMs: number;
}

/** The loop bounds its own wall time; this much longer and the batch stops waiting for the cell. */
const WALL_TIME_GRACE_MS = 120_000;

/** `maxCost` lowers the batch cap for one invocation; it never raises the configured one. */
export const budgetFromConfig = (maxCost?: number): BatchBudget => ({
  concurrency: firstTaskConfig.budget.concurrency,
  maxBatchCost:
    maxCost === undefined
      ? firstTaskConfig.budget.maxBatchCost
      : Math.min(firstTaskConfig.budget.maxBatchCost, Math.max(0, maxCost)),
  cellWallTimeMs: firstTaskConfig.budget.cellWallTimeSeconds * 1000 + WALL_TIME_GRACE_MS,
});

export interface BatchParams<R, E> {
  readonly cells: ReadonlyArray<PlannedCell>;
  readonly budget: BatchBudget;
  /** The row context of a cell: batch identity plus the cell's case source hash. */
  readonly rowContext: (cell: PlannedCell) => RowContext;
  /** Runs one cell. A failure or a defect here still yields a row for the cell. */
  readonly runCell: (cell: PlannedCell) => Effect.Effect<Row, unknown, R>;
  /** Persists a row. Called once per planned cell, as each cell settles. */
  readonly sink: (row: Row) => Effect.Effect<void, E, R>;
}

export interface BatchResult {
  readonly rows: ReadonlyArray<Row>;
  /** What the rows cost, subject and judge together. */
  readonly spent: number;
  /** Row IDs that were not started because the batch budget was spent. */
  readonly unstarted: ReadonlyArray<string>;
}

/**
 * The order cells start in: model-less cells first, each group in planned order. The cheap
 * diagnostics then always run, whatever the cells with a model go on to spend.
 */
export const scheduleOrder = (cells: ReadonlyArray<PlannedCell>): ReadonlyArray<PlannedCell> => [
  ...cells.filter(cell => cell.model === null),
  ...cells.filter(cell => cell.model !== null),
];

/** What a row adds to the batch's spend: the subject's cost and the judge's. */
export const spendOf = (row: Row): number => {
  const judge = Number(row.artifacts[JUDGE_COST_ARTIFACT] ?? '0');
  return (row.cost.amount ?? 0) + (Number.isFinite(judge) ? judge : 0);
};

const money = (amount: number): string => `${firstTaskConfig.budget.currency} ${amount.toFixed(4)}`;

export const runBatch = <R, E>(params: BatchParams<R, E>): Effect.Effect<BatchResult, E, R> =>
  Effect.gen(function* () {
    const { budget } = params;
    let spent = 0;
    const unstarted: Array<string> = [];

    const settle = (cell: PlannedCell): Effect.Effect<Row, never, R> => {
      const context = params.rowContext(cell);
      // A block the plan already knows costs nothing and does not wait for budget.
      if (cell.blocked !== null) return Effect.succeed(blockedRow(cell, context, cell.blocked));
      if (cell.model !== null && spent >= budget.maxBatchCost) {
        unstarted.push(cell.rowId);
        const detail = `not started: the batch had spent ${money(spent)} of its ${money(budget.maxBatchCost)} budget`;
        return Effect.succeed({
          ...notRunRow(cell, context),
          statusDetail: detail,
          blocked: {
            reason: 'budget-exhausted',
            detail,
            evidence: `budget.maxBatchCost is ${budget.maxBatchCost}; rerun with: ${notRunRow(cell, context).rerun}`,
          },
        });
      }
      return params.runCell(cell).pipe(
        Effect.timeoutOption(budget.cellWallTimeMs),
        Effect.map(
          Option.getOrElse((): Row =>
            blockedRow(cell, context, {
              reason: 'cell-timeout',
              detail: `the cell was cut off after ${Math.round(budget.cellWallTimeMs / 1000)} s of wall time`,
              evidence: `budget.cellWallTimeSeconds is ${firstTaskConfig.budget.cellWallTimeSeconds}`,
            })
          )
        ),
        Effect.exit,
        Effect.map(exit =>
          Exit.isSuccess(exit)
            ? exit.value
            : {
                ...notRunRow(cell, context),
                statusDetail: `the runner itself failed on this cell: ${Cause.pretty(exit.cause).slice(0, 600)}`,
              }
        )
      );
    };

    const settled = yield* Effect.forEach(
      scheduleOrder(params.cells),
      cell =>
        Effect.gen(function* () {
          const row = yield* settle(cell);
          spent += spendOf(row);
          yield* params.sink(row);
          return row;
        }),
      { concurrency: Math.max(1, budget.concurrency) }
    );
    // Rows come back in planned order, whatever order the cells started in.
    const byId = new Map(settled.map(row => [row.rowId, row]));
    const rows = params.cells.flatMap(cell => {
      const row = byId.get(cell.rowId);
      return row === undefined ? [] : [row];
    });
    return { rows, spent, unstarted };
  });
