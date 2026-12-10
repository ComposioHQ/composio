/** Model and tool exchanges, their trace. */
import { Schema } from 'effect';

export type JsonObject = { readonly [key: string]: unknown };

/**
 * The key under which tool arguments that are not a JSON object travel, verbatim, from a wire
 * adapter to the loop. The loop answers such a call with an error result instead of executing it.
 */
export const UNPARSED_ARGUMENTS_KEY = '__unparsed_arguments__';

/** A tool as the model sees it. `inputSchema` is JSON Schema. */
export interface ToolDefinition {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: JsonObject;
}

/** A call the model issued. `id` is the provider's own tool-call ID. */
export interface ToolCall {
  readonly id: string;
  readonly name: string;
  readonly arguments: JsonObject;
}

export interface ToolResult {
  readonly callId: string;
  readonly name: string;
  /** What the model is shown: the tool's JSON response as text. */
  readonly content: string;
  readonly isError: boolean;
}

export interface TokenUsage {
  readonly inputTokens: number;
  readonly outputTokens: number;
  /** Cost the provider reported for this request, when it reports one (OpenRouter). */
  readonly reportedCost?: number;
}

export type StopReason = 'tool_use' | 'end' | 'max_tokens' | 'other';

/** One model response. */
export interface ModelTurn {
  readonly text: string;
  readonly toolCalls: ReadonlyArray<ToolCall>;
  readonly stop: StopReason;
  /** The model ID the provider echoed in this response. Compared with the advertised ID. */
  readonly observedModelId: string;
  readonly usage: TokenUsage;
}

export const TraceEvent = Schema.Union([
  Schema.Struct({
    type: Schema.Literal('user'),
    turn: Schema.Number,
    text: Schema.String,
  }),
  Schema.Struct({
    type: Schema.Literal('model'),
    turn: Schema.Number,
    /** Position of this model call within the user turn, from 0. */
    index: Schema.Number,
    text: Schema.String,
    toolCalls: Schema.Array(
      Schema.Struct({
        id: Schema.String,
        name: Schema.String,
        arguments: Schema.Record(Schema.String, Schema.Unknown),
      })
    ),
    stop: Schema.Literals(['tool_use', 'end', 'max_tokens', 'other']),
    observedModelId: Schema.String,
    inputTokens: Schema.Number,
    outputTokens: Schema.Number,
    reportedCost: Schema.optional(Schema.Number),
    ms: Schema.Number,
  }),
  Schema.Struct({
    type: Schema.Literal('tool'),
    turn: Schema.Number,
    callId: Schema.String,
    /** The tool the subject called: a session tool for SDK variants, `shell` for hosts. */
    name: Schema.String,
    arguments: Schema.Record(Schema.String, Schema.Unknown),
    /**
     * `executed`: the call ran and returned. `blocked`: the read-only guard refused it
     * before execution. `error`: it ran and failed, or could not be dispatched.
     */
    outcome: Schema.Literals(['executed', 'blocked', 'error']),
    /** Process exit status, for shell calls. */
    exitCode: Schema.optional(Schema.Number),
    result: Schema.String,
    resultBytes: Schema.Number,
    ms: Schema.Number,
  }),
  Schema.Struct({
    type: Schema.Literal('final'),
    turn: Schema.Number,
    /** The answer the user would read for this turn. */
    text: Schema.String,
    /** Why the turn ended: the model answered, or a limit cut it off. */
    ended: Schema.Literals([
      'answered',
      'max-model-calls',
      'max-tokens',
      'timeout',
      'budget',
      'error',
    ]),
    detail: Schema.optional(Schema.String),
  }),
]);
export type TraceEvent = typeof TraceEvent.Type;

export const Trace = Schema.Struct({
  events: Schema.Array(TraceEvent),
});
export type Trace = typeof Trace.Type;
