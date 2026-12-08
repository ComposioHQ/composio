/**
 * The matrix planner: which cells a batch consists of, which of them cannot run and why,
 * and what the batch is expected to cost. Everything here is computed from the config and
 * the list of cases; nothing reaches the network or the filesystem.
 */
import {
  configProblems,
  firstTaskConfig,
  type FirstTaskConfig,
  type HostConfig,
  type HostId,
  type ModelConfig,
  type Provider,
} from './config';
import { rowIdOf, type BlockReason, type Row, type Surface, type TokenUsage } from './domain';
import { costOf, money } from './model/pricing';

/**
 * What the planner needs to know about a case. A `JourneyCase` satisfies it once
 * `needsModel` is added.
 */
export interface CaseDescriptor {
  readonly id: string;
  readonly split: 'dev' | 'held-out' | 'diagnostic';
  /** False for a deterministic probe: its cells carry no model and cost nothing. */
  readonly needsModel: boolean;
  /**
   * The surfaces this case runs on. Defaults to every SDK entry point and every host
   * condition for a case that needs a model, and to every SDK entry point for one that
   * does not.
   */
  readonly surfaces?: ReadonlyArray<Surface>;
  /** User messages the case sends, for the cost estimate. Defaults to two (request, correction). */
  readonly userTurns?: number;
  /** Model labels the SDK entry points run this case with. Defaults to every configured model. */
  readonly sdkModels?: ReadonlyArray<string>;
  /** Model labels a host runs this case with. A host not listed runs every model it is configured with. */
  readonly hostModels?: Readonly<Partial<Record<HostId, ReadonlyArray<string>>>>;
  /** `absent` runs host cells with the CLI logged out on purpose. Defaults to `required`. */
  readonly composioLogin?: 'required' | 'absent';
}

export interface BlockInfo {
  readonly reason: BlockReason;
  readonly detail: string;
  readonly evidence: string;
}

/** One planned row: case × environment × surface × model × trial. */
export interface PlannedCell {
  readonly rowId: string;
  /** The row ID without its trial: the group repeated trials belong to. */
  readonly cellKey: string;
  readonly case: CaseDescriptor;
  readonly environment: string;
  readonly surface: Surface;
  readonly model: ModelConfig | null;
  /** From 1. */
  readonly trial: number;
  /** Set when the config alone shows the cell cannot run. The row stays in the plan. */
  readonly blocked: BlockInfo | null;
}

export interface PlanFilters {
  readonly case?: ReadonlyArray<string>;
  /** Model labels. */
  readonly model?: ReadonlyArray<string>;
  /** A surface kind (`sdk`, `host`) or a surface key (`sdk-typescript`, `host-claude-plugin`). */
  readonly surface?: ReadonlyArray<string>;
  /**
   * Keeps SDK cells of these entry points. Host cells are dropped unless `host` or
   * `condition` is set too.
   */
  readonly entryPoint?: ReadonlyArray<string>;
  /** Keeps host cells of these hosts. SDK cells are dropped unless `entryPoint` is set too. */
  readonly host?: ReadonlyArray<string>;
  readonly condition?: ReadonlyArray<string>;
  readonly trial?: ReadonlyArray<number>;
  /**
   * Exactly one row. The trial its ID names is planned whatever the trial count, so a rerun
   * command needs nothing but the row.
   */
  readonly row?: string;
}

export interface PlanOptions {
  readonly config?: FirstTaskConfig;
  /** Trials per cell. Defaults to `budget.trials`. */
  readonly trials?: number;
  readonly filters?: PlanFilters;
}

export interface Plan {
  readonly cells: ReadonlyArray<PlannedCell>;
  readonly totals: {
    readonly cells: number;
    readonly sdk: number;
    readonly host: number;
    readonly other: number;
    readonly blocked: number;
    readonly runnable: number;
  };
  readonly trials: number;
  /**
   * Things a reader of the plan should know: config problems, unresolved models, filters
   * that matched nothing.
   */
  readonly diagnostics: ReadonlyArray<string>;
}

/** The surface part of a row ID, and the key filters and reports group by. */
export const surfaceKey = (surface: Surface): string =>
  surface.kind === 'sdk'
    ? 'sdk-' + surface.entryPoint
    : surface.kind === 'host'
      ? 'host-' + surface.host + '-' + surface.condition
      : surface.kind === 'example'
        ? 'example-' + surface.language
        : surface.kind;

/** The trial a row ID names (`…__t2` is 2), or null for text that does not end like a row ID. */
const trialOfRowId = (rowId: string): number | null => {
  const match = /__t([1-9]\d*)$/.exec(rowId.toLowerCase());
  return match?.[1] === undefined ? null : Number(match[1]);
};

/**
 * The command that reruns exactly one row. It is meant to be pasted, so it names the package
 * directory, and a mode that spends money says so before it is run.
 */
export const rerunCommand = (rowId: string, mode: Row['mode'], option = ''): string =>
  'cd ts/e2e-tests/first-task && bun run src/bin.ts run --row ' +
  rowId +
  ' --mode ' +
  mode +
  (option === '' ? '' : ' ' + option) +
  (mode === 'replay' ? '' : '  # spends money');

const blockOf = (model: ModelConfig): BlockInfo | null => {
  if (model.catalogId !== null) return null;
  const reason = model.unresolved?.reason === 'ambiguous' ? 'model-ambiguous' : 'model-not-listed';
  const nearest = model.unresolved?.nearest ?? [];
  return {
    reason,
    detail:
      model.unresolved?.note ??
      'The config has no catalog ID for ' + model.requestedId + ' and gives no reason.',
    evidence:
      'first-task.config.ts: ' +
      model.label +
      ' has catalogId null on ' +
      model.provider +
      (nearest.length > 0 ? '; nearest catalog entries: ' + nearest.join(', ') : ''),
  };
};

const defaultSurfaces = (config: FirstTaskConfig, needsModel: boolean): ReadonlyArray<Surface> => {
  const sdk: ReadonlyArray<Surface> = config.sdkEntryPoints.map(entryPoint => ({
    kind: 'sdk',
    entryPoint: entryPoint.id,
  }));
  if (!needsModel) return sdk;
  const hosts: ReadonlyArray<Surface> = config.hosts.flatMap(host =>
    host.conditions.map(condition => ({ kind: 'host', host: host.id, condition }))
  );
  return [...sdk, ...hosts];
};

/** The models a surface runs with. `null` stands for the single model-less cell. */
const modelsFor = (
  config: FirstTaskConfig,
  kase: CaseDescriptor,
  surface: Surface,
  diagnostics: Array<string>
): ReadonlyArray<ModelConfig | null> => {
  if (!kase.needsModel) return [null];
  if (surface.kind === 'sdk') {
    const labels = kase.sdkModels;
    return labels === undefined
      ? config.models
      : config.models.filter(model => labels.includes(model.label));
  }
  if (surface.kind !== 'host') return [null];
  const host = config.hosts.find(candidate => candidate.id === surface.host);
  if (host === undefined) {
    diagnostics.push(
      'case ' + kase.id + ' names host ' + surface.host + ', which the config lacks'
    );
    return [];
  }
  return (kase.hostModels?.[surface.host] ?? host.models).flatMap(label => {
    const model = config.models.find(candidate => candidate.label === label);
    return model === undefined ? [] : [model];
  });
};

const matches = (cell: PlannedCell, filters: PlanFilters): boolean => {
  const { surface } = cell;
  if (filters.row !== undefined && cell.rowId !== filters.row.toLowerCase()) return false;
  if (filters.case !== undefined && !filters.case.includes(cell.case.id)) return false;
  if (filters.trial !== undefined && !filters.trial.includes(cell.trial)) return false;
  if (filters.model !== undefined) {
    if (cell.model === null || !filters.model.includes(cell.model.label)) return false;
  }
  if (
    filters.surface !== undefined &&
    !filters.surface.includes(surface.kind) &&
    !filters.surface.includes(surfaceKey(surface))
  ) {
    return false;
  }
  const hostFiltered = filters.host !== undefined || filters.condition !== undefined;
  if (surface.kind === 'sdk') {
    if (filters.entryPoint !== undefined) return filters.entryPoint.includes(surface.entryPoint);
    return !hostFiltered;
  }
  if (surface.kind === 'host') {
    if (filters.host !== undefined && !filters.host.includes(surface.host)) return false;
    if (filters.condition !== undefined && !filters.condition.includes(surface.condition)) {
      return false;
    }
    return hostFiltered || filters.entryPoint === undefined;
  }
  return !hostFiltered && filters.entryPoint === undefined;
};

/** Names every filter value that selects nothing, so a typo does not read as an empty plan. */
const unmatchedFilters = (
  all: ReadonlyArray<PlannedCell>,
  filters: PlanFilters
): ReadonlyArray<string> => {
  const seen = {
    case: new Set(all.map(cell => cell.case.id)),
    model: new Set(all.flatMap(cell => (cell.model === null ? [] : [cell.model.label]))),
    surface: new Set(all.flatMap(cell => [cell.surface.kind, surfaceKey(cell.surface)])),
    entryPoint: new Set(
      all.flatMap(cell => (cell.surface.kind === 'sdk' ? [cell.surface.entryPoint] : []))
    ),
    host: new Set(all.flatMap(cell => (cell.surface.kind === 'host' ? [cell.surface.host] : []))),
    condition: new Set(
      all.flatMap(cell => (cell.surface.kind === 'host' ? [cell.surface.condition] : []))
    ),
    trial: new Set(all.map(cell => String(cell.trial))),
  };
  const check = (flag: string, values: ReadonlyArray<string> | undefined, known: Set<string>) =>
    (values ?? [])
      .filter(value => !known.has(value))
      .map(value => '--' + flag + ' ' + value + ' matches no planned cell');
  return [
    ...check('case', filters.case, seen.case),
    ...check('model', filters.model, seen.model),
    ...check('surface', filters.surface, seen.surface),
    ...check('entry-point', filters.entryPoint, seen.entryPoint),
    ...check('host', filters.host, seen.host),
    ...check('condition', filters.condition, seen.condition),
    ...check('trial', filters.trial?.map(String), seen.trial),
    ...(filters.row !== undefined && !all.some(cell => cell.rowId === filters.row?.toLowerCase())
      ? ['--row ' + filters.row + ' matches no planned cell']
      : []),
  ];
};

/** What the matrix rules need to know about a registered case. */
export interface PlannableCase {
  readonly id: string;
  readonly split: 'dev' | 'held-out' | 'diagnostic';
  readonly userTurns: ReadonlyArray<string>;
}

/** The lowest-priced model of a host that has a catalog ID; its first model when none has. */
const cheapestModelOf = (config: FirstTaskConfig, host: HostConfig): string | undefined => {
  const priced = host.models
    .flatMap(label => {
      const model = config.models.find(candidate => candidate.label === label);
      return model === undefined || model.catalogId === null ? [] : [model];
    })
    .map(model => ({
      label: model.label,
      price:
        model.price === null ? Number.POSITIVE_INFINITY : model.price.input + model.price.output,
    }))
    .sort((a, b) => a.price - b.price);
  return priced[0]?.label ?? host.models[0];
};

/** The lowest-priced configured model that can run: it has a catalog ID and a price. */
export const cheapestRunnableModel = (
  config: FirstTaskConfig = firstTaskConfig
): ModelConfig | undefined =>
  config.models
    .flatMap(model =>
      model.catalogId === null || model.price === null
        ? []
        : [{ model, price: model.price.input + model.price.output }]
    )
    .sort((a, b) => a.price - b.price)[0]?.model;

/** Cases whose rows are observations, outside the pass and fail counts (`MatrixRule.observation`). */
export const observationCaseIds = (
  config: FirstTaskConfig = firstTaskConfig
): ReadonlySet<string> =>
  new Set(config.matrix.flatMap(rule => (rule.observation === true ? rule.cases : [])));

/**
 * Where a case stands among the journeys: the index of the first matrix rule that names it.
 * The shared task's rule comes first in the config, so it ranks first here.
 */
export const journeyRankOf = (
  caseId: string,
  config: FirstTaskConfig = firstTaskConfig
): number => {
  const index = config.matrix.findIndex(rule => rule.cases.includes(caseId));
  return index === -1 ? config.matrix.length : index;
};

/** The cases every SDK entry point and every host runs: the shared task. */
export const sharedTaskCaseIds = (config: FirstTaskConfig = firstTaskConfig): ReadonlySet<string> =>
  new Set(
    config.matrix.flatMap(rule =>
      rule.sdkEntryPoints === 'all' && rule.hosts === 'all' ? rule.cases : []
    )
  );

/**
 * Turns the registry into what `planMatrix` plans, by the rules of `config.matrix`: which
 * surfaces each case runs on, and with which models. A case two rules name (once model-less,
 * once with a model) is described once per rule. A rule that names an unknown case and a
 * case no rule names are both reported; neither is planned.
 */
export const describeCases = (
  cases: ReadonlyArray<PlannableCase>,
  config: FirstTaskConfig = firstTaskConfig
): {
  readonly descriptors: ReadonlyArray<CaseDescriptor>;
  readonly diagnostics: ReadonlyArray<string>;
} => {
  const diagnostics: Array<string> = [];
  const descriptors: Array<CaseDescriptor> = [];
  const ruled = new Set<string>();
  for (const rule of config.matrix) {
    const entryPoints =
      rule.sdkEntryPoints === 'all'
        ? config.sdkEntryPoints.map(entry => entry.id)
        : rule.sdkEntryPoints === 'none'
          ? []
          : rule.sdkEntryPoints;
    const hosts =
      rule.hosts === 'all'
        ? config.hosts
        : rule.hosts === 'none'
          ? []
          : config.hosts.filter(host => rule.hosts.includes(host.id));
    const surfaces: ReadonlyArray<Surface> = [
      ...entryPoints.map(entryPoint => ({ kind: 'sdk', entryPoint }) as const),
      ...hosts.flatMap(host =>
        (rule.hostConditions === 'all' ? host.conditions : host.conditions.slice(0, 1)).map(
          condition => ({ kind: 'host', host: host.id, condition }) as const
        )
      ),
      ...(rule.cliDirectControl === true ? [{ kind: 'cli-direct' } as const] : []),
    ];
    const hostModels =
      rule.models === 'cheapest-per-host'
        ? Object.fromEntries(
            hosts.flatMap(host => {
              const label = cheapestModelOf(config, host);
              return label === undefined ? [] : [[host.id, [label]] as const];
            })
          )
        : undefined;
    const cheapest = rule.models === 'cheapest' ? cheapestRunnableModel(config) : undefined;
    if (rule.models === 'cheapest' && cheapest === undefined) {
      diagnostics.push(
        'matrix rule ' +
          rule.name +
          ' asks for the cheapest model and none has a catalog ID and a price'
      );
    }
    for (const id of rule.cases) {
      ruled.add(id);
      const found = cases.find(candidate => candidate.id === id);
      if (found === undefined) {
        diagnostics.push(
          'matrix rule ' + rule.name + ' names case ' + id + ', which is not registered'
        );
        continue;
      }
      descriptors.push({
        id: found.id,
        split: found.split,
        needsModel: rule.models !== 'none',
        surfaces,
        userTurns: found.userTurns.length,
        ...(rule.models === 'cheapest'
          ? { sdkModels: cheapest === undefined ? [] : [cheapest.label] }
          : {}),
        ...(hostModels === undefined ? {} : { hostModels }),
        composioLogin: rule.composioLogin,
      });
    }
  }
  for (const each of cases) {
    if (!ruled.has(each.id)) {
      diagnostics.push('case ' + each.id + ' is in no matrix rule and is not planned');
    }
  }
  return { descriptors, diagnostics };
};

/**
 * Every cell of the matrix, in a stable order: case, then SDK entry points before hosts
 * (both in config order), then model in config order, then trial.
 *
 * SDK cells are case × entry point × model × trial. Host cells are case × host × that
 * host's models × condition × trial. A model whose catalog ID is unknown keeps its cells,
 * blocked with the reason the config records; nothing is substituted or dropped.
 */
export const planMatrix = (
  cases: ReadonlyArray<CaseDescriptor>,
  options: PlanOptions = {}
): Plan => {
  const config = options.config ?? firstTaskConfig;
  const trials = options.trials ?? config.budget.trials;
  const diagnostics: Array<string> = [...configProblems(config)];
  const trialNumbers: Array<number> = [];
  if (!Number.isInteger(trials) || trials < 1) {
    diagnostics.push('trials must be a positive integer, got ' + trials + '; nothing is planned');
  } else {
    for (let trial = 1; trial <= trials; trial += 1) trialNumbers.push(trial);
    // A row of a later trial was recorded with a higher count than this plan was given.
    const rowTrial = options.filters?.row === undefined ? null : trialOfRowId(options.filters.row);
    if (rowTrial !== null && rowTrial > trials) trialNumbers.push(rowTrial);
  }
  for (const model of config.models) {
    if (model.catalogId === null) {
      diagnostics.push(
        model.label +
          ' is ' +
          (model.unresolved?.reason ?? 'unresolved') +
          ' in the ' +
          model.provider +
          ' catalog; its cells are planned as blocked'
      );
    }
  }
  const all: Array<PlannedCell> = [];
  for (const kase of cases) {
    for (const surface of kase.surfaces ?? defaultSurfaces(config, kase.needsModel)) {
      for (const model of modelsFor(config, kase, surface, diagnostics)) {
        for (const trial of trialNumbers) {
          const identity = {
            caseId: kase.id,
            environment: config.environment.name,
            surface,
            modelLabel: model?.label ?? null,
          };
          const rowId = rowIdOf({ ...identity, trial });
          all.push({
            rowId,
            cellKey: rowId.slice(0, rowId.lastIndexOf('__')),
            case: kase,
            environment: config.environment.name,
            surface,
            model,
            trial,
            blocked: model === null ? null : blockOf(model),
          });
        }
      }
    }
  }
  const duplicates = all.filter(
    (cell, index) => all.findIndex(c => c.rowId === cell.rowId) < index
  );
  for (const cell of duplicates) diagnostics.push('row ID ' + cell.rowId + ' is planned twice');
  const filters = options.filters ?? {};
  diagnostics.push(...unmatchedFilters(all, filters));
  const cells = all.filter(cell => matches(cell, filters));
  const blocked = cells.filter(cell => cell.blocked !== null).length;
  const sdk = cells.filter(cell => cell.surface.kind === 'sdk').length;
  const host = cells.filter(cell => cell.surface.kind === 'host').length;
  return {
    cells,
    totals: {
      cells: cells.length,
      sdk,
      host,
      other: cells.length - sdk - host,
      blocked,
      runnable: cells.length - blocked,
    },
    trials,
    diagnostics,
  };
};

/** Token budget one kind of surface is expected to use. */
export interface SurfaceAssumptions {
  /** Model requests the subject makes per user turn: discover, execute, maybe retry, answer. */
  readonly modelCallsPerTurn: number;
  /** Input tokens of the first request: tool definitions, a host's system prompt, the request. */
  readonly firstCallInputTokens: number;
  /** Input tokens each later request adds: the transcript now holds the previous tool output. */
  readonly inputGrowthPerCall: number;
  readonly outputTokensPerCall: number;
}

/** The parameters of the cost estimate. `basis` says where the numbers come from. */
export interface CostAssumptions {
  /** Printed with the estimate. Absent for numbers nobody measured. */
  readonly basis?: string;
  /** User messages per cell when the case does not say. */
  readonly userTurns: number;
  /** An SDK cell sends the session's meta tools and the request, with no system prompt. */
  readonly sdk: SurfaceAssumptions;
  /** A host adds its own system prompt, built-in tools and skills to every request. */
  readonly host: SurfaceAssumptions;
  /** The judge labels each turn's final answer once. */
  readonly judge: {
    readonly callsPerTurn: number;
    readonly inputTokensPerCall: number;
    readonly outputTokensPerCall: number;
  };
}

/**
 * Measured from the rows and traces under `results/` written on 2026-12-03, not assumed.
 *
 * SDK: medians over the three executed `migration-decision` rows (haiku-5.5, TypeScript entry
 * point; batches `…17-59-00…`, `…18-01-14…`, `…18-04-42…-record`): 7 model calls over two user
 * turns, 8,748 input tokens on the first call, 5,563 more per later call, 815 output tokens per
 * call. That reproduces the 181,028 input tokens of the median row. The shared task is two
 * thirds of the matrix, so it sets the numbers; the nine executed single-turn rows used a median
 * of 41,426 input tokens, which these numbers overestimate.
 *
 * Host: the one host row that has executed (`first-run-without-login`, Claude Code, haiku-5.5,
 * batch `…18-13-34…-live`): 4 model calls in its one user turn, 18,848 input tokens on the first
 * call, 985 more per later call, 477 output tokens per call. That run was logged out and never
 * reached a Composio tool, so a host that completes a journey will cost more than this; replace
 * the host numbers with medians as soon as such rows exist.
 *
 * Judge: the two judge calls of the last `migration-decision` row read 2,961 and 3,771 input
 * tokens and wrote 329 and 289; one call per turn.
 */
export const DEFAULT_COST_ASSUMPTIONS: CostAssumptions = {
  basis:
    'measured on 2026-12-03 from the rows under results/: 3 migration-decision SDK rows, ' +
    '2 judge calls, and 1 host row that never reached a Composio tool, so host cells are a ' +
    'lower bound',
  userTurns: 2,
  sdk: {
    modelCallsPerTurn: 3.5,
    firstCallInputTokens: 8_748,
    inputGrowthPerCall: 5_563,
    outputTokensPerCall: 815,
  },
  host: {
    modelCallsPerTurn: 4,
    firstCallInputTokens: 18_848,
    inputGrowthPerCall: 985,
    outputTokensPerCall: 477,
  },
  judge: { callsPerTurn: 1, inputTokensPerCall: 3_366, outputTokensPerCall: 309 },
};

export interface CellEstimate {
  readonly rowId: string;
  readonly provider: Provider;
  readonly model: string;
  readonly modelCalls: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cost: number;
}

export interface ProviderEstimate {
  readonly provider: Provider;
  readonly cells: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  /** Subject cost on this provider, without the judge. */
  readonly cost: number;
}

export interface CostEstimate {
  readonly currency: FirstTaskConfig['budget']['currency'];
  readonly assumptions: CostAssumptions;
  /** Trials per cell in the plan this estimate was made from. */
  readonly trials: number;
  /** Runnable cells with a price. */
  readonly cells: ReadonlyArray<CellEstimate>;
  readonly perProvider: ReadonlyArray<ProviderEstimate>;
  /** The judge's share. `cost` is null when the judge model has no price. */
  readonly judge: {
    readonly model: string;
    readonly provider: Provider | null;
    readonly gradedCells: number;
    readonly cost: number | null;
  };
  /** Subject cells plus judge, for the planned trials. Unpriced cells are not in it. */
  readonly total: number;
  /** Cells that would run on a model with no price: their cost is unknown, not zero. */
  readonly unpriced: ReadonlyArray<{
    readonly rowId: string;
    readonly model: string;
    readonly blocked: boolean;
  }>;
  /** Priced cells the plan already blocks. They cost nothing because they do not run. */
  readonly blocked: ReadonlyArray<string>;
  /** Cells with no model. */
  readonly withoutModel: number;
  /** The same batch at other trial counts. */
  readonly atTrials: ReadonlyArray<{ readonly trials: number; readonly total: number }>;
  readonly budget: {
    readonly maxBatchCost: number;
    readonly withinBatchBudget: boolean;
    readonly maxCellCost: number;
    readonly cellsOverCellBudget: ReadonlyArray<string>;
    /** The examples job's own ceiling: it defaults to `maxBatchCost`. */
    readonly examplesCeiling: number;
    /** This batch's estimate plus the examples job's ceiling. */
    readonly cycleEstimate: number;
    /** What the jobs of a cycle may spend in total: three ceilings of `maxBatchCost`. */
    readonly cycleCeiling: number;
    readonly maxCycleCost: number;
    /** False when the cycle's estimate, or its ceilings, pass `maxCycleCost`. */
    readonly withinCycleBudget: boolean;
  };
  readonly notes: ReadonlyArray<string>;
}

export interface EstimateOptions {
  readonly config?: FirstTaskConfig;
  readonly assumptions?: CostAssumptions;
  /** Trial counts to project. Defaults to 1, 3, 5 and 10. */
  readonly projectTrials?: ReadonlyArray<number>;
}

/**
 * Tokens of one cell. The transcript grows with every call, so call `i` (from 0) sends
 * `firstCallInputTokens + i × inputGrowthPerCall`; both user turns share one transcript.
 */
export const cellTokens = (
  assumptions: SurfaceAssumptions,
  userTurns: number
): { modelCalls: number; inputTokens: number; outputTokens: number } => {
  // A measured median can be fractional per turn; a cell makes whole calls.
  const modelCalls = Math.ceil(assumptions.modelCallsPerTurn * userTurns);
  return {
    modelCalls,
    inputTokens:
      modelCalls * assumptions.firstCallInputTokens +
      (assumptions.inputGrowthPerCall * modelCalls * (modelCalls - 1)) / 2,
    outputTokens: modelCalls * assumptions.outputTokensPerCall,
  };
};

/**
 * The jobs one live cycle consists of, each with its own `maxBatchCost` ceiling: the SDK
 * batch, the host batch, and the published examples. `budget.maxCycleCost` bounds the three.
 */
const JOBS_PER_CYCLE = 3;

/** A cost from the one rule in `model/pricing`, as a plain figure; 0 when the model is unpriced. */
const costAmount = (usage: TokenUsage, model: ModelConfig): number =>
  costOf(usage, model).amount ?? 0;

/**
 * What the planned cells are expected to cost before any of them runs: tokens per cell
 * from the assumptions, priced with the config's table, summed per provider and in total.
 */
export const estimateCost = (
  plan: Pick<Plan, 'cells'>,
  options: EstimateOptions = {}
): CostEstimate => {
  const config = options.config ?? firstTaskConfig;
  const assumptions = options.assumptions ?? DEFAULT_COST_ASSUMPTIONS;
  const judgeModel = config.models.find(model => model.label === config.judge.model);
  const notes: Array<string> = [];

  const cells: Array<CellEstimate> = [];
  const unpriced: Array<CostEstimate['unpriced'][number]> = [];
  const blocked: Array<string> = [];
  let withoutModel = 0;
  let judgeCost = 0;
  let gradedCells = 0;
  /** Cost of each distinct cell at one trial, whatever trials the plan holds. */
  const oneTrial = new Map<string, number>();

  for (const cell of plan.cells) {
    const userTurns = cell.case.userTurns ?? assumptions.userTurns;
    // A cell with no model produces no answer to judge.
    const judgeOfCell =
      cell.blocked !== null ||
      cell.model === null ||
      judgeModel === undefined ||
      judgeModel.price == null
        ? 0
        : costAmount(
            {
              inputTokens:
                userTurns * assumptions.judge.callsPerTurn * assumptions.judge.inputTokensPerCall,
              outputTokens:
                userTurns * assumptions.judge.callsPerTurn * assumptions.judge.outputTokensPerCall,
            },
            judgeModel
          );
    if (cell.model === null) {
      withoutModel += 1;
      continue;
    }
    if (cell.blocked === null) {
      gradedCells += 1;
      judgeCost += judgeOfCell;
    }
    if (cell.model.price === null) {
      unpriced.push({ rowId: cell.rowId, model: cell.model.label, blocked: cell.blocked !== null });
      oneTrial.set(cell.cellKey, judgeOfCell);
      continue;
    }
    if (cell.blocked !== null) {
      blocked.push(cell.rowId);
      continue;
    }
    const tokens = cellTokens(
      cell.surface.kind === 'host' ? assumptions.host : assumptions.sdk,
      userTurns
    );
    const cost = costAmount(
      { inputTokens: tokens.inputTokens, outputTokens: tokens.outputTokens },
      cell.model
    );
    cells.push({
      rowId: cell.rowId,
      provider: cell.model.provider,
      model: cell.model.label,
      ...tokens,
      cost,
    });
    oneTrial.set(cell.cellKey, cost + judgeOfCell);
  }

  const providers = [...new Set(cells.map(cell => cell.provider))].sort();
  const perProvider = providers.map(provider => {
    const own = cells.filter(cell => cell.provider === provider);
    return {
      provider,
      cells: own.length,
      inputTokens: own.reduce((sum, cell) => sum + cell.inputTokens, 0),
      outputTokens: own.reduce((sum, cell) => sum + cell.outputTokens, 0),
      cost: own.reduce((sum, cell) => sum + cell.cost, 0),
    };
  });
  const judgePriced = judgeModel?.price != null;
  const total = cells.reduce((sum, cell) => sum + cell.cost, 0) + judgeCost;
  const perTrial = [...oneTrial.values()].reduce((sum, cost) => sum + cost, 0);
  const trials = Math.max(1, new Set(plan.cells.map(cell => cell.trial)).size);

  if (!judgePriced) {
    notes.push(
      'The judge model ' + config.judge.model + ' has no price; its cost is not in the total.'
    );
  }
  if (unpriced.some(cell => !cell.blocked)) {
    notes.push('Some runnable cells have no price; the total is a lower bound.');
  }
  for (const [kind, surface] of [
    ['sdk', assumptions.sdk],
    ['host', assumptions.host],
  ] as const) {
    if (surface.modelCallsPerTurn > config.budget.maxModelCallsPerTurn) {
      notes.push(
        'The ' +
          kind +
          ' assumption of ' +
          surface.modelCallsPerTurn +
          ' model calls per turn exceeds budget.maxModelCallsPerTurn.'
      );
    }
    if (surface.outputTokensPerCall > config.budget.maxOutputTokensPerCall) {
      notes.push(
        'The ' +
          kind +
          ' assumption of ' +
          surface.outputTokensPerCall +
          ' output tokens per call exceeds budget.maxOutputTokensPerCall.'
      );
    }
  }

  return {
    currency: config.budget.currency,
    assumptions,
    trials,
    cells,
    perProvider,
    judge: {
      model: config.judge.model,
      provider: judgeModel?.provider ?? null,
      gradedCells,
      cost: judgePriced ? judgeCost : null,
    },
    total,
    unpriced,
    blocked,
    withoutModel,
    atTrials: (options.projectTrials ?? [1, 3, 5, 10]).map(count => ({
      trials: count,
      total: perTrial * count,
    })),
    budget: {
      maxBatchCost: config.budget.maxBatchCost,
      withinBatchBudget: total <= config.budget.maxBatchCost,
      maxCellCost: config.budget.maxCellCost,
      cellsOverCellBudget: cells
        .filter(cell => cell.cost > config.budget.maxCellCost)
        .map(cell => cell.rowId),
      examplesCeiling: config.budget.maxBatchCost,
      cycleEstimate: total + config.budget.maxBatchCost,
      cycleCeiling: JOBS_PER_CYCLE * config.budget.maxBatchCost,
      maxCycleCost: config.budget.maxCycleCost,
      withinCycleBudget:
        total + config.budget.maxBatchCost <= config.budget.maxCycleCost &&
        JOBS_PER_CYCLE * config.budget.maxBatchCost <= config.budget.maxCycleCost,
    },
    notes,
  };
};

/** Why a cycle is over its budget, or nothing when it is not. */
export const cycleProblems = (estimate: CostEstimate): ReadonlyArray<string> => {
  const { currency, budget } = estimate;
  const problems: Array<string> = [];
  if (budget.cycleEstimate > budget.maxCycleCost) {
    problems.push(
      'the cycle is estimated at ' +
        money(currency, budget.cycleEstimate) +
        ', over budget.maxCycleCost (' +
        money(currency, budget.maxCycleCost) +
        ')'
    );
  }
  if (budget.cycleCeiling > budget.maxCycleCost) {
    problems.push(
      'the ceilings of the cycle add up to ' +
        money(currency, budget.cycleCeiling) +
        ', over budget.maxCycleCost (' +
        money(currency, budget.maxCycleCost) +
        ')'
    );
  }
  return problems;
};

/** One planned cell as a text line: its status, the row ID a rerun needs, and its cost. */
const cellLine = (
  cell: PlannedCell,
  currency: string,
  priced: ReadonlyMap<string, number>,
  unpriced: ReadonlySet<string>
): string => {
  const status =
    cell.model === null
      ? 'no-model'
      : cell.blocked === null
        ? 'ok'
        : 'blocked:' + cell.blocked.reason;
  const amount = priced.get(cell.rowId);
  const cost =
    amount !== undefined ? money(currency, amount) : unpriced.has(cell.rowId) ? 'unpriced' : '-';
  return '    ' + status.padEnd(8) + ' ' + cell.rowId + '  ' + cost;
};

/**
 * The planned cells, one line each, grouped by surface so 244 rows stay readable. Grouping
 * keeps the plan's own order inside a surface, and the surfaces take the order they first
 * appear in, which is the order the planner and `--json` use.
 */
const renderCells = (plan: Plan, estimate: CostEstimate): ReadonlyArray<string> => {
  const priced = new Map(estimate.cells.map(cell => [cell.rowId, cell.cost]));
  const unpriced = new Set(estimate.unpriced.map(cell => cell.rowId));
  const groups = new Map<string, Array<string>>();
  for (const cell of plan.cells) {
    const key = surfaceKey(cell.surface);
    const lines = groups.get(key) ?? [];
    lines.push(cellLine(cell, estimate.currency, priced, unpriced));
    groups.set(key, lines);
  }
  return [
    'Cells, by surface (status rowId cost):',
    ...[...groups].flatMap(([key, lines]) => ['  ' + key + ' (' + lines.length + ')', ...lines]),
  ];
};

/** The estimate as the text `first-task plan` prints. */
export const renderCostEstimate = (plan: Plan, estimate: CostEstimate): string => {
  const { currency } = estimate;
  const { budget } = estimate;
  const lines = [
    'Planned cells: ' +
      plan.totals.cells +
      ' (SDK ' +
      plan.totals.sdk +
      ', host ' +
      plan.totals.host +
      ', other ' +
      plan.totals.other +
      '); blocked by config: ' +
      plan.totals.blocked +
      '; trials per cell: ' +
      plan.trials,
    '',
    'Expected cost (' + (estimate.assumptions.basis ?? 'assumptions, not measurements') + '):',
    ...estimate.perProvider.map(
      entry =>
        '  ' +
        entry.provider +
        ': ' +
        money(currency, entry.cost) +
        ' for ' +
        entry.cells +
        ' cells (' +
        entry.inputTokens +
        ' input, ' +
        entry.outputTokens +
        ' output tokens)'
    ),
    '  judge (' +
      estimate.judge.model +
      '): ' +
      (estimate.judge.cost === null ? 'unpriced' : money(currency, estimate.judge.cost)) +
      ' for ' +
      estimate.judge.gradedCells +
      ' graded cells',
    '  total: ' +
      money(currency, estimate.total) +
      ' of a ' +
      money(currency, budget.maxBatchCost) +
      ' batch budget' +
      (budget.withinBatchBudget ? '' : ' (OVER BUDGET)'),
    '  cycle: ' +
      money(currency, budget.cycleEstimate) +
      ' estimated for this batch plus a full examples job, and ' +
      money(currency, budget.cycleCeiling) +
      ' of job ceilings (' +
      JOBS_PER_CYCLE +
      ' x ' +
      money(currency, budget.maxBatchCost) +
      '), of a ' +
      money(currency, budget.maxCycleCost) +
      ' cycle budget (budget.maxCycleCost)' +
      (budget.withinCycleBudget ? '' : ' (OVER CYCLE BUDGET)'),
    '',
    'Cells without a model: ' +
      estimate.withoutModel +
      ' (no model cost; they run first and the batch budget does not hold them back)',
    'Unpriced cells (cost unknown, not counted): ' +
      (estimate.unpriced.length === 0
        ? 'none'
        : estimate.unpriced
            .map(cell => cell.rowId + (cell.blocked ? ' (blocked)' : ''))
            .join(', ')),
    'With more trials: ' +
      estimate.atTrials
        .map(entry => entry.trials + ' -> ' + money(currency, entry.total))
        .join(', '),
    '',
    ...renderCells(plan, estimate),
    ...estimate.notes.map(note => 'Note: ' + note),
    ...plan.diagnostics.map(diagnostic => 'Diagnostic: ' + diagnostic),
  ];
  return lines.join('\n');
};

/** The reason a host cell is blocked when the invocation did not opt into host cells. */
export const HOST_CELLS_REASON = 'host-cells-not-enabled' as const;

export const CLI_REPLAY_REASON = 'cli-replay-not-enabled' as const;

/** Installers and standalone binaries sit behind execution-time opt-ins. */
export interface ExecutableOptions {
  readonly allowHostCells?: boolean;
  readonly allowCliReplay?: boolean;
}

export const executableBlockOf = (
  cell: PlannedCell,
  mode: Row['mode'],
  options: ExecutableOptions
): BlockInfo | null => {
  if (cell.blocked !== null) return cell.blocked;
  if (cell.surface.kind === 'host' && options.allowHostCells !== true) {
    return {
      reason: HOST_CELLS_REASON,
      detail:
        'a host cell starts a real coding agent with a shell and a network; pass --allow-host-cells',
      evidence: rerunCommand(cell.rowId, mode, '--allow-host-cells'),
    };
  }
  if (cell.surface.kind === 'cli-direct' && mode === 'replay' && options.allowCliReplay !== true) {
    return {
      reason: CLI_REPLAY_REASON,
      detail: 'a CLI replay installs and runs the standalone Composio CLI; pass --allow-cli-replay',
      evidence: rerunCommand(cell.rowId, mode, '--allow-cli-replay'),
    };
  }
  return null;
};

/** A plan stays read-only. Count blocks before preflight probes or allocates a batch. */
export const gateExecutableCells = (
  plan: Plan,
  mode: Row['mode'],
  options: ExecutableOptions
): Plan => {
  const cells = plan.cells.map(cell => ({
    ...cell,
    blocked: executableBlockOf(cell, mode, options),
  }));
  const blocked = cells.filter(cell => cell.blocked !== null).length;
  return {
    ...plan,
    cells,
    totals: { ...plan.totals, blocked, runnable: cells.length - blocked },
  };
};
