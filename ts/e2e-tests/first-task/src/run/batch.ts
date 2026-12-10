/**
 * The batch runner. It schedules planned variants with bounded concurrency, model-less variants
 * first, stops starting variants with a model once the batch has spent its budget, bounds each
 * variant's wall time, bounds the batch as a whole, and writes exactly one row per planned variant:
 * a variant that was never started still gets its row.
 *
 * The budget is kept as money that has settled plus a reservation for every variant still in
 * flight, so variants running side by side cannot together cross the cap. A variant that cannot
 * report what it spent keeps its reservation: an unknown cost is never read as free.
 *
 * The batch has a wall clock of its own, and it listens for SIGTERM and SIGINT while it runs.
 * Either one stops it starting variants: the ones in flight settle, or are ended by their own
 * timeout, every variant that never started is written as `batch-cut-short`, and the summary says
 * the batch was cut short and why. That is what a CI step timeout cannot give it: the rows it
 * did write, and a summary of what it reached.
 */
import { Cause, Clock, Deferred, Effect, Exit, Option, Semaphore } from 'effect';
import { firstTaskConfig } from '../config';
import type { Row } from '../domain';
import type { PlannedVariant } from '../plan';
import { countRows, type Counts } from '../report/metrics';
import { blockedRow, JUDGE_COST_ARTIFACT, notRunRow, type RowContext } from '../rows';
import { installBatchSignals, processSignals, type BatchSignal, type SignalHost } from './signals';

export interface BatchBudget {
  readonly concurrency: number;
  /**
   * In `budget.currency`. No variant with a model starts once the rows settled plus the ceilings
   * reserved for the variants in flight would pass this. A model-less variant costs nothing and
   * always starts.
   */
  readonly maxBatchCost: number;
  /** One variant's own ceiling: what a model variant reserves before it starts, and is charged if it reports nothing. */
  readonly maxVariantCost: number;
  /** A variant still running after this long is cut off and its row says so. */
  readonly variantWallTimeMs: number;
  /**
   * The whole batch's wall clock: no variant starts after it, and every variant that never started is
   * written as `batch-cut-short`. The variants running when it passes are left to settle, or to be
   * ended by `variantWallTimeMs`, because money already committed is not recovered by dropping
   * their rows. See `DEFAULT_BATCH_WALL_TIME_SECONDS` for how the configured default is derived.
   */
  readonly batchWallTimeMs: number;
}

/** The loop bounds its own wall time; this much longer and the batch stops waiting for the variant. */
const WALL_TIME_GRACE_MS = 120_000;

/** `maxCost` lowers the batch cap for one invocation; it never raises the configured one. */
export const budgetFromConfig = (maxCost?: number): BatchBudget => ({
  concurrency: firstTaskConfig.budget.concurrency,
  maxBatchCost:
    maxCost === undefined
      ? firstTaskConfig.budget.maxBatchCost
      : Math.min(firstTaskConfig.budget.maxBatchCost, Math.max(0, maxCost)),
  maxVariantCost: firstTaskConfig.budget.maxVariantCost,
  variantWallTimeMs: firstTaskConfig.budget.variantWallTimeSeconds * 1000 + WALL_TIME_GRACE_MS,
  batchWallTimeMs: firstTaskConfig.budget.batchWallTimeSeconds * 1000,
});

export interface BatchParams<R, E> {
  readonly variants: ReadonlyArray<PlannedVariant>;
  readonly budget: BatchBudget;
  /** The row context of a variant: batch identity plus the variant's case source hash. */
  readonly rowContext: (variant: PlannedVariant) => RowContext;
  /** Runs one variant. A failure or a defect here still yields a row for the variant. */
  readonly runVariant: (variant: PlannedVariant) => Effect.Effect<Row, unknown, R>;
  /** Persists a row. Called once per planned variant, as each variant settles, one call at a time. */
  readonly sink: (row: Row) => Effect.Effect<void, E, R>;
  /** Where the process's signals come from. A test passes a host so it can drive them itself. */
  readonly signals?: SignalHost;
  /**
   * Where a cut-short summary goes. Only a batch that was cut short reports: a batch that ran to
   * the end leaves its summary to its caller, which knows about the report and the exit status.
   */
  readonly report?: (summary: BatchSummary) => Effect.Effect<void>;
}

/** Why a batch stopped before it had started every variant. */
export type BatchCutShortReason = 'batch-deadline' | 'batch-signal';

/** What a batch that stopped early tells the world, beyond the rows it wrote. */
export interface BatchCutShort {
  readonly reason: BatchCutShortReason;
  /** The signal that arrived, when `reason` is `batch-signal`; null otherwise. */
  readonly signal: BatchSignal | null;
  /** One line naming what happened, the same fact the rows that never started carry. */
  readonly detail: string;
  /** The variants the batch did not start because it was cut short. Each of them has a row. */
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
  /** Variants the batch budget left unstarted. They are rows with `budget-exhausted`. */
  readonly unstartedForBudget: ReadonlyArray<string>;
  readonly cutShort: BatchCutShort | null;
}

export interface BatchResult {
  readonly rows: ReadonlyArray<Row>;
  /**
   * What the rows cost, subject and judge together. A variant that reported no cost counts as the
   * ceiling it reserved: money the batch may have spent is not dropped from its ledger.
   */
  readonly spent: number;
  /** Row IDs that were not started because the batch budget was spent. */
  readonly unstarted: ReadonlyArray<string>;
  /**
   * Set when the batch stopped before it started every variant: its deadline passed, or a signal
   * arrived. The variants it did not start are rows, and this is the list of them.
   */
  readonly cutShort: BatchCutShort | null;
  /** The figures above, in the shape the cut-short summary prints. */
  readonly summary: BatchSummary;
}

/**
 * The order variants start in: model-less variants first, each group in planned order. The cheap
 * diagnostics then always run, whatever the variants with a model go on to spend.
 */
export const scheduleOrder = (
  variants: ReadonlyArray<PlannedVariant>
): ReadonlyArray<PlannedVariant> => [
  ...variants.filter(variant => variant.model === null),
  ...variants.filter(variant => variant.model !== null),
];

/**
 * What a row contributes to the batch's spend, and whether that number is the row's own.
 *
 * `known`: the row reports its money. A row with no model is a `known` zero (basis `no-model`);
 * a model variant that priced itself is a `known` amount. A replay row is a `known` zero: a replay
 * reaches no provider, so what its recorded answers report was spent when recording.
 * `unknown`: a row that ran with a model and reports no subject cost at all: an unmetered host,
 * a model the price table cannot price, or a variant cut off before it settled. Such a row is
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

/** Why the batch stopped starting variants. Read per variant, so the first one in is the one reported. */
type Stop =
  | { readonly kind: 'deadline'; readonly passedAtMs: number }
  | { readonly kind: 'signal'; readonly signal: BatchSignal };

/** The stop that ended a batch, filled in by the first variant that sees one. */
interface StopSeen {
  current: Stop | null;
}

const minutesOf = (ms: number): number => Math.max(1, Math.round(ms / 60_000));

/** The cause in one line: the rows that never started and the summary both carry it. */
const cutShortCause = (stop: Stop, budget: BatchBudget): string =>
  stop.kind === 'deadline'
    ? `the batch's ${minutesOf(budget.batchWallTimeMs)} min wall-clock deadline passed`
    : `the batch was interrupted by ${stop.signal}`;

const cutShortEvidence = (stop: Stop, budget: BatchBudget): string =>
  stop.kind === 'deadline'
    ? `budget.batchWallTimeSeconds is ${firstTaskConfig.budget.batchWallTimeSeconds}; a variant still running is ended by its own budget.variantWallTimeSeconds (${firstTaskConfig.budget.variantWallTimeSeconds})`
    : `the process received ${stop.signal} while the batch was running, and the rows it wrote are kept`;

/** A row for a planned variant the batch was cut short before starting. */
const cutShortRow = (
  variant: PlannedVariant,
  context: RowContext,
  stop: Stop,
  budget: BatchBudget
): Row => {
  const detail = `not started: ${cutShortCause(stop, budget)} before this variant could start`;

  return {
    ...notRunRow(variant, context),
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
      ? 'cut short: every planned variant had already started'
      : `cut short: ${cut.unstarted.length} variant(s) were never started and are rows with reason batch-cut-short: ${sample(cut.unstarted)}`,
    `cut short: spent ${money(cut.spent)} before the batch stopped`,
    ...(summary.unstartedForBudget.length === 0
      ? []
      : [
          `${summary.unstartedForBudget.length} variant(s) were left unstarted by the batch budget: ${sample(summary.unstartedForBudget)}`,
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
    /** The variants the batch never started because it was cut short. */
    const cutShortIds: Array<string> = [];
    /** The stop that ended this batch, taken from the first variant that saw it. */
    const stopSeen: StopSeen = { current: null };
    /**
     * The ceiling each variant still running has reserved. Reservations are what stop variants that
     * start together from spending past the cap between them; each is released when its variant
     * settles, whatever the variant did.
     */
    const reserved = new Map<string, number>();

    let budgetChanged = yield* Deferred.make<void>();

    const inFlight = (): number =>
      [...reserved.values()].reduce((total, ceiling) => total + ceiling, 0);

    /**
     * One append at a time. `appendRow` writes a whole line with a single write in append mode,
     * and serialising the calls keeps two variants from ever writing at the same moment on top of
     * that: a row read back is a row, never half of one and half of another.
     */
    const appends = yield* Semaphore.make(1);
    const startedAtMs = yield* Clock.currentTimeMillis;
    const deadlineMs = startedAtMs + budget.batchWallTimeMs;

    /** Why no further variant may start, or null while the batch is still starting them. */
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

    const settle = (variant: PlannedVariant): Effect.Effect<Row, never, R> =>
      Effect.gen(function* () {
        const context = params.rowContext(variant);

        // A block the plan already knows costs nothing and does not wait for budget.
        if (variant.blocked !== null) return blockedRow(variant, context, variant.blocked);

        // Money already committed is not recovered by starting another variant once the batch has
        // stopped, and a row that never started is the honest record of what was left.
        let stop = yield* stopOf();
        const ceiling = budget.maxVariantCost;

        // Wait if only the reservations held by running variants keep this one from fitting.
        while (
          stop === null &&
          variant.model !== null &&
          spent + ceiling <= budget.maxBatchCost &&
          spent + inFlight() + ceiling > budget.maxBatchCost
        ) {
          yield* Deferred.await(budgetChanged);
          stop = yield* stopOf();
        }

        if (stop !== null) {
          stopSeen.current ??= stop;
          cutShortIds.push(variant.rowId);
          return cutShortRow(variant, context, stop, budget);
        }

        if (variant.model !== null) {
          // Worst case: this variant may spend its whole ceiling. Checking that against the variants
          // already in flight is what keeps a batch at concurrency 4 from crossing the cap by three.
          if (spent + ceiling > budget.maxBatchCost) {
            const detail = `not started: the batch has spent ${money(spent)} and committed ${money(inFlight())} of its ${money(budget.maxBatchCost)} to variants still running, leaving no room for this variant's ${money(ceiling)} ceiling`;

            return {
              ...notRunRow(variant, context),
              statusDetail: detail,
              blocked: {
                reason: 'budget-exhausted',
                detail,
                evidence: `budget.maxBatchCost is ${budget.maxBatchCost} and budget.maxVariantCost is ${budget.maxVariantCost}; rerun with: ${notRunRow(variant, context).rerun}`,
              },
            } satisfies Row;
          }

          reserved.set(variant.rowId, ceiling);
        }

        return yield* params.runVariant(variant).pipe(
          Effect.timeoutOption(budget.variantWallTimeMs),
          Effect.map(
            Option.getOrElse((): Row => {
              const timeout = `the variant was cut off after ${Math.round(budget.variantWallTimeMs / 1000)} s of wall time`;

              return {
                ...blockedRow(variant, context, {
                  reason: 'variant-timeout',
                  detail: timeout,
                  evidence: `budget.variantWallTimeSeconds is ${firstTaskConfig.budget.variantWallTimeSeconds}`,
                }),
                // A variant the batch cut off cannot say what it spent. Its row keeps that as
                // unknown (no invented amount) and the batch keeps the ceiling it reserved.
                statusDetail: `${timeout}; what it spent is unknown, so the batch charges it the ${money(budget.maxVariantCost)} ceiling it reserved`,
              };
            })
          ),
          Effect.exit,
          Effect.map(exit =>
            Exit.isSuccess(exit)
              ? exit.value
              : {
                  ...notRunRow(variant, context),
                  statusDetail: `the runner itself failed on this variant: ${Cause.pretty(exit.cause).slice(0, 600)}`,
                }
          )
        );
      });

    const settled = yield* Effect.forEach(
      scheduleOrder(params.variants),
      variant =>
        Effect.gen(function* () {
          const row = yield* settle(variant);
          const nextBudgetChange = yield* Deferred.make<void>();
          const held = reserved.get(variant.rowId) ?? 0;

          reserved.delete(variant.rowId);
          const spend = spendOfRow(row);

          // A variant that reported nothing keeps its reservation: the batch may have spent it.
          spent += spend.kind === 'known' ? spend.amount : held + spend.judgeCost;
          const ready = budgetChanged;

          budgetChanged = nextBudgetChange;
          yield* Deferred.succeed(ready, undefined);
          yield* appends.withPermits(1)(params.sink(row));
          return row;
        }),
      { concurrency: Math.max(1, budget.concurrency) }
    );
    // Rows come back in planned order, whatever order the variants started in.
    const byId = new Map(settled.map(row => [row.rowId, row]));
    const rows = params.variants.flatMap(variant => {
      const row = byId.get(variant.rowId);

      return row === undefined ? [] : [row];
    });
    const unstarted = rows
      .filter(row => row.status === 'not-run' && row.blocked?.reason === 'budget-exhausted')
      .map(row => row.rowId);
    // The identity comes from the first variant's row context. A batch with no variants is never cut
    // short, so its summary is never printed.
    const identity =
      params.variants[0] === undefined ? null : params.rowContext(params.variants[0]);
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
      planned: params.variants.length,
      written: rows.length,
      counts: countRows(rows, params.variants.length),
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
