/**
 * Vercel AI SDK `ModelConversation` adapter for all four configured provider wires
 * (`anthropic-messages`, `openai-responses`, `gemini-generate-content`, `openai-chat-completions`).
 *
 * Routes every HTTP request through the supplied Effect `HttpClient` so replay mode keeps its
 * `LoopbackOnlyHttpClient` guarantee while eliminating four hand-rolled provider wire clients.
 */
import { createAnthropic } from '@ai-sdk/anthropic';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createOpenAI } from '@ai-sdk/openai';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import {
  APICallError,
  generateText,
  JSONParseError,
  jsonSchema,
  tool,
  TypeValidationError,
  type LanguageModel,
  type ModelMessage,
  type ToolSet,
} from 'ai';
import { Duration, Effect, Exit, Fiber, Ref, Schedule } from 'effect';
import type { HttpClient } from 'effect/http';
import { HttpBody, HttpClientRequest, HttpMethod } from 'effect/http';
import type { ModelConfig, Wire } from '../config';
import type { JsonObject, ModelTurn, StopReason, ToolDefinition, ToolResult } from '../domain';
import { ModelError, type ModelConversation } from '../services';
import { classifyFailure, isRetryable } from './errors';
import type { TransportPolicy } from './transport';

export interface AiSdkConversationParams {
  readonly wire: Wire;
  readonly model: ModelConfig;
  readonly modelId: string;
  readonly baseUrl: string;
  readonly credential: string;
  readonly system: string | null;
  readonly tools: ReadonlyArray<ToolDefinition>;
  readonly maxOutputTokens: number;
  readonly forcedTool: string | null;
  readonly httpClient: HttpClient.HttpClient;
  readonly policy: TransportPolicy;
}

const STOP_MAP = new Map<string, StopReason>([
  ['stop', 'end'],
  ['tool-calls', 'tool_use'],
  ['length', 'max_tokens'],
]);

const isJsonObject = (value: unknown): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const urlOf = (input: URL | Request): string =>
  input instanceof URL ? input.toString() : input.url;

/** Bridges standard `fetch` calls from Vercel AI SDK onto Effect's `HttpClient`. */
const effectFetch = (
  httpClient: HttpClient.HttpClient,
  onBody?: (body: unknown) => void
): typeof fetch =>
  // SAFETY: AI SDK only calls the function itself; `typeof fetch` also declares runtime extras
  // such as Bun's `fetch.preconnect`, which this bridge does not provide and the SDK never uses.
  (async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : urlOf(input);
    const method = (
      init?.method ?? (input instanceof Request ? input.method : 'GET')
    ).toUpperCase();
    const headers: Record<string, string> = {};
    const rawHeaders = new Headers(
      init?.headers ?? (input instanceof Request ? input.headers : undefined)
    );

    rawHeaders.forEach((value, key) => {
      headers[key] = value;
    });

    let body: HttpBody.HttpBody | undefined;
    const rawBody = init?.body;

    if (typeof rawBody === 'string') {
      body = HttpBody.text(rawBody, headers['content-type'] ?? 'application/json');
    } else if (rawBody instanceof Uint8Array) {
      body = HttpBody.uint8Array(rawBody, headers['content-type'] ?? 'application/octet-stream');
    } else if (rawBody instanceof ArrayBuffer) {
      body = HttpBody.uint8Array(
        new Uint8Array(rawBody),
        headers['content-type'] ?? 'application/octet-stream'
      );
    }

    const request = HttpClientRequest.make(HttpMethod.isHttpMethod(method) ? method : 'POST')(url, {
      headers,
      ...(body !== undefined && { body }),
    });
    const signal = init?.signal;

    if (signal?.aborted) {
      throw signal.reason ?? new DOMException('The operation was aborted.', 'AbortError');
    }

    const fiber = Effect.runFork(
      httpClient.execute(request).pipe(
        Effect.flatMap(res =>
          res.arrayBuffer.pipe(
            Effect.map(buf => ({
              status: res.status,
              headers: res.headers,
              body: buf,
            }))
          )
        ),
        Effect.scoped
      )
    );

    const onAbort = () => {
      Effect.runFork(Fiber.interrupt(fiber));
    };

    signal?.addEventListener('abort', onAbort, { once: true });
    const exit = await Effect.runPromise(Fiber.await(fiber)).finally(() => {
      signal?.removeEventListener('abort', onAbort);
    });

    if (Exit.isFailure(exit)) {
      if (signal?.aborted) {
        throw signal.reason ?? new DOMException('The operation was aborted.', 'AbortError');
      }

      throw exit.cause;
    }

    const response = exit.value;

    if (onBody !== undefined && response.status >= 200 && response.status < 300) {
      try {
        onBody(JSON.parse(new TextDecoder().decode(response.body)));
      } catch {
        // Non-JSON 2xx responses are handled downstream by AI SDK's parser.
      }
    }

    return new Response(response.body, {
      status: response.status,
      headers: response.headers,
    });
  }) as typeof fetch;

const languageModelOf = (
  params: AiSdkConversationParams,
  customFetch: typeof fetch
): LanguageModel => {
  const base = params.baseUrl.replace(/\/+$/, '');

  switch (params.wire) {
    case 'anthropic-messages':
      return createAnthropic({
        baseURL: `${base}/v1`,
        apiKey: params.credential,
        fetch: customFetch,
      })(params.modelId);
    case 'openai-responses':
      return createOpenAI({
        baseURL: `${base}/v1`,
        apiKey: params.credential,
        fetch: customFetch,
      }).responses(params.modelId);
    case 'gemini-generate-content':
      return createGoogleGenerativeAI({
        baseURL: `${base}/v1beta`,
        apiKey: params.credential,
        fetch: customFetch,
      })(params.modelId);
    case 'openai-chat-completions':
      return createOpenAICompatible({
        name: 'openrouter',
        baseURL: `${base}/v1`,
        apiKey: params.credential,
        fetch: customFetch,
        includeUsage: true,
      }).chatModel(params.modelId);
  }
};

const toAiSdkTools = (tools: ReadonlyArray<ToolDefinition>): ToolSet =>
  Object.fromEntries(
    tools.map(definition => [
      definition.name,
      tool({
        description: definition.description,
        // SAFETY: `ToolDefinition.inputSchema` holds a JSON Schema document (see its docs in
        // core/trace.ts); `JsonObject` is only the looser shape it is stored as.
        inputSchema: jsonSchema(definition.inputSchema as Parameters<typeof jsonSchema>[0]),
      }),
    ])
  );

const mapAiSdkError = (modelId: string, cause: unknown): ModelError => {
  if (APICallError.isInstance(cause)) {
    if (cause.statusCode === 200) {
      if (cause.responseBody !== undefined && /"error"\s*:/.test(cause.responseBody)) {
        return classifyFailure(modelId, 200, cause.responseBody);
      }

      return new ModelError({
        kind: 'malformed-response',
        model: modelId,
        status: 200,
        message: cause.message,
        cause,
      });
    }

    return cause.statusCode === undefined
      ? new ModelError({
          kind: 'provider-error',
          model: modelId,
          status: null,
          message: cause.message,
        })
      : classifyFailure(modelId, cause.statusCode, cause.responseBody ?? cause.message);
  }

  if (JSONParseError.isInstance(cause) || TypeValidationError.isInstance(cause)) {
    return new ModelError({
      kind: 'malformed-response',
      model: modelId,
      status: 200,
      message: cause.message,
      cause,
    });
  }

  if (cause instanceof Error && cause.cause !== undefined) {
    if (JSONParseError.isInstance(cause.cause) || TypeValidationError.isInstance(cause.cause)) {
      return new ModelError({
        kind: 'malformed-response',
        model: modelId,
        status: 200,
        message: cause.message,
        cause,
      });
    }
  }

  const message = cause instanceof Error ? cause.message : String(cause);

  if (/abort|timeout/i.test(message)) {
    return new ModelError({ kind: 'timeout', model: modelId, status: null, message });
  }

  return new ModelError({ kind: 'provider-error', model: modelId, status: null, message });
};

const reportedCostOf = (body: unknown): number | undefined => {
  if (!isJsonObject(body)) return undefined;

  const usage = body.usage;

  if (!isJsonObject(usage)) return undefined;

  return typeof usage.cost === 'number' && Number.isFinite(usage.cost) ? usage.cost : undefined;
};

const observedModelIdOf = (body: unknown): string => {
  if (!isJsonObject(body)) return '';

  if (typeof body.modelVersion === 'string') return body.modelVersion;

  if (typeof body.model === 'string') return body.model;

  return '';
};

export const openAiSdkConversation = (
  params: AiSdkConversationParams
): Effect.Effect<ModelConversation, ModelError> =>
  Effect.gen(function* () {
    let lastRawBody: unknown = undefined;
    const customFetch = effectFetch(params.httpClient, body => {
      lastRawBody = body;
    });
    const model = languageModelOf(params, customFetch);
    const tools = params.tools.length > 0 ? toAiSdkTools(params.tools) : undefined;
    const messagesRef = yield* Ref.make<ReadonlyArray<ModelMessage>>([]);
    const timeoutDuration = Duration.fromInputUnsafe(params.policy.requestTimeout);

    const step = (appended: ReadonlyArray<ModelMessage>): Effect.Effect<ModelTurn, ModelError> =>
      Effect.gen(function* () {
        const history = yield* Ref.get(messagesRef);
        const nextMessages = [...history, ...appended];
        const attempt = Effect.tryPromise({
          try: signal => {
            lastRawBody = undefined;
            return generateText({
              model,
              ...(params.system !== null && { system: params.system }),
              messages: nextMessages,
              ...(tools !== undefined && { tools }),
              ...(params.forcedTool !== null && {
                toolChoice: { type: 'tool', toolName: params.forcedTool } as const,
              }),
              maxOutputTokens: params.maxOutputTokens,
              maxRetries: 0,
              abortSignal: signal,
              ...(params.wire === 'openai-responses' && {
                providerOptions: { openai: { store: false } },
              }),
            });
          },
          catch: cause => mapAiSdkError(params.modelId, cause),
        }).pipe(
          Effect.timeoutOrElse({
            duration: timeoutDuration,
            orElse: () =>
              Effect.fail(
                new ModelError({
                  kind: 'timeout',
                  model: params.modelId,
                  status: null,
                  message: `no complete response within ${Duration.format(timeoutDuration)}`,
                })
              ),
          })
        );
        const result = yield* attempt.pipe(
          Effect.retry({
            schedule: Schedule.exponential(params.policy.retryBase),
            times: params.policy.retries,
            while: isRetryable,
          })
        );

        yield* Ref.set(messagesRef, [...nextMessages, ...result.response.messages]);

        const reportedCost = reportedCostOf(lastRawBody) ?? reportedCostOf(result.response.body);

        return {
          text: result.text,
          toolCalls: result.toolCalls.map(call => ({
            id: call.toolCallId,
            name: call.toolName,
            arguments: isJsonObject(call.input) ? call.input : {},
          })),
          stop: STOP_MAP.get(result.finishReason) ?? 'other',
          observedModelId:
            observedModelIdOf(lastRawBody) || observedModelIdOf(result.response.body),
          usage: {
            inputTokens: result.usage.inputTokens ?? 0,
            outputTokens: result.usage.outputTokens ?? 0,
            ...(reportedCost !== undefined && { reportedCost }),
          },
        } satisfies ModelTurn;
      });

    return {
      user: (text: string) => step([{ role: 'user', content: text }]),
      toolResults: (results: ReadonlyArray<ToolResult>) =>
        step([
          {
            role: 'tool',
            content: results.map(item => ({
              type: 'tool-result' as const,
              toolCallId: item.callId,
              toolName: item.name,
              output: item.isError
                ? { type: 'error-text' as const, value: item.content }
                : { type: 'text' as const, value: item.content },
            })),
          },
        ]),
    } satisfies ModelConversation;
  });
