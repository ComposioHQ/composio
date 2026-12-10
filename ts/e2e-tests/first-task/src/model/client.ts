/**
 * `ModelClient` for live, record and replay runs alike, backed by Vercel AI SDK
 * (`./ai-sdk`) with every request routed through Effect's `HttpClient` and `Endpoints`.
 */
import { Effect, Layer } from 'effect';
import { HttpClient } from 'effect/http';
import { type ModelConfig, providerOf } from '../config';
import type { ToolDefinition } from '../domain';
import { Endpoints, ModelClient, ModelError, type ModelConversation } from '../services';
import { openAiSdkConversation } from './ai-sdk';
import { makeTransport, policyFromConfig, type Transport, type TransportPolicy } from './transport';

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
 * Opens a conversation on the model's wire through Vercel AI SDK. `modelId` overrides the
 * catalog ID for diagnostics that must send a literal ID; the matrix never passes it.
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

    return yield* openAiSdkConversation({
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
      httpClient: transport.httpClient,
      policy: transport.policy,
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
