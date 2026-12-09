import { Duration, Effect, Option, Schema } from 'effect';
import type { HookHost } from './agent-host';
import { Stdin } from './stdin';

const optionalString = Schema.optionalKey(Schema.String).pipe(
  Schema.catchDecoding(() => Effect.succeed(Option.none()))
);
const decodeStandardHook = Schema.decodeUnknownOption(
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

const decodeAntigravity = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Struct({
      conversationId: optionalString,
      lastUserInput: optionalString,
      invocationNum: Schema.optionalKey(Schema.Number),
    })
  )
);

const parseAgentHookInput = (raw: string, host: HookHost) => {
  if (host === 'antigravity') {
    const input = Option.getOrUndefined(decodeAntigravity(raw));
    const prompt = (input?.invocationNum ?? 0) <= 1 ? input?.lastUserInput : undefined;
    return { raw: '', sessionId: input?.conversationId, source: 'startup', prompt, foreign: false };
  }
  const input = Option.getOrUndefined(decodeStandardHook(raw));
  if (host === 'grok') {
    const source =
      input?.hookEventName === 'post_compact' ? 'compact' : (input?.source ?? 'startup');
    return { raw: '', sessionId: input?.sessionId, source, prompt: undefined, foreign: false };
  }
  // Grok also discovers hooks from Claude's settings and sends its own envelope to them.
  const foreign =
    host === 'claude' &&
    input?.sessionId !== undefined &&
    (input.hookEventName === 'session_start' || input.hookEventName === 'user_prompt_submit');
  return {
    raw,
    sessionId: input?.session_id,
    source: input?.source,
    prompt: input?.prompt,
    foreign,
  };
};

export type AgentHookInput = ReturnType<typeof parseAgentHookInput>;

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
