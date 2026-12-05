/**
 * Subprocess helper for the examples runner. A child's environment is always given in full:
 * nothing is inherited, so a published snippet can only see what the plan handed it.
 */
import { Data, Duration, Effect, Option, Stream } from 'effect';
import { ChildProcess, ChildProcessSpawner } from 'effect/process';

export interface CommandSpec {
  readonly command: string;
  readonly args: ReadonlyArray<string>;
  /** The complete child environment. */
  readonly env: Readonly<Record<string, string>>;
  readonly cwd: string;
  readonly stdin?: string;
  readonly timeout: Duration.Input;
}

export interface Completed {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly ms: number;
}

export class CommandError extends Data.TaggedError('first-task/examples/CommandError')<{
  readonly command: string;
  readonly reason: 'spawn' | 'timeout';
  readonly message: string;
  readonly cause?: unknown;
}> {}

const text = (stream: Stream.Stream<Uint8Array, unknown>): Effect.Effect<string> =>
  Stream.mkString(Stream.decodeText(stream)).pipe(Effect.orElseSucceed(() => ''));

/** Runs to completion. A non-zero exit is a result, not a failure. */
export const runCommand = (
  spec: CommandSpec
): Effect.Effect<Completed, CommandError, ChildProcessSpawner.ChildProcessSpawner> =>
  Effect.gen(function* () {
    const started = Date.now();
    const finished = yield* Effect.scoped(
      Effect.gen(function* () {
        const handle = yield* ChildProcess.make(spec.command, spec.args, {
          env: spec.env,
          extendEnv: false,
          cwd: spec.cwd,
          stdin:
            spec.stdin === undefined ? Stream.empty : Stream.encodeText(Stream.make(spec.stdin)),
          stdout: 'pipe',
          stderr: 'pipe',
          forceKillAfter: Duration.seconds(5),
        });
        const [stdout, stderr, exitCode] = yield* Effect.all(
          [text(handle.stdout), text(handle.stderr), handle.exitCode],
          { concurrency: 'unbounded' }
        );
        return { exitCode: Number(exitCode), stdout, stderr };
      })
    ).pipe(
      Effect.mapError(
        cause =>
          new CommandError({
            command: spec.command,
            reason: 'spawn',
            message: `could not run ${spec.command}`,
            cause,
          })
      ),
      Effect.timeoutOption(spec.timeout)
    );
    if (Option.isNone(finished)) {
      return yield* new CommandError({
        command: spec.command,
        reason: 'timeout',
        message: `${spec.command} ${spec.args.join(' ')} did not exit in time`,
      });
    }
    return { ...finished.value, ms: Date.now() - started };
  });

/** The last `limit` characters of an output, short enough to quote as evidence. */
export const tail = (output: string, limit = 400): string =>
  output.length <= limit ? output.trim() : `…${output.slice(-limit).trim()}`;

/** PATH and HOME only: what a tool needs to start, and nothing that carries a credential. */
export const baseEnv = (home: string): Record<string, string> => ({
  HOME: home,
  PATH: process.env.PATH ?? '/usr/bin:/bin',
  NO_COLOR: '1',
});
