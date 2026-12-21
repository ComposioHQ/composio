import { Effect, FileSystem, Option, Path, Schema } from 'effect';
import { atomicWriteFileString } from 'src/utils/atomic-write';
import type { FailedAttempt } from './auto-update-candidate';
import type { TerminalUI } from './terminal-ui';

/**
 * Sits next to the executable: what the background updater last did, for the one-line notice the
 * next interactive command prints. A file of its own, because CLIs from before automatic updates
 * rewrite `update-check.json` and would drop fields added there.
 */
export const UPDATE_OUTCOME_FILENAME = 'update-outcome.json';

export const UpdateOutcome = Schema.Struct({
  from: Schema.String,
  to: Schema.String,
  /** ISO-8601. */
  at: Schema.String,
  result: Schema.Literals(['success', 'failure']),
  reason: Schema.optional(Schema.String),
  /** Whether a command has printed the notice for it. */
  shown: Schema.Boolean,
});
export type UpdateOutcome = typeof UpdateOutcome.Type;

const decodeOutcome = Schema.decodeUnknownEffect(Schema.fromJsonString(UpdateOutcome));

const outcomePath = (installDir: string) =>
  Effect.map(Path.Path, path => path.join(installDir, UPDATE_OUTCOME_FILENAME));

/** The last outcome; a missing or unreadable record is none. */
export const readOutcome = (installDir: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;

    return Option.some(
      yield* decodeOutcome(yield* fs.readFileString(yield* outcomePath(installDir)))
    );
  }).pipe(Effect.orElseSucceed(() => Option.none<UpdateOutcome>()));

/** Replaces the record. Callers hold the install lock, except to mark it shown. */
export const writeOutcome = (installDir: string, outcome: UpdateOutcome) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;

    yield* atomicWriteFileString({
      fs,
      target: yield* outcomePath(installDir),
      contents: `${JSON.stringify(outcome)}\n`,
    });
  });

/** The failed attempt the updater backs off from, if the last attempt failed. */
export const failedAttemptOf = (
  outcome: Option.Option<UpdateOutcome>
): Option.Option<FailedAttempt> =>
  Option.flatMap(outcome, ({ result, to, at }) => {
    const time = new Date(at);

    return result === 'failure' && Number.isFinite(time.getTime())
      ? Option.some({ version: to, at: time })
      : Option.none();
  });

/** A failure message, cut to its first sentence so the notice stays one line. */
export const shortReason = (message: string) => {
  const line = message.split('\n')[0]?.trim() ?? '';
  const sentence = /^(.*?[.!?])(\s|$)/u.exec(line)?.[1] ?? line;

  return sentence.replace(/[.!?]$/u, '');
};

export const outcomeNotice = ({ from, to, result, reason }: UpdateOutcome) =>
  result === 'success'
    ? `Updated composio ${from} → ${to} automatically. Turn off with: composio upgrade --auto off`
    : `Automatic update to ${to} failed (${reason ?? 'unknown reason'}). Run composio upgrade to retry.`;

/**
 * Prints the notice for an outcome no command has shown, once, when stderr is a terminal, and
 * marks it shown. Never fails: a command must not fail over its notice.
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

    yield* terminal.error(outcomeNotice(outcome.value));
    yield* writeOutcome(installDir, { ...outcome.value, shown: true });
  }).pipe(Effect.ignore);
