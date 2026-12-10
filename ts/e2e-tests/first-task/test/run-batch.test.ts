/**
 * The batch runner with scripted variants: it writes exactly one row per planned variant whatever a
 * variant does, never spends on a variant the plan already blocks, starts model-less variants first and
 * whatever the budget, and stops starting variants with a model once the batch budget is spent
 * without dropping the ones it did not start. It also stops starting variants when its own wall
 * clock passes or the process is signalled, and then says so in a summary a test can read.
 */
import { describe, expect, test } from 'bun:test';
import { Effect } from 'effect';
import type { Row } from '../src/domain';
import { describeCases, planMatrix, type PlannedVariant } from '../src/plan';
import { plannedRow, type RowContext } from '../src/rows';
import { firstTaskConfig } from '../src/config';
import {
  budgetFromConfig,
  renderBatchSummary,
  runBatch,
  scheduleOrder,
  spendOf,
  spendOfRow,
  type BatchBudget,
  type BatchSummary,
} from '../src/run/batch';
import { RUN_CASES } from '../src/run/variants';
import { signalExitCode, type BatchSignal, type SignalHost } from '../src/run/signals';
import { UNRESOLVED_CONFIG } from './unresolved-models';

const context: RowContext = {
  batchId: 'test-batch',
  startedAt: '2026-12-03T00:00:00.000Z',
  mode: 'live',
  repoSha: 'test',
  caseSourceHash: 'test',
};

/**
 * The shared task on the TypeScript entry point: every configured model, two of them unresolved.
 * The live config resolves them all, so the plan is made from a config where two are not.
 */
const variants = planMatrix(describeCases(RUN_CASES, UNRESOLVED_CONFIG).descriptors, {
  config: UNRESOLVED_CONFIG,
  filters: { case: ['migration-decision'], entryPoint: ['typescript'] },
}).variants;

const passed = (variant: PlannedVariant, cost: number): Row => ({
  ...plannedRow(variant, context),
  status: 'passed',
  cost: { amount: cost, currency: 'USD', basis: 'price-table' },
});

const budget = (overrides: Partial<BatchBudget> = {}): BatchBudget => ({
  concurrency: 1,
  maxBatchCost: 100,
  maxVariantCost: 0.02,
  variantWallTimeMs: 60_000,
  // Longer than any test here runs, so only a test that sets a deadline is cut short by one.
  batchWallTimeMs: 600_000,
  ...overrides,
});

const run = (
  runVariant: (variant: PlannedVariant) => Effect.Effect<Row, unknown>,
  overrides: Partial<BatchBudget> = {}
) => {
  const sunk: Array<Row> = [];
  const started: Array<string> = [];

  return Effect.runPromise(
    runBatch({
      variants,
      budget: budget(overrides),
      rowContext: () => context,
      runVariant: variant => {
        started.push(variant.rowId);
        return runVariant(variant);
      },
      sink: row => Effect.sync(() => void sunk.push(row)),
    })
  ).then(result => ({ result, sunk, started }));
};

const expectOneRowPerVariant = (rows: ReadonlyArray<Row>) => {
  expect(rows.map(row => row.rowId).sort()).toEqual(variants.map(variant => variant.rowId).sort());
  expect(new Set(rows.map(row => row.rowId)).size).toBe(variants.length);
};

/** The row with this ID, failing the test when there is none. */
const rowFor = (rows: ReadonlyArray<Row>, rowId: string | undefined): Row => {
  const row = rows.find(each => each.rowId === rowId);

  if (row === undefined) throw new Error(`no row for ${String(rowId)}`);

  return row;
};

/** The one summary a batch reported, failing the test when there is none. */
const onlySummary = (summaries: ReadonlyArray<BatchSummary>): BatchSummary => {
  const [summary] = summaries;

  if (summary === undefined) throw new Error('the batch reported no summary');

  return summary;
};

describe('runBatch', () => {
  test('the plan under test has runnable variants and variants the config blocks', () => {
    expect(variants.filter(variant => variant.blocked === null).length).toBeGreaterThanOrEqual(4);
    expect(variants.filter(variant => variant.blocked !== null).length).toBe(2);
  });

  test('one row per planned variant, and a variant the plan blocks is never started', async () => {
    const { result, sunk, started } = await run(variant => Effect.succeed(passed(variant, 0.01)), {
      concurrency: 4,
    });

    expectOneRowPerVariant(result.rows);
    expectOneRowPerVariant(sunk);
    const preassigned = variants.filter(variant => variant.blocked !== null);

    for (const variant of preassigned) {
      expect(started).not.toContain(variant.rowId);
      const row = sunk.find(each => each.rowId === variant.rowId);

      expect(row?.status).toBe('blocked');
      expect(row?.blocked?.reason).toBe(variant.blocked?.reason);
      expect(spendOf(rowFor(sunk, variant.rowId))).toBe(0);
    }

    expect(started.length).toBe(variants.length - preassigned.length);
  });

  test('variants wait for active reservations to settle before declaring the budget exhausted', async () => {
    const { started, result } = await run(
      variant => Effect.sleep('10 millis').pipe(Effect.as(passed(variant, 1))),
      { concurrency: 4, maxBatchCost: 12, maxVariantCost: 10 }
    );

    expect(started).toHaveLength(3);
    expect(result.spent).toBe(3);
  });

  test('a variant that fails, dies or never returns still gets its row', async () => {
    const runnable = variants.filter(variant => variant.blocked === null);
    const [failing, dying, hanging] = runnable;

    const scripted = (variant: PlannedVariant): Effect.Effect<Row, unknown> => {
      if (variant === failing) return Effect.fail('scripted failure');

      if (variant === dying) return Effect.die(new Error('scripted defect'));

      if (variant === hanging) return Effect.never;

      return Effect.succeed(passed(variant, 0));
    };

    const { result, sunk } = await run(scripted, { concurrency: 4, variantWallTimeMs: 200 });

    expectOneRowPerVariant(result.rows);
    expectOneRowPerVariant(sunk);

    const rowOf = (variant: PlannedVariant | undefined) =>
      sunk.find(row => row.rowId === variant?.rowId);

    expect(rowOf(failing)?.status).toBe('not-run');
    expect(rowOf(failing)?.statusDetail).toContain('scripted failure');
    expect(rowOf(dying)?.status).toBe('not-run');
    expect(rowOf(dying)?.statusDetail).toContain('scripted defect');
    expect(rowOf(hanging)?.status).toBe('blocked');
    // A variant that ran out of wall time has not run out of budget.
    expect(rowOf(hanging)?.blocked?.reason).toBe('variant-timeout');
    expect(rowOf(hanging)?.blocked?.detail).toContain('wall time');
    expect(sunk.filter(row => row.status === 'passed').length).toBe(runnable.length - 3);
  });

  test('no variant starts once the budget is spent, and the rest are written as not run', async () => {
    const runnable = variants.filter(variant => variant.blocked === null);
    const { result, sunk, started } = await run(variant => Effect.succeed(passed(variant, 0.03)), {
      maxBatchCost: 0.05,
    });

    // 0.03 and 0.03 reach the budget; the third runnable variant is the first not to start.
    expect(started).toEqual(runnable.slice(0, 2).map(variant => variant.rowId));
    expect(result.spent).toBeCloseTo(0.06, 6);
    expect(result.unstarted).toEqual(runnable.slice(2).map(variant => variant.rowId));
    expectOneRowPerVariant(sunk);

    for (const variant of runnable.slice(2)) {
      const row = sunk.find(each => each.rowId === variant.rowId);

      expect(row?.status).toBe('not-run');
      expect(row?.blocked?.reason).toBe('budget-exhausted');
      expect(row?.statusDetail).toContain('not started');
      expect(row?.rerun).toContain(variant.rowId);
    }

    // Blocks the plan already knew keep their own reason; the budget does not relabel them.
    for (const variant of variants.filter(each => each.blocked !== null)) {
      expect(sunk.find(row => row.rowId === variant.rowId)?.blocked?.reason).toBe(
        variant.blocked?.reason
      );
    }
  });

  test("the judge's cost counts against the budget", async () => {
    const runnable = variants.filter(variant => variant.blocked === null);
    const { started } = await run(
      variant =>
        Effect.succeed({
          ...passed(variant, 0.01),
          artifacts: { judgeCostUsd: '0.050000' },
        }),
      { maxBatchCost: 0.05 }
    );

    expect(started).toEqual(runnable.slice(0, 1).map(variant => variant.rowId));
  });

  test('variants running side by side cannot cross the cap between them', async () => {
    const runnable = variants.filter(variant => variant.blocked === null);
    // Every variant starts together and yields before it settles, as a real one does. Each may
    // spend its 0.05 ceiling and the cap is 0.10, so only two fit: the third would start on
    // the strength of money the first two have not spent yet.
    const { result, started } = await run(
      variant => Effect.delay(Effect.succeed(passed(variant, 0.04)), '20 millis'),
      { concurrency: 4, maxBatchCost: 0.1, maxVariantCost: 0.05 }
    );

    expect(started).toEqual(runnable.slice(0, 2).map(variant => variant.rowId));
    expect(result.unstarted).toEqual(runnable.slice(2).map(variant => variant.rowId));
    expect(result.spent).toBeCloseTo(0.08, 6);
  });

  test('a variant cut off by wall time is charged the ceiling it reserved, not nothing', async () => {
    const runnable = variants.filter(variant => variant.blocked === null);
    const [hanging] = runnable;
    const { result, sunk } = await run(
      variant => (variant === hanging ? Effect.never : Effect.succeed(passed(variant, 0))),
      { concurrency: 4, variantWallTimeMs: 100, maxBatchCost: 100, maxVariantCost: 0.05 }
    );
    const row = sunk.find(each => each.rowId === hanging?.rowId);

    expect(row?.blocked?.reason).toBe('variant-timeout');
    // The row invents no amount; the batch charge is what keeps the money in the ledger.
    expect(row?.cost).toMatchObject({ amount: null, basis: 'none' });
    expect(row?.statusDetail).toContain('unknown');
    expect(spendOfRow(rowFor(sunk, hanging?.rowId))).toEqual({ kind: 'unknown', judgeCost: 0 });
    expect(result.spent).toBeCloseTo(0.05, 6);
  });

  test('a replay batch reports nothing spent and withholds no variant for budget', async () => {
    // A replay reaches no provider: what its recorded answers report was spent when recording,
    // so its rows are a known zero and the cap never fills up with reservations.
    const runnable = variants.filter(variant => variant.blocked === null);
    const { result, started } = await run(
      variant =>
        Effect.succeed({
          ...passed(variant, 0),
          mode: 'replay' as const,
          cost: { amount: null, currency: 'USD' as const, basis: 'none' as const },
        }),
      { concurrency: 4, maxBatchCost: 0.1, maxVariantCost: 0.02 }
    );

    expect(started).toEqual(runnable.map(variant => variant.rowId));
    expect(result.unstarted).toEqual([]);
    expect(result.spent).toBe(0);

    for (const variant of runnable) {
      expect(spendOfRow(rowFor(result.rows, variant.rowId))).toEqual({
        kind: 'known',
        amount: 0,
      });
    }
  });

  test('a model row that reports no cost keeps its reservation instead of counting as free', async () => {
    // What an unmetered host row looks like: it ran with a model and reports no cost at all.
    const runnable = variants.filter(variant => variant.blocked === null);
    const [unmetered] = runnable;
    const { result, sunk } = await run(
      variant =>
        Effect.succeed(
          variant === unmetered
            ? { ...passed(variant, 0), cost: { amount: null, currency: 'USD', basis: 'none' } }
            : passed(variant, 0)
        ),
      { concurrency: 4, maxBatchCost: 100, maxVariantCost: 0.05 }
    );
    const row = rowFor(sunk, unmetered?.rowId);

    expect(spendOf(row)).toBe(0);
    expect(spendOfRow(row)).toEqual({ kind: 'unknown', judgeCost: 0 });
    expect(result.spent).toBeCloseTo(0.05, 6);
  });

  test('rows are appended one at a time, so a line is never interleaved with another', async () => {
    // A sink that takes any time at all, as writing a line to a file does. Variants settle together
    // at concurrency 4, so without a serialised sink four appends would be open at once.
    let open = 0;
    let mostOpen = 0;
    const appended: Array<string> = [];
    const result = await Effect.runPromise(
      runBatch({
        variants,
        budget: budget({ concurrency: 4 }),
        rowContext: () => context,
        runVariant: variant => Effect.delay(Effect.succeed(passed(variant, 0)), '10 millis'),
        sink: row =>
          Effect.sync(() => {
            open += 1;
            mostOpen = Math.max(mostOpen, open);
            appended.push(row.rowId);
          }).pipe(
            Effect.andThen(Effect.sleep('2 millis')),
            Effect.ensuring(Effect.sync(() => void (open -= 1)))
          ),
      })
    );

    expect(mostOpen).toBe(1);
    expectOneRowPerVariant(result.rows);
    expect([...appended].sort()).toEqual(variants.map(variant => variant.rowId).sort());
  });
});

describe('model-less variants and the budget', () => {
  /** The shared task and the seeds on one entry point: variants with a model planned before free ones. */
  const mixed = planMatrix(describeCases(RUN_CASES).descriptors, {
    filters: { case: ['migration-decision', 'seed-hn-8863'], entryPoint: ['typescript'] },
  }).variants;
  const free = mixed.filter(variant => variant.model === null);
  const paid = mixed.filter(variant => variant.model !== null && variant.blocked === null);

  const runMixed = (overrides: Partial<BatchBudget>) => {
    const started: Array<string> = [];

    return Effect.runPromise(
      runBatch({
        variants: mixed,
        budget: budget(overrides),
        rowContext: () => context,
        runVariant: variant => {
          started.push(variant.rowId);
          return Effect.succeed(passed(variant, variant.model === null ? 0 : 0.03));
        },
        sink: () => Effect.void,
      })
    ).then(result => ({ result, started }));
  };

  test('the plan under test puts a variant with a model before the model-less one', () => {
    expect(free.length).toBeGreaterThanOrEqual(1);
    expect(paid.length).toBeGreaterThanOrEqual(3);
    expect(mixed[0]?.model).not.toBeNull();
  });

  test('model-less variants are scheduled first, each group in planned order', () => {
    const order = scheduleOrder(mixed);

    expect(order.slice(0, free.length)).toEqual(free);
    expect(order.slice(free.length)).toEqual(mixed.filter(variant => variant.model !== null));
  });

  test('a spent budget stops variants with a model and never a model-less variant', async () => {
    const { result, started } = await runMixed({ maxBatchCost: 0.05 });

    expect(started.slice(0, free.length)).toEqual(free.map(variant => variant.rowId));
    // 0.03 and 0.03 reach the budget: two variants with a model start, the rest do not.
    expect(started.slice(free.length)).toEqual(paid.slice(0, 2).map(variant => variant.rowId));
    expect(result.unstarted).toEqual(paid.slice(2).map(variant => variant.rowId));

    for (const variant of free) {
      expect(result.rows.find(row => row.rowId === variant.rowId)?.status).toBe('passed');
    }

    // Rows come back in planned order, whatever order the variants started in.
    expect(result.rows.map(row => row.rowId)).toEqual(mixed.map(variant => variant.rowId));
  });

  test('with no budget at all, the free diagnostics still run', async () => {
    const { result, started } = await runMixed({ maxBatchCost: 0 });

    expect(started).toEqual(free.map(variant => variant.rowId));
    expect(result.unstarted).toEqual(paid.map(variant => variant.rowId));
    expect(result.spent).toBe(0);
  });

  test('--max-cost lowers the cap for one run and never raises the configured one', () => {
    const configured = firstTaskConfig.budget.maxBatchCost;

    expect(budgetFromConfig().maxBatchCost).toBe(configured);
    expect(budgetFromConfig(1.5).maxBatchCost).toBe(1.5);
    expect(budgetFromConfig(configured * 10).maxBatchCost).toBe(configured);
    expect(budgetFromConfig(-1).maxBatchCost).toBe(0);
  });

  test('the configured batch wall clock bounds the batch, not just each variant', () => {
    expect(budgetFromConfig().batchWallTimeMs).toBe(
      firstTaskConfig.budget.batchWallTimeSeconds * 1000
    );
    // One variant's bound has to fit inside the batch's, or the first variant could outlast the run
    // that was supposed to contain it.
    expect(firstTaskConfig.budget.batchWallTimeSeconds).toBeGreaterThanOrEqual(
      firstTaskConfig.budget.variantWallTimeSeconds
    );
  });
});

describe('a batch that is cut short', () => {
  const order = scheduleOrder(variants).filter(variant => variant.blocked === null);
  const [first, ...rest] = order;

  /** A host that records what the batch installs, lets a test act as the process, and keeps the exit requests. */
  const watchSignals = () => {
    const handlers = new Map<BatchSignal, Set<() => void>>();
    const exits: Array<number> = [];
    const host: SignalHost = {
      on: (signal, handler) => {
        const installed = handlers.get(signal) ?? new Set<() => void>();

        installed.add(handler);
        handlers.set(signal, installed);
      },
      off: (signal, handler) => {
        handlers.get(signal)?.delete(handler);
      },
      exit: code => {
        exits.push(code);
      },
    };

    return {
      host,
      exits,
      /** Delivers a signal as the process would: every handler installed for it runs. */
      send: (signal: BatchSignal) => {
        for (const handler of [...(handlers.get(signal) ?? [])]) handler();
      },
      installed: () => [...handlers.values()].reduce((total, set) => total + set.size, 0),
    };
  };

  /** Runs the plan with a report the test can read, so the summary is not only on stderr. */
  const runWatched = (options: {
    readonly runVariant: (variant: PlannedVariant) => Effect.Effect<Row, unknown>;
    readonly overrides?: Partial<BatchBudget>;
    readonly signals?: SignalHost;
  }) => {
    const sunk: Array<Row> = [];
    const started: Array<string> = [];
    const summaries: Array<BatchSummary> = [];

    return Effect.runPromise(
      runBatch({
        variants,
        budget: budget(options.overrides ?? {}),
        rowContext: () => context,
        runVariant: variant => {
          started.push(variant.rowId);
          return options.runVariant(variant);
        },
        sink: row => Effect.sync(() => void sunk.push(row)),
        report: summary => Effect.sync(() => void summaries.push(summary)),
        ...(options.signals !== undefined && { signals: options.signals }),
      })
    ).then(result => ({ result, sunk, started, summaries }));
  };

  test('the deadline stops the variants it never started, writes them, and says so', async () => {
    // One variant outlasts the whole batch window, so every variant after it is never started.
    const { result, sunk, started, summaries } = await runWatched({
      runVariant: variant =>
        Effect.delay(
          Effect.succeed(passed(variant, 0.01)),
          variant === first ? '80 millis' : '0 millis'
        ),
      overrides: { concurrency: 1, maxBatchCost: 100, batchWallTimeMs: 30 },
    });

    expect(first).toBeDefined();
    expect(started).toHaveLength(1);
    expect(started[0]).toBe(first?.rowId);
    // The variant that was already running settled on its own terms: the deadline does not abandon it.
    expect(result.rows.find(row => row.rowId === first?.rowId)?.status).toBe('passed');

    expect(result.cutShort?.reason).toBe('batch-deadline');
    expect(result.cutShort?.signal).toBeNull();
    expect(result.cutShort?.unstarted).toEqual(rest.map(variant => variant.rowId));
    // Nothing is dropped: every planned variant still has a row, on disk and in the result.
    expectOneRowPerVariant(result.rows);
    expectOneRowPerVariant(sunk);

    for (const variant of rest) {
      const row = rowFor(sunk, variant.rowId);

      expect(row.status).toBe('not-run');
      expect(row.blocked?.reason).toBe('batch-cut-short');
      expect(row.statusDetail).toContain('deadline');
      expect(row.rerun).toContain(variant.rowId);
    }

    // A block the plan already knew is not relabelled by the deadline.
    for (const variant of variants.filter(each => each.blocked !== null)) {
      expect(sunk.find(row => row.rowId === variant.rowId)?.blocked?.reason).toBe(
        variant.blocked?.reason
      );
    }

    // The summary says the batch was cut short, and its spend is the ledger's own.
    expect(summaries).toHaveLength(1);
    const summary = onlySummary(summaries);

    expect(summary.batchId).toBe(context.batchId);
    expect(summary.cutShort?.reason).toBe('batch-deadline');
    expect(summary.cutShort?.unstarted).toEqual(rest.map(variant => variant.rowId));
    expect(summary.cutShort?.spent).toBe(result.spent);
    expect(summary.spent.amount).toBe(result.spent);
    // The one variant that ran is the whole ledger: the unstarted variants cost nothing and reserve nothing.
    expect(result.spent).toBeCloseTo(0.01, 6);
    const printed = renderBatchSummary(summary).join('\n');

    expect(printed).toContain('cut short');
    expect(printed).toContain('deadline');
    expect(printed).toContain(`USD ${result.spent.toFixed(4)}`);
  });

  test('SIGTERM keeps the rows, prints the summary and asks for a non-zero exit', async () => {
    const watched = watchSignals();
    const { result, sunk, started, summaries } = await runWatched({
      // The process signals us while the first variant is running, as a CI step timeout would.
      runVariant: variant =>
        Effect.sync(() => {
          if (variant.rowId === first?.rowId) watched.send('SIGTERM');

          return passed(variant, 0.01);
        }),
      overrides: { concurrency: 1, maxBatchCost: 100 },
      signals: watched.host,
    });

    expect(started).toHaveLength(1);
    expect(started[0]).toBe(first?.rowId);
    expect(result.cutShort?.reason).toBe('batch-signal');
    expect(result.cutShort?.signal).toBe('SIGTERM');
    expect(result.cutShort?.unstarted).toEqual(rest.map(variant => variant.rowId));
    expectOneRowPerVariant(result.rows);
    expectOneRowPerVariant(sunk);

    for (const variant of rest) {
      const row = rowFor(sunk, variant.rowId);

      expect(row.status).toBe('not-run');
      expect(row.blocked?.reason).toBe('batch-cut-short');
      expect(row.statusDetail).toContain('SIGTERM');
    }

    // The batch wrote its rows and its summary, and only then asked the process to end.
    expect(summaries).toHaveLength(1);
    expect(renderBatchSummary(onlySummary(summaries)).join('\n')).toContain('SIGTERM');
    expect(watched.exits).toEqual([143]);
    // The handlers belong to the batch: they are gone when its scope closes, so a later signal
    // is the process's own again and is not swallowed.
    expect(watched.installed()).toBe(0);
  });

  test('a signalled batch asks for nothing when it ran to the end', async () => {
    const watched = watchSignals();
    const { result } = await runWatched({
      runVariant: variant => Effect.succeed(passed(variant, 0)),
      overrides: { concurrency: 4, maxBatchCost: 100 },
      signals: watched.host,
    });

    expect(result.cutShort).toBeNull();
    expect(watched.exits).toEqual([]);
    expect(watched.installed()).toBe(0);
  });

  test('a signal ends the process with the status a shell reports for it', () => {
    expect(signalExitCode('SIGTERM')).toBe(143);
    expect(signalExitCode('SIGINT')).toBe(130);
  });
});
