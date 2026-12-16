import { Data, Effect, Runtime } from 'effect';

/** A failure raised by a Promise-based library such as Changesets. */
export class LibraryError extends Data.TaggedError('LibraryError')<{
  readonly message: string;
  readonly cause: unknown;
}> {}

export const fromPromise = <A>(evaluate: () => PromiseLike<A>) =>
  Effect.tryPromise({
    try: evaluate,
    catch: cause =>
      new LibraryError({
        message: cause instanceof Error ? cause.message : String(cause),
        cause,
      }),
  });

/** A script invariant that does not hold, for scripts without an error type of their own. */
export class ScriptError extends Data.TaggedError('ScriptError')<{ readonly message: string }> {}

export const fail = (message: string) => Effect.fail(new ScriptError({ message }));
export const ensure = (condition: boolean, message: string) =>
  condition ? Effect.void : fail(message);

/** Runs synchronous code that throws, failing with its message as a `ScriptError`. */
export const attempt = <A>(evaluate: () => A) =>
  Effect.try({
    try: evaluate,
    catch: cause =>
      new ScriptError({ message: cause instanceof Error ? cause.message : String(cause) }),
  });

/**
 * The script already reported why it failed: `runCommand` exits with `exitCode` (1 by default)
 * without printing or annotating anything more.
 */
export class ReportedFailure extends Data.TaggedError('ReportedFailure')<{
  readonly exitCode?: number;
}> {
  readonly [Runtime.errorReported] = false;

  get [Runtime.errorExitCode]() {
    return this.exitCode ?? 1;
  }

  override get message() {
    return 'The script reported its failure';
  }
}

export const exitWithFailure = Effect.fail(new ReportedFailure({}));
