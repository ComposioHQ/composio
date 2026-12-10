import assert from 'node:assert/strict';
import { beforeEach, mock, vi } from 'bun:test';
import { mocked } from 'test/__utils__/test-state';
import { Writable } from 'node:stream';
import { describe, expect, it, layer } from '@voila.dev/effect-bun-test';
import * as p from '@clack/prompts';
import { CANCEL_SYMBOL } from '@clack/core';
import stringWidth from 'fast-string-width';
import { Cause, Data, Effect, Exit, Fiber } from 'effect';
import {
  clampSpinnerMessage,
  getTerminalCapabilities,
  makeTerminalUI,
  TerminalUI,
} from 'src/services/terminal-ui';
import { escapeTerminalLines, escapeTerminalText } from 'src/ui/escape-terminal-text';
import { TestLive, MockConsole } from 'test/__utils__';

await mock.module('@clack/prompts', () => {
  return { ...p, confirm: vi.fn(), select: vi.fn() };
});

class TestFailure extends Data.TaggedError('test/TestFailure')<{
  readonly message: string;
}> {}

const booleanStates = [false, true] as const;

const ttyCombinations = booleanStates.flatMap(stdin =>
  booleanStates.flatMap(stdout => booleanStates.map(stderr => ({ stdin, stdout, stderr })))
);

/** An intentional Node.js Writable test double matching Clack's output contract. */
const makeSink = (isTTY: boolean) => {
  const chunks: string[] = [];
  const sink = new Writable({
    write(chunk, _encoding, callback) {
      chunks.push(String(chunk));
      callback();
    },
  });

  return Object.assign(sink, { isTTY, chunks });
};

const makeStreamedUi = (tty: { stdin: boolean; stdout: boolean; stderr: boolean }) => {
  const stdout = makeSink(tty.stdout);
  const stderr = makeSink(tty.stderr);
  const ui = makeTerminalUI({ stdin: { isTTY: tty.stdin }, stdout, stderr });

  return { ui, stdout, stderr };
};

describe('TerminalUI', () => {
  it.each(ttyCombinations)(
    'derives each capability from only the streams that serve it (stdin=$stdin, stdout=$stdout, stderr=$stderr)',
    ({ stdin, stdout, stderr }) => {
      expect(
        getTerminalCapabilities({
          stdin: { isTTY: stdin },
          stdout: { isTTY: stdout },
          stderr: { isTTY: stderr },
        })
      ).toEqual({
        stdinIsTTY: stdin,
        stdoutIsTTY: stdout,
        stderrIsTTY: stderr,
        canPrompt: stdin && stderr,
        canDecorate: stderr,
      });
    }
  );

  describe('each capability is decided only by its own streams (behavior, not booleans)', () => {
    beforeEach(() => {
      mocked(p.confirm).mockReset();
      mocked(p.select).mockReset();
    });

    it.effect('maps prompt cancellation to false for confirmation and the first selection', () =>
      Effect.gen(function* () {
        const { ui } = makeStreamedUi({ stdin: true, stdout: true, stderr: true });

        mocked(p.confirm).mockResolvedValue(CANCEL_SYMBOL);
        mocked(p.select).mockResolvedValue(CANCEL_SYMBOL);
        expect(yield* ui.confirm('proceed?', { defaultValue: true })).toBe(false);
        expect(
          yield* ui.select('pick', [
            { value: 'first', label: 'First' },
            { value: 'second', label: 'Second' },
          ])
        ).toBe('first');
      })
    );

    it.effect(
      'stdin redirected, stdout+stderr TTY: prompts fall back, stdout stays clean, decoration renders',
      () =>
        Effect.gen(function* () {
          const { ui, stdout, stderr } = makeStreamedUi({
            stdin: false,
            stdout: true,
            stderr: true,
          });
          const confirmed = yield* ui.confirm('proceed?', { defaultValue: false });

          expect(confirmed).toBe(false);
          expect(p.confirm).not.toHaveBeenCalled();

          const selected = yield* ui.select('pick', [
            { value: 'first', label: 'First' },
            { value: 'second', label: 'Second' },
          ]);

          expect(selected).toBe('first');
          expect(p.select).not.toHaveBeenCalled();

          yield* ui.output('{"machine":"data"}');
          expect(stdout.chunks).toEqual([]);

          yield* ui.output('forced-data', { force: true });
          expect(stdout.chunks.join('')).toContain('forced-data');

          yield* ui.log.info('stdin-redirect decoration');
          expect(stderr.chunks.join('')).toContain('stdin-redirect decoration');
        })
    );

    it.effect(
      'stdout piped, stdin+stderr TTY: prompting stays available, data emits, decoration renders',
      () =>
        Effect.gen(function* () {
          mocked(p.confirm).mockResolvedValue(false);
          const { ui, stdout, stderr } = makeStreamedUi({
            stdin: true,
            stdout: false,
            stderr: true,
          });
          const confirmed = yield* ui.confirm('proceed?', { defaultValue: true });

          expect(p.confirm).toHaveBeenCalledTimes(1);
          expect(confirmed).toBe(false);

          yield* ui.output('{"machine":"data"}');
          expect(stdout.chunks.join('')).toContain('{"machine":"data"}');

          yield* ui.log.info('stdout-piped decoration');
          expect(stderr.chunks.join('')).toContain('stdout-piped decoration');
        })
    );

    it.effect(
      'stderr captured, stdin+stdout TTY: no prompts, no decoration, stdout silent unless forced',
      () =>
        Effect.gen(function* () {
          const { ui, stdout, stderr } = makeStreamedUi({
            stdin: true,
            stdout: true,
            stderr: false,
          });
          const confirmed = yield* ui.confirm('proceed?', { defaultValue: true });

          expect(confirmed).toBe(true);
          expect(p.confirm).not.toHaveBeenCalled();

          yield* ui.log.info('captured decoration');
          expect(stderr.chunks).toEqual([]);

          yield* ui.output('{"machine":"data"}');
          expect(stdout.chunks).toEqual([]);

          yield* ui.output('forced-data', { force: true });
          expect(stdout.chunks.join('')).toContain('forced-data');
        })
    );

    it.effect('all streams redirected: machine output still emits', () =>
      Effect.gen(function* () {
        const { ui, stdout, stderr } = makeStreamedUi({
          stdin: false,
          stdout: false,
          stderr: false,
        });

        yield* ui.output('{"machine":"data"}');
        expect(stdout.chunks.join('')).toContain('{"machine":"data"}');

        yield* ui.log.info('invisible decoration');
        expect(stderr.chunks).toEqual([]);
      })
    );
  });

  describe('a stdout write that fails', () => {
    /**
     * A redirected stdout whose every write fails with `code`, as the OS reports it. An `error`
     * event nothing listens to, which would crash the process, is recorded in `unhandled`.
     */
    const failingStdout = (code: string) => {
      const attempts: string[] = [];
      const unhandled: unknown[] = [];
      const sink = new Writable({
        write(chunk, _encoding, callback) {
          attempts.push(String(chunk));
          callback(Object.assign(new Error(`${code}: write failed`), { code }));
        },
      });
      const emit = sink.emit.bind(sink);

      sink.emit = ((event: string | symbol, ...args: unknown[]) => {
        if (event === 'error' && sink.listenerCount('error') === 0) {
          unhandled.push(args[0]);
          return false;
        }

        return emit(event, ...args);
      }) as typeof sink.emit;
      return Object.assign(sink, { isTTY: false, attempts, unhandled });
    };

    /** Lets the stream emit what it deferred to the next turn of the event loop. */
    const settle = Effect.promise(() => new Promise<void>(resolve => setImmediate(resolve)));

    it.effect('drops the data once the reader closed stdout (EPIPE), and the command goes on', () =>
      Effect.gen(function* () {
        const stdout = failingStdout('EPIPE');
        const ui = makeTerminalUI({ stdin: { isTTY: false }, stdout, stderr: makeSink(false) });

        yield* ui.output('{"first":true}');
        yield* ui.output('{"second":true}');

        yield* settle;

        // Nothing more can reach a reader that went away, and its error does not crash the CLI.
        expect(stdout.attempts).toEqual(['{"first":true}\n']);
        expect(stdout.unhandled).toEqual([]);
      })
    );

    it.effect('completes stdoutClosed once the reader closed stdout (EPIPE)', () =>
      Effect.gen(function* () {
        const ui = makeTerminalUI({
          stdin: { isTTY: false },
          stdout: failingStdout('EPIPE'),
          stderr: makeSink(false),
        });
        const closed = yield* Effect.forkChild(ui.stdoutClosed);

        yield* Effect.yieldNow;
        expect(closed.pollUnsafe()).toBeUndefined();

        yield* ui.output('{"first":true}');

        expect(Exit.isSuccess(yield* Fiber.await(closed))).toBe(true);
      })
    );

    it.effect('leaves stdoutClosed pending while the reader takes the data', () =>
      Effect.gen(function* () {
        const ui = makeTerminalUI({
          stdin: { isTTY: false },
          stdout: makeSink(false),
          stderr: makeSink(false),
        });
        const closed = yield* Effect.forkChild(ui.stdoutClosed);

        yield* ui.output('{"first":true}');
        yield* settle;

        expect(closed.pollUnsafe()).toBeUndefined();
        yield* Fiber.interrupt(closed);
      })
    );

    it.effect('is a defect for any other failure', () =>
      Effect.gen(function* () {
        const stdout = failingStdout('EIO');
        const ui = makeTerminalUI({ stdin: { isTTY: false }, stdout, stderr: makeSink(false) });
        const exit = yield* Effect.exit(ui.output('{"machine":"data"}'));

        assert(Exit.isFailure(exit));
        expect(Cause.hasDies(exit.cause)).toBe(true);
        expect(Cause.squash(exit.cause)).toMatchObject({ code: 'EIO' });
      })
    );
  });

  describe('escaping external text for display', () => {
    // Formatting fixtures: standalone controls at each range edge, CR/LF and a tab.
    const controls = '\u0000 \u0007 \u001f \u007f \u0080 \u0085 \u009f';

    it('escapes C0, DEL and C1 controls as JSON-style escapes on one line', () => {
      expect(escapeTerminalText(`a${controls}b`)).toBe(
        'a\\u0000 \\u0007 \\u001f \\u007f \\u0080 \\u0085 \\u009fb'
      );
      expect(escapeTerminalText('one\r\ntwo\tthree')).toBe('one\\u000d\\u000atwo\\u0009three');
    });

    it('keeps printable text, backslashes, combining marks and astral characters', () => {
      const printable = 'plain C:\\temp \\u0007 e\u0301 \u{1f600} \u00a0 \u00e9';

      expect(escapeTerminalText(printable)).toBe(printable);
      expect(escapeTerminalLines(printable)).toBe(printable);
    });

    it('keeps LF and TAB in multiline text, folds CRLF and escapes a lone CR', () => {
      expect(escapeTerminalLines('one\r\ntwo\tcol\rthree\n\u0007')).toBe(
        'one\ntwo\tcol\\u000dthree\n\\u0007'
      );
    });

    it('keeps serialized JSON decodable to the same value', () => {
      const value = { 'key\u0085': 'v\u007f\u0007', lines: 'a\r\nb', nested: [{ c: '\u0086' }] };
      const shown = escapeTerminalLines(JSON.stringify(value, null, 2));

      expect(shown).not.toMatch(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/u);
      expect(JSON.parse(shown)).toEqual(value);
    });
  });

  describe('clampSpinnerMessage keeps live spinner messages on one terminal row', () => {
    it('leaves a message that fits untouched', () => {
      expect(clampSpinnerMessage(80, 'Checking for updates')).toBe('Checking for updates');
    });

    it('truncates a message longer than the row budget with an ellipsis', () => {
      const clamped = clampSpinnerMessage(40, 'x'.repeat(100));

      expect(clamped).toBe(`${'x'.repeat(32)}…`);
      expect(clamped).toHaveLength(40 - 7);
    });

    it('collapses embedded newlines into spaces', () => {
      expect(clampSpinnerMessage(80, 'line one\nline two')).toBe('line one line two');
    });

    it('never slices a message containing ANSI escape sequences', () => {
      const colored = `\u001b[32m${'x'.repeat(100)}\u001b[0m`;

      expect(clampSpinnerMessage(40, colored)).toBe(colored);
    });

    it('measures display columns, not UTF-16 code units', () => {
      // 20 CJK characters are 20 code units but 40 display columns, so at 40
      // columns they sit under a `.length` budget of 33 and over a width one.
      // A length-based clamp would pass them through and let the frame wrap.
      const message = '\u4f60\u597d'.repeat(10);

      expect(message).toHaveLength(20);
      expect(stringWidth(message)).toBe(40);

      const clamped = clampSpinnerMessage(40, message);

      expect(clamped.endsWith('…')).toBe(true);
      expect(stringWidth(clamped)).toBeLessThanOrEqual(40 - 7);
    });

    it('measures and truncates whole grapheme clusters', () => {
      const keycap = '1\uFE0F\u20E3';

      expect(stringWidth(keycap)).toBe(2);
      expect(Array.from(keycap).reduce((width, char) => width + stringWidth(char), 0)).toBe(1);

      const clamped = clampSpinnerMessage(20, keycap.repeat(20));

      expect(clamped).toMatch(/^(?:1\uFE0F\u20E3)*…$/u);
      expect(stringWidth(clamped)).toBeLessThanOrEqual(20 - 7);
    });

    it('never cuts a surrogate pair in half', () => {
      const clamped = clampSpinnerMessage(20, '\u{1f600}'.repeat(40));

      expect(clamped).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
      expect(stringWidth(clamped)).toBeLessThanOrEqual(20 - 7);
    });

    it('degrades to the ellipsis on terminals narrower than the frame overhead', () => {
      // Below SPINNER_RENDER_OVERHEAD + 1 columns no message length fits, so the
      // budget bottoms out at one column rather than jumping back up to eight.
      expect(clampSpinnerMessage(4, 'x'.repeat(100))).toBe('…');
    });

    it('keeps the rendered frame within the row at the exact budget boundary', () => {
      const columns = 20;
      const clamped = clampSpinnerMessage(columns, 'x'.repeat(100));

      // frame (1) + two spaces (2) + message + three animated dots (3).
      expect(1 + 2 + stringWidth(clamped) + 3).toBeLessThanOrEqual(columns);
    });

    // Clack ticks every 80ms and grows its animated dots by 0.125 per tick, so
    // reaching the three dots SPINNER_RENDER_OVERHEAD reserves takes 24 ticks.
    // A shorter advance renders a frame with no dots and never exercises them.
    const TICKS_PAST_THREE_DOTS = 2000;
    const LONG_UPGRADE_MESSAGE =
      'New version available: @composio/cli@0.4.0 (current: @composio/cli@0.3.2). Downloading...';

    const narrowUi = (columns: number) => {
      const stdout = makeSink(true);
      const stderr = Object.assign(makeSink(true), { columns });
      const ui = makeTerminalUI({ stdin: { isTTY: true }, stdout, stderr });

      return { ui, stderr };
    };

    /** Every frame clack redrew, i.e. the writes that carry the clamped message. */
    const clampedFrames = (stderr: { chunks: string[] }) =>
      stderr.chunks.filter(chunk => chunk.includes('…'));

    /** Drives a real clack spinner with fake timers, then always restores them. */
    const withFakeTimers = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
      Effect.acquireUseRelease(
        Effect.sync(() => vi.useFakeTimers()),
        () => effect,
        () => Effect.sync(() => vi.useRealTimers())
      );

    it.live('renders live spinner frames without wrapping in a narrow terminal', () =>
      withFakeTimers(
        Effect.gen(function* () {
          const { ui, stderr } = narrowUi(40);

          yield* ui.useMakeSpinner(LONG_UPGRADE_MESSAGE, spinner =>
            Effect.gen(function* () {
              yield* Effect.sync(() => vi.advanceTimersByTime(TICKS_PAST_THREE_DOTS));
              yield* spinner.stop('Upgrade completed!');
            })
          );

          const frames = clampedFrames(stderr);

          expect(frames.length).toBeGreaterThan(0);
          expect(frames[0]).toContain('New version available: @composio');
          // A wrapped frame is what leaks lines on every redraw tick.
          expect(frames).not.toContainEqual(expect.stringContaining('\n'));
        })
      )
    );

    it.live('clamps live message() updates, not just the start message', () =>
      withFakeTimers(
        Effect.gen(function* () {
          const { ui, stderr } = narrowUi(40);

          yield* ui.useMakeSpinner('Checking for updates...', spinner =>
            Effect.gen(function* () {
              // The upgrade flow drives its longest text through message(), not
              // start() — reverting the clamp there must fail this test.
              yield* spinner.message(LONG_UPGRADE_MESSAGE);
              yield* Effect.sync(() => vi.advanceTimersByTime(TICKS_PAST_THREE_DOTS));
              yield* spinner.stop('Upgrade completed!');
            })
          );

          const frames = clampedFrames(stderr);

          expect(frames.length).toBeGreaterThan(0);
          expect(frames[0]).toContain('New version available: @composio');
          expect(frames).not.toContainEqual(expect.stringContaining('\n'));
        })
      )
    );

    it.live('does not grow updates beyond the width Clack captured at construction', () =>
      withFakeTimers(
        Effect.gen(function* () {
          const { ui, stderr } = narrowUi(20);

          yield* ui.useMakeSpinner('Checking for updates...', spinner =>
            Effect.gen(function* () {
              stderr.columns = 80;
              yield* spinner.message(LONG_UPGRADE_MESSAGE);
              yield* Effect.sync(() => vi.advanceTimersByTime(TICKS_PAST_THREE_DOTS));
              yield* spinner.stop('Upgrade completed!');
            })
          );

          const frames = clampedFrames(stderr);

          expect(frames.length).toBeGreaterThan(0);
          expect(frames[0]).toContain('New version');
          expect(frames).not.toContainEqual(expect.stringContaining('\n'));
          expect(Math.max(...frames.map(frame => stringWidth(frame)))).toBeLessThanOrEqual(20);
        })
      )
    );

    it.live('respects a terminal that narrows after spinner construction', () =>
      withFakeTimers(
        Effect.gen(function* () {
          const { ui, stderr } = narrowUi(80);

          yield* ui.useMakeSpinner('Checking for updates...', spinner =>
            Effect.gen(function* () {
              stderr.columns = 20;
              yield* spinner.message(LONG_UPGRADE_MESSAGE);
              yield* Effect.sync(() => vi.advanceTimersByTime(TICKS_PAST_THREE_DOTS));
              yield* spinner.stop('Upgrade completed!');
            })
          );

          const frames = clampedFrames(stderr);

          expect(frames.length).toBeGreaterThan(0);
          expect(frames[0]).toContain('New version');
          expect(frames).not.toContainEqual(expect.stringContaining('\n'));
          expect(Math.max(...frames.map(frame => stringWidth(frame)))).toBeLessThanOrEqual(20);
        })
      )
    );

    it.live('clamps the withSpinner start message too', () =>
      withFakeTimers(
        Effect.gen(function* () {
          const { ui, stderr } = narrowUi(40);

          yield* ui.withSpinner(
            LONG_UPGRADE_MESSAGE,
            Effect.sync(() => vi.advanceTimersByTime(TICKS_PAST_THREE_DOTS))
          );

          const frames = clampedFrames(stderr);

          expect(frames.length).toBeGreaterThan(0);
          expect(frames).not.toContainEqual(expect.stringContaining('\n'));
        })
      )
    );
  });

  layer(TestLive())(it => {
    // -----------------------------------------------------------------------
    // Data output
    // -----------------------------------------------------------------------

    it.effect('output writes raw data capturable by MockConsole', () =>
      Effect.gen(function* () {
        const ui = yield* TerminalUI;

        yield* ui.output('ak_test123');

        const lines = yield* MockConsole.getLines();

        expect(lines).toContain('ak_test123');
      })
    );

    it.effect('error writes raw diagnostics capturable by MockConsole', () =>
      Effect.gen(function* () {
        const ui = yield* TerminalUI;

        yield* ui.error('diagnostic');

        const lines = yield* MockConsole.getLines();

        expect(lines).toContain('diagnostic');
      })
    );

    // -----------------------------------------------------------------------
    // Log text capture
    // -----------------------------------------------------------------------

    it.effect('log.info writes text capturable by MockConsole', () =>
      Effect.gen(function* () {
        const ui = yield* TerminalUI;

        yield* ui.log.info('hello from info');

        const lines = yield* MockConsole.getLines();

        expect(lines).toContain('hello from info');
      })
    );

    it.effect('log.success writes text capturable by MockConsole', () =>
      Effect.gen(function* () {
        const ui = yield* TerminalUI;

        yield* ui.log.success('operation succeeded');

        const lines = yield* MockConsole.getLines();

        expect(lines).toContain('operation succeeded');
      })
    );

    it.effect('log.warn writes text capturable by MockConsole', () =>
      Effect.gen(function* () {
        const ui = yield* TerminalUI;

        yield* ui.log.warn('something is off');

        const lines = yield* MockConsole.getLines();

        expect(lines).toContain('something is off');
      })
    );

    it.effect('log.error writes text capturable by MockConsole', () =>
      Effect.gen(function* () {
        const ui = yield* TerminalUI;

        yield* ui.log.error('something broke');

        const lines = yield* MockConsole.getLines();

        expect(lines).toContain('something broke');
      })
    );

    it.effect('log.step writes text capturable by MockConsole', () =>
      Effect.gen(function* () {
        const ui = yield* TerminalUI;

        yield* ui.log.step('step completed');

        const lines = yield* MockConsole.getLines();

        expect(lines).toContain('step completed');
      })
    );

    it.effect('note writes title and message capturable by MockConsole', () =>
      Effect.gen(function* () {
        const ui = yield* TerminalUI;

        yield* ui.note('api_key_123', 'API Key');

        const lines = yield* MockConsole.getLines();
        const output = lines.join('\n');

        expect(output).toContain('api_key_123');
        expect(output).toContain('API Key');
      })
    );

    it.effect('intro and outro write text capturable by MockConsole', () =>
      Effect.gen(function* () {
        const ui = yield* TerminalUI;

        yield* ui.intro('my command');
        yield* ui.outro('all done');

        const lines = yield* MockConsole.getLines();
        const output = lines.join('\n');

        expect(output).toContain('my command');
        expect(output).toContain('all done');
      })
    );

    // -----------------------------------------------------------------------
    // withSpinner lifecycle
    // -----------------------------------------------------------------------

    it.effect('withSpinner captures success message', () =>
      Effect.gen(function* () {
        const ui = yield* TerminalUI;
        const result = yield* ui.withSpinner('loading', Effect.succeed(42), {
          successMessage: 'loaded 42 items',
        });

        expect(result).toBe(42);
        const lines = yield* MockConsole.getLines();

        expect(lines).toContain('loaded 42 items');
      })
    );

    it.effect('withSpinner propagates errors', () =>
      Effect.gen(function* () {
        const ui = yield* TerminalUI;
        const failure = yield* ui
          .withSpinner('loading', Effect.fail(new TestFailure({ message: 'network error' })))
          .pipe(Effect.flip);

        expect(failure).toEqual(new TestFailure({ message: 'network error' }));
      })
    );

    // -----------------------------------------------------------------------
    // useMakeSpinner — auto-cleanup on error
    // -----------------------------------------------------------------------

    it.effect('useMakeSpinner auto-stops spinner on error', () =>
      Effect.gen(function* () {
        const ui = yield* TerminalUI;
        const failure = yield* ui
          .useMakeSpinner('fetching data', _spinner =>
            Effect.fail(new TestFailure({ message: 'API returned 400' }))
          )
          .pipe(Effect.flip);

        expect(failure).toEqual(new TestFailure({ message: 'API returned 400' }));

        // The spinner error message should be captured
        const lines = yield* MockConsole.getLines();

        expect(lines).toContain('fetching data');
      })
    );

    it.effect('useMakeSpinner does NOT double-stop if user already stopped', () =>
      Effect.gen(function* () {
        const ui = yield* TerminalUI;

        yield* ui.useMakeSpinner('processing', spinner =>
          Effect.gen(function* () {
            yield* spinner.stop('done processing');
          })
        );

        const lines = yield* MockConsole.getLines();

        // Should see the user's stop message, not the auto-cleanup
        expect(lines).toContain('done processing');
        // Should NOT see the default message as an error (which would happen with double-stop)
        expect(lines.filter(l => l === 'processing')).toHaveLength(0);
      })
    );

    it.effect('useMakeSpinner allows message updates before stop', () =>
      Effect.gen(function* () {
        const ui = yield* TerminalUI;

        yield* ui.useMakeSpinner('starting', spinner =>
          Effect.gen(function* () {
            yield* spinner.message('step 1');
            yield* spinner.message('step 2');
            yield* spinner.stop('finished');
          })
        );

        const lines = yield* MockConsole.getLines();

        expect(lines).toContain('finished');
      })
    );

    it.effect('useMakeSpinner returns the value from the use callback', () =>
      Effect.gen(function* () {
        const ui = yield* TerminalUI;
        const result = yield* ui.useMakeSpinner('computing', spinner =>
          Effect.gen(function* () {
            yield* spinner.stop('computed');
            return 99;
          })
        );

        expect(result).toBe(99);
      })
    );

    it.effect(
      'useMakeSpinner does NOT double-error when callback calls spinner.error then fails',
      () =>
        Effect.gen(function* () {
          const ui = yield* TerminalUI;
          const failure = yield* ui
            .useMakeSpinner('fetching', spinner =>
              Effect.gen(function* () {
                // Simulate tapError pattern: callback calls spinner.error(), then the effect fails
                yield* spinner.error('Login timed out. Please try again.');
                return yield* new TestFailure({ message: 'timed out' });
              })
            )
            .pipe(Effect.flip);

          expect(failure).toEqual(new TestFailure({ message: 'timed out' }));

          const lines = yield* MockConsole.getLines();

          // Should see the user's error message
          expect(lines).toContain('Login timed out. Please try again.');
          // Should NOT see the default spinner message as a second error
          expect(lines.filter(l => l === 'fetching')).toHaveLength(0);
        })
    );
  });
});
