#!/usr/bin/env bun
/**
 * The first-task command line.
 *
 *   preflight                         what is true right now, as results/<batch>/preflight.json
 *   plan [filters] [--trials N]       the matrix and what it would cost
 *   run --mode live|record|replay     run planned cells, one row each
 *   report --batch <dir>              matrix.md next to a batch's rows.jsonl
 *   report --merge <dir,dir,...>      one matrix.md from the latest row per row ID of several batches
 *   regrade --batch <dir>             grade a batch's stored traces again, offline, and accept the result
 *   examples check|update|run         the published-examples inventory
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
import { firstTaskConfig } from './config';
import type { Row } from './domain';
import { EndpointsLive, LiveHttpClient } from './endpoints';
import { examplesCheck, examplesRun, examplesUpdate, ExamplesLive } from './examples/cli';
import { baseEnv, runCommand } from './examples/process';
import { fixturesRoot } from './fixtures/bundle';
import { restsOnReference, stampReference } from './fixtures/reference';
import { createLayout, installCli, packageRoot } from './hosts/home';
import { runCliDirect } from './hosts/cli-direct';
import {
  describeCases,
  estimateCost,
  observationCaseIds,
  planMatrix,
  renderCostEstimate,
  type PlanFilters,
  type PlannedCell,
} from './plan';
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
import { caseSourceHashOf, runCaseById, runPlannedCell, RUN_CASES } from './run/cells';
import { batchIdOf, rowContextOf, type BatchContext } from './run/context';
import { activationNote, defectGroups, renderDefects } from './run/defects';
import {
  findingsReport,
  MUTATION_TESTS,
  renderFindings,
  rowsForFindings,
  type MutationTestOutcome,
} from './run/findings';
import { regradeBatch } from './run/regrade';
import { batchProblems, committedBundleRowIds, reproducesLiveFailure } from './run/replay';
import { scrubJson } from './scan/index';
import { Endpoints } from './services';

const ROWS_FILE = 'rows.jsonl';
const REPORT_FILE = 'matrix.md';
const RESULTS_DIR = 'results';
const MERGED_DIR = 'merged';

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
    Flag.withDescription('Trials per cell; defaults to budget.trials'),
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
      Flag.withDescription('Do not install or examine the CLI hosts'),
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
    const report = yield* runPreflight(
      flags.skipHosts
        ? { checks: all.filter(id => id !== 'hosts'), allowMise: true }
        : { allowMise: true }
    ).pipe(Effect.provide(liveLayer));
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
    yield* flags.json
      ? json({
          totals: planned.totals,
          trials: planned.trials,
          diagnostics,
          estimate,
          cells: planned.cells.map(cell => ({
            rowId: cell.rowId,
            blocked: cell.blocked?.reason ?? null,
          })),
        })
      : Console.log(renderCostEstimate(planned, estimate));
    if (planned.cells.length === 0) yield* exitWith(1);
  })
).pipe(Command.withDescription('Print the matrix and its cost estimate, per trial count'));

const describeRow = (row: Row): string =>
  `${row.status.padEnd(8)} ${row.rowId}${
    row.blocked === null ? '' : `  [${row.blocked.reason}] ${row.blocked.detail.slice(0, 160)}`
  }${row.statusDetail === undefined ? '' : `  ${row.statusDetail.slice(0, 200)}`}${
    row.cost.amount === null ? '' : `  ${row.cost.currency} ${spendOf(row).toFixed(4)}`
  }`;

/** What the scanner refused is not written; the cell still gets its row, saying so. */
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

/** The preflight a batch needs: only the checks and models its runnable cells depend on. */
const batchPreflight = (cells: ReadonlyArray<PlannedCell>) => {
  const runnable = cells.filter(cell => cell.blocked === null);
  const usesJudge = runnable.some(cell => gateCaseOf(cell.case.id)?.usesJudge === true);
  const models = [
    ...new Set([
      ...runnable.flatMap(cell => (cell.model === null ? [] : [cell.model.label])),
      ...(usesJudge ? [firstTaskConfig.judge.model] : []),
    ]),
  ];
  const hosts = runnable.flatMap(cell =>
    cell.surface.kind === 'host'
      ? [{ host: cell.surface.host, condition: cell.surface.condition }]
      : []
  );
  const distinctHosts = hosts.filter(
    (pair, index) =>
      hosts.findIndex(other => other.host === pair.host && other.condition === pair.condition) ===
      index
  );
  const needsBackend = runnable.some(
    cell => cell.surface.kind !== 'host' || cell.case.composioLogin !== 'absent'
  );
  const checks: ReadonlyArray<CheckId> = [
    'repo',
    'credentials',
    ...(needsBackend ? (['environment', 'catalog', 'reference'] as const) : []),
    ...(models.length > 0 ? (['models'] as const) : []),
    ...(distinctHosts.length > 0 ? (['hosts'] as const) : []),
  ];
  return runPreflight({ checks, models, hosts: distinctHosts, allowMise: true });
};

const run = Command.make(
  'run',
  {
    mode: Flag.Literals('mode', ['live', 'record', 'replay']).pipe(
      Flag.withDescription(
        'live: real services; record: live and keep a replay bundle; replay: recorded only'
      ),
      Flag.withDefault('replay')
    ),
    ...filterFlags,
    batch: Flag.String('batch').pipe(
      Flag.withDescription('Batch directory name under results/; defaults to a new one'),
      Flag.optional
    ),
    skipPreflight: Flag.Boolean('skip-preflight').pipe(
      Flag.withDescription('Start cells without the preflight that would block unrunnable ones'),
      Flag.withDefault(false)
    ),
    maxCost: Flag.Finite('max-cost').pipe(
      Flag.withDescription(
        'Lower the batch cost cap for this run, in budget.currency; it never raises budget.maxBatchCost'
      ),
      Flag.optional
    ),
  },
  Effect.fn(function* (flags) {
    const path = yield* Path.Path;
    const mode = flags.mode;
    const { plan: planned, diagnostics } = planOf(flags);
    for (const line of diagnostics) yield* Console.error(`note: ${line}`);
    if (planned.cells.length === 0) {
      yield* Console.error('the filters match no planned cell');
      return yield* exitWith(1);
    }
    const startedAt = new Date(yield* Clock.currentTimeMillis).toISOString();
    const batchId = Option.getOrElse(flags.batch, () => batchIdOf(startedAt, mode));
    const results = yield* resultsRoot;
    const batchDir = path.join(results, batchId);
    const rowsFile = path.join(batchDir, ROWS_FILE);
    yield* Console.error(
      `${mode} batch ${batchId}: ${planned.cells.length} cell(s), ${planned.totals.blocked} blocked by config`
    );

    const live = mode === 'replay' ? null : yield* Layer.build(liveLayer);
    let report: PreflightReport | null = null;
    if (live !== null && !flags.skipPreflight) {
      yield* Console.error('preflight ...');
      report = yield* batchPreflight(planned.cells).pipe(Effect.provide(live));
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
      cells: planned.cells,
      budget: budgetFromConfig(Option.getOrUndefined(flags.maxCost)),
      rowContext: cell => rowContextOf(context, caseSourceHashOf(cell)),
      runCell: cell =>
        Effect.andThen(
          Console.error(`start    ${cell.rowId}`),
          runPlannedCell(cell, { context, live })
        ).pipe(
          Effect.map(row => stampReference(row, runCaseById(cell.case.id), context.reference))
        ),
      // What is printed is what was written: the scrubbed row, or the notice that replaced it.
      sink: row =>
        appendRow(rowsFile, row).pipe(
          Effect.as(row),
          Effect.catch(error => {
            const notice = withheld(row, error.message);
            return Effect.as(appendRow(rowsFile, notice), notice);
          }),
          Effect.flatMap(kept => Console.error(describeRow(scrubJson(kept))))
        ),
    });

    const written = latestRows(yield* readRows(rowsFile));
    const plannedIds = planned.cells.map(cell => cell.rowId);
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
    const problems = batchProblems({
      mode,
      // An observation is reported apart: for the exit status it ran and is not a failure.
      rows: finalRows.map(row => (isObservation(row) ? { ...row, status: 'passed' } : row)),
      indexedRowIds: mode === 'replay' ? yield* committedBundleRowIds(context.fixturesRoot) : [],
    });
    for (const problem of problems) yield* Console.error(`not green: ${problem}`);
    yield* json({
      batchId,
      mode,
      problems,
      rowsFile: path.relative(packageRoot, rowsFile),
      report: Result.isSuccess(reported) ? path.relative(packageRoot, reportFile) : null,
      counts: countRows(outcome.rows, planned.cells.length),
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
        traceRef: row.traceRef,
      })),
    });
    if (problems.length > 0 || Result.isFailure(reported)) yield* exitWith(1);
  }, Effect.scoped)
).pipe(Command.withDescription('Run planned cells and write one row per cell'));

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

const examples = Command.make('examples').pipe(
  Command.withDescription('The published-examples inventory'),
  Command.withSubcommands([
    Command.make(
      'check',
      {
        strict: Flag.Boolean('strict').pipe(
          Flag.withDescription('Also fail on blocks the lock does not hold yet'),
          Flag.withDefault(false)
        ),
      },
      Effect.fn(function* (flags) {
        yield* exitWith(yield* examplesCheck(flags.strict).pipe(Effect.provide(ExamplesLive)));
      })
    ).pipe(Command.withDescription('Compare the working tree with the lock')),
    Command.make(
      'update',
      {},
      Effect.fn(function* () {
        yield* exitWith(yield* examplesUpdate.pipe(Effect.provide(ExamplesLive)));
      })
    ).pipe(Command.withDescription('Rewrite the lock and coverage.md')),
    Command.make(
      'run',
      {
        only: Flag.String('only').pipe(
          Flag.withDescription(
            'Comma-separated run plan IDs, plan@model, or: typescript, python, cli, installer, offline, static. Any other name exits 2 and lists the valid ones'
          ),
          Flag.optional
        ),
        maxCost: Flag.Finite('max-cost').pipe(
          Flag.withDescription(
            'Stop starting model examples once this much is spent, in budget.currency; defaults to budget.maxBatchCost'
          ),
          Flag.optional
        ),
        staticReportOnly: Flag.Boolean('static-report-only').pipe(
          Flag.withDescription(
            'Print and record type-check failures without counting them in the exit code'
          ),
          Flag.withDefault(false)
        ),
      },
      Effect.fn(function* (flags) {
        const limits = Option.match(flags.maxCost, {
          onNone: () => ({}),
          onSome: maxCostUsd => ({ maxCostUsd }),
        });
        yield* exitWith(
          yield* examplesRun(listOf(flags.only), {
            ...limits,
            staticReportOnly: flags.staticReportOnly,
          }).pipe(Effect.provide(ExamplesLive))
        );
      })
    ).pipe(
      Command.withDescription(
        'Execute examples and type-check snippets, then refresh coverage.md. Exits 1 when an example or a type-check failed'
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
      const condition = host.conditions.includes('no-plugin') ? 'no-plugin' : 'default';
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

Command.make('first-task').pipe(
  Command.withDescription('First-task end-to-end suite'),
  Command.withSubcommands([
    preflight,
    plan,
    run,
    report,
    regrade,
    examples,
    findings,
    defects,
    cliDirect,
  ]),
  Command.run({ version: '0.0.0' }),
  Effect.provide(BunServices.layer),
  BunRuntime.runMain
);
