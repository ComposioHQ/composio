/**
 * The one place the examples package reads the suite config. Everything else in this
 * directory takes what it needs as a parameter, so the rules and checks can be tested with
 * fixture values and never name an environment variable or a version themselves.
 */
import { realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { Effect, FileSystem, Layer, Path } from 'effect';
import { type Provider, type SdkEntryPointId, firstTaskConfig } from '../../first-task/src/config';
import { Endpoints, HostError, ModelError, SdkDriverError } from '../../first-task/src/services';
import type { ClassifyContext } from './classify';
import { loadInventory, repoRoot } from './inventory';
import { baseEnv, run } from './process';
import {
  type RunTarget,
  RUN_GROUPS,
  checkSelection,
  runExamples,
  selectableIds,
  writeExampleRows,
} from './run';
import { typecheckPublished } from './typecheck';

export const classifyContext: ClassifyContext = {
  projectKeyEnv: firstTaskConfig.environment.projectKeyEnv,
  suppliedEnv: [
    firstTaskConfig.environment.projectKeyEnv,
    ...Object.values(firstTaskConfig.providers).map(provider => provider.credentialEnv),
  ],
};

const published = (id: SdkEntryPointId) => {
  const artifact = firstTaskConfig.sdkEntryPoints.find(entry => entry.id === id)?.artifact;
  return artifact?.kind === 'published'
    ? { package: artifact.package, version: artifact.version }
    : null;
};

export const runTarget: RunTarget = {
  environment: firstTaskConfig.environment.name,
  projectKeyEnv: firstTaskConfig.environment.projectKeyEnv,
  typescript: published('typescript'),
  python: published('python-sync'),
  cliReleaseTag: firstTaskConfig.cli.releaseTag,
  providerKeyEnv: (name: Provider) => firstTaskConfig.providers[name].credentialEnv,
  models: firstTaskConfig.models.map(model => ({
    label: model.label,
    provider: model.provider,
    catalogId: model.catalogId,
    unresolved:
      model.unresolved === undefined
        ? null
        : { reason: model.unresolved.reason, note: model.unresolved.note },
    price: model.price === null ? null : { input: model.price.input, output: model.price.output },
  })),
  userIdPrefix: firstTaskConfig.userIdPrefix,
  pythonVersion: firstTaskConfig.sdkRuntime.pythonVersion,
  timeoutSeconds: firstTaskConfig.budget.cellWallTimeSeconds,
};

const fromEnv = (name: string): string | null => {
  const value = process.env[name];
  return value === undefined || value === '' ? null : value;
};

/**
 * Live endpoints read from the process environment, for running the examples on their own
 * (`cli.ts run`, the live test). A batch runner provides its own `Endpoints` instead.
 */
export const EndpointsFromEnv: Layer.Layer<Endpoints> = Layer.succeed(
  Endpoints,
  Endpoints.of({
    mode: 'live',
    composioBaseUrl: firstTaskConfig.environment.composioBaseUrl,
    composioWebUrl: firstTaskConfig.environment.composioWebUrl,
    providerBaseUrl: provider => firstTaskConfig.providers[provider].baseUrl,
    providerCredential: provider => {
      const name = firstTaskConfig.providers[provider].credentialEnv;
      const value = fromEnv(name);
      return value === null
        ? Effect.fail(
            new ModelError({
              kind: 'missing-credential',
              model: provider,
              status: null,
              message: `${name} is not set`,
            })
          )
        : Effect.succeed(value);
    },
    composioProjectKey: Effect.suspend(() => {
      const name = firstTaskConfig.environment.projectKeyEnv;
      const value = fromEnv(name);
      return value === null
        ? Effect.fail(
            new SdkDriverError({
              entryPoint: 'example',
              operation: 'credential',
              message: `${name} is not set`,
            })
          )
        : Effect.succeed(value);
    }),
    composioUserKey: Effect.suspend(() => {
      const name = firstTaskConfig.environment.userKeyEnv;
      const value = fromEnv(name);
      return value === null
        ? Effect.fail(
            new HostError({
              host: 'example',
              kind: 'missing-credential',
              message: `${name} is not set`,
            })
          )
        : Effect.succeed(value);
    }),
  })
);

/**
 * Where the examples cache lives: outside the checkout, because an installed virtualenv is
 * not a source file and a 21 GB one inside the worktree is a trap for every tool that walks
 * it. The OS temp directory is the deterministic default (same machine, same path, so a warm
 * entry still hits), and `FIRST_TASK_EXAMPLES_CACHE` overrides it. `first-task cache prune`
 * reclaims entries nothing has used for a while.
 */
export const examplesCacheRoot = Effect.gen(function* () {
  const path = yield* Path.Path;
  const overridden = process.env.FIRST_TASK_EXAMPLES_CACHE;
  if (overridden !== undefined && overridden !== '') return path.resolve(overridden);
  return path.join(realpathSync(tmpdir()), 'composio-first-task-examples');
});

/** Where the examples package keeps its committed files, its cache and its run output. */
export const examplePaths = Effect.gen(function* () {
  const path = yield* Path.Path;
  const packageRoot = path.resolve(import.meta.dirname, '..');
  return {
    lock: path.join(packageRoot, 'examples', 'inventory.lock.json'),
    coverage: path.join(packageRoot, 'examples', 'coverage.md'),
    existingChecks: path.join(packageRoot, 'examples', 'existing-checks.md'),
    summary: path.join(packageRoot, 'examples', 'run-summary.json'),
    cache: yield* examplesCacheRoot,
    results: path.join(packageRoot, 'results'),
  };
});

/** The inventory of the working tree, classified with the suite's configuration. */
export const loadSuiteInventory = loadInventory(classifyContext).pipe(
  Effect.map(collected => ({
    inventory: collected.inventory,
    projections: collected.projections,
    generated: {
      apiOperations: collected.docsSurface.generatedOperations,
      components: collected.docsSurface.components.length,
    },
  }))
);
export type LoadedInventory = Effect.Success<typeof loadSuiteInventory>;

/** Per-run limits the caller may set. */
export interface SuiteRunLimits {
  /** Stop starting LLM executions once the run has spent this many USD. */
  readonly maxCostUsd?: number;
}

/** The `only` group of the published-dependency type-check. It yields results, not rows. */
const STATIC_GROUP = 'static';

/**
 * Runs examples as their own batch and appends the rows to `results/<batch>/rows.jsonl`.
 * `only` takes run plan IDs, `plan@model`, or: typescript, python, cli, installer, offline,
 * static. Any other name, or an empty list, fails with `UnknownSelectionError` before
 * anything runs.
 */
export const runSuiteExamples = (
  loaded: LoadedInventory,
  only?: ReadonlyArray<string>,
  limits: SuiteRunLimits = {}
) =>
  Effect.gen(function* () {
    yield* checkSelection(only, {
      groups: [...RUN_GROUPS, STATIC_GROUP],
      ids: selectableIds(loaded.inventory, runTarget),
    });
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const files = yield* examplePaths;
    const root = yield* repoRoot;
    const home = process.env.HOME ?? root;
    const head = yield* run({
      command: 'git',
      args: ['rev-parse', 'HEAD'],
      env: baseEnv(home),
      cwd: root,
      timeout: '20 seconds',
    });
    const repoSha = head.stdout.trim();
    const ranAt = new Date().toISOString();
    const batchId = `examples-${ranAt.replace(/[:.]/g, '-')}`;
    const located = firstTaskConfig.cli.binary;
    const binary =
      process.env[located.overrideEnv] ?? path.join(home, ...located.homeRelativePath.split('/'));
    const rows = yield* runExamples(loaded.inventory, {
      target: runTarget,
      batchId,
      repoSha,
      outDir: path.join(files.results, batchId, 'examples'),
      cacheDir: files.cache,
      cliBinary: (yield* fs.exists(binary)) ? binary : null,
      ...(only === undefined ? {} : { only }),
      // Without a tighter limit from the caller, the batch budget of the config bounds the run.
      maxCostUsd: limits.maxCostUsd ?? firstTaskConfig.budget.maxBatchCost,
    });
    const rowsFile = path.join(files.results, batchId, 'rows.jsonl');
    yield* writeExampleRows(rowsFile, rows);
    const checked =
      only === undefined || only.includes(STATIC_GROUP)
        ? yield* typecheckPublished(loaded.inventory, { target: runTarget, cacheDir: files.cache })
        : null;
    return { rows, batchId, repoSha, ranAt, rowsFile, checked };
  });
