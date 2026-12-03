/**
 * `ModelClient` for live, record and replay runs alike: the adapter is chosen by the
 * provider's wire, and where the request goes and with which credential is whatever
 * `Endpoints` says.
 */
import { Effect, Layer } from 'effect';
import { HttpClient } from 'effect/http';
import { type ModelConfig, providerOf, type Wire } from '../config';
import type { ToolDefinition } from '../domain';
import { Endpoints, ModelClient, ModelError, type ModelConversation } from '../services';
import { anthropicMessages } from './anthropic-messages';
import { geminiGenerateContent } from './gemini-generate-content';
import { openaiChatCompletions } from './openai-chat-completions';
import { openaiResponses } from './openai-responses';
import { makeTransport, policyFromConfig, type Transport, type TransportPolicy } from './transport';
import type { WireAdapter } from './wire';

export const wireAdapters: Readonly<Record<Wire, WireAdapter>> = {
  'anthropic-messages': anthropicMessages,
  'openai-responses': openaiResponses,
  'gemini-generate-content': geminiGenerateContent,
  'openai-chat-completions': openaiChatCompletions,
};

export interface OpenParams {
  readonly model: ModelConfig;
  readonly system: string | null;
  readonly tools: ReadonlyArray<ToolDefinition>;
  readonly maxOutputTokens: number;
  readonly toolChoice?: { readonly tool: string };
}

/** A model the catalog does not list is never sent anywhere, under any other ID. */
const unresolved = (model: ModelConfig): ModelError =>
  new ModelError({
    kind: 'model-not-found',
    model: model.requestedId,
    status: null,
    message:
      `${model.label} has no catalog ID (${model.unresolved?.reason ?? 'unresolved'}), so no request was sent` +
      (model.unresolved === undefined ? '' : `: ${model.unresolved.note}`),
  });

/**
 * Opens a conversation on the model's wire. `modelId` overrides the catalog ID for
 * diagnostics that must send a literal ID; the matrix never passes it.
 */
export const openConversation = (
  transport: Transport,
  params: OpenParams,
  modelId: string | null = params.model.catalogId
): Effect.Effect<ModelConversation, ModelError, Endpoints> =>
  Effect.gen(function* () {
    if (modelId === null) return yield* unresolved(params.model);
    const endpoints = yield* Endpoints;
    const credential = yield* endpoints.providerCredential(params.model.provider);
    const wire = providerOf(params.model).wire;
    return yield* wireAdapters[wire]({
      wire,
      model: params.model,
      modelId,
      baseUrl: endpoints.providerBaseUrl(params.model.provider).replace(/\/+$/, ''),
      credential,
      system: params.system,
      tools: params.tools,
      maxOutputTokens: params.maxOutputTokens,
      forcedTool:
        params.model.forcedToolChoice === false ? null : (params.toolChoice?.tool ?? null),
      transport,
    });
  });

/** `ModelClient` with a transport policy other than the configured budget, for tests. */
export const makeModelClient = (
  policy: Partial<TransportPolicy> = {}
): Layer.Layer<ModelClient, never, Endpoints | HttpClient.HttpClient> =>
  Layer.effect(
    ModelClient,
    Effect.gen(function* () {
      const endpoints = yield* Endpoints;
      const transport = makeTransport(yield* HttpClient.HttpClient, {
        ...policyFromConfig(),
        ...policy,
      });
      return ModelClient.of({
        open: params =>
          openConversation(transport, params).pipe(Effect.provideService(Endpoints, endpoints)),
      });
    })
  );

export const ModelClientLive: Layer.Layer<ModelClient, never, Endpoints | HttpClient.HttpClient> =
  makeModelClient();
