import process from 'node:process';
import type { Writable } from 'node:stream';
import { getColumns } from '@clack/core';
import * as p from '@clack/prompts';
import stringWidth from 'fast-string-width';
import { Context, Data, Deferred, Effect, Exit, Layer, Predicate } from 'effect';

export type TtyLikeStream = {
  readonly isTTY?: boolean;
};

export type TerminalStdio = {
  readonly stdin: TtyLikeStream;
  readonly stdout: TtyLikeStream;
  readonly stderr: TtyLikeStream;
};

/**
 * Per-stream terminal capabilities.
 *
 * The three streams are independent contracts, so each derived capability
 * depends only on the streams that actually serve it:
 *
 * - `canPrompt` — stdin must accept human input and stderr must display the
 *   Clack prompt. stdout is irrelevant: piping data must not change prompting
 *   or authentication behavior.
 * - `canDecorate` — decoration (spinners, logs, notes) renders on stderr, so it
 *   only needs stderr.
 * - machine output — `TerminalUI.output()` consults `stdoutIsTTY` alone.
 *
 * There is deliberately no aggregate "interactive" flag: it conflated these
 * concerns and let output routing change program behavior.
 */
export type TerminalCapabilities = {
  readonly stdinIsTTY: boolean;
  readonly stdoutIsTTY: boolean;
  readonly stderrIsTTY: boolean;
  /** Whether Clack prompts can run (`stdinIsTTY && stderrIsTTY`). */
  readonly canPrompt: boolean;
  /** Whether stderr decoration can render (`stderrIsTTY`). */
  readonly canDecorate: boolean;
};

/** Classify terminal streams without coupling callers or tests to Node globals. */
export const getTerminalCapabilities = (stdio: TerminalStdio): TerminalCapabilities => {
  const stdinIsTTY = Boolean(stdio.stdin.isTTY);
  const stdoutIsTTY = Boolean(stdio.stdout.isTTY);
  const stderrIsTTY = Boolean(stdio.stderr.isTTY);

  return {
    stdinIsTTY,
    stdoutIsTTY,
    stderrIsTTY,
    canPrompt: stdinIsTTY && stderrIsTTY,
    canDecorate: stderrIsTTY,
  };
};

// ---------------------------------------------------------------------------
// SpinnerHandle — returned by `useMakeSpinner` for manual control
// ---------------------------------------------------------------------------

export interface SpinnerHandle {
  /** Update the spinner message while it's running. */
  readonly message: (msg: string) => Effect.Effect<void>;
  /** Stop the spinner with a success message. */
  readonly stop: (msg?: string) => Effect.Effect<void>;
  /** Stop the spinner with an error message. */
  readonly error: (msg?: string) => Effect.Effect<void>;
}

// ---------------------------------------------------------------------------
// TerminalUI — Effect service for structured terminal output
// ---------------------------------------------------------------------------

/**
 * A Clack prompt (`select`/`confirm`) rejected instead of resolving.
 * Cancellation is NOT this error — cancel returns the documented
 * fallback value. This fires when the streams backing the prompt fail
 * mid-session (e.g. the terminal disappears while the question is
 * open), which the caller cannot meaningfully recover from.
 */
export class TerminalPromptError extends Data.TaggedError('TerminalPromptError')<{
  readonly message: string;
  readonly cause: unknown;
}> {}

export interface TerminalUI {
  /** Capabilities of the streams backing this terminal service. */
  readonly capabilities: Effect.Effect<TerminalCapabilities>;

  /**
   * Write raw data to stdout for piping and scripting.
   *
   * This is the ONLY method that writes to stdout — everything else goes to stderr.
   * When stdout is a TTY (a human is watching it), this is a no-op — the human already
   * sees the data via decoration on stderr. When stdout is redirected (pipe, subshell,
   * file), the raw value is written for machine consumption. Only stdout's own TTY
   * state participates in this decision; redirecting stdin or stderr must never make
   * data leak onto a visible stdout terminal.
   *
   * It completes once the stream took the data. After a reader closed stdout early (EPIPE),
   * the data is dropped and the command goes on; any other write failure is a defect.
   *
   * Use this for values that scripts should capture (API keys, version strings, etc.).
   */
  readonly output: (data: string, options?: { readonly force?: boolean }) => Effect.Effect<void>;

  /**
   * Completes once a reader closed stdout early (EPIPE), from which point `output` drops its
   * data; never completes otherwise. A command that keeps producing data until stopped (a
   * listener) races it, so it stops once nobody reads what it writes.
   */
  readonly stdoutClosed: Effect.Effect<void>;

  /**
   * Write an unformatted line to stderr even when stderr is redirected.
   *
   * Use this for diagnostics and protocol metadata that must survive piping.
   * Human-facing decoration belongs in `log`, `note`, `intro`, or `outro`.
   */
  readonly error: (data: string) => Effect.Effect<void>;

  /** Display a session start marker (e.g., `┌  title`). Writes to stderr. */
  readonly intro: (title: string) => Effect.Effect<void>;
  /** Display a session end marker (e.g., `└  message`). Writes to stderr. */
  readonly outro: (message: string) => Effect.Effect<void>;

  /** Structured log output with severity-specific symbols. */
  readonly log: {
    /** Blue info marker. */
    readonly info: (message: string) => Effect.Effect<void>;
    /** Green success marker. */
    readonly success: (message: string) => Effect.Effect<void>;
    /** Yellow warning marker. */
    readonly warn: (message: string) => Effect.Effect<void>;
    /** Red error marker. */
    readonly error: (message: string) => Effect.Effect<void>;
    /** Green step marker (for completed steps). */
    readonly step: (message: string) => Effect.Effect<void>;
    /** Generic log message with bar guide. */
    readonly message: (message: string) => Effect.Effect<void>;
  };

  /** Display a boxed note with optional title. */
  readonly note: (message: string, title?: string) => Effect.Effect<void>;

  /**
   * Wrap an Effect computation in a spinner.
   * The spinner starts before the effect runs and stops/errors on completion.
   */
  readonly withSpinner: <A, E, R>(
    message: string,
    effect: Effect.Effect<A, E, R>,
    options?: {
      readonly successMessage?: string | ((result: A) => string);
      readonly errorMessage?: string;
    }
  ) => Effect.Effect<A, E, R>;

  /**
   * Ask the user a yes/no confirmation question.
   * When prompting is unavailable, returns `defaultValue` (defaults to `true`).
   * Fails with `TerminalPromptError` if the prompt's streams fail mid-session.
   */
  readonly confirm: (
    message: string,
    options?: { readonly defaultValue?: boolean }
  ) => Effect.Effect<boolean, TerminalPromptError>;

  /**
   * Present a single-select list to the user.
   * When prompting is unavailable, returns the first option's value.
   * Fails with `TerminalPromptError` if the prompt's streams fail mid-session.
   */
  readonly select: <Value>(
    message: string,
    options: ReadonlyArray<{
      readonly value: Value;
      readonly label: string;
      readonly hint?: string;
    }>
  ) => Effect.Effect<Value, TerminalPromptError>;

  /**
   * Create a controllable spinner that is automatically stopped on error or interruption.
   * The `use` function receives a SpinnerHandle and must return an Effect.
   * On success: the caller should call `spinner.stop(...)` inside `use`.
   * On failure: the spinner is automatically stopped with an error message.
   * On interruption: the spinner is automatically cancelled.
   */
  readonly useMakeSpinner: <A, E, R>(
    message: string,
    use: (spinner: SpinnerHandle) => Effect.Effect<A, E, R>
  ) => Effect.Effect<A, E, R>;
}

export const TerminalUI = Context.Service<TerminalUI>('services/TerminalUI');

// ---------------------------------------------------------------------------
// makeTerminalUI — build a TerminalUI from explicit streams
// ---------------------------------------------------------------------------

/**
 * Intentionally a Node.js Writable rather than an Effect Sink: Clack accepts
 * Writable streams and writes to them synchronously.
 */
type TerminalWritable = TtyLikeStream & Writable;

type TerminalUIStreams = {
  readonly stdin: TtyLikeStream;
  readonly stdout: TerminalWritable;
  readonly stderr: TerminalWritable;
};

// Clack's spinner erases the previous frame by re-wrapping the raw message,
// but it renders `${frame}  ${message}${dots}` — three prefix columns plus up
// to three animated dots the erase math never sees. Once those extras push the
// rendered frame across a wrap boundary, the erase under-counts lines and
// every tick leaks one: an endless scroll in terminals narrower than the
// message. Keep live spinner messages to a single terminal row so the redraw
// arithmetic cannot diverge.
//
// The invariant holds for terminals of at least SPINNER_RENDER_OVERHEAD + 1
// columns. Below that the frame prefix alone overflows the row and no message
// length can keep it on one line, so the budget degrades to just the ellipsis.
const SPINNER_RENDER_OVERHEAD = 7; // frame + two spaces (3) + animated dots (3) + last-column safety (1)
const graphemeSegmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

export const clampSpinnerMessage = (columns: number, message: string): string => {
  const singleLine = message.replace(/\s*\r?\n\s*/g, ' ');

  if (singleLine.includes('\u001b')) {
    return singleLine; // truncating could split an ANSI escape sequence
  }

  const budget = Math.max(columns - SPINNER_RENDER_OVERHEAD, 1);

  if (stringWidth(singleLine) <= budget) {
    return singleLine;
  }

  // Measure whole grapheme clusters in display columns. Measuring individual
  // code points under-counts sequences such as keycap emoji, while slicing by
  // UTF-16 length can split surrogate pairs or joined emoji. One column is
  // reserved for the ellipsis.
  let clamped = '';
  let width = 0;

  for (const { segment } of graphemeSegmenter.segment(singleLine)) {
    const segmentWidth = stringWidth(segment);

    if (width + segmentWidth > budget - 1) {
      break;
    }

    clamped += segment;
    width += segmentWidth;
  }

  return `${clamped}…`;
};

type StartedClackSpinner = {
  readonly raw: p.SpinnerResult;
  readonly updateMessage: (message: string) => void;
};

function createClackSpinnerHandle(
  spinner: StartedClackSpinner,
  defaultMessage: string
): { handle: SpinnerHandle; isStopped: () => boolean } {
  let stopped = false;
  return {
    handle: {
      message: (msg: string) => Effect.sync(() => spinner.updateMessage(msg)),
      stop: (msg?: string) =>
        Effect.sync(() => {
          stopped = true;
          spinner.raw.stop(msg ?? defaultMessage);
        }),
      error: (msg?: string) =>
        Effect.sync(() => {
          stopped = true;
          spinner.raw.error(msg ?? defaultMessage);
        }),
    },
    isStopped: () => stopped,
  };
}

/** Whether a write failed because the reader of the pipe went away. */
const isBrokenPipe = (error: unknown): boolean =>
  Predicate.hasProperty(error, 'code') && error.code === 'EPIPE';

/** No-op spinner handle used when decoration is suppressed (stderr redirected). */
const silentSpinnerHandle: SpinnerHandle = {
  message: () => Effect.void,
  stop: () => Effect.void,
  error: () => Effect.void,
};

/**
 * Build a TerminalUI backed by the given streams.
 *
 * Each stream governs exactly one concern:
 * - stdin + stderr decide prompting (`canPrompt`);
 * - stdout alone decides machine output (`output()` writes only when stdout
 *   is not a TTY, or when `force` is set);
 * - stderr alone decides decoration (`canDecorate`).
 */
export const makeTerminalUI = (streams: TerminalUIStreams): TerminalUI => {
  const capabilities = getTerminalCapabilities(streams);
  const { canPrompt, canDecorate, stdoutIsTTY } = capabilities;
  const stderr = streams.stderr;

  const decorate = (render: () => void): Effect.Effect<void> => {
    if (!canDecorate) {
      return Effect.void;
    }

    return Effect.sync(render);
  };

  // Done once the reader of stdout went away: nothing written after can reach it.
  const stdoutClosed = Deferred.makeUnsafe<void>();

  // A failed write reaches its callback and is also emitted as an `error` event, which crashes
  // the process when nothing listens. `writeStdout` reports every failure from the callback, and
  // listens only once it writes, so a process that never writes data keeps the default.
  let ignoringStdoutErrorEvents = false;

  /**
   * Writes `chunk` to stdout once the stream took it. A reader that closed the pipe early
   * (EPIPE, as `head` can) chose to stop reading, so the data is dropped and the command goes
   * on; any other write failure is a defect.
   */
  const writeStdout = (chunk: string): Effect.Effect<void> =>
    Effect.suspend(() => {
      if (Deferred.isDoneUnsafe(stdoutClosed)) {
        return Effect.void;
      }

      if (!ignoringStdoutErrorEvents) {
        ignoringStdoutErrorEvents = true;
        streams.stdout.on('error', () => {});
      }

      return Effect.callback<void>(resume => {
        streams.stdout.write(chunk, error => {
          if (error === null || error === undefined) {
            resume(Effect.void);
          } else if (isBrokenPipe(error)) {
            Deferred.doneUnsafe(stdoutClosed, Effect.void);
            resume(Effect.void);
          } else {
            resume(Effect.die(error));
          }
        });
      });
    });

  /** Start a clack spinner on stderr, clamped to a single terminal row. */
  const startSpinner = (message: string): StartedClackSpinner => {
    // Clack captures this width during construction and continues wrapping
    // against it. Updates may respect a later narrower terminal, but must never
    // grow beyond Clack's fixed width.
    const initialColumns = getColumns(stderr);
    const raw = p.spinner({ output: stderr });

    raw.start(clampSpinnerMessage(initialColumns, message));
    return {
      raw,
      updateMessage: msg =>
        raw.message(clampSpinnerMessage(Math.min(initialColumns, getColumns(stderr)), msg)),
    };
  };

  return {
    capabilities: Effect.succeed(capabilities),

    output: (data, options) =>
      options?.force || !stdoutIsTTY ? writeStdout(`${data}\n`) : Effect.void,

    stdoutClosed: Deferred.await(stdoutClosed),

    error: data => Effect.sync(() => stderr.write(`${data}\n`)),

    intro: title => decorate(() => p.intro(title, { output: stderr })),
    outro: message => decorate(() => p.outro(message, { output: stderr })),

    log: {
      info: message => decorate(() => p.log.info(message, { output: stderr })),
      success: message => decorate(() => p.log.success(message, { output: stderr })),
      warn: message => decorate(() => p.log.warn(message, { output: stderr })),
      error: message => decorate(() => p.log.error(message, { output: stderr })),
      step: message => decorate(() => p.log.step(message, { output: stderr })),
      message: message => decorate(() => p.log.message(message, { output: stderr })),
    },

    note: (message, title) =>
      decorate(() => p.note(message, title ?? '', { format: line => line, output: stderr })),

    select: ((
      message: string,
      options: ReadonlyArray<{ value: unknown; label: string; hint?: string }>
    ) => {
      if (!canPrompt) {
        return Effect.succeed(options[0].value);
      }

      // The prompt itself is fallible (stream failure while the question is
      // open), so it surfaces as a typed TerminalPromptError rather than an
      // Effect.promise defect.
      return Effect.tryPromise({
        try: async () => {
          const result = await p.select({
            message,
            options: [...options],
            output: stderr,
          });

          // p.select returns Value | symbol (symbol on cancel)
          if (typeof result === 'symbol') return options[0].value;

          return result;
        },
        catch: cause => new TerminalPromptError({ message: 'Select prompt failed.', cause }),
      });
    }) as TerminalUI['select'],

    confirm: (message, options) => {
      if (!canPrompt) {
        return Effect.succeed(options?.defaultValue ?? true);
      }

      return Effect.tryPromise({
        try: async () => {
          const result = await p.confirm({
            message,
            initialValue: options?.defaultValue ?? true,
            output: stderr,
          });

          if (p.isCancel(result)) return false;

          return result;
        },
        catch: cause => new TerminalPromptError({ message: 'Confirm prompt failed.', cause }),
      });
    },

    withSpinner: (message, effect, options) => {
      if (!canDecorate) {
        return effect;
      }

      return Effect.acquireUseRelease(
        Effect.sync(() => startSpinner(message)),
        () => effect,
        (spinner, exit) =>
          Effect.sync(() => {
            if (Exit.isSuccess(exit)) {
              let successMessage = message;
              const configuredSuccessMessage = options?.successMessage;

              if (typeof configuredSuccessMessage === 'function') {
                successMessage = configuredSuccessMessage(exit.value);
              } else if (configuredSuccessMessage !== undefined) {
                successMessage = configuredSuccessMessage;
              }

              spinner.raw.stop(successMessage);
            } else {
              spinner.raw.error(options?.errorMessage ?? message);
            }
          })
      );
    },

    useMakeSpinner: (message, use) => {
      if (!canDecorate) {
        return use(silentSpinnerHandle);
      }

      return Effect.acquireUseRelease(
        Effect.sync(() => {
          const spinner = startSpinner(message);
          const { handle, isStopped } = createClackSpinnerHandle(spinner, message);

          return { raw: spinner.raw, handle, isStopped };
        }),
        ({ handle }) => use(handle),
        ({ raw, isStopped }, exit) =>
          Effect.sync(() => {
            // Only clean up if the spinner hasn't been stopped/errored by the callback
            if (Exit.isFailure(exit) && !isStopped()) {
              raw.error(message);
            }
          })
      );
    },
  };
};

// ---------------------------------------------------------------------------
// TerminalUILive — production layer using @clack/prompts
// ---------------------------------------------------------------------------

/** A script's own output streams; see `scriptOutputStreams`. */
export type ScriptOutputStreams = {
  readonly stdout: (chunk: string) => void;
  readonly stderr: (chunk: string) => void;
  readonly stdoutIsTTY: boolean;
  readonly stderrIsTTY: boolean;
  /** Resolves once everything written so far reached the reader, or the reader went away. */
  readonly drain: () => Promise<void>;
};

/**
 * The process's stdout and stderr for a `composio run` script, which writes its own bytes (no
 * added newline, no TTY gating). A reader that closed stdout early (EPIPE) chose to stop reading: later stdout
 * writes are dropped and the script goes on, as `TerminalUI.output` does.
 */
export const scriptOutputStreams = (): ScriptOutputStreams => {
  let stdoutClosed = false;
  let unwritten = 0;
  let waiting: Array<() => void> = [];
  const stdout = process.stdout;

  const written = () => {
    unwritten--;

    if (unwritten > 0) return;

    waiting.forEach(resolve => resolve());
    waiting = [];
  };

  stdout.on('error', error => {
    if (isBrokenPipe(error)) stdoutClosed = true;
  });
  return {
    stdout: chunk => {
      if (!stdoutClosed) {
        unwritten++;
        stdout.write(chunk, error => {
          written();

          if (error !== null && error !== undefined && isBrokenPipe(error)) stdoutClosed = true;
        });
      }
    },
    stderr: chunk => {
      unwritten++;
      process.stderr.write(chunk, written);
    },
    drain: () =>
      unwritten === 0 ? Promise.resolve() : new Promise(resolve => waiting.push(resolve)),
    stdoutIsTTY: stdout.isTTY === true,
    stderrIsTTY: process.stderr.isTTY === true,
  };
};

export const TerminalUILive = Layer.succeed(
  TerminalUI,
  makeTerminalUI({
    stdin: process.stdin,
    stdout: process.stdout,
    stderr: process.stderr,
  })
);
