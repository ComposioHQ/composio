/**
 * OpenAI Responses, stateless. Nothing is stored server-side: every `output` item
 * (reasoning items with their encrypted content, messages, function calls) is appended to
 * `input` unchanged, and tool results follow as `function_call_output` items that carry
 * the call's `call_id`.
 */
import { Effect, Schema } from 'effect';
import type { StopReason } from '../domain';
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
  model: Schema.String,
  status: Schema.optional(Schema.NullOr(Schema.String)),
  incomplete_details: Schema.optional(
    Schema.NullOr(Schema.Struct({ reason: Schema.optional(Schema.NullOr(Schema.String)) }))
  ),
  output: Schema.Array(RawRecord),
  usage: Schema.optional(
    Schema.NullOr(Schema.Struct({ input_tokens: Schema.Number, output_tokens: Schema.Number }))
  ),
});
type Response = typeof Response.Type;

const MessageItem = Schema.Struct({
  type: Schema.Literal('message'),
  content: Schema.Array(RawRecord),
});
const FunctionCallItem = Schema.Struct({
  type: Schema.Literal('function_call'),
  call_id: Schema.String,
  name: Schema.String,
  arguments: Schema.String,
});

const stopOf = (response: Response, calls: number): StopReason => {
  if (response.status === 'incomplete') {
    return response.incomplete_details?.reason === 'max_output_tokens' ? 'max_tokens' : 'other';
  }
  if (calls > 0) return 'tool_use';
  return response.status === 'completed' ? 'end' : 'other';
};

export const openaiResponses: WireAdapter = context => {
  const decodeMessage = decodePiece(MessageItem, context, 'a message item');
  const decodeCall = decodePiece(FunctionCallItem, context, 'a function_call item');

  const spec: WireSpec<Response> = {
    schema: Response,
    request: transcript => ({
      method: 'POST',
      url: `${context.baseUrl}/v1/responses`,
      headers: { authorization: `Bearer ${context.credential}` },
      body: {
        model: context.modelId,
        input: transcript,
        ...(context.system === null ? {} : { instructions: context.system }),
        ...(context.tools.length === 0
          ? {}
          : {
              tools: context.tools.map(tool => ({
                type: 'function',
                name: tool.name,
                description: tool.description,
                parameters: sanitizeToolSchema(context.wire, tool.inputSchema),
                // The API defaults to strict mode, which rewrites and rejects ordinary schemas.
                strict: false,
              })),
            }),
        ...(context.forcedTool === null
          ? {}
          : { tool_choice: { type: 'function', name: context.forcedTool } }),
        max_output_tokens: context.maxOutputTokens,
        store: false,
        // Without storage, a reasoning item can only be passed back by its encrypted content.
        include: ['reasoning.encrypted_content'],
      },
    }),
    userEntries: (text, abandoned) => [
      ...abandoned.map(call => ({
        type: 'function_call_output',
        call_id: call.id,
        output: call.content,
      })),
      { role: 'user', content: text },
    ],
    resultEntries: results =>
      results.map(result => ({
        type: 'function_call_output',
        call_id: result.id,
        output: result.content,
      })),
    interpret: response =>
      Effect.gen(function* () {
        const messages = yield* Effect.forEach(
          response.output.filter(item => item.type === 'message'),
          decodeMessage
        );
        const calls = yield* Effect.forEach(
          response.output.filter(item => item.type === 'function_call'),
          decodeCall
        );
        const text = messages
          .flatMap(message => message.content)
          .flatMap(part =>
            part.type === 'output_text' && typeof part.text === 'string' ? [part.text] : []
          )
          .join('');
        return {
          turn: {
            text,
            toolCalls:
              response.status === 'incomplete'
                ? []
                : calls.map(call => ({
                    id: call.call_id,
                    name: call.name,
                    arguments: parseArguments(call.arguments),
                  })),
            stop: stopOf(response, calls.length),
            observedModelId: response.model,
            usage: {
              inputTokens: response.usage?.input_tokens ?? 0,
              outputTokens: response.usage?.output_tokens ?? 0,
            },
          },
          echo: response.output,
          pending: calls.map(call => ({
            id: call.call_id,
            name: call.name,
            nativeId: call.call_id,
          })),
        };
      }),
  };
  return makeConversation(context, spec);
};
