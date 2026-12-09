import { Duration, Effect, Option, Schema } from 'effect';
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

const optionalHookString = Schema.optionalKey(Schema.String).pipe(
  Schema.catchDecoding(() => Effect.succeed(Option.none()))
);

const decodeHookInput = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Struct({
      session_id: optionalHookString,
      source: optionalHookString,
      prompt: optionalHookString,
    })
  )
);

export const parseAgentHookInput = (raw: string): AgentHookInput => {
  const input = Option.getOrUndefined(decodeHookInput(raw));
  return { raw, sessionId: input?.session_id, source: input?.source, prompt: input?.prompt };
};

/**
 * Hosts write the payload and close stdin at once; a pipe that stays silent this long is not a
 * hook payload, and the hook goes on without one.
 */
const STDIN_SILENCE_TIMEOUT = Duration.seconds(2);

/**
 * The payload on stdin. A terminal, a silent pipe, or a read error reads as an empty payload.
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
