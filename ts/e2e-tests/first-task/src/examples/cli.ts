/**
 * Command line for the examples inventory.
 *
 *   bun run src/examples/cli.ts check [--strict]   compare the working tree with the lock
 *   bun run src/examples/cli.ts update             rewrite the lock, coverage.md, existing-checks.md
 *   bun run src/examples/cli.ts run [--only a,b] [--max-cost usd]
 *                                                  execute examples, then refresh coverage.md
 *
 * --only takes run plan IDs, `plan@model` for one execution of an LLM example, or a group:
 * typescript, python, cli, installer, offline, static (the published-dependency type-check).
 * check exits 1 on an unclassified, disappeared or changed block and on a source group that
 * yields nothing; --strict also fails on a published block the lock does not hold yet and on
 * a runnable snippet that nothing executes.
 *
 * Every file written here goes through the scanner first, so the rows and reports can be
 * merged into a batch report and uploaded.
 */
import * as BunRuntime from '@effect/platform-bun/BunRuntime';
import * as BunServices from '@effect/platform-bun/BunServices';
import { Console, Effect, FileSystem, Layer, Option, Schema } from 'effect';
import { LiveHttpClient, ProvenOrigin } from '../endpoints';
import { scrubbedWrite } from '../scan/index';
import { RunSummary, mergeSummaries, renderCoverage, summarize } from './coverage';
import { renderExistingChecks } from './existing-checks';
import { checkLock, decodeLock, describeProblem, isFailure, serializeLock, toLock } from './lock';
import {
  EndpointsFromEnv,
  type LoadedInventory,
  type SuiteRunLimits,
  examplePaths,
  loadSuiteInventory,
  runSuiteExamples,
  runTarget,
} from './suite';

const readSummary = (file: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    return yield* fs
      .readFileString(file)
      .pipe(
        Effect.flatMap(Schema.decodeUnknownEffect(Schema.fromJsonString(RunSummary))),
        Effect.option,
        Effect.map(Option.getOrNull)
      );
  });

const report = (loaded: LoadedInventory) =>
  Console.log(
    JSON.stringify(
      {
        blocks: loaded.inventory.blocks.length,
        entries: loaded.inventory.entries.length,
        ...loaded.inventory.counts,
        manifest: loaded.inventory.manifest,
      },
      null,
      2
    )
  );

export const examplesCheck = (strict: boolean) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const files = yield* examplePaths;
    const loaded = yield* loadSuiteInventory;
    const lock = yield* fs.readFileString(files.lock).pipe(Effect.flatMap(decodeLock));
    const problems = checkLock(lock, loaded.inventory);
    const failures = problems.filter(problem => strict || isFailure(problem));
    for (const problem of problems) yield* Console.log(describeProblem(problem));
    yield* Console.log(
      `${loaded.inventory.blocks.length} blocks, ${loaded.inventory.entries.length} distinct; ` +
        `${failures.length} failure(s), ${problems.length - failures.length} notice(s)`
    );
    if (failures.length === 0) return 0;
    yield* Console.log(
      'Run `bun run src/examples/cli.ts update` once the differences are intended.'
    );
    return 1;
  });

const writeOutputs = (loaded: LoadedInventory, summary: RunSummary | null) =>
  Effect.gen(function* () {
    const files = yield* examplePaths;
    yield* scrubbedWrite(files.lock, serializeLock(toLock(loaded)));
    yield* scrubbedWrite(files.coverage, renderCoverage({ ...loaded, summary }));
    yield* scrubbedWrite(files.existingChecks, renderExistingChecks());
  });

export const examplesUpdate = Effect.gen(function* () {
  const files = yield* examplePaths;
  const loaded = yield* loadSuiteInventory;
  yield* writeOutputs(loaded, yield* readSummary(files.summary));
  yield* report(loaded);
  const unclassified = loaded.inventory.counts.byClassification.unclassified ?? 0;
  if (unclassified > 0) {
    yield* Console.log(`${unclassified} unclassified snippet(s): add a rule in classify.ts`);
  }
  return unclassified > 0 ? 1 : 0;
});

export const examplesRun = (only: ReadonlyArray<string> | undefined, limits: SuiteRunLimits = {}) =>
  Effect.gen(function* () {
    const files = yield* examplePaths;
    const loaded = yield* loadSuiteInventory;
    const { rows, repoSha, ranAt, rowsFile, checked } = yield* runSuiteExamples(
      loaded,
      only,
      limits
    );
    const ran = summarize(rows, { ranAt, repoSha, environment: runTarget.environment });
    const summary = mergeSummaries(
      yield* readSummary(files.summary),
      checked === null ? ran : { ...ran, static: { ranAt, results: checked } }
    );
    yield* scrubbedWrite(files.summary, { json: summary });
    yield* writeOutputs(loaded, summary);
    if (checked !== null) {
      const failed = checked.filter(result => result.status === 'failed');
      yield* Console.log(
        `published-dependency type-check: ${checked.length} snippets, ${failed.length} failing`
      );
    }
    for (const row of rows) {
      const failed = row.turns[0]?.checks.find(item => !item.passed && item.diagnostic !== true);
      const why = failed === undefined ? '' : `  [${failed.id}] ${failed.evidence.slice(0, 300)}`;
      const blocked = row.blocked === null ? '' : `  ${row.blocked.detail}`;
      yield* Console.log(`${row.status.padEnd(8)} ${row.case.id}${why}${blocked}`);
    }
    yield* Console.log(`rows: ${rowsFile}`);
    return rows.some(row => row.status === 'failed') ? 1 : 0;
  });

// Everything below runs only when this file is the entry point; `src/bin.ts` imports the commands.
const [command, ...flags] = import.meta.main ? process.argv.slice(2) : [];
const onlyAt = flags.indexOf('--only');
const only =
  onlyAt >= 0 ? (flags[onlyAt + 1] ?? '').split(',').filter(name => name !== '') : undefined;

const maxCostAt = flags.indexOf('--max-cost');
const maxCost = maxCostAt >= 0 ? Number(flags[maxCostAt + 1]) : Number.NaN;

const usage = Console.log(
  'Usage: bun run src/examples/cli.ts <check [--strict] | update | run [--only a,b] [--max-cost usd]>'
).pipe(Effect.as(2));

const program = Effect.gen(function* () {
  if (command === 'check') return yield* examplesCheck(flags.includes('--strict'));
  if (command === 'update') return yield* examplesUpdate;
  if (command === 'run') {
    return yield* examplesRun(only, Number.isFinite(maxCost) ? { maxCostUsd: maxCost } : {});
  }
  return yield* usage;
});

/**
 * What the examples commands run on, here and in `bin.ts`: the project key is handed out only
 * after the configured origin answered a keyless request, and a keyed request is never
 * redirected.
 */
export const ExamplesLive = ProvenOrigin.pipe(
  Layer.provide(EndpointsFromEnv),
  Layer.provideMerge(LiveHttpClient)
);

if (import.meta.main) {
  program.pipe(
    Effect.tap(code =>
      Effect.sync(() => {
        process.exitCode = code;
      })
    ),
    Effect.provide(ExamplesLive),
    Effect.provide(BunServices.layer),
    BunRuntime.runMain
  );
}
