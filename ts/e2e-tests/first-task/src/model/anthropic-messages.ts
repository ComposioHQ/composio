/**
 * Anthropic Messages. The assistant's content blocks are echoed back exactly as received,
 * which is what keeps thinking blocks and their signatures valid across tool rounds.
 */
import { Effect, Schema } from 'effect';
import type { StopReason } from '../domain';
import { sanitizeToolSchema } from './tool-schema';
import { decodePiece, makeConversation, RawRecord, type WireAdapter, type WireSpec } from './wire';

const ANTHROPIC_VERSION = '2023-06-01';

const Response = Schema.Struct({
  model: Schema.String,
  content: Schema.Array(RawRecord),
  stop_reason: Schema.optional(Schema.NullOr(Schema.String)),
  usage: Schema.Struct({
    input_tokens: Schema.Number,
    output_tokens: Schema.Number,
    cache_creation_input_tokens: Schema.optional(Schema.NullOr(Schema.Number)),
    cache_read_input_tokens: Schema.optional(Schema.NullOr(Schema.Number)),
  }),
});
type Response = typeof Response.Type;

const TextBlock = Schema.Struct({ type: Schema.Literal('text'), text: Schema.String });
const ToolUseBlock = Schema.Struct({
  type: Schema.Literal('tool_use'),
  id: Schema.String,
  name: Schema.String,
  input: RawRecord,
});

const stopOf = (reason: string | null | undefined, calls: number): StopReason => {
  if (calls > 0 || reason === 'tool_use') return 'tool_use';
  if (reason === 'end_turn' || reason === 'stop_sequence') return 'end';
  if (reason === 'max_tokens') return 'max_tokens';
  return 'other';
};

export const anthropicMessages: WireAdapter = context => {
  const decodeText = decodePiece(TextBlock, context, 'a text block');
  const decodeToolUse = decodePiece(ToolUseBlock, context, 'a tool_use block');

  const spec: WireSpec<Response> = {
    schema: Response,
    request: transcript => ({
      method: 'POST',
      url: `${context.baseUrl}/v1/messages`,
      headers: { 'x-api-key': context.credential, 'anthropic-version': ANTHROPIC_VERSION },
      body: {
        model: context.modelId,
        max_tokens: context.maxOutputTokens,
        ...(context.system === null ? {} : { system: context.system }),
        ...(context.tools.length === 0
          ? {}
          : {
              tools: context.tools.map(tool => ({
                name: tool.name,
                description: tool.description,
                input_schema: sanitizeToolSchema(context.wire, tool.inputSchema),
              })),
            }),
        ...(context.forcedTool === null
          ? {}
          : { tool_choice: { type: 'tool', name: context.forcedTool } }),
        messages: transcript,
      },
    }),
    userEntries: (text, abandoned) => [
      {
        role: 'user',
        content:
          abandoned.length === 0
            ? text
            : [
                ...abandoned.map(call => ({
                  type: 'tool_result',
                  tool_use_id: call.id,
                  content: call.content,
                  is_error: true,
                })),
                { type: 'text', text },
              ],
      },
    ],
    resultEntries: results => [
      {
        role: 'user',
        content: results.map(result => ({
          type: 'tool_result',
          tool_use_id: result.id,
          content: result.content,
          ...(result.isError ? { is_error: true } : {}),
        })),
      },
    ],
    interpret: response =>
      Effect.gen(function* () {
        const texts = yield* Effect.forEach(
          response.content.filter(block => block.type === 'text'),
          decodeText
        );
        const calls = yield* Effect.forEach(
          response.content.filter(block => block.type === 'tool_use'),
          decodeToolUse
        );
        return {
          turn: {
            text: texts.map(block => block.text).join(''),
            toolCalls: calls.map(call => ({ id: call.id, name: call.name, arguments: call.input })),
            stop: stopOf(response.stop_reason, calls.length),
            observedModelId: response.model,
            usage: {
              // Cached tokens are reported apart from `input_tokens`; all of them were input.
              inputTokens:
                response.usage.input_tokens +
                (response.usage.cache_creation_input_tokens ?? 0) +
                (response.usage.cache_read_input_tokens ?? 0),
              outputTokens: response.usage.output_tokens,
            },
          },
          // An assistant message with no content is rejected on the next request.
          echo:
            response.content.length === 0 ? [] : [{ role: 'assistant', content: response.content }],
          pending: calls.map(call => ({ id: call.id, name: call.name, nativeId: call.id })),
        };
      }),
  };
  return makeConversation(context, spec);
};
