import { Duration, Effect, Option, Schema } from 'effect';
import type { HookHost } from './agent-host';
import { Stdin } from './stdin';

const optionalString = Schema.optionalKey(Schema.String).pipe(
  Schema.catchDecoding(() => Effect.succeed(Option.none()))
);

const decodeHookPayload = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Struct({
      session_id: optionalString,
      source: optionalString,
      prompt: optionalString,
      sessionId: optionalString,
      hookEventName: optionalString,
    })
  )
);

export interface AgentHookInput {
  readonly raw: string;
  readonly sessionId: string | undefined;
  readonly source: string | undefined;
  readonly prompt: string | undefined;
  /** True when another host (e.g. Grok) invoked Claude's settings.json hook with its own envelope. */
  readonly foreign: boolean;
}

/** A blank session ID names no session, as a blank session variable does (see `HOST_CONFIG`). */
const sessionIdOf = (value: string | undefined) => (value?.trim() ? value : undefined);

export const parseAgentHookInput = (raw: string, host: HookHost): AgentHookInput => {
  const input = Option.getOrUndefined(decodeHookPayload(raw));
  const foreign =
    host === 'claude' &&
    input?.sessionId !== undefined &&
    (input.hookEventName === 'session_start' || input.hookEventName === 'user_prompt_submit');

  return {
    raw,
    sessionId: sessionIdOf(input?.session_id),
    source: input?.source,
    prompt: input?.prompt,
    foreign,
  };
};

export const readAgentHookInput = (host: HookHost) =>
  Effect.gen(function* () {
    const stdin = yield* Stdin;
    const raw = stdin.isTTY()
      ? ''
      : yield* stdin.readAllUnlessSilent(Duration.seconds(2)).pipe(
          Effect.map(Option.getOrElse(() => '')),
          Effect.orElseSucceed(() => '')
        );

    return parseAgentHookInput(raw, host);
  });
