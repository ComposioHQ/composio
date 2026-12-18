// Examples runner: sweeps the entrypoints in examples-manifest.json against
// the live backend, recording per-entry results and Composio traces.
//
//   bun harness/run.ts sweep    [--client baseline|candidate] [--lang ts|py] [--ids a,b] [--tiers 1,2,3] [--exclude-toolkits a,b] [--llm live|mock]
//   bun harness/run.ts neg      [--lang ts|py] [--ids a,b] [--exclude-toolkits a,b] [--sample N] [--seed S]
//   bun harness/run.ts selftest
//
// Exit codes: 0 ok · 1 findings (red entries / failed expectations), or a flag effect/cli
// cannot parse · 2 usage/env error.

import {
  Clock,
  Config,
  Console,
  Data,
  Duration,
  Effect,
  FileSystem,
  Option,
  Schema,
  Stream,
} from 'effect';
import { Command, Flag } from 'effect/cli';
import { HttpClientRequest } from 'effect/http';
import { ChildProcess, ChildProcessSpawner } from 'effect/process';
import { spawn } from '../scripts/lib/command';
import { ReportedFailure } from '../scripts/lib/errors';
import { readJson } from '../scripts/lib/files';
import { fetchText } from '../scripts/lib/http';
import { hostPath } from '../scripts/lib/platform';
import { messageOf, requireSubcommand, runCommand } from '../scripts/lib/runtime';
import { resolveBackendBaseUrl, STAGING_BASE_URL } from './backend-url';
import { HarnessError, harnessError } from './errors';
import {
  describeExclusions,
  emptySelectionMessage,
  entryToolkits,
  loadManifest,
  type ManifestEntry,
  requiredBrowserGrantToolkits,
  requiresDemoToolkit,
  type Selection,
  type SelectionOptions,
  selectManifestEntries,
  validateManifestEntries,
} from './manifest';

const { dirname, join, relative } = hostPath;

const ROOT = hostPath.resolve(import.meta.dir, '..');
const ARTIFACTS = join(ROOT, '.artifacts', 'examples-parity');
const TRACE_REGISTER = join(ROOT, 'harness', 'trace', 'register.mjs');
const AimockPort = Config.Number('AIMOCK_PORT').pipe(Config.withDefault(4010));

/** A command the runner itself ran exited non-zero. */
class ShellError extends Data.TaggedError('ShellError')<{ readonly message: string }> {}

const fail = (message: string, exitCode = 2) => Effect.fail(harnessError(message, exitCode));

/** An environment variable, or undefined when it is unset or empty. */
const envValue = (name: string) =>
  Config.String(name).pipe(
    Config.option,
    Config.map(value => Option.getOrUndefined(Option.filter(value, text => text !== '')))
  );

const resolveBaseUrl = Effect.gen(function* () {
  const value = yield* Config.String('COMPOSIO_BASE_URL').pipe(Config.option);

  return yield* Effect.try({
    try: () => resolveBackendBaseUrl(Option.getOrUndefined(value)),
    catch: error => harnessError(messageOf(error)),
  });
});

const manifest = Effect.try({
  try: loadManifest,
  catch: error => (error instanceof HarnessError ? error : harnessError(messageOf(error), 1)),
});

const selectEntries = (options: SelectionOptions) =>
  manifest.pipe(Effect.map(entries => selectManifestEntries(entries, options)));

const reportExclusions = (selection: Selection) =>
  Effect.forEach(describeExclusions(selection), line => Console.log(line), { discard: true });

// Deterministic PRNG so --seed reproduces a negative-control sample.
export const mulberry32 = (seed: number) => {
  let a = seed;

  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const runId = () =>
  new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14) +
  '-' +
  Math.random().toString(36).slice(2, 8);

/** The command line that runs one entry. */
export const entryCommandLine = (entry: ManifestEntry): ReadonlyArray<string> => {
  if (entry.lang === 'ts' && entry.script) {
    return ['pnpm', '--filter', entry.pkg ?? '', 'run', entry.script];
  }

  if (entry.lang === 'ts') {
    // pnpm --filter runs with the example package as cwd; derive the package
    // dir from the entry file path (ts/examples/<dir>/src/...).
    const pkgDir = entry.file.split('/').slice(0, 3).join('/');
    const srcRel = relative(join(ROOT, pkgDir), join(ROOT, entry.file));

    return ['pnpm', '--filter', entry.pkg ?? '', 'exec', 'tsx', srcRel];
  }

  return [
    'uv',
    'run',
    '--project',
    'python',
    ...(entry.pyWith ?? []).flatMap(dep => ['--with', dep]),
    'python',
    join(ROOT, entry.file),
  ];
};

export interface EntryRun {
  readonly exit: number;
  readonly readinessMatched: boolean;
  readonly timedOut: boolean;
  readonly durationMs: number;
  readonly outputTail?: string | undefined;
}

type ChildEnv = Record<string, string | undefined>;

/** Runs one entry in its own process group; a timeout or a readiness match stops the group. */
const runEntry = (entry: ManifestEntry, env: ChildEnv, { garbage = false } = {}) =>
  Effect.gen(function* () {
    const [command = '', ...args] = entryCommandLine(entry);
    const started = yield* Clock.currentTimeMillis;
    const elapsed = Clock.currentTimeMillis.pipe(Effect.map(now => now - started));
    const timeoutMs = (entry.timeoutSec ?? 120) * 1000;
    const readiness = entry.tier === '3' && entry.readiness ? new RegExp(entry.readiness) : null;

    let readinessMatched = false;
    let timedOut = false;
    let outputTail = '';

    const run = Effect.scoped(
      Effect.gen(function* () {
        const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
        const handle = yield* spawner.spawn(
          ChildProcess.make(command, args, {
            cwd: ROOT,
            env,
            extendEnv: true,
            detached: true,
            stdin: 'ignore',
            forceKillAfter: Duration.seconds(10),
          })
        );
        const killTree = handle.kill({ forceKillAfter: Duration.seconds(10) }).pipe(Effect.ignore);

        yield* handle.all.pipe(
          Stream.decodeText(),
          Stream.runForEach(text => {
            outputTail = (outputTail + text).slice(-4000);

            if (!readiness || readinessMatched || !readiness.test(outputTail)) return Effect.void;

            readinessMatched = true;

            // Grace period so the in-flight backend call lands in the trace, then stop the listener.
            return Effect.sleep(Duration.seconds(3)).pipe(
              Effect.andThen(killTree),
              Effect.forkScoped,
              Effect.asVoid
            );
          }),
          Effect.ignore,
          Effect.forkScoped
        );
        yield* Effect.sleep(Duration.millis(timeoutMs)).pipe(
          Effect.andThen(
            Effect.sync(() => {
              timedOut = true;
            })
          ),
          Effect.andThen(killTree),
          Effect.forkScoped
        );

        const status = yield* handle.exitStatus;

        return {
          exit: status._tag === 'Exited' ? Number(status.code) : 128,
          readinessMatched,
          timedOut,
          durationMs: yield* elapsed,
          outputTail: garbage ? undefined : outputTail.slice(-1500),
        } satisfies EntryRun;
      })
    );

    return yield* run.pipe(
      Effect.catch(() =>
        elapsed.pipe(
          Effect.map((durationMs): EntryRun => ({
            exit: 127,
            readinessMatched: false,
            timedOut: false,
            durationMs,
          }))
        )
      )
    );
  });

const isGreen = (entry: ManifestEntry, run: EntryRun) => {
  if (entry.tier === '3') return run.readinessMatched || (!run.timedOut && run.exit === 0);

  return !run.timedOut && run.exit === 0;
};

interface LlmMode {
  /** LLM traffic goes to a local aimock server, so a mock sweep can never spend tokens. */
  readonly mock: boolean;
  readonly aimockPort: number;
}

const LIVE_LLM: LlmMode = { mock: false, aimockPort: 4010 };

const traceFileOf = (runDir: string, entry: ManifestEntry) =>
  join(runDir, 'traces', `${entry.id.replace(/[/]/g, '__')}.jsonl`);

/** The variables an entry's process gets on top of this one's environment. */
const buildEnv = (
  entry: ManifestEntry,
  runDir: string,
  { garbage = false, llm = LIVE_LLM }: { garbage?: boolean; llm?: LlmMode } = {}
) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const traceFile = traceFileOf(runDir, entry);

    yield* fs.makeDirectory(dirname(traceFile), { recursive: true });

    const logLevel = yield* Config.String('COMPOSIO_LOG_LEVEL').pipe(Config.option);
    const env = new Map<string, string | undefined>([
      ['COMPOSIO_BASE_URL', yield* resolveBaseUrl],
      ['COMPOSIO_TRACE_FILE', traceFile],
      ['COMPOSIO_LOG_LEVEL', Option.getOrElse(logLevel, () => 'error')],
      // The outbound-email denylist is fixed by the shims; never overridable per run.
      ['COMPOSIO_TOOL_DENYLIST', undefined],
    ]);

    if (entry.lang === 'ts') {
      const nodeOptions = Option.getOrElse(
        yield* Config.String('NODE_OPTIONS').pipe(Config.option),
        () => ''
      );

      env.set('NODE_OPTIONS', `${nodeOptions} --import=file://${TRACE_REGISTER}`.trim());
    } else {
      const pythonPath = yield* envValue('PYTHONPATH');

      env.set(
        'PYTHONPATH',
        `${join(ROOT, 'harness', 'trace-py')}${pythonPath ? `:${pythonPath}` : ''}`
      );
    }

    if (garbage) {
      env.set('COMPOSIO_API_KEY', 'nc-invalid-0000000000000000');
      env.set('OPENAI_API_KEY', 'nc-invalid');
      env.set('ANTHROPIC_API_KEY', 'nc-invalid');
      env.set('GEMINI_API_KEY', 'nc-invalid');
      env.set('NOTION_API_KEY', 'nc-invalid');
    } else if (llm.mock) {
      const mock = `http://127.0.0.1:${llm.aimockPort}`;

      env.set('OPENAI_BASE_URL', `${mock}/v1`);
      // langchain/litellm read the older variable name.
      env.set('OPENAI_API_BASE', `${mock}/v1`);
      env.set('ANTHROPIC_BASE_URL', mock);
      env.set('OPENAI_API_KEY', 'aimock');
      env.set('ANTHROPIC_API_KEY', 'aimock');
    }

    return { env: Object.fromEntries(env) satisfies ChildEnv, traceFile };
  });

const LLM_KEYS = new Set(['OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GEMINI_API_KEY']);

const missingEnv = (entry: ManifestEntry, llm: LlmMode) =>
  Effect.gen(function* () {
    const wanted = [...(entry.env ?? []), ...(entry.ids ?? [])].filter(
      name => !(llm.mock && LLM_KEYS.has(name))
    );

    if (entry.backend !== false) wanted.unshift('COMPOSIO_API_KEY');

    const missing: string[] = [];

    for (const name of wanted) if ((yield* envValue(name)) === undefined) missing.push(name);

    return missing;
  });

export type EntryResult =
  | {
      readonly id: string;
      readonly tier: string;
      readonly status: 'skipped';
      readonly reason: string;
    }
  | {
      readonly id: string;
      readonly tier: string;
      readonly status: 'green' | 'red';
      readonly reason?: 'blocked-tool';
      readonly exit: number;
      readonly timedOut: boolean;
      readonly readinessMatched: boolean;
      readonly durationMs: number;
      readonly traceFile: string;
      readonly outputTail: string | undefined;
    };

/** Run entries with bounded concurrency; serial entries run last, alone. */
const runPool = (
  entries: ReadonlyArray<ManifestEntry>,
  runDir: string,
  {
    garbage = false,
    concurrency = 4,
    llm = LIVE_LLM,
  }: { garbage?: boolean; concurrency?: number; llm?: LlmMode } = {}
) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const parallel = entries.filter(entry => !entry.serial);
    const serial = entries.filter(entry => entry.serial);
    const results: EntryResult[] = [];

    const worker = (queue: ManifestEntry[]) =>
      Effect.gen(function* () {
        for (;;) {
          const entry = queue.shift();

          if (!entry) return;

          if (llm.mock && entry.llmMock === false) {
            results.push({
              id: entry.id,
              tier: entry.tier,
              status: 'skipped',
              reason: 'llm-mock-unsupported',
            });
            yield* Console.log(`  ~ ${entry.id} skipped (llm-mock-unsupported)`);
            continue;
          }

          const missing = garbage ? [] : yield* missingEnv(entry, llm);

          if (missing.length > 0) {
            results.push({
              id: entry.id,
              tier: entry.tier,
              status: 'skipped',
              reason: `missing-env:${missing.join(',')}`,
            });
            yield* Console.log(`  ~ ${entry.id} skipped (${missing.join(',')})`);
            continue;
          }

          const { env, traceFile } = yield* buildEnv(entry, runDir, { garbage, llm });
          const run = yield* runEntry(entry, env, { garbage });
          // An entry that tripped the outbound-email guard is red no matter how it
          // exited: catching the refusal and continuing is not coverage.
          const blocked =
            (yield* fs.exists(traceFile)) &&
            (yield* fs.readFileString(traceFile)).includes('"s":"BLOCKED"');
          const green = !blocked && isGreen(entry, run);

          results.push({
            id: entry.id,
            tier: entry.tier,
            status: green ? 'green' : 'red',
            reason: blocked ? ('blocked-tool' as const) : undefined,
            exit: run.exit,
            timedOut: run.timedOut,
            readinessMatched: run.readinessMatched,
            durationMs: run.durationMs,
            traceFile: relative(ROOT, traceFile),
            outputTail: green ? undefined : run.outputTail,
          });
          yield* Console.log(
            `  ${green ? '✓' : '✗'} ${entry.id} (${(run.durationMs / 1000).toFixed(1)}s${run.timedOut ? ', timeout' : ''})`
          );
        }
      });

    const queue = [...parallel];

    yield* Effect.all(
      Array.from({ length: Math.min(concurrency, Math.max(queue.length, 1)) }, () => worker(queue)),
      { concurrency: 'unbounded', discard: true }
    );

    for (const entry of serial) yield* worker([entry]);

    return results;
  });

// --- candidate swap (TS) --------------------------------------------------

const WORKSPACE_YAML = join(ROOT, 'pnpm-workspace.yaml');
const LOCKFILE = join(ROOT, 'pnpm-lock.yaml');

/** Runs a command from the repository root and returns its stdout; fails with its output. */
const sh = (cmdline: ReadonlyArray<string>, env?: ChildEnv) =>
  spawn(cmdline[0] ?? '', cmdline.slice(1), { cwd: ROOT, env }).pipe(
    Effect.flatMap(({ exitCode, stdout, stderr }) =>
      exitCode === 0
        ? Effect.succeed(stdout)
        : Effect.fail(
            new ShellError({
              message: `${cmdline.join(' ')} → exit ${exitCode}\n${(stdout + stderr).slice(-2000)}`,
            })
          )
    )
  );

/** Whether a command exits non-zero, or cannot run at all. */
const shFails = (cmdline: ReadonlyArray<string>, env?: ChildEnv) =>
  Effect.isFailure(sh(cmdline, env));

interface ResolvedClient {
  readonly path: string;
  readonly version: string;
}

const PackageVersion = Schema.Struct({ version: Schema.String });

/**
 * Resolve @composio/client as @composio/core sees it. The realpath identifies
 * the installed copy: a `file:` override lands in its own store directory even
 * when the tarball reports the same version as the catalog pin, so comparing
 * paths (not versions) is what tells a real swap from a no-op.
 */
const resolvedTsClient = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const manifestPath = yield* fs.realPath(
    join(ROOT, 'ts', 'packages', 'core', 'node_modules', '@composio', 'client', 'package.json')
  );
  const { version } = yield* readJson(PackageVersion, manifestPath);

  return { path: manifestPath, version } satisfies ResolvedClient;
});

export const assertTsCandidateApplied = (baseline: ResolvedClient, candidate: ResolvedClient) =>
  candidate.path === baseline.path
    ? fail(
        `override did not take effect: @composio/client still resolves to the installed baseline at ${candidate.path} (${candidate.version})`
      )
    : Effect.void;

const applyTsCandidate = (tarball: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;

    if (!(yield* fs.exists(tarball)))
      return yield* fail(`COMPOSIO_CLIENT_TARBALL not found: ${tarball}`);

    const baseline = yield* resolvedTsClient;
    const yaml = yield* fs.readFileString(WORKSPACE_YAML);

    if (/^overrides:$/m.test(yaml)) {
      // Merge into the repo's existing overrides block (e.g. security pins);
      // restoreTsBaseline() writes back the exact pre-run snapshot either way.
      yield* fs.writeFileString(
        WORKSPACE_YAML,
        yaml.replace(/^overrides:$/m, `overrides:\n  '@composio/client': file:${tarball}`)
      );
    } else {
      yield* fs.writeFileString(
        WORKSPACE_YAML,
        `${yaml}\noverrides:\n  '@composio/client': file:${tarball}\n`
      );
    }

    yield* sh(['pnpm', 'install', '--no-frozen-lockfile']);

    const candidate = yield* resolvedTsClient;

    yield* assertTsCandidateApplied(baseline, candidate);
    yield* Console.log(
      `candidate @composio/client resolved: ${candidate.version} (${candidate.path})`
    );
    yield* sh(['pnpm', 'run', 'build:packages']);
  });

type Snapshot = ReadonlyMap<string, Uint8Array>;

const snapshotFiles = (paths: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const snapshot = new Map<string, Uint8Array>();

    for (const path of paths) snapshot.set(path, yield* fs.readFile(path));

    // SAFETY: nothing writes to the map after this point, so it is read-only from here on.
    return snapshot as Snapshot;
  });

const restoreFiles = (snapshot: Snapshot) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;

    for (const [path, contents] of snapshot) yield* fs.writeFile(path, contents);
  });

const restoreTsBaseline = (snapshot: Snapshot) =>
  restoreFiles(snapshot).pipe(Effect.andThen(sh(['pnpm', 'install', '--frozen-lockfile'])));

/**
 * Resolve composio-client as the python project sees it. `uv run --with <wheel>`
 * layers an ephemeral overlay on the project environment, so the realpath tells
 * a real swap from a no-op even when the wheel matches the pinned version.
 */
const resolvedPyClient = (extraArgs: ReadonlyArray<string> = []) =>
  Effect.gen(function* () {
    const out = yield* sh([
      'uv',
      'run',
      '--project',
      'python',
      ...extraArgs,
      'python',
      '-c',
      'import composio_client, importlib.metadata, json, os; print(json.dumps({"path": os.path.realpath(composio_client.__file__), "version": importlib.metadata.version("composio-client")}))',
    ]);

    return yield* Schema.decodeUnknownEffect(
      Schema.fromJsonString(Schema.Struct({ path: Schema.String, version: Schema.String }))
    )(out.trim().split('\n').pop() ?? '');
  });

export const assertPyCandidateApplied = (baseline: ResolvedClient, candidate: ResolvedClient) =>
  candidate.path === baseline.path
    ? fail(
        `python candidate did not take effect: composio-client still resolves to the installed baseline at ${candidate.path} (${candidate.version})`
      )
    : Effect.void;

const verifyPyCandidate = (wheel: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;

    if (!(yield* fs.exists(wheel))) return yield* fail(`COMPOSIO_CLIENT_WHEEL not found: ${wheel}`);

    const baseline = yield* resolvedPyClient();
    const candidate = yield* resolvedPyClient(['--with', wheel]);

    yield* assertPyCandidateApplied(baseline, candidate);
    return candidate.version;
  });

const PY_PROJECT = join(ROOT, 'python', 'pyproject.toml');
const UV_LOCK = join(ROOT, 'uv.lock');
const PY_CLIENT_PIN = /^(\s*)"composio-client==[^"]+",$/m;

/**
 * Drop the exact `composio-client==` pin from the python project.
 *
 * A candidate sweep layers the wheel onto every entry with `uv run --with`, but
 * several entries also install the local `./python` project, whose exact pin the
 * wheel contradicts — uv then refuses the whole overlay ("no solution found")
 * and those entries go red for a packaging reason rather than a client one.
 * Without the pin the wheel is the only `composio-client` in play. Baseline
 * sweeps never call this, and restorePyBaseline() writes the pre-run files back
 * either way.
 */
export const relaxPyClientPin = (toml: string) =>
  PY_CLIENT_PIN.test(toml)
    ? Effect.succeed(toml.replace(PY_CLIENT_PIN, '$1"composio-client",'))
    : fail(`no exact composio-client pin found in ${relative(ROOT, PY_PROJECT)}`);

const restorePyBaseline = (snapshot: Snapshot) =>
  restoreFiles(snapshot).pipe(
    Effect.andThen(sh(['uv', 'sync', '--project', 'python', '--frozen']))
  );

// --- llm mock ---------------------------------------------------------------

/**
 * Start aimock serving harness/llm-mock/fixtures and wait until it answers. It runs until the
 * enclosing scope closes.
 */
const startLlmMock = (runDir: string, port: number) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const mockDir = join(ROOT, 'harness', 'llm-mock');
    const logFile = join(runDir, 'aimock.log');
    const aimock = join(ROOT, 'node_modules', '.bin', 'aimock');

    if (!(yield* fs.exists(aimock))) {
      return yield* fail('Run pnpm install --frozen-lockfile before a mock sweep.');
    }

    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
    const handle = yield* spawner.spawn(
      ChildProcess.make(aimock, ['-c', 'aimock.json', '-p', String(port), '--host', '127.0.0.1'], {
        cwd: mockDir,
        detached: true,
        stdin: 'ignore',
        forceKillAfter: Duration.seconds(10),
      })
    );

    yield* handle.all.pipe(
      Stream.runForEach(chunk => fs.writeFile(logFile, chunk, { flag: 'a' })),
      Effect.ignore,
      Effect.forkScoped
    );

    const deadline = (yield* Clock.currentTimeMillis) + 120_000;
    const ready = fetchText(
      HttpClientRequest.get(`http://127.0.0.1:${port}/v1/models`),
      Duration.seconds(10)
    ).pipe(
      Effect.map(answer => answer.status >= 200 && answer.status < 300),
      Effect.orElseSucceed(() => false)
    );

    while (!(yield* ready)) {
      if ((yield* Clock.currentTimeMillis) > deadline) {
        yield* handle.kill({ killSignal: 'SIGKILL' }).pipe(Effect.ignore);
        return yield* fail(
          `aimock did not become ready on :${port} (see ${relative(ROOT, logFile)})`
        );
      }

      yield* Effect.sleep(Duration.millis(500));
    }

    yield* Console.log(`aimock ready on :${port}`);
  });

// --- commands ---------------------------------------------------------------

interface SweepOptions extends SelectionOptions {
  readonly client: string;
  readonly llm: string;
  readonly concurrency: number;
}

const sweep = Effect.fnUntraced(function* (options: SweepOptions) {
  const fs = yield* FileSystem.FileSystem;
  const { client } = options;

  if (!['baseline', 'candidate'].includes(client)) {
    return yield* fail('--client must be baseline|candidate');
  }

  if (!['live', 'mock'].includes(options.llm)) return yield* fail('--llm must be live|mock');

  const llm: LlmMode = { mock: options.llm === 'mock', aimockPort: yield* AimockPort };
  const selection = yield* selectEntries(options);

  yield* reportExclusions(selection);

  const entries = selection.entries;

  if (entries.length === 0) return yield* fail(emptySelectionMessage(selection));

  if ((yield* envValue('COMPOSIO_API_KEY')) === undefined) {
    return yield* fail(
      'COMPOSIO_API_KEY is required for a sweep (disposable examples-project key)'
    );
  }

  const id = `${runId()}-${client}${llm.mock ? '-mock' : ''}`;
  const runDir = join(ARTIFACTS, id);

  yield* fs.makeDirectory(join(runDir, 'traces'), { recursive: true });

  let tsBaselineSnapshot: Snapshot | undefined;
  let pyBaselineSnapshot: Snapshot | undefined;
  const tarball = yield* envValue('COMPOSIO_CLIENT_TARBALL');
  const pyWheel = yield* envValue('COMPOSIO_CLIENT_WHEEL');
  const outcome = yield* Effect.scoped(
    Effect.gen(function* () {
      if (llm.mock) yield* startLlmMock(runDir, llm.aimockPort);

      if (client === 'candidate') {
        if (entries.some(entry => entry.lang === 'ts')) {
          if (!tarball) {
            return yield* fail('candidate sweep with ts entries needs COMPOSIO_CLIENT_TARBALL');
          }

          tsBaselineSnapshot = yield* snapshotFiles([WORKSPACE_YAML, LOCKFILE]);
          yield* applyTsCandidate(tarball);
        }

        if (entries.some(entry => entry.lang === 'py')) {
          if (!pyWheel) {
            return yield* fail('candidate sweep with py entries needs COMPOSIO_CLIENT_WHEEL');
          }

          const version = yield* verifyPyCandidate(pyWheel);

          yield* Console.log(`candidate composio-client (py) resolved: ${version}`);
          pyBaselineSnapshot = yield* snapshotFiles([PY_PROJECT, UV_LOCK]);
          yield* fs.writeFileString(
            PY_PROJECT,
            yield* relaxPyClientPin(yield* fs.readFileString(PY_PROJECT))
          );

          for (const entry of entries) {
            if (entry.lang === 'py') entry.pyWith = [...(entry.pyWith ?? []), pyWheel];
          }
        }
      }

      yield* Console.log(`sweep ${id}: ${entries.length} entries → ${runDir}`);

      const results = yield* runPool(entries, runDir, {
        concurrency: options.concurrency,
        llm,
      });

      for (const result of results) {
        yield* fs.writeFileString(join(runDir, 'results.jsonl'), `${JSON.stringify(result)}\n`, {
          flag: 'a',
        });
      }

      const counts = {
        green: results.filter(result => result.status === 'green').length,
        red: results.filter(result => result.status === 'red').length,
        skipped: results.filter(result => result.status === 'skipped').length,
      };

      yield* fs.writeFileString(
        join(runDir, 'summary.json'),
        JSON.stringify(
          {
            runId: id,
            client,
            llm: options.llm,
            baseUrl: yield* resolveBaseUrl,
            counts,
            selection: {
              excludedToolkits: selection.excludedToolkits,
              excludedEntries: selection.excludedEntries.map(entry => entry.id),
            },
            startedAt: new Date().toISOString(),
          },
          null,
          2
        )
      );
      yield* Console.log(
        `sweep ${id}: ${counts.green} green / ${counts.red} red / ${counts.skipped} skipped`
      );

      return counts.red;
    })
  ).pipe(Effect.exit);

  // The sweep's scope has stopped aimock by now; put back what the candidate swap changed, even
  // when the sweep failed.
  if (tsBaselineSnapshot) yield* restoreTsBaseline(tsBaselineSnapshot);

  if (pyBaselineSnapshot) yield* restorePyBaseline(pyBaselineSnapshot);

  const red = yield* outcome;

  if (red > 0) return yield* new ReportedFailure({ exitCode: 1 });
});

interface NegOptions extends SelectionOptions {
  readonly sample: Option.Option<number>;
  readonly seed: number;
  readonly concurrency: number;
}

const neg = Effect.fnUntraced(function* (options: NegOptions) {
  const fs = yield* FileSystem.FileSystem;
  const selection = yield* selectEntries(options);

  yield* reportExclusions(selection);

  let entries = selection.entries.filter(entry => entry.backend !== false);

  if (Option.isSome(options.sample)) {
    const rand = mulberry32(options.seed);

    entries = [...entries].sort(() => rand() - 0.5).slice(0, options.sample.value);
  }

  const id = `${runId()}-neg`;
  const runDir = join(ARTIFACTS, id);

  yield* fs.makeDirectory(join(runDir, 'traces'), { recursive: true });
  yield* Console.log(
    `negative controls ${id}: ${entries.length} entries (garbage credentials; expectation: red)`
  );

  const results = yield* runPool(entries, runDir, {
    garbage: true,
    concurrency: options.concurrency,
  });
  const swallowers = results.filter(result => result.status === 'green').map(result => result.id);

  for (const result of results) {
    yield* fs.writeFileString(join(runDir, 'results.jsonl'), `${JSON.stringify(result)}\n`, {
      flag: 'a',
    });
  }

  yield* fs.writeFileString(
    join(runDir, 'summary.json'),
    JSON.stringify({ runId: id, mode: 'neg', total: results.length, swallowers }, null, 2)
  );

  if (swallowers.length === 0) {
    yield* Console.log('all negative controls red, as expected');
    return;
  }

  yield* Console.log(
    `NEGATIVE-CONTROL FAILURES (green under garbage credentials — these swallow errors):`
  );

  for (const swallower of swallowers) yield* Console.log(`  ✗ ${swallower}`);

  return yield* new ReportedFailure({ exitCode: 1 });
});

const selftest = Effect.fnUntraced(function* () {
  const fs = yield* FileSystem.FileSystem;
  const runDir = join(ARTIFACTS, `${runId()}-selftest`);

  yield* fs.makeDirectory(join(runDir, 'traces'), { recursive: true });

  let failures = 0;

  const check = (name: string, ok: boolean) => {
    if (!ok) failures += 1;

    return Console.log(`  ${ok ? '✓' : '✗'} ${name}`);
  };

  const refuses = (value: string) =>
    Effect.isFailure(Effect.try(() => resolveBackendBaseUrl(value)));

  // 0. backend URL: staging is the default, any other bare https root is
  //    honoured as given, and anything structurally unusable is refused.
  yield* check(
    'staging backend is the default',
    resolveBackendBaseUrl(undefined) === STAGING_BASE_URL
  );
  yield* check(
    'a non-staging bare https root is honoured',
    resolveBackendBaseUrl('https://backend.composio.dev') === 'https://backend.composio.dev'
  );
  yield* check(
    'a base URL carrying a path is refused',
    yield* refuses('https://backend.composio.dev/api/v3')
  );
  yield* check(
    'a base URL carrying a query is refused',
    yield* refuses('https://backend.composio.dev/?x=1')
  );
  yield* check(
    'a base URL carrying credentials is refused',
    yield* refuses('https://user:pass@backend.composio.dev')
  );
  yield* check('a plaintext base URL is refused', yield* refuses('http://backend.composio.dev'));
  yield* check('an unparseable base URL is refused', yield* refuses('not-a-url'));

  let cleanupRan = false;
  const cleanupError = yield* fail('expected selftest failure').pipe(
    Effect.ensuring(
      Effect.sync(() => {
        cleanupRan = true;
      })
    ),
    Effect.flip
  );

  yield* check(
    'usage failures unwind through cleanup',
    cleanupRan && cleanupError instanceof HarnessError
  );

  const installedBaseline = {
    path: '/repo/node_modules/.pnpm/@composio+client@2.0.0-rc.3/node_modules/@composio/client',
    version: '2.0.0-rc.3',
  };

  yield* check(
    'candidate swap rejects the installed baseline copy',
    yield* Effect.isFailure(assertTsCandidateApplied(installedBaseline, { ...installedBaseline }))
  );
  yield* check(
    'candidate swap accepts a tarball reporting the pinned version',
    yield* Effect.isSuccess(
      assertTsCandidateApplied(installedBaseline, {
        path: '/repo/node_modules/.pnpm/file+client.tgz/node_modules/@composio/client',
        version: installedBaseline.version,
      })
    )
  );

  const installedPyBaseline = {
    path: '/repo/.venv/lib/python3.12/site-packages/composio_client/__init__.py',
    version: '2.0.0rc5',
  };

  yield* check(
    'python candidate swap rejects the installed baseline copy',
    yield* Effect.isFailure(
      assertPyCandidateApplied(installedPyBaseline, { ...installedPyBaseline })
    )
  );
  yield* check(
    'python candidate swap accepts a wheel reporting the pinned version',
    yield* Effect.isSuccess(
      assertPyCandidateApplied(installedPyBaseline, {
        path: '/cache/uv/archive-v0/abc123/lib/python3.12/site-packages/composio_client/__init__.py',
        version: installedPyBaseline.version,
      })
    )
  );

  const invalidManifest = yield* Effect.try({
    try: () => validateManifestEntries([{ id: 'missing-required-fields' }]),
    catch: error => error,
  }).pipe(Effect.flip);

  yield* check(
    'invalid manifest entries are usage errors',
    invalidManifest instanceof HarnessError && invalidManifest.exitCode === 2
  );

  const entries = yield* manifest;
  const withoutGoogleDrive = selectManifestEntries(entries, { excludeToolkits: 'googledrive' });

  yield* check(
    'Google Drive exclusion removes every dependent entry and preserves the rest',
    withoutGoogleDrive.excludedEntries.length > 0 &&
      withoutGoogleDrive.excludedEntries.every(entry =>
        entryToolkits(entry).includes('googledrive')
      ) &&
      withoutGoogleDrive.entries.every(entry => !entryToolkits(entry).includes('googledrive')) &&
      withoutGoogleDrive.entries.length + withoutGoogleDrive.excludedEntries.length ===
        selectManifestEntries(entries).entries.length
  );
  yield* check(
    'Google Drive exclusion removes it from provisioning',
    !requiredBrowserGrantToolkits(withoutGoogleDrive.entries).some(
      toolkit => toolkit.slug === 'googledrive'
    )
  );

  const apiKeyOnly = selectManifestEntries(entries, {
    ids: 'ts/connected-accounts/api-key',
  }).entries;

  yield* check(
    'selected API-key example provisions only its demo toolkit',
    requiredBrowserGrantToolkits(apiKeyOnly).length === 0 && requiresDemoToolkit(apiKeyOnly)
  );

  const implicitGmail = selectManifestEntries(entries, { ids: 'py/fastapi_app' }).entries;

  yield* check(
    'resource identifiers contribute implicit toolkit requirements',
    requiredBrowserGrantToolkits(implicitGmail).some(toolkit => toolkit.slug === 'gmail')
  );

  const cleanupFixture = join(runDir, 'cleanup-fixture.txt');

  yield* fs.writeFileString(cleanupFixture, 'user contents');

  const cleanupSnapshot = yield* snapshotFiles([cleanupFixture]);

  yield* fs.writeFileString(cleanupFixture, 'candidate contents');
  yield* restoreFiles(cleanupSnapshot);
  yield* check(
    'cleanup restores pre-run file contents',
    (yield* fs.readFileString(cleanupFixture)) === 'user contents'
  );

  // The python candidate swap only resolves once the project's exact
  // composio-client pin is out of the way; see relaxPyClientPin.
  const pinnedProject = yield* fs.readFileString(PY_PROJECT);
  const relaxedProject = yield* relaxPyClientPin(pinnedProject);

  yield* check(
    'the python project pins composio-client exactly',
    /"composio-client==/.test(pinnedProject)
  );
  yield* check(
    'relaxing the pin keeps composio-client a dependency',
    /^\s*"composio-client",$/m.test(relaxedProject) && !/"composio-client==/.test(relaxedProject)
  );
  yield* check(
    'relaxing the pin touches nothing else',
    relaxedProject.replace(/^\s*"composio-client",$/m, '') ===
      pinnedProject.replace(/^\s*"composio-client==[^"]+",$/m, '')
  );
  yield* check(
    'relaxing an already-unpinned project is refused',
    yield* Effect.isFailure(relaxPyClientPin(relaxedProject))
  );

  // 1. known-good: error-handling-demo (no backend, no keys).
  const good = entries.find(entry => entry.id === 'ts/error-handling-demo/index');

  if (!good) return yield* fail('the manifest has no ts/error-handling-demo/index entry', 1);

  const { env: goodEnv } = yield* buildEnv(good, runDir);
  const goodRun = yield* runEntry(good, { ...goodEnv, COMPOSIO_API_KEY: undefined });

  yield* check('known-good (error-handling-demo) exits 0', goodRun.exit === 0);

  // 2. known-bad fixtures: must exit non-zero in both languages.
  yield* check(
    'known-bad ts fixture exits non-zero',
    yield* shFails(['pnpm', 'exec', 'tsx', 'harness/fixtures/always-fails.ts'])
  );
  yield* check(
    'known-bad py fixture exits non-zero',
    yield* shFails([
      'uv',
      'run',
      '--project',
      'python',
      'python',
      'harness/fixtures/always_fails.py',
    ])
  );

  // 3. trace shims: an unauthenticated backend request must appear in the trace.
  const baseUrl = yield* resolveBaseUrl;

  const traceLines = (file: string) =>
    Effect.gen(function* () {
      if (!(yield* fs.exists(file))) return [];

      return (yield* fs.readFileString(file)).trim().split('\n').filter(Boolean);
    });

  const recordsComposioCall = (lines: ReadonlyArray<string>) =>
    lines.some(line => {
      const record: unknown = JSON.parse(line);

      return (
        typeof record === 'object' &&
        record !== null &&
        'p' in record &&
        typeof record.p === 'string' &&
        record.p.includes('/api/')
      );
    });

  const tsTrace = join(runDir, 'traces', 'shim-ts.jsonl');

  yield* sh(['pnpm', 'exec', 'tsx', 'harness/fixtures/trace-check.ts'], {
    COMPOSIO_TRACE_FILE: tsTrace,
    COMPOSIO_BASE_URL: baseUrl,
    NODE_OPTIONS: `--import=file://${TRACE_REGISTER}`,
  }).pipe(Effect.ignore);
  yield* check(
    'ts fetch shim recorded a composio call',
    recordsComposioCall(yield* traceLines(tsTrace))
  );

  const pyTrace = join(runDir, 'traces', 'shim-py.jsonl');

  yield* sh(['uv', 'run', '--project', 'python', 'python', 'harness/fixtures/trace_check.py'], {
    COMPOSIO_TRACE_FILE: pyTrace,
    COMPOSIO_BASE_URL: baseUrl,
    PYTHONPATH: join(ROOT, 'harness', 'trace-py'),
  }).pipe(Effect.ignore);
  yield* check(
    'py httpx shim recorded a composio call',
    recordsComposioCall(yield* traceLines(pyTrace))
  );

  // 4. parity must compare at least one entry and reject missing candidates.
  const parityBase = join(runDir, 'parity-base');
  const parityCandidate = join(runDir, 'parity-candidate');

  for (const dir of [parityBase, parityCandidate]) {
    yield* fs.makeDirectory(join(dir, 'traces'), { recursive: true });
    yield* fs.writeFileString(
      join(dir, 'results.jsonl'),
      `${JSON.stringify({ id: 'fixture', status: 'green' })}\n`
    );
    yield* fs.writeFileString(
      join(dir, 'traces', 'fixture.jsonl'),
      `${JSON.stringify({ m: 'GET', p: '/api/v3/toolkits', s: '2xx' })}\n`
    );
  }

  const parity = ['bun', 'harness/parity.ts', parityBase, parityCandidate];

  yield* check('parity accepts matching runs', !(yield* shFails(parity)));
  yield* fs.writeFileString(join(parityCandidate, 'results.jsonl'), '');
  yield* check('parity rejects missing candidate entries', yield* shFails(parity));

  yield* fs.remove(runDir, { recursive: true, force: true });
  yield* Console.log(failures === 0 ? 'selftest: PASS' : `selftest: FAIL (${failures})`);

  if (failures > 0) return yield* new ReportedFailure({ exitCode: 1 });
});

/**
 * Prints a failure the way the runner always has, `run.ts: <message>`, and exits with the
 * harness error's code, or 1 for anything else.
 */
const reported = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(
    Effect.catch(error =>
      error instanceof ReportedFailure
        ? Effect.fail(error)
        : Console.error(`run.ts: ${messageOf(error)}`).pipe(
            Effect.andThen(
              Effect.fail(
                new ReportedFailure({
                  exitCode: error instanceof HarnessError ? error.exitCode : 1,
                })
              )
            )
          )
    )
  );

const selectionFlags = {
  lang: Flag.String('lang').pipe(
    Flag.withDescription('Select the entries of one language: ts or py.'),
    Flag.optional
  ),
  ids: Flag.String('ids').pipe(
    Flag.withDescription('Select entries by comma-separated id.'),
    Flag.optional
  ),
  tiers: Flag.String('tiers').pipe(
    Flag.withDescription('Select entries by comma-separated tier.'),
    Flag.withDefault('1,2,3')
  ),
  excludeToolkits: Flag.String('exclude-toolkits').pipe(
    Flag.withDescription('Skip entries that need any of these comma-separated toolkits.'),
    Flag.optional
  ),
};

const selectionOf = (flags: {
  readonly lang: Option.Option<string>;
  readonly ids: Option.Option<string>;
  readonly tiers: string;
  readonly excludeToolkits: Option.Option<string>;
}): SelectionOptions => ({
  lang: Option.getOrUndefined(flags.lang),
  ids: Option.getOrUndefined(flags.ids),
  tiers: flags.tiers,
  excludeToolkits: Option.getOrUndefined(flags.excludeToolkits),
});

const concurrencyFlag = (fallback: number) =>
  Flag.Int('concurrency').pipe(
    Flag.withDescription('How many entries run at once.'),
    Flag.withDefault(fallback)
  );

const command = Command.make('run', {}, () => requireSubcommand('run')).pipe(
  Command.withDescription(
    'Run the example entry points in examples-manifest.json against a Composio backend.'
  ),
  Command.withSubcommands([
    Command.make(
      'sweep',
      {
        ...selectionFlags,
        client: Flag.String('client').pipe(
          Flag.withDescription('Which client the entries run with: baseline or candidate.'),
          Flag.withDefault('baseline')
        ),
        llm: Flag.String('llm').pipe(
          Flag.withDescription(
            'Where model traffic goes: live, or mock for a local aimock server.'
          ),
          Flag.withDefault('live')
        ),
        concurrency: concurrencyFlag(4),
      },
      flags =>
        reported(
          sweep({
            ...selectionOf(flags),
            client: flags.client,
            llm: flags.llm,
            concurrency: flags.concurrency,
          })
        )
    ).pipe(
      Command.withDescription(
        'Run the selected entries, writing results.jsonl and one trace per entry under .artifacts/examples-parity/.'
      )
    ),
    Command.make(
      'neg',
      {
        ...selectionFlags,
        sample: Flag.Int('sample').pipe(
          Flag.withDescription('Run a seeded random sample of this many entries.'),
          Flag.optional
        ),
        seed: Flag.Int('seed').pipe(
          Flag.withDescription('The seed of --sample.'),
          Flag.withDefault(42)
        ),
        concurrency: concurrencyFlag(6),
      },
      flags =>
        reported(
          neg({
            ...selectionOf(flags),
            sample: flags.sample,
            seed: flags.seed,
            concurrency: flags.concurrency,
          })
        )
    ).pipe(
      Command.withDescription(
        'Run entries with garbage credentials; every one must go red, so none swallows its errors.'
      )
    ),
    Command.make('selftest', {}, () => reported(selftest())).pipe(
      Command.withDescription(
        'Check the harness itself: URL handling, swap guards, fixtures, tracers and parity.'
      )
    ),
  ])
);

if (import.meta.main) runCommand(command);
