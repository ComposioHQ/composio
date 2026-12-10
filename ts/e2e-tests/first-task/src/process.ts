/**
 * The one subprocess runner of the suite: the command spec, a run to completion, a run that
 * reads lines as they arrive, one failure type and one tail limit.
 *
 * A child's environment is always given in full: `env` replaces it and nothing is inherited,
 * so a published snippet or a coding agent can only see what the caller handed it.
 */
import { Data, Duration, Effect, Fiber, Formatter, Option, Stream } from 'effect';
import type { ChildProcessSpawner } from 'effect/process';
import { ChildProcess } from 'effect/process';
import { uuidv7 } from 'uniku/uuid/v7';

export interface CommandSpec {
  readonly command: string;
  readonly args: ReadonlyArray<string>;
  /** The complete child environment. */
  readonly env: Readonly<Record<string, string>>;
  readonly cwd: string;
  /** Written to stdin, then closed. Without it the child reads an immediate EOF. */
  readonly stdin?: string;
  readonly timeout: Duration.Input;
}

export interface Completed {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly ms: number;
}

export class ProcessFailure extends Data.TaggedError('first-task/ProcessFailure')<{
  readonly command: string;
  readonly reason: 'spawn' | 'timeout';
  readonly message: string;
  readonly cause?: unknown;
}> {}

/** A failure's cause as evidence text; empty when the platform reported none. */
export const causeText = (cause: unknown): string => {
  if (cause === undefined || cause === null) return '';

  return typeof cause === 'string' ? cause : Formatter.format(cause);
};

/** How a streamed command ended: by itself, by the deadline, or because `stop` asked. */
export type StreamEnd =
  | { readonly by: 'exit'; readonly exitCode: number }
  | { readonly by: 'timeout' }
  | { readonly by: 'stop'; readonly reason: string };

export interface Streamed {
  readonly lines: ReadonlyArray<string>;
  readonly stderr: string;
  readonly end: StreamEnd;
  readonly ms: number;
}

const text = (stream: Stream.Stream<Uint8Array, unknown>): Effect.Effect<string> =>
  Stream.mkString(Stream.decodeText(stream)).pipe(Effect.orElseSucceed(() => ''));

const spawn = (spec: CommandSpec) =>
  ChildProcess.make(spec.command, spec.args, {
    env: spec.env,
    extendEnv: false,
    cwd: spec.cwd,
    stdin: spec.stdin === undefined ? Stream.empty : Stream.encodeText(Stream.make(spec.stdin)),
    stdout: 'pipe',
    stderr: 'pipe',
    forceKillAfter: Duration.seconds(5),
  });

const spawnFailure = (spec: CommandSpec) => (cause: unknown) =>
  new ProcessFailure({
    command: spec.command,
    reason: 'spawn',
    message: `could not run ${spec.command}`,
    cause,
  });

/** Runs to completion and returns the outputs. A non-zero exit is a result, not a failure. */
export const run = (
  spec: CommandSpec
): Effect.Effect<Completed, ProcessFailure, ChildProcessSpawner.ChildProcessSpawner> =>
  Effect.gen(function* () {
    const started = Date.now();
    const finished = yield* Effect.scoped(
      Effect.gen(function* () {
        const handle = yield* spawn(spec);
        const [stdout, stderr, exitCode] = yield* Effect.all(
          [text(handle.stdout), text(handle.stderr), handle.exitCode],
          { concurrency: 'unbounded' }
        );

        return { exitCode: Number(exitCode), stdout, stderr };
      })
    ).pipe(Effect.mapError(spawnFailure(spec)), Effect.timeoutOption(spec.timeout));

    if (Option.isNone(finished)) {
      return yield* new ProcessFailure({
        command: spec.command,
        reason: 'timeout',
        message: `${spec.command} did not exit within ${Duration.format(Duration.fromInputUnsafe(spec.timeout))}`,
      });
    }

    return { ...finished.value, ms: Date.now() - started };
  });

/**
 * Runs a command that prints one event per line, reading lines as they arrive. `stop` sees
 * each line and may end the run early by returning a reason; the deadline ends it too. Either
 * way the lines read so far are returned and the process group is terminated.
 */
export const runLines = (
  spec: CommandSpec & { readonly stop?: (line: string) => string | null }
): Effect.Effect<Streamed, ProcessFailure, ChildProcessSpawner.ChildProcessSpawner> =>
  Effect.gen(function* () {
    const started = Date.now();
    const lines: Array<string> = [];

    let stopReason: string | null = null;
    let stderr = '';
    const finished = yield* Effect.scoped(
      Effect.gen(function* () {
        const handle = yield* spawn(spec);
        const readStderr = yield* Effect.forkScoped(
          Stream.runForEach(Stream.decodeText(handle.stderr), chunk =>
            Effect.sync(() => {
              stderr += chunk;
            })
          ).pipe(Effect.ignore)
        );

        yield* handle.stdout.pipe(
          Stream.decodeText,
          Stream.splitLines,
          Stream.takeUntil(line => {
            lines.push(line);
            stopReason = spec.stop?.(line) ?? null;
            return stopReason !== null;
          }),
          Stream.runDrain
        );

        if (stopReason !== null) return null;

        const exitCode = yield* handle.exitCode;

        yield* Effect.timeoutOption(Fiber.await(readStderr), Duration.seconds(2));
        return Number(exitCode);
      })
    ).pipe(Effect.mapError(spawnFailure(spec)), Effect.timeoutOption(spec.timeout));

    let end: StreamEnd = { by: 'timeout' };

    if (Option.isSome(finished)) {
      end =
        finished.value === null
          ? { by: 'stop', reason: stopReason ?? 'stopped' }
          : { by: 'exit', exitCode: finished.value };
    }

    return { lines, stderr, end, ms: Date.now() - started };
  });

/**
 * How much of a command's output is quoted as evidence. One limit for hosts and examples
 * alike: the same failure read through two callers truncates at the same place.
 */
export const TAIL_LIMIT = 600;

/** The last `limit` characters of a command's output, for an error's evidence. */
export const tail = (output: string, limit = TAIL_LIMIT): string =>
  output.length <= limit ? output.trim() : `…${output.slice(-limit).trim()}`;

/** PATH and HOME only: what a tool needs to start, and nothing that carries a credential. */
export const baseEnv = (home: string) => ({
  HOME: home,
  PATH: process.env.PATH ?? '/usr/bin:/bin',
  NO_COLOR: '1',
});

/** Two independently randomized UUIDs keep the time-ordered IDs suitable for a local credential. */
export const localProxyKey = (prefix: string): string => `${prefix}${uuidv7({})}-${uuidv7({})}`;

/** Quote one literal argument for a POSIX shell. */
export const shellQuote = (value: string): string => `'${value.replaceAll("'", "'\\''")}'`;

/** Options are present in a help text when each appears as a whole word. */
export const missingFlags = (help: string, flags: ReadonlyArray<string>): ReadonlyArray<string> =>
  flags.filter(
    flag =>
      !new RegExp(
        `(^|[^A-Za-z0-9-])${flag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^A-Za-z0-9-])`,
        'm'
      ).test(help)
  );
