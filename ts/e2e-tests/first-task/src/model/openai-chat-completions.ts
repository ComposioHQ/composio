/**
 * OpenAI Chat Completions as OpenRouter serves it. The assistant message is echoed back
 * as received (OpenRouter attaches `reasoning_details` that some upstreams need returned),
 * and usage accounting is requested so the billed cost of each request comes back.
 */
import { Effect, Schema } from 'effect';
import type { StopReason } from '../domain';
import { failureFromDetails } from './errors';
import { sanitizeToolSchema } from './tool-schema';
import {
  decodePiece,
  makeConversation,
  parseArguments,
  RawRecord,
  type WireAdapter,
  type WireSpec,
} from './wire';

const Response = Schema.Struct({
  model: Schema.optional(Schema.String),
  choices: Schema.optional(
    Schema.Array(
      Schema.Struct({
        finish_reason: Schema.optional(Schema.NullOr(Schema.String)),
        message: RawRecord,
      })
    )
  ),
  usage: Schema.optional(
    Schema.NullOr(
      Schema.Struct({
        prompt_tokens: Schema.optional(Schema.Number),
        completion_tokens: Schema.optional(Schema.Number),
        cost: Schema.optional(Schema.NullOr(Schema.Number)),
      })
    )
  ),
  // OpenRouter reports some upstream failures inside a 200.
  error: Schema.optional(
    Schema.Struct({
      message: Schema.optional(Schema.String),
      code: Schema.optional(Schema.Union([Schema.String, Schema.Number])),
    })
  ),
});
type Response = typeof Response.Type;

const ToolCalls = Schema.Array(
  Schema.Struct({
    id: Schema.String,
    function: Schema.Struct({ name: Schema.String, arguments: Schema.String }),
  })
);

const stopOf = (reason: string | null | undefined, calls: number): StopReason => {
  if (reason === 'length') return 'max_tokens';
  if (calls > 0 || reason === 'tool_calls') return 'tool_use';
  if (reason === 'stop') return 'end';
  return 'other';
};

export const openaiChatCompletions: WireAdapter = context => {
  const decodeCalls = decodePiece(ToolCalls, context, 'tool_calls');

  const spec: WireSpec<Response> = {
    schema: Response,
    request: transcript => ({
      method: 'POST',
      url: `${context.baseUrl}/v1/chat/completions`,
      headers: { authorization: `Bearer ${context.credential}` },
      body: {
        model: context.modelId,
        messages: [
          ...(context.system === null ? [] : [{ role: 'system', content: context.system }]),
          ...transcript,
        ],
        ...(context.tools.length === 0
          ? {}
          : {
              tools: context.tools.map(tool => ({
                type: 'function',
                function: {
                  name: tool.name,
                  description: tool.description,
                  parameters: sanitizeToolSchema(context.wire, tool.inputSchema),
                },
              })),
            }),
        ...(context.forcedTool === null
          ? {}
          : { tool_choice: { type: 'function', function: { name: context.forcedTool } } }),
        max_tokens: context.maxOutputTokens,
        usage: { include: true },
      },
    }),
    userEntries: (text, abandoned) => [
      ...abandoned.map(call => ({ role: 'tool', tool_call_id: call.id, content: call.content })),
      { role: 'user', content: text },
    ],
    resultEntries: results =>
      results.map(result => ({
        role: 'tool',
        tool_call_id: result.id,
        content: result.content,
      })),
    interpret: response =>
      Effect.gen(function* () {
        const choice = response.choices?.[0];
        if (choice === undefined) {
          return yield* failureFromDetails(context.modelId, 200, {
            message: response.error?.message ?? 'the response has no choices',
            labels: response.error?.code === undefined ? [] : [String(response.error.code)],
          });
        }
        const calls =
          choice.message.tool_calls === undefined || choice.message.tool_calls === null
            ? []
            : yield* decodeCalls(choice.message.tool_calls);
        const cost = response.usage?.cost;
        return {
          turn: {
            text: typeof choice.message.content === 'string' ? choice.message.content : '',
            toolCalls: calls.map(call => ({
              id: call.id,
              name: call.function.name,
              arguments: parseArguments(call.function.arguments),
            })),
            stop: stopOf(choice.finish_reason, calls.length),
            observedModelId: response.model ?? '',
            usage: {
              inputTokens: response.usage?.prompt_tokens ?? 0,
              outputTokens: response.usage?.completion_tokens ?? 0,
              ...(typeof cost === 'number' ? { reportedCost: cost } : {}),
            },
          },
          echo: [choice.message],
          pending: calls.map(call => ({
            id: call.id,
            name: call.function.name,
            nativeId: call.id,
          })),
        };
      }),
  };
  return makeConversation(context, spec);
};
