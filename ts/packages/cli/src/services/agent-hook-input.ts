import { Duration, Effect, Option, Schema } from 'effect';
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
    })
  )
);

export interface AgentHookInput {
  readonly raw: string;
  readonly sessionId: string | undefined;
  readonly source: string | undefined;
  readonly prompt: string | undefined;
}

export const parseAgentHookInput = (raw: string): AgentHookInput => {
  const input = Option.getOrUndefined(decodeHookPayload(raw));
  return {
    raw,
    sessionId: input?.session_id,
    source: input?.source,
    prompt: input?.prompt,
  };
};

export const readAgentHookInput = Effect.gen(function* () {
  const stdin = yield* Stdin;
  const raw = stdin.isTTY()
    ? ''
    : yield* stdin.readAllUnlessSilent(Duration.seconds(2)).pipe(
        Effect.map(Option.getOrElse(() => '')),
        Effect.orElseSucceed(() => '')
      );
  return parseAgentHookInput(raw);
});
