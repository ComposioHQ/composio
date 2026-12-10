#!/usr/bin/env bun
/**
 * The first-task command line.
 *
 *   eval --case <id> [--model <label>]   run selected cases through the controlled loop
 *   preflight                         what is true right now, as results/<batch>/preflight.json
 *   plan [filters] [--trials N]       the matrix and what it would cost
 *   run --mode live|record|replay     run planned variants, one row each
 *   refresh --row <id>               record, verify, and replace one replay bundle
 *   report --batch <dir>              matrix.md next to a batch's rows.jsonl
 *   report --merge <dir,dir,...>      one matrix.md from the latest row per row ID of several batches
 *   regrade --batch <dir>             grade a batch's stored traces again, offline, and accept the result
 *   findings                          the Search Problem Map, status from the checks that decide it
 *   defects                           failed rows as reproducible bugs, most urgent first
 *   cli-direct                        the Composio CLI driven directly, with no host
 *
 * Results go to stdout and progress to stderr. A command that finds failures exits non-zero.
 */
import * as BunRuntime from '@effect/platform-bun/BunRuntime';
import * as BunServices from '@effect/platform-bun/BunServices';
import {
  Clock,
  Console,
  Duration,
  Effect,
  FileSystem,
  Layer,
  Option,
  Path,
  Result,
  Schema,
} from 'effect';
import { Command, Flag } from 'effect/cli';
import { cachePath, privateCacheDirectory } from './cache-paths';
import { ALL_CASES } from './cases';
import { firstTaskConfig, modelByLabel, type SdkEntryPointId } from './config';
import type { Row } from './domain';
import { EndpointsLive, LiveHttpClient } from './endpoints';
import { baseEnv, run as runCommand, shellQuote } from './process';
import {
  DEFAULT_FIXTURES_REPOSITORY,
  fetchFixtureArchive,
  FIXTURES_LOCK_FILE,
  packFixtureArchive,
} from './fixtures/archive';
import { MODELS_DEV_PRICES_FILE, syncModelsDevPrices } from './model/models-dev';
import { fixturesRoot } from './fixtures/bundle';
import { restsOnReference, stampReference } from './fixtures/reference';
import { createLayout, installCli, packageRoot } from './hosts/home';
import {
  cheapestRunnableModel,
  cycleProblems,
  describeCases,
  estimateCost,
  gateExecutableVariants,
  HOST_VARIANTS_REASON,
  observationCaseIds,
  planMatrix,
  renderCostEstimate,
  rerunCommand,
  type Plan,
  type PlanFilters,
  type PlannedVariant,
} from './plan';
import { money, priceAgeProblems } from './model/pricing';
import {
  checkRepo,
  failedChecks,
  gateFor,
  renderPreflight,
  runPreflight,
  writePreflight,
  type CheckId,
  type GateCase,
  type PreflightReport,
} from './preflight';
import { countRows, writeReport } from './report/index';
import { appendRow, latestRows, mergeRows, readRows, sortRows } from './rows';
import { budgetFromConfig, runBatch, spendOf } from './run/batch';
import { caseSourceHashOf, runCaseById, runPlannedVariant, RUN_CASES } from './run/variants';
import { batchIdOf, rowContextOf, type BatchContext } from './run/context';
import { activationNote, defectGroups, firstFailureOf, renderDefects } from './run/defects';
import {
  findingsReport,
  MUTATION_TESTS,
  renderFindings,
  rowsForFindings,
  type MutationTestOutcome,
} from './run/findings';
import { PROMOTED } from './run/record';
import { regradeBatch } from './run/regrade';
import { batchProblems, committedBundleRowIds, reproducesLiveFailure } from './run/replay';
import { scrubJson } from './scan/index';
import { Endpoints } from './services';

const ROWS_FILE = 'rows.jsonl';
const REPORT_FILE = 'matrix.md';
const RESULTS_DIR = 'results';
const MERGED_DIR = 'merged';
const DAY_MS = 86_400_000;
/** A cache entry nobody has touched for this long is reclaimed by `cache prune`. */
const DEFAULT_PRUNE_AGE_DAYS = 14;

/** A failed row of an observation-only case: it is reported apart and fails nothing. */
const isObservation = (row: Row): boolean =>
  row.status === 'failed' && observationCaseIds().has(row.case.id);

const exitWith = (code: number): Effect.Effect<void> =>
  Effect.sync(() => {
    process.exitCode = code;
  });

const json = (value: unknown): Effect.Effect<void> => Console.log(JSON.stringify(value, null, 2));

/** `a,b` as a list; an absent flag as no filter. */
const listOf = (flag: Option.Option<string>): ReadonlyArray<string> | undefined =>
  Option.match(flag, {
    onNone: () => undefined,
    onSome: text =>
      text
        .split(',')
        .map(part => part.trim())
        .filter(part => part !== ''),
  });

const filterFlags = {
  case: Flag.String('case').pipe(Flag.withDescription('Case IDs, comma-separated'), Flag.optional),
  model: Flag.String('model').pipe(
    Flag.withDescription('Model labels, comma-separated'),
    Flag.optional
  ),
  surface: Flag.String('surface').pipe(
    Flag.withDescription('Surface kinds (sdk, host) or keys (sdk-typescript, host-claude-plugin)'),
    Flag.optional
  ),
  entryPoint: Flag.String('entry-point').pipe(
    Flag.withDescription('SDK entry points, comma-separated'),
    Flag.optional
  ),
  host: Flag.String('host').pipe(Flag.withDescription('Hosts, comma-separated'), Flag.optional),
  condition: Flag.String('condition').pipe(
    Flag.withDescription('Host conditions, comma-separated'),
    Flag.optional
  ),
  trial: Flag.String('trial').pipe(
    Flag.withDescription('Trial numbers, comma-separated'),
    Flag.optional
  ),
  row: Flag.String('row').pipe(Flag.withDescription('Exactly one row ID'), Flag.optional),
  trials: Flag.Int('trials').pipe(
    Flag.withDescription('Trials per variant; defaults to budget.trials'),
    Flag.optional
  ),
};

type FilterInput = {
  readonly [K in Exclude<keyof typeof filterFlags, 'trials'>]: Option.Option<string>;
} & { readonly trials: Option.Option<number> };

const planOf = (flags: FilterInput) => {
  const filters: PlanFilters = {
    ...(listOf(flags.case) === undefined ? {} : { case: listOf(flags.case) }),
    ...(listOf(flags.model) === undefined ? {} : { model: listOf(flags.model) }),
    ...(listOf(flags.surface) === undefined ? {} : { surface: listOf(flags.surface) }),
    ...(listOf(flags.entryPoint) === undefined ? {} : { entryPoint: listOf(flags.entryPoint) }),
    ...(listOf(flags.host) === undefined ? {} : { host: listOf(flags.host) }),
    ...(listOf(flags.condition) === undefined ? {} : { condition: listOf(flags.condition) }),
    ...(listOf(flags.trial) === undefined
      ? {}
      : { trial: (listOf(flags.trial) ?? []).map(Number).filter(Number.isInteger) }),
    ...(Option.isSome(flags.row) ? { row: flags.row.value } : {}),
  };
  const described = describeCases(RUN_CASES);
  const plan = planMatrix(described.descriptors, {
    filters,
    ...(Option.isSome(flags.trials) ? { trials: flags.trials.value } : {}),
  });
  return { plan, diagnostics: [...described.diagnostics, ...plan.diagnostics] };
};

const resultsRoot = Effect.gen(function* () {
  const path = yield* Path.Path;
  return path.join(packageRoot, RESULTS_DIR);
});

const PackageVersion = Schema.fromJsonString(Schema.Struct({ version: Schema.String }));

/** AIMock does not export its package.json, so its version is read from the installed file. */
const aimockVersion = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  return yield* fs
    .readFileString(path.join(packageRoot, 'node_modules', '@copilotkit', 'aimock', 'package.json'))
    .pipe(
      Effect.flatMap(Schema.decodeUnknownEffect(PackageVersion)),
      Effect.map(manifest => manifest.version),
      Effect.orElseSucceed(() => 'unknown')
    );
});

const liveLayer = EndpointsLive.pipe(Layer.provideMerge(LiveHttpClient));

const gateCaseOf = (caseId: string): GateCase | undefined => {
  const kase = runCaseById(caseId);
  return kase === undefined
    ? undefined
    : {
        usesJudge: kase.rubrics.length > 0,
        fixedTool: kase.fixedLookup?.slug ?? null,
        toolkits: kase.session.toolkits,
        reference: restsOnReference(kase),
      };
};

const preflight = Command.make(
  'preflight',
  {
    batch: Flag.String('batch').pipe(
      Flag.withDescription('Batch directory name under results/'),
      Flag.optional
    ),
    skipHosts: Flag.Boolean('skip-hosts').pipe(
      Flag.withDescription('Leave host checks out, even with --allow-host-variants'),
      Flag.withDefault(false)
    ),
    skipModels: Flag.Boolean('skip-models').pipe(
      Flag.withDescription(
        'Report the provider credentials without sending one paid probe per model; a batch probes the models of its own variants'
      ),
      Flag.withDefault(false)
    ),
    summaryOut: Flag.String('summary-out').pipe(
      Flag.withDescription(
        'Also write the batch summary JSON to this file, so a caller need not parse stdout'
      ),
      Flag.optional
    ),
    allowHostVariants: Flag.Boolean('allow-host-variants').pipe(
      Flag.withDescription(
        'Install and examine the CLI hosts. A host variant starts a real coding agent with a shell, so examining one is opted into per invocation'
      ),
      Flag.withDefault(false)
    ),
  },
  Effect.fn(function* (flags) {
    const path = yield* Path.Path;
    const startedAt = new Date(yield* Clock.currentTimeMillis).toISOString();
    const batchId = Option.getOrElse(
      flags.batch,
      () => `${startedAt.replace(/[:.]/g, '-')}-preflight`
    );
    const stale = priceAgeProblems(firstTaskConfig, new Date(startedAt));
    if (stale.length > 0) {
      for (const line of stale) yield* Console.error(`stale price: ${line}`);
      yield* Console.error(
        'preflight refused: an estimate read from this table decides whether a batch is within its ceiling'
      );
      return yield* exitWith(1);
    }
    yield* Console.error(`preflight against ${firstTaskConfig.environment.composioBaseUrl} ...`);
    const all: ReadonlyArray<CheckId> = [
      'repo',
      'environment',
      'catalog',
      'reference',
      'credentials',
      'models',
      'sdkVersions',
      'cliRelease',
      'hosts',
    ];
    const checks = all.filter(
      id =>
        (id !== 'hosts' || (flags.allowHostVariants && !flags.skipHosts)) &&
        (id !== 'models' || !flags.skipModels)
    );
    const report = yield* runPreflight({ checks, allowMise: flags.allowHostVariants }).pipe(
      Effect.provide(liveLayer)
    );
    const file = yield* writePreflight(path.join(yield* resultsRoot, batchId), report);
    yield* Console.error(renderPreflight(report));
    yield* Console.error(`written: ${file}`);
    yield* json(report);
    if (failedChecks(report).length > 0) yield* exitWith(1);
  })
).pipe(Command.withDescription('Check the environment, catalog, models, SDK releases and hosts'));

const plan = Command.make(
  'plan',
  {
    ...filterFlags,
    json: Flag.Boolean('json').pipe(
      Flag.withDescription('Print the plan and estimate as JSON'),
      Flag.withDefault(false)
    ),
  },
  Effect.fn(function* (flags) {
    const { plan: planned, diagnostics } = planOf(flags);
    const estimate = estimateCost(planned);
    for (const line of diagnostics) yield* Console.error(`note: ${line}`);
    // A price is what turns tokens into the figure the ceiling is compared with, so a table
    // the config has outlived is a configuration problem and not a footnote on the total.
    const stale = priceAgeProblems(firstTaskConfig, new Date(yield* Clock.currentTimeMillis));
    for (const line of stale) yield* Console.error(`stale price: ${line}`);
    yield* flags.json
      ? json({
          totals: planned.totals,
          trials: planned.trials,
          diagnostics,
          estimate,
          priceProblems: stale,
          variants: planned.variants.map(variant => ({
            rowId: variant.rowId,
            blocked: variant.blocked?.reason ?? null,
          })),
        })
      : Console.log(renderCostEstimate(planned, estimate));
    if (planned.variants.length === 0) yield* exitWith(1);
    if (stale.length > 0) yield* exitWith(1);
    const cycle = cycleProblems(estimate);
    for (const line of cycle) yield* Console.error(`over cycle budget: ${line}`);
    if (cycle.length > 0) yield* exitWith(1);
  })
).pipe(Command.withDescription('Print the matrix and its cost estimate, per trial count'));

const evalFailureOf = (row: Row) => {
  const funnel = Object.entries(row.funnel).find(([, passed]) => passed === false)?.[0];
  const failure = firstFailureOf(row);
  return {
    step: funnel ?? null,
    turn: failure.turn,
    check: failure.operation === 'no-graded-turn' ? null : failure.operation,
  };
};

const describeEvalFailure = (row: Row): string => {
  const { step, turn, check } = evalFailureOf(row);
  return [step, turn === null ? null : `turn ${turn}`, check]
    .filter(part => part !== null)
    .join(' / ');
};

const hostOption = (row: Pick<Row, 'surface'>): string =>
  row.surface.kind === 'host' ? ' --allow-host-variants' : '';

const evalRerunCommand = (row: Row): string => {
  const model = row.model === null ? '' : ` --model ${shellQuote(row.model.label)}`;
  const sdk = row.surface.kind === 'sdk' ? ` --entry-point ${row.surface.entryPoint}` : '';
  return `cd ts/e2e-tests/first-task && bun run eval --case ${shellQuote(row.case.id)}${model}${sdk} --mode ${row.mode}`;
};

/** Row IDs are generated by rowIdOf and contain only shell-safe characters. */
const refreshCommandOf = (row: Row): string =>
  `cd ts/e2e-tests/first-task && bun run src/bin.ts refresh --row ${row.rowId}${hostOption(row)}  # spends money`;

const describeRow = (row: Row, evaluation = false): string => {
  const failure = evaluation && row.status === 'failed' ? describeEvalFailure(row) : '';
  return `${row.status.padEnd(8)} ${row.rowId}${
    row.blocked === null ? '' : `  [${row.blocked.reason}] ${row.blocked.detail.slice(0, 160)}`
  }${failure === '' ? '' : `  [${failure}]`}${
    row.statusDetail === undefined ? '' : `  ${row.statusDetail.slice(0, 200)}`
  }${row.cost.amount === null ? '' : `  ${row.cost.currency} ${spendOf(row).toFixed(4)}`}`;
};

/** What the scanner refused is not written; the variant still gets its row, saying so. */
const withheld = (row: Row, why: string): Row => ({
  ...row,
  status: row.status === 'passed' ? 'failed' : row.status,
  statusDetail: `the row's evidence was withheld: ${why.slice(0, 300)}`,
  blocked:
    row.blocked === null
      ? null
      : { reason: row.blocked.reason, detail: 'withheld by the scanner', evidence: 'withheld' },
  turns: [],
  artifacts: {},
  traceRef: null,
});

/** The preflight a batch needs: only the checks and models its runnable variants depend on. */
const batchPreflight = (
  variants: ReadonlyArray<PlannedVariant>,
  evaluation = false,
  skipModels = false
) => {
  const runnable = variants.filter(variant => variant.blocked === null);
  const usesJudge = runnable.some(variant => gateCaseOf(variant.case.id)?.usesJudge === true);
  const models = [
    ...new Set([
      ...runnable.flatMap(variant => (variant.model === null ? [] : [variant.model.label])),
      ...(usesJudge ? [firstTaskConfig.judge.model] : []),
    ]),
  ];
  const hosts = runnable.flatMap(variant =>
    variant.surface.kind === 'host'
      ? [{ host: variant.surface.host, condition: variant.surface.condition }]
      : []
  );
  const distinctHosts = hosts.filter(
    (pair, index) =>
      hosts.findIndex(other => other.host === pair.host && other.condition === pair.condition) ===
      index
  );
  const needsBackend = runnable.some(
    variant => variant.surface.kind !== 'host' || variant.case.composioLogin !== 'absent'
  );
  const checks: ReadonlyArray<CheckId> = [
    'repo',
    'credentials',
    ...(needsBackend ? (['environment', 'catalog'] as const) : []),
    ...(needsBackend && (!evaluation || runnable.some(variant => gateCaseOf(variant.case.id)?.reference))
      ? (['reference'] as const)
      : []),
    // A local evaluation will measure the model's first real request and report any failure.
    ...(!evaluation && !skipModels && models.length > 0 ? (['models'] as const) : []),
    ...(distinctHosts.length > 0 ? (['hosts'] as const) : []),
  ];
  return runPreflight({ checks, models, hosts: distinctHosts, allowMise: true });
};

const batchFlags = {
  mode: Flag.Literals('mode', ['live', 'record', 'replay']).pipe(
    Flag.withDescription(
      'live: real services; record: live and keep a replay bundle; replay: recorded only'
    ),
    Flag.withDefault('replay')
  ),
  batch: Flag.String('batch').pipe(
    Flag.withDescription('Batch directory name under results/; defaults to a new one'),
    Flag.optional
  ),
  skipPreflight: Flag.Boolean('skip-preflight').pipe(
    Flag.withDescription('Start variants without the preflight that would block unrunnable ones'),
    Flag.withDefault(false)
  ),
  maxCost: Flag.Finite('max-cost').pipe(
    Flag.withDescription(
      'Lower the batch cost cap for this run, in budget.currency; it never raises budget.maxBatchCost'
    ),
    Flag.optional
  ),
  summaryOut: Flag.String('summary-out').pipe(
    Flag.withDescription(
      'Also write the batch summary JSON to this file, so a caller need not parse stdout'
    ),
    Flag.optional
  ),
};

type BatchFlags = {
  readonly mode: Row['mode'];
  readonly batch: Option.Option<string>;
  readonly skipPreflight: boolean;
  readonly maxCost: Option.Option<number>;
  readonly summaryOut: Option.Option<string>;
};

const runPlan = (
  planned: Plan,
  flags: BatchFlags,
  execution: {
    readonly allowHostVariants: boolean;
    readonly allowCliReplay: boolean;
    readonly intent?: 'eval' | 'refresh';
  }
) =>
  Effect.gen(function* () {
    const path = yield* Path.Path;
    const mode = flags.mode;
    const evaluation = execution.intent === 'eval';
    if (planned.variants.length === 0) {
      yield* Console.error('the filters match no planned variant');
      return yield* exitWith(1);
    }
    const gated = gateExecutableVariants(planned, mode, execution);
    const hostsNotEnabled = gated.variants.filter(
      variant => variant.blocked?.reason === HOST_VARIANTS_REASON
    ).length;
    if (hostsNotEnabled > 0) {
      yield* Console.error(
        `${hostsNotEnabled} host variant(s) blocked: host-variants-not-enabled. A host variant starts a real coding agent with a shell and a network on this machine; pass --allow-host-variants to start them`
      );
    }
    const startedAt = new Date(yield* Clock.currentTimeMillis).toISOString();
    const batchId = Option.getOrElse(flags.batch, () => batchIdOf(startedAt, mode));
    const root = yield* resultsRoot;
    const results = evaluation ? path.join(root, 'eval') : root;
    const batchDir = path.join(results, batchId);
    const rowsFile = path.join(batchDir, ROWS_FILE);
    yield* Console.error(
      `${mode} batch ${batchId}: ${gated.variants.length} variant(s), ${gated.totals.blocked} blocked by config`
    );

    const live = mode === 'replay' ? null : yield* Layer.build(liveLayer);
    let report: PreflightReport | null = null;
    if (live !== null && !flags.skipPreflight) {
      yield* Console.error('preflight ...');
      const skipModels =
        Option.isSome(flags.maxCost) && flags.maxCost.value <= 0;
      report = yield* batchPreflight(gated.variants, evaluation, skipModels).pipe(Effect.provide(live));
      yield* Console.error(renderPreflight(report));
      yield* writePreflight(batchDir, report).pipe(Effect.catch(message => Console.error(message)));
    }
    const repo = report?.repo.data ?? (yield* checkRepo).data;
    const context: BatchContext = {
      batchId,
      startedAt,
      mode,
      repoSha: repo?.sha ?? 'unknown',
      packageRoot,
      resultsRoot: results,
      fixturesRoot: yield* fixturesRoot(packageRoot),
      gate: report === null ? () => null : gateFor(report, gateCaseOf),
      aimockVersion: yield* aimockVersion,
      ...(report?.reference.data == null ? {} : { reference: report.reference.data }),
      progress: line => console.error(line),
    };

    const outcome = yield* runBatch({
      variants: gated.variants,
      budget: budgetFromConfig(Option.getOrUndefined(flags.maxCost)),
      rowContext: variant => rowContextOf(context, caseSourceHashOf(variant)),
      runVariant: variant =>
        Effect.andThen(
          Console.error(`start    ${variant.rowId}`),
          runPlannedVariant(variant, { context, live, ...execution })
        ).pipe(
          Effect.map(row => stampReference(row, runCaseById(variant.case.id), context.reference))
        ),
      // What is printed is what was written: the scrubbed row, or the notice that replaced it.
      sink: original => {
        const row = evaluation ? { ...original, rerun: evalRerunCommand(original) } : original;
        return appendRow(rowsFile, row).pipe(
          Effect.as(row),
          Effect.catch(error => {
            const notice = withheld(row, error.message);
            return Effect.as(appendRow(rowsFile, notice), notice);
          }),
          Effect.flatMap(kept => Console.error(describeRow(scrubJson(kept), evaluation)))
        );
      },
    });

    const written = latestRows(yield* readRows(rowsFile));
    const plannedIds = gated.variants.map(variant => variant.rowId);
    const onlyThisPlan =
      written.length === plannedIds.length && written.every(row => plannedIds.includes(row.rowId));
    const reportFile = path.join(batchDir, REPORT_FILE);
    const reported = yield* writeReport(reportFile, {
      rows: written,
      ...(onlyThisPlan ? { plannedRowIds: plannedIds } : {}),
      title: `First-task ${mode} batch ${batchId}`,
    }).pipe(Effect.result);
    if (Result.isFailure(reported)) {
      yield* Console.error(`report not written: ${reported.failure.message}`);
    }
    // The summary and the exit status are built from the rows as they were written, so what
    // the scanner replaced or withheld on disk is not printed here either.
    const finalRows = written.filter(row => plannedIds.includes(row.rowId));
    const problems =
      execution.intent === 'refresh'
        ? finalRows.flatMap(row =>
            row.artifacts.recording?.startsWith(PROMOTED) === true
              ? []
              : [
                  `${row.rowId}: ${row.artifacts.recording ?? row.blocked?.detail ?? row.statusDetail ?? row.status}`,
                ]
          )
        : evaluation
          ? finalRows.flatMap(row =>
              row.status === 'passed'
                ? []
                : [`${row.case.id} / ${row.model?.label ?? 'no model'}: ${row.status}`]
            )
          : batchProblems({
              mode,
              // An observation is reported apart: for the exit status it ran and is not a failure.
              rows: finalRows.map(row => (isObservation(row) ? { ...row, status: 'passed' } : row)),
              indexedRowIds:
                mode === 'replay' ? yield* committedBundleRowIds(context.fixturesRoot) : [],
            });
    for (const problem of problems) yield* Console.error(`not green: ${problem}`);
    // One value, printed and optionally written: a caller that needs the summary should read a
    // file rather than parse a stream, so a stray line on stdout cannot be mistaken for it.
    const summary = {
      batchId,
      mode,
      problems,
      rowsFile: path.relative(packageRoot, rowsFile),
      report: Result.isSuccess(reported) ? path.relative(packageRoot, reportFile) : null,
      counts: countRows(finalRows, gated.variants.length),
      spent: {
        amount: Number(outcome.spent.toFixed(6)),
        currency: firstTaskConfig.budget.currency,
      },
      notStartedForBudget: outcome.unstarted,
      rows: finalRows.map(row => ({
        rowId: row.rowId,
        status: row.status,
        blocked: row.blocked?.reason ?? null,
        ...(row.statusDetail === undefined ? {} : { statusDetail: row.statusDetail }),
        turns: row.turns.map(turn => ({ turn: turn.turn, passed: turn.passed })),
        wallMs: row.timing.wallMs,
        cost: row.cost.amount,
        judgeCost: Number(row.artifacts.judgeCostUsd ?? '0'),
        recording: row.artifacts.recording ?? null,
        ...(evaluation && row.status === 'failed' ? { failure: evalFailureOf(row) } : {}),
        ...(!evaluation && (row.status === 'stale' || row.blocked?.reason === 'no-recording')
          ? { refresh: refreshCommandOf(row) }
          : {}),
        ...(row.artifacts.recording?.startsWith(PROMOTED) === true
          ? {
              recordingLocation: row.artifacts.recordingLocation ?? null,
              verify: rerunCommand(
                row.rowId,
                'replay',
                row.surface.kind === 'cli-direct' ? '--allow-cli-replay' : hostOption(row).trim()
              ),
            }
          : {}),
        traceRef: row.traceRef,
      })),
    };
    yield* json(summary);
    const summaryTo = Option.getOrUndefined(flags.summaryOut);
    if (summaryTo !== undefined) {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      yield* fs.writeFileString(path.resolve(summaryTo), JSON.stringify(summary, null, 2) + '\n');
    }
    if (problems.length > 0 || Result.isFailure(reported)) yield* exitWith(1);
  }).pipe(Effect.scoped);

const allowHostVariantsFlag = Flag.Boolean('allow-host-variants').pipe(
  Flag.withDescription(
    'Start the planned host variants. A host variant runs a real coding agent with a shell and a network in every mode'
  ),
  Flag.withDefault(false)
);

const run = Command.make(
  'run',
  {
    ...batchFlags,
    ...filterFlags,
    allowHostVariants: allowHostVariantsFlag,
    allowCliReplay: Flag.Boolean('allow-cli-replay').pipe(
      Flag.withDescription('Install and run the standalone Composio CLI for CLI control replays'),
      Flag.withDefault(false)
    ),
  },
  Effect.fn(function* (flags) {
    const { plan: planned, diagnostics } = planOf(flags);
    for (const line of diagnostics) yield* Console.error(`note: ${line}`);
    yield* runPlan(planned, flags, flags);
  })
).pipe(Command.withDescription('Run the product matrix and write one row per variant'));

const refresh = Command.make(
  'refresh',
  {
    row: Flag.String('row').pipe(Flag.withDescription('The product row ID from a replay result')),
    maxCost: batchFlags.maxCost,
    allowHostVariants: allowHostVariantsFlag,
    dryRun: Flag.Boolean('dry-run').pipe(
      Flag.withDescription('Show the cost estimate without recording'),
      Flag.withDefault(false)
    ),
  },
  Effect.fn(function* (flags) {
    const planned = planMatrix(describeCases(RUN_CASES).descriptors, {
      filters: { row: flags.row },
    });
    if (planned.variants.length === 0) {
      yield* Console.error('No product row matches. Use plan --case <id> to find its row ID.');
      return yield* exitWith(2);
    }
    const priced = new Set(
      planned.variants.flatMap(variant =>
        variant.model === null ? [] : [variant.model.label, firstTaskConfig.judge.model]
      )
    );
    const stalePrices = priceAgeProblems(
      {
        ...firstTaskConfig,
        models: firstTaskConfig.models.filter(model => priced.has(model.label)),
      },
      new Date(yield* Clock.currentTimeMillis)
    );
    if (stalePrices.length > 0) {
      for (const problem of stalePrices) yield* Console.error(`stale price: ${problem}`);
      return yield* exitWith(1);
    }
    if (flags.dryRun) {
      yield* Console.log(renderCostEstimate(planned, estimateCost(planned)));
      return;
    }
    yield* runPlan(
      planned,
      {
        mode: 'record',
        maxCost: flags.maxCost,
        batch: Option.none(),
        skipPreflight: false,
        summaryOut: Option.none(),
      },
      { allowHostVariants: flags.allowHostVariants, allowCliReplay: false, intent: 'refresh' }
    );
  })
).pipe(Command.withDescription('Record and verify one product bundle before replacing it'));

/** `eval --list`: the cases in the three roles a reader needs to tell apart. */
const CASE_ROLES = [
  { split: 'dev', heading: 'Shared task. Its pass rate is the headline result, and eval runs it by default.' },
  { split: 'held-out', heading: 'Held-out rewordings of the shared task. Never tune prompts against them.' },
  { split: 'diagnostic', heading: 'Diagnostic cases. Each isolates one step of the funnel.' },
] as const;

const evalCases = Command.make(
  'eval',
  {
    case: Flag.String('case').pipe(
      Flag.withDescription('Case IDs, comma-separated; defaults to the shared task (see --list)'),
      Flag.optional
    ),
    model: filterFlags.model,
    list: Flag.Boolean('list').pipe(
      Flag.withDescription('List controlled cases and configured model labels'),
      Flag.withDefault(false)
    ),
    entryPoint: Flag.String('entry-point').pipe(
      Flag.withDescription(
        `SDK entry points, comma-separated (${firstTaskConfig.sdkEntryPoints.map(entry => entry.id).join(', ')})`
      ),
      Flag.withDefault('typescript')
    ),
    mode: Flag.Literals('mode', ['live', 'replay']).pipe(
      Flag.withDescription('Replay from committed SDK recordings or evaluate live against staging'),
      Flag.withDefault('replay')
    ),
    maxCost: batchFlags.maxCost,
    dryRun: Flag.Boolean('dry-run').pipe(
      Flag.withDescription('Print the selection and cost without running it'),
      Flag.withDefault(false)
    ),
  },
  Effect.fn(function* (flags) {
    if (flags.list) {
      for (const role of CASE_ROLES) {
        yield* Console.log(role.heading);
        for (const kase of ALL_CASES.filter(each => each.split === role.split)) {
          const noModel = kase.fixedLookup === undefined ? '' : '  (runs without a model unless --model is given)';
          yield* Console.log(`  ${kase.id}  ${kase.title}${noModel}`);
        }
        yield* Console.log('');
      }
      yield* Console.log(`Models: ${firstTaskConfig.models.map(model => model.label).join(', ')}`);
      return;
    }
    const ids =
      listOf(flags.case) ?? ALL_CASES.filter(kase => kase.split === 'dev').map(kase => kase.id);
    const labels = listOf(flags.model);
    const cases = ALL_CASES.filter(kase => ids.includes(kase.id));
    const unknownCases = ids.filter(id => !cases.some(kase => kase.id === id));
    const unknownModels = (labels ?? []).filter(label => modelByLabel(label) === undefined);
    const validEntryPoints = new Set(firstTaskConfig.sdkEntryPoints.map(entry => entry.id));
    const entryPoints = flags.entryPoint
      .split(',')
      .map(value => value.trim())
      .filter(value => value.length > 0);
    const unknownEntryPoints = entryPoints.filter(id => !validEntryPoints.has(id as SdkEntryPointId));
    if (
      cases.length === 0 ||
      unknownCases.length > 0 ||
      labels?.length === 0 ||
      unknownModels.length > 0 ||
      entryPoints.length === 0 ||
      unknownEntryPoints.length > 0
    ) {
      if (cases.length === 0 || unknownCases.length > 0) {
        yield* Console.error('Choose case IDs from bun run eval --list, then pass --case <id>.');
      }
      if (labels?.length === 0 || unknownModels.length > 0) {
        yield* Console.error(
          `Choose model labels from: ${firstTaskConfig.models.map(model => model.label).join(', ')}`
        );
      }
      if (entryPoints.length === 0 || unknownEntryPoints.length > 0) {
        yield* Console.error(
          `Choose entry points from: ${firstTaskConfig.sdkEntryPoints.map(entry => entry.id).join(', ')}`
        );
      }
      return yield* exitWith(2);
    }

    const cheapest = cheapestRunnableModel();
    if (
      labels === undefined &&
      cheapest === undefined &&
      cases.some(kase => kase.fixedLookup === undefined)
    ) {
      yield* Console.error('No priced, runnable model in the config. Choose a model with --model.');
      return yield* exitWith(2);
    }
    const planned = planMatrix(
      cases.map(kase => ({
        id: kase.id,
        split: kase.split,
        needsModel: labels !== undefined || kase.fixedLookup === undefined,
        surfaces: entryPoints.map(entryPoint => ({
          kind: 'sdk' as const,
          entryPoint: entryPoint as SdkEntryPointId,
        })),
        userTurns: kase.userTurns.length,
        sdkModels: labels ?? (cheapest === undefined ? [] : [cheapest.label]),
      })),
      { trials: 1 }
    );
    if (flags.dryRun) {
      for (const variant of planned.variants) {
        const label = variant.model?.label ?? 'no model';
        yield* Console.log(
          `${variant.case.id} / ${label}${variant.blocked === null ? '' : ` [${variant.blocked.reason}]`}`
        );
      }
      if (flags.mode === 'live') {
        const cost = estimateCost(planned);
        const unpriced = cost.unpriced.filter(variant => !variant.blocked).length;
        yield* Console.log(
          `Estimated live cost including judge: ${money(cost.currency, cost.total)}` +
            (unpriced > 0 || cost.judge.cost === null ? ' plus any unpriced usage' : '')
        );
      } else {
        yield* Console.log('Replay has no provider spend.');
      }
      return;
    }
    yield* runPlan(
      planned,
      {
        mode: flags.mode,
        maxCost: flags.maxCost,
        batch: Option.none(),
        skipPreflight: false,
        summaryOut: Option.none(),
      },
      { allowHostVariants: false, allowCliReplay: false, intent: 'eval' }
    );
  })
).pipe(
  Command.withDescription('Evaluate selected cases on an SDK through the controlled tool loop')
);

/** A batch directory, given as a path or as its name under results/. */
const batchDirOf = (given: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const direct = path.resolve(given);
    return (yield* fs.exists(path.join(direct, ROWS_FILE)))
      ? direct
      : path.join(yield* resultsRoot, given);
  });

/** A row that makes a report red: a failed grade that is neither expected nor an observation. */
const failsReport = (row: Row): boolean =>
  (row.status === 'failed' && !reproducesLiveFailure(row) && !isObservation(row)) ||
  row.status === 'stale';

const report = Command.make(
  'report',
  {
    batch: Flag.String('batch').pipe(
      Flag.withDescription('A batch directory, or its name under results/'),
      Flag.optional
    ),
    merge: Flag.String('merge').pipe(
      Flag.withDescription(
        'Batch directories or names, comma-separated: one report from the latest row per row ID'
      ),
      Flag.optional
    ),
    out: Flag.String('out').pipe(
      Flag.withDescription('With --merge: where matrix.md is written; defaults to results/merged'),
      Flag.optional
    ),
  },
  Effect.fn(function* (flags) {
    const path = yield* Path.Path;
    const merged = listOf(flags.merge);
    if (merged === undefined) {
      if (Option.isNone(flags.batch)) {
        yield* Console.error('give --batch <dir>, or --merge <dir,dir,...>');
        return yield* exitWith(2);
      }
      const batchDir = yield* batchDirOf(flags.batch.value);
      const rows = latestRows(yield* readRows(path.join(batchDir, ROWS_FILE)));
      const file = path.join(batchDir, REPORT_FILE);
      yield* writeReport(file, { rows, title: `First-task batch ${path.basename(batchDir)}` });
      yield* json({ report: file, counts: countRows(rows) });
      if (rows.some(failsReport)) yield* exitWith(1);
      return;
    }
    const outDir = Option.isSome(flags.out)
      ? path.resolve(flags.out.value)
      : path.join(yield* resultsRoot, MERGED_DIR);
    const given = [...(Option.isSome(flags.batch) ? [flags.batch.value] : []), ...merged];
    const batches = yield* Effect.forEach(given, name =>
      Effect.gen(function* () {
        const batchDir = yield* batchDirOf(name);
        const rows = latestRows(yield* readRows(path.join(batchDir, ROWS_FILE)));
        // A trace reference is relative to its own batch, and the merged report lives elsewhere.
        return rows.map(row =>
          row.traceRef === null
            ? row
            : { ...row, traceRef: path.relative(outDir, path.join(batchDir, row.traceRef)) }
        );
      })
    );
    const rows = mergeRows(batches);
    const file = path.join(outDir, REPORT_FILE);
    yield* writeReport(file, {
      rows,
      title: `First-task merged report of ${given.length} batch(es)`,
    });
    yield* json({
      report: file,
      batches: given,
      rowsRead: batches.reduce((sum, batch) => sum + batch.length, 0),
      counts: countRows(rows),
    });
    if (rows.some(failsReport)) yield* exitWith(1);
  })
).pipe(
  Command.withDescription(
    "Write matrix.md next to a batch's rows.jsonl, or one matrix.md for several batches"
  )
);

const regrade = Command.make(
  'regrade',
  {
    batch: Flag.String('batch').pipe(
      Flag.withDescription('A batch directory, or its name under results/')
    ),
    fixtures: Flag.String('fixtures').pipe(
      Flag.withDescription(
        'The fixtures directory whose bundles are brought in line; defaults to the committed one'
      ),
      Flag.optional
    ),
  },
  Effect.fn(function* (flags) {
    const path = yield* Path.Path;
    const summary = yield* regradeBatch({
      batchDir: yield* batchDirOf(flags.batch),
      fixturesRoot: Option.isSome(flags.fixtures)
        ? path.resolve(flags.fixtures.value)
        : yield* fixturesRoot(packageRoot),
      at: new Date(yield* Clock.currentTimeMillis).toISOString(),
      progress: line => console.error(line),
    });
    yield* json(summary);
    for (const row of summary.needsLiveRerun) {
      yield* Console.error(`needs a live rerun: ${row.rowId}: ${row.reason}`);
    }
    if (summary.needsLiveRerun.length > 0) yield* exitWith(1);
  })
).pipe(
  Command.withDescription(
    "Grade a batch's stored traces again with the current graders, offline, and accept the result"
  )
);

/** Bytes of a directory tree, and the newest modification time in it. */
const treeStats = (
  root: string
): Effect.Effect<{ bytes: number; newestMs: number }, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const entries = yield* fs
      .readDirectory(root, { recursive: true })
      .pipe(Effect.orElseSucceed((): Array<string> => []));
    let bytes = 0;
    let newestMs = 0;
    for (const entry of entries) {
      const info = yield* fs.stat(path.join(root, entry)).pipe(Effect.option);
      if (Option.isNone(info)) continue;
      if (info.value.type !== 'File' && info.value.type !== 'SymbolicLink') continue;
      bytes += Number(info.value.size);
      const modified = Option.getOrUndefined(info.value.mtime);
      if (modified !== undefined && modified.getTime() > newestMs) {
        newestMs = modified.getTime();
      }
    }
    return { bytes, newestMs };
  });

/** `12.3 MB` for a message, so what a prune freed is readable without arithmetic. */
const mbText = (bytes: number): string => (bytes / 1_000_000).toFixed(1) + ' MB';

/**
 * `prune` removes example cache entries nobody has touched for `--older-than-days`.
 * It leaves the keys inside surviving entries untouched, so warm entries still hit.
 */
const cache = Command.make('cache').pipe(
  Command.withDescription('The examples cache: where it is and how to reclaim it'),
  Command.withSubcommands([
    Command.make(
      'prune',
      {
        olderThanDays: Flag.Int('older-than-days').pipe(
          Flag.withDescription(
            `Days an entry must be idle before it goes; defaults to ${DEFAULT_PRUNE_AGE_DAYS}`
          ),
          Flag.optional
        ),
        dryRun: Flag.Boolean('dry-run').pipe(
          Flag.withDescription('Report what would go without removing anything'),
          Flag.withDefault(false)
        ),
      },
      Effect.fn(function* (flags) {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const configured = cachePath('examples', process.env.FIRST_TASK_EXAMPLES_CACHE);
        const exists = yield* fs.exists(configured);
        const root = exists ? yield* privateCacheDirectory(configured) : configured;
        const days = Option.getOrElse(flags.olderThanDays, () => DEFAULT_PRUNE_AGE_DAYS);
        const now = yield* Clock.currentTimeMillis;
        const entries = exists ? (yield* fs.readDirectory(root)).sort() : [];
        const removed: Array<{ readonly entry: string; readonly bytes: number }> = [];
        let freed = 0;
        for (const entry of entries) {
          const dir = path.join(root, entry);
          const stats = yield* treeStats(dir);
          if (now - stats.newestMs < days * DAY_MS) continue;
          if (!flags.dryRun) {
            const gone = yield* fs
              .remove(dir, { recursive: true, force: true })
              .pipe(Effect.result);
            if (Result.isFailure(gone)) {
              yield* Console.error(`not removed: ${entry}: ${gone.failure.message}`);
              continue;
            }
          }
          removed.push({ entry, bytes: stats.bytes });
          freed += stats.bytes;
        }
        yield* json({
          root,
          olderThanDays: days,
          dryRun: flags.dryRun,
          entries: entries.length,
          removed: removed.length,
          freedBytes: freed,
          freed: mbText(freed),
          names: removed.map(entry => entry.entry),
        });
      })
    ).pipe(
      Command.withDescription(
        'Remove the cache entries nothing has used for a while, and print what it freed'
      )
    ),
  ])
);

/** Every row of the named batches, or of every batch under results/, oldest batch first. */
const readBatches = (names: ReadonlyArray<string> | undefined) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const results = yield* resultsRoot;
    if (names !== undefined) {
      return yield* Effect.forEach(names, name =>
        Effect.flatMap(batchDirOf(name), dir => readRows(path.join(dir, ROWS_FILE)))
      );
    }
    // Batch names sort by start time, so the last row read for a row ID is its latest.
    const all = [
      ...(yield* fs.readDirectory(results).pipe(Effect.orElseSucceed((): Array<string> => []))),
    ].sort();
    return yield* Effect.forEach(all, batch =>
      readRows(path.join(results, batch, ROWS_FILE)).pipe(
        Effect.orElseSucceed((): ReadonlyArray<Row> => [])
      )
    );
  });

/**
 * Runs the graders' planted-fault tests. Finding 11 is about the graders, so these tests
 * decide it; a model failing a case says nothing about them. Undefined when they could not run.
 */
const mutationTests = Effect.gen(function* () {
  const finished = yield* runCommand({
    command: process.execPath,
    args: ['test', MUTATION_TESTS],
    env: baseEnv(process.env.HOME ?? packageRoot),
    cwd: packageRoot,
    timeout: Duration.seconds(120),
  }).pipe(Effect.option);
  if (Option.isNone(finished)) return undefined;
  const text = `${finished.value.stdout}\n${finished.value.stderr}`;
  const count = (word: string): number =>
    Number(new RegExp(`(\\d+) ${word}\\b`).exec(text)?.[1] ?? '0');
  const outcome: MutationTestOutcome = {
    passed: count('pass'),
    failed: count('fail'),
    command: `bun test ${MUTATION_TESTS}`,
  };
  return outcome;
});

const batchFlag = Flag.String('batch').pipe(
  Flag.withDescription('Batches to read, comma-separated; defaults to every batch under results/'),
  Flag.optional
);

const findings = Command.make(
  'findings',
  {
    batch: batchFlag,
    json: Flag.Boolean('json').pipe(
      Flag.withDescription('Print the statuses as JSON'),
      Flag.withDefault(false)
    ),
    skipMutationTests: Flag.Boolean('skip-mutation-tests').pipe(
      Flag.withDescription(
        'Do not run the grader mutation tests; finding 11 then reads unverified'
      ),
      Flag.withDefault(false)
    ),
  },
  Effect.fn(function* (flags) {
    const rows = yield* readBatches(listOf(flags.batch));
    const mutation = flags.skipMutationTests ? undefined : yield* mutationTests;
    const reports = findingsReport(
      rows.flat(),
      mutation === undefined ? {} : { mutationTests: mutation }
    );
    yield* flags.json ? json(reports) : Console.log(renderFindings(reports));
    if (reports.some(entry => entry.status === 'reproduced')) yield* exitWith(1);
  })
).pipe(
  Command.withDescription(
    'The eleven Search Problem Map findings, each decided by its own checks on the latest rows'
  )
);

const defects = Command.make(
  'defects',
  {
    batch: batchFlag,
    json: Flag.Boolean('json').pipe(
      Flag.withDescription('Print the defect groups as JSON'),
      Flag.withDefault(false)
    ),
  },
  Effect.fn(function* (flags) {
    // The rows the findings read too: a replay speaks only for a row that never ran live, so a
    // later replay batch cannot hide what a live run showed.
    const rows = sortRows(rowsForFindings((yield* readBatches(listOf(flags.batch))).flat()));
    const groups = defectGroups(rows);
    yield* flags.json
      ? json({ defects: groups, activation: activationNote(groups) })
      : Console.log(renderDefects(groups));
    if (groups.length > 0) yield* exitWith(1);
  })
).pipe(
  Command.withDescription(
    'Failed rows as reproducible bugs: rerun command, likely owner, what verifies a fix'
  )
);

const cliDirect = Command.make(
  'cli-direct',
  {
    host: Flag.Literals(
      'host',
      firstTaskConfig.hosts.map(host => host.id)
    ).pipe(
      Flag.withDescription('The host whose clean-home layout the CLI is installed into'),
      Flag.withDefault(firstTaskConfig.hosts[0]?.id ?? 'claude')
    ),
  },
  Effect.fn(function* (flags) {
    const host = firstTaskConfig.hosts.find(candidate => candidate.id === flags.host);
    if (host === undefined) return yield* exitWith(2);
    const outcome = yield* Effect.gen(function* () {
      const { runCliDirect } = yield* Effect.promise(() => import('./hosts/cli-direct'));
      const endpoints = yield* Endpoints;
      const userKey = yield* Effect.option(endpoints.composioUserKey);
      const composio = {
        baseUrl: endpoints.composioBaseUrl,
        webUrl: endpoints.composioWebUrl,
        userKey: Option.match(userKey, {
          onNone: () => null,
          onSome: value => ({ name: firstTaskConfig.environment.userKeyEnv, value }),
        }),
      };
      const layout = yield* createLayout(host.id, `cli-direct-${host.id}`);
      const condition = host.conditions.includes('no-plugin') ? 'no-plugin' : 'no-skills';
      const cli = yield* installCli({ layout, host, condition, composio });
      yield* Console.error(`installed ${firstTaskConfig.cli.releaseTag} into a clean home`);
      return { cli, direct: yield* runCliDirect({ layout, host: host.id, composio }) };
    }).pipe(Effect.scoped, Effect.provide(liveLayer), Effect.result);
    if (Result.isFailure(outcome)) {
      yield* json({ blocked: outcome.failure.kind, detail: outcome.failure.message });
      return yield* exitWith(1);
    }
    const { direct } = outcome.success;
    if (!direct.loggedIn) {
      yield* Console.error(
        `${firstTaskConfig.environment.userKeyEnv} is not set: operations that need a login were not attempted`
      );
    }
    yield* json(direct);
    if (
      direct.undocumentedFlags.length > 0 ||
      direct.operations.some(operation => operation.outcome === 'failed')
    ) {
      yield* exitWith(1);
    }
  })
).pipe(
  Command.withDescription('Drive the published Composio CLI directly, with no host and no model')
);

const fixturesFetch = Command.make(
  'fetch',
  {
    archive: Flag.String('archive').pipe(
      Flag.optional,
      Flag.withDescription('Local .tar.gz archive path to verify and extract instead of downloading')
    ),
    force: Flag.Boolean('force').pipe(
      Flag.withDefault(false),
      Flag.withDescription('Re-extract even when the local stamp matches fixtures.lock.json')
    ),
  },
  Effect.fn(function* (flags) {
    const path = yield* Path.Path;
    const fixturesDir = yield* fixturesRoot(packageRoot);
    const outcome = yield* fetchFixtureArchive({
      packageRoot,
      fixturesDir,
      lockPath: path.join(packageRoot, FIXTURES_LOCK_FILE),
      ...(Option.isSome(flags.archive) ? { archiveOverride: flags.archive.value } : {}),
      force: flags.force,
    }).pipe(Effect.result);
    if (Result.isFailure(outcome)) {
      yield* Console.error(`fixtures fetch failed: ${outcome.failure.message}`);
      return yield* exitWith(1);
    }
    yield* json(outcome.success);
  })
).pipe(
  Command.withDescription(
    'Download and SHA-256 verify the replay fixture archive pinned in fixtures.lock.json'
  )
);

const fixturesPack = Command.make(
  'pack',
  {
    tag: Flag.String('tag').pipe(
      Flag.withDescription('GitHub Release tag that will publish this fixture archive')
    ),
    out: Flag.String('out').pipe(Flag.withDescription('Output .tar.gz path')),
    repository: Flag.String('repository').pipe(
      Flag.withDefault(DEFAULT_FIXTURES_REPOSITORY),
      Flag.withDescription('GitHub repository (owner/name) hosting the release asset')
    ),
  },
  Effect.fn(function* (flags) {
    const path = yield* Path.Path;
    const fixturesDir = yield* fixturesRoot(packageRoot);
    const outcome = yield* packFixtureArchive({
      fixturesDir,
      lockPath: path.join(packageRoot, FIXTURES_LOCK_FILE),
      outPath: flags.out,
      tag: flags.tag,
      repository: flags.repository,
    }).pipe(Effect.result);
    if (Result.isFailure(outcome)) {
      yield* Console.error(`fixtures pack failed: ${outcome.failure.message}`);
      return yield* exitWith(1);
    }
    yield* json(outcome.success);
  })
).pipe(
  Command.withDescription('Pack fixtures/ into a .tar.gz archive and write fixtures.lock.json')
);

const pricesSync = Command.make(
  'sync',
  {},
  Effect.fn(function* () {
    const path = yield* Path.Path;
    const outcome = yield* syncModelsDevPrices(
      firstTaskConfig.models,
      path.join(packageRoot, MODELS_DEV_PRICES_FILE)
    ).pipe(Effect.result);
    if (Result.isFailure(outcome)) {
      yield* Console.error(`prices sync failed: ${outcome.failure.message}`);
      return yield* exitWith(1);
    }
    yield* json(outcome.success);
  })
).pipe(Command.withDescription('Refresh models.dev.prices.json from https://models.dev/api.json'));

const prices = Command.make('prices').pipe(
  Command.withDescription('Manage model pricing snapshots from models.dev'),
  Command.withSubcommands([pricesSync])
);

const fixtures = Command.make('fixtures').pipe(
  Command.withDescription('Fetch or pack the external replay fixture archive'),
  Command.withSubcommands([fixturesFetch, fixturesPack])
);

Command.make('first-task').pipe(
  Command.withDescription('First-task end-to-end suite'),
  Command.withSubcommands([
    evalCases,
    preflight,
    plan,
    run,
    refresh,
    report,
    regrade,
    cache,
    fixtures,
    prices,
    findings,
    defects,
    cliDirect,
  ]),
  Command.run({ version: '0.0.0' }),
  Effect.provide(BunServices.layer),
  BunRuntime.runMain
);
