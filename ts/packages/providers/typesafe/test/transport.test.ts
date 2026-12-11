import { once } from 'node:events';
import { createServer } from 'node:http';
import { inspect } from 'node:util';
import { zstdDecompressSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TypesafeApiError, TypesafeProvider } from '../src';
import { corpusTool, failingClient, mockClient } from './helpers';

const tickets = corpusTool('string_enum_required');

const KEY_SENTINEL = 'sk-sentinel-api-key-0f3a';
const STATE_SENTINEL = 'STATE-SENTINEL-7c1d';
const BODY_SENTINEL = 'BODY-SENTINEL-99ab';

const sdkError = (name: string, fields: Record<string, unknown> = {}) =>
  Object.assign(new Error(`${name} ${BODY_SENTINEL}`), {
    name,
    body: { detail: BODY_SENTINEL },
    request: { state: STATE_SENTINEL },
    headers: { authorization: `Bearer ${KEY_SENTINEL}` },
    ...fields,
  });

const decideWith = (error: unknown): Promise<TypesafeApiError> => {
  const provider = new TypesafeProvider({ client: failingClient(error).client });

  return provider.decide(provider.wrapTools([tickets]), STATE_SENTINEL).then(
    () => {
      throw new Error('decide resolved, so a failure was reported as a decision');
    },
    (caught: TypesafeApiError) => caught
  );
};

describe('SDK error mapping', () => {
  it('maps a rate limit with its diagnostics, and keeps nothing else of the SDK error', async () => {
    const error = await decideWith(
      sdkError('RateLimitError', { status: 429, requestId: 'req_429', retryAfterMs: 1500 })
    );

    expect(error).toBeInstanceOf(TypesafeApiError);
    expect(error).toMatchObject({
      reason: 'rate_limit',
      status: 429,
      requestId: 'req_429',
      retryAfterMs: 1500,
    });
    expect(error.message).toBe(
      'The TypeSafe API rate limit was exceeded. (status 429) [request req_429]'
    );
    const rendered = [
      inspect(error, { depth: 10, showHidden: true, getters: true }),
      JSON.stringify(error, Object.getOwnPropertyNames(error)),
    ].join('\n');

    for (const sentinel of [KEY_SENTINEL, STATE_SENTINEL, BODY_SENTINEL])
      expect(rendered).not.toContain(sentinel);

    expect(error.cause).toBeUndefined();
  });

  it.each([
    ['APITimeoutError', {}, 'timeout'],
    ['APIConnectionError', {}, 'connection'],
    ['AuthenticationError', { status: 401 }, 'authentication'],
    ['PermissionDeniedError', { status: 403 }, 'authentication'],
    ['InternalServerError', { status: 503 }, 'server_error'],
    ['NotFoundError', { status: 404 }, 'request_rejected'],
    ['APIUserAbortError', {}, 'aborted'],
    ['SomethingNew', {}, 'unknown'],
  ] as const)('maps %s to an API error and never to abstain', async (name, fields, reason) => {
    expect(await decideWith(sdkError(name, fields))).toMatchObject({ reason });
  });

  it('maps a thrown non-error value', async () => {
    expect(await decideWith('plain string')).toMatchObject({ reason: 'unknown' });
  });

  it('rejects for an already-aborted signal without a request', async () => {
    const { client, systemOne } = mockClient(() => undefined);
    const provider = new TypesafeProvider({ client });

    await expect(
      provider.decide(provider.wrapTools([tickets]), 'open a ticket', {
        signal: AbortSignal.abort(),
      })
    ).rejects.toMatchObject({ reason: 'aborted' });
    expect(systemOne).not.toHaveBeenCalled();
  });

  it('passes the model, signal, and timeout through to the SDK', async () => {
    const { client, systemOne } = mockClient(() => undefined);
    const provider = new TypesafeProvider({ client, model: 'jev-1.13' });
    const { signal } = new AbortController();

    await provider.decide(provider.wrapTools([tickets]), 'open a ticket', {
      signal,
      timeout: 2500,
    });
    expect(systemOne).toHaveBeenCalledWith(expect.objectContaining({ model: 'jev-1.13' }), {
      signal,
      timeout: 2500,
    });
  });
});

describe('the client the provider builds', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('constructs and wraps with no key and no request', () => {
    vi.stubEnv('TYPESAFE_API_KEY', '');
    const fetchSpy = vi.fn();

    vi.stubGlobal('fetch', fetchSpy);
    const provider = new TypesafeProvider();

    expect(provider.name).toBe('typesafe');
    expect(provider.wrapTool(tickets).slug).toBe('TICKETS_CREATE');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('never logs request bodies, even with TYPESAFE_LOG_LEVEL=debug', async () => {
    vi.stubEnv('TYPESAFE_LOG_LEVEL', 'debug');
    const answers = {
      route: {
        type: 'choice',
        choice: '__none__',
        confidence: 0.9,
        probabilities: { __none__: 0.9, SYMBOLS_LIST: 0.1 },
      },
      gate_0: { type: 'noul', noul: 0.9 },
      gate_1: { type: 'noul', noul: 0.9 },
      gate_2: { type: 'noul', noul: 0.9 },
    };
    const fetchSpy = vi.fn<typeof fetch>(
      async () =>
        new Response(JSON.stringify({ model: 'jev-1.13', answers }), {
          headers: { 'content-type': 'application/json' },
        })
    );

    vi.stubGlobal('fetch', fetchSpy);
    const debug = vi.spyOn(console, 'debug').mockImplementation(() => undefined);
    const provider = new TypesafeProvider({ apiKey: KEY_SENTINEL });
    const state = {
      request: STATE_SENTINEL,
      context: { values: [null, 7, false], text: 'x'.repeat(1024) },
    };

    await provider.decide(provider.wrapTools([corpusTool('no_input_parameters')]), state, {
      contextScope: 'all',
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const request = new Request(...fetchSpy.mock.calls[0]!);

    expect(request.headers.get('content-encoding')).toBe('zstd');
    const decoded = zstdDecompressSync(Buffer.from(await request.arrayBuffer())).toString('utf8');

    expect(JSON.parse(decoded)).toMatchObject({ state });
    expect(debug).not.toHaveBeenCalled();
  });

  it('maps mid-response cancellation without an unhandled rejection', async () => {
    const server = createServer((_request, response) => {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.flushHeaders();
    }).listen(0, '127.0.0.1');

    try {
      await once(server, 'listening');
      const address = server.address();

      if (address === null || typeof address === 'string') throw new Error('Expected a TCP server');

      vi.stubEnv('TYPESAFE_BASE_URL', `http://127.0.0.1:${address.port}`);
      const controller = new AbortController();
      const realFetch = globalThis.fetch;

      vi.stubGlobal('fetch', async (...args: Parameters<typeof fetch>) => {
        const response = await realFetch(...args);

        setImmediate(() => controller.abort());
        return response;
      });
      const provider = new TypesafeProvider({ apiKey: KEY_SENTINEL });

      await expect(
        provider.decide(provider.wrapTools([tickets]), 'open a ticket', {
          signal: controller.signal,
        })
      ).rejects.toMatchObject({ reason: 'aborted' });
    } finally {
      server.closeAllConnections();
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  });
});
