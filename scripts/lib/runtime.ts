import * as BunRuntime from '@effect/platform-bun/BunRuntime';
import * as BunServices from '@effect/platform-bun/BunServices';
import { Cause, Console, Effect, Layer, Option, Runtime } from 'effect';
import { Digest } from 'effect/crypto';
import { FetchHttpClient } from 'effect/http';
import { annotate } from './actions';
import { setExitCode } from './platform';

/** Bun platform services, fetch, and Web Crypto digests: everything a script entry point gets. */
export const ScriptServices = Layer.mergeAll(
  BunServices.layer,
  FetchHttpClient.layer,
  Digest.layerWebCrypto
);

export type ScriptServices = Layer.Success<typeof ScriptServices>;

export interface RunScriptOptions {
  /** Writes the failure as an error annotation on the workflow run first. Defaults to true. */
  readonly annotate?: boolean;
  /**
   * How a failure reaches stderr: `cause` (the default) prints the full cause with its trace,
   * `message` prints only an expected error's message, like `console.error(error.message)`,
   * and `log` logs the cause at error level, like `BunRuntime.runMain`'s own reporting.
   */
  readonly print?: 'cause' | 'message' | 'log';
  /**
   * Whether SIGINT and SIGTERM interrupt the program, as `BunRuntime.runMain` does. Defaults to
   * true; a script that handles signals itself turns it off.
   */
  readonly interruptOnSignal?: boolean;
}

export const messageOf = (error: unknown) =>
  typeof error === 'object' &&
  error !== null &&
  'message' in error &&
  typeof error.message === 'string'
    ? error.message
    : String(error);

const report = <E>(cause: Cause.Cause<E>, print: RunScriptOptions['print']) => {
  // An error marked `[Runtime.errorReported] = false` was already reported by the script.
  if (!Runtime.getErrorReported(Cause.squash(cause))) return Effect.void;

  if (print === 'log') return Cause.hasInterruptsOnly(cause) ? Effect.void : Effect.logError(cause);

  const error = Cause.findErrorOption(cause);

  return Console.error(
    print === 'message' && Option.isSome(error) ? messageOf(error.value) : Cause.pretty(cause)
  );
};

/**
 * Runs a script entry point with `ScriptServices`. A failure is annotated on the workflow run
 * (unless `annotate` is false), printed to stderr, and exits non-zero, like a thrown error.
 */
export const runScript = <A, E>(
  program: Effect.Effect<A, E, ScriptServices>,
  options: RunScriptOptions = {}
) => {
  const main = program.pipe(
    Effect.tapError(error =>
      options.annotate === false || !Runtime.getErrorReported(error)
        ? Effect.void
        : annotate('error', messageOf(error))
    ),
    Effect.tapCause(cause => report(cause, options.print)),
    Effect.provide(ScriptServices)
  );

  if (options.interruptOnSignal === false) {
    void Effect.runPromiseExit(main).then(exit => Runtime.defaultTeardown(exit, setExitCode));
    return;
  }

  BunRuntime.runMain(main, { disableErrorReporting: true });
};

/** Runs a script effect as a Promise, for modules whose exported API predates Effect. */
export const runPromise = <A, E>(program: Effect.Effect<A, E, ScriptServices>) =>
  Effect.runPromise(program.pipe(Effect.provide(ScriptServices)));
