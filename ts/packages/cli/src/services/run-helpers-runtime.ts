import * as BunPath from '@effect/platform-bun/BunPath';
// The CLI loads this module to run a script outside its Effect runtime.
// eslint-disable-next-line no-restricted-imports -- sync fs for run-log appends and run-file writes outside the Effect runtime
import * as fs from 'node:fs';
import process from 'node:process';
import { ssrfSafeFetch } from '@composio/core/utils/ssrf-guard';
import { ChildProcess as Command } from 'effect/process';
import * as Path from 'effect/Path';
import * as BunServices from '@effect/platform-bun/BunServices';
import { Effect, Formatter, Result, ManagedRuntime, Predicate, Schema, Stream } from 'effect';
import { z } from 'zod';
import { scriptOutputStreams, TerminalUI, TerminalUILive } from 'src/services/terminal-ui';
import { NodeOs } from 'src/services/node-os';
import { collectText } from 'src/services/command-runner';
import { debugFlagsToChildEnv } from 'src/services/runtime-flags';
import { RUN_STAGED_ARGUMENTS_FILE, RUN_STAGED_FILES_PREFIX } from 'src/constants';
import {
  PROXY_METHODS,
  RunProxyResponse,
  type RunProxyRequest,
} from 'src/services/run-proxy-protocol';
import { runScriptProgram, type RunScriptOutcome, type RunScriptParams } from './run-script/engine';

export type { PreparedRunProgram, RunScriptOutcome } from './run-script/engine';

// One platform runtime shared by every CLI child process this module spawns. ManagedRuntime
// builds the layer lazily on first use, so importers that never spawn a child pay nothing, and a
// run script that spawns many does not rebuild the platform services per call.
const bunCommandRuntime = ManagedRuntime.make(BunServices.layer);

export type RunHelperContext = {
  readonly apiKey?: string;
  readonly baseURL?: string;
  readonly webURL?: string;
  readonly runId?: string;
  readonly perfDebug?: boolean;
  readonly toolDebug?: boolean;
  readonly telemetryDebug?: boolean;
  readonly dryRun?: boolean;
  readonly skipConnectionCheck?: boolean;
  readonly skipToolParamsCheck?: boolean;
  readonly skipChecks?: boolean;
  readonly debug?: boolean;
  readonly runOutputDir?: string;
  readonly runLogFilePath?: string;
};

/** Environment variables set, or with `undefined` removed, for a child process. */
type EnvironmentChanges = Readonly<Record<string, string | undefined>>;

type RunHelpersInstallParams = {
  readonly cliPrefix: ReadonlyArray<string>;
  readonly helperContext?: RunHelperContext;
  /** What the script has changed in its `process.env`, for the CLI processes it starts. */
  readonly environmentChanges?: () => EnvironmentChanges;
};

type RunCliResult = Schema.Json | undefined;

type HelperDebugLog = (step: string, details?: Record<string, unknown>) => void;

const decodeProxyResponse = Schema.decodeUnknownPromise(RunProxyResponse);

const REMOVED_SUB_AGENT_MESSAGE =
  'experimental_subAgent() was removed from composio run because its agent transport automatically approved permission requests. Print the tool results and let the calling agent summarize them instead.';

// Rejects instead of throwing synchronously: the removed helper always returned a
// promise, so scripts that handle its failure with `.catch` or `Promise.allSettled`
// keep doing so.
const removedSubAgent = async (): Promise<never> => {
  throw new Error(REMOVED_SUB_AGENT_MESSAGE);
};

const encodeBase64 = (bytes: Uint8Array): string => {
  let binary = '';

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary);
};

// ---------------------------------------------------------------------------
// Pure helpers — no run-context captures, hoisted to module scope
// ---------------------------------------------------------------------------

export const parseJson = (text: string): RunCliResult => {
  const value = text.trim();

  if (!value) {
    return undefined;
  }

  // Non-JSON output is returned verbatim by design.
  return Result.getOrElse(
    Result.try((): Schema.Json => JSON.parse(value)),
    () => value
  );
};

const executeId = () => crypto.randomUUID().slice(0, 8);

const truncateDebugText = (value: unknown, max = 240) => {
  const text = value == null ? '' : typeof value === 'string' ? value : Formatter.format(value);

  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
};

const previewDebugValue = (value: unknown): string => {
  if (value == null) return '';

  if (typeof value === 'string') return truncateDebugText(value.replace(/\s+/g, ' ').trim());

  if (typeof value === 'number' || typeof value === 'boolean') return String(value);

  if (Array.isArray(value)) return `array(${value.length})`;

  if (Predicate.isObject(value)) {
    const preferred = ['message', 'error', 'title', 'summary', 'brief', 'status'];

    for (const key of preferred) {
      const candidate = value[key];

      if (typeof candidate === 'string' && candidate.trim().length > 0) {
        return truncateDebugText(candidate.trim());
      }
    }

    return `object{${Object.keys(value).slice(0, 4).join(', ')}}`;
  }

  return truncateDebugText(value);
};

const formatHelperDebugEvent = (step: string, details: Record<string, unknown> = {}) => {
  switch (step) {
    case 'execute.prepare':
      return `[execute] ${truncateDebugText(details.slug)}`;
    case 'search.prepare':
      return `[search] ${truncateDebugText(details.query || '', 96)}`;
    case 'proxy.request':
      return `[proxy] ${truncateDebugText(details.method)} ${truncateDebugText(details.endpoint || '', 96)}`;
    case 'cli.result': {
      const command = typeof details.command === 'string' ? details.command : 'cli';
      const state = details.successful === false ? 'failed' : 'ok';
      const preview = previewDebugValue(details.preview);

      return `[${command}] ${state}${preview ? ` ${preview}` : ''}`;
    }
    case 'cli.error': {
      const command = typeof details.command === 'string' ? details.command : 'cli';
      const stderr = previewDebugValue(details.stderr);

      return `[${command}] failed${stderr ? ` ${stderr}` : ''}`;
    }
    default:
      return null;
  }
};

const stringifyForPrompt = (value: unknown): string => {
  if (value === undefined) return 'undefined';

  if (value === null) return 'null';

  if (typeof value === 'string') return value;

  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
    return String(value);
  }

  return Result.getOrElse(
    Result.try(() => JSON.stringify(value, null, 2)),
    () => Formatter.format(value)
  );
};

const attachPromptMethod = <T>(value: T): T => {
  if (!Predicate.isObject(value)) return value;

  if (typeof value.prompt === 'function') return value;

  Object.defineProperty(value, 'prompt', {
    value: () => stringifyForPrompt('data' in value ? value.data : value),
    enumerable: false,
  });
  return value;
};

const isPlainObjectForExecute = Predicate.isObject;

// The extension of the name a nameless Blob is uploaded under. Cosmetic: the Blob's
// type reaches the upload through `COMPOSIO_RUN_STAGED_FILES_FILE`, not through this
// extension. A subtype that is not a plain token (`vnd.openxmlformats-…`) is `bin`.
const runFileExtensionFromMimeType = (mimeType: string): string => {
  const normalized = mimeType.split(';')[0]?.trim().toLowerCase() ?? '';
  const explicit: Record<string, string> = {
    'text/plain': 'txt',
    'image/jpeg': 'jpg',
  };

  if (Object.hasOwn(explicit, normalized)) return explicit[normalized];

  const subtype = normalized.split('/')[1]?.split('+').pop() ?? '';

  return /^[a-z0-9]{1,10}$/.test(subtype) ? subtype : 'bin';
};

const describeDebugValue = (value: unknown) => {
  if (Array.isArray(value)) return { type: 'array', length: value.length };

  if (Predicate.isObject(value)) {
    return { type: 'object', keys: Object.keys(value).slice(0, 20) };
  }

  return {
    type: typeof value,
    value: typeof value === 'string' ? value.slice(0, 200) : (value ?? null),
  };
};

const summarizeCliResultPreview = (result: RunCliResult): unknown => {
  if (!Predicate.isObject(result)) return result;

  if ('data' in result && result.data !== undefined) return result.data;

  if (typeof result.error === 'string' && result.error.trim().length > 0)
    return result.error.trim();

  return result;
};

const normalizeProxyToolkit = (toolkit: string) => {
  if (typeof toolkit !== 'string' || toolkit.trim().length === 0) {
    throw new Error('proxy() requires a non-empty toolkit string.');
  }

  // Tool permissions and session account pins are keyed on the lowercase slug.
  return toolkit.trim().toLowerCase();
};

const normalizeFetchHeaders = (headers: HeadersInit | undefined) => {
  const parameters: Array<RunProxyRequest['parameters'][number]> = [];

  new Headers(headers).forEach((value, name) => {
    parameters.push({ name, type: 'header', value });
  });
  return parameters;
};

const normalizeFetchBody = async (body: unknown) => {
  if (body === undefined || body === null) return undefined;

  if (typeof body === 'string' || typeof body === 'number' || typeof body === 'boolean')
    return body;

  if (typeof Blob !== 'undefined' && body instanceof Blob) return await body.text();

  if (body instanceof ArrayBuffer) return encodeBase64(new Uint8Array(body));

  if (ArrayBuffer.isView(body)) {
    return encodeBase64(new Uint8Array(body.buffer, body.byteOffset, body.byteLength));
  }

  return body;
};

const normalizeFetchInput = async (input: unknown, init: RequestInit = {}) => {
  if (typeof Request !== 'undefined' && input instanceof Request) {
    throw new Error(
      'proxy() does not support passing a Request instance yet. Pass a URL string and init instead.'
    );
  }

  const endpoint = input instanceof URL ? input.toString() : input;

  if (typeof endpoint !== 'string' || endpoint.trim().length === 0) {
    throw new Error('proxy fetch requires a non-empty URL string or URL object.');
  }

  const requested = typeof init.method === 'string' ? init.method.toUpperCase() : 'GET';
  const method = PROXY_METHODS.find(supported => supported === requested);

  if (!method) {
    throw new Error(`proxy fetch only supports ${PROXY_METHODS.join(', ')}.`);
  }

  return {
    endpoint: endpoint.trim(),
    method,
    parameters: normalizeFetchHeaders(init.headers),
    body: await normalizeFetchBody(init.body),
  };
};

const toProxyResponse = async (result: RunProxyResponse) => {
  const headers = new Headers(result.headers);

  if (result.binary_data?.url) {
    const binaryResponse = await ssrfSafeFetch(
      result.binary_data.url,
      {},
      {
        requirePinnedConnection: true,
      }
    );

    binaryResponse.headers.forEach((value, key) => {
      if (!headers.has(key)) headers.set(key, value);
    });
    return new Response(binaryResponse.body, {
      status: result.status ?? binaryResponse.status,
      headers,
    });
  }

  if (result.data === undefined || result.data === null) {
    return new Response(null, { status: result.status ?? 200, headers });
  }

  if (typeof result.data === 'string') {
    if (!headers.has('content-type')) headers.set('content-type', 'text/plain; charset=utf-8');

    return new Response(result.data, { status: result.status ?? 200, headers });
  }

  if (!headers.has('content-type')) headers.set('content-type', 'application/json; charset=utf-8');

  return new Response(JSON.stringify(result.data), { status: result.status ?? 200, headers });
};

// ---------------------------------------------------------------------------
// Helper factories — capture the per-run context passed by createRunHelpers
// ---------------------------------------------------------------------------

type RunHelperLoggers = {
  readonly perfDebugLog: (phase: string, label: string, details?: Record<string, unknown>) => void;
  readonly helperDebugLog: HelperDebugLog;
};

const createRunHelperLoggers = (params: {
  readonly helperContext: RunHelperContext;
  readonly writeError: (line: string) => void;
  readonly sharedRunLogFilePath: string | null;
  readonly perfDebugEnabled: boolean;
  readonly perfDebugStart: number;
}): RunHelperLoggers => {
  const { helperContext, writeError, sharedRunLogFilePath, perfDebugEnabled, perfDebugStart } =
    params;

  const appendRunLogLine = (line: string) => {
    if (!sharedRunLogFilePath || line.length === 0) return;

    fs.appendFileSync(sharedRunLogFilePath, `${line}\n`, 'utf8');
  };

  const perfDebugLog = (phase: string, label: string, details: Record<string, unknown> = {}) => {
    if (!perfDebugEnabled) return;

    const elapsedMs = Date.now() - perfDebugStart;
    const payload = { phase, label, elapsedMs, ...details };

    writeError(`[perf] ${JSON.stringify(payload)}`);
  };

  const helperDebugLog: HelperDebugLog = (step, details = {}) => {
    const formattedLine = formatHelperDebugEvent(step, details);
    const elapsedMs = Date.now() - perfDebugStart;
    const line = formattedLine ?? `[run:debug] ${JSON.stringify({ step, elapsedMs, ...details })}`;

    appendRunLogLine(line);

    if (helperContext.debug === true) {
      writeError(line);
    }
  };

  return { perfDebugLog, helperDebugLog };
};

/** What the upload reports for a staged file, in place of its staged path's. */
type StagedFileLabel = { readonly name: string; readonly mimetype?: string };

/**
 * An `execute()` payload with every File and Blob written to disk: the spawned
 * `composio execute` takes `--data` JSON, so each one becomes its staged path.
 */
type MaterializedExecutePayload = {
  readonly payload: unknown;
  /**
   * Staged path -> the File or Blob's own name and `type`. A path carries
   * neither, so the child receives these through `COMPOSIO_RUN_STAGED_FILES_FILE`
   * and uploads the file under them.
   */
  readonly stagedFiles: ReadonlyArray<readonly [string, StagedFileLabel]>;
};

const createExecutePayloadMaterializer = (path: Path.Path) => {
  // The name the upload sends: a File's own, without any directory part.
  const uploadName = (blob: Blob): string => {
    const baseName = blob instanceof File ? path.basename(blob.name).trim() : '';

    return baseName.length > 0 && baseName !== '.' && baseName !== '..'
      ? baseName
      : `file-${executeId()}.${runFileExtensionFromMimeType(blob.type)}`;
  };

  const writeTempExecuteFile = async (
    blob: Blob,
    stagedFiles: Array<readonly [string, StagedFileLabel]>,
    outputDir: string
  ): Promise<string> => {
    const name = uploadName(blob);
    // Staged under a generated name, never the File's own: the child still runs
    // the sensitive-path denylist on this path, and a script-created
    // `.env.example` or `id_rsa` is not a file of the user's to protect. The
    // extension is kept only as a fallback for the type.
    const extension = path.extname(name);
    const filePath = path.join(
      outputDir,
      `file-${executeId()}${/^\.[A-Za-z0-9]{1,10}$/.test(extension) ? extension : ''}`
    );

    fs.writeFileSync(filePath, new Uint8Array(await blob.arrayBuffer()), {
      flag: 'wx',
      mode: 0o600,
    });
    const mimetype = blob.type.trim();

    stagedFiles.push([filePath, mimetype.length > 0 ? { name, mimetype } : { name }]);
    return filePath;
  };

  const materialize = async (
    value: unknown,
    stagedFiles: Array<readonly [string, StagedFileLabel]>,
    stageDirectory: () => string
  ): Promise<unknown> => {
    if (typeof Blob !== 'undefined' && value instanceof Blob) {
      return writeTempExecuteFile(value, stagedFiles, stageDirectory());
    }

    if (Array.isArray(value)) {
      return Promise.all(value.map(item => materialize(item, stagedFiles, stageDirectory)));
    }

    if (isPlainObjectForExecute(value)) {
      const entries = await Promise.all(
        Object.entries(value).map(async ([key, entryValue]) => [
          key,
          await materialize(entryValue, stagedFiles, stageDirectory),
        ])
      );

      return Object.fromEntries(entries);
    }

    return value;
  };

  return async (
    value: unknown,
    stageDirectory: () => string
  ): Promise<MaterializedExecutePayload> => {
    const stagedFiles: Array<readonly [string, StagedFileLabel]> = [];
    const payload = await materialize(value, stagedFiles, stageDirectory);

    return { payload, stagedFiles };
  };
};

const isReportedFailure = (result: RunCliResult): boolean =>
  Predicate.isObject(result) && result.successful === false;

/** Throws the error a `successful: false` result reports, with the result and `details` on it. */
const throwReportedFailure = (
  result: RunCliResult,
  fallbackMessage: string,
  details: Readonly<Record<string, unknown>>
) => {
  if (!Predicate.isObject(result) || !isReportedFailure(result)) return;

  const message = typeof result.error === 'string' ? result.error.trim() : '';
  const error = new Error(message.length > 0 ? message : fallbackMessage);

  Object.assign(error, { result, ...details });
  throw error;
};

type RunCliOptions = {
  readonly env?: Readonly<Record<string, string>>;
  /** Sent as the child's whole stdin, in place of the script's own. */
  readonly stdin?: string;
  /** Aborting it kills the child. */
  readonly signal?: AbortSignal;
};

type RunCliJson = (args: ReadonlyArray<string>, options?: RunCliOptions) => Promise<RunCliResult>;

const createCliRunner = (params: {
  readonly environmentChanges: () => EnvironmentChanges;
  readonly cliPrefix: ReadonlyArray<string>;
  readonly helperContext: RunHelperContext;
  readonly sharedRunOutputDir: string | null;
  readonly perfDebugEnabled: boolean;
  readonly toolDebugEnabled: boolean;
  readonly loggers: RunHelperLoggers;
}): RunCliJson => {
  const { cliPrefix, helperContext, sharedRunOutputDir, perfDebugEnabled, toolDebugEnabled } =
    params;
  const { perfDebugLog, helperDebugLog } = params.loggers;
  const { environmentChanges } = params;

  let perfDebugSeq = 0;

  const maybeLoadStoredCliResult = (result: RunCliResult): RunCliResult => {
    if (!Predicate.isObject(result) || result.storedInFile !== true) {
      return attachPromptMethod(result);
    }

    helperDebugLog('cli.result.stored_in_file', {
      outputFilePath: result.outputFilePath ?? null,
      tokenCount: result.tokenCount ?? null,
    });
    const outputFilePath = typeof result.outputFilePath === 'string' ? result.outputFilePath : null;

    return attachPromptMethod(
      Object.assign(result, {
        data: { storedInFilePath: outputFilePath !== null, outputFilePath },
      })
    );
  };

  const logCliResultPreview = (
    requestId: string,
    command: string | undefined,
    result: RunCliResult
  ) => {
    if (!Predicate.isObject(result)) {
      helperDebugLog('cli.result', {
        requestId,
        command,
        preview: result,
        result: describeDebugValue(result),
      });
      return;
    }

    helperDebugLog('cli.result', {
      requestId,
      command,
      successful: result.successful ?? null,
      storedInFile: result.storedInFile ?? false,
      outputFilePath: result.outputFilePath ?? null,
      error: result.error ?? null,
      topLevelKeys: Object.keys(result).slice(0, 20),
      data: 'data' in result ? describeDebugValue(result.data) : null,
      preview: summarizeCliResultPreview(result),
    });
  };

  // Invariant for the life of the run session, so built once rather than per
  // spawned CLI call.
  const forwarded = {
    COMPOSIO_USER_API_KEY: helperContext.apiKey,
    COMPOSIO_BASE_URL: helperContext.baseURL,
    COMPOSIO_WEB_URL: helperContext.webURL,
    COMPOSIO_CLI_PARENT_RUN_ID: helperContext.runId,
    COMPOSIO_RUN_OUTPUT_DIR: sharedRunOutputDir ?? undefined,
  };
  const env = {
    // An absent value is left out: set to undefined, it would unset the inherited variable.
    ...Object.fromEntries(Object.entries(forwarded).filter(([, value]) => value)),
    COMPOSIO_CLI_INVOCATION_ORIGIN: 'run',
    ...debugFlagsToChildEnv({
      perfDebug: perfDebugEnabled,
      toolDebug: toolDebugEnabled,
      telemetryDebug: helperContext.telemetryDebug === true,
    }),
  };

  const runCliJson = async (
    args: ReadonlyArray<string>,
    options: RunCliOptions = {}
  ): Promise<RunCliResult> => {
    const requestId = `${args[0] ?? 'cli'}#${++perfDebugSeq}`;

    helperDebugLog('cli.start', { requestId, args });
    perfDebugLog('start', requestId, { cmd: args });
    const [executable, ...commandArgs] = [...cliPrefix, ...args];
    const inheritStderr = perfDebugEnabled || toolDebugEnabled;
    const { exitCode, stderr, stdout } = await bunCommandRuntime.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const child = yield* Command.make(executable, commandArgs, {
            env: { ...environmentChanges(), ...env, ...options.env },
            extendEnv: true,
            stdin:
              options.stdin === undefined
                ? 'inherit'
                : Stream.make(options.stdin).pipe(Stream.encodeText),
            stderr: inheritStderr ? 'inherit' : 'pipe',
          });
          const [childExitCode, childStdout, childStderr] = yield* Effect.all(
            [
              child.exitCode,
              collectText(child.stdout),
              inheritStderr ? Effect.succeed('') : collectText(child.stderr),
            ],
            { concurrency: 'unbounded' }
          );

          return {
            exitCode: Number(childExitCode),
            stdout: childStdout,
            stderr: childStderr,
          };
        })
      ),
      // Aborting interrupts the effect, and closing its scope kills the spawned CLI.
      options.signal ? { signal: options.signal } : undefined
    );
    const result = maybeLoadStoredCliResult(parseJson(stdout));

    // A failed execution exits 1 with its `successful: false` result on stdout. That result is
    // the answer, so it goes back to the caller (`execute()` throws its error message) instead
    // of a generic exit-code error.
    if (exitCode !== 0 && !isReportedFailure(result)) {
      perfDebugLog('error', requestId, { exitCode, stderr: stderr.trim() || undefined });
      helperDebugLog('cli.error', {
        requestId,
        command: args[0],
        exitCode,
        stderr: stderr.trim() || undefined,
      });
      const details = stderr.trim();
      const suffix = details ? `: ${details}` : '';
      const error = new Error(
        `composio ${args.join(' ')} failed with exit code ${exitCode}${suffix}`
      );

      Object.assign(error, { exitCode, result, stderr: details || undefined });
      throw error;
    }

    if (result === undefined) {
      const details = stderr.trim();
      const suffix = details ? `: ${details}` : '';

      perfDebugLog('error', requestId, { exitCode, stderr: details || undefined, noJson: true });
      helperDebugLog('cli.error', {
        requestId,
        command: args[0],
        exitCode,
        stderr: details || undefined,
        noJson: true,
      });
      const error = new Error(`composio ${args.join(' ')} returned no JSON output${suffix}`);

      Object.assign(error, { exitCode, result, stderr: details || undefined });
      throw error;
    }

    perfDebugLog('end', requestId, {
      exitCode,
      stdoutBytes: stdout.length,
      stderrBytes: stderr.length,
    });
    logCliResultPreview(requestId, args[0], result);
    helperDebugLog('cli.done', { requestId, exitCode });
    return result;
  };

  return runCliJson;
};

const createSearchAndExecuteHelpers = (params: {
  readonly helperContext: RunHelperContext;
  readonly sharedRunOutputDir: string | null;
  readonly path: Path.Path;
  readonly tmpdir: string;
  readonly runCliJson: RunCliJson;
  readonly materializeExecutePayload: ReturnType<typeof createExecutePayloadMaterializer>;
  readonly helperDebugLog: HelperDebugLog;
}) => {
  const {
    helperContext,
    sharedRunOutputDir,
    path,
    tmpdir,
    runCliJson,
    materializeExecutePayload,
    helperDebugLog,
  } = params;

  const search = async (
    query: string,
    options: Record<string, unknown> = {},
    signal?: AbortSignal
  ): Promise<RunCliResult> => {
    helperDebugLog('search.prepare', { query, options });
    const args = ['search', query];

    if (Array.isArray(options.toolkits) && options.toolkits.length > 0) {
      args.push('--toolkits', options.toolkits.join(','));
    } else if (typeof options.toolkits === 'string' && options.toolkits.trim().length > 0) {
      args.push('--toolkits', options.toolkits);
    }

    if (typeof options.limit === 'number') {
      args.push('--limit', String(options.limit));
    }

    return runCliJson(args, { signal });
  };

  const execute = async (
    slug: string,
    data: unknown = {},
    options: { account?: string } = {},
    signal?: AbortSignal
  ): Promise<RunCliResult> => {
    helperDebugLog('execute.prepare', {
      slug,
      hasData: data !== undefined,
      account: options.account ?? null,
    });
    const args = ['execute', slug];

    if (helperContext.dryRun === true) args.push('--dry-run');

    if (helperContext.skipConnectionCheck === true) args.push('--skip-connection-check');

    if (helperContext.skipToolParamsCheck === true) args.push('--skip-tool-params-check');

    if (helperContext.skipChecks === true) args.push('--skip-checks');

    if (typeof options.account === 'string' && options.account.trim().length > 0) {
      args.push('--account', options.account.trim());
    }

    let stagingDirectory: string | undefined;

    const stageDirectory = () =>
      (stagingDirectory ??= fs.mkdtempSync(path.join(tmpdir, RUN_STAGED_FILES_PREFIX)));

    const runWithStagedFiles = async (): Promise<RunCliResult> => {
      let metadataFile = '';

      if (data !== undefined) {
        const { payload, stagedFiles } = await materializeExecutePayload(data, stageDirectory);
        const serialized = typeof payload === 'string' ? payload : JSON.stringify(payload);

        if (sharedRunOutputDir) {
          const tmpFile = path.join(stageDirectory(), RUN_STAGED_ARGUMENTS_FILE);

          fs.writeFileSync(tmpFile, serialized, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
          args.push('--data', `@${tmpFile}`);
        } else {
          args.push('--data', serialized);
        }

        if (stagingDirectory !== undefined) {
          metadataFile = path.join(stagingDirectory, 'files.json');
          fs.writeFileSync(metadataFile, JSON.stringify(Object.fromEntries(stagedFiles)), {
            encoding: 'utf8',
            mode: 0o600,
          });
        }
      }

      // Always set, so a value this process inherited never reaches the child.
      const result = await runCliJson(args, {
        env: { COMPOSIO_RUN_STAGED_FILES_FILE: metadataFile },
        signal,
      });

      throwReportedFailure(result, `composio execute ${slug} failed`, { slug });

      return result;
    };

    return runWithStagedFiles().finally(() => {
      if (stagingDirectory) fs.rmSync(stagingDirectory, { recursive: true, force: true });
    });
  };

  return { search, execute };
};

const createProxyHelper = (params: {
  readonly helperContext: RunHelperContext;
  readonly runCliJson: RunCliJson;
  readonly helperDebugLog: HelperDebugLog;
}) => {
  const { helperContext, runCliJson, helperDebugLog } = params;

  const proxy = async (toolkit: string, options: { account?: string } = {}) => {
    const normalizedToolkit = normalizeProxyToolkit(toolkit);
    const account = typeof options.account === 'string' ? options.account.trim() : '';

    if (!helperContext.apiKey) {
      throw new Error('proxy() requires an authenticated Composio user session.');
    }

    // Each request is one CLI process, as for `execute()`: the CLI checks the user's tool
    // permissions, sends the call, and hands back the response.
    const proxyFetch = async (input: string | URL, init: RequestInit = {}) => {
      const request = {
        ...(await normalizeFetchInput(input, init)),
        toolkit: normalizedToolkit,
        account: account.length > 0 ? account : undefined,
      } satisfies RunProxyRequest;

      helperDebugLog('proxy.request', {
        toolkit: normalizedToolkit,
        method: request.method,
        endpoint: request.endpoint,
      });
      // On stdin, so that headers and bodies stay out of process listings.
      const result = await runCliJson(['internal', 'proxy'], {
        stdin: JSON.stringify(request),
        signal: init.signal ?? undefined,
      });

      throwReportedFailure(
        result,
        `${request.method} proxy call via "${normalizedToolkit}" failed`,
        {
          action_url: Predicate.isObject(result) ? result.action_url : undefined,
        }
      );
      return toProxyResponse(await decodeProxyResponse(result));
    };

    Object.defineProperty(proxyFetch, 'toolkit', { value: normalizedToolkit });
    return proxyFetch;
  };

  return proxy;
};

/** The globals a `composio run` script gets, built for one run's context. */
export type RunHelpers = ReturnType<typeof createRunHelpers>;

export const createRunHelpers = ({
  cliPrefix,
  helperContext = {},
  environmentChanges = () => ({}),
}: RunHelpersInstallParams) => {
  // The helpers run outside the CLI's Effect runtime: resolve the live services once at that
  // boundary and keep all writes centralized.
  const terminal = Effect.runSync(TerminalUI.pipe(Effect.provide(TerminalUILive)));
  const path = Effect.runSync(Path.Path.pipe(Effect.provide(BunPath.layer)));
  const nodeOs = Effect.runSync(NodeOs.pipe(Effect.provide(NodeOs.Default)));

  const writeError = (line: string) => Effect.runSync(terminal.error(line));

  const perfDebugEnabled = helperContext.perfDebug === true;
  const toolDebugEnabled = helperContext.toolDebug === true;
  const perfDebugStart = Date.now();
  const sharedRunOutputDir =
    typeof helperContext.runOutputDir === 'string' && helperContext.runOutputDir.length > 0
      ? helperContext.runOutputDir
      : null;
  const sharedRunLogFilePath =
    typeof helperContext.runLogFilePath === 'string' && helperContext.runLogFilePath.length > 0
      ? helperContext.runLogFilePath
      : null;
  const loggers = createRunHelperLoggers({
    helperContext,
    writeError,
    sharedRunLogFilePath,
    perfDebugEnabled,
    perfDebugStart,
  });
  const { helperDebugLog } = loggers;
  const materializeExecutePayload = createExecutePayloadMaterializer(path);
  const runCliJson = createCliRunner({
    cliPrefix,
    environmentChanges,
    helperContext,
    sharedRunOutputDir,
    perfDebugEnabled,
    toolDebugEnabled,
    loggers,
  });
  const { search, execute } = createSearchAndExecuteHelpers({
    helperContext,
    sharedRunOutputDir,
    path,
    tmpdir: nodeOs.tmpdir,
    runCliJson,
    materializeExecutePayload,
    helperDebugLog,
  });
  const proxy = createProxyHelper({ helperContext, runCliJson, helperDebugLog });

  return {
    z,
    zod: z,
    search,
    execute,
    proxy,
    experimental_subAgent: removedSubAgent,
    invokeAgent: removedSubAgent,
  };
};

/** Copies this process's defined environment variables for the script. */
const scriptEnvironment = (): Record<string, string> =>
  Object.fromEntries(
    // eslint-disable-next-line eslint-js/no-restricted-syntax -- whole-environment enumeration for the script's process.env, which effect/Config cannot express
    Object.entries(process.env).flatMap(([name, value]) =>
      value === undefined ? [] : [[name, value]]
    )
  );

export type RunScriptWithHelpersParams = Omit<RunScriptParams, 'helpers' | 'env' | 'io'> &
  RunHelpersInstallParams & {
    /** Variables the script sees on top of this process's environment. */
    readonly envOverrides: Readonly<Record<string, string>>;
  };

/** What turns `before` into `after`: new values, and `undefined` for a removed variable. */
const environmentDifference = (
  before: Readonly<Record<string, string>>,
  after: Readonly<Record<string, string>>
): EnvironmentChanges =>
  Object.fromEntries([
    ...Object.keys(before).flatMap(name => (name in after ? [] : [[name, undefined]])),
    ...Object.entries(after).filter(([name, value]) => before[name] !== value),
  ]);

/** Resolves when `signal` aborts. */
const aborted = (signal: AbortSignal) =>
  new Promise<void>(resolve => {
    if (signal.aborted) resolve();
    else signal.addEventListener('abort', () => resolve(), { once: true });
  });

/**
 * Runs a `composio run` script in the confined runtime with this run's helpers. The CLI loads it
 * from its bundled runtime and awaits it in its own process.
 */
export const runScriptWithHelpers = async ({
  cliPrefix,
  helperContext,
  envOverrides,
  ...params
}: RunScriptWithHelpersParams): Promise<RunScriptOutcome> => {
  const initialEnv = { ...scriptEnvironment(), ...envOverrides };

  let changes: EnvironmentChanges = {};

  const io = scriptOutputStreams();
  const helpers = createRunHelpers({ cliPrefix, helperContext, environmentChanges: () => changes });
  const outcome = await runScriptProgram({
    ...params,
    env: initialEnv,
    onEnvironment: env => {
      changes = environmentDifference(initialEnv, env);
    },
    io,
    helpers: {
      execute: (slug, data, options, signal) =>
        helpers.execute(slug, data, Predicate.isObject(options) ? options : {}, signal),
      search: (query, options, signal) =>
        helpers.search(query, Predicate.isObject(options) ? options : {}, signal),
      proxy: async (toolkit, options) => {
        const proxyFetch = await helpers.proxy(toolkit, Predicate.isObject(options) ? options : {});

        return (input, init, signal) =>
          proxyFetch(input instanceof URL ? input : String(input), {
            ...(Predicate.isObject(init) ? init : undefined),
            signal,
          });
      },
      removedSubAgentMessage: REMOVED_SUB_AGENT_MESSAGE,
    },
  });

  // A failing run exits as soon as it returns, which would cut off output a slow reader has not
  // taken yet. A signal still ends the wait.
  await Promise.race([io.drain(), ...(params.signal ? [aborted(params.signal)] : [])]);

  return outcome;
};
