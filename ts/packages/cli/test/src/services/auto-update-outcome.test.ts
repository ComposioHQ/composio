import * as BunServices from '@effect/platform-bun/BunServices';
import { describe, expect, it } from '@voila.dev/effect-bun-test';
import { Effect, FileSystem, Option, Path } from 'effect';
import {
  failedAttemptOf,
  failureToCarry,
  readOutcome,
  shortReason,
  showOutcomeNotice,
  UPDATE_OUTCOME_FILENAME,
  type UpdateOutcome,
} from 'src/services/auto-update-outcome';
import { getTerminalCapabilities, type TerminalUI } from 'src/services/terminal-ui';

const SUCCESS: UpdateOutcome = {
  from: '0.7.0',
  to: '0.7.1',
  at: '2027-01-10T00:00:00.000Z',
  result: 'success',
  shown: false,
};

const FAILURE: UpdateOutcome = {
  ...SUCCESS,
  result: 'failure',
  reason: 'The 0.7.1 executable did not run',
};

/** A terminal that records stderr lines; the notice has no way to reach stdout. */
const terminal = (
  stderrIsTTY: boolean,
  stderr: Array<string>
): Pick<TerminalUI, 'capabilities' | 'error'> => ({
  capabilities: Effect.succeed(
    getTerminalCapabilities({
      stdin: { isTTY: stderrIsTTY },
      stdout: { isTTY: stderrIsTTY },
      stderr: { isTTY: stderrIsTTY },
    })
  ),
  error: line => Effect.sync(() => stderr.push(line)),
});

const withRecord = (contents: string | undefined) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const installDir = yield* fs.makeTempDirectoryScoped({ prefix: 'composio-outcome-' });
    const file = path.join(installDir, UPDATE_OUTCOME_FILENAME);

    if (contents !== undefined) yield* fs.writeFileString(file, contents);

    return { installDir, read: fs.readFileString(file) };
  });

describe('showOutcomeNotice', () => {
  it.effect.each([
    {
      record: SUCCESS,
      line: 'Updated composio 0.7.0 → 0.7.1 automatically. Turn off with: composio upgrade --auto off',
    },
    {
      record: FAILURE,
      line: 'Automatic update to 0.7.1 failed (The 0.7.1 executable did not run). Run composio upgrade to retry.',
    },
  ])('prints a $record.result once, then marks it shown', ({ record, line }) =>
    Effect.gen(function* () {
      const { installDir } = yield* withRecord(JSON.stringify(record));
      const stderr: Array<string> = [];

      yield* showOutcomeNotice(installDir, terminal(true, stderr));
      yield* showOutcomeNotice(installDir, terminal(true, stderr));

      expect(stderr).toEqual([line]);
      expect(yield* readOutcome(installDir)).toEqual(Option.some({ ...record, shown: true }));
    }).pipe(Effect.scoped, Effect.provide(BunServices.layer))
  );

  it.effect('prints nothing while stderr is not a terminal, and keeps the record unshown', () =>
    Effect.gen(function* () {
      const { installDir } = yield* withRecord(JSON.stringify(SUCCESS));
      const stderr: Array<string> = [];

      yield* showOutcomeNotice(installDir, terminal(false, stderr));

      expect(stderr).toEqual([]);
      expect(yield* readOutcome(installDir)).toEqual(Option.some(SUCCESS));
    }).pipe(Effect.scoped, Effect.provide(BunServices.layer))
  );

  it.effect.each([
    { record: undefined },
    { record: '{not json' },
    { record: JSON.stringify({ ...SUCCESS, result: 'maybe' }) },
  ])('ignores the record $record without failing', ({ record }) =>
    Effect.gen(function* () {
      const { installDir } = yield* withRecord(record);
      const stderr: Array<string> = [];

      yield* showOutcomeNotice(installDir, terminal(true, stderr));

      expect(stderr).toEqual([]);
    }).pipe(Effect.scoped, Effect.provide(BunServices.layer))
  );
});

describe('failedAttemptOf', () => {
  it('backs off only from a failure', () => {
    expect(failedAttemptOf(Option.some(FAILURE))).toEqual(
      Option.some({ version: '0.7.1', at: new Date(FAILURE.at) })
    );
    expect(failedAttemptOf(Option.some(SUCCESS))).toEqual(Option.none());
    expect(failedAttemptOf(Option.none())).toEqual(Option.none());
  });

  it('backs off from the failure a success carried', () => {
    const carried = { version: '0.7.2', at: '2027-01-09T00:00:00.000Z' };

    expect(failedAttemptOf(Option.some({ ...SUCCESS, lastFailure: carried }))).toEqual(
      Option.some({ version: '0.7.2', at: new Date(carried.at) })
    );
  });
});

describe('failureToCarry', () => {
  const failedAt = new Date(FAILURE.at).getTime();

  const hours = (count: number) => new Date(failedAt + count * 3_600_000);

  it.each([
    { installed: '0.7.0', now: hours(1), carried: { version: '0.7.1', at: FAILURE.at } },
    { installed: '0.7.0', now: hours(25), carried: undefined },
    { installed: '0.7.1', now: hours(1), carried: undefined },
  ])('a success for $installed at $now carries $carried', ({ installed, now, carried }) => {
    expect(failureToCarry(Option.some(FAILURE), installed, now)).toEqual(carried);
  });

  it('carries a failure a success already carried', () => {
    const carried = { version: '0.7.2', at: FAILURE.at };

    expect(
      failureToCarry(Option.some({ ...SUCCESS, lastFailure: carried }), '0.7.1', hours(2))
    ).toEqual(carried);
  });
});

describe('shortReason', () => {
  it.each([
    { message: 'The 0.7.1 executable did not run', reason: 'The 0.7.1 executable did not run' },
    {
      message:
        "The signature on composio 0.7.1 doesn't match the trusted release keys. Nothing was installed.",
      reason: "The signature on composio 0.7.1 doesn't match the trusted release keys",
    },
    { message: 'first line.\nsecond line', reason: 'first line' },
  ])('keeps the first sentence of $message', ({ message, reason }) => {
    expect(shortReason(message)).toBe(reason);
  });
});
