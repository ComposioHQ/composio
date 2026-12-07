/**
 * Runs an SDK entry point as its own process and speaks the driver protocol with it.
 *
 * Each entry point in `first-task.config.ts` names an artifact. A `published` artifact is
 * installed outside the workspace (npm into `composio-first-task-sdk/npm/<package>@<version>/`
 * under the OS temp directory, which `FIRST_TASK_SDK_CACHE` replaces; PyPI through
 * `uv run --with`), a `checkout` artifact runs this repository's source. The driver scripts in
 * `drivers/` report which SDK they loaded and which base URL its client holds; both are checked
 * against the configuration before any request that carries the key.
 */
import { realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as BunServices from '@effect/platform-bun/BunServices';
import {
  Context,
  Deferred,
  Effect,
  FileSystem,
  Layer,
  Path,
  Queue,
  Redacted,
  Schema,
  type Scope,
  Semaphore,
  Stream,
} from 'effect';
import { ChildProcess, ChildProcessSpawner } from 'effect/process';
import { firstTaskConfig, type SdkEntryPointConfig, type SdkEntryPointId } from '../config';
import type { JsonObject, ToolDefinition } from '../domain';
import {
  Endpoints,
  SdkDriver,
  SdkDriverError,
  type SdkSession,
  type SdkSessionInfo,
  type SdkSessionOptions,
  type SdkToolOutcome,
} from '../services';

const PYTHON_VERSION = firstTaskConfig.sdkRuntime.pythonVersion;

/** A duration that also reads well in an error message. */
type Timeout = `${number} ${'seconds' | 'minutes'}`;

/** Installing an artifact may download it; this bounds setup, not a cell. */
const PROVISION_TIMEOUT: Timeout = '10 minutes';
/** How long a driver gets to delete its session and exit before the scope kills it. */
const CLOSE_TIMEOUT: Timeout = '8 seconds';
const STDERR_TAIL_LINES = 40;

const OPERATION_TIMEOUT: Timeout = `${firstTaskConfig.budget.toolCallTimeoutSeconds} seconds`;

const DRIVER_SCRIPT: Readonly<Record<SdkEntryPointId, string>> = {
  typescript: 'drivers/typescript/driver.mjs',
  'python-sync': 'drivers/python/driver_sync.py',
  'python-async': 'drivers/python/driver_async.py',
};

const ArtifactKind = Schema.Literals(['published', 'checkout']);

const Identity = {
  sdkName: Schema.String,
  sdkVersion: Schema.String,
  artifact: ArtifactKind,
  effectiveBaseUrl: Schema.String,
};

const HelloResult = Schema.Struct({
  ...Identity,
  modulePath: Schema.String,
  runtime: Schema.String,
});

const OpenResult = Schema.Struct({
  ...Identity,
  sessionId: Schema.String,
  userId: Schema.String,
});

const ToolsResult = Schema.Array(
  Schema.Struct({
    name: Schema.String,
    description: Schema.String,
    inputSchema: Schema.Record(Schema.String, Schema.Unknown),
  })
);

const OutcomeResult = Schema.Struct({ content: Schema.String, successful: Schema.Boolean });

const ConnectedAccountsResult = Schema.Struct({ count: Schema.Number });

const CloseResult = Schema.Struct({ deleted: Schema.Boolean });

const DriverFailure = Schema.Struct({
  name: Schema.String,
  message: Schema.String,
  status: Schema.NullOr(Schema.Number),
  body: Schema.Unknown,
});
export type DriverFailure = typeof DriverFailure.Type;

const DriverReply = Schema.fromJsonString(
  Schema.Union([
    Schema.Struct({ id: Schema.Number, ok: Schema.Literal(true), result: Schema.Unknown }),
    Schema.Struct({ id: Schema.Number, ok: Schema.Literal(false), error: DriverFailure }),
  ])
);
type DriverReply = typeof DriverReply.Type;

/** What an entry point's process reports before it has made any request. */
export interface SdkProcessIdentity {
  readonly sdkName: string;
  /** The version the loaded SDK reports about itself. */
  readonly sdkVersion: string;
  readonly artifact: 'published' | 'checkout';
  readonly effectiveBaseUrl: string;
  /** Where the SDK module was loaded from. */
  readonly modulePath: string;
  /** `node 24.1.0`, `python 3.12.4`. */
  readonly runtime: string;
}

/** One running entry-point process. It can hold one session at a time. */
export interface SdkProcess {
  readonly identity: SdkProcessIdentity;
  readonly openSession: (options: SdkSessionOptions) => Effect.Effect<SdkSession, SdkDriverError>;
  /** `tools.execute` by slug, with no session involved. */
  readonly executeDirect: (
    userId: string,
    slug: string,
    args: JsonObject
  ) => Effect.Effect<SdkToolOutcome, SdkDriverError>;
  /** How many connected accounts the SDK lists for a user. */
  readonly connectedAccountCount: (userId: string) => Effect.Effect<number, SdkDriverError>;
}

export interface SdkRuntimeShape {
  /** Provisions the entry point's artifact and starts its driver. Killed with the scope. */
  readonly start: (
    entryPoint: SdkEntryPointConfig
  ) => Effect.Effect<SdkProcess, SdkDriverError, Scope.Scope>;
}

/** The process-level view of an entry point, for diagnostics that need no session. */
export class SdkRuntime extends Context.Service<SdkRuntime, SdkRuntimeShape>()(
  'first-task/SdkRuntime'
) {}

/**
 * Whether a failure the SDK raised while executing a tool belongs to the tool call or to the
 * infrastructure under it.
 *
 * `tool-error`: the backend understood the request and refused it (an unknown slug, invalid
 * arguments, a tool it will not run: COMPOSIO_REMOTE_BASH_TOOL answers 403 on staging while
 * every other tool of the same session runs), or the SDK rejected the call before sending it. A developer's tool loop hands
 * these to the model, so they become a failed `SdkToolOutcome`.
 * `infrastructure`: a rejected key (401), rate limits, timeouts, 5xx, an unanswered replay request,
 * a lost connection. These fail the cell as an `SdkDriverError` and are never graded.
 */
export const classifyDriverFailure = (failure: DriverFailure): 'tool-error' | 'infrastructure' => {
  if (failure.status === null) {
    return /connect|timeout|timedout|network|socket|fetch failed/i.test(
      `${failure.name} ${failure.message}`
    )
      ? 'infrastructure'
      : 'tool-error';
  }
  const refused = failure.status >= 400 && failure.status < 500;
  return refused && ![401, 407, 408, 429].includes(failure.status)
    ? 'tool-error'
    : 'infrastructure';
};

export interface SdkArtifactLabel {
  readonly entryPoint: SdkEntryPointId;
  readonly kind: 'published' | 'checkout';
  readonly package: string;
  /** The pinned release, or the version the checked-out source declares. */
  readonly version: string;
  /** `npm` or `pypi` for a release, the repository-relative path for a checkout. */
  readonly source: string;
}

const ManifestVersion = Schema.fromJsonString(Schema.Struct({ version: Schema.String }));

/**
 * Where the installed SDK artifacts live: outside the checkout, because an npm install is not a
 * source file and a `node_modules` inside the worktree is a trap for every tool that walks it.
 * The OS temp directory is the deterministic default (same machine, same path, so an artifact
 * installed once is still there), and `FIRST_TASK_SDK_CACHE` overrides it.
 */
const sdkCacheRoot = (path: Path.Path): string => {
  const overridden = process.env.FIRST_TASK_SDK_CACHE;
  return overridden === undefined || overridden === ''
    ? path.join(realpathSync(tmpdir()), 'composio-first-task-sdk')
    : path.resolve(overridden);
};

const sdkError = (entryPoint: string, operation: string, message: string, cause?: unknown) =>
  new SdkDriverError({ entryPoint, operation, message, ...(cause === undefined ? {} : { cause }) });

const locations = Effect.gen(function* () {
  const path = yield* Path.Path;
  const packageRoot = path.resolve(import.meta.dirname, '..', '..');
  return {
    packageRoot,
    repoRoot: path.resolve(packageRoot, '..', '..', '..'),
    cacheRoot: sdkCacheRoot(path),
  };
});

const describeArtifactWith = (entryPoint: SdkEntryPointConfig) =>
  Effect.gen(function* () {
    const artifact = entryPoint.artifact;
    if (artifact.kind === 'published') {
      return {
        entryPoint: entryPoint.id,
        kind: artifact.kind,
        package: artifact.package,
        version: artifact.version,
        source: artifact.registry,
      } satisfies SdkArtifactLabel;
    }
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const { repoRoot } = yield* locations;
    const root = path.join(repoRoot, artifact.path);
    const version =
      entryPoint.id === 'typescript'
        ? yield* fs.readFileString(path.join(root, 'package.json')).pipe(
            Effect.flatMap(Schema.decodeUnknownEffect(ManifestVersion)),
            Effect.map(manifest => manifest.version)
          )
        : yield* fs.readFileString(path.join(root, 'pyproject.toml')).pipe(
            Effect.flatMap(text => {
              const declared = /^version\s*=\s*"([^"]+)"/m.exec(text)?.[1];
              return declared === undefined
                ? Effect.fail('pyproject.toml declares no version')
                : Effect.succeed(declared);
            })
          );
    return {
      entryPoint: entryPoint.id,
      kind: artifact.kind,
      package: artifact.package,
      version,
      source: artifact.path,
    } satisfies SdkArtifactLabel;
  }).pipe(
    Effect.mapError(cause =>
      sdkError(entryPoint.id, 'describe-artifact', 'cannot read the artifact version', cause)
    )
  );

/**
 * The artifact an entry point is configured to run, with its version resolved: the pinned
 * release, or what the checked-out source declares. The version an SDK reports at run time is
 * `SdkSession.info.sdkVersion`; the two are compared when the driver starts.
 */
export const describeArtifact = (
  entryPoint: SdkEntryPointConfig
): Effect.Effect<SdkArtifactLabel, SdkDriverError> =>
  describeArtifactWith(entryPoint).pipe(Effect.provide(BunServices.layer));

/** Variables a driver and its package manager need from the caller; nothing else is inherited. */
const INHERITED_ENV = [
  'PATH',
  'HOME',
  'TMPDIR',
  'LANG',
  'LC_ALL',
  'SSL_CERT_FILE',
  'SSL_CERT_DIR',
  'NODE_EXTRA_CA_CERTS',
  'UV_CACHE_DIR',
  'UV_PYTHON_INSTALL_DIR',
  'XDG_CACHE_HOME',
  'XDG_DATA_HOME',
];

const inheritedEnv = Effect.sync(() =>
  Object.fromEntries(
    INHERITED_ENV.flatMap(name => {
      const value = process.env[name];
      return value === undefined ? [] : [[name, value] as const];
    })
  )
);

/**
 * Artifacts already made present by this process. Kept outside the layer so a run that
 * builds the layer once per cell still installs and warms each artifact once.
 */
const provisioned = new Set<string>();
const provisioning = Semaphore.makeUnsafe(1);

interface Launch {
  readonly command: string;
  readonly args: ReadonlyArray<string>;
  readonly cwd: string;
  readonly env: Readonly<Record<string, string>>;
  /** Run once before the driver, so a download never counts against an operation. */
  readonly warmUp: ReadonlyArray<string> | null;
}

const make = Effect.gen(function* () {
  const endpoints = yield* Endpoints;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { packageRoot, repoRoot, cacheRoot } = yield* locations;

  /** Runs a setup command to completion and fails with its output when it exits non-zero. */
  const runSetup = (
    entryPoint: string,
    command: string,
    args: ReadonlyArray<string>,
    options: { readonly cwd: string; readonly env: Readonly<Record<string, string>> }
  ) =>
    Effect.gen(function* () {
      const handle = yield* spawner.spawn(
        ChildProcess.make(command, args, { ...options, extendEnv: false, stdin: 'ignore' })
      );
      const output = yield* handle.all.pipe(Stream.decodeText(), Stream.mkString);
      const exitCode = yield* handle.exitCode;
      if (exitCode !== 0) {
        return yield* Effect.fail(`exit code ${exitCode}: ${output.trim().slice(-2000)}`);
      }
    }).pipe(
      Effect.scoped,
      Effect.timeoutOrElse({
        duration: PROVISION_TIMEOUT,
        orElse: () => Effect.fail(`no result after ${PROVISION_TIMEOUT}`),
      }),
      Effect.mapError(cause =>
        sdkError(entryPoint, 'provision', `${command} ${args.join(' ')} failed`, cause)
      )
    );

  /** Installs one npm release into its own directory, once, and never into the workspace. */
  const installNpm = (entryPoint: string, name: string, version: string) =>
    Effect.gen(function* () {
      const target = path.join(cacheRoot, 'npm', `${name}@${version}`);
      const installed = yield* fs
        .readFileString(path.join(target, 'node_modules', name, 'package.json'))
        .pipe(
          Effect.flatMap(Schema.decodeUnknownEffect(ManifestVersion)),
          Effect.map(manifest => manifest.version === version),
          Effect.catch(() => Effect.succeed(false))
        );
      if (installed) return target;
      const parent = path.dirname(target);
      yield* fs.makeDirectory(parent, { recursive: true });
      // Installed next to the target and renamed into place, so a half-finished install is
      // never mistaken for a usable one.
      const staging = yield* fs.makeTempDirectory({ directory: parent, prefix: '.installing-' });
      yield* fs.writeFileString(
        path.join(staging, 'package.json'),
        JSON.stringify({ private: true, dependencies: { [name]: version } })
      );
      yield* runSetup(
        entryPoint,
        'npm',
        ['install', '--no-audit', '--no-fund', '--ignore-scripts', '--workspaces=false'],
        { cwd: staging, env: yield* inheritedEnv }
      );
      yield* fs.remove(target, { recursive: true, force: true });
      yield* fs.rename(staging, target);
      return target;
    }).pipe(
      Effect.catchTag('PlatformError', cause =>
        Effect.fail(sdkError(entryPoint, 'provision', `cannot install ${name}@${version}`, cause))
      )
    );

  const plan = (
    entryPoint: SdkEntryPointConfig,
    baseUrl: string
  ): Effect.Effect<Launch, SdkDriverError> =>
    Effect.gen(function* () {
      const artifact = entryPoint.artifact;
      const script = path.join(packageRoot, DRIVER_SCRIPT[entryPoint.id]);
      const inherited = yield* inheritedEnv;
      const common = {
        ...inherited,
        COMPOSIO_BASE_URL: baseUrl,
        TELEMETRY_DISABLED: 'true',
        // The TypeScript SDK refuses a plain-http base URL unless told the loopback is intended.
        ...(baseUrl.startsWith('http://') ? { COMPOSIO_ALLOW_INSECURE_HTTP: '1' } : {}),
      };

      if (entryPoint.id === 'typescript') {
        // The SDK falls back to a user config file under HOME; an empty one keeps it out of reach.
        const home = path.join(cacheRoot, 'home');
        yield* fs
          .makeDirectory(home, { recursive: true })
          .pipe(
            Effect.mapError(cause =>
              sdkError(entryPoint.id, 'provision', 'cannot create HOME', cause)
            )
          );
        if (artifact.kind === 'checkout') {
          return {
            command: 'node',
            args: [script],
            cwd: path.dirname(script),
            env: { ...common, HOME: home },
            warmUp: null,
          };
        }
        if (artifact.registry !== 'npm') {
          return yield* sdkError(
            entryPoint.id,
            'provision',
            `the typescript entry point needs an npm artifact, not ${artifact.registry}`
          );
        }
        const installation = yield* installNpm(entryPoint.id, artifact.package, artifact.version);
        return {
          command: 'node',
          args: [script],
          cwd: path.dirname(script),
          env: { ...common, HOME: home, FIRST_TASK_SDK_RESOLVE_FROM: installation },
          warmUp: null,
        };
      }

      const python = { ...common, PYTHONDONTWRITEBYTECODE: '1', PYTHONUNBUFFERED: '1' };
      if (artifact.kind === 'checkout') {
        const uv = [
          'run',
          '--project',
          path.join(repoRoot, artifact.path),
          '--frozen',
          '--no-dev',
          '--python',
          PYTHON_VERSION,
          'python',
        ];
        return {
          command: 'uv',
          args: [...uv, script],
          cwd: path.dirname(script),
          // uv resolves the source's own lockfile into an environment under the cache, so the
          // repository's virtualenvs are neither used nor changed.
          env: {
            ...python,
            UV_PROJECT_ENVIRONMENT: path.join(cacheRoot, 'checkout', artifact.path, 'venv'),
          },
          warmUp: [...uv, '-c', `import ${artifact.package}`],
        };
      }
      if (artifact.registry !== 'pypi') {
        return yield* sdkError(
          entryPoint.id,
          'provision',
          `the ${entryPoint.id} entry point needs a pypi artifact, not ${artifact.registry}`
        );
      }
      const uv = [
        'run',
        '--no-project',
        // A published release must not resolve through an active checkout virtualenv: uv
        // otherwise prefers it, and the driver would silently test the workspace instead.
        '--isolated',
        '--python',
        PYTHON_VERSION,
        '--with',
        `${artifact.package}==${artifact.version}`,
        'python',
      ];
      return {
        command: 'uv',
        args: [...uv, script],
        cwd: path.dirname(script),
        env: python,
        warmUp: [...uv, '-c', `import ${artifact.package}`],
      };
    });

  /** Plans the launch and makes sure the artifact is present, one entry point at a time. */
  const provision = (entryPoint: SdkEntryPointConfig, baseUrl: string) =>
    Effect.gen(function* () {
      const launch = yield* plan(entryPoint, baseUrl);
      const key = JSON.stringify(entryPoint.artifact);
      if (launch.warmUp !== null && !provisioned.has(key)) {
        yield* runSetup(entryPoint.id, launch.command, launch.warmUp, launch);
      }
      provisioned.add(key);
      return launch;
    }).pipe(provisioning.withPermits(1));

  const sameOrigin = (entryPoint: string, operation: string, reported: string, expected: string) =>
    Effect.try({
      try: () => {
        const actual = new URL(reported);
        return actual.origin === new URL(expected).origin && actual.pathname === '/';
      },
      catch: () => false,
    }).pipe(
      Effect.catch(() => Effect.succeed(false)),
      Effect.filterOrFail(
        matches => matches,
        () =>
          sdkError(
            entryPoint,
            operation,
            `the SDK client holds base URL ${reported}, expected ${expected}; nothing further was sent`
          )
      )
    );

  const start: SdkRuntimeShape['start'] = entryPoint =>
    Effect.gen(function* () {
      const id = entryPoint.id;
      const baseUrl = endpoints.composioBaseUrl;
      const projectKey = yield* endpoints.composioProjectKey;
      const launch = yield* provision(entryPoint, baseUrl);
      const redact = (text: string) =>
        projectKey.length < 4 ? text : text.split(projectKey).join('[REDACTED]');

      const requests = yield* Queue.unbounded<Uint8Array>();
      const pending = new Map<number, Deferred.Deferred<DriverReply, SdkDriverError>>();
      const stderrTail: Array<string> = [];
      const remember = (line: string) => {
        stderrTail.push(redact(line));
        if (stderrTail.length > STDERR_TAIL_LINES) stderrTail.shift();
      };
      let exited: SdkDriverError | null = null;
      // Read through a function: the reader fiber assigns `exited` while a request is suspended.
      const exitFailure = (): SdkDriverError | null => exited;
      let nextId = 0;

      const handle = yield* spawner
        .spawn(
          ChildProcess.make(launch.command, launch.args, {
            cwd: launch.cwd,
            env: { ...launch.env, COMPOSIO_API_KEY: Redacted.make(projectKey) },
            extendEnv: false,
            stdin: Stream.fromQueue(requests),
            forceKillAfter: '3 seconds',
          })
        )
        .pipe(
          Effect.mapError(cause =>
            sdkError(id, 'spawn', `cannot start ${launch.command} for ${id}`, cause)
          )
        );

      yield* handle.stderr.pipe(
        Stream.decodeText(),
        Stream.splitLines,
        Stream.runForEach(line => Effect.sync(() => remember(line))),
        Effect.ignore,
        Effect.forkScoped
      );

      // A line that is not a reply is something the SDK printed; it is kept with the logs.
      yield* handle.stdout.pipe(
        Stream.decodeText(),
        Stream.splitLines,
        Stream.runForEach(line =>
          Schema.decodeUnknownEffect(DriverReply)(line).pipe(
            Effect.flatMap(reply => {
              const waiting = pending.get(reply.id);
              return waiting === undefined ? Effect.void : Deferred.succeed(waiting, reply);
            }),
            Effect.catch(() => Effect.sync(() => remember(`[stdout] ${line}`)))
          )
        ),
        Effect.ignore,
        Effect.flatMap(() => Effect.result(handle.exitCode)),
        Effect.flatMap(exit => {
          const code = exit._tag === 'Success' ? String(exit.success) : 'unknown';
          const failure = sdkError(
            id,
            'process',
            `the driver process exited with code ${code}${
              stderrTail.length === 0 ? '' : `:\n${stderrTail.join('\n')}`
            }`
          );
          exited = failure;
          return Effect.forEach([...pending.values()], waiting => Deferred.fail(waiting, failure), {
            discard: true,
          });
        }),
        Effect.forkScoped
      );

      const mutex = yield* Semaphore.make(1);

      /** Sends one request and waits for the reply with the same id. One request at a time. */
      const exchange = (
        operation: string,
        payload: JsonObject,
        timeout: Timeout = OPERATION_TIMEOUT
      ) =>
        Effect.gen(function* () {
          const gone = exitFailure();
          if (gone !== null) return yield* gone;
          nextId += 1;
          const requestId = nextId;
          const reply = yield* Deferred.make<DriverReply, SdkDriverError>();
          pending.set(requestId, reply);
          // The process may have exited between the check above and this registration.
          const goneSince = exitFailure();
          if (goneSince !== null) {
            pending.delete(requestId);
            return yield* goneSince;
          }
          const line = `${JSON.stringify({ id: requestId, op: operation, ...payload })}\n`;
          yield* Queue.offer(requests, new TextEncoder().encode(line));
          return yield* Deferred.await(reply).pipe(
            Effect.timeoutOrElse({
              duration: timeout,
              orElse: () =>
                Effect.fail(sdkError(id, operation, `no reply from the driver after ${timeout}`)),
            }),
            Effect.ensuring(Effect.sync(() => pending.delete(requestId)))
          );
        }).pipe(mutex.withPermits(1));

      const failed = (operation: string, failure: DriverFailure) =>
        sdkError(
          id,
          operation,
          `${failure.name}: ${failure.message}${failure.status === null ? '' : ` (HTTP ${failure.status})`}`,
          failure
        );

      /** A request whose failure is always the entry point's, never a tool's. */
      const call = <S extends Schema.Top>(
        operation: string,
        payload: JsonObject,
        schema: S,
        timeout?: Timeout
      ) =>
        exchange(operation, payload, timeout).pipe(
          Effect.flatMap(reply =>
            reply.ok
              ? Schema.decodeUnknownEffect(schema)(reply.result).pipe(
                  Effect.mapError(cause =>
                    sdkError(id, operation, 'the driver returned a malformed result', cause)
                  )
                )
              : Effect.fail(failed(operation, reply.error))
          )
        );

      /** A tool execution: a failure the model caused comes back as a failed outcome. */
      const executeWith = (operation: string, payload: JsonObject) =>
        exchange(operation, payload).pipe(
          Effect.flatMap(reply => {
            if (reply.ok) {
              return Schema.decodeUnknownEffect(OutcomeResult)(reply.result).pipe(
                Effect.mapError(cause =>
                  sdkError(id, operation, 'the driver returned a malformed result', cause)
                )
              );
            }
            return classifyDriverFailure(reply.error) === 'tool-error'
              ? Effect.succeed({
                  content: JSON.stringify({ error: reply.error }),
                  successful: false,
                })
              : Effect.fail(failed(operation, reply.error));
          })
        );

      // Registered after the spawn, so it runs before the process is killed.
      yield* Effect.addFinalizer(() =>
        exited === null
          ? call('close', {}, CloseResult, CLOSE_TIMEOUT).pipe(
              Effect.andThen(handle.exitCode),
              Effect.timeoutOption(CLOSE_TIMEOUT),
              Effect.ignore
            )
          : Effect.void
      );

      const hello = yield* call('hello', {}, HelloResult);
      yield* sameOrigin(id, 'hello', hello.effectiveBaseUrl, baseUrl);
      if (hello.artifact !== entryPoint.artifact.kind) {
        return yield* sdkError(
          id,
          'hello',
          `configured a ${entryPoint.artifact.kind} artifact, but the SDK was loaded from ${hello.modulePath} (${hello.artifact})`
        );
      }
      if (
        entryPoint.artifact.kind === 'published' &&
        hello.sdkVersion !== entryPoint.artifact.version
      ) {
        return yield* sdkError(
          id,
          'hello',
          `configured ${entryPoint.artifact.package}@${entryPoint.artifact.version}, but the SDK reports ${hello.sdkVersion}`
        );
      }

      const openSession: SdkProcess['openSession'] = options =>
        Effect.gen(function* () {
          const opened = yield* call(
            'open',
            {
              userId: options.userId,
              toolkits: options.toolkits === null ? null : [...options.toolkits],
              search: options.search,
            },
            OpenResult
          );
          yield* sameOrigin(id, 'open', opened.effectiveBaseUrl, baseUrl);
          const info: SdkSessionInfo = opened;
          const tools: Effect.Effect<ReadonlyArray<ToolDefinition>, SdkDriverError> = call(
            'tools',
            {},
            ToolsResult
          );
          return {
            info,
            tools,
            execute: (name, args) => executeWith('execute', { name, arguments: args }),
          } satisfies SdkSession;
        });

      return {
        identity: hello,
        openSession,
        executeDirect: (userId, slug, args) =>
          executeWith('execute_direct', { userId, slug, arguments: args }),
        connectedAccountCount: userId =>
          call('connected_accounts', { userId }, ConnectedAccountsResult).pipe(
            Effect.map(result => result.count)
          ),
      } satisfies SdkProcess;
    });

  return { start } satisfies SdkRuntimeShape;
});

const SdkRuntimeLive = Layer.effect(SdkRuntime, make).pipe(Layer.provide(BunServices.layer));

const SdkDriverFromRuntime = Layer.effect(
  SdkDriver,
  Effect.gen(function* () {
    const runtime = yield* SdkRuntime;
    return SdkDriver.of({
      open: (entryPoint, options) =>
        Effect.flatMap(runtime.start(entryPoint), sdk => sdk.openSession(options)),
    });
  })
);

/**
 * `SdkDriver` for real entry-point processes, plus `SdkRuntime` for the diagnostics that
 * need the process without a session. Where the backend is and which key is sent come from
 * `Endpoints` alone.
 */
export const SdkDriverLive: Layer.Layer<SdkDriver | SdkRuntime, never, Endpoints> =
  Layer.provideMerge(SdkDriverFromRuntime, SdkRuntimeLive);
