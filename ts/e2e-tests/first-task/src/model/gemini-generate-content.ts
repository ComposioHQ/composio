/**
 * Gemini generateContent. The model's `content` is echoed back part for part, so a
 * `thoughtSignature` returns to the API untouched. A function call may arrive without an
 * ID; the adapter then issues a stable one and answers by name, in the order of the calls.
 */
import { Effect, Option, Predicate, Schema } from 'effect';
import type { StopReason } from '../domain';
import { sanitizeToolSchema } from './tool-schema';
import {
  type AnsweredCall,
  decodePiece,
  makeConversation,
  RawRecord,
  type WireAdapter,
  type WireSpec,
} from './wire';

const Response = Schema.Struct({
  candidates: Schema.optional(
    Schema.Array(
      Schema.Struct({
        content: Schema.optional(
          Schema.Struct({
            role: Schema.optional(Schema.String),
            parts: Schema.optional(Schema.Array(RawRecord)),
          })
        ),
        finishReason: Schema.optional(Schema.String),
      })
    )
  ),
  usageMetadata: Schema.optional(
    Schema.Struct({
      promptTokenCount: Schema.optional(Schema.Number),
      candidatesTokenCount: Schema.optional(Schema.Number),
      thoughtsTokenCount: Schema.optional(Schema.Number),
    })
  ),
  modelVersion: Schema.optional(Schema.String),
});
type Response = typeof Response.Type;

const FunctionCall = Schema.Struct({
  name: Schema.String,
  args: Schema.optional(RawRecord),
  id: Schema.optional(Schema.String),
});

const decodeJson = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Unknown));

/**
 * `functionResponse.response` must be a JSON object. A tool result that is one is passed
 * as it is; anything else is wrapped, and an error is always labelled as one.
 */
const responseStruct = (call: AnsweredCall): Record<string, unknown> => {
  const parsed = Option.getOrElse(decodeJson(call.content), () => call.content);
  if (call.isError) return { error: parsed };
  return Predicate.isObject(parsed) ? parsed : { result: parsed };
};

const functionResponse = (call: AnsweredCall) => ({
  functionResponse: {
    ...(call.nativeId === null ? {} : { id: call.nativeId }),
    name: call.name,
    response: responseStruct(call),
  },
});

const stopOf = (reason: string | undefined, calls: number): StopReason => {
  if (calls > 0) return 'tool_use';
  if (reason === 'STOP') return 'end';
  if (reason === 'MAX_TOKENS') return 'max_tokens';
  return 'other';
};

export const geminiGenerateContent: WireAdapter = context => {
  const decodeCall = decodePiece(FunctionCall, context, 'a functionCall part');

  const spec: WireSpec<Response> = {
    schema: Response,
    request: transcript => ({
      method: 'POST',
      url: `${context.baseUrl}/v1beta/models/${context.modelId}:generateContent`,
      headers: { 'x-goog-api-key': context.credential },
      body: {
        ...(context.system === null
          ? {}
          : { systemInstruction: { parts: [{ text: context.system }] } }),
        contents: transcript,
        ...(context.tools.length === 0
          ? {}
          : {
              tools: [
                {
                  functionDeclarations: context.tools.map(tool => ({
                    name: tool.name,
                    description: tool.description,
                    parameters: sanitizeToolSchema(context.wire, tool.inputSchema),
                  })),
                },
              ],
            }),
        ...(context.forcedTool === null
          ? {}
          : {
              toolConfig: {
                functionCallingConfig: {
                  mode: 'ANY',
                  allowedFunctionNames: [context.forcedTool],
                },
              },
            }),
        generationConfig: { maxOutputTokens: context.maxOutputTokens },
      },
    }),
    userEntries: (text, abandoned) => [
      { role: 'user', parts: [...abandoned.map(functionResponse), { text }] },
    ],
    resultEntries: results => [{ role: 'user', parts: results.map(functionResponse) }],
    interpret: (response, modelTurn) =>
      Effect.gen(function* () {
        const candidate = response.candidates?.[0];
        const parts = candidate?.content?.parts ?? [];
        const calls = yield* Effect.forEach(
          parts.filter(part => part.functionCall !== undefined),
          part => decodeCall(part.functionCall)
        );
        const pending = calls.map((call, index) => ({
          // Unique in the conversation and the same on every run of the same exchange.
          id: call.id ?? `gemini-${modelTurn}-${index}-${call.name}`,
          name: call.name,
          nativeId: call.id ?? null,
        }));
        const usage = response.usageMetadata;
        return {
          turn: {
            text: parts
              .flatMap(part =>
                typeof part.text === 'string' && part.thought !== true ? [part.text] : []
              )
              .join(''),
            toolCalls: calls.map((call, index) => ({
              id: pending[index]?.id ?? call.name,
              name: call.name,
              arguments: call.args ?? {},
            })),
            stop: stopOf(candidate?.finishReason, calls.length),
            // Empty when the response names no model. A body AIMock rebuilds names none, so a
            // replay serves the recorded body instead (`../llm/wire-capture`).
            observedModelId: response.modelVersion ?? '',
            usage: {
              inputTokens: usage?.promptTokenCount ?? 0,
              // Thinking tokens are billed as output and reported apart from the candidates.
              outputTokens: (usage?.candidatesTokenCount ?? 0) + (usage?.thoughtsTokenCount ?? 0),
            },
          },
          echo: parts.length === 0 ? [] : [{ role: candidate?.content?.role ?? 'model', parts }],
          pending,
        };
      }),
  };
  return makeConversation(context, spec);
};
