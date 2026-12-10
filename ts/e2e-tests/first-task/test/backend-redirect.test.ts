/**
 * A credential stays with the origin it was sent to. `fetch` follows a redirect with every
 * header attached, so the clients the suite hands a key to must not follow one: the live
 * client fails a redirected request that carries a credential, the replay client follows no
 * redirect at all, and the project key is handed out only once the origin proved itself.
 */
import { afterAll, describe, expect, test } from 'bun:test';
import { Effect, Layer } from 'effect';
import { FetchHttpClient, HttpClient, HttpClientRequest, HttpClientResponse } from 'effect/http';
import { firstTaskConfig } from '../src/config';
import {
  carriesCredential,
  credentialBound,
  LiveHttpClient,
  LoopbackOnlyHttpClient,
  ProvenOrigin,
} from '../src/endpoints';
import { backendOnlyEndpoints } from '../src/sdk/fixture-journey';
import { Endpoints } from '../src/services';

/** Built at runtime so that no key-shaped literal sits in the repository. */
const KEY = 'a' + 'k_' + 'CANARY_not_a_key_0123';

const seen: Array<{ path: string; key: string | null }> = [];
// Another origin: same loopback interface, another port. It records what reaches it.
const elsewhere = Bun.serve({
  hostname: '127.0.0.1',
  port: 0,
  fetch: request => {
    seen.push({ path: new URL(request.url).pathname, key: request.headers.get('x-api-key') });
    return new Response('{"at":"elsewhere"}', { headers: { 'content-type': 'application/json' } });
  },
});
const redirecting = Bun.serve({
  hostname: '127.0.0.1',
  port: 0,
  fetch: request =>
    new Response(null, {
      status: 302,
      headers: {
        location: `http://127.0.0.1:${elsewhere.port}${new URL(request.url).pathname}`,
      },
    }),
});
afterAll(async () => {
  await Promise.all([elsewhere.stop(true), redirecting.stop(true)]);
});

const get = (path: string, layer: Layer.Layer<HttpClient.HttpClient>, keyed: boolean) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient;
      const request = HttpClientRequest.get(`http://127.0.0.1:${redirecting.port}${path}`);
      const response = yield* client.execute(
        keyed ? request.pipe(HttpClientRequest.setHeader('x-api-key', KEY)) : request
      );

      return { status: response.status, body: yield* response.text };
    }).pipe(
      Effect.catch(error => Effect.succeed({ refused: error.message })),
      Effect.provide(layer)
    )
  );

describe('redirects and credentials', () => {
  test('the plain fetch client is the hazard: it forwards the key to the other origin', async () => {
    const answer = await get('/plain', FetchHttpClient.layer, true);

    expect(answer).toMatchObject({ status: 200 });
    expect(seen.find(request => request.path === '/plain')?.key).toBe(KEY);
  });

  test('the live client fails a redirected request that carries a credential', async () => {
    const answer = await get('/live-keyed', LiveHttpClient, true);

    expect(answer).toHaveProperty('refused');
    expect(JSON.stringify(answer)).toContain(
      'a request that carries a credential is not redirected'
    );
    expect(JSON.stringify(answer)).not.toContain(KEY);
    expect(seen.some(request => request.path === '/live-keyed')).toBe(false);
  });

  test('the live client still follows a redirect for a request without a credential', async () => {
    const answer = await get('/live-keyless', LiveHttpClient, false);

    expect(answer).toEqual({ status: 200, body: '{"at":"elsewhere"}' });
    expect(seen.find(request => request.path === '/live-keyless')?.key).toBeNull();
  });

  test('the replay client follows no redirect, with or without a credential', async () => {
    for (const [path, keyed] of [
      ['/replay-keyed', true],
      ['/replay-keyless', false],
    ] as const) {
      const answer = await get(path, LoopbackOnlyHttpClient, keyed);

      expect(JSON.stringify(answer)).toContain('replay follows no redirect');
      expect(seen.some(request => request.path === path)).toBe(false);
    }
  });

  test('the replay client still refuses a host that is not the loopback interface', async () => {
    const answer = await Effect.runPromise(
      Effect.gen(function* () {
        const client = yield* HttpClient.HttpClient;

        return yield* client.execute(HttpClientRequest.get('https://example.invalid/x'));
      }).pipe(
        Effect.map(response => String(response.status)),
        Effect.catch(error => Effect.succeed(error.message)),
        Effect.provide(LoopbackOnlyHttpClient)
      )
    );

    expect(answer).toContain('replay refuses every host but the loopback interface');
  });

  test('every credential header binds a request, and a request without one is not bound', () => {
    const base = HttpClientRequest.get('http://127.0.0.1/x');

    expect(carriesCredential(base)).toBe(false);
    expect(carriesCredential(base.pipe(HttpClientRequest.setHeader('accept', '*/*')))).toBe(false);

    for (const name of ['x-api-key', 'authorization', 'x-goog-api-key', 'cookie']) {
      expect(carriesCredential(base.pipe(HttpClientRequest.setHeader(name, 'v')))).toBe(true);
    }
  });

  test('wrapping any client binds it: a caller cannot hand preflight one that redirects a key', async () => {
    const answer = await Effect.runPromise(
      Effect.gen(function* () {
        const client = credentialBound(yield* HttpClient.HttpClient);

        return yield* client.execute(
          HttpClientRequest.get(`http://127.0.0.1:${redirecting.port}/wrapped`).pipe(
            HttpClientRequest.setHeader('authorization', `Bearer ${KEY}`)
          )
        );
      }).pipe(
        Effect.map(response => String(response.status)),
        Effect.catch(error => Effect.succeed(error.message)),
        Effect.provide(FetchHttpClient.layer)
      )
    );

    expect(answer).toContain('is not redirected');
    expect(seen.some(request => request.path === '/wrapped')).toBe(false);
  });
});

describe('the project key waits for the origin proof', () => {
  const origin = new URL(firstTaskConfig.environment.composioBaseUrl).origin;

  /** Endpoints built without a proof, as the examples build theirs, behind a canned origin. */
  const keyThrough = (status: number, headers: Record<string, string> = {}) => {
    const probes: Array<{ url: string; keyed: boolean }> = [];
    const client = HttpClient.make((request, url) =>
      Effect.sync(() => {
        probes.push({ url: url.toString(), keyed: carriesCredential(request) });
        return HttpClientResponse.fromWeb(request, new Response(null, { status, headers }));
      })
    );
    const layer = ProvenOrigin.pipe(
      Layer.provide(
        backendOnlyEndpoints({ mode: 'live', composioBaseUrl: origin, projectKey: KEY })
      ),
      Layer.provide(Layer.succeed(HttpClient.HttpClient, client))
    );

    return Effect.runPromise(
      Effect.gen(function* () {
        const endpoints = yield* Endpoints;
        const first = yield* Effect.result(endpoints.composioProjectKey);
        const second = yield* Effect.result(endpoints.composioProjectKey);

        return { first, second, probes };
      }).pipe(Effect.provide(layer))
    );
  };

  test('an origin that answers a keyless request itself gets the key, after one probe', async () => {
    const { first, second, probes } = await keyThrough(401);

    expect(first).toMatchObject({ _tag: 'Success', success: KEY });
    expect(second).toMatchObject({ _tag: 'Success', success: KEY });
    expect(probes).toHaveLength(1);
    expect(probes[0]?.keyed).toBe(false);
    expect(probes[0]?.url.startsWith(origin)).toBe(true);
  });

  test('an origin that redirects the keyless probe never gets the key', async () => {
    const { first, probes } = await keyThrough(307, { location: 'https://elsewhere.example/' });

    expect(first._tag).toBe('Failure');

    if (first._tag !== 'Failure') return;

    expect(first.failure.message).toContain('the Composio origin is not proven');
    expect(first.failure.message).not.toContain(KEY);
    expect(probes.every(probe => !probe.keyed)).toBe(true);
  });
});
