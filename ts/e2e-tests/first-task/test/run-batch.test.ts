/**
 * The batch runner with scripted cells: it writes exactly one row per planned cell whatever a
 * cell does, never spends on a cell the plan already blocks, starts model-less cells first and
 * whatever the budget, and stops starting cells with a model once the batch budget is spent
 * without dropping the ones it did not start.
 */
import { describe, expect, test } from 'bun:test';
import { Effect } from 'effect';
import type { Row } from '../src/domain';
import { describeCases, planMatrix, type PlannedCell } from '../src/plan';
import { plannedRow, type RowContext } from '../src/rows';
import { firstTaskConfig } from '../src/config';
import {
  budgetFromConfig,
  runBatch,
  scheduleOrder,
  spendOf,
  type BatchBudget,
} from '../src/run/batch';
import { RUN_CASES } from '../src/run/cells';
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
  cellWallTimeMs: 60_000,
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
});
