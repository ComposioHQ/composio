/**
 * Runs published examples as written, plus explicitly marked examples from the workspace checkout.
 *
 * For each published run plan the exact published bytes are written into a project whose
 * dependencies are the published SDK release under test, type-checked there, then executed
 * through the SDK's public entry point. Source plans instead run their real checkout file and
 * type-check its workspace package. The process is given placeholder credentials and base URLs that
 * point at loopback proxies (proxy.ts); only the proxies hold real keys, and each forwards to
 * the single origin the suite's `Endpoints` name. One `Row` is produced per example.
 */
import { Data, Effect, FileSystem, Option, Path, Result, Schema } from 'effect';
import { HttpClient } from 'effect/http';
import type { ChildProcessSpawner } from 'effect/process';
import { firstTaskConfig, type Provider } from '../../first-task/src/config';
import { type BlockReason, type Check, Row, rowIdOf } from '../../first-task/src/domain';
import { appendRow } from '../../first-task/src/rows';
import { NO_COST, costOfPrice, money } from '../../first-task/src/model/pricing';
import { scrubbedWrite } from '../../first-task/src/scan/index';
import { Endpoints } from '../../first-task/src/services';
import {
  type Evidence,
  HackerNewsUser,
  assertExample,
  geminiModelIn,
  transcriptOf,
} from './assertions';
import { type CommandCheck, CliSurface, checkCommand, composioCommands } from './cli-check';
import { PYTHON_STDLIB_FALLBACK, pythonPackages, typescriptPackages } from './imports';
import type { ClassifiedBlock, Inventory } from './inventory';
import { type Entry, OFFLINE_DETAIL } from './model';
import {
  type ExampleWire,
  type ModelVariant,
  type PlannedModel,
  type RunPlan,
  AS_PUBLISHED,
  RUN_PLANS,
  selects,
  variantId,
  variantsOf,
} from './plan';
import { type Completed, baseEnv, run as runCommand, tail } from './process';
import {
  type CaptureProxy,
  type CapturedExchange,
  startCaptureProxy,
  OFFLINE_FIXTURE_LABEL,
  startOfflineFixture,
  substituteInUrl,
  substituteValue,
} from './proxy';

/** What the runner needs from the suite config. Built in suite.ts; fixtures in tests. */
export interface RunTarget {
  readonly environment: string;
  readonly projectKeyEnv: string;
  readonly typescript: { readonly package: string; readonly version: string } | null;
  readonly python: { readonly package: string; readonly version: string } | null;
  readonly cliReleaseTag: string;
  readonly providerKeyEnv: (name: Provider) => string;
  /** Every configured model, in config order: LLM examples are planned once per model. */
  readonly models: ReadonlyArray<PlannedModel>;
  /** The namespace every user ID the suite supplies sits in. */
  readonly userIdPrefix: string;
  /** The interpreter Python workspaces are created with. */
  readonly pythonVersion: string;
  readonly timeoutSeconds: number;
}

export interface RunOptions {
  readonly target: RunTarget;
  readonly batchId: string;
  readonly repoSha: string;
  /** Run artifacts go here, one directory per example. */
  readonly outDir: string;
  /** Installed dependencies are cached here between runs. */
  readonly cacheDir: string;
  /**
   * Plan IDs, `plan@model` for one execution of an LLM example, or a group: `typescript`,
   * `python`, `cli`, `installer`, `offline`. Everything runs when omitted. A name that is
   * none of these selects nothing here; `checkSelection` rejects it before a run starts.
   */
  readonly only?: ReadonlyArray<string>;
  /**
   * Once the model spend of this run reaches this many USD, the LLM executions still planned
   * become blocked rows instead of running.
   */
  readonly maxCostUsd?: number;
  /** The installed `composio` binary documented commands are checked against, if any. */
  readonly cliBinary: string | null;
}

export class ExampleRunError extends Data.TaggedError('first-task/examples/ExampleRunError')<{
  readonly example: string;
  readonly message: string;
  readonly cause?: unknown;
}> {}

/** The groups `only` takes: the runtime of a run plan, or one of the three other kinds of example. */
export const RUN_GROUPS = ['typescript', 'python', 'cli', 'installer', 'offline'] as const;

/** `only` named something that selects nothing, or named nothing at all. */
export class UnknownSelectionError extends Data.TaggedError(
  'first-task/examples/UnknownSelectionError'
)<{
  /** The names that are neither a group nor an ID, as given. Empty when `only` was empty. */
  readonly unknown: ReadonlyArray<string>;
  readonly groups: ReadonlyArray<string>;
  readonly ids: ReadonlyArray<string>;
  /** Says what was wrong and lists every valid name. */
  readonly message: string;
}> {}

type Services =
  | FileSystem.FileSystem
  | Path.Path
  | ChildProcessSpawner.ChildProcessSpawner
  | HttpClient.HttpClient
  | Endpoints;

/** Never a real credential: the proxies recognise it and the providers reject it. */
const PLACEHOLDER = 'first-task-placeholder-credential';

interface ModelRoute {
  /** The variable the example's model SDK reads its base URL from. */
  readonly baseUrlEnv: string;
  /** Appended to the proxy origin to form that base URL. */
  readonly basePath: string;
  /** The provider whose key variable the code reads; it receives the placeholder. */
  readonly keyOf: Provider;
  readonly credential: (key: string) => Record<string, string>;
}

const bearer = (key: string) => ({ authorization: `Bearer ${key}` });

/** Where each provider serves OpenAI chat completions, relative to its configured base URL. */
const CHAT_COMPLETIONS_ROOT: Readonly<Record<Provider, string>> = {
  openai: '/v1',
  openrouter: '/v1',
  anthropic: '/v1',
  gemini: '/v1beta/openai',
};

/**
 * How an example's model SDK is redirected to the proxy and how the proxy authenticates
 * upstream. `wire` is the SDK the code uses; `provider` is where this execution is sent,
 * which differs from the SDK's own provider only for a portable example.
 */
const routeOf = (wire: ExampleWire, provider: Provider): ModelRoute => {
  switch (wire) {
    case 'anthropic':
      return {
        baseUrlEnv: 'ANTHROPIC_BASE_URL',
        basePath: '',
        keyOf: 'anthropic',
        credential: key => ({ 'x-api-key': key }),
      };
    case 'openai':
      return {
        baseUrlEnv: 'OPENAI_BASE_URL',
        basePath: '/v1',
        keyOf: 'openai',
        credential: bearer,
      };
    case 'gemini':
      return {
        baseUrlEnv: 'GOOGLE_GEMINI_BASE_URL',
        basePath: '',
        keyOf: 'gemini',
        credential: key => ({ 'x-goog-api-key': key }),
      };
    case 'openai-chat':
      return {
        baseUrlEnv: 'OPENAI_BASE_URL',
        basePath: CHAT_COMPLETIONS_ROOT[provider],
        keyOf: 'openai',
        // Anthropic's compatibility endpoint takes either header; the others take the bearer.
        credential: key =>
          provider === 'anthropic' ? { 'x-api-key': key, ...bearer(key) } : bearer(key),
      };
  }
};

const check = (id: string, passed: boolean, evidence: string, diagnostic?: boolean): Check =>
  diagnostic === true ? { id, passed, evidence, diagnostic } : { id, passed, evidence };

const sha256 = (text: string): string => new Bun.CryptoHasher('sha256').update(text).digest('hex');

const Version = Schema.fromJsonString(Schema.Struct({ version: Schema.String }));
const Installed = Schema.fromJsonString(Schema.Record(Schema.String, Schema.String));
const PackageName = Schema.fromJsonString(Schema.Struct({ name: Schema.String }));

/** The real checkout file and package command selected for a source-marked plan. */
export interface CheckoutSource {
  readonly package: string;
  readonly packageDirectory: string;
  readonly file: string;
  readonly cwd: string;
  readonly typecheck: { readonly command: 'pnpm'; readonly args: ReadonlyArray<string> };
}

/**
 * The workspace choice, kept pure so source mode can be tested without installing anything or
 * calling a provider. Source examples in this repository keep their package manifest above `src`.
 */
export const checkoutSourceOf = (
  plan: Pick<RunPlan, 'source'> & Partial<Pick<RunPlan, 'blocks'>>,
  repoRoot: string
): CheckoutSource | null => {
  if (plan.source === undefined) return null;
  const relative = plan.blocks?.[0]?.path ?? '';
  const packagePath = relative.includes('/src/') ? relative.split('/src/')[0] : '';
  const at = (path: string): string => `${repoRoot.replace(/\/$/, '')}/${path}`;
  return {
    package: plan.source.package,
    packageDirectory: at(packagePath ?? ''),
    file: at(relative),
    cwd: repoRoot,
    typecheck: {
      command: 'pnpm',
      args: ['--filter', plan.source.package, 'typecheck'],
    },
  };
};

interface Workspace {
  readonly directory: string;
  /** Installed versions by package name; empty for a workspace checkout, which installs nothing. */
  readonly versions: Readonly<Record<string, string>>;
  /** The interpreter or runner that executes a snippet, with its leading arguments. */
  readonly execute: readonly [command: string, ...args: string[]];
  /** Non-null executes the real checkout file instead of a snippet written into `directory`. */
  readonly source: CheckoutSource | null;
}

const describeFailure = (step: string, result: Completed): string =>
  `${step} exited ${result.exitCode}: ${tail(result.stderr || result.stdout)}`;

const fail = (example: string, message: string) => (cause: unknown) =>
  new ExampleRunError({ example, message, cause });

/**
 * Validate a source plan's checkout, or prepare the published packages any other plan needs.
 * Published workspaces are reused between runs: the directory name is a hash of the requested
 * dependencies, and installed versions are read back from it.
 */
export const workspace = (
  plan: Pick<RunPlan, 'id' | 'runtime' | 'packages'> & Partial<Pick<RunPlan, 'blocks' | 'source'>>,
  options: Pick<RunOptions, 'target' | 'cacheDir'>
): Effect.Effect<
  Workspace,
  ExampleRunError,
  FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner
> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const source = checkoutSourceOf(plan, path.resolve(import.meta.dirname, '../../../..'));
    if (source !== null) {
      // This is the source-mode install check: the real entrypoint and its named workspace
      // package must exist. Nothing is copied and no published dependency is installed.
      yield* fs
        .readFileString(source.file)
        .pipe(Effect.mapError(fail(plan.id, `workspace source ${source.file} is not readable`)));
      const manifest = yield* fs
        .readFileString(path.join(source.packageDirectory, 'package.json'))
        .pipe(
          Effect.flatMap(Schema.decodeUnknownEffect(PackageName)),
          Effect.mapError(
            fail(plan.id, `workspace package ${source.package} has no readable package.json`)
          )
        );
      if (manifest.name !== source.package) {
        return yield* new ExampleRunError({
          example: plan.id,
          message: `workspace package manifest names ${manifest.name}, not ${source.package}`,
        });
      }
      return {
        directory: options.cacheDir,
        versions: {},
        execute: ['bun', 'run'],
        source,
      };
    }
    const sdk = plan.runtime === 'typescript' ? options.target.typescript : options.target.python;
    if (sdk === null) {
      return yield* new ExampleRunError({
        example: plan.id,
        message: `the config names no published ${plan.runtime} SDK release`,
      });
    }
    const home = process.env.HOME ?? options.cacheDir;
    const requested =
      plan.runtime === 'typescript'
        ? {
            [sdk.package]: sdk.version,
            '@types/node': 'latest',
            ...Object.fromEntries(plan.packages.map(name => [name, 'latest'])),
          }
        : {
            [sdk.package]: sdk.version,
            mypy: 'latest',
            ...Object.fromEntries(plan.packages.map(name => [name, 'latest'])),
          };
    const prefix = plan.runtime === 'typescript' ? 'ts' : 'py';
    const directory = path.join(
      options.cacheDir,
      `${prefix}-${sha256(JSON.stringify(requested)).slice(0, 12)}`
    );
    const marker = path.join(directory, 'installed.json');
    const execute: Workspace['execute'] =
      plan.runtime === 'typescript'
        ? ['bun', 'run']
        : [
            'uv',
            'run',
            '--no-project',
            '--python',
            path.join(directory, '.venv', 'bin', 'python'),
            'python',
          ];
    const cached = yield* fs
      .readFileString(marker)
      .pipe(Effect.flatMap(Schema.decodeUnknownEffect(Installed)), Effect.option);
    if (Option.isSome(cached)) return { directory, versions: cached.value, execute, source: null };

    yield* fs
      .makeDirectory(directory, { recursive: true })
      .pipe(Effect.mapError(fail(plan.id, 'cannot create workspace')));
    const run = (command: string, args: ReadonlyArray<string>) =>
      runCommand({ command, args, env: baseEnv(home), cwd: directory, timeout: '10 minutes' }).pipe(
        Effect.mapError(fail(plan.id, `could not run ${command}`)),
        Effect.filterOrFail(
          result => result.exitCode === 0,
          result =>
            new ExampleRunError({
              example: plan.id,
              message: describeFailure(`${command} ${args.join(' ')}`, result),
            })
        )
      );
    const versions: Record<string, string> = {};
    if (plan.runtime === 'typescript') {
      yield* fs
        .writeFileString(
          path.join(directory, 'package.json'),
          `${JSON.stringify({ name: 'first-task-published-example', private: true, type: 'module', dependencies: requested }, null, 2)}\n`
        )
        .pipe(Effect.mapError(fail(plan.id, 'cannot write package.json')));
      yield* run('bun', ['install']);
      for (const name of Object.keys(requested)) {
        const manifest = yield* fs
          .readFileString(path.join(directory, 'node_modules', name, 'package.json'))
          .pipe(
            Effect.flatMap(Schema.decodeUnknownEffect(Version)),
            Effect.mapError(fail(plan.id, `${name} is not installed`))
          );
        versions[name] = manifest.version;
      }
    } else {
      const python = path.join(directory, '.venv', 'bin', 'python');
      yield* run('uv', ['venv', '--python', options.target.pythonVersion, '.venv']);
      yield* run('uv', [
        'pip',
        'install',
        '--python',
        python,
        ...Object.entries(requested).map(([name, version]) =>
          version === 'latest' ? name : `${name}==${version}`
        ),
      ]);
      const frozen = yield* run('uv', ['pip', 'freeze', '--python', python]);
      const wanted = new Set(
        Object.keys(requested).map(name => name.toLowerCase().replaceAll('_', '-'))
      );
      for (const line of frozen.stdout.split('\n')) {
        const [name = '', version = ''] = line.trim().split('==');
        if (wanted.has(name.toLowerCase().replaceAll('_', '-'))) versions[name] = version;
      }
    }
    yield* fs
      .writeFileString(marker, `${JSON.stringify(versions, null, 2)}\n`)
      .pipe(Effect.mapError(fail(plan.id, 'cannot record installed versions')));
    return { directory, versions, execute, source: null };
  });

/** Packages a snippet imports that the workspace does not hold: they would resolve from the checkout. */
const undeclaredImports = (
  plan: RunPlan,
  code: string,
  versions: Readonly<Record<string, string>>
): ReadonlyArray<string> =>
  plan.runtime !== 'typescript'
    ? []
    : typescriptPackages(code).filter(name => versions[name] === undefined);

interface Located {
  readonly blocks: ReadonlyArray<ClassifiedBlock>;
  readonly problems: ReadonlyArray<string>;
}

const locate = (plan: RunPlan, inventory: Inventory): Located => {
  const blocks: Array<ClassifiedBlock> = [];
  const problems: Array<string> = [];
  for (const selector of plan.blocks) {
    const matches = inventory.blocks.filter(item => selects(selector, item.block));
    const [only] = matches;
    if (matches.length === 1 && only !== undefined) blocks.push(only);
    else
      problems.push(
        `${selector.path} [${selector.language}] containing "${selector.contains}" matches ${matches.length} blocks`
      );
  }
  return { blocks, problems };
};

interface Execution {
  readonly result: Completed;
  readonly backend: ReadonlyArray<CapturedExchange>;
  readonly model: ReadonlyArray<CapturedExchange>;
  /** Model IDs the code itself put on the wire, before any override. */
  readonly modelsInCode: ReadonlyArray<string>;
}

interface ExecuteParams {
  readonly plan: RunPlan;
  readonly options: RunOptions;
  readonly workspace: Workspace;
  /** Scratch space for HOME and other runtime output; never the checkout source directory. */
  readonly directory: string;
  readonly cwd: string;
  readonly file: string;
  /** Null runs the snippet against the offline fixture: no key, nothing forwarded. */
  readonly projectKey: string | null;
  readonly modelKey: string | null;
  readonly variant: ModelVariant | null;
  /** The hard-coded user ID the backend proxy replaces, and what it puts there. */
  readonly user: { readonly from: string; readonly to: string } | null;
}

/** Starts the proxies, runs the snippet with placeholder credentials, returns what passed through. */
const execute = (params: ExecuteParams): Effect.Effect<Execution, ExampleRunError, Services> =>
  Effect.scoped(
    Effect.gen(function* () {
      const { plan, options, variant, user } = params;
      const endpoints = yield* Endpoints;
      const path = yield* Path.Path;
      const fs = yield* FileSystem.FileSystem;
      const home = path.join(params.directory, 'home');
      yield* fs
        .makeDirectory(home, { recursive: true })
        .pipe(Effect.mapError(fail(plan.id, 'cannot create home')));
      const [command, ...leading] = params.workspace.execute;
      const spawn = (env: Record<string, string>) =>
        runCommand({
          command,
          args: [...leading, params.file],
          env: { ...baseEnv(home), PYTHONDONTWRITEBYTECODE: '1', ...env },
          cwd: params.cwd,
          timeout: `${options.target.timeoutSeconds} seconds`,
        }).pipe(Effect.mapError(fail(plan.id, 'the example did not run to completion')));

      if (params.projectKey === null) {
        const fixture = yield* startOfflineFixture.pipe(
          Effect.mapError(fail(plan.id, 'cannot start the offline fixture'))
        );
        const result = yield* spawn({
          COMPOSIO_BASE_URL: fixture.baseUrl,
          OPENAI_BASE_URL: fixture.baseUrl,
          ANTHROPIC_BASE_URL: fixture.baseUrl,
          GOOGLE_GEMINI_BASE_URL: fixture.baseUrl,
        });
        return { result, backend: fixture.exchanges(), model: [], modelsInCode: [] };
      }

      const backend = yield* startCaptureProxy({
        upstream: endpoints.composioBaseUrl,
        placeholder: PLACEHOLDER,
        credentialHeaders: { 'x-api-key': params.projectKey },
        ...(user === null
          ? {}
          : {
              rewrite: (_path: string, body: unknown) => substituteValue(body, user.from, user.to),
              rewriteUrl: (url: string) => substituteInUrl(url, user.from, user.to),
            }),
      }).pipe(Effect.mapError(fail(plan.id, 'cannot start the backend proxy')));
      const env: Record<string, string> = {
        [options.target.projectKeyEnv]: PLACEHOLDER,
        COMPOSIO_BASE_URL: backend.baseUrl,
      };
      let model: CaptureProxy | null = null;
      const modelsInCode: Array<string> = [];
      if (plan.model !== null && variant !== null && params.modelKey !== null) {
        const route = routeOf(plan.model.wire, variant.provider);
        const override = variant.override;
        model = yield* startCaptureProxy({
          upstream: endpoints.providerBaseUrl(variant.provider),
          placeholder: PLACEHOLDER,
          credentialHeaders: route.credential(params.modelKey),
          rewrite: (_path: string, body: unknown) => {
            if (typeof body !== 'object' || body === null || !('model' in body)) return body;
            if (typeof body.model === 'string') modelsInCode.push(body.model);
            return override === null ? body : { ...body, model: override };
          },
          // Gemini names the model in the path, so the override is applied there.
          rewriteUrl: (url: string) => {
            const inPath = geminiModelIn(url);
            if (inPath === null) return url;
            modelsInCode.push(inPath);
            return override === null
              ? url
              : url.replace(`/models/${inPath}:`, `/models/${override}:`);
          },
        }).pipe(Effect.mapError(fail(plan.id, 'cannot start the model proxy')));
        env[options.target.providerKeyEnv(route.keyOf)] = PLACEHOLDER;
        env[route.baseUrlEnv] = `${model.baseUrl}${route.basePath}`;
      }
      const result = yield* spawn(env);
      return {
        result,
        backend: backend.exchanges(),
        model: model?.exchanges() ?? [],
        modelsInCode,
      };
    })
  );

const emptyUsage = {
  modelCalls: 0,
  toolCalls: 0,
  inputTokens: 0,
  outputTokens: 0,
  toolOutputBytes: 0,
};

interface Outcome {
  readonly caseId: string;
  readonly language: string;
  readonly sourceHash: string;
  readonly status: Row['status'];
  readonly blocked: Row['blocked'];
  readonly checks: ReadonlyArray<Check>;
  readonly artifacts: Readonly<Record<string, string>>;
  readonly model: Row['model'];
  readonly dependencies: Row['dependencies'];
  readonly usage: Row['usage'];
  readonly cost: Row['cost'];
  readonly wallMs: number;
  readonly traceRef: string | null;
  readonly rerun: string;
  readonly cliExitStatus: number | null;
}

/** USD for the tokens an execution used: the provider's report, or the config's price table. */
const costOfExecution = (
  variant: ModelVariant | null,
  usage: {
    readonly inputTokens: number;
    readonly outputTokens: number;
    readonly reportedCost?: number;
  }
): Row['cost'] => (variant === null ? NO_COST : costOfPrice(usage, variant.price));

const rowOf = (
  outcome: Outcome,
  options: RunOptions,
  mode: Row['mode'],
  startedAt: string
): Row => {
  const deciding = outcome.checks.filter(item => item.diagnostic !== true);
  const passed = outcome.status === 'passed';
  const has = (id: string): boolean | null => deciding.find(item => item.id === id)?.passed ?? null;
  const setup = [has('install'), has('typecheck')].filter(value => value !== null);
  return {
    rowId: rowIdOf({
      caseId: outcome.caseId,
      environment: options.target.environment,
      surface: { kind: 'example', language: outcome.language },
      modelLabel: outcome.model?.label ?? null,
      trial: 1,
    }),
    batchId: options.batchId,
    startedAt,
    mode,
    repoSha: options.repoSha,
    case: { id: outcome.caseId, split: 'diagnostic', sourceHash: outcome.sourceHash },
    environment: options.target.environment,
    surface: { kind: 'example', language: outcome.language },
    model: outcome.model,
    trial: 1,
    status: outcome.status,
    blocked: outcome.blocked,
    turns:
      outcome.checks.length === 0
        ? []
        : [
            {
              turn: 1,
              passed,
              checks: [...outcome.checks],
              firstFailedOperation: deciding.find(item => !item.passed)?.id ?? null,
            },
          ],
    firstAttempt: passed,
    recovered: false,
    funnel: {
      setup: setup.length === 0 ? null : setup.every(Boolean),
      discovery: null,
      correctTool: has('tool-call'),
      execution: has('tool-response') ?? has('tool-result') ?? has('exit-zero'),
      groundedAnswer: has('answer-agrees'),
    },
    artifacts: { ...outcome.artifacts },
    dependencies: outcome.dependencies,
    timing: { wallMs: outcome.wallMs, firstCorrectAnswerMs: passed ? outcome.wallMs : null },
    usage: outcome.usage,
    cost: outcome.cost,
    cliExitStatus: outcome.cliExitStatus,
    traceRef: outcome.traceRef,
    rerun: outcome.rerun,
  };
};

const verdict = (checks: ReadonlyArray<Check>): Row['status'] =>
  checks.filter(item => item.diagnostic !== true).every(item => item.passed) ? 'passed' : 'failed';

const fetchHackerNewsUser = (
  username: string
): Effect.Effect<HackerNewsUser | string, never, HttpClient.HttpClient> =>
  HttpClient.get(
    `https://hacker-news.firebaseio.com/v0/user/${encodeURIComponent(username)}.json`
  ).pipe(
    Effect.flatMap(response => response.json),
    Effect.flatMap(Schema.decodeUnknownEffect(HackerNewsUser)),
    Effect.timeout('20 seconds'),
    Effect.catch(() =>
      Effect.succeed(
        'hacker-news.firebaseio.com could not be read, so nothing independent was compared'
      )
    )
  );

const MODEL_REFUSED =
  /not[ _]found|does not exist|invalid model|unknown model|not supported|deprecated|do(?:es)? not have access|no endpoints found/i;

/** Whether the provider rejected the model ID itself, as opposed to anything else in the request. */
const modelRejected = (exchanges: ReadonlyArray<CapturedExchange>): CapturedExchange | undefined =>
  exchanges.find(
    item =>
      (item.status === 404 || item.status === 400 || item.status === 403) &&
      /model/i.test(item.responseText) &&
      MODEL_REFUSED.test(item.responseText)
  );

const bareModel = (id: string): string =>
  (
    id
      .toLowerCase()
      .replace(/^models\//, '')
      .split('/')
      .at(-1) ?? id
  ).replace(/:.*$/, '');

/** A dated or suffixed snapshot of the advertised ID is the same model. */
export const sameModel = (advertised: string, observed: string): boolean =>
  bareModel(observed).startsWith(bareModel(advertised));

type Block = NonNullable<Row['blocked']>;

/**
 * The block behind a provider refusal that says nothing about the example: the key was
 * refused, a configured model is not served, the provider is failing, or it answered as a
 * different model. A refusal of the request the example built is not a block; it is graded.
 */
export const providerBlock = (
  variant: ModelVariant,
  exchanges: ReadonlyArray<CapturedExchange>,
  observed: ReadonlyArray<string>
): Block | null => {
  const refused = exchanges.find(item => item.status >= 400);
  const evidenceOf = (item: CapturedExchange) =>
    `HTTP ${item.status} ${item.method} ${item.path}: ${tail(item.responseText, 300)}`;
  const block = (reason: BlockReason, detail: string, item: CapturedExchange): Block => ({
    reason,
    detail,
    evidence: evidenceOf(item),
  });
  if (refused !== undefined) {
    // Some refusals name the model by its ID only: "function tools are not supported for <id>".
    const namesOverride =
      variant.override !== null &&
      refused.status === 400 &&
      refused.responseText.includes(variant.override) &&
      MODEL_REFUSED.test(refused.responseText);
    const aboutModel = modelRejected([refused]) !== undefined || namesOverride;
    if (refused.status === 401 || (refused.status === 403 && !aboutModel)) {
      return block(
        'missing-credential',
        `${variant.provider} refused the key it was sent (HTTP ${refused.status})`,
        refused
      );
    }
    if (variant.override !== null && aboutModel) {
      return block(
        'model-unavailable',
        `${variant.override} is the catalog ID the config holds for ${variant.label} and ${variant.provider} refused it at inference`,
        refused
      );
    }
    if (refused.status === 429 || refused.status >= 500) {
      return block(
        'model-unavailable',
        `${variant.provider} answered HTTP ${refused.status}: rate limit or provider failure`,
        refused
      );
    }
    return null;
  }
  const advertised = variant.override;
  const other = advertised === null ? undefined : observed.find(id => !sameModel(advertised, id));
  return advertised === null || other === undefined
    ? null
    : {
        reason: 'model-silent-fallback',
        detail: `asked for ${advertised} and ${variant.provider} answered as ${other}`,
        evidence: `observed model IDs: ${[...new Set(observed)].join(', ')}`,
      };
};

/** What one snippet needs before it runs, however it was selected. */
interface Subject {
  readonly plan: RunPlan;
  readonly variant: ModelVariant | null;
  readonly located: Located;
  /** True runs against the offline fixture: no key is read and nothing is forwarded. */
  readonly offline: boolean;
  /** Model spend of the run so far against its cap, when it has one. */
  readonly budget: { readonly spent: number; readonly cap: number } | null;
}

/** Type-check results by plan, so the executions of one LLM example check its bytes once. */
type TypecheckMemo = Map<string, ReadonlyArray<Check>>;

const runPlan = (
  subject: Subject,
  options: RunOptions,
  memo: TypecheckMemo
): Effect.Effect<Outcome, never, Services> =>
  Effect.gen(function* () {
    const { plan, variant, located, offline } = subject;
    const started = Date.now();
    const endpoints = yield* Endpoints;
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const language = plan.runtime;
    const id = variantId(plan, variant);
    const code = located.blocks.map(item => item.block.code).join('\n\n');
    const sourceHash = sha256(code);
    const modelOf = (requestedId: string, observedId: string | null): Row['model'] =>
      variant === null
        ? null
        : {
            label: variant.label,
            provider: variant.provider,
            requestedId,
            advertisedId: variant.override,
            observedId,
          };
    const base = {
      caseId: `example.${plan.id}`,
      language,
      sourceHash,
      blocked: null,
      model: modelOf(variant?.override ?? variant?.label ?? '', null),
      dependencies: {
        model: variant === null ? 'none' : 'real',
        backend: offline ? 'fake' : 'real',
        judge: 'none',
      } as Row['dependencies'],
      usage: emptyUsage,
      cost: NO_COST,
      traceRef: null,
      rerun: `bun run src/bin.ts run --only ${id}`,
      cliExitStatus: null,
    };
    const checks: Array<Check> = [];
    const user =
      plan.userId.kind !== 'hard-coded-session'
        ? null
        : {
            from: plan.userId.value,
            to: `${options.target.userIdPrefix}ex-${sha256(`${options.batchId}/${plan.id}`).slice(0, 16)}`,
          };
    const context = [
      plan.source !== undefined
        ? `the real checkout entrypoint runs with workspace package ${plan.source.package}; no published package is installed`
        : located.blocks.length > 1
          ? `${located.blocks.length} blocks joined in page order with one blank line`
          : 'the file is the published block, byte for byte',
      ...(user === null
        ? []
        : [
            `the backend proxy replaced the hard-coded user ID "${user.from}" with "${user.to}" in every request`,
          ]),
      ...(variant === null || variant.override === null
        ? []
        : [
            `the model proxy replaced the model ID in every request with ${variant.override} (config label ${variant.label})`,
          ]),
      ...(offline ? [OFFLINE_FIXTURE_LABEL] : []),
    ];
    const artifacts: Record<string, string> = {
      plan: plan.id,
      sources: located.blocks
        .map(item => `${item.block.path}#${item.block.index}@${item.sha256.slice(0, 12)}`)
        .join(', '),
      suppliedContext: context.join('; '),
      userId:
        plan.userId.kind === 'none'
          ? 'none'
          : plan.userId.kind === 'hard-coded-stateless'
            ? `hard-coded "${plan.userId.value}" (stateless direct execution of a no-auth tool)`
            : `hard-coded "${plan.userId.value}", sent as "${user?.to ?? ''}"`,
      ...(variant === null
        ? {}
        : {
            modelOverride:
              variant.override === null
                ? 'none'
                : `${variant.override} (config label ${variant.label}), applied in the proxy; the code is unchanged`,
          }),
    };
    const finish = (
      status: Row['status'],
      blocked: Row['blocked'] = null,
      extra: Partial<Outcome> = {}
    ): Outcome => ({
      ...base,
      status,
      checks,
      artifacts,
      wallMs: Date.now() - started,
      ...extra,
      blocked,
    });

    checks.push(
      check(
        'locate',
        located.problems.length === 0,
        located.problems.length === 0 ? (artifacts.sources ?? '') : located.problems.join('; ')
      )
    );
    if (located.problems.length > 0) return finish('failed');

    if (variant !== null && variant.unavailable !== null) {
      return finish('blocked', {
        reason: variant.unavailable.reason,
        detail: `${variant.label} has no catalog ID in the config, so no request was sent`,
        evidence: variant.unavailable.detail,
      });
    }

    if (variant !== null && subject.budget !== null && subject.budget.spent >= subject.budget.cap) {
      return finish('blocked', {
        reason: 'budget-exhausted',
        detail:
          'the run had spent its cap of ' +
          money(firstTaskConfig.budget.currency, subject.budget.cap) +
          ' on model calls before this execution',
        evidence: 'spent ' + money(firstTaskConfig.budget.currency, subject.budget.spent),
      });
    }

    let projectKey: string | null = null;
    if (!offline) {
      const held = yield* Effect.option(endpoints.composioProjectKey);
      if (Option.isNone(held)) {
        return finish('blocked', {
          reason: 'missing-credential',
          detail: `${options.target.projectKeyEnv} is not set`,
          evidence: 'Endpoints.composioProjectKey failed',
        });
      }
      projectKey = held.value;
    }
    let modelKey: string | null = null;
    if (variant !== null) {
      const credential = yield* Effect.option(endpoints.providerCredential(variant.provider));
      if (Option.isNone(credential)) {
        return finish('blocked', {
          reason: 'missing-credential',
          detail: `${options.target.providerKeyEnv(variant.provider)} is not set`,
          evidence: `Endpoints.providerCredential(${variant.provider}) failed`,
        });
      }
      modelKey = credential.value;
    }

    const prepared = yield* Effect.result(workspace(plan, options));
    if (Result.isFailure(prepared)) {
      checks.push(check('install', false, prepared.failure.message));
      return finish('failed');
    }
    const space = prepared.success;
    const undeclared = space.source === null ? undeclaredImports(plan, code, space.versions) : [];
    const versions =
      space.source === null
        ? Object.entries(space.versions)
            .map(([name, version]) => `${name}@${version}`)
            .join(', ')
        : `workspace checkout; source package ${space.source.package}; no published packages installed`;
    artifacts.versions = versions;
    checks.push(
      check(
        'install',
        undeclared.length === 0,
        undeclared.length === 0
          ? versions
          : `imports ${undeclared.join(', ')}, which the plan does not install`
      )
    );
    if (undeclared.length > 0) return finish('failed');

    const directory = path.join(
      space.directory,
      space.source === null ? 'runs' : 'source-runs',
      id
    );
    const file =
      space.source?.file ??
      path.join(directory, plan.runtime === 'typescript' ? 'snippet.ts' : 'snippet.py');
    const out = path.join(options.outDir, id);
    const prepare = Effect.gen(function* () {
      yield* fs.remove(directory, { recursive: true, force: true });
      yield* fs.makeDirectory(directory, { recursive: true });
      yield* fs.makeDirectory(out, { recursive: true });
      if (space.source === null) {
        yield* fs.writeFileString(file, code);
        if (plan.runtime === 'typescript') {
          yield* fs.writeFileString(
            path.join(directory, 'tsconfig.json'),
            JSON.stringify({
              compilerOptions: {
                target: 'es2022',
                module: 'esnext',
                moduleResolution: 'bundler',
                strict: true,
                skipLibCheck: true,
                noEmit: true,
                // Only the workspace's own type packages: nothing from the checkout above it.
                types: ['node'],
                typeRoots: [path.join(space.directory, 'node_modules', '@types')],
              },
              files: ['snippet.ts'],
            })
          );
        }
      }
    });
    const written = yield* Effect.result(prepare);
    if (Result.isFailure(written)) {
      checks.push(
        check('typecheck', false, `cannot write the snippet: ${written.failure.message}`)
      );
      return finish('failed');
    }
    artifacts.contentSha256 = sourceHash;

    const tool = (command: string, args: ReadonlyArray<string>, cwd = directory) =>
      runCommand({
        command,
        args,
        env: baseEnv(process.env.HOME ?? directory),
        cwd,
        timeout: '5 minutes',
      }).pipe(Effect.result);
    const typecheck = Effect.gen(function* () {
      const results: Array<Check> = [];
      if (space.source !== null) {
        const { command, args } = space.source.typecheck;
        const typed = yield* tool(command, args, space.source.cwd);
        const ok = Result.isSuccess(typed) && typed.success.exitCode === 0;
        results.push(
          check(
            'typecheck',
            ok,
            Result.isFailure(typed)
              ? typed.failure.message
              : ok
                ? `${command} ${args.join(' ')} clean against the workspace checkout`
                : tail(typed.success.stdout || typed.success.stderr, 600)
          )
        );
        return results;
      }
      if (plan.runtime === 'typescript') {
        const tsc = path.resolve(import.meta.dirname, '../node_modules/.bin/tsc');
        const typed = yield* tool(tsc, ['-p', path.join(directory, 'tsconfig.json')]);
        const ok = Result.isSuccess(typed) && typed.success.exitCode === 0;
        results.push(
          check(
            'typecheck',
            ok,
            Result.isFailure(typed)
              ? typed.failure.message
              : ok
                ? `tsc --noEmit clean against ${versions}`
                : tail(typed.success.stdout || typed.success.stderr, 600)
          )
        );
        return results;
      }
      const [command, ...args] = space.execute;
      const compiled = yield* tool(command, [...args, '-m', 'py_compile', file]);
      const ok = Result.isSuccess(compiled) && compiled.success.exitCode === 0;
      results.push(
        check(
          'typecheck',
          ok,
          Result.isFailure(compiled)
            ? compiled.failure.message
            : ok
              ? `py_compile clean against ${versions}`
              : tail(compiled.success.stderr, 600)
        )
      );
      const typed = yield* tool(command, [
        ...args,
        '-m',
        'mypy',
        '--no-error-summary',
        '--no-color-output',
        file,
      ]);
      const clean = Result.isSuccess(typed) && typed.success.exitCode === 0;
      // The docs' own Python check tolerates errors that are not about the SDK, so this never decides.
      results.push(
        check(
          'mypy',
          clean,
          Result.isFailure(typed)
            ? typed.failure.message
            : clean
              ? 'mypy clean'
              : tail(typed.success.stdout, 600),
          true
        )
      );
      return results;
    });
    const typed = memo.get(plan.id) ?? (yield* typecheck);
    memo.set(plan.id, typed);
    checks.push(...typed);
    if (checks.some(item => item.id === 'typecheck' && !item.passed)) return finish('failed');

    const run = yield* execute({
      plan,
      options,
      workspace: space,
      directory,
      cwd: space.source?.cwd ?? directory,
      file,
      projectKey,
      modelKey,
      variant,
      user,
    }).pipe(Effect.result);
    if (Result.isFailure(run)) {
      checks.push(check('exit-zero', false, run.failure.message));
      return finish('failed');
    }
    const { result, backend, model, modelsInCode } = run.success;
    const wire = plan.model?.wire ?? null;
    const transcript = wire === null ? null : transcriptOf(wire, model);
    const literal = modelsInCode[0] ?? 'unknown';
    if (variant !== null) artifacts.modelInExample = literal;

    // Trace files quote child output and exchange bodies, so each goes through the scanner.
    const save = Effect.all(
      [
        scrubbedWrite(
          path.join(out, plan.runtime === 'typescript' ? 'snippet.ts' : 'snippet.py'),
          code
        ),
        scrubbedWrite(path.join(out, 'stdout.txt'), result.stdout),
        scrubbedWrite(path.join(out, 'stderr.txt'), result.stderr),
        scrubbedWrite(path.join(out, 'backend-exchanges.json'), { json: backend }),
        scrubbedWrite(path.join(out, 'model-exchanges.json'), { json: model }),
      ],
      { discard: true }
    );
    const saved = yield* Effect.result(save);
    if (Result.isFailure(saved)) artifacts.traceNotSaved = saved.failure.message;

    const usage = {
      modelCalls: transcript?.calls ?? 0,
      toolCalls: backend.filter(item => item.path.includes('/execute')).length,
      inputTokens: transcript?.inputTokens ?? 0,
      outputTokens: transcript?.outputTokens ?? 0,
      ...(transcript?.reportedCost == null ? {} : { reportedCost: transcript.reportedCost }),
      toolOutputBytes: backend
        .filter(item => item.path.includes('/execute'))
        .reduce((total, item) => total + item.responseText.length, 0),
    };
    const ran: Partial<Outcome> = {
      traceRef: Result.isSuccess(saved) ? `examples/${id}/backend-exchanges.json` : null,
      model: modelOf(variant?.override ?? literal, transcript?.observedModels.at(-1) ?? null),
      usage,
      cost: costOfExecution(variant, usage),
    };

    if (variant !== null && transcript !== null) {
      const blocked = providerBlock(variant, model, transcript.observedModels);
      if (blocked !== null) return finish('blocked', blocked, ran);
      const rejected = variant.override === null ? modelRejected(model) : undefined;
      if (rejected !== undefined) {
        artifacts.modelInExampleRejected = `HTTP ${rejected.status}: ${tail(rejected.responseText, 200)}`;
        checks.push(
          check(
            'model-as-published',
            false,
            `the provider rejects the model ID the example names (${literal}): HTTP ${rejected.status} ${tail(rejected.responseText, 200)}`
          )
        );
        return finish('failed', null, ran);
      }
    }

    checks.push(
      check(
        'exit-zero',
        result.exitCode === 0,
        result.exitCode === 0
          ? `exit 0 in ${result.ms} ms`
          : `exit ${result.exitCode}: ${tail(result.stderr || result.stdout)}`
      )
    );
    if (!offline) {
      const routes = backend.map(item => `${item.method} ${item.path} ${item.status}`);
      artifacts.effectiveBackend = endpoints.composioBaseUrl;
      artifacts.backendRequests = [...new Set(routes)].join('; ');
      checks.push(
        check(
          'destination',
          backend.length > 0 && backend.every(item => item.sentPlaceholder),
          backend.length === 0
            ? 'no request reached COMPOSIO_BASE_URL: the SDK did not honor it, so the destination is unproven'
            : `${backend.length} request(s) arrived at COMPOSIO_BASE_URL carrying only the placeholder key and were forwarded to ${endpoints.composioBaseUrl}`
        )
      );
    }

    const username =
      plan.assertion.kind === 'hackernews-user-profile' || plan.assertion.kind === 'llm-tool-record'
        ? plan.assertion.username
        : null;
    const hackerNews = username === null ? null : yield* fetchHackerNewsUser(username);
    const evidence: Evidence = {
      stdout: result.stdout,
      backend,
      model,
      provider: wire,
      hackerNews,
      suppliedUserId: user?.to ?? null,
      userIdPrefix: options.target.userIdPrefix,
      exitCode: result.exitCode,
      code,
    };
    checks.push(...assertExample(plan.assertion, evidence));
    return finish(verdict(checks), null, ran);
  });

/** One documented `composio` block: every command checked against --help, safe ones executed. */
const runCliEntry = (
  entry: Entry,
  options: RunOptions,
  binary: string,
  home: string
): Effect.Effect<Outcome, never, ChildProcessSpawner.ChildProcessSpawner | CliSurface> =>
  Effect.gen(function* () {
    const started = Date.now();
    const checks: Array<Check> = [];
    const commands = composioCommands(entry.code);
    const results: Array<CommandCheck> = [];
    let lastExit: number | null = null;
    for (const command of commands) {
      const checked = yield* Effect.result(checkCommand(command));
      if (Result.isFailure(checked)) {
        checks.push(check('cli-surface', false, checked.failure.message));
        continue;
      }
      results.push(checked.success);
      checks.push(
        check(
          'cli-surface',
          checked.success.problems.length === 0,
          checked.success.problems.length === 0
            ? `${checked.success.command}: subcommand and flags exist`
            : `${checked.success.command}: ${checked.success.problems.map(problem => problem.detail).join('; ')}`
        )
      );
      if (checked.success.liveness !== 'safe' || checked.success.problems.length > 0) continue;
      const ran = yield* Effect.result(
        runCommand({
          command: binary,
          args: command.words.slice(1),
          env: { ...baseEnv(home), COMPOSIO_CLI_TELEMETRY_DISABLED: '1' },
          cwd: home,
          timeout: '60 seconds',
        })
      );
      lastExit = Result.isSuccess(ran) ? ran.success.exitCode : null;
      checks.push(
        check(
          'cli-literal',
          Result.isSuccess(ran) && ran.success.exitCode === 0,
          Result.isFailure(ran)
            ? ran.failure.message
            : `${checked.success.command} exited ${ran.success.exitCode}: ${tail(ran.success.stdout, 120)}`
        )
      );
    }
    const surfaceOk = checks.every(item => item.passed);
    const needsLogin = results.filter(item => item.liveness === 'needs-login');
    const mutating = results.filter(item => item.liveness === 'mutates-host');
    const location = entry.locations[0];
    const status: Row['status'] = !surfaceOk
      ? 'failed'
      : mutating.length > 0
        ? 'excluded'
        : needsLogin.length > 0
          ? 'blocked'
          : 'passed';
    return {
      caseId: `example.cli.${entry.id}`,
      language: 'bash',
      sourceHash: entry.sha256,
      status,
      blocked:
        status === 'blocked'
          ? {
              reason: 'missing-credential',
              detail:
                'the CLI accepts only a user key (COMPOSIO_USER_API_KEY), which this suite does not hold',
              evidence: needsLogin.map(item => item.command).join('; '),
            }
          : null,
      checks,
      artifacts: {
        source: location === undefined ? entry.id : `${location.path}:${location.line}`,
        binary: options.target.cliReleaseTag,
        contentSha256: entry.sha256,
        ...(mutating.length > 0
          ? { notExecuted: mutating.map(item => `${item.command} (changes the host)`).join('; ') }
          : {}),
      },
      model: null,
      dependencies: { model: 'none', backend: 'none', judge: 'none' },
      usage: emptyUsage,
      cost: NO_COST,
      wallMs: Date.now() - started,
      traceRef: null,
      rerun: 'bun run src/bin.ts run --only cli',
      cliExitStatus: lastExit,
    };
  });

/** `sh install.sh --help` must print exactly the usage text the inventory extracted. */
const runInstallerHelp = (
  entry: Entry,
  root: string
): Effect.Effect<Outcome, never, ChildProcessSpawner.ChildProcessSpawner> =>
  Effect.gen(function* () {
    const started = Date.now();
    const ran = yield* Effect.result(
      runCommand({
        command: 'sh',
        args: ['install.sh', '--help'],
        env: baseEnv(root),
        cwd: root,
        timeout: '30 seconds',
      })
    );
    const checks = Result.isFailure(ran)
      ? [check('exit-zero', false, ran.failure.message)]
      : [
          check(
            'exit-zero',
            ran.success.exitCode === 0,
            `sh install.sh --help exited ${ran.success.exitCode}`
          ),
          check(
            'usage-text',
            ran.success.stdout.trim() === entry.code.trim(),
            ran.success.stdout.trim() === entry.code.trim()
              ? 'stdout equals the text of print_usage'
              : `stdout differs from print_usage: ${tail(ran.success.stdout, 200)}`
          ),
        ];
    return {
      caseId: 'example.installer-help',
      language: 'sh',
      sourceHash: entry.sha256,
      status: verdict(checks),
      blocked: null,
      checks,
      artifacts: { source: 'install.sh print_usage', contentSha256: entry.sha256 },
      model: null,
      dependencies: { model: 'none', backend: 'none', judge: 'none' },
      usage: emptyUsage,
      cost: NO_COST,
      wallMs: Date.now() - started,
      traceRef: null,
      rerun: 'bun run src/bin.ts run --only installer',
      cliExitStatus: Result.isSuccess(ran) ? ran.success.exitCode : null,
    };
  });

/** The standard-library module names of the interpreter the Python workspaces use. */
export const pythonStdlib = (
  target: RunTarget
): Effect.Effect<ReadonlySet<string>, never, ChildProcessSpawner.ChildProcessSpawner> =>
  runCommand({
    command: 'uv',
    args: [
      'run',
      '--no-project',
      '--python',
      target.pythonVersion,
      'python',
      '-c',
      'import sys; print(" ".join(sorted(sys.stdlib_module_names)))',
    ],
    env: baseEnv(process.env.HOME ?? '/'),
    cwd: '/',
    timeout: '2 minutes',
  }).pipe(
    Effect.map(result =>
      result.exitCode === 0 && result.stdout.trim() !== ''
        ? new Set(result.stdout.trim().split(/\s+/))
        : PYTHON_STDLIB_FALLBACK
    ),
    Effect.orElseSucceed(() => PYTHON_STDLIB_FALLBACK)
  );

const OFFLINE_EXPECTED =
  'exits 0 with no request to the backend or a model provider, and prints any output the snippet documents ' +
  'beside the line that prints it';

/** The plan ID of a runnable-offline-fixture snippet, which `only` takes to run that one snippet. */
const offlineId = (entry: Entry): string => `offline.${entry.id}`;

/**
 * Every ID `only` can name for this inventory and these models: each run plan, each
 * execution of an LLM plan as `plan@model`, and each offline snippet.
 */
export const selectableIds = (inventory: Inventory, target: RunTarget): ReadonlyArray<string> => [
  ...new Set([
    ...RUN_PLANS.flatMap(plan => [
      plan.id,
      ...variantsOf(plan, target.models).map(variant => variantId(plan, variant)),
    ]),
    ...inventory.entries.filter(entry => entry.coverage.detail === OFFLINE_DETAIL).map(offlineId),
  ]),
];

/**
 * Fails when `only` is empty or holds a name that is neither a group nor an ID, so a mistyped
 * name stops the run instead of selecting nothing. An omitted `only` selects everything.
 */
export const checkSelection = (
  only: ReadonlyArray<string> | undefined,
  valid: { readonly groups: ReadonlyArray<string>; readonly ids: ReadonlyArray<string> }
): Effect.Effect<void, UnknownSelectionError> => {
  if (only === undefined) return Effect.void;
  const unknown = only.filter(name => !valid.groups.includes(name) && !valid.ids.includes(name));
  if (only.length > 0 && unknown.length === 0) return Effect.void;
  const problem =
    only.length === 0 ? '--only names nothing' : `--only does not know: ${unknown.join(', ')}`;
  return Effect.fail(
    new UnknownSelectionError({
      unknown,
      groups: valid.groups,
      ids: valid.ids,
      message: [
        problem,
        `groups: ${valid.groups.join(', ')}`,
        'IDs:',
        ...valid.ids.map(id => `  ${id}`),
      ].join('\n'),
    })
  );
};

/** The plan a runnable-offline-fixture snippet runs under: its own imports, no key, no backend. */
export const offlinePlanOf = (
  entry: Entry,
  target: RunTarget,
  stdlib: ReadonlySet<string>
): RunPlan => {
  const runtime = entry.language === 'python' ? 'python' : 'typescript';
  const sdk = runtime === 'python' ? target.python : target.typescript;
  return {
    id: offlineId(entry),
    title: `${entry.locations[0]?.path ?? entry.id}:${entry.locations[0]?.line ?? 0}, offline`,
    runtime,
    blocks: [],
    packages:
      runtime === 'python'
        ? pythonPackages(entry.code, stdlib, sdk?.package ?? '')
        : typescriptPackages(entry.code).filter(name => name !== sdk?.package),
    model: null,
    userId: { kind: 'none' },
    assertion: { kind: 'offline-run' },
    expected: OFFLINE_EXPECTED,
  };
};

/** What an execution cost against the run's cap: the priced amount, or an upper bound when the model has no price. */
const spendOf = (outcome: Outcome, variant: ModelVariant | null, target: RunTarget): number => {
  if (variant === null) return 0;
  if (outcome.cost.amount !== null) return outcome.cost.amount;
  const prices = target.models.flatMap(model =>
    model.provider === variant.provider && model.price !== null ? [model.price] : []
  );
  const input = Math.max(0, ...prices.map(price => price.input));
  const output = Math.max(0, ...prices.map(price => price.output));
  return (outcome.usage.inputTokens * input + outcome.usage.outputTokens * output) / 1_000_000;
};

/**
 * Runs the selected examples and returns one row each. Nothing here fails: an example that
 * cannot run is a `failed` or `blocked` row saying why.
 */
export const runExamples = (
  inventory: Inventory,
  options: RunOptions
): Effect.Effect<ReadonlyArray<Row>, never, Services> =>
  Effect.gen(function* () {
    const endpoints = yield* Endpoints;
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const only = options.only;
    const wanted = (...names: ReadonlyArray<string>): boolean =>
      only === undefined || names.some(name => only.includes(name));
    const rows: Array<Row> = [];
    const emit = (outcome: Outcome, startedAt: string) =>
      rows.push(rowOf(outcome, options, endpoints.mode, startedAt));

    const installer = inventory.entries.find(entry => entry.coverage.detail === 'installer-help');
    if (installer !== undefined && wanted('installer')) {
      const startedAt = new Date().toISOString();
      emit(
        yield* runInstallerHelp(installer, path.resolve(import.meta.dirname, '../../../..')),
        startedAt
      );
    }

    const binary = options.cliBinary;
    if (binary !== null && wanted('cli')) {
      const home = path.join(options.cacheDir, 'cli-home');
      yield* Effect.ignore(fs.makeDirectory(home, { recursive: true }));
      const surface = CliSurface.layerBinary({ binary, home });
      for (const entry of inventory.entries.filter(item => item.classification === 'shell-cli')) {
        const startedAt = new Date().toISOString();
        emit(
          yield* runCliEntry(entry, options, binary, home).pipe(Effect.provide(surface)),
          startedAt
        );
      }
    }

    const memo: TypecheckMemo = new Map();
    let spent = 0;
    for (const plan of RUN_PLANS) {
      const located = locate(plan, inventory);
      for (const variant of variantsOf(plan, options.target.models)) {
        if (!wanted(plan.id, variantId(plan, variant), plan.runtime)) continue;
        const startedAt = new Date().toISOString();
        const outcome = yield* runPlan(
          {
            plan,
            variant,
            located,
            offline: false,
            budget: options.maxCostUsd === undefined ? null : { spent, cap: options.maxCostUsd },
          },
          options,
          memo
        );
        spent += spendOf(outcome, variant, options.target);
        emit(outcome, startedAt);
      }
    }

    const offline = inventory.entries.filter(entry => entry.coverage.detail === OFFLINE_DETAIL);
    if (offline.some(entry => wanted('offline', offlineId(entry)))) {
      const stdlib = yield* pythonStdlib(options.target);
      for (const entry of offline) {
        const plan = offlinePlanOf(entry, options.target, stdlib);
        if (!wanted('offline', plan.id)) continue;
        const block = inventory.blocks.find(item => item.sha256 === entry.sha256);
        const startedAt = new Date().toISOString();
        emit(
          yield* runPlan(
            {
              plan,
              variant: null,
              located:
                block === undefined
                  ? { blocks: [], problems: [`${entry.id} is no longer published`] }
                  : { blocks: [block], problems: [] },
              offline: true,
              budget: null,
            },
            options,
            memo
          ),
          startedAt
        );
      }
    }
    return rows;
  });

/**
 * Appends rows to a JSONL file through the same gate as every other row: scrubbed, then
 * refused when a secret survives the scrub.
 */
export const writeExampleRows = (
  file: string,
  rows: ReadonlyArray<Row>
): Effect.Effect<void, ExampleRunError, FileSystem.FileSystem | Path.Path> =>
  Effect.forEach(rows, row => appendRow(file, row), { discard: true }).pipe(
    Effect.mapError(cause => new ExampleRunError({ example: file, message: cause.message, cause }))
  );
