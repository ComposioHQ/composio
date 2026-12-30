import { Data, Effect, Fiber, Stream } from 'effect';
import { ChildProcess, ChildProcessSpawner } from 'effect/process';

export class CommandError extends Data.TaggedError('CommandError')<{
  readonly message: string;
  readonly exitCode: number;
}> {}

export interface CommandResult {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
}

export interface CommandOptions {
  readonly cwd?: string;
  readonly env?: Record<string, string | undefined>;
  readonly output?: 'pipe' | 'inherit';
  readonly input?: string;
}

const text = <E>(stream: Stream.Stream<Uint8Array, E>) =>
  stream.pipe(Stream.decodeText(), Stream.mkString);

const commandFailure = (command: string, exitCode: number, output: string) =>
  new CommandError({ message: `${command} failed: ${output || exitCode}`, exitCode });

/** Runs a command to completion and reports its exit code without failing on it. */
export const spawn = (command: string, args: ReadonlyArray<string>, options: CommandOptions = {}) =>
  Effect.scoped(
    Effect.gen(function* () {
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
      const output = options.output ?? 'pipe';
      const handle = yield* spawner.spawn(
        ChildProcess.make(command, args, {
          cwd: options.cwd,
          env: options.env,
          extendEnv: true,
          stdin:
            options.input === undefined
              ? 'ignore'
              : Stream.make(new TextEncoder().encode(options.input)),
          stdout: output,
          stderr: output,
        })
      );
      const [stdout, stderr, exitCode] = yield* Effect.all(
        [text(handle.stdout), text(handle.stderr), handle.exitCode],
        { concurrency: 'unbounded' }
      );

      return { exitCode: Number(exitCode), stdout, stderr } satisfies CommandResult;
    })
  );

/** Runs a command and returns stdout, failing with its output when it exits non-zero. */
export const run = (command: string, args: ReadonlyArray<string>, options: CommandOptions = {}) =>
  spawn(command, args, options).pipe(
    Effect.flatMap(result =>
      result.exitCode === 0
        ? Effect.succeed(result.stdout)
        : Effect.fail(commandFailure(command, result.exitCode, result.stderr || result.stdout))
    )
  );

/**
 * Streams a command's stdout without buffering it, failing with its stderr when it exits non-zero.
 * Ending the stream early stops the command.
 */
export const streamStdout = (
  command: string,
  args: ReadonlyArray<string>,
  options: Pick<CommandOptions, 'cwd' | 'env'> = {}
) =>
  Stream.unwrap(
    Effect.gen(function* () {
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
      const handle = yield* spawner.spawn(
        ChildProcess.make(command, args, {
          cwd: options.cwd,
          env: options.env,
          extendEnv: true,
          stdin: 'ignore',
        })
      );
      const stderr = yield* Effect.forkScoped(text(handle.stderr));
      const checkExit = Effect.gen(function* () {
        const exitCode = Number(yield* handle.exitCode);

        if (exitCode !== 0) {
          return yield* commandFailure(command, exitCode, yield* Fiber.join(stderr));
        }
      });

      return handle.stdout.pipe(Stream.concat(Stream.fromEffectDrain(checkExit)));
    })
  );
