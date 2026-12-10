import { Data, Effect } from 'effect';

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
