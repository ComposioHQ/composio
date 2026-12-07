/**
 * The batch runner. It schedules planned cells with bounded concurrency, model-less cells
 * first, stops starting cells with a model once the batch has spent its budget, bounds each
 * cell's wall time, bounds the batch as a whole, and writes exactly one row per planned cell:
 * a cell that was never started still gets its row.
 *
 * The budget is kept as money that has settled plus a reservation for every cell still in
 * flight, so cells running side by side cannot together cross the cap. A cell that cannot
 * report what it spent keeps its reservation: an unknown cost is never read as free.
 *
 * The batch has a wall clock of its own, and it listens for SIGTERM and SIGINT while it runs.
 * Either one stops it starting cells: the ones in flight settle, or are ended by their own
 * timeout, every cell that never started is written as `batch-cut-short`, and the summary says
 * the batch was cut short and why. That is what a CI step timeout cannot give it: the rows it
 * did write, and a summary of what it reached.
 */
import { Cause, Clock, Deferred, Effect, Exit, Option, Semaphore } from 'effect';
import { firstTaskConfig } from '../config';
import type { Row } from '../domain';
import type { PlannedCell } from '../plan';
import { countRows, type Counts } from '../report/metrics';
import { blockedRow, JUDGE_COST_ARTIFACT, notRunRow, type RowContext } from '../rows';
import { installBatchSignals, processSignals, type BatchSignal, type SignalHost } from './signals';

export interface BatchBudget {
  readonly concurrency: number;
  /**
   * In `budget.currency`. No cell with a model starts once the rows settled plus the ceilings
   * reserved for the cells in flight would pass this. A model-less cell costs nothing and
   * always starts.
   */
  readonly maxBatchCost: number;
  /** One cell's own ceiling: what a model cell reserves before it starts, and is charged if it reports nothing. */
  readonly maxCellCost: number;
  /** A cell still running after this long is cut off and its row says so. */
  readonly cellWallTimeMs: number;
  /**
   * The whole batch's wall clock: no cell starts after it, and every cell that never started is
   * written as `batch-cut-short`. The cells running when it passes are left to settle, or to be
   * ended by `cellWallTimeMs`, because money already committed is not recovered by dropping
   * their rows. See `DEFAULT_BATCH_WALL_TIME_SECONDS` for how the configured default is derived.
   */
  readonly batchWallTimeMs: number;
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
  maxCellCost: firstTaskConfig.budget.maxCellCost,
  cellWallTimeMs: firstTaskConfig.budget.cellWallTimeSeconds * 1000 + WALL_TIME_GRACE_MS,
  batchWallTimeMs: firstTaskConfig.budget.batchWallTimeSeconds * 1000,
});

export interface BatchParams<R, E> {
  readonly cells: ReadonlyArray<PlannedCell>;
  readonly budget: BatchBudget;
  /** The row context of a cell: batch identity plus the cell's case source hash. */
  readonly rowContext: (cell: PlannedCell) => RowContext;
  /** Runs one cell. A failure or a defect here still yields a row for the cell. */
  readonly runCell: (cell: PlannedCell) => Effect.Effect<Row, unknown, R>;
  /** Persists a row. Called once per planned cell, as each cell settles, one call at a time. */
  readonly sink: (row: Row) => Effect.Effect<void, E, R>;
  /** Where the process's signals come from. A test passes a host so it can drive them itself. */
  readonly signals?: SignalHost;
  /**
   * Where a cut-short summary goes. Only a batch that was cut short reports: a batch that ran to
   * the end leaves its summary to its caller, which knows about the report and the exit status.
   */
  readonly report?: (summary: BatchSummary) => Effect.Effect<void>;
}

/** Why a batch stopped before it had started every cell. */
export type BatchCutShortReason = 'batch-deadline' | 'batch-signal';

/** What a batch that stopped early tells the world, beyond the rows it wrote. */
export interface BatchCutShort {
  readonly reason: BatchCutShortReason;
  /** The signal that arrived, when `reason` is `batch-signal`; null otherwise. */
  readonly signal: BatchSignal | null;
  /** One line naming what happened, the same fact the rows that never started carry. */
  readonly detail: string;
  /** The cells the batch did not start because it was cut short. Each of them has a row. */
  readonly unstarted: ReadonlyArray<string>;
  /** What the ledger recorded before the batch stopped: the same total it reports as `spent`. */
  readonly spent: number;
}

/**
 * The figures a batch reports about itself. A batch that ran to the end leaves the summary to
 * its caller, which also knows the report file and the exit status; a batch that was cut short
 * prints this, because its caller may never get a turn.
 */
export interface BatchSummary {
  readonly batchId: string;
  readonly mode: Row['mode'];
  readonly planned: number;
  /** Rows handed to the sink. A batch that reports its own summary writes every planned row. */
  readonly written: number;
  readonly counts: Counts;
  readonly spent: { readonly amount: number; readonly currency: string };
  /** Cells the batch budget left unstarted. They are rows with `budget-exhausted`. */
  readonly unstartedForBudget: ReadonlyArray<string>;
  readonly cutShort: BatchCutShort | null;
}

export interface BatchResult {
  readonly rows: ReadonlyArray<Row>;
  /**
   * What the rows cost, subject and judge together. A cell that reported no cost counts as the
   * ceiling it reserved: money the batch may have spent is not dropped from its ledger.
   */
  readonly spent: number;
  /** Row IDs that were not started because the batch budget was spent. */
  readonly unstarted: ReadonlyArray<string>;
  /**
   * Set when the batch stopped before it started every cell: its deadline passed, or a signal
   * arrived. The cells it did not start are rows, and this is the list of them.
   */
  readonly cutShort: BatchCutShort | null;
  /** The figures above, in the shape the cut-short summary prints. */
  readonly summary: BatchSummary;
}

/**
 * The order cells start in: model-less cells first, each group in planned order. The cheap
 * diagnostics then always run, whatever the cells with a model go on to spend.
 */
export const scheduleOrder = (cells: ReadonlyArray<PlannedCell>): ReadonlyArray<PlannedCell> => [
  ...cells.filter(cell => cell.model === null),
  ...cells.filter(cell => cell.model !== null),
];

/**
 * What a row contributes to the batch's spend, and whether that number is the row's own.
 *
 * `known`: the row reports its money. A row with no model is a `known` zero (basis `no-model`);
 * a model cell that priced itself is a `known` amount. A replay row is a `known` zero: a replay
 * reaches no provider, so what its recorded answers report was spent when recording.
 * `unknown`: a row that ran with a model and reports no subject cost at all: an unmetered host,
 * a model the price table cannot price, or a cell cut off before it settled. Such a row is
 * charged the ceiling it reserved, never zero; whatever its judge did cost is still added.
 */
export type RowSpend =
  | { readonly kind: 'known'; readonly amount: number }
  | { readonly kind: 'unknown'; readonly judgeCost: number };

/** The judge's cost as the row records it, or zero when it recorded none. */
const judgeCostOfRow = (row: Row): number => {
  const judge = Number(row.artifacts[JUDGE_COST_ARTIFACT] ?? '0');
  return Number.isFinite(judge) ? judge : 0;
};

/** What a row contributes to the batch's spend: its own figure, or the fact that it has none. */
export const spendOfRow = (row: Row): RowSpend => {
  // A replay spends nothing: its answers are recorded, and the row says so by carrying no cost.
  const subject = row.mode === 'replay' ? 0 : (row.cost.amount ?? null);
  // `no-model` is the row saying it ran without a model: a known zero, not an unknown one.
  const reported = subject ?? (row.cost.basis === 'no-model' ? 0 : null);
  return reported === null
    ? { kind: 'unknown', judgeCost: judgeCostOfRow(row) }
    : { kind: 'known', amount: reported + judgeCostOfRow(row) };
};

/**
 * The money a row reports, for display. A row that reports none shows none here, which is why
 * the batch accounts with `spendOfRow` instead of this.
 */
export const spendOf = (row: Row): number => {
  const spend = spendOfRow(row);
  return spend.kind === 'known' ? spend.amount : 0;
};

const money = (amount: number): string => `${firstTaskConfig.budget.currency} ${amount.toFixed(4)}`;

/** Why the batch stopped starting cells. Read per cell, so the first one in is the one reported. */
type Stop =
  | { readonly kind: 'deadline'; readonly passedAtMs: number }
  | { readonly kind: 'signal'; readonly signal: BatchSignal };

const minutesOf = (ms: number): number => Math.max(1, Math.round(ms / 60_000));

/** The cause in one line: the rows that never started and the summary both carry it. */
const cutShortCause = (stop: Stop, budget: BatchBudget): string =>
  stop.kind === 'deadline'
    ? `the batch's ${minutesOf(budget.batchWallTimeMs)} min wall-clock deadline passed`
    : `the batch was interrupted by ${stop.signal}`;

const cutShortEvidence = (stop: Stop, budget: BatchBudget): string =>
  stop.kind === 'deadline'
    ? `budget.batchWallTimeSeconds is ${firstTaskConfig.budget.batchWallTimeSeconds}; a cell still running is ended by its own budget.cellWallTimeSeconds (${firstTaskConfig.budget.cellWallTimeSeconds})`
    : `the process received ${stop.signal} while the batch was running, and the rows it wrote are kept`;

/** A row for a planned cell the batch was cut short before starting. */
const cutShortRow = (
  cell: PlannedCell,
  context: RowContext,
  stop: Stop,
  budget: BatchBudget
): Row => {
  const detail = `not started: ${cutShortCause(stop, budget)} before this cell could start`;
  return {
    ...notRunRow(cell, context),
    statusDetail: detail,
    blocked: {
      reason: 'batch-cut-short',
      detail,
      evidence: cutShortEvidence(stop, budget),
    },
  };
};

/** The first few names of a long list, so a summary line stays one line. */
const sample = (ids: ReadonlyArray<string>, limit = 8): string =>
  ids.length <= limit
    ? ids.join(', ')
    : `${ids.slice(0, limit).join(', ')} and ${ids.length - limit} more`;

/**
 * The summary as the batch's own log prints it. The caller prints its own version of a finished
 * batch; this is what a batch that was cut short can still say before the process ends.
 */
export const renderBatchSummary = (summary: BatchSummary): ReadonlyArray<string> => {
  const counts = summary.counts;
  const statuses = [
    `${counts.passed} passed`,
    `${counts.failed} failed`,
    ...(counts.observed === 0 ? [] : [`${counts.observed} observed`]),
    `${counts.blocked} blocked`,
    `${counts.excluded} excluded`,
    `${counts.stale} stale`,
    `${counts.notRun} not run`,
  ];
  const verdict = summary.cutShort === null ? 'finished' : 'was cut short';
  const head = `batch ${summary.batchId} (${summary.mode}) ${verdict}: ${summary.planned} planned, ${summary.written} written: ${statuses.join(', ')}; spent ${money(summary.spent.amount)}`;
  const cut = summary.cutShort;
  if (cut === null) return [head];
  return [
    head,
    `cut short: ${cut.detail}`,
    cut.unstarted.length === 0
      ? 'cut short: every planned cell had already started'
      : `cut short: ${cut.unstarted.length} cell(s) were never started and are rows with reason batch-cut-short: ${sample(cut.unstarted)}`,
    `cut short: spent ${money(cut.spent)} before the batch stopped`,
    ...(summary.unstartedForBudget.length === 0
      ? []
      : [
          `${summary.unstartedForBudget.length} cell(s) were left unstarted by the batch budget: ${sample(summary.unstartedForBudget)}`,
        ]),
  ];
};

/** Prints a cut-short summary to stderr, where the batch's own log lines go. */
const reportToStderr = (summary: BatchSummary): Effect.Effect<void> =>
  Effect.forEach(renderBatchSummary(summary), line => Effect.sync(() => console.error(line)), {
    discard: true,
  });

export const runBatch = <R, E>(params: BatchParams<R, E>): Effect.Effect<BatchResult, E, R> =>
  Effect.gen(function* () {
    const { budget } = params;
    const signals = yield* installBatchSignals(params.signals ?? processSignals);
    let spent = 0;
    /** The cells the batch never started because it was cut short. */
    const cutShortIds: Array<string> = [];
    /** The stop that ended this batch, taken from the first cell that saw it. */
    const stopSeen: { current: Stop | null } = { current: null };
    /**
     * The ceiling each cell still running has reserved. Reservations are what stop cells that
     * start together from spending past the cap between them; each is released when its cell
     * settles, whatever the cell did.
     */
    const reserved = new Map<string, number>();
    let budgetChanged = yield* Deferred.make<void>();
    const inFlight = (): number =>
      [...reserved.values()].reduce((total, ceiling) => total + ceiling, 0);
    /**
     * One append at a time. `appendRow` writes a whole line with a single write in append mode,
     * and serialising the calls keeps two cells from ever writing at the same moment on top of
     * that: a row read back is a row, never half of one and half of another.
     */
    const appends = yield* Semaphore.make(1);

    const startedAtMs = yield* Clock.currentTimeMillis;
    const deadlineMs = startedAtMs + budget.batchWallTimeMs;

    /** Why no further cell may start, or null while the batch is still starting them. */
    const stopOf = (): Effect.Effect<Stop | null> =>
      Effect.gen(function* () {
        const received = yield* signals.received;
        if (Option.isSome(received)) {
          const stop: Stop = { kind: 'signal', signal: received.value };
          return stop;
        }
        const now = yield* Clock.currentTimeMillis;
        return now < deadlineMs ? null : ({ kind: 'deadline', passedAtMs: now } as const);
      });

    const settle = (cell: PlannedCell): Effect.Effect<Row, never, R> =>
      Effect.gen(function* () {
        const context = params.rowContext(cell);
        // A block the plan already knows costs nothing and does not wait for budget.
        if (cell.blocked !== null) return blockedRow(cell, context, cell.blocked);
        // Money already committed is not recovered by starting another cell once the batch has
        // stopped, and a row that never started is the honest record of what was left.
        let stop = yield* stopOf();
        const ceiling = budget.maxCellCost;
        // Wait if only the reservations held by running cells keep this one from fitting.
        while (
          stop === null &&
          cell.model !== null &&
          spent + ceiling <= budget.maxBatchCost &&
          spent + inFlight() + ceiling > budget.maxBatchCost
        ) {
          yield* Deferred.await(budgetChanged);
          stop = yield* stopOf();
        }
        if (stop !== null) {
          stopSeen.current ??= stop;
          cutShortIds.push(cell.rowId);
          return cutShortRow(cell, context, stop, budget);
        }
        if (cell.model !== null) {
          // Worst case: this cell may spend its whole ceiling. Checking that against the cells
          // already in flight is what keeps a batch at concurrency 4 from crossing the cap by three.
          if (spent + ceiling > budget.maxBatchCost) {
            const detail = `not started: the batch has spent ${money(spent)} and committed ${money(inFlight())} of its ${money(budget.maxBatchCost)} to cells still running, leaving no room for this cell's ${money(ceiling)} ceiling`;
            return {
              ...notRunRow(cell, context),
              statusDetail: detail,
              blocked: {
                reason: 'budget-exhausted',
                detail,
                evidence: `budget.maxBatchCost is ${budget.maxBatchCost} and budget.maxCellCost is ${budget.maxCellCost}; rerun with: ${notRunRow(cell, context).rerun}`,
              },
            } satisfies Row;
          }
          reserved.set(cell.rowId, ceiling);
        }
        return yield* params.runCell(cell).pipe(
          Effect.timeoutOption(budget.cellWallTimeMs),
          Effect.map(
            Option.getOrElse((): Row => {
              const timeout = `the cell was cut off after ${Math.round(budget.cellWallTimeMs / 1000)} s of wall time`;
              return {
                ...blockedRow(cell, context, {
                  reason: 'cell-timeout',
                  detail: timeout,
                  evidence: `budget.cellWallTimeSeconds is ${firstTaskConfig.budget.cellWallTimeSeconds}`,
                }),
                // A cell the batch cut off cannot say what it spent. Its row keeps that as
                // unknown (no invented amount) and the batch keeps the ceiling it reserved.
                statusDetail: `${timeout}; what it spent is unknown, so the batch charges it the ${money(budget.maxCellCost)} ceiling it reserved`,
              };
            })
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
      });

    const settled = yield* Effect.forEach(
      scheduleOrder(params.cells),
      cell =>
        Effect.gen(function* () {
          const row = yield* settle(cell);
          const nextBudgetChange = yield* Deferred.make<void>();
          const held = reserved.get(cell.rowId) ?? 0;
          reserved.delete(cell.rowId);
          const spend = spendOfRow(row);
          // A cell that reported nothing keeps its reservation: the batch may have spent it.
          spent += spend.kind === 'known' ? spend.amount : held + spend.judgeCost;
          const ready = budgetChanged;
          budgetChanged = nextBudgetChange;
          yield* Deferred.succeed(ready, undefined);
          yield* appends.withPermits(1)(params.sink(row));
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
    const unstarted = rows
      .filter(row => row.status === 'not-run' && row.blocked?.reason === 'budget-exhausted')
      .map(row => row.rowId);
    // The identity comes from the first cell's row context. A batch with no cells is never cut
    // short, so its summary is never printed.
    const identity = params.cells[0] === undefined ? null : params.rowContext(params.cells[0]);
    const stopped = stopSeen.current;
    const cutShort: BatchCutShort | null =
      stopped === null
        ? null
        : {
            reason: stopped.kind === 'deadline' ? 'batch-deadline' : 'batch-signal',
            signal: stopped.kind === 'signal' ? stopped.signal : null,
            detail: cutShortCause(stopped, budget),
            unstarted: [...cutShortIds],
            spent,
          };
    const summary: BatchSummary = {
      batchId: identity?.batchId ?? '',
      mode: identity?.mode ?? 'live',
      planned: params.cells.length,
      written: rows.length,
      counts: countRows(rows, params.cells.length),
      spent: { amount: spent, currency: firstTaskConfig.budget.currency },
      unstartedForBudget: [...unstarted],
      cutShort,
    };
    if (cutShort !== null) yield* (params.report ?? reportToStderr)(summary);
    // The summary is out, so a signal that arrived may end the process now: non-zero, and with
    // the status a shell reports for the signal rather than a success it did not earn.
    yield* signals.conclude;
    return { rows, spent, unstarted, cutShort, summary };
  }).pipe(Effect.scoped);
