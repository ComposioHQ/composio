/**
 * The signals a batch drains on.
 *
 * A batch writes one row per variant as each settles and prints one summary at the end. A CI step
 * that runs out of time signals the runner before it kills it, and with no handler installed
 * the process dies where it stands: the rows file stops mid-batch and no summary is printed.
 * This installs SIGTERM and SIGINT handlers for the length of one batch, so the batch can stop
 * starting variants, drain the ones in flight, write every remaining row, print its summary, and
 * end non-zero instead of vanishing.
 *
 * The handlers belong to the batch that reads them, not to the process entry point, and they
 * are removed when that scope closes: a signal after the batch is the process's again, so
 * nothing here swallows it. Node delivers a signal through a callback, which is not an
 * `Effect`, so the callback only completes a `Deferred`; the batch reads that. The host is an
 * interface, so a test drives a signal and reads the exit request without signalling the test
 * process.
 *
 * This buys the time a signal allows. A runner that follows SIGTERM with SIGKILL after a few
 * seconds cannot be drained by anyone; that is why the batch also has a wall clock of its own
 * (`budget.batchWallTimeSeconds`), which passes while the process is still in control.
 */
import { Deferred, Effect, Option, type Scope } from 'effect';

/** The signals a batch drains on. Both mean the same thing to it: stop, report, end non-zero. */
export const BATCH_SIGNALS = ['SIGTERM', 'SIGINT'] as const;
export type BatchSignal = (typeof BATCH_SIGNALS)[number];

/** The status a shell reports for a process a signal ended: 128 plus the signal's number. */
export const signalExitCode = (signal: BatchSignal): number => 128 + (signal === 'SIGINT' ? 2 : 15);

/** Where the handlers are installed and how the process is asked to end. */
export interface SignalHost {
  readonly on: (signal: BatchSignal, handler: () => void) => void;
  readonly off: (signal: BatchSignal, handler: () => void) => void;
  /** Asks the process to end with `code`; the process is not cut off where it stands. */
  readonly exit: (code: number) => void;
}

/**
 * The real process. `exit` sets the exit status instead of calling `process.exit`: the batch's
 * summary and the caller's report and final summary are written after the batch returns, and
 * exiting here would truncate the very thing this exists to print. A second signal still ends
 * the process at once, because the handlers are gone by then.
 */
export const processSignals: SignalHost = {
  on: (signal, handler) => void process.on(signal, handler),
  off: (signal, handler) => void process.off(signal, handler),
  exit: code => {
    process.exitCode = code;
  },
};

/** What a batch reads about the signals it lives under. */
export interface BatchSignals {
  /** The signal received so far, without waiting for one. */
  readonly received: Effect.Effect<Option.Option<BatchSignal>>;
  /** Waits for the first signal. */
  readonly awaitSignal: Effect.Effect<BatchSignal>;
  /**
   * Closes the account after the batch has printed its summary: when a signal arrived, the
   * process is asked to end with that signal's status. Nothing is asked when none arrived.
   */
  readonly conclude: Effect.Effect<void>;
}

/**
 * Installs the handlers and yields what the batch reads. Closing the scope removes exactly the
 * handlers this installed, which leaves the process with whatever it had before: another
 * listener, or Node's own disposition for the signal.
 */
export const installBatchSignals = (
  host: SignalHost = processSignals
): Effect.Effect<BatchSignals, never, Scope.Scope> =>
  Effect.gen(function* () {
    const first = yield* Deferred.make<BatchSignal>();
    const installed: Array<readonly [BatchSignal, () => void]> = [];

    for (const signal of BATCH_SIGNALS) {
      // The first signal is the one the batch reports; a later one changes nothing, because
      // the batch is already draining. Nothing is written outside the Deferred, so the batch
      // never reads half a signal.
      const handler = (): void => void Deferred.doneUnsafe(first, Effect.succeed(signal));

      installed.push([signal, handler]);
      host.on(signal, handler);
    }

    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        for (const [signal, handler] of installed) host.off(signal, handler);
      })
    );
    // `poll` reads the completed value without suspending: the Deferred holds an `Effect`.
    const received = Effect.flatMap(
      Deferred.poll(first),
      (held): Effect.Effect<Option.Option<BatchSignal>> =>
        Option.isSome(held)
          ? Effect.map(held.value, Option.some)
          : Effect.succeed(Option.none<BatchSignal>())
    );

    return {
      received,
      awaitSignal: Deferred.await(first),
      conclude: Effect.flatMap(received, option =>
        Option.isSome(option)
          ? Effect.sync(() => host.exit(signalExitCode(option.value)))
          : Effect.void
      ),
    };
  });
