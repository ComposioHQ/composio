import { Duration, Effect, FileSystem, Option, Path, Schema } from 'effect';
import { atomicWriteFileString } from 'src/utils/atomic-write';
import { type FailedAttempt, RETRY_FAILED_AFTER } from './auto-update-candidate';
import { withInstallLock } from './install-lock';
import type { TerminalUI } from './terminal-ui';

/**
 * Sits next to the executable: what the background updater last did, for the one-line notice the
 * next interactive command prints. A file of its own, because CLIs from before automatic updates
 * rewrite `update-check.json` and would drop fields added there.
 */
export const UPDATE_OUTCOME_FILENAME = 'update-outcome.json';

const RecordedFailure = Schema.Struct({ version: Schema.String, at: Schema.String });

export const UpdateOutcome = Schema.Struct({
  from: Schema.String,
  to: Schema.String,
  at: Schema.String,
  result: Schema.Literals(['success', 'failure']),
  reason: Schema.optional(Schema.String),
  shown: Schema.Boolean,
  /**
   * The failures of other releases still under `RETRY_FAILED_AFTER` old when the record was
   * written, so neither a later failure nor installing an older release ends their backoff.
   */
  recentFailures: Schema.optional(Schema.Array(RecordedFailure)),
  /** One such failure, as earlier builds wrote it. Read, never written. */
  lastFailure: Schema.optional(RecordedFailure),
});
export type UpdateOutcome = typeof UpdateOutcome.Type;

const decodeOutcome = Schema.decodeUnknownEffect(Schema.fromJsonString(UpdateOutcome));

const outcomePath = (installDir: string) =>
  Effect.map(Path.Path, path => path.join(installDir, UPDATE_OUTCOME_FILENAME));

export const readOutcome = (installDir: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;

    return Option.some(
      yield* decodeOutcome(yield* fs.readFileString(yield* outcomePath(installDir)))
    );
  }).pipe(Effect.orElseSucceed(() => Option.none<UpdateOutcome>()));

/** Replaces the record. Callers hold the install lock. */
export const writeOutcome = (installDir: string, outcome: UpdateOutcome) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;

    yield* atomicWriteFileString({
      fs,
      target: yield* outcomePath(installDir),
      contents: `${JSON.stringify(outcome)}\n`,
    });
  });

/** Every failure the record remembers: the record itself, and the ones it carried. */
export const failedAttemptsOf = (
  outcome: Option.Option<UpdateOutcome>
): ReadonlyArray<FailedAttempt> =>
  Option.match(outcome, {
    onNone: () => [],
    onSome: ({ result, to, at, recentFailures = [], lastFailure }) =>
      [
        ...(result === 'failure' ? [{ version: to, at }] : []),
        ...recentFailures,
        ...(lastFailure === undefined ? [] : [lastFailure]),
      ].flatMap(failure => {
        const time = new Date(failure.at);

        return Number.isFinite(time.getTime()) ? [{ version: failure.version, at: time }] : [];
      }),
  });

/**
 * What a new record for an attempt at `version` keeps of the previous record's failures: those
 * of other releases still being backed off from at `now`. The new record settles `version`
 * itself: a success installed it, and a failure is its newest failure.
 */
export const failuresToCarry = (
  previous: Option.Option<UpdateOutcome>,
  version: string,
  now: Date
): NonNullable<UpdateOutcome['recentFailures']> =>
  failedAttemptsOf(previous)
    .filter(
      failure =>
        failure.version !== version &&
        now.getTime() - failure.at.getTime() < Duration.toMillis(RETRY_FAILED_AFTER)
    )
    .map(({ version: failed, at }) => ({ version: failed, at: at.toISOString() }));

export const shortReason = (message: string) => {
  const line = message.split('\n')[0]?.trim() ?? '';
  const sentence = /^(.*?[.!?])(\s|$)/u.exec(line)?.[1] ?? line;

  return sentence.replace(/[.!?]$/u, '');
};

export const outcomeNotice = ({ from, to, result, reason }: UpdateOutcome) =>
  result === 'success'
    ? `Updated composio ${from} → ${to} automatically. Turn off with: composio upgrade --auto off`
    : `Automatic update to ${to} failed (${reason ?? 'unknown reason'}). Run composio upgrade to retry.`;

/** The same attempt: a record the updater wrote since differs in one of these. */
const sameAttempt = (a: UpdateOutcome, b: UpdateOutcome) =>
  a.at === b.at && a.to === b.to && a.result === b.result;

/**
 * Prints the notice for an outcome no command has shown, once, when stderr is a terminal, and
 * marks it shown. Never fails: a command must not fail over its notice.
 *
 * The mark is written under the install lock, and only to the record that was printed: the
 * updater may have saved a newer one meanwhile, which must still be shown and whose failures
 * must not be lost. When another writer holds the lock, nothing is marked, and the notice is
 * printed again by the next command.
 */
export const showOutcomeNotice = (
  installDir: string,
  terminal: Pick<TerminalUI, 'capabilities' | 'error'>
) =>
  Effect.gen(function* () {
    const { stderrIsTTY } = yield* terminal.capabilities;

    if (!stderrIsTTY) return;

    const outcome = yield* readOutcome(installDir);

    if (Option.isNone(outcome) || outcome.value.shown) return;

    const printed = outcome.value;

    yield* terminal.error(outcomeNotice(printed));
    yield* withInstallLock(
      installDir,
      Effect.gen(function* () {
        const current = yield* readOutcome(installDir);

        if (Option.isNone(current) || !sameAttempt(current.value, printed)) return;

        yield* writeOutcome(installDir, { ...current.value, shown: true });
      })
    );
  }).pipe(Effect.ignore);
