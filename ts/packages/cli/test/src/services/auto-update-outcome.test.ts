import * as BunServices from '@effect/platform-bun/BunServices';
import { describe, expect, it } from '@voila.dev/effect-bun-test';
import { Effect, FileSystem, Option, Path } from 'effect';
import {
  failedAttemptsOf,
  failuresToCarry,
  readOutcome,
  shortReason,
  showOutcomeNotice,
  UPDATE_OUTCOME_FILENAME,
  type UpdateOutcome,
  writeOutcome,
} from 'src/services/auto-update-outcome';
import { INSTALL_LOCK_NAME, installLockOwnerFile } from 'src/services/install-lock';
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
  stderr: Array<string>,
  whilePrinting: Effect.Effect<void> = Effect.void
): Pick<TerminalUI, 'capabilities' | 'error'> => ({
  capabilities: Effect.succeed(
    getTerminalCapabilities({
      stdin: { isTTY: stderrIsTTY },
      stdout: { isTTY: stderrIsTTY },
      stderr: { isTTY: stderrIsTTY },
    })
  ),
  error: line =>
    Effect.andThen(
      whilePrinting,
      Effect.sync(() => stderr.push(line))
    ),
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

  it.effect('leaves a newer record the updater saved while the notice printed unshown', () =>
    Effect.gen(function* () {
      const { installDir } = yield* withRecord(JSON.stringify(FAILURE));
      const newer: UpdateOutcome = { ...SUCCESS, to: '0.7.2', at: '2027-01-11T00:00:00.000Z' };
      const stderr: Array<string> = [];
      const services = yield* Effect.context<FileSystem.FileSystem | Path.Path>();
      const updaterWrites = writeOutcome(installDir, newer).pipe(
        Effect.orDie,
        Effect.provideContext(services)
      );

      yield* showOutcomeNotice(installDir, terminal(true, stderr, updaterWrites));

      expect(stderr).toHaveLength(1);
      expect(yield* readOutcome(installDir)).toEqual(Option.some(newer));
    }).pipe(Effect.scoped, Effect.provide(BunServices.layer))
  );

  it.effect('marks nothing while another writer holds the install lock, and shows it again', () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const { installDir } = yield* withRecord(JSON.stringify(SUCCESS));
      const lock = path.join(installDir, INSTALL_LOCK_NAME);
      const stderr: Array<string> = [];

      yield* fs.makeDirectory(lock);
      yield* fs.writeFileString(
        path.join(lock, installLockOwnerFile('theirs')),
        'token theirs\npid 4242\nhost elsewhere\n'
      );
      yield* showOutcomeNotice(installDir, terminal(true, stderr));
      yield* fs.remove(lock, { recursive: true });
      yield* showOutcomeNotice(installDir, terminal(true, stderr));
      yield* showOutcomeNotice(installDir, terminal(true, stderr));

      expect(stderr).toHaveLength(2);
      expect(yield* readOutcome(installDir)).toEqual(Option.some({ ...SUCCESS, shown: true }));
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

describe('failedAttemptsOf', () => {
  it('remembers a failure record, and nothing for a success that carried none', () => {
    expect(failedAttemptsOf(Option.some(FAILURE))).toEqual([
      { version: '0.7.1', at: new Date(FAILURE.at) },
    ]);
    expect(failedAttemptsOf(Option.some(SUCCESS))).toEqual([]);
    expect(failedAttemptsOf(Option.none())).toEqual([]);
  });

  it('remembers every failure a record carried, and the one earlier builds wrote', () => {
    const recentFailures = [
      { version: '0.7.2', at: '2027-01-09T00:00:00.000Z' },
      { version: '0.7.3', at: '2027-01-09T06:00:00.000Z' },
    ];
    const lastFailure = { version: '0.7.4', at: '2027-01-09T12:00:00.000Z' };

    expect(failedAttemptsOf(Option.some({ ...FAILURE, recentFailures }))).toEqual(
      [{ version: '0.7.1', at: FAILURE.at }, ...recentFailures].map(({ version, at }) => ({
        version,
        at: new Date(at),
      }))
    );
    expect(failedAttemptsOf(Option.some({ ...SUCCESS, lastFailure }))).toEqual([
      { version: '0.7.4', at: new Date(lastFailure.at) },
    ]);
  });
});

describe('failuresToCarry', () => {
  const failedAt = new Date(FAILURE.at).getTime();

  const hours = (count: number) => new Date(failedAt + count * 3_600_000);

  it.each([
    { version: '0.7.0', now: hours(1), carried: [{ version: '0.7.1', at: FAILURE.at }] },
    { version: '0.7.0', now: hours(25), carried: [] },
    { version: '0.7.1', now: hours(1), carried: [] },
  ])('an attempt at $version at $now carries $carried', ({ version, now, carried }) => {
    expect(failuresToCarry(Option.some(FAILURE), version, now)).toEqual(carried);
  });

  it('carries the failures a record already carried, as well as its own', () => {
    const older = { version: '0.7.2', at: FAILURE.at };
    const legacy = { version: '0.7.3', at: FAILURE.at };

    expect(
      failuresToCarry(Option.some({ ...FAILURE, recentFailures: [older] }), '0.7.0', hours(2))
    ).toEqual([{ version: '0.7.1', at: FAILURE.at }, older]);
    expect(
      failuresToCarry(Option.some({ ...SUCCESS, lastFailure: legacy }), '0.7.1', hours(2))
    ).toEqual([legacy]);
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
