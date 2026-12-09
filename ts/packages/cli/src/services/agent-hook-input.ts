import { Duration, Effect, Option, Predicate, Schema } from 'effect';
import { Stdin } from './stdin';

/**
 * The JSON payload an agent host (Claude Code, Codex) writes to a hook's stdin, reduced to the
 * fields the Composio hooks read. Every field is unset when the payload lacks it, is not a
 * string, or is not JSON at all.
 */
export interface AgentHookInput {
  /** The payload as the host wrote it; empty when stdin was a terminal, silent, or unreadable. */
  readonly raw: string;
  readonly sessionId: string | undefined;
  /** Why a SessionStart hook runs: `startup`, `resume`, `clear`, or `compact`. */
  readonly source: string | undefined;
  /** The prompt a UserPromptSubmit hook runs for. */
  readonly prompt: string | undefined;
}

const decodeJson = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Unknown));

/** Reads the hook fields from `raw`. Never fails: malformed input reads as no fields. */
export const parseAgentHookInput = (raw: string): AgentHookInput => {
  const record = Option.getOrUndefined(Option.filter(decodeJson(raw), Predicate.isObject));
  const field = (key: string): string | undefined => {
    const value = record?.[key];
    return typeof value === 'string' ? value : undefined;
  };
  return {
    raw,
    sessionId: field('session_id'),
    source: field('source'),
    prompt: field('prompt'),
  };
};

/**
 * Hosts write the payload and close stdin at once; a pipe that stays silent this long is not a
 * hook payload, and the hook goes on without one.
 */
const STDIN_SILENCE_TIMEOUT = Duration.seconds(2);

/**
 * The payload on stdin. A terminal, a silent pipe, or a read error reads as an empty payload,
 * so a hook never fails, nor waits, on its input.
 */
export const readAgentHookInput: Effect.Effect<AgentHookInput, never, Stdin> = Effect.gen(
  function* () {
    const stdin = yield* Stdin;
    if (stdin.isTTY()) return parseAgentHookInput('');
    const raw = yield* stdin.readAllUnlessSilent(STDIN_SILENCE_TIMEOUT).pipe(
      Effect.map(Option.getOrElse(() => '')),
      Effect.orElseSucceed(() => '')
    );
    return parseAgentHookInput(raw);
  }
);
