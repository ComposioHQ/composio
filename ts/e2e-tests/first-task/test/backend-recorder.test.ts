import * as BunServices from '@effect/platform-bun/BunServices';
import { describe, expect, test } from 'bun:test';
import { Effect, FileSystem, Layer, Path, Schema, type Scope } from 'effect';
import {
  FetchHttpClient,
  HttpBody,
  HttpClient,
  HttpClientRequest,
  HttpClientResponse,
  UrlParams,
} from 'effect/http';
import {
  CASSETTE_FORMAT,
  Cassette,
  REPLAY_MISS_STATUS,
  recordBackend,
  collapseRepeatedReads,
  replayBackend,
  scrubSecrets,
  stableStringify,
} from '../src/backend/recorder';
import { firstTaskConfig } from '../src/config';
import { cassetteSanitizer } from '../src/endpoints';
import { forgetLearnedIdentities } from '../src/scan/index';

const HAND_WRITTEN = `${import.meta.dirname}/fixtures/backend/hand-written.json`;
const SESSION = '/api/v3.1/tool_router/session';

const platform = Layer.mergeAll(BunServices.layer, FetchHttpClient.layer);

const run = <A, E>(
  effect: Effect.Effect<
    A,
    E,
    Scope.Scope | FileSystem.FileSystem | Path.Path | HttpClient.HttpClient
  >
): Promise<A> => Effect.runPromise(effect.pipe(Effect.scoped, Effect.provide(platform)));

interface Reply {
  readonly status: number;
  readonly headers: Readonly<Record<string, string>>;
  readonly text: string;
  readonly json: unknown;
}

const JsonText = Schema.fromJsonString(Schema.Unknown);

const send = (
  method: 'GET' | 'POST' | 'DELETE',
  url: string,
  options: { readonly json?: unknown; readonly headers?: Record<string, string> } = {}
) =>
  Effect.gen(function* () {
    const response = yield* HttpClient.execute(
      HttpClientRequest.make(method)(url, {
        headers: options.headers ?? {},
        ...(options.json !== undefined && { body: HttpBody.jsonUnsafe(options.json) }),
      })
    );
    const text = yield* response.text;
    const json = yield* Schema.decodeUnknownEffect(JsonText)(text).pipe(
      Effect.catch(() => Effect.succeed(null))
    );

    return { status: response.status, headers: response.headers, text, json } satisfies Reply;
  });

describe('replay', () => {
  test('matches on method, path and JSON body whatever the key order or headers', async () => {
    const { reply, report } = await run(
      Effect.gen(function* () {
        const recorder = yield* replayBackend({ mode: 'replay', cassette: HAND_WRITTEN });
        const reply = yield* send('POST', `${recorder.baseUrl}${SESSION}`, {
          json: { toolkits: { enable: ['hackernews'] }, user_id: 'first-task-hand-written' },
          headers: { 'x-api-key': 'ak_not_in_the_cassette_0123456789' },
        });

        return { reply, report: yield* recorder.finish() };
      })
    );

    expect(reply.status).toBe(201);
    expect(reply.json).toEqual({ session_id: 'trs_handwritten' });
    expect(reply.headers['content-type']).toContain('application/json');
    expect(report.exchanges).toBe(1);
    expect(report.unmatched).toEqual([]);
  });

  test('serves exchanges with the same key in recorded order, then reports the extra request', async () => {
    const { replies, report } = await run(
      Effect.gen(function* () {
        const recorder = yield* replayBackend({ mode: 'replay', cassette: HAND_WRITTEN });
        const execute = send('POST', `${recorder.baseUrl}${SESSION}/trs_handwritten/execute`, {
          json: { arguments: { id: 8863 }, tool_slug: 'HACKERNEWS_GET_ITEM' },
        });
        const replies = [yield* execute, yield* execute, yield* execute];

        return { replies, report: yield* recorder.finish() };
      })
    );

    expect(replies.map(reply => reply.status)).toEqual([200, 200, REPLAY_MISS_STATUS]);
    expect(replies[0]?.json).toMatchObject({ data: { attempt: 1 } });
    expect(replies[1]?.json).toMatchObject({ data: { attempt: 2 } });
    expect(replies[2]?.json).toMatchObject({ error: { code: 'first-task/no-recorded-exchange' } });
    // Generated API clients retry 5xx unless the response says not to.
    expect(replies[2]?.headers['x-should-retry']).toBe('false');
    expect(report.unmatched).toHaveLength(1);
    expect(report.unmatched[0]).toMatchObject({
      method: 'POST',
      path: `${SESSION}/trs_handwritten/execute`,
      reason: 'no-recorded-exchange',
      requestBody: { json: { arguments: { id: 8863 }, tool_slug: 'HACKERNEWS_GET_ITEM' } },
    });
  });

  test('a different body, path or query is a miss and is reported', async () => {
    const { statuses, report } = await run(
      Effect.gen(function* () {
        const recorder = yield* replayBackend({ mode: 'replay', cassette: HAND_WRITTEN });
        const base = recorder.baseUrl;
        const statuses = {
          otherBody: (yield* send('POST', `${base}${SESSION}/trs_handwritten/execute`, {
            json: { arguments: { id: 1 }, tool_slug: 'HACKERNEWS_GET_ITEM' },
          })).status,
          otherPath: (yield* send('GET', `${base}/api/v3.1/connected_accounts`)).status,
          otherQuery: (yield* send('GET', `${base}${SESSION}/trs_handwritten/tools?limit=50`))
            .status,
          reorderedQuery: (yield* send(
            'GET',
            `${base}${SESSION}/trs_handwritten/tools?limit=500&cursor=abc`
          )).status,
        };

        return { statuses, report: yield* recorder.finish() };
      })
    );

    expect(statuses).toEqual({
      otherBody: REPLAY_MISS_STATUS,
      otherPath: REPLAY_MISS_STATUS,
      otherQuery: REPLAY_MISS_STATUS,
      reorderedQuery: 200,
    });
    expect(
      report.unmatched.map(request => `${request.method} ${request.path}?${request.query}`)
    ).toEqual([
      `POST ${SESSION}/trs_handwritten/execute?`,
      'GET /api/v3.1/connected_accounts?',
      `GET ${SESSION}/trs_handwritten/tools?limit=50`,
    ]);
    expect(report.unmatched[1]?.detail).toContain('no exchange for this method and path');
  });

  test('reports the exchanges nothing asked for', async () => {
    const report = await run(
      Effect.gen(function* () {
        const recorder = yield* replayBackend({ mode: 'replay', cassette: HAND_WRITTEN });
        const health = yield* send('GET', `${recorder.baseUrl}/health`);

        expect(health.text).toBe('ok');
        expect(health.headers['content-type']).toContain('text/plain');
        return yield* recorder.finish();
      })
    );

    expect(report.exchanges).toBe(1);
    expect(report.unused).toHaveLength(6);
    expect(report.unused.at(-1)).toMatchObject({
      index: 6,
      method: 'DELETE',
      path: `${SESSION}/trs_handwritten`,
    });
    expect(report.unused.some(exchange => exchange.path === '/health')).toBe(false);
  });

  test('scrubs an incoming body like a recorded one, so a secret-bearing request still matches', async () => {
    const { reply, report } = await run(
      Effect.gen(function* () {
        const recorder = yield* replayBackend({ mode: 'replay', cassette: HAND_WRITTEN });
        const reply = yield* send('POST', `${recorder.baseUrl}/api/v3.1/tools/execute/ECHO`, {
          json: {
            user_id: 'first-task-hand-written',
            arguments: { note: 'token sk-test-abcdefghijklmnopqrstuvwx' },
          },
        });

        return { reply, report: yield* recorder.finish() };
      })
    );

    expect(reply.status).toBe(200);
    expect(report.unmatched).toEqual([]);
  });

  test('refuses a cassette in another format', async () => {
    const error = await run(
      replayBackend({
        mode: 'replay',
        cassette: {
          format: CASSETTE_FORMAT + 1,
          origin: firstTaskConfig.environment.composioBaseUrl,
          recordedAt: '2026-12-03T00:00:00.000Z',
          meta: {},
          exchanges: [],
        },
      }).pipe(Effect.flip)
    );

    expect(error._tag).toBe('first-task/BackendRecorderError');
    expect(error.operation).toBe('load-cassette');
  });
});

describe('repeatable reads', () => {
  const exchange = (method: string, path: string, query: string, body: unknown) => ({
    method,
    path,
    query,
    requestBody: method === 'GET' ? null : { json: {} },
    status: 200,
    responseHeaders: { 'content-type': 'application/json' },
    responseBody: { json: body },
  });

  const cassette = {
    format: CASSETTE_FORMAT,
    origin: 'https://staging-backend.composio.dev',
    recordedAt: '2026-12-04T00:00:00.000Z',
    meta: {},
    exchanges: [
      exchange('GET', '/api/v3.1/toolkits', 'limit=1000', { items: ['a'] }),
      exchange('GET', '/api/v3.1/toolkits', 'limit=1000', { items: ['a'] }),
      exchange('GET', '/api/v3.1/toolkits', 'limit=1000', { items: ['a'] }),
      exchange('POST', '/api/v3.1/tools/execute', '', { ok: 1 }),
      exchange('POST', '/api/v3.1/tools/execute', '', { ok: 1 }),
      exchange('GET', '/api/v3.1/toolkits', 'limit=1000', { items: ['b'] }),
    ],
  };

  test('collapsing keeps one copy of a GET answered the same way, and every other exchange', () => {
    const collapsed = collapseRepeatedReads(cassette);

    expect(
      collapsed.exchanges.map(each => `${each.method} ${JSON.stringify(each.responseBody)}`)
    ).toEqual([
      'GET {"json":{"items":["a"]}}',
      'POST {"json":{"ok":1}}',
      'POST {"json":{"ok":1}}',
      'GET {"json":{"items":["b"]}}',
    ]);
  });

  test('a GET is answered again from the last one served, and a recorded repeat left over is not unused', async () => {
    const report = await run(
      Effect.gen(function* () {
        const recorder = yield* replayBackend({ mode: 'replay', cassette, repeatableReads: true });
        const url = `${recorder.baseUrl}/api/v3.1/toolkits?limit=1000`;
        const first = yield* send('GET', url);
        const second = yield* send('GET', url);

        expect([first.json, second.json]).toEqual([{ items: ['a'] }, { items: ['a'] }]);
        yield* send('POST', `${recorder.baseUrl}/api/v3.1/tools/execute`, { json: {} });
        return yield* recorder.finish();
      })
    );

    expect(report.unmatched).toEqual([]);
    // An identical GET can be skipped. The second POST and distinct GET answer must be served.
    expect(report.unused.map(each => `${each.index} ${each.method}`)).toEqual(['4 POST', '5 GET']);
  });

  test('without the option, a GET beyond the recorded ones is unmatched as before', async () => {
    const report = await run(
      Effect.gen(function* () {
        const recorder = yield* replayBackend({
          mode: 'replay',
          cassette: collapseRepeatedReads(cassette),
        });
        const url = `${recorder.baseUrl}/api/v3.1/toolkits?limit=1000`;

        yield* send('GET', url);
        yield* send('GET', url);
        const third = yield* send('GET', url);

        expect(third.status).toBe(599);
        return yield* recorder.finish();
      })
    );

    expect(report.unmatched).toHaveLength(1);
  });
});

describe('record', () => {
  const PROJECT_KEY = 'ak_live_0123456789abcdefghijklmn';
  const UPSTREAM_BODY = {
    session_id: 'trs_recorded',
    mcp: { url: 'https://staging-backend.composio.dev/tool_router/trs_recorded/mcp' },
    echoed_key: PROJECT_KEY,
    note: 'use Bearer abcdefghijklmnopqrstuvwxyz012345 and sk-proj-abcdefghijklmnopqrstuvwx',
    api_key: 'not-key-shaped',
    b: 2,
    a: 1,
  };
  const recordOnce = Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const directory = yield* fs.makeTempDirectoryScoped({ prefix: 'first-task-recorder-' });
    const cassettePath = path.join(directory, 'nested', 'cassette.json');
    const seen: Array<{ url: string; headers: Readonly<Record<string, string>> }> = [];
    // Stands in for staging: no test may open a real upstream connection.
    const upstream = HttpClient.make((request, url) =>
      Effect.sync(() => {
        seen.push({ url: url.toString(), headers: request.headers });
        return HttpClientResponse.fromWeb(
          request,
          new Response(JSON.stringify(UPSTREAM_BODY), {
            status: 201,
            headers: {
              'content-type': 'application/json; charset=utf-8',
              'set-cookie': 'session=upstream-cookie-value',
              'x-api-key': PROJECT_KEY,
            },
          })
        );
      })
    );
    const recorder = yield* recordBackend({
      mode: 'record',
      cassettePath,
      secrets: [PROJECT_KEY],
      meta: { entryPoint: 'test' },
    }).pipe(Effect.provideService(HttpClient.HttpClient, upstream));
    const reply = yield* send('POST', `${recorder.baseUrl}${SESSION}?b=2&a=1`, {
      json: { user_id: 'first-task-record-test', password: 'hunter2', token_hint: PROJECT_KEY },
      headers: {
        'x-api-key': PROJECT_KEY,
        authorization: `Bearer ${PROJECT_KEY}`,
        cookie: 'session=subject-cookie-value',
      },
    });
    const report = yield* recorder.finish();
    const text = yield* fs.readFileString(cassettePath);
    const cassette = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(Cassette))(text);

    return { reply, report, text, cassette, seen };
  });

  test('forwards to the configured staging origin with the caller credentials', async () => {
    const { reply, seen } = await run(recordOnce);

    expect(seen).toHaveLength(1);
    expect(seen[0]?.url).toBe(`${firstTaskConfig.environment.composioBaseUrl}${SESSION}?b=2&a=1`);
    expect(seen[0]?.headers['x-api-key']).toBe(PROJECT_KEY);
    expect(seen[0]?.headers['host']).toBeUndefined();
    // The subject sees the upstream answer as it was.
    expect(reply.status).toBe(201);
    expect(reply.json).toEqual(UPSTREAM_BODY);
    expect(reply.headers['set-cookie']).toBeUndefined();
  });

  test('requires the recording client key before adding the upstream project key', async () => {
    const forwarded = await run(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const dir = yield* fs.makeTempDirectoryScoped({ prefix: 'first-task-recorder-' });
        const seen: Array<string | undefined> = [];
        const upstream = HttpClient.make(request =>
          Effect.sync(() => {
            seen.push(request.headers['x-api-key']);
            return HttpClientResponse.fromWeb(request, new Response('{}'));
          })
        );
        const clientKey = 'first-task-test-client-key';
        const recorder = yield* recordBackend({
          mode: 'record',
          cassettePath: path.join(dir, 'cassette.json'),
          projectCredentials: { clientKey, upstreamKey: PROJECT_KEY },
        }).pipe(Effect.provideService(HttpClient.HttpClient, upstream));
        const url = `${recorder.baseUrl}${SESSION}`;

        expect((yield* send('GET', url)).status).toBe(401);
        expect((yield* send('GET', url, { headers: { 'x-api-key': clientKey } })).status).toBe(200);
        return seen;
      })
    );

    expect(forwarded).toEqual([PROJECT_KEY]);
  });

  test('never persists a credential header and scrubs key-shaped strings from bodies', async () => {
    const { report, text, cassette } = await run(recordOnce);

    expect(report).toEqual({ exchanges: 1, unmatched: [], unused: [] });

    for (const leaked of [
      PROJECT_KEY,
      'x-api-key',
      'authorization',
      'cookie',
      'upstream-cookie-value',
      'subject-cookie-value',
      'hunter2',
      'abcdefghijklmnopqrstuvwxyz012345',
      'sk-proj-',
      'not-key-shaped',
    ]) {
      expect(text).not.toContain(leaked);
    }

    const exchange = cassette.exchanges[0];

    expect(exchange).toMatchObject({
      method: 'POST',
      path: SESSION,
      query: 'a=1&b=2',
      status: 201,
      responseHeaders: { 'content-type': 'application/json; charset=utf-8' },
      requestBody: {
        json: {
          user_id: 'first-task-record-test',
          password: '[REDACTED]',
          token_hint: '[REDACTED]',
        },
      },
      responseBody: {
        json: {
          session_id: 'trs_recorded',
          echoed_key: '[REDACTED]',
          note: 'use [REDACTED] and [REDACTED]',
          api_key: '[REDACTED]',
        },
      },
    });
    expect(cassette.origin).toBe(firstTaskConfig.environment.composioBaseUrl);
    expect(cassette.meta).toEqual({ entryPoint: 'test' });
  });

  test('writes a stable file: sorted keys, and a replay of it answers the same request', async () => {
    const { text, status } = await run(
      Effect.gen(function* () {
        const { text, cassette } = yield* recordOnce;
        const replay = yield* replayBackend({ mode: 'replay', cassette });
        const again = yield* send('POST', `${replay.baseUrl}${SESSION}?a=1&b=2`, {
          json: { token_hint: PROJECT_KEY, password: 'another', user_id: 'first-task-record-test' },
        });

        return { text, status: again.status };
      })
    );

    expect(text).toBe(stableStringify(JSON.parse(text)));
    expect(text.indexOf('"exchanges"')).toBeLessThan(text.indexOf('"format"'));
    expect(status).toBe(201);
  });
});

describe('scrubSecrets', () => {
  test('removes named literals and key-shaped strings, and leaves ordinary text alone', () => {
    expect(scrubSecrets('key=abcd1234 tail', ['abcd1234'])).toBe('key=[REDACTED] tail');
    expect(scrubSecrets('ak_0123456789abcdefghij')).toBe('[REDACTED]');
    expect(scrubSecrets('AIzaSyA0123456789abcdefghijklmnopqrstuv')).toBe('[REDACTED]');
    expect(scrubSecrets('ghp_0123456789abcdefghijklmnopqrstuvwxyz')).toBe('[REDACTED]');
    expect(
      scrubSecrets('eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.c2lnbmF0dXJlLXZhbHVl')
    ).toBe('[REDACTED]');
    const ordinary =
      'My YC app: Dropbox - Throw away your USB drive (trs_FAK4ATl-_i4j, log_FDzTYoxoNX7Q)';

    expect(scrubSecrets(ordinary)).toBe(ordinary);
  });
});

describe('record through the suite scanner', () => {
  const recordWith = (path: string, upstreamBody: unknown) =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const pathService = yield* Path.Path;
      const directory = yield* fs.makeTempDirectoryScoped({ prefix: 'first-task-recorder-' });
      const cassettePath = pathService.join(directory, 'cassette.json');
      const upstream = HttpClient.make(request =>
        Effect.succeed(
          HttpClientResponse.fromWeb(
            request,
            new Response(JSON.stringify(upstreamBody), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            })
          )
        )
      );
      const recorder = yield* recordBackend({
        mode: 'record',
        cassettePath,
        sanitize: cassetteSanitizer,
      }).pipe(Effect.provideService(HttpClient.HttpClient, upstream));
      const reply = yield* send('GET', `${recorder.baseUrl}${path}`);
      const finished = yield* Effect.result(recorder.finish());

      return {
        reply,
        finished,
        written: (yield* fs.exists(cassettePath)) ? yield* fs.readFileString(cassettePath) : null,
      };
    });

  test('personal data in a body is replaced in the cassette and in what the subject sees', async () => {
    const { reply, finished, written } = await run(
      recordWith('/api/v3.1/tools/X', {
        description: 'mail test@gmail.com from /home/user/project',
      })
    );

    expect(finished._tag).toBe('Success');
    expect(written).not.toBeNull();
    expect(written).not.toContain('test@gmail.com');
    expect(written).not.toContain('/home/user');
    expect(written).toContain('<redacted:email>');
    expect(reply.json).toEqual({ description: 'mail <redacted:email> from <home>/project' });
  });

  test('an org identity is a placeholder for the subject and in the cassette, and the real value upstream', async () => {
    // Synthetic values: the org the fake upstream answers with.
    const orgId = 'ok_ExampleOrg123';
    const userId = 'consumer-0f0e-' + orgId;
    const sentUpstream: Array<{ readonly query: string; readonly body: string | null }> = [];

    forgetLearnedIdentities();
    const { replies, written, replayed } = await run(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const pathService = yield* Path.Path;
        const directory = yield* fs.makeTempDirectoryScoped({ prefix: 'first-task-recorder-' });
        const cassettePath = pathService.join(directory, 'cassette.json');
        const upstream = HttpClient.make(request => {
          sentUpstream.push({
            query: [
              new URL(request.url).searchParams.toString(),
              UrlParams.toString(request.urlParams),
            ]
              .filter(part => part !== '')
              .join('&'),
            body:
              request.body._tag === 'Uint8Array'
                ? new TextDecoder().decode(request.body.body)
                : null,
          });
          const body = request.url.endsWith('/org/list')
            ? { organizations: [{ id: orgId, name: 'example_workspace' }], user_id: userId }
            : { ok: true };

          return Effect.succeed(
            HttpClientResponse.fromWeb(
              request,
              new Response(JSON.stringify(body), {
                status: 200,
                headers: { 'content-type': 'application/json' },
              })
            )
          );
        });
        const recorder = yield* recordBackend({
          mode: 'record',
          cassettePath,
          sanitize: cassetteSanitizer,
        }).pipe(Effect.provideService(HttpClient.HttpClient, upstream));
        const list = yield* send('GET', `${recorder.baseUrl}/api/v3.1/org/list`);
        // SAFETY: the upstream stand-in above answers /org/list with a JSON object that holds
        // user_id, and the recorder relays that body unchanged.
        const echoed = String((list.json as { user_id: string }).user_id);
        const query = `?user_ids=${encodeURIComponent(echoed)}`;
        const session = yield* send('POST', `${recorder.baseUrl}${SESSION}${query}`, {
          json: { user_id: echoed },
        });

        yield* recorder.finish();
        const written = yield* fs.readFileString(cassettePath);
        const replay = yield* replayBackend({
          mode: 'replay',
          cassette: cassettePath,
          sanitize: cassetteSanitizer,
        });
        const again = yield* send('POST', `${replay.baseUrl}${SESSION}${query}`, {
          json: { user_id: echoed },
        });

        return { replies: [list, session], written, replayed: again };
      })
    );

    forgetLearnedIdentities();
    expect(replies[0]?.json).toEqual({
      organizations: [{ id: '<redacted:composio-org-id>', name: '<redacted:org-name>' }],
      user_id: 'consumer-0f0e-<redacted:composio-org-id>',
    });
    expect(replies[1]?.status).toBe(200);
    expect(sentUpstream[1]).toEqual({
      query: 'user_ids=' + encodeURIComponent(userId),
      body: JSON.stringify({ user_id: userId }),
    });
    expect(written).not.toContain(orgId);
    expect(written).not.toContain('example_workspace');
    expect(written).toContain('"query": "user_ids=consumer-0f0e-%3Credacted%3Acomposio-org-id%3E"');
    expect(replayed.status).toBe(200);
  });

  test('a placeholder in a request header or path segment goes upstream as its own real value', async () => {
    // Synthetic values: two orgs, so each placeholder must be put back as exactly its own.
    const orgs = [
      { id: 'ok_ExampleOrg123', name: 'example_workspace' },
      { id: 'ok_SecondOrg4567', name: 'second_space' },
    ];
    const realIds = new Set(orgs.map(org => org.id));
    const sentUpstream: Array<{ readonly path: string; readonly orgHeader: string | null }> = [];

    forgetLearnedIdentities();
    const { replies, written } = await run(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const pathService = yield* Path.Path;
        const directory = yield* fs.makeTempDirectoryScoped({ prefix: 'first-task-recorder-' });
        const cassettePath = pathService.join(directory, 'cassette.json');
        // Staging answers a request scoped to an org it does not know as a bad key.
        const upstream = HttpClient.make(request => {
          const path = new URL(request.url).pathname;
          const orgHeader = request.headers['x-org-id'] ?? null;

          sentUpstream.push({ path, orgHeader });
          const pathOrg = /\/org\/([^/]+)\/members$/.exec(path)?.[1];
          const unknownOrg =
            (orgHeader !== null && !realIds.has(orgHeader)) ||
            (pathOrg !== undefined && !realIds.has(pathOrg));

          const reply = () => {
            if (path.endsWith('/org/list')) return [200, { organizations: orgs }] as const;

            if (unknownOrg) {
              return [401, { error: { code: 902, message: 'Invalid user API key' } }] as const;
            }

            return [200, { ok: true }] as const;
          };

          const [status, body] = reply();

          return Effect.succeed(
            HttpClientResponse.fromWeb(
              request,
              new Response(JSON.stringify(body), {
                status,
                headers: { 'content-type': 'application/json' },
              })
            )
          );
        });
        const recorder = yield* recordBackend({
          mode: 'record',
          cassettePath,
          sanitize: cassetteSanitizer,
        }).pipe(Effect.provideService(HttpClient.HttpClient, upstream));
        const list = yield* send('GET', `${recorder.baseUrl}/api/v3.1/org/list`);
        // SAFETY: the upstream stand-in above answers /org/list with `{ organizations: orgs }`,
        // and the recorder relays that body unchanged.
        const [first, second] = (list.json as { organizations: Array<{ id: string }> })
          .organizations;
        const info = yield* send('GET', `${recorder.baseUrl}/api/v3.1/auth/session/info`, {
          headers: { 'x-org-id': String(second?.id) },
        });
        const members = yield* send(
          'GET',
          `${recorder.baseUrl}/api/v3.1/org/${encodeURIComponent(String(first?.id))}/members`
        );

        yield* recorder.finish();
        return { replies: [list, info, members], written: yield* fs.readFileString(cassettePath) };
      })
    );

    forgetLearnedIdentities();
    expect(replies[0]?.json).toEqual({
      organizations: [
        { id: '<redacted:composio-org-id>', name: '<redacted:org-name>' },
        { id: '<redacted:composio-org-id:2>', name: '<redacted:org-name:2>' },
      ],
    });
    expect(replies.map(reply => reply.status)).toEqual([200, 200, 200]);
    expect(sentUpstream.slice(1)).toEqual([
      { path: '/api/v3.1/auth/session/info', orgHeader: 'ok_SecondOrg4567' },
      { path: '/api/v3.1/org/ok_ExampleOrg123/members', orgHeader: null },
    ]);

    // The cassette keeps the request as the subject sent it, and no request header at all.
    for (const org of orgs) {
      expect(written).not.toContain(org.id);
      expect(written).not.toContain(org.name);
    }

    expect(written).not.toContain('x-org-id');
    expect(written).toContain(
      `"path": "/api/v3.1/org/${encodeURIComponent('<redacted:composio-org-id>')}/members"`
    );
  });

  test('a cassette the scanner still has a finding in is not written', async () => {
    // A path is stored as it was sent: no body scrub reaches it.
    const { finished, written } = await run(
      recordWith('/api/v3.1/users/someone@example.org/accounts', { ok: true })
    );

    expect(written).toBeNull();
    expect(finished._tag).toBe('Failure');

    if (finished._tag !== 'Failure') return;

    expect(finished.failure.operation).toBe('write-cassette');
    expect(finished.failure.message).toContain('the scanner refused the cassette');
    expect(finished.failure.message).toContain('email');
    expect(finished.failure.message).not.toContain('someone');
  });
});
