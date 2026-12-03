/**
 * What the four wire adapters share: the context an adapter is opened with, and the
 * conversation loop that keeps a provider-native transcript. An adapter supplies only the
 * provider's shapes: how to build a request, how to phrase a user message and tool
 * results, and how to read a response.
 */
import { Effect, Option, Ref, Schema } from 'effect';
import type { ModelConfig, Wire } from '../config';
import {
  UNPARSED_ARGUMENTS_KEY,
  type JsonObject,
  type ModelTurn,
  type ToolDefinition,
  type ToolResult,
} from '../domain';
import { ModelError, type ModelConversation } from '../services';
import type { BodySchema, JsonRequest, Transport } from './transport';

export interface WireContext {
  readonly wire: Wire;
  readonly model: ModelConfig;
  /** The catalog ID sent to the provider. */
  readonly modelId: string;
  /** Provider base URL with no trailing slash. */
  readonly baseUrl: string;
  readonly credential: string;
  readonly system: string | null;
  readonly tools: ReadonlyArray<ToolDefinition>;
  readonly maxOutputTokens: number;
  /** The one tool every response must call, or null when the model chooses. */
  readonly forcedTool: string | null;
  readonly transport: Transport;
}

/** A tool call the model issued and the conversation has not answered yet. */
export interface PendingCall {
  /** The ID the caller sees as `ToolCall.id`. */
  readonly id: string;
  readonly name: string;
  /** The provider's own ID when it differs from `id` or may be absent (Gemini). */
  readonly nativeId: string | null;
}

export interface AnsweredCall extends PendingCall {
  readonly content: string;
  readonly isError: boolean;
}

export interface Interpreted {
  readonly turn: ModelTurn;
  /** Provider-native entries appended to the transcript, exactly as the provider sent them. */
  readonly echo: ReadonlyArray<unknown>;
  readonly pending: ReadonlyArray<PendingCall>;
}

export interface WireSpec<Response> {
  readonly schema: BodySchema<Response>;
  readonly request: (transcript: ReadonlyArray<unknown>) => JsonRequest;
  /** Entries for a user message. `abandoned` are calls a previous turn left unanswered. */
  readonly userEntries: (
    text: string,
    abandoned: ReadonlyArray<AnsweredCall>
  ) => ReadonlyArray<unknown>;
  /** Entries for tool results, given in the order the model issued the calls. */
  readonly resultEntries: (results: ReadonlyArray<AnsweredCall>) => ReadonlyArray<unknown>;
  /** `modelTurn` counts this conversation's model responses from 0. */
  readonly interpret: (
    response: Response,
    modelTurn: number
  ) => Effect.Effect<Interpreted, ModelError>;
}

export type WireAdapter = (context: WireContext) => Effect.Effect<ModelConversation>;

interface State {
  readonly transcript: ReadonlyArray<unknown>;
  readonly pending: ReadonlyArray<PendingCall>;
  readonly modelTurns: number;
}

/**
 * Every provider rejects a transcript in which a tool call has no result. When a turn is
 * cut off with calls outstanding and the user speaks again, the calls are closed with this
 * result so the next request is valid.
 */
const ABANDONED_RESULT = 'Not executed: the turn ended before this tool call ran.';

const answer = (
  context: WireContext,
  pending: ReadonlyArray<PendingCall>,
  results: ReadonlyArray<ToolResult>
): Effect.Effect<ReadonlyArray<AnsweredCall>, ModelError> => {
  const byCall = new Map(results.map(result => [result.callId, result]));
  const missing = pending.filter(call => !byCall.has(call.id)).map(call => call.id);
  const unknown = results
    .filter(result => !pending.some(call => call.id === result.callId))
    .map(result => result.callId);
  if (missing.length > 0 || unknown.length > 0 || byCall.size !== results.length) {
    return Effect.fail(
      new ModelError({
        kind: 'provider-error',
        model: context.modelId,
        status: null,
        message:
          'tool results do not answer the pending tool calls, so nothing was sent ' +
          `(missing: [${missing.join(', ')}], not pending: [${unknown.join(', ')}])`,
      })
    );
  }
  return Effect.succeed(
    pending.flatMap(call => {
      const result = byCall.get(call.id);
      return result === undefined
        ? []
        : [{ ...call, content: result.content, isError: result.isError }];
    })
  );
};

export const makeConversation = <Response>(
  context: WireContext,
  spec: WireSpec<Response>
): Effect.Effect<ModelConversation> =>
  Effect.gen(function* () {
    const state = yield* Ref.make<State>({ transcript: [], pending: [], modelTurns: 0 });

    // The transcript is committed only after a response decodes, so a failed call can be
    // repeated by the caller without a duplicated message.
    const step = (current: State, entries: ReadonlyArray<unknown>) =>
      Effect.gen(function* () {
        const transcript = [...current.transcript, ...entries];
        const response = yield* context.transport.json(
          spec.request(transcript),
          spec.schema,
          context.modelId
        );
        const interpreted = yield* spec.interpret(response, current.modelTurns);
        yield* Ref.set(state, {
          transcript: [...transcript, ...interpreted.echo],
          pending: interpreted.pending,
          modelTurns: current.modelTurns + 1,
        });
        return interpreted.turn;
      });

    return {
      user: text =>
        Effect.gen(function* () {
          const current = yield* Ref.get(state);
          const abandoned = current.pending.map(call => ({
            ...call,
            content: ABANDONED_RESULT,
            isError: true,
          }));
          return yield* step(current, spec.userEntries(text, abandoned));
        }),
      toolResults: results =>
        Effect.gen(function* () {
          const current = yield* Ref.get(state);
          const answered = yield* answer(context, current.pending, results);
          return yield* step(current, spec.resultEntries(answered));
        }),
    };
  });

export const RawRecord = Schema.Record(Schema.String, Schema.Unknown);

const decodeArguments = Schema.decodeUnknownOption(Schema.fromJsonString(RawRecord));

export { UNPARSED_ARGUMENTS_KEY };

/**
 * Tool arguments that arrive as a JSON string (OpenAI wires). A model that emits something
 * other than a JSON object made a model mistake, not a transport one: the raw text is
 * passed on so the tool rejects it and the trace shows what the model wrote.
 */
export const parseArguments = (raw: string): JsonObject =>
  raw.trim() === ''
    ? {}
    : Option.getOrElse(decodeArguments(raw), () => ({ [UNPARSED_ARGUMENTS_KEY]: raw }));

/** Decodes one piece of a response that already passed the envelope schema. */
export const decodePiece =
  <A>(schema: BodySchema<A>, context: WireContext, what: string) =>
  (value: unknown): Effect.Effect<A, ModelError> =>
    Schema.decodeUnknownEffect(schema)(value).pipe(
      Effect.mapError(
        cause =>
          new ModelError({
            kind: 'malformed-response',
            model: context.modelId,
            status: 200,
            message: `${what} did not decode: ${String(cause).slice(0, 300)}`,
            cause,
          })
      )
    );
