import * as BunRuntime from '@effect/platform-bun/BunRuntime';
import * as BunServices from '@effect/platform-bun/BunServices';
import { Cause, Console, Effect, Layer } from 'effect';
import { Digest } from 'effect/crypto';
import { FetchHttpClient } from 'effect/http';
import { annotate } from './actions';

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
}

const messageOf = (error: unknown) =>
  typeof error === 'object' &&
  error !== null &&
  'message' in error &&
  typeof error.message === 'string'
    ? error.message
    : String(error);

/**
 * Runs a script entry point with `ScriptServices`. A failure is annotated on the workflow run
 * (unless `annotate` is false), printed in full, and exits non-zero, like a thrown error.
 */
export const runScript = <A, E>(
  program: Effect.Effect<A, E, ScriptServices>,
  options: RunScriptOptions = {}
) =>
  BunRuntime.runMain(
    program.pipe(
      Effect.tapError(error =>
        options.annotate === false ? Effect.void : annotate('error', messageOf(error))
      ),
      Effect.tapCause(cause => Console.error(Cause.pretty(cause))),
      Effect.provide(ScriptServices)
    ),
    { disableErrorReporting: true }
  );
