/**
 * Runs one subprocess with an explicit environment and nothing inherited.
 *
 * Every command of the hosts package goes through here, so a child never sees the parent's
 * variables: `env` replaces the environment, it is never merged into it.
 */
import { Data, Duration, Effect, Fiber, Formatter, Option, Stream } from 'effect';
import { ChildProcess, ChildProcessSpawner } from 'effect/process';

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

export class ProcessFailure extends Data.TaggedError('first-task/hosts/ProcessFailure')<{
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
    const end: StreamEnd = Option.isNone(finished)
      ? { by: 'timeout' }
      : finished.value === null
        ? { by: 'stop', reason: stopReason ?? 'stopped' }
        : { by: 'exit', exitCode: finished.value };
    return { lines, stderr, end, ms: Date.now() - started };
  });

/** The last `limit` characters of a command's output, for an error's evidence. */
export const tail = (output: string, limit = 600): string =>
  output.length <= limit ? output.trim() : `…${output.slice(-limit).trim()}`;
