/**
 * Runs a `composio run` script in psychoscript, a confined JavaScript interpreter, inside the CLI's
 * own process.
 *
 * The VM reaches nothing by itself: no files, network, timers, or process. Everything a script
 * may use is a host function defined here or in `host-modules.ts` (files and paths), and the prelude (`prelude.ts`) builds the familiar
 * globals (`setTimeout`, `process`, `execute`, `z`, …) on top of them. The script's own source
 * is prepared by `prepareRunProgram` (`src/commands/run-source-transforms.ts`).
 *
 * It runs outside the Effect runtime, so it works with promises, and writes the script's output to
 * the streams it is given (`scriptOutputStreams` in production).
 */
// eslint-disable-next-line no-restricted-imports -- sync read for the script's process.loadEnvFile(), outside the Effect runtime
import { readFileSync } from 'node:fs';
// eslint-disable-next-line no-restricted-imports -- resolves the script's process.loadEnvFile() path outside the Effect runtime
import * as path from 'node:path';
import { formatWithOptions, parseEnv } from 'node:util';
import process from 'node:process';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { Result } from 'effect';
import { Host, Runtime, StreamingResponse } from 'psychoscript';
import { SourceMapConsumer } from 'source-map-js';
import { createHostModules, FILE_KEY } from './host-modules';
import { IMPORT_META_NAME, LINKED_MODULES_NAME, LOAD_MODULE_NAME } from './program-names';
import { createZodBridge } from './zod-bridge';
import { RUN_SCRIPT_PRELUDE } from './prelude';
import type { PreparedRunProgram } from 'src/commands/run-source-transforms';

export type { PreparedRunProgram };

/**
 * What a script runs with: the injected helpers, and what it sees as its process. Each call gets
 * the signal of the host call that made it, which aborts when the run stops (an interrupt,
 * `process.exit()`), so a tool execution in flight is cancelled rather than left running.
 */
export type RunScriptHelpers = {
  readonly execute: (
    slug: string,
    data: unknown,
    options: unknown,
    signal: AbortSignal
    // eslint-disable-next-line anti-slop/no-unknown-returns -- tool results have no static shape
  ) => Promise<unknown>;
  // eslint-disable-next-line anti-slop/no-unknown-returns -- search results are the API's response
  readonly search: (query: string, options: unknown, signal: AbortSignal) => Promise<unknown>;
  readonly proxy: (
    toolkit: string,
    options: unknown
  ) => Promise<(input: unknown, init: unknown, signal: AbortSignal) => Promise<Response>>;
  readonly removedSubAgentMessage: string;
};

export type RunScriptIo = {
  readonly stdout: (chunk: string) => void;
  readonly stderr: (chunk: string) => void;
  readonly stdoutIsTTY: boolean;
  readonly stderrIsTTY: boolean;
};

/** The local file each specifier of a program names, as an index into `LinkedPrograms.modules`. */
export type ModuleLinks = Readonly<Record<string, number>>;

/** A local file the script imports, directly or through another one. */
export type LocalModule = {
  readonly program: PreparedRunProgram;
  readonly source: string;
  readonly file: string;
  readonly links: ModuleLinks;
};

/** Everything the script imports from local files. */
export type LinkedPrograms = {
  /** The script's own imports. */
  readonly links: ModuleLinks;
  readonly modules: ReadonlyArray<LocalModule>;
};

export type RunScriptParams = {
  readonly program: PreparedRunProgram;
  readonly linked?: LinkedPrograms;
  /** How errors name the script: its path, or `[eval]` for inline code. */
  readonly displayName: string;
  /** The script's original source, to quote the line an uncaught error points at. */
  readonly source: string;
  readonly argv: ReadonlyArray<string>;
  readonly env: Readonly<Record<string, string>>;
  readonly cwd: string;
  readonly helpers: RunScriptHelpers;
  readonly io: RunScriptIo;
  readonly signal?: AbortSignal;
  /** Told the script's `process.env` before each helper call, which runs with it. */
  readonly onEnvironment?: (env: Readonly<Record<string, string>>) => void;
};

/** How a script ended. */
export type RunScriptOutcome = { readonly exitCode: number };

/** The line that follows the user's code: print a trailing value, wait for pending work, report. */
const EPILOGUE = [
  'if (__composioResult !== undefined) console.log(__composioResult);',
  'while (await __composioIdle()) {}',
  '__composioEnd();',
  '__composioFinish(process.exitCode);',
].join(' ');

/**
 * Drops the stack of every error in `value`, at any depth: it names the CLI's frames instead of the
 * script's. `value` is the host's own copy, and the VM passes no circular values.
 */
const dropHostStacks = (value: unknown): void => {
  if (!isRecord(value)) return;

  if (value instanceof Error) {
    value.stack = `${value.name}: ${value.message}`;
    dropHostStacks(value.cause);
  }

  if (value instanceof Map) value.forEach(dropHostStacks);
  else if (!ArrayBuffer.isView(value)) Object.values(value).forEach(dropHostStacks);
};

/** Each line of a console call, formatted the way Node and Bun print them. */
const formatConsoleArgs = (args: ReadonlyArray<unknown>, colors: boolean): string => {
  args.forEach(dropHostStacks);

  return `${formatWithOptions({ colors, depth: 4 }, ...args)}\n`;
};

const formatConsoleTable = ([data, columns]: ReadonlyArray<unknown>, colors: boolean): string =>
  isRecord(data)
    ? Bun.inspect.table(data, Array.isArray(columns) ? columns.map(String) : undefined, { colors })
    : formatConsoleArgs([data], colors);

/** An error from host code, as data the prelude turns back into an `Error`. */
const errorData = (error: unknown) => {
  if (error instanceof Error) {
    const props = Object.fromEntries(
      Object.entries(error).filter(([, value]) => typeof value !== 'function')
    );

    return { name: error.name, message: error.message, props };
  }

  return { name: 'Error', message: String(error), props: {} };
};

const settle = <A>(run: () => Promise<A>) =>
  run().then(
    value => ({ ok: true as const, value }),
    (error: unknown) => ({ ok: false as const, error: errorData(error) })
  );

const settleSync = <A>(run: () => A) =>
  Result.match(Result.try(run), {
    onSuccess: value => ({ ok: true as const, value }),
    onFailure: error => ({ ok: false as const, error: errorData(error) }),
  });

const BLOB_KEY = '__composioBlob';

type BlobData = {
  readonly base64: string;
  readonly type: string;
  readonly size: number;
  readonly name?: string;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const blobData = (value: unknown): BlobData | undefined => {
  if (!isRecord(value)) return undefined;

  const data = value[BLOB_KEY];

  if (
    !isRecord(data) ||
    typeof data.base64 !== 'string' ||
    typeof data.type !== 'string' ||
    typeof data.size !== 'number'
  ) {
    return undefined;
  }

  const blob = { base64: data.base64, type: data.type, size: data.size };

  return typeof data.name === 'string' ? { ...blob, name: data.name } : blob;
};

const toBase64 = (bytes: Uint8Array): string => {
  let binary = '';

  for (const byte of bytes) binary += String.fromCharCode(byte);

  return btoa(binary);
};

const fromBase64 = (text: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(text), char => char.charCodeAt(0));

const bytesOfPart = (part: unknown): Uint8Array => {
  const data = blobData(part);

  if (data) return fromBase64(data.base64);

  if (isRecord(part) && typeof part[FILE_KEY] === 'string') return readFileSync(part[FILE_KEY]);

  if (part instanceof Uint8Array) return part;

  if (part instanceof ArrayBuffer) return new Uint8Array(part);

  return new TextEncoder().encode(String(part));
};

const makeBlobData = (parts: unknown, type: string): BlobData => {
  const chunks = (Array.isArray(parts) ? parts : [parts]).map(bytesOfPart);
  const bytes = new Uint8Array(chunks.reduce((size, chunk) => size + chunk.length, 0));

  chunks.reduce((offset, chunk) => {
    bytes.set(chunk, offset);
    return offset + chunk.length;
  }, 0);
  return { base64: toBase64(bytes), type, size: bytes.length };
};

/**
 * A script's `File` and `Blob` cross the VM boundary as data; the helpers expect the host's own,
 * so each one becomes a real `File` or `Blob` again before `execute()` stages it for upload.
 */
// eslint-disable-next-line anti-slop/no-unknown-returns -- keeps whatever shape the script passed
const reviveBlobs = (value: unknown): unknown => {
  const data = blobData(value);

  if (data) {
    const bytes = fromBase64(data.base64);

    return typeof data.name === 'string'
      ? new File([bytes], data.name, { type: data.type })
      : new Blob([bytes], { type: data.type });
  }

  if (isRecord(value) && typeof value[FILE_KEY] === 'string') {
    return Bun.file(value[FILE_KEY], { type: String(value.type) });
  }

  if (Array.isArray(value)) return value.map(reviveBlobs);

  if (isRecord(value) && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, reviveBlobs(entry)])
    );
  }

  return value;
};

/** A request init from the script, with a `Blob` or `File` body made real again. */
const reviveRequestInit = (init: Record<string, unknown>): Record<string, unknown> =>
  'body' in init ? { ...init, body: reviveBlobs(init.body) } : init;

/** A script's request init as the host's `fetch` takes it. */
const requestInit = (init: unknown): RequestInit => (isRecord(init) ? reviveRequestInit(init) : {});

/** The script's `fetch`: the host's, with the body made real and the host call's signal. */
const hostFetch = (track: <A>(promise: Promise<A>) => Promise<A>) =>
  Host.fn(
    ([input, init], call) =>
      track(
        fetch(String(input), {
          ...requestInit(init),
          signal: call.signal,
        }).then(response => new StreamingResponse(response))
      ),
    { type: 'async' }
  );

/** How long, in milliseconds, a stopped run waits for its helper calls to stop. */
const HELPER_STOP_DEADLINE = 5_000;

/**
 * The helper calls of one run. A stopped run waits for those still working, so the CLI processes
 * they started are gone before this one is.
 */
const createHelperCalls = (
  live: () => boolean,
  onEnvironment: RunScriptParams['onEnvironment']
) => {
  const working = new Set<Promise<unknown>>();

  const start = <A>(run: () => Promise<A>, env: unknown, signal: AbortSignal) => {
    if (!live()) return new Promise<never>(() => {});

    if (isRecord(env)) {
      onEnvironment?.(
        Object.fromEntries(Object.entries(env).map(([name, value]) => [name, String(value)]))
      );
    }

    const call = settle(run);

    working.add(call);

    return call.then(outcome => {
      working.delete(call);

      return signal.aborted ? new Promise<never>(() => {}) : outcome;
    });
  };

  return {
    start,
    pending: () => working.size > 0,
    settled: () =>
      Promise.race([Promise.all(working), delay(HELPER_STOP_DEADLINE, undefined, { ref: false })]),
  };
};

/** The script's `console`, over the run's output streams. */
const consoleGlobals = (
  write: (stream: 'stdout' | 'stderr', chunk: string) => void,
  io: RunScriptIo
) => {
  const method = (stream: 'stdout' | 'stderr') =>
    Host.fn(args => {
      write(stream, formatConsoleArgs(args, stream === 'stdout' ? io.stdoutIsTTY : io.stderrIsTTY));
    });

  return {
    log: method('stdout'),
    info: method('stdout'),
    debug: method('stdout'),
    dir: Host.fn(([value]) => write('stdout', formatConsoleArgs([value], io.stdoutIsTTY))),
    table: Host.fn(args => write('stdout', formatConsoleTable(args, io.stdoutIsTTY))),
    warn: method('stderr'),
    error: method('stderr'),
    trace: method('stderr'),
  };
};

/** Runs `code`, unless the run was aborted before it could start. */
const execute = (runtime: Runtime, code: string, signal: AbortSignal) =>
  signal.aborted
    ? Promise.reject(new DOMException('The run was aborted before it started.', 'AbortError'))
    : runtime.execute(code, { signal });

/** Thrown by `process.exit` once the run is stopping. */
const EXIT_FAILURE_KIND = 'ProcessExit';

/** A field of a value the script threw, as text: `String()` of what is there. */
const fieldText = (value: unknown): string =>
  // SAFETY: the assertion only selects String()'s signature, which accepts any value.
  value === undefined || value === null ? '' : String(value as string);

const LOCATION_SUFFIX = / \(line (\d+), col (\d+)\)$/;

type ScriptError = {
  readonly kind: string;
  readonly message: string;
  readonly location?: { readonly line: number; readonly column: number };
};

type ThrownError = { readonly name: string; readonly message: string; readonly stack: string };

const thrownError = (error: unknown): ThrownError | undefined =>
  isRecord(error)
    ? {
        name: fieldText(error.name),
        message: fieldText(error.message),
        stack: fieldText(error.stack),
      }
    : undefined;

/**
 * Where an error is in the user's script, from its place in the program the VM ran: the first
 * line starts with the prelude, and a compiled script maps back through its source map.
 */
const scriptPosition = (
  location: { readonly line: number; readonly column: number },
  { program, startLine, firstLineOffset }: ProgramSegment
): { readonly line: number; readonly column: number } | undefined => {
  const line = location.line - startLine + 1;
  const inBody = location.column - 1 - (line === 1 ? firstLineOffset : 0);

  if (inBody < 0 || line > program.body.split('\n').length) return undefined;

  const column = program.columnShifts
    .filter(shift => shift.line === line)
    .sort((left, right) => left.column - right.column)
    .reduce(
      (at, shift) => (at >= shift.column + Math.max(shift.delta, 0) ? at - shift.delta : at),
      inBody
    );

  if (!program.sourceMap) return { line, column };

  const original = new SourceMapConsumer(JSON.parse(program.sourceMap)).originalPositionFor({
    line,
    column,
  });

  return original.line === null || original.line === undefined
    ? undefined
    : { line: original.line, column: original.column ?? 0 };
};

/**
 * Prints an uncaught error the way Bun did: the source line with a caret, then `error: <message>`
 * and where it happened, all on stderr.
 */
const describeFailure = (error: ScriptError, segments: ReadonlyArray<ProgramSegment>): string => {
  const message = error.message
    .replace(LOCATION_SUFFIX, '')
    .replace(/^Uncaught: /, '')
    .replace(/^Error: /, '');
  const { location } = error;
  const segment = location && segments.findLast(({ startLine }) => startLine <= location.line);
  const position = segment && scriptPosition(location, segment);
  const lines: Array<string> = [];
  const sourceLine = position ? segment?.source.split('\n')[position.line - 1] : undefined;

  if (position && sourceLine !== undefined) {
    lines.push(`${position.line} | ${sourceLine}`);
    lines.push(`${' '.repeat(String(position.line).length + 3 + position.column)}^`);
  }

  lines.push(`error: ${message}`);

  if (position) {
    lines.push(`    at ${segment?.displayName}:${position.line}:${position.column + 1}`);
  }

  if (/Cannot import /.test(message)) {
    lines.push(IMPORT_HINT);
  }

  return `${lines.join('\n')}\n`;
};

const IMPORT_HINT =
  'hint: composio run scripts can import local ES modules (with import, not require()), zod, and the fs, path, os, url and process modules of Node.js; they cannot import packages or other modules. Use @composio/core from your own Node.js or Bun project for that.';

/** One file of the program: where its body starts, and what an error in it is reported against. */
type ProgramSegment = {
  readonly program: PreparedRunProgram;
  readonly source: string;
  readonly displayName: string;
  /** The program line that holds the body's first line. */
  readonly startLine: number;
  /** What precedes the body on that line. */
  readonly firstLineOffset: number;
};

const importMetaSource = (file: string, main: boolean): string => {
  const fields = {
    url: pathToFileURL(file).href,
    path: file,
    filename: file,
    dir: path.dirname(file),
    dirname: path.dirname(file),
    file: path.basename(file),
    main,
  };

  return `{ ...${JSON.stringify(fields)}, env: process.env }`;
};

/**
 * A file as an async function over its imports, and the expression that loads them. The imports are
 * initialized outside the function, where the file cannot shadow what they read.
 */
const programFunction = (
  program: PreparedRunProgram,
  file: string,
  links: ModuleLinks,
  main: boolean
) => {
  const bindings = [
    ...(program.virtualImports?.bindings ?? []),
    ...(program.body.includes(IMPORT_META_NAME)
      ? [{ local: IMPORT_META_NAME, initializer: importMetaSource(file, main) }]
      : []),
    ...(program.body.includes(LOAD_MODULE_NAME)
      ? [
          {
            local: LOAD_MODULE_NAME,
            initializer: `__composioLoader(${JSON.stringify(links)})`,
          },
        ]
      : []),
  ];
  const parameter =
    bindings.length > 0 ? (program.virtualImports?.parameter ?? '__composioVirtualImports') : '';
  const locals = bindings.map(binding => binding.local).join(', ');
  const linked = program.localImports.map(
    specifier => `await __composioModules[${links[specifier]}]()`
  );
  const initializers = bindings.map(binding => binding.initializer).join(', ');

  return {
    opener: `async (${parameter}) => { ${parameter ? `const [${locals}] = ${parameter}; ` : ''}`,
    imports: `async () => { const ${LINKED_MODULES_NAME} = [${linked.join(', ')}]; return [${initializers}]; }`,
  };
};

/**
 * The whole program: the script first, on the lines it has in its own file, then the local files it
 * imports, then the call that starts it.
 */
const wrapRunProgram = ({
  program,
  source,
  displayName,
  cwd,
  linked = { links: {}, modules: [] },
}: RunScriptParams) => {
  const segments: Array<ProgramSegment> = [];
  const imports = [program, ...linked.modules.map(module => module.program)]
    .flatMap(part => part.imports || [])
    .join(' ');

  let code = `${imports}${imports ? ' ' : ''}${RUN_SCRIPT_PRELUDE} `;

  const append = (segment: Omit<ProgramSegment, 'startLine' | 'firstLineOffset'>) => {
    const lines = code.split('\n');

    segments.push({
      ...segment,
      startLine: lines.length,
      firstLineOffset: lines.at(-1)?.length ?? 0,
    });
    code += segment.program.body;
  };

  const main = programFunction(program, path.resolve(cwd, displayName), linked.links, true);

  code += `const __composioMain = ${main.opener}`;
  append({ program, source, displayName });
  code += '\n};';
  linked.modules.forEach((module, index) => {
    const { opener, imports: moduleImports } = programFunction(
      module.program,
      module.file,
      module.links,
      false
    );

    code += `\n__composioModules[${index}] = __composioOnce(async () => (${opener}`;
    append({ program: module.program, source: module.source, displayName: module.file });
    code += `\nreturn ${module.program.exports}; })(await (${moduleImports})()));`;
  });
  code += ` const __composioResult = await (async () => __composioMain(await (${main.imports})()))().catch(__composioReport); ${EPILOGUE}`;

  return { code, segments };
};

/**
 * Runs a prepared script to its end: output goes to `io` as it is produced, and the outcome is
 * the exit code a process running the script would have had. Aborting `signal` stops the run and
 * every host call in progress, and the promise rejects with an `AbortError`.
 */
export const runScriptProgram = async (params: RunScriptParams): Promise<RunScriptOutcome> => {
  const { io } = params;
  const { helpers } = params;
  const stop = new AbortController();

  const onAbort = () => stop.abort(params.signal?.reason);

  params.signal?.addEventListener('abort', onAbort, { once: true });

  // A run whose caller already gave up never starts.
  if (params.signal?.aborted) onAbort();

  // Set once the script asked to exit: from then on nothing it does reaches the outside.
  let exitRequested: number | undefined;
  let finishedWith: number | undefined;
  // The script's uncaught error, as it reported it: the VM's own report carries no location.
  let uncaught: ThrownError | undefined;
  // An error no script code can catch, thrown by a timer callback: it ends the run at once.
  let crash: ThrownError | undefined;

  const live = () => exitRequested === undefined;

  // Host calls the script has not seen settle yet. The run waits for them before it ends, as a
  // process waits for its event loop, so an un-awaited `execute()` or timer still completes.
  let pending = 0;
  const idleWaiters: Array<() => void> = [];

  const track = <A>(promise: Promise<A>): Promise<A> => {
    pending++;
    return promise.finally(() => {
      pending--;

      if (pending === 0) {
        // A macrotask later, so the script's callbacks for the last call run first.
        setImmediate(() => {
          if (pending === 0) idleWaiters.splice(0).forEach(resolve => resolve());
        });
      }
    });
  };

  const helperCalls = createHelperCalls(live, params.onEnvironment);
  const sleeps = new Map<
    number,
    { readonly timer: ReturnType<typeof setTimeout>; readonly resolve: (fired: boolean) => void }
  >();
  // Timers cleared before their sleep started: the VM starts an async host call at its next
  // stop, so `clearTimeout` right after `setTimeout` reaches the host first.
  const cancelledSleeps = new Set<number>();
  const proxyFetches: Array<
    (input: unknown, init: unknown, signal: AbortSignal) => Promise<Response>
  > = [];
  const zod = createZodBridge();

  const write = (stream: 'stdout' | 'stderr', chunk: string) => {
    if (!live()) return;

    if (stream === 'stdout') io.stdout(chunk);
    else io.stderr(chunk);
  };

  const hostModules = createHostModules({
    assertLive: () => {
      if (!live()) throw Host.fail(EXIT_FAILURE_KIND, 'process.exit() was called.');
    },
    track,
    revive: reviveBlobs,
  });
  const runtime = Runtime.make({
    translate: { functions: 'drop', promises: 'await' },
    modules: hostModules.modules,
    globals: () => ({
      ...hostModules.globals,
      console: consoleGlobals(write, io),
      fetch: hostFetch(track),
      __composioProcess: {
        argv: [...params.argv],
        env: { ...params.env },
        cwd: params.cwd,
        platform: process.platform,
        arch: process.arch,
        pid: process.pid,
        version: process.version,
        versions: { ...process.versions },
        stdoutIsTTY: io.stdoutIsTTY,
        stderrIsTTY: io.stderrIsTTY,
      },
      __composioLoadEnvFile: Host.fn(([file]) =>
        settleSync(() =>
          parseEnv(readFileSync(path.resolve(params.cwd, String(file ?? '.env')), 'utf8'))
        )
      ),
      __composioRemovedSubAgentMessage: helpers.removedSubAgentMessage,
      __composioWrite: Host.fn(([stream, chunk]) => {
        write(stream === 'stderr' ? 'stderr' : 'stdout', String(chunk));
        return true;
      }),
      __composioExit: Host.fn(([code]) => {
        exitRequested ??= Number.isInteger(Number(code)) ? Number(code) : 0;
        stop.abort(new Error('process.exit'));
        throw Host.fail(EXIT_FAILURE_KIND, 'process.exit() was called.');
      }),
      __composioUncaught: Host.fn(([error]) => {
        uncaught = thrownError(error);
      }),
      __composioCrash: Host.fn(([error]) => {
        if (!live()) return;

        crash = thrownError(error);
        exitRequested = 1;
        stop.abort(new Error('uncaught error'));
      }),
      __composioFinish: Host.fn(([code]) => {
        finishedWith = code === undefined || code === null ? 0 : Number(code) || 0;
      }),
      __composioSleep: Host.fn(
        ([id, ms]) =>
          track(
            new Promise<boolean>(resolve => {
              if (cancelledSleeps.delete(Number(id))) {
                resolve(false);
                return;
              }

              const timer = setTimeout(
                () => {
                  sleeps.delete(Number(id));
                  resolve(true);
                },
                Math.max(0, Number(ms) || 0)
              );

              sleeps.set(Number(id), { timer, resolve });
            })
          ),
        { type: 'async' }
      ),
      __composioCancelSleep: Host.fn(([id]) => {
        const sleep = sleeps.get(Number(id));

        if (sleep) {
          clearTimeout(sleep.timer);
          sleeps.delete(Number(id));
          sleep.resolve(false);
        } else {
          cancelledSleeps.add(Number(id));
        }
      }),
      __composioIdle: Host.fn(
        () =>
          pending === 0
            ? false
            : new Promise<boolean>(resolve => idleWaiters.push(() => resolve(true))),
        { type: 'async' }
      ),
      __composioHelper: Host.fn(
        ([name, args, env], call) =>
          track(
            helperCalls.start(
              async () => {
                const [first, second, third] = Array.isArray(args) ? args : [];

                switch (name) {
                  case 'execute':
                    return helpers.execute(String(first), reviveBlobs(second), third, call.signal);
                  case 'search':
                    return helpers.search(String(first), second, call.signal);
                  case 'proxy': {
                    const proxyFetch = await helpers.proxy(String(first), second);

                    proxyFetches.push(proxyFetch);

                    const toolkit = 'toolkit' in proxyFetch ? proxyFetch.toolkit : undefined;

                    return {
                      handle: proxyFetches.length - 1,
                      toolkit: typeof toolkit === 'string' ? toolkit : String(first).trim(),
                    };
                  }
                  default:
                    throw new Error(`Unknown helper ${String(name)}`);
                }
              },
              env,
              call.signal
            )
          ),
        { type: 'async' }
      ),
      __composioProxyFetch: Host.fn(
        ([handle, input, init, env], call) =>
          track(
            helperCalls.start(
              async () => {
                const proxyFetch = proxyFetches[Number(handle)];

                if (!proxyFetch) throw new Error('This proxy() fetch function is no longer valid.');

                return new StreamingResponse(
                  await proxyFetch(
                    input,
                    isRecord(init) ? reviveRequestInit(init) : init,
                    call.signal
                  )
                );
              },
              env,
              call.signal
            )
          ),
        { type: 'async' }
      ),
      ...valueGlobals(zod),
    }),
  });
  const { code, segments } = wrapRunProgram(params);

  const describe = (error: ScriptError) => describeFailure(error, segments);

  return execute(runtime, code, stop.signal)
    .then(
      (result): RunScriptOutcome => {
        if (!result.ok) {
          io.stderr(describe(withUncaughtLocation(result.error, uncaught)));
          return { exitCode: 1 };
        }

        // An un-awaited promise that rejected would have crashed a process; it fails the run.
        const unhandled = (result.warnings ?? []).filter(warning =>
          UNHANDLED_REJECTION.test(warning.message)
        );

        unhandled.forEach(warning =>
          io.stderr(
            describe({
              kind: warning.kind,
              message: warning.message.replace(UNHANDLED_REJECTION, ''),
            })
          )
        );
        return { exitCode: unhandled.length > 0 ? 1 : (finishedWith ?? 0) };
      },
      (error: unknown): RunScriptOutcome => {
        // `process.exit()` stops the run by aborting it; any other rejection is the caller's.
        if (exitRequested !== undefined && !params.signal?.aborted) {
          if (crash)
            io.stderr(describe(withUncaughtLocation({ kind: 'Error', message: '' }, crash)));

          return { exitCode: exitRequested };
        }

        throw error;
      }
    )
    .finally(async () => {
      params.signal?.removeEventListener('abort', onAbort);
      sleeps.forEach(sleep => clearTimeout(sleep.timer));
      sleeps.clear();

      if (helperCalls.pending()) {
        stop.abort(new Error('The run ended.'));
        await helperCalls.settled();
      }
    });
};

/** Host functions over plain values: `Blob` contents and `z` schemas kept on the host. */
const valueGlobals = (zod: ReturnType<typeof createZodBridge>) => ({
  __composioZodKeys: zod.keys,
  __composioBlob: Host.fn(([parts, type]) => makeBlobData(parts, String(type ?? ''))),
  __composioBlobText: Host.fn(([data]) => {
    const blob = blobData({ [BLOB_KEY]: data });

    return blob ? new TextDecoder().decode(fromBase64(blob.base64)) : '';
  }),
  __composioBlobBytes: Host.fn(([data]) => {
    const blob = blobData({ [BLOB_KEY]: data });

    return blob ? fromBase64(blob.base64) : new Uint8Array();
  }),
  __composioZod: Host.fn(([id, method, args]) =>
    zod.call(Number(id), String(method), Array.isArray(args) ? args : [])
  ),
});

const UNHANDLED_REJECTION = /^Unhandled rejection from an un-awaited promise: /;

const PROGRAM_FRAME = /<program>:(\d+):(\d+)/;

/** The VM's failure, with the location and message of the error the script threw, when known. */
const withUncaughtLocation = (error: ScriptError, thrown: ThrownError | undefined): ScriptError => {
  if (!thrown || error.location) return error;

  const frame = PROGRAM_FRAME.exec(thrown.stack);
  const message =
    thrown.name === '' || thrown.name === 'Error'
      ? thrown.message
      : `${thrown.name}: ${thrown.message}`;
  const located = { kind: error.kind, message };

  return frame
    ? { ...located, location: { line: Number(frame[1]), column: Number(frame[2]) } }
    : located;
};
