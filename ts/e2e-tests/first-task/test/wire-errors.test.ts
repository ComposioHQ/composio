/**
 * How a provider failure becomes a `ModelError`, and which failures are retried. The
 * provider is a loopback stub; the Anthropic adapter stands for all four, since the
 * mapping lives in the transport they share.
 */
import { afterEach, describe, expect, test } from 'bun:test';
import { Effect } from 'effect';
import type { ModelConfig } from '../src/config';
import { classifyFailure, isRetryable } from '../src/model/errors';
import type { TransportPolicy } from '../src/model/transport';
import { ModelClient, type ModelError } from '../src/services';
import {
  json,
  lookupTool,
  modelClient,
  modelOf,
  startStub,
  type Stub,
  type StubRequest,
  stubSource,
} from './fixtures/model/support';
import { UNLISTED_TERRA } from './unresolved-models';

const OK = {
  id: 'msg_1',
  type: 'message',
  role: 'assistant',
  model: 'stub-model',
  content: [{ type: 'text', text: 'ok' }],
  stop_reason: 'end_turn',
  usage: { input_tokens: 3, output_tokens: 1 },
};

let stub: Stub | undefined;
afterEach(async () => {
  await stub?.stop();
  stub = undefined;
});

const ask = (
  respond: (request: StubRequest, index: number) => Response | Promise<Response>,
  policy: Partial<TransportPolicy> = {},
  model: ModelConfig = modelOf('anthropic'),
  baseUrl?: string
) => {
  stub = startStub(respond);
  const source = stubSource(baseUrl ?? stub.url);

  return Effect.runPromise(
    Effect.gen(function* () {
      const client = yield* ModelClient;
      const conversation = yield* client.open({
        model,
        system: null,
        tools: [lookupTool],
        maxOutputTokens: 64,
      });

      return yield* conversation.user('hello');
    }).pipe(Effect.result, Effect.provide(modelClient(source, [], policy)))
  );
};

const failure = async (
  ...args: Parameters<typeof ask>
): Promise<{ readonly error: ModelError; readonly attempts: number }> => {
  const result = await ask(...args);

  if (result._tag !== 'Failure') throw new Error('expected the request to fail');

  return { error: result.failure, attempts: stub?.requests.length ?? 0 };
};

describe('status mapping', () => {
  test.each([
    [
      401,
      { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } },
      'missing-credential',
    ],
    [403, { error: { message: 'forbidden' } }, 'missing-credential'],
    [
      404,
      { type: 'error', error: { type: 'not_found_error', message: 'model: haiku-5.5' } },
      'model-not-found',
    ],
    [400, { error: { message: 'kimi-3.1 is not a valid model ID', code: 400 } }, 'model-not-found'],
    [400, { error: { message: 'max_tokens: must be positive' } }, 'provider-error'],
    [409, { error: { message: 'conflict' } }, 'provider-error'],
  ] as const)('%i %j is %s and is not retried', async (status, body, kind) => {
    const { error, attempts } = await failure(() => json(body, status), { retries: 2 });

    expect(error.kind).toBe(kind);
    expect(error.status).toBe(status);
    expect(attempts).toBe(1);
  });

  test('429 is rate-limited and retried until the retries are spent', async () => {
    const { error, attempts } = await failure(
      () => json({ error: { message: 'slow down' } }, 429),
      {
        retries: 2,
      }
    );

    expect(error.kind).toBe('rate-limited');
    expect(attempts).toBe(3);
  });

  test('a 5xx is retried and the conversation continues once the provider recovers', async () => {
    const result = await ask(
      (_, index) => (index < 2 ? json({ error: { message: 'overloaded' } }, 529) : json(OK)),
      { retries: 2 }
    );

    expect(result._tag).toBe('Success');
    expect(stub?.requests).toHaveLength(3);
    // The retried request is the same request: the user message is not duplicated.
    expect(stub?.requests[2]?.body.messages).toHaveLength(1);
    expect(stub?.requests[2]?.body.messages[0]?.role).toBe('user');
  });

  test('a 5xx that never recovers is provider-error', async () => {
    const { error, attempts } = await failure(() => json({ error: { message: 'down' } }, 500), {
      retries: 1,
    });

    expect(error.kind).toBe('provider-error');
    expect(error.status).toBe(500);
    expect(attempts).toBe(2);
  });

  test('a request that outlives the timeout is timeout, and is not retried', async () => {
    const { error, attempts } = await failure(
      async () => {
        await Bun.sleep(400);
        return json(OK);
      },
      { requestTimeout: '100 millis', retries: 2 }
    );

    expect(error.kind).toBe('timeout');
    expect(error.status).toBeNull();
    expect(attempts).toBe(1);
  });

  test('a refused connection is provider-error with no status, which is retryable', async () => {
    // Nothing listens on port 1; the stub only exists so the helper has one to stop.
    const { error, attempts } = await failure(
      () => json(OK),
      { retries: 1 },
      modelOf('anthropic'),
      'http://127.0.0.1:1'
    );

    expect(error.kind).toBe('provider-error');
    expect(error.status).toBeNull();
    expect(isRetryable(error)).toBe(true);
    expect(attempts).toBe(0);
  });

  test.each([
    ['not json at all', 'malformed-response'],
    [JSON.stringify({ model: 'stub-model', content: 'a string', usage: {} }), 'malformed-response'],
  ] as const)('a 200 whose body is %j is %s', async (body, kind) => {
    const { error, attempts } = await failure(() => new Response(body, { status: 200 }), {
      retries: 2,
    });

    expect(error.kind).toBe(kind);
    expect(attempts).toBe(1);
  });

  test('a model with no catalog ID is model-not-found and nothing is sent', async () => {
    const unresolved = UNLISTED_TERRA;

    expect(unresolved.catalogId).toBeNull();
    const { error, attempts } = await failure(() => json(OK), {}, unresolved);

    expect(error.kind).toBe('model-not-found');
    expect(error.status).toBeNull();
    expect(attempts).toBe(0);
  });

  test('OpenRouter reporting an upstream failure inside a 200 is not a turn', async () => {
    const { error } = await failure(
      () => json({ error: { message: 'Provider returned error', code: 429 } }),
      {},
      modelOf('openrouter')
    );

    expect(error.kind).toBe('rate-limited');
  });
});

describe('AIMock answers', () => {
  test.each([
    [503, { error: { message: 'Strict mode: no fixture matched', type: 'invalid_request_error' } }],
    [
      503,
      {
        error: {
          message: 'Strict mode: 1 candidate fixture(s) skipped by sequence/turn state',
          code: 503,
          status: 'UNAVAILABLE',
        },
      },
    ],
    [
      404,
      {
        error: {
          message: 'No fixture matched',
          type: 'invalid_request_error',
          code: 'no_fixture_match',
        },
      },
    ],
  ] as const)('%i %j is no-fixture-match', (status, body) => {
    expect(classifyFailure('m', status, JSON.stringify(body)).kind).toBe('no-fixture-match');
  });

  test("the recorder's 502 keeps the meaning of the upstream error it relays", () => {
    const relay = (body: unknown) => classifyFailure('m', 502, JSON.stringify(body)).kind;

    expect(relay({ type: 'error', error: { type: 'not_found_error', message: 'model: x' } })).toBe(
      'model-not-found'
    );
    expect(
      relay({ error: { message: 'The model `x` does not exist', code: 'model_not_found' } })
    ).toBe('model-not-found');
    expect(relay({ error: { code: 404, message: 'gone', status: 'NOT_FOUND' } })).toBe(
      'model-not-found'
    );
    expect(
      relay({
        type: 'error',
        error: { type: 'authentication_error', message: 'invalid x-api-key' },
      })
    ).toBe('missing-credential');
    expect(
      relay({ type: 'error', error: { type: 'rate_limit_error', message: 'slow down' } })
    ).toBe('rate-limited');
    expect(relay({ error: { message: 'bad gateway' } })).toBe('provider-error');
  });

  test('a plain 503 from a provider is not mistaken for a fixture miss', () => {
    expect(
      classifyFailure('m', 503, JSON.stringify({ error: { message: 'Service unavailable' } })).kind
    ).toBe('provider-error');
  });
});
