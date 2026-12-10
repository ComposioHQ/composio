/**
 * Preflight's two questions, against a loopback provider: is the model listed, and does a
 * tool call come back from it. The five outcomes preflight must tell apart each have a test.
 */
import { afterEach, describe, expect, test } from 'bun:test';
import { Effect, Layer } from 'effect';
import { FetchHttpClient, type HttpClient } from 'effect/http';
import type { ModelConfig, Provider } from '../src/config';
import {
  type ProbeOptions,
  probeToolCalling,
  resolveAgainst,
  resolveModel,
} from '../src/model/catalog';
import { type Endpoints, ModelError } from '../src/services';
import {
  type EndpointSource,
  endpointsOf,
  json,
  modelLabelled,
  modelOf,
  startStub,
  type Stub,
  type StubRequest,
} from './fixtures/model/support';
import { AMBIGUOUS_KIMI, UNLISTED_TERRA } from './unresolved-models';

let stub: Stub | undefined;
afterEach(async () => {
  await stub?.stop();
  stub = undefined;
});

/** OpenRouter keeps its `/api` prefix, as its configured base URL does. */
const sourceAt = (url: string, overrides: Partial<EndpointSource> = {}): EndpointSource => ({
  mode: 'live',
  providerBaseUrl: (provider: Provider) => (provider === 'openrouter' ? `${url}/api` : url),
  providerCredential: () => Effect.succeed('test-credential'),
  ...overrides,
});

const run = <A>(
  effect: (stub: Stub) => Effect.Effect<A, ModelError, Endpoints | HttpClient.HttpClient>,
  respond: (request: StubRequest, index: number) => Response | Promise<Response>,
  overrides: Partial<EndpointSource> = {}
) => {
  const started = startStub(respond);

  stub = started;
  return Effect.runPromise(
    effect(started).pipe(
      Effect.result,
      Effect.provide(
        Layer.mergeAll(endpointsOf(sourceAt(started.url, overrides)), FetchHttpClient.layer)
      )
    )
  );
};

const CATALOGS: Readonly<Record<string, unknown>> = {
  anthropic: { data: [{ id: 'claude-haiku-5-5' }, { id: 'claude-sonnet-5-5' }], has_more: false },
  openai: {
    data: [
      'gpt-6.2-sol',
      'gpt-6.2-astra',
      'gpt-6.1-terra',
      'gpt-5.6-terra',
      'text-embedding-4',
    ].map(id => ({ id })),
  },
  openrouter: {
    data: [
      'deepseek/deepseek-v4.1-flash',
      'moonshotai/kimi-k3.1-pro',
      'moonshotai/kimi-k3',
      'z-ai/glm-5.4',
    ].map(id => ({ id })),
  },
};

const catalog = (request: StubRequest): Response => {
  if (request.path === '/api/v1/models') return json(CATALOGS.openrouter);

  if (request.path === '/v1beta/models') {
    return request.search.includes('pageToken=second')
      ? json({ models: [{ name: 'models/gemini-4-neon' }] })
      : json({ models: [{ name: 'models/gemini-4-carbon' }], nextPageToken: 'second' });
  }

  if (request.path === '/v1/models') {
    return json(request.headers.has('x-api-key') ? CATALOGS.anthropic : CATALOGS.openai);
  }

  return json({ error: { message: 'no such route' } }, 404);
};

describe('resolveModel', () => {
  test('a listed model is advertised under exactly its catalog ID', async () => {
    const result = await run(() => resolveModel(modelOf('anthropic')), catalog);

    expect(result._tag).toBe('Success');

    if (result._tag !== 'Success') return;

    expect(result.success).toMatchObject({
      advertised: true,
      advertisedId: modelOf('anthropic').catalogId,
      nearest: [],
      catalogSize: 2,
    });
    expect(stub?.requests[0]?.headers.get('anthropic-version')).toBe('2023-06-01');
  });

  test('an unlisted model is reported unlisted, with look-alikes and no substitute', async () => {
    const terra = UNLISTED_TERRA;
    const result = await run(() => resolveModel(terra), catalog);

    if (result._tag !== 'Success') throw new Error('expected a resolution');

    expect(result.success.advertised).toBe(false);
    expect(result.success.advertisedId).toBeNull();
    expect(result.success.lookedUp).toBe(terra.requestedId);
    expect(result.success.nearest.slice(0, 2).sort()).toEqual(['gpt-5.6-terra', 'gpt-6.1-terra']);
    expect(result.success.nearest).not.toContain('text-embedding-4');
  });

  test('OpenRouter is listed under its /api prefix and an unresolved Kimi 3.1 stays ambiguous', async () => {
    const result = await run(() => resolveModel(AMBIGUOUS_KIMI), catalog);

    if (result._tag !== 'Success') throw new Error('expected a resolution');

    expect(stub?.requests[0]?.path).toBe('/api/v1/models');
    expect(result.success.advertised).toBe(false);
    expect(result.success.nearest[0]).toBe('moonshotai/kimi-k3.1-pro');
  });

  test('Gemini pages are followed and the models/ prefix is dropped', async () => {
    const result = await run(() => resolveModel(modelLabelled('gemini-4-neon')), catalog);

    if (result._tag !== 'Success') throw new Error('expected a resolution');

    expect(stub?.requests).toHaveLength(2);
    expect(result.success).toMatchObject({
      advertised: true,
      advertisedId: 'gemini-4-neon',
      catalogSize: 2,
    });
  });

  test('a missing key fails as missing-credential before any request', async () => {
    const result = await run(() => resolveModel(modelOf('openai')), catalog, {
      providerCredential: () =>
        Effect.fail(
          new ModelError({
            kind: 'missing-credential',
            model: 'openai',
            status: null,
            message: 'OPENAI_API_KEY is not set',
          })
        ),
    });

    if (result._tag !== 'Failure') throw new Error('expected a failure');

    expect(result.failure.kind).toBe('missing-credential');
    expect(stub?.requests).toHaveLength(0);
  });

  test('a key the provider refuses is missing-credential too', async () => {
    const result = await run(
      () => resolveModel(modelOf('openai')),
      () => json({ error: { message: 'Incorrect API key provided', code: 'invalid_api_key' } }, 401)
    );

    if (result._tag !== 'Failure') throw new Error('expected a failure');

    expect(result.failure.kind).toBe('missing-credential');
    expect(result.failure.status).toBe(401);
  });

  test('a config that names the catalog ID is looked up by that, not by its label', () => {
    const haiku = modelOf('anthropic');

    expect(resolveAgainst(haiku, [haiku.requestedId]).advertised).toBe(false);
    expect(resolveAgainst(haiku, [haiku.catalogId ?? '']).advertised).toBe(true);
  });
});

const toolUse = (model: string) => ({
  id: 'msg_1',
  type: 'message',
  role: 'assistant',
  model,
  content: [{ type: 'tool_use', id: 'toolu_1', name: 'get_item', input: { id: 8863 } }],
  stop_reason: 'tool_use',
  usage: { input_tokens: 386, output_tokens: 48 },
});

const probe = (
  respond: (request: StubRequest) => Response | Promise<Response>,
  model: ModelConfig = modelOf('anthropic'),
  options: ProbeOptions = {}
) => run(() => probeToolCalling(model, options), respond);

describe('probeToolCalling', () => {
  test('a tool call from the requested model', async () => {
    const haiku = modelOf('anthropic');
    const result = await probe(request => json(toolUse(request.body.model)));

    if (result._tag !== 'Success') throw new Error('expected a probe');

    expect(result.success).toEqual({
      status: 200,
      toolCall: true,
      requestedModelId: haiku.catalogId ?? '',
      observedModelId: haiku.catalogId ?? '',
      matchesRequested: true,
      stop: 'tool_use',
      usage: { inputTokens: 386, outputTokens: 48 },
    });
    expect(stub?.requests).toHaveLength(1);
    expect(stub?.requests[0]?.body.tools).toHaveLength(1);
  });

  test('a dated snapshot of the requested ID is the same model', async () => {
    const result = await probe(request => json(toolUse(`${request.body.model}-20261101`)));

    if (result._tag !== 'Success') throw new Error('expected a probe');

    expect(result.success.matchesRequested).toBe(true);
  });

  test('another model answering is a silent fallback', async () => {
    const result = await probe(() => json(toolUse('claude-haiku-4-5')));

    if (result._tag !== 'Success') throw new Error('expected a probe');

    expect(result.success.matchesRequested).toBe(false);
    expect(result.success.observedModelId).toBe('claude-haiku-4-5');
  });

  test('an answer without a tool call is a result, not an error', async () => {
    const result = await probe(request =>
      json({
        ...toolUse(request.body.model),
        content: [{ type: 'text', text: 'It is a post.' }],
        stop_reason: 'end_turn',
      })
    );

    if (result._tag !== 'Success') throw new Error('expected a probe');

    expect(result.success.toolCall).toBe(false);
    expect(result.success.stop).toBe('end');
  });

  test('a listed model that 404s at inference is model-not-found', async () => {
    const result = await probe(
      () =>
        json(
          {
            error: {
              code: 404,
              message: 'This model models/gemini-4-carbon is no longer available to new users.',
              status: 'NOT_FOUND',
            },
          },
          404
        ),
      modelLabelled('gemini-4-carbon')
    );

    if (result._tag !== 'Failure') throw new Error('expected a failure');

    expect(result.failure.kind).toBe('model-not-found');
    expect(result.failure.status).toBe(404);
  });

  test('a provider that never answers is timeout', async () => {
    const result = await probe(
      async request => {
        await Bun.sleep(500);
        return json(toolUse(request.body.model));
      },
      modelLabelled('gemini-4-neon'),
      { timeout: '100 millis' }
    );

    if (result._tag !== 'Failure') throw new Error('expected a failure');

    expect(result.failure.kind).toBe('timeout');
    expect(stub?.requests).toHaveLength(1);
  });

  test('a model with no catalog ID is not probed under any ID', async () => {
    const result = await probe(request => json(toolUse(request.body.model)), UNLISTED_TERRA);

    if (result._tag !== 'Failure') throw new Error('expected a failure');

    expect(result.failure.kind).toBe('model-not-found');
    expect(stub?.requests).toHaveLength(0);
  });

  test('a literal ID can be sent on request, and is the only ID sent', async () => {
    const terra = modelLabelled('gpt-6.1-terra');
    const literalId = UNLISTED_TERRA.requestedId;
    const result = await probe(
      () =>
        json(
          {
            error: { message: 'The model `gpt-6.2-terra` does not exist', code: 'model_not_found' },
          },
          404
        ),
      terra,
      { modelId: literalId }
    );

    if (result._tag !== 'Failure') throw new Error('expected a failure');

    expect(result.failure.kind).toBe('model-not-found');
    expect(stub?.requests[0]?.body.model).toBe(literalId);
  });
});
