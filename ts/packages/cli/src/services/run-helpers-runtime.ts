import * as BunPath from '@effect/platform-bun/BunPath';
import { cliRequestHeaders } from './client-provenance';
import { fetchWithAgentSessionRedirects } from './agent-session-fetch';
// This module is preloaded into the user's spawned child process, where no Effect
// runtime or @effect/platform layers are provided, so it uses sync Node builtins.
// eslint-disable-next-line no-restricted-imports -- sync fs for run-log appends and run-file writes in the child process, outside the Effect runtime
import * as fs from 'node:fs';
import { ssrfSafeFetch } from '@composio/core/utils/ssrf-guard';
import { ChildProcess as Command } from 'effect/process';
import * as Path from 'effect/Path';
import * as BunServices from '@effect/platform-bun/BunServices';
import { Effect, Formatter, Result, ManagedRuntime, Option, Predicate, Schema } from 'effect';
import { z } from 'zod';
import { TerminalUI, TerminalUILive } from 'src/services/terminal-ui';
import { NodeOs } from 'src/services/node-os';
import { collectText } from 'src/services/command-runner';
import { debugFlagsToChildEnv } from 'src/services/runtime-flags';
import { toolInputRequiredError } from 'src/utils/tool-input-required';
import { RUN_STAGED_ARGUMENTS_FILE, RUN_STAGED_FILES_PREFIX } from 'src/constants';
import { Auth } from '@composio/client/effect';
import { FetchHttpClient, HttpClient } from 'effect/http';
import { ApiErrorEnvelope, relayedApiError } from 'src/services/relayed-api-error';
import { buildCliComposioClient } from 'src/services/composio-client-factory';
import {
  findBillingRefusal,
  billingRecoveryText,
  type BillingRecovery,
  type BillingRefusal,
} from 'src/services/billing-refusal';
import { billingRecoveryWith } from 'src/services/billing-workspace';

// One Bun platform runtime shared by every CLI child process this module spawns. ManagedRuntime
// builds the layer lazily on first use, so importers that never spawn a child pay nothing, and a
// run script that spawns many does not rebuild the platform services per call.
const bunCommandRuntime = ManagedRuntime.make(BunServices.layer);

export type RunHelperContext = {
  readonly apiKey?: string;
  readonly baseURL?: string;
  readonly webURL?: string;
  /**
   * The configured Dashboard, linked when `proxy()` reports an empty wallet. Unlike `webURL`,
   * which selects the Dashboard transport of a spawned `composio execute`, it is never forwarded.
   */
  readonly dashboardURL?: string;
  readonly orgId?: string;
  readonly runId?: string;
  readonly consumerUserId?: string;
  readonly consumerProjectId?: string;
  readonly consumerProjectName?: string;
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
  /**
   * The agent session headers the parent command resolved, for `proxy()` requests. This
   * module reads no environment variable, so the parent passes them in.
   */
  readonly agentSessionHeaders?: Readonly<Record<string, string>>;
};

type RunHelpersInstallParams = {
  readonly cliPrefix: ReadonlyArray<string>;
  readonly helperContext?: RunHelperContext;
};

type RunCliResult = unknown;

type HelperDebugLog = (step: string, details?: Record<string, unknown>) => void;

const ProxySessionResponse = Schema.Struct({ session_id: Schema.NonEmptyString });
/** What `composio internal proxy-gate` answers: the account to call with, or why not to call. */
const ProxyGateResult = Schema.Union([
  Schema.Struct({
    successful: Schema.Literal(true),
    connected_account_id: Schema.NullOr(Schema.NonEmptyString),
  }),
  Schema.Struct({ successful: Schema.Literal(false), error: Schema.String }),
]);
const ProxyExecuteCompletedResponse = Schema.Struct({
  // Absent when an older server answers; any other value fails the decode
  // instead of being read as a completed call.
  result_type: Schema.optional(Schema.Literal('completed')),
  headers: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  binary_data: Schema.optional(Schema.Struct({ url: Schema.optional(Schema.String) })),
  data: Schema.optional(Schema.Unknown),
  status: Schema.optional(Schema.Number),
});
type ProxyExecuteCompletedResponse = Schema.Schema.Type<typeof ProxyExecuteCompletedResponse>;
const ProxyExecuteInputRequiredResponse = Schema.Struct({
  result_type: Schema.Literal('input_required'),
  input_requests: Schema.Record(
    Schema.String,
    Schema.Struct({
      type: Schema.Literal('elicitation'),
      mode: Schema.Literal('form'),
      message: Schema.String,
      requested_schema: Schema.Record(Schema.String, Schema.Unknown),
    })
  ),
  request_state: Schema.optional(Schema.String),
});
const ProxyExecuteResponse = Schema.Union([
  ProxyExecuteInputRequiredResponse,
  ProxyExecuteCompletedResponse,
]);
const isProxyInputRequired = Schema.is(ProxyExecuteInputRequiredResponse);
const decodeErrorEnvelope = Schema.decodeUnknownOption(Schema.Struct({ error: ApiErrorEnvelope }));

const proxyBillingRefusal = (params: {
  readonly url: string;
  readonly status: number;
  readonly body: unknown;
}): Option.Option<BillingRefusal> =>
  decodeErrorEnvelope(params.body).pipe(
    Option.map(({ error }) => relayedApiError('POST', params.url, params.status, error)),
    Option.flatMap(findBillingRefusal)
  );

/**
 * The recovery `proxy()` reports for a billing refusal: the workspace and the user's role in it,
 * verified with the run's own key, backend and org, linking the configured Dashboard. Runs only
 * after a refusal, and never sends the refused request again; resolves to the manual direction
 * when a lookup fails.
 */
const proxyBillingRecovery = (params: {
  readonly refusal: BillingRefusal;
  readonly helperContext: RunHelperContext;
  readonly apiKey: string;
  readonly orgId: string;
  readonly composioBaseURL: string;
}): Promise<BillingRecovery> =>
  Effect.runPromise(
    Effect.gen(function* () {
      const httpClient = yield* HttpClient.HttpClient;
      const client = Result.try(() =>
        buildCliComposioClient({
          auth: Auth.user(params.apiKey),
          schemas: {
            'org.list': async () =>
              (await import('@composio/client/effect/schemas/org/list')).OrgListResponse,
          },
          baseURL: params.composioBaseURL,
          agentSessionHeaders: params.helperContext.agentSessionHeaders,
          httpClient,
        })
      ).pipe(Result.getSuccess);

      return yield* billingRecoveryWith({
        client,
        refusal: params.refusal,
        // `proxy()` only runs in the consumer project.
        context: { orgId: params.orgId, projectMode: 'consumer' },
        webURL: params.helperContext.dashboardURL ?? '',
      });
    }).pipe(Effect.provide(FetchHttpClient.layer))
  );

const proxySchema = {
  type: 'function',
  description:
    "Call proxy(toolkit) to get a fetch-compatible function bound to that toolkit's connected account.",
  parameters: {
    type: 'object',
    additionalProperties: false,
    required: ['toolkit'],
    properties: {
      toolkit: {
        type: 'string',
        description: 'Toolkit slug whose connected account should be used',
      },
      options: {
        type: 'object',
        properties: {
          account: {
            type: 'string',
            description: 'Connected account alias, word_id, or id, when the toolkit has several',
          },
        },
      },
    },
  },
  returns: {
    type: 'function',
    signature: 'fetch(input, init?) => Promise<Response>',
    requestInit: {
      type: 'object',
      additionalProperties: true,
      properties: {
        method: { type: 'string', enum: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'] },
        headers: { description: 'Standard fetch headers init' },
        body: { description: 'String, JSON-ish value, Blob, ArrayBuffer, or Uint8Array' },
      },
    },
  },
};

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

export const parseJson = (text: string): unknown => {
  const value = text.trim();

  if (!value) {
    return undefined;
  }

  // Non-JSON output is returned verbatim by design.
  return Result.getOrElse(
    Result.try((): unknown => JSON.parse(value)),
    () => value
  );
};

// The most specific text a failed proxy response carries: a bare JSON string,
// then its `message`, then its `error`, then the raw body.
const proxyFailureDetail = (parsed: unknown, raw: string): string | undefined => {
  if (typeof parsed === 'string') return parsed;

  if (Predicate.isObject(parsed)) {
    if (typeof parsed.message === 'string') return parsed.message;

    if (typeof parsed.error === 'string') return parsed.error;
  }

  return raw.trim() || undefined;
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
  if (!headers) return [];

  const normalized: Array<{ name: string; type: string; value: string }> = [];

  new Headers(headers).forEach((value, name) => {
    normalized.push({ name, type: 'header', value });
  });
  return normalized;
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

  const method = typeof init.method === 'string' ? init.method.toUpperCase() : 'GET';

  if (!['GET', 'POST', 'PUT', 'DELETE', 'PATCH'].includes(method)) {
    throw new Error('proxy fetch only supports GET, POST, PUT, DELETE, PATCH.');
  }

  return {
    endpoint: endpoint.trim(),
    method,
    parameters: normalizeFetchHeaders(init.headers),
    body: await normalizeFetchBody(init.body),
  };
};

const toProxyResponse = async (result: ProxyExecuteCompletedResponse) => {
  const headers = new Headers(result?.headers || {});

  if (result?.binary_data?.url) {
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

  if (result?.data === undefined || result?.data === null) {
    return new Response(null, { status: result?.status ?? 200, headers });
  }

  if (typeof result.data === 'string') {
    if (!headers.has('content-type')) headers.set('content-type', 'text/plain; charset=utf-8');

    return new Response(result.data, { status: result.status ?? 200, headers });
  }

  if (!headers.has('content-type')) headers.set('content-type', 'application/json; charset=utf-8');

  return new Response(JSON.stringify(result.data), { status: result.status ?? 200, headers });
};

// ---------------------------------------------------------------------------
// Helper factories — capture the per-run context passed by installRunHelpers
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

/**
 * An `execute()` payload with every File and Blob written to disk: the spawned
 * `composio execute` takes `--data` JSON, so each one becomes its staged path.
 */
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

type RunCliJson = (
  args: ReadonlyArray<string>,
  extraEnv?: Readonly<Record<string, string>>
) => Promise<RunCliResult>;

const createCliRunner = (params: {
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

    return attachPromptMethod({
      ...result,
      data: {
        storedInFilePath: outputFilePath !== null,
        outputFilePath,
      },
    });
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
  const env: Record<string, string> = {
    // The platform command inherits the ambient environment by default. An
    // empty BUN_BE_BUN masks the parent run process's Bun compatibility flag
    // without copying or enumerating unrelated values.
    BUN_BE_BUN: '',
    ...(helperContext.apiKey ? { COMPOSIO_USER_API_KEY: helperContext.apiKey } : {}),
    ...(helperContext.baseURL ? { COMPOSIO_BASE_URL: helperContext.baseURL } : {}),
    ...(helperContext.webURL ? { COMPOSIO_WEB_URL: helperContext.webURL } : {}),
    COMPOSIO_CLI_INVOCATION_ORIGIN: 'run',
    ...(helperContext.runId ? { COMPOSIO_CLI_PARENT_RUN_ID: helperContext.runId } : {}),
    ...(sharedRunOutputDir ? { COMPOSIO_RUN_OUTPUT_DIR: sharedRunOutputDir } : {}),
    ...debugFlagsToChildEnv({
      perfDebug: perfDebugEnabled,
      toolDebug: toolDebugEnabled,
      telemetryDebug: helperContext.telemetryDebug === true,
    }),
  };

  const runCliJson = async (
    args: ReadonlyArray<string>,
    extraEnv: Readonly<Record<string, string>> = {}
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
            env: { ...env, ...extraEnv },
            extendEnv: true,
            stdin: 'inherit',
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
      )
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
      const error = new Error(`composio ${args.join(' ')} failed with exit code ${exitCode}`);

      Object.assign(error, { exitCode, result, stderr: stderr.trim() || undefined });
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
    options: Record<string, unknown> = {}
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

    return runCliJson(args);
  };

  const execute = async (
    slug: string,
    data: unknown = {},
    options: { account?: string } = {}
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
        COMPOSIO_RUN_STAGED_FILES_FILE: metadataFile,
      });

      if (Predicate.isObject(result) && result.successful === false) {
        const message =
          typeof result.error === 'string' && result.error.trim().length > 0
            ? result.error.trim()
            : `composio execute ${slug} failed`;
        const error = new Error(message);

        Object.assign(error, { result, slug });
        throw error;
      }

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
  readonly composioBaseURL: string;
  readonly runCliJson: RunCliJson;
  readonly helperDebugLog: HelperDebugLog;
}) => {
  const { helperContext, composioBaseURL, runCliJson, helperDebugLog } = params;
  const proxySessionCache = new Map<string, Promise<string>>();

  const requireConsumerProxyContext = () => {
    if (!helperContext.apiKey) {
      throw new Error('proxy() requires an authenticated Composio user session.');
    }

    if (!helperContext.orgId || !helperContext.consumerProjectId || !helperContext.consumerUserId) {
      throw new Error(
        'proxy() requires a consumer project context so it can use the consumer project credentials.'
      );
    }

    return {
      apiKey: helperContext.apiKey,
      orgId: helperContext.orgId,
      projectId: helperContext.consumerProjectId,
      userId: helperContext.consumerUserId,
    };
  };

  const fetchComposioJson = async (pathname: string, body: Record<string, unknown>) => {
    const auth = requireConsumerProxyContext();
    const url = `${composioBaseURL}${pathname}`;
    const response = await fetchWithAgentSessionRedirects(url, {
      method: 'POST',
      headers: {
        ...cliRequestHeaders(),
        ...helperContext.agentSessionHeaders,
        'content-type': 'application/json',
        'x-user-api-key': auth.apiKey,
        'x-org-id': auth.orgId,
        'x-project-id': auth.projectId,
      },
      body: JSON.stringify(body),
    });
    const raw = await response.text();
    const parsed = parseJson(raw);

    if (!response.ok) {
      const billingRefusal = proxyBillingRefusal({ url, status: response.status, body: parsed });
      const recovery = Option.isSome(billingRefusal)
        ? await proxyBillingRecovery({
            refusal: billingRefusal.value,
            helperContext,
            apiKey: auth.apiKey,
            orgId: auth.orgId,
            composioBaseURL,
          })
        : undefined;
      const detail = recovery ? billingRecoveryText(recovery) : proxyFailureDetail(parsed, raw);
      const error = new Error(
        `Composio proxy request failed with status ${response.status}${detail ? `: ${detail}` : ''}`
      );

      Object.assign(error, {
        status: response.status,
        response: parsed ?? raw,
        ...(recovery?.url ? { action_url: recovery.url } : {}),
      });
      throw error;
    }

    return parsed;
  };

  /**
   * Asks the CLI whether the user's permissions allow a call through `toolkit`, as `execute()`
   * does by running `composio execute`. Returns the connected account the answer is about.
   */
  const gateProxyRequest = async (toolkit: string, account: string) => {
    const result = await Schema.decodeUnknownPromise(ProxyGateResult)(
      await runCliJson([
        'internal',
        'proxy-gate',
        toolkit,
        ...(account.length > 0 ? ['--account', account] : []),
      ])
    );

    if (!result.successful) throw new Error(result.error);

    return result.connected_account_id;
  };

  const createProxySession = async (toolkit: string, connectedAccountId: string | null) => {
    const auth = requireConsumerProxyContext();
    const created = await Schema.decodeUnknownPromise(ProxySessionResponse)(
      await fetchComposioJson('/api/v3/tool_router/session', {
        user_id: auth.userId,
        manage_connections: { enable: false },
        toolkits: { enable: [toolkit] },
        // Left out of the JSON body when undefined.
        connected_accounts:
          connectedAccountId === null ? undefined : { [toolkit]: connectedAccountId },
      })
    );

    return created.session_id;
  };

  /** One session per account, shared by concurrent requests; a failed one is tried again. */
  const getProxySessionId = (toolkit: string, connectedAccountId: string | null) => {
    const cacheKey = JSON.stringify([toolkit, connectedAccountId]);
    const cached = proxySessionCache.get(cacheKey);

    if (cached) return cached;

    const created = createProxySession(toolkit, connectedAccountId).catch((error: unknown) => {
      proxySessionCache.delete(cacheKey);
      throw error;
    });

    proxySessionCache.set(cacheKey, created);
    return created;
  };

  const proxy = async (toolkit: string, options: { account?: string } = {}) => {
    const normalizedToolkit = normalizeProxyToolkit(toolkit);
    const account = typeof options.account === 'string' ? options.account.trim() : '';

    requireConsumerProxyContext();

    const proxyFetch = async (input: string | URL, init: RequestInit = {}) => {
      const request = await normalizeFetchInput(input, init);

      helperDebugLog('proxy.request', {
        toolkit: normalizedToolkit,
        method: request.method,
        endpoint: request.endpoint,
      });
      const connectedAccountId = await gateProxyRequest(normalizedToolkit, account);
      const sessionId = await getProxySessionId(normalizedToolkit, connectedAccountId);
      const result = await Schema.decodeUnknownPromise(ProxyExecuteResponse)(
        await fetchComposioJson(`/api/v3/tool_router/session/${sessionId}/proxy_execute`, {
          toolkit_slug: normalizedToolkit,
          endpoint: request.endpoint,
          method: request.method,
          ...(request.body !== undefined ? { body: request.body } : {}),
          ...(request.parameters.length > 0
            ? {
                parameters: request.parameters.map(parameter => ({
                  name: parameter.name,
                  type: parameter.type,
                  value: String(parameter.value),
                })),
              }
            : {}),
        })
      );

      // An approval request is not a response from the proxied API: converting
      // it would hand the script an empty 200 for a call that never ran.
      if (isProxyInputRequired(result)) {
        // The error is thrown into the user's script, where it is likely to be
        // logged whole. `request_state` is continuation state the CLI cannot
        // use yet, so it is left off the error.
        throw toolInputRequiredError(`${request.method} proxy call via "${normalizedToolkit}"`, {
          input_requests: result.input_requests,
        });
      }

      return toProxyResponse(result);
    };

    Object.defineProperty(proxyFetch, 'toolkit', { value: normalizedToolkit });
    return proxyFetch;
  };

  Object.defineProperty(proxy, 'schema', { value: proxySchema });
  return proxy;
};

export const installRunHelpers = async ({
  cliPrefix,
  helperContext = {},
}: RunHelpersInstallParams): Promise<void> => {
  // This preload runs in the user's child process, outside the CLI runtime.
  // Resolve the live services once at that boundary and keep all writes centralized.
  const terminal = Effect.runSync(TerminalUI.pipe(Effect.provide(TerminalUILive)));
  const path = Effect.runSync(Path.Path.pipe(Effect.provide(BunPath.layer)));
  const nodeOs = Effect.runSync(NodeOs.pipe(Effect.provide(NodeOs.Default)));

  const writeError = (line: string) => Effect.runSync(terminal.error(line));

  Reflect.set(globalThis, 'z', z);
  Reflect.set(globalThis, 'zod', z);

  const perfDebugEnabled = helperContext.perfDebug === true;
  const toolDebugEnabled = helperContext.toolDebug === true;
  const perfDebugStart = Date.now();
  const composioBaseURL = (helperContext.baseURL || 'https://backend.composio.dev').replace(
    /\/$/,
    ''
  );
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

  Reflect.set(globalThis, 'experimental_subAgent', removedSubAgent);
  Reflect.set(globalThis, 'invokeAgent', removedSubAgent);

  const proxy = createProxyHelper({
    helperContext,
    composioBaseURL,
    runCliJson,
    helperDebugLog,
  });

  Reflect.set(globalThis, 'search', search);
  Reflect.set(globalThis, 'execute', execute);
  Reflect.set(globalThis, 'proxy', proxy);

  Object.defineProperty(globalThis, '__composioRunContext', {
    value: Object.freeze({
      outputDir: sharedRunOutputDir,
      logFilePath: sharedRunLogFilePath,
    }),
    configurable: true,
  });

  Object.defineProperty(globalThis, '__composioConsumerContext', {
    value: helperContext,
    configurable: true,
  });
};
