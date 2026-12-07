/**
 * The batch runner with scripted cells: it writes exactly one row per planned cell whatever a
 * cell does, never spends on a cell the plan already blocks, starts model-less cells first and
 * whatever the budget, and stops starting cells with a model once the batch budget is spent
 * without dropping the ones it did not start. It also stops starting cells when its own wall
 * clock passes or the process is signalled, and then says so in a summary a test can read.
 */
import { describe, expect, test } from 'bun:test';
import { Effect } from 'effect';
import type { Row } from '../src/domain';
import { describeCases, planMatrix, type PlannedCell } from '../src/plan';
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
import { RUN_CASES } from '../src/run/cells';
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
const cells = planMatrix(describeCases(RUN_CASES, UNRESOLVED_CONFIG).descriptors, {
  config: UNRESOLVED_CONFIG,
  filters: { case: ['migration-decision'], entryPoint: ['typescript'] },
}).cells;

const passed = (cell: PlannedCell, cost: number): Row => ({
  ...plannedRow(cell, context),
  status: 'passed',
  cost: { amount: cost, currency: 'USD', basis: 'price-table' },
});

const budget = (overrides: Partial<BatchBudget> = {}): BatchBudget => ({
  concurrency: 1,
  maxBatchCost: 100,
  maxCellCost: 0.02,
  cellWallTimeMs: 60_000,
  // Longer than any test here runs, so only a test that sets a deadline is cut short by one.
  batchWallTimeMs: 600_000,
  ...overrides,
});

const run = (
  runCell: (cell: PlannedCell) => Effect.Effect<Row, unknown>,
  overrides: Partial<BatchBudget> = {}
) => {
  const sunk: Array<Row> = [];
  const started: Array<string> = [];
  return Effect.runPromise(
    runBatch({
      cells,
      budget: budget(overrides),
      rowContext: () => context,
      runCell: cell => {
        started.push(cell.rowId);
        return runCell(cell);
      },
      sink: row => Effect.sync(() => void sunk.push(row)),
    })
  ).then(result => ({ result, sunk, started }));
};

const expectOneRowPerCell = (rows: ReadonlyArray<Row>) => {
  expect(rows.map(row => row.rowId).sort()).toEqual(cells.map(cell => cell.rowId).sort());
  expect(new Set(rows.map(row => row.rowId)).size).toBe(cells.length);
};

describe('runBatch', () => {
  test('the plan under test has runnable cells and cells the config blocks', () => {
    expect(cells.filter(cell => cell.blocked === null).length).toBeGreaterThanOrEqual(4);
    expect(cells.filter(cell => cell.blocked !== null).length).toBe(2);
  });

  test('one row per planned cell, and a cell the plan blocks is never started', async () => {
    const { result, sunk, started } = await run(cell => Effect.succeed(passed(cell, 0.01)), {
      concurrency: 4,
    });
    expectOneRowPerCell(result.rows);
    expectOneRowPerCell(sunk);
    const preassigned = cells.filter(cell => cell.blocked !== null);
    for (const cell of preassigned) {
      expect(started).not.toContain(cell.rowId);
      const row = sunk.find(each => each.rowId === cell.rowId);
      expect(row?.status).toBe('blocked');
      expect(row?.blocked?.reason).toBe(cell.blocked?.reason);
      expect(spendOf(row as Row)).toBe(0);
    }
    expect(started.length).toBe(cells.length - preassigned.length);
  });

  test('cells wait for active reservations to settle before declaring the budget exhausted', async () => {
    const { started, result } = await run(
      cell => Effect.sleep('10 millis').pipe(Effect.as(passed(cell, 1))),
      { concurrency: 4, maxBatchCost: 12, maxCellCost: 10 }
    );
    expect(started).toHaveLength(3);
    expect(result.spent).toBe(3);
  });

  test('a cell that fails, dies or never returns still gets its row', async () => {
    const runnable = cells.filter(cell => cell.blocked === null);
    const [failing, dying, hanging] = runnable;
    const { result, sunk } = await run(
      cell =>
        cell === failing
          ? Effect.fail('scripted failure')
          : cell === dying
            ? Effect.die(new Error('scripted defect'))
            : cell === hanging
              ? Effect.never
              : Effect.succeed(passed(cell, 0)),
      { concurrency: 4, cellWallTimeMs: 200 }
    );
    expectOneRowPerCell(result.rows);
    expectOneRowPerCell(sunk);
    const rowOf = (cell: PlannedCell | undefined) => sunk.find(row => row.rowId === cell?.rowId);
    expect(rowOf(failing)?.status).toBe('not-run');
    expect(rowOf(failing)?.statusDetail).toContain('scripted failure');
    expect(rowOf(dying)?.status).toBe('not-run');
    expect(rowOf(dying)?.statusDetail).toContain('scripted defect');
    expect(rowOf(hanging)?.status).toBe('blocked');
    // A cell that ran out of wall time has not run out of budget.
    expect(rowOf(hanging)?.blocked?.reason).toBe('cell-timeout');
    expect(rowOf(hanging)?.blocked?.detail).toContain('wall time');
    expect(sunk.filter(row => row.status === 'passed').length).toBe(runnable.length - 3);
  });

  test('no cell starts once the budget is spent, and the rest are written as not run', async () => {
    const runnable = cells.filter(cell => cell.blocked === null);
    const { result, sunk, started } = await run(cell => Effect.succeed(passed(cell, 0.03)), {
      maxBatchCost: 0.05,
    });
    // 0.03 and 0.03 reach the budget; the third runnable cell is the first not to start.
    expect(started).toEqual(runnable.slice(0, 2).map(cell => cell.rowId));
    expect(result.spent).toBeCloseTo(0.06, 6);
    expect(result.unstarted).toEqual(runnable.slice(2).map(cell => cell.rowId));
    expectOneRowPerCell(sunk);
    for (const cell of runnable.slice(2)) {
      const row = sunk.find(each => each.rowId === cell.rowId);
      expect(row?.status).toBe('not-run');
      expect(row?.blocked?.reason).toBe('budget-exhausted');
      expect(row?.statusDetail).toContain('not started');
      expect(row?.rerun).toContain(cell.rowId);
    }
    // Blocks the plan already knew keep their own reason; the budget does not relabel them.
    for (const cell of cells.filter(each => each.blocked !== null)) {
      expect(sunk.find(row => row.rowId === cell.rowId)?.blocked?.reason).toBe(
        cell.blocked?.reason
      );
    }
  });

  test("the judge's cost counts against the budget", async () => {
    const runnable = cells.filter(cell => cell.blocked === null);
    const { started } = await run(
      cell =>
        Effect.succeed({
          ...passed(cell, 0.01),
          artifacts: { judgeCostUsd: '0.050000' },
        }),
      { maxBatchCost: 0.05 }
    );
    expect(started).toEqual(runnable.slice(0, 1).map(cell => cell.rowId));
  });

  test('cells running side by side cannot cross the cap between them', async () => {
    const runnable = cells.filter(cell => cell.blocked === null);
    // Every cell starts together and yields before it settles, as a real one does. Each may
    // spend its 0.05 ceiling and the cap is 0.10, so only two fit: the third would start on
    // the strength of money the first two have not spent yet.
    const { result, started } = await run(
      cell => Effect.delay(Effect.succeed(passed(cell, 0.04)), '20 millis'),
      { concurrency: 4, maxBatchCost: 0.1, maxCellCost: 0.05 }
    );
    expect(started).toEqual(runnable.slice(0, 2).map(cell => cell.rowId));
    expect(result.unstarted).toEqual(runnable.slice(2).map(cell => cell.rowId));
    expect(result.spent).toBeCloseTo(0.08, 6);
  });

  test('a cell cut off by wall time is charged the ceiling it reserved, not nothing', async () => {
    const runnable = cells.filter(cell => cell.blocked === null);
    const [hanging] = runnable;
    const { result, sunk } = await run(
      cell => (cell === hanging ? Effect.never : Effect.succeed(passed(cell, 0))),
      { concurrency: 4, cellWallTimeMs: 100, maxBatchCost: 100, maxCellCost: 0.05 }
    );
    const row = sunk.find(each => each.rowId === hanging?.rowId);
    expect(row?.blocked?.reason).toBe('cell-timeout');
    // The row invents no amount; the batch charge is what keeps the money in the ledger.
    expect(row?.cost).toMatchObject({ amount: null, basis: 'none' });
    expect(row?.statusDetail).toContain('unknown');
    expect(spendOfRow(row as Row)).toEqual({ kind: 'unknown', judgeCost: 0 });
    expect(result.spent).toBeCloseTo(0.05, 6);
  });

  test('a replay batch reports nothing spent and withholds no cell for budget', async () => {
    // A replay reaches no provider: what its recorded answers report was spent when recording,
    // so its rows are a known zero and the cap never fills up with reservations.
    const runnable = cells.filter(cell => cell.blocked === null);
    const { result, started } = await run(
      cell =>
        Effect.succeed({
          ...passed(cell, 0),
          mode: 'replay' as const,
          cost: { amount: null, currency: 'USD' as const, basis: 'none' as const },
        }),
      { concurrency: 4, maxBatchCost: 0.1, maxCellCost: 0.02 }
    );
    expect(started).toEqual(runnable.map(cell => cell.rowId));
    expect(result.unstarted).toEqual([]);
    expect(result.spent).toBe(0);
    for (const cell of runnable) {
      expect(spendOfRow(result.rows.find(row => row.rowId === cell.rowId) as Row)).toEqual({
        kind: 'known',
        amount: 0,
      });
    }
  });

  test('a model row that reports no cost keeps its reservation instead of counting as free', async () => {
    // What an unmetered host row looks like: it ran with a model and reports no cost at all.
    const runnable = cells.filter(cell => cell.blocked === null);
    const [unmetered] = runnable;
    const { result, sunk } = await run(
      cell =>
        Effect.succeed(
          cell === unmetered
            ? { ...passed(cell, 0), cost: { amount: null, currency: 'USD', basis: 'none' } }
            : passed(cell, 0)
        ),
      { concurrency: 4, maxBatchCost: 100, maxCellCost: 0.05 }
    );
    const row = sunk.find(each => each.rowId === unmetered?.rowId) as Row;
    expect(spendOf(row)).toBe(0);
    expect(spendOfRow(row)).toEqual({ kind: 'unknown', judgeCost: 0 });
    expect(result.spent).toBeCloseTo(0.05, 6);
  });

  test('rows are appended one at a time, so a line is never interleaved with another', async () => {
    // A sink that takes any time at all, as writing a line to a file does. Cells settle together
    // at concurrency 4, so without a serialised sink four appends would be open at once.
    let open = 0;
    let mostOpen = 0;
    const appended: Array<string> = [];
    const result = await Effect.runPromise(
      runBatch({
        cells,
        budget: budget({ concurrency: 4 }),
        rowContext: () => context,
        runCell: cell => Effect.delay(Effect.succeed(passed(cell, 0)), '10 millis'),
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
    expectOneRowPerCell(result.rows);
    expect([...appended].sort()).toEqual(cells.map(cell => cell.rowId).sort());
  });
});

describe('model-less cells and the budget', () => {
  /** The shared task and the seeds on one entry point: cells with a model planned before free ones. */
  const mixed = planMatrix(describeCases(RUN_CASES).descriptors, {
    filters: { case: ['migration-decision', 'seed-hn-8863'], entryPoint: ['typescript'] },
  }).cells;
  const free = mixed.filter(cell => cell.model === null);
  const paid = mixed.filter(cell => cell.model !== null && cell.blocked === null);

  const runMixed = (overrides: Partial<BatchBudget>) => {
    const started: Array<string> = [];
    return Effect.runPromise(
      runBatch({
        cells: mixed,
        budget: budget(overrides),
        rowContext: () => context,
        runCell: cell => {
          started.push(cell.rowId);
          return Effect.succeed(passed(cell, cell.model === null ? 0 : 0.03));
        },
        sink: () => Effect.void,
      })
    ).then(result => ({ result, started }));
  };

  test('the plan under test puts a cell with a model before the model-less one', () => {
    expect(free.length).toBeGreaterThanOrEqual(1);
    expect(paid.length).toBeGreaterThanOrEqual(3);
    expect(mixed[0]?.model).not.toBeNull();
  });

  test('model-less cells are scheduled first, each group in planned order', () => {
    const order = scheduleOrder(mixed);
    expect(order.slice(0, free.length)).toEqual(free);
    expect(order.slice(free.length)).toEqual(mixed.filter(cell => cell.model !== null));
  });

  test('a spent budget stops cells with a model and never a model-less cell', async () => {
    const { result, started } = await runMixed({ maxBatchCost: 0.05 });
    expect(started.slice(0, free.length)).toEqual(free.map(cell => cell.rowId));
    // 0.03 and 0.03 reach the budget: two cells with a model start, the rest do not.
    expect(started.slice(free.length)).toEqual(paid.slice(0, 2).map(cell => cell.rowId));
    expect(result.unstarted).toEqual(paid.slice(2).map(cell => cell.rowId));
    for (const cell of free) {
      expect(result.rows.find(row => row.rowId === cell.rowId)?.status).toBe('passed');
    }
    // Rows come back in planned order, whatever order the cells started in.
    expect(result.rows.map(row => row.rowId)).toEqual(mixed.map(cell => cell.rowId));
  });

  test('with no budget at all, the free diagnostics still run', async () => {
    const { result, started } = await runMixed({ maxBatchCost: 0 });
    expect(started).toEqual(free.map(cell => cell.rowId));
    expect(result.unstarted).toEqual(paid.map(cell => cell.rowId));
    expect(result.spent).toBe(0);
  });

  test('--max-cost lowers the cap for one run and never raises the configured one', () => {
    const configured = firstTaskConfig.budget.maxBatchCost;
    expect(budgetFromConfig().maxBatchCost).toBe(configured);
    expect(budgetFromConfig(1.5).maxBatchCost).toBe(1.5);
    expect(budgetFromConfig(configured * 10).maxBatchCost).toBe(configured);
    expect(budgetFromConfig(-1).maxBatchCost).toBe(0);
  });

  test('the configured batch wall clock bounds the batch, not just each cell', () => {
    expect(budgetFromConfig().batchWallTimeMs).toBe(
      firstTaskConfig.budget.batchWallTimeSeconds * 1000
    );
    // One cell's bound has to fit inside the batch's, or the first cell could outlast the run
    // that was supposed to contain it.
    expect(firstTaskConfig.budget.batchWallTimeSeconds).toBeGreaterThanOrEqual(
      firstTaskConfig.budget.cellWallTimeSeconds
    );
  });
});

describe('a batch that is cut short', () => {
  const order = scheduleOrder(cells).filter(cell => cell.blocked === null);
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
    readonly runCell: (cell: PlannedCell) => Effect.Effect<Row, unknown>;
    readonly overrides?: Partial<BatchBudget>;
    readonly signals?: SignalHost;
  }) => {
    const sunk: Array<Row> = [];
    const started: Array<string> = [];
    const summaries: Array<BatchSummary> = [];
    return Effect.runPromise(
      runBatch({
        cells,
        budget: budget(options.overrides ?? {}),
        rowContext: () => context,
        runCell: cell => {
          started.push(cell.rowId);
          return options.runCell(cell);
        },
        sink: row => Effect.sync(() => void sunk.push(row)),
        report: summary => Effect.sync(() => void summaries.push(summary)),
        ...(options.signals === undefined ? {} : { signals: options.signals }),
      })
    ).then(result => ({ result, sunk, started, summaries }));
  };

  test('the deadline stops the cells it never started, writes them, and says so', async () => {
    // One cell outlasts the whole batch window, so every cell after it is never started.
    const { result, sunk, started, summaries } = await runWatched({
      runCell: cell =>
        Effect.delay(Effect.succeed(passed(cell, 0.01)), cell === first ? '80 millis' : '0 millis'),
      overrides: { concurrency: 1, maxBatchCost: 100, batchWallTimeMs: 30 },
    });
    expect(first).toBeDefined();
    expect(started).toHaveLength(1);
    expect(started[0]).toBe(first?.rowId);
    // The cell that was already running settled on its own terms: the deadline does not abandon it.
    expect(result.rows.find(row => row.rowId === first?.rowId)?.status).toBe('passed');

    expect(result.cutShort?.reason).toBe('batch-deadline');
    expect(result.cutShort?.signal).toBeNull();
    expect(result.cutShort?.unstarted).toEqual(rest.map(cell => cell.rowId));
    // Nothing is dropped: every planned cell still has a row, on disk and in the result.
    expectOneRowPerCell(result.rows);
    expectOneRowPerCell(sunk);
    for (const cell of rest) {
      const row = sunk.find(each => each.rowId === cell.rowId) as Row;
      expect(row.status).toBe('not-run');
      expect(row.blocked?.reason).toBe('batch-cut-short');
      expect(row.statusDetail).toContain('deadline');
      expect(row.rerun).toContain(cell.rowId);
    }
    // A block the plan already knew is not relabelled by the deadline.
    for (const cell of cells.filter(each => each.blocked !== null)) {
      expect(sunk.find(row => row.rowId === cell.rowId)?.blocked?.reason).toBe(
        cell.blocked?.reason
      );
    }

    // The summary says the batch was cut short, and its spend is the ledger's own.
    expect(summaries).toHaveLength(1);
    const summary = summaries[0] as BatchSummary;
    expect(summary.batchId).toBe(context.batchId);
    expect(summary.cutShort?.reason).toBe('batch-deadline');
    expect(summary.cutShort?.unstarted).toEqual(rest.map(cell => cell.rowId));
    expect(summary.cutShort?.spent).toBe(result.spent);
    expect(summary.spent.amount).toBe(result.spent);
    // The one cell that ran is the whole ledger: the unstarted cells cost nothing and reserve nothing.
    expect(result.spent).toBeCloseTo(0.01, 6);
    const printed = renderBatchSummary(summary).join('\n');
    expect(printed).toContain('cut short');
    expect(printed).toContain('deadline');
    expect(printed).toContain(`USD ${result.spent.toFixed(4)}`);
  });

  test('SIGTERM keeps the rows, prints the summary and asks for a non-zero exit', async () => {
    const watched = watchSignals();
    const { result, sunk, started, summaries } = await runWatched({
      // The process signals us while the first cell is running, as a CI step timeout would.
      runCell: cell =>
        Effect.sync(() => {
          if (cell.rowId === first?.rowId) watched.send('SIGTERM');
          return passed(cell, 0.01);
        }),
      overrides: { concurrency: 1, maxBatchCost: 100 },
      signals: watched.host,
    });

    expect(started).toHaveLength(1);
    expect(started[0]).toBe(first?.rowId);
    expect(result.cutShort?.reason).toBe('batch-signal');
    expect(result.cutShort?.signal).toBe('SIGTERM');
    expect(result.cutShort?.unstarted).toEqual(rest.map(cell => cell.rowId));
    expectOneRowPerCell(result.rows);
    expectOneRowPerCell(sunk);
    for (const cell of rest) {
      const row = sunk.find(each => each.rowId === cell.rowId) as Row;
      expect(row.status).toBe('not-run');
      expect(row.blocked?.reason).toBe('batch-cut-short');
      expect(row.statusDetail).toContain('SIGTERM');
    }
    // The batch wrote its rows and its summary, and only then asked the process to end.
    expect(summaries).toHaveLength(1);
    expect(renderBatchSummary(summaries[0] as BatchSummary).join('\n')).toContain('SIGTERM');
    expect(watched.exits).toEqual([143]);
    // The handlers belong to the batch: they are gone when its scope closes, so a later signal
    // is the process's own again and is not swallowed.
    expect(watched.installed()).toBe(0);
  });

  test('a signalled batch asks for nothing when it ran to the end', async () => {
    const watched = watchSignals();
    const { result } = await runWatched({
      runCell: cell => Effect.succeed(passed(cell, 0)),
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
