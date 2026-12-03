/**
 * The numbers the report prints, computed from rows alone. Nothing here formats text.
 */
import type { Funnel, Row } from '../domain';
import { journeyRankOf, observationCaseIds, surfaceKey } from '../plan';
import { JUDGE_COST_ARTIFACT } from '../rows';
import type { FirstTaskConfig } from '../config';

/**
 * What the report says a row is: its status, except that a row of an observation-only case
 * that ran is `observed`. Its turn verdicts are shown, and it counts as neither a pass nor a
 * failure.
 */
export type Outcome = Row['status'] | 'observed';

export const outcomeOf = (
  row: Row,
  observation: ReadonlySet<string> = observationCaseIds()
): Outcome =>
  (row.status === 'passed' || row.status === 'failed') && observation.has(row.case.id)
    ? 'observed'
    : row.status;

export interface Counts {
  readonly planned: number;
  /** Graded rows: passed + failed. Observed rows ran too, and are counted apart. */
  readonly executed: number;
  readonly passed: number;
  readonly failed: number;
  /** Rows of observation-only cases that ran. */
  readonly observed: number;
  readonly excluded: number;
  readonly blocked: number;
  readonly stale: number;
  readonly notRun: number;
}

export const countRows = (
  rows: ReadonlyArray<Row>,
  planned: number = rows.length,
  observation: ReadonlySet<string> = observationCaseIds()
): Counts => {
  const of = (outcome: Outcome) =>
    rows.filter(row => outcomeOf(row, observation) === outcome).length;
  const passed = of('passed');
  const failed = of('failed');
  return {
    planned,
    executed: passed + failed,
    passed,
    failed,
    observed: of('observed'),
    excluded: of('excluded'),
    blocked: of('blocked'),
    stale: of('stale'),
    notRun: of('not-run'),
  };
};

/**
 * Why the counts do not add up, if they do not. Every planned row has exactly one outcome,
 * so planned = passed + failed + observed + excluded + blocked + stale + not-run, and with a
 * plan to compare against, the rows are exactly the planned ones.
 */
export const reconciliationProblems = (
  rows: ReadonlyArray<Row>,
  plannedRowIds?: ReadonlyArray<string>,
  observation: ReadonlySet<string> = observationCaseIds()
): ReadonlyArray<string> => {
  const problems: Array<string> = [];
  const counts = countRows(rows, plannedRowIds?.length ?? rows.length, observation);
  const sum =
    counts.passed +
    counts.failed +
    counts.observed +
    counts.excluded +
    counts.blocked +
    counts.stale +
    counts.notRun;
  if (sum !== counts.planned) {
    problems.push('planned is ' + counts.planned + ' and the statuses sum to ' + sum);
  }
  if (counts.executed !== counts.passed + counts.failed) {
    problems.push('executed is ' + counts.executed + ' and passed + failed is not');
  }
  const seen = new Set<string>();
  for (const row of rows) {
    if (seen.has(row.rowId)) problems.push('row ' + row.rowId + ' appears more than once');
    seen.add(row.rowId);
  }
  if (plannedRowIds !== undefined) {
    const planned = new Set(plannedRowIds);
    for (const rowId of plannedRowIds) {
      if (!seen.has(rowId)) problems.push('planned row ' + rowId + ' has no row');
    }
    for (const rowId of seen) {
      if (!planned.has(rowId)) problems.push('row ' + rowId + ' is not in the plan');
    }
  }
  return problems;
};

const choose = (n: number, k: number): number => {
  if (k < 0 || k > n) return 0;
  let result = 1;
  for (let i = 1; i <= k; i += 1) result = (result * (n - k + i)) / i;
  return result;
};

const assertCounts = (n: number, c: number, k: number): void => {
  if (!Number.isInteger(n) || !Number.isInteger(c) || !Number.isInteger(k)) {
    throw new RangeError('counts must be integers (n=' + n + ', c=' + c + ', k=' + k + ')');
  }
  if (c < 0 || c > n || k < 1 || k > n) {
    throw new RangeError(
      'need 0 <= c <= n and 1 <= k <= n (n=' + n + ', c=' + c + ', k=' + k + ')'
    );
  }
};

/**
 * pass@k: the chance that at least one of k trials passes, estimated without bias from c
 * passes in n trials. It answers "can it do this at all" and rises with k.
 */
export const passAtK = (n: number, c: number, k: number): number => {
  assertCounts(n, c, k);
  return 1 - choose(n - c, k) / choose(n, k);
};

/**
 * pass^k: the chance that all of k trials pass. It answers "can a user rely on it" and
 * falls with k.
 */
export const passHatK = (n: number, c: number, k: number): number => {
  assertCounts(n, c, k);
  return choose(c, k) / choose(n, k);
};

/** The 95% Wilson score interval for c passes in n trials. */
export const wilson = (c: number, n: number): { low: number; high: number } => {
  if (n === 0) return { low: 0, high: 1 };
  const z = 1.96;
  const p = c / n;
  const denominator = 1 + (z * z) / n;
  const centre = (p + (z * z) / (2 * n)) / denominator;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denominator;
  return { low: Math.max(0, centre - half), high: Math.min(1, centre + half) };
};

export const median = (values: ReadonlyArray<number>): number | null => {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle] ?? 0;
  return sorted.length % 2 === 1 ? upper : ((sorted[middle - 1] ?? 0) + upper) / 2;
};

/** A graded row: it ran and its verdict counts. An observed row ran and its verdict does not. */
const gradedWith =
  (observation: ReadonlySet<string>) =>
  (row: Row): boolean => {
    const outcome = outcomeOf(row, observation);
    return outcome === 'passed' || outcome === 'failed';
  };

/** What the judge cost for a row. It is kept apart from the subject's cost in `row.cost`. */
export const judgeCostOf = (row: Row): number => {
  const judge = Number(row.artifacts[JUDGE_COST_ARTIFACT] ?? '0');
  return Number.isFinite(judge) ? judge : 0;
};

/**
 * What the subject cost, or null when that is unknown. A row with no model that made no model
 * call cost nothing, whatever basis an older row recorded.
 */
export const subjectCostOf = (row: Row): number | null =>
  row.cost.amount ?? (row.model === null && row.usage.modelCalls === 0 ? 0 : null);

/** Everything known to have been spent on a row: subject and judge. */
export const spendOf = (row: Row): number => (subjectCostOf(row) ?? 0) + judgeCostOf(row);

export const FUNNEL_STEPS: ReadonlyArray<{ readonly key: keyof Funnel; readonly title: string }> = [
  { key: 'setup', title: 'Clean setup' },
  { key: 'discovery', title: 'First discovery' },
  { key: 'correctTool', title: 'Correct tool' },
  { key: 'execution', title: 'Successful execution' },
  { key: 'groundedAnswer', title: 'Grounded answer' },
];

export interface FunnelStep {
  readonly key: keyof Funnel;
  readonly title: string;
  /** Rows that got through this step. */
  readonly passed: number;
  /** Rows that reached this step: the denominator. A row that never reached it is not in it. */
  readonly reached: number;
}

export const funnelOf = (
  rows: ReadonlyArray<Row>,
  observation: ReadonlySet<string> = observationCaseIds()
): ReadonlyArray<FunnelStep> => {
  const graded = rows.filter(gradedWith(observation));
  return FUNNEL_STEPS.map(step => ({
    ...step,
    passed: graded.filter(row => row.funnel[step.key] === true).length,
    reached: graded.filter(row => row.funnel[step.key] !== null).length,
  }));
};

export interface SurfaceStats {
  readonly surface: string;
  readonly executed: number;
  readonly passed: number;
  readonly failed: number;
  /** Passed with no failed or blocked tool call on the way. */
  readonly firstAttempt: number;
  /** Passed after at least one failed tool call. */
  readonly recovered: number;
  /** Sum of the costs that are known, subject and judge, over every executed row of the surface. */
  readonly knownCost: number;
  /** Executed rows whose subject cost is unknown. Only their judge cost is in `knownCost`. */
  readonly rowsWithoutCost: number;
  /**
   * Cost of the surface / passed rows. Undefined (null) when no row passed, and unknown
   * (also null) while any executed row has no cost: an unknown cost is not zero.
   */
  readonly costPerSuccessfulTask: number | null;
  /** Median time to the first passing answer over first-attempt passes, and how many there were. */
  readonly firstAttemptMs: { readonly median: number | null; readonly samples: number };
  /** Median bytes of tool output over executed rows. */
  readonly toolOutputBytes: number | null;
  readonly funnel: ReadonlyArray<FunnelStep>;
}

export const surfaceStats = (
  surface: string,
  rows: ReadonlyArray<Row>,
  observation: ReadonlySet<string> = observationCaseIds()
): SurfaceStats => {
  const ran = rows.filter(gradedWith(observation));
  const passedRows = ran.filter(row => row.status === 'passed');
  const priced = ran.filter(row => subjectCostOf(row) !== null);
  // A row with no subject cost still adds what its judge cost, as the case breakdown does.
  const knownCost = ran.reduce((sum, row) => sum + spendOf(row), 0);
  const firstAttemptTimes = passedRows.flatMap(row =>
    row.firstAttempt && row.timing.firstCorrectAnswerMs !== null
      ? [row.timing.firstCorrectAnswerMs]
      : []
  );
  return {
    surface,
    executed: ran.length,
    passed: passedRows.length,
    failed: ran.length - passedRows.length,
    firstAttempt: passedRows.filter(row => row.firstAttempt).length,
    recovered: passedRows.filter(row => row.recovered).length,
    knownCost,
    rowsWithoutCost: ran.length - priced.length,
    costPerSuccessfulTask:
      passedRows.length === 0 || priced.length < ran.length ? null : knownCost / passedRows.length,
    firstAttemptMs: { median: median(firstAttemptTimes), samples: firstAttemptTimes.length },
    toolOutputBytes: median(ran.map(row => row.usage.toolOutputBytes)),
    funnel: funnelOf(ran, observation),
  };
};

/** Rows grouped by surface key, in the order the surfaces first appear. */
export const bySurface = (
  rows: ReadonlyArray<Row>,
  observation: ReadonlySet<string> = observationCaseIds()
): ReadonlyArray<SurfaceStats> => {
  const groups = new Map<string, Array<Row>>();
  for (const row of rows) {
    const key = surfaceKey(row.surface);
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups].map(([key, group]) => surfaceStats(key, group, observation));
};

/** Cost per successful task for one case on one surface, or with one model. */
export interface CaseCost {
  readonly caseId: string;
  /** A surface key, or a model label (`(no model)` for model-less rows). */
  readonly key: string;
  readonly executed: number;
  readonly passed: number;
  /** Known subject cost of every executed row, failures included. */
  readonly subjectCost: number;
  /** Judge cost of the same rows. */
  readonly judgeCost: number;
  /** Executed rows whose subject cost is unknown. */
  readonly rowsWithoutCost: number;
  /**
   * (subject + judge cost) / passed rows. Null when no row passed, and null while a row's cost
   * is unknown: an unknown cost is not zero.
   */
  readonly costPerSuccessfulTask: number | null;
}

export const NO_MODEL_KEY = '(no model)';

/**
 * Cost per successful task per case, split by surface or by model. Cases come in journey
 * order (the shared task first), groups in the order their rows come in.
 */
export const caseCosts = (
  rows: ReadonlyArray<Row>,
  by: 'surface' | 'model',
  config?: FirstTaskConfig,
  observation: ReadonlySet<string> = observationCaseIds(config)
): ReadonlyArray<CaseCost> => {
  const groups = new Map<string, { caseId: string; key: string; rows: Array<Row> }>();
  for (const row of rows.filter(gradedWith(observation))) {
    const key = by === 'surface' ? surfaceKey(row.surface) : (row.model?.label ?? NO_MODEL_KEY);
    const id = row.case.id + '\u0000' + key;
    const group = groups.get(id) ?? { caseId: row.case.id, key, rows: [] };
    group.rows.push(row);
    groups.set(id, group);
  }
  return [...groups.values()]
    .map((group, index) => ({ group, index }))
    .sort(
      (a, b) =>
        journeyRankOf(a.group.caseId, config) - journeyRankOf(b.group.caseId, config) ||
        a.group.caseId.localeCompare(b.group.caseId) ||
        a.index - b.index
    )
    .map(({ group }) => {
      const passed = group.rows.filter(row => row.status === 'passed').length;
      const priced = group.rows.filter(row => subjectCostOf(row) !== null);
      const subjectCost = priced.reduce((sum, row) => sum + (subjectCostOf(row) ?? 0), 0);
      const judgeCost = group.rows.reduce((sum, row) => sum + judgeCostOf(row), 0);
      const rowsWithoutCost = group.rows.length - priced.length;
      return {
        caseId: group.caseId,
        key: group.key,
        executed: group.rows.length,
        passed,
        subjectCost,
        judgeCost,
        rowsWithoutCost,
        costPerSuccessfulTask:
          passed === 0 || rowsWithoutCost > 0 ? null : (subjectCost + judgeCost) / passed,
      };
    });
};

/**
 * Rows that spent money and were never graded: blocked after their journey had started, or
 * cut off. Their spend is in no cost-per-success figure, so it is listed on its own.
 */
export const ungradedSpend = (
  rows: ReadonlyArray<Row>,
  observation: ReadonlySet<string> = observationCaseIds()
): ReadonlyArray<{ readonly row: Row; readonly spend: number }> =>
  rows
    .filter(row => !gradedWith(observation)(row))
    .map(row => ({ row, spend: spendOf(row) }))
    .filter(entry => entry.spend > 0);

/** Repeated trials of one cell: same case, surface and model. */
export interface TrialGroup {
  readonly caseId: string;
  readonly surface: string;
  readonly model: string | null;
  /** Executed trials: the sample size. Blocked and unstarted trials are not samples. */
  readonly n: number;
  readonly passes: number;
  readonly interval: { readonly low: number; readonly high: number };
  /** pass@n: at least one of the n trials passed. */
  readonly atLeastOnce: number | null;
  /** pass^n: every one of the n trials passed. */
  readonly everyTrial: number | null;
  readonly rowIds: ReadonlyArray<string>;
}

export const trialGroups = (
  rows: ReadonlyArray<Row>,
  observation: ReadonlySet<string> = observationCaseIds()
): ReadonlyArray<TrialGroup> => {
  const executed = gradedWith(observation);
  const groups = new Map<string, Array<Row>>();
  for (const row of rows) {
    const key = [row.case.id, surfaceKey(row.surface), row.model?.label ?? ''].join('\u0000');
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups.values()].map(group => {
    const first = group[0];
    const ran = group.filter(executed);
    const passes = ran.filter(row => row.status === 'passed').length;
    const n = ran.length;
    return {
      caseId: first?.case.id ?? '',
      surface: first === undefined ? '' : surfaceKey(first.surface),
      model: first?.model?.label ?? null,
      n,
      passes,
      interval: wilson(passes, n),
      atLeastOnce: n === 0 ? null : passAtK(n, passes, n),
      everyTrial: n === 0 ? null : passHatK(n, passes, n),
      rowIds: group.map(row => row.rowId),
    };
  });
};

export interface DependencyTally {
  readonly dependency: 'model' | 'backend' | 'judge';
  /** Executed rows per kind (`real`, `replayed`, `recorded`, `fake`, `none`). */
  readonly kinds: Readonly<Record<string, number>>;
  /** `all`: every executed row that used this dependency used the real one. */
  readonly real: 'all' | 'some' | 'none' | 'unused';
}

export const dependencyTallies = (rows: ReadonlyArray<Row>): ReadonlyArray<DependencyTally> =>
  (['model', 'backend', 'judge'] as const).map(dependency => {
    const kinds: Record<string, number> = {};
    // An observed row ran against real or stand-in services too, so it is tallied here.
    for (const row of rows.filter(row => row.status === 'passed' || row.status === 'failed')) {
      const kind = row.dependencies[dependency];
      kinds[kind] = (kinds[kind] ?? 0) + 1;
    }
    const real = kinds['real'] ?? 0;
    const used = Object.entries(kinds)
      .filter(([kind]) => kind !== 'none')
      .reduce((sum, [, count]) => sum + count, 0);
    return {
      dependency,
      kinds,
      real: used === 0 ? 'unused' : real === used ? 'all' : real === 0 ? 'none' : 'some',
    };
  });
