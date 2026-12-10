/**
 * What the runner added for quickstarts and for the provider matrix, without a key or the
 * network: the proxy rewrites that keep a published snippet's bytes untouched (user ID in the
 * backend proxy, model ID in the model proxy), the offline fixture, the transcript readers for
 * chat completions and Gemini, and the assertions over sessions, printed records and offline runs.
 */
import { describe, expect, test } from 'bun:test';
import { Effect } from 'effect';
import { HttpClient, HttpClientResponse } from 'effect/http';
import {
  type Evidence,
  assertExample,
  documentedOutput,
  geminiModelIn,
  transcriptOf,
} from '../src/assertions';
import {
  type CaptureProxyOptions,
  type CapturedExchange,
  startCaptureProxy,
  startOfflineFixture,
  substituteInUrl,
  substituteValue,
} from '../src/proxy';

const PLACEHOLDER = 'first-task-placeholder-credential';
const SUPPLIED = 'first-task-ex-0123456789abcdef';

const exchange = (fields: Partial<CapturedExchange>): CapturedExchange => {
  const response = fields.response ?? null;

  return {
    method: 'POST',
    path: '/',
    query: '',
    request: null,
    status: 200,
    response,
    responseText: JSON.stringify(response),
    sentPlaceholder: true,
    ms: 1,
    ...fields,
  };
};

const failed = (checks: ReadonlyArray<{ id: string; passed: boolean }>): ReadonlyArray<string> =>
  checks.flatMap(item => (item.passed ? [] : [item.id]));

describe('substitution of a hard-coded ID', () => {
  test('replaces exact string values at any depth and nothing else', () => {
    expect(
      substituteValue(
        { user_id: 'user_123', nested: [{ userId: 'user_123' }], note: 'user_123 said hi', n: 1 },
        'user_123',
        SUPPLIED
      )
    ).toEqual({
      user_id: SUPPLIED,
      nested: [{ userId: SUPPLIED }],
      note: 'user_123 said hi',
      n: 1,
    });
  });

  test('replaces a path segment and a query value, and leaves longer names alone', () => {
    expect(
      substituteInUrl(
        '/api/v3/users/user_123/tools?user_id=user_123&q=user_1234',
        'user_123',
        SUPPLIED
      )
    ).toBe(`/api/v3/users/${SUPPLIED}/tools?user_id=${SUPPLIED}&q=user_1234`);
    expect(substituteInUrl('/api/v3/tools', 'user_123', SUPPLIED)).toBe('/api/v3/tools');
  });
});

describe('capture proxy rewrites', () => {
  const through = (options: {
    readonly path: string;
    readonly body: unknown;
    readonly rewrite?: CaptureProxyOptions['rewrite'];
    readonly rewriteUrl?: (url: string) => string;
  }) =>
    Effect.gen(function* () {
      const seen: Array<{ url: string; body: string }> = [];
      // Stands in for the upstream: no test may open a real connection.
      const upstream = HttpClient.make((request, url) =>
        Effect.sync(() => {
          const body =
            request.body._tag === 'Uint8Array' ? new TextDecoder().decode(request.body.body) : '';

          seen.push({ url: url.toString(), body });
          return HttpClientResponse.fromWeb(
            request,
            new Response('{"ok":true}', { headers: { 'content-type': 'application/json' } })
          );
        })
      );
      const proxy = yield* startCaptureProxy({
        upstream: 'https://upstream.example.test',
        placeholder: PLACEHOLDER,
        credentialHeaders: { 'x-api-key': 'ak_fixture_0123456789abcdef' },
        ...(options.rewrite !== undefined && { rewrite: options.rewrite }),
        ...(options.rewriteUrl !== undefined && { rewriteUrl: options.rewriteUrl }),
      }).pipe(Effect.provideService(HttpClient.HttpClient, upstream));
      const rejected = yield* Effect.tryPromise(() =>
        fetch(`${proxy.baseUrl}${options.path}`, {
          headers: { 'x-api-key': `wrong-${PLACEHOLDER}` },
        })
      );

      expect(rejected.status).toBe(401);
      expect(seen).toEqual([]);
      yield* Effect.tryPromise(() =>
        fetch(`${proxy.baseUrl}${options.path}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-api-key': PLACEHOLDER },
          body: JSON.stringify(options.body),
        }).then(response => response.text())
      );
      return { seen, exchanges: proxy.exchanges() };
    }).pipe(Effect.scoped, Effect.runPromise);

  test('the hard-coded user is replaced upstream and the exchange records what was sent', async () => {
    const { seen, exchanges } = await through({
      path: '/api/v3.1/tool_router/session?user_id=user_123',
      body: { user_id: 'user_123' },
      rewrite: (_path, body) => substituteValue(body, 'user_123', SUPPLIED),
      rewriteUrl: url => substituteInUrl(url, 'user_123', SUPPLIED),
    });

    expect(seen[0]?.url).toBe(
      `https://upstream.example.test/api/v3.1/tool_router/session?user_id=${SUPPLIED}`
    );
    expect(JSON.parse(seen[0]?.body ?? '{}')).toEqual({ user_id: SUPPLIED });
    expect(exchanges[0]?.request).toEqual({ user_id: SUPPLIED });
    expect(exchanges[0]?.query).toBe(`user_id=${SUPPLIED}`);
  });

  test('a model named in the path is overridden there', async () => {
    const named: Array<string> = [];
    const { seen, exchanges } = await through({
      path: '/v1beta/models/gemini-published:generateContent',
      body: { contents: [] },
      rewriteUrl: url => {
        const model = geminiModelIn(url);

        if (model === null) return url;

        named.push(model);
        return url.replace(`/models/${model}:`, '/models/gemini-configured:');
      },
    });

    expect(named).toEqual(['gemini-published']);
    expect(seen[0]?.url).toBe(
      'https://upstream.example.test/v1beta/models/gemini-configured:generateContent'
    );
    expect(exchanges[0]?.path).toBe('/v1beta/models/gemini-configured:generateContent');
  });
});

describe('offline fixture', () => {
  test('refuses every request, forwards nothing and keeps what arrived', async () => {
    const result = await Effect.gen(function* () {
      const fixture = yield* startOfflineFixture;
      const reply = yield* Effect.tryPromise(async () => {
        const response = await fetch(`${fixture.baseUrl}/api/v3.1/tools?limit=1`);

        return { status: response.status, text: await response.text() };
      });

      return { reply, exchanges: fixture.exchanges() };
    }).pipe(Effect.scoped, Effect.runPromise);

    expect(result.reply.status).toBe(503);
    expect(result.reply.text).toContain('first-task/offline-fixture');
    expect(result.exchanges.map(item => `${item.method} ${item.path} ${item.status}`)).toEqual([
      'GET /api/v3.1/tools 503',
    ]);
  });
});

const HN_TOOL = {
  successful: true,
  error: null,
  data: { username: 'pg', karma: 157316, about: 'Bug fixer.' },
};
const HN_RECORD = { id: 'pg', karma: 157316, about: 'Bug fixer.' };
const executed = exchange({
  path: '/api/v3.1/tools/execute/HACKERNEWS_GET_USER',
  request: { arguments: { username: 'pg' } },
  response: HN_TOOL,
});

describe('chat completions wire', () => {
  const first = exchange({
    path: '/v1/chat/completions',
    request: { model: 'configured-model', messages: [{ role: 'user', content: 'Who is pg?' }] },
    response: {
      model: 'configured-model-2026-11-01',
      choices: [
        {
          message: {
            content: null,
            tool_calls: [
              { function: { name: 'HACKERNEWS_GET_USER', arguments: '{"username":"pg"}' } },
            ],
          },
        },
      ],
      usage: { prompt_tokens: 120, completion_tokens: 15 },
    },
  });

  const second = (answer: string) =>
    exchange({
      path: '/v1/chat/completions',
      request: {
        model: 'configured-model',
        messages: [
          { role: 'user', content: 'Who is pg?' },
          { role: 'tool', tool_call_id: 'call_1', content: JSON.stringify(HN_TOOL) },
        ],
      },
      response: {
        model: 'configured-model-2026-11-01',
        choices: [{ message: { content: answer } }],
        usage: { prompt_tokens: 300, completion_tokens: 40 },
      },
    });

  const ANSWER = 'pg has 157,316 karma and describes himself as a bug fixer.';

  test('reads tool calls, the tool result sent back, the final answer and usage', () => {
    const transcript = transcriptOf('openai-chat', [first, second(ANSWER)]);

    expect(transcript.requestedModels).toEqual(['configured-model', 'configured-model']);
    expect(transcript.observedModels.at(-1)).toBe('configured-model-2026-11-01');
    expect(transcript.toolCalls).toEqual([
      { name: 'HACKERNEWS_GET_USER', arguments: { username: 'pg' } },
    ]);
    expect(transcript.toolPayloads).toEqual([JSON.stringify(HN_TOOL)]);
    expect(transcript.finalAnswer).toBe(ANSWER);
    expect([transcript.inputTokens, transcript.outputTokens, transcript.calls]).toEqual([
      420, 55, 2,
    ]);
  });

  const evidence = (answer: string): Evidence => ({
    stdout: `Final assistant response: ${answer}`,
    backend: [executed],
    model: [first, second(answer)],
    provider: 'openai-chat',
    hackerNews: null,
  });

  const assertion = {
    kind: 'llm-tool-agreement',
    tool: 'HACKERNEWS_GET_USER',
    arguments: { username: 'pg' },
  } as const;

  test('passes when the answer quotes the tool result', () => {
    const checks = assertExample(assertion, evidence(ANSWER));

    expect(checks.map(({ id, passed }) => ({ id, passed }))).toEqual(
      ['model-call', 'tool-call', 'tool-result', 'answer-agrees', 'stdout-agrees'].map(id => ({
        id,
        passed: true,
      }))
    );
  });

  test('fails when the answer states a figure the tool result does not hold', () => {
    expect(failed(assertExample(assertion, evidence('pg has 999,999 karma.')))).toEqual([
      'answer-agrees',
    ]);
  });
});

describe('Gemini wire and a printed tool record', () => {
  const call = (name: string, args: unknown) =>
    exchange({
      path: '/v1beta/models/gemini-configured:generateContent',
      request: { contents: [{ role: 'user', parts: [{ text: 'Fetch pg' }] }] },
      response: {
        modelVersion: 'gemini-configured-001',
        candidates: [{ content: { parts: [{ functionCall: { name, args } }] } }],
        usageMetadata: { promptTokenCount: 90, candidatesTokenCount: 12 },
      },
    });

  const assertion = {
    kind: 'llm-tool-record',
    tool: 'HACKERNEWS_GET_USER',
    arguments: { username: 'pg' },
    username: 'pg',
  } as const;

  const evidence = (fields: Partial<Evidence>): Evidence => ({
    stdout: "Result:\n{ username: 'pg', karma: 157316 }",
    backend: [executed],
    model: [call('HACKERNEWS_GET_USER', { username: 'pg' })],
    provider: 'gemini',
    hackerNews: HN_RECORD,
    ...fields,
  });

  test('reads the model from the path, the function call and usage', () => {
    const transcript = transcriptOf('gemini', evidence({}).model);

    expect(transcript.requestedModels).toEqual(['gemini-configured']);
    expect(transcript.observedModels).toEqual(['gemini-configured-001']);
    expect(transcript.toolCalls).toEqual([
      { name: 'HACKERNEWS_GET_USER', arguments: { username: 'pg' } },
    ]);
    expect([transcript.inputTokens, transcript.outputTokens]).toEqual([90, 12]);
  });

  test('passes when the model asked for the user and the printed record is the public one', () => {
    const checks = assertExample(assertion, evidence({}));

    expect(checks.map(({ id, passed }) => ({ id, passed }))).toEqual(
      [
        'model-call',
        'tool-call',
        'tool-response',
        'profile-identity',
        'independent-source',
        'stdout-agrees',
      ].map(id => ({
        id,
        passed: true,
      }))
    );
  });

  test('fails when the model asked for another user', () => {
    expect(
      failed(
        assertExample(
          assertion,
          evidence({ model: [call('HACKERNEWS_GET_USER', { username: 'dang' })] })
        )
      )
    ).toEqual(['tool-call']);
  });

  test('fails when the public record disagrees with what the tool returned', () => {
    expect(
      failed(assertExample(assertion, evidence({ hackerNews: { ...HN_RECORD, karma: 12 } })))
    ).toEqual(['independent-source']);
  });

  test('fails when the example printed something other than the record', () => {
    expect(failed(assertExample(assertion, evidence({ stdout: 'No function calls' })))).toEqual([
      'stdout-agrees',
    ]);
  });

  test('fails on a provider error without reading further', () => {
    const refused = exchange({
      path: '/v1beta/models/gemini-configured:generateContent',
      status: 400,
      response: { error: { message: 'Invalid JSON payload' } },
    });

    expect(failed(assertExample(assertion, evidence({ model: [refused] })))).toEqual([
      'model-call',
    ]);
  });
});

describe('session quickstart assertion', () => {
  const tool = (slug: string) => ({
    slug,
    description: `${slug} does something`,
    input_parameters: { type: 'object', properties: { query: { type: 'string' } } },
  });

  const created = (userId: string) =>
    exchange({
      path: '/api/v3.1/tool_router/session',
      request: { user_id: userId },
      status: 201,
      response: { session_id: 'trs_fixture', mcp: { url: 'https://mcp.example.test' } },
    });

  const tools = (slugs: ReadonlyArray<string>) =>
    exchange({
      method: 'GET',
      path: '/api/v3.1/tool_router/session/trs_fixture/tools',
      response: { items: slugs.map(tool) },
    });

  const assertion = {
    kind: 'session-meta-tools',
    tools: ['COMPOSIO_SEARCH_TOOLS', 'COMPOSIO_MULTI_EXECUTE_TOOL'],
  } as const;

  const evidence = (backend: ReadonlyArray<CapturedExchange>): Evidence => ({
    stdout: '',
    backend,
    model: [],
    provider: null,
    hackerNews: null,
    suppliedUserId: SUPPLIED,
    userIdPrefix: 'first-task-',
  });

  const META = [
    'COMPOSIO_SEARCH_TOOLS',
    'COMPOSIO_MULTI_EXECUTE_TOOL',
    'COMPOSIO_MANAGE_CONNECTIONS',
  ];

  test('passes when the session is for the supplied user and its meta tools came back', () => {
    const checks = assertExample(assertion, evidence([created(SUPPLIED), tools(META)]));

    expect(checks.map(({ id, passed }) => ({ id, passed }))).toEqual(
      ['session-created', 'session-user', 'tool-response'].map(id => ({ id, passed: true }))
    );
  });

  test('fails when the session was created for the user the snippet hard-codes', () => {
    expect(failed(assertExample(assertion, evidence([created('user_123'), tools(META)])))).toEqual([
      'session-user',
    ]);
  });

  test('fails when a meta tool is missing or comes without a schema', () => {
    expect(
      failed(
        assertExample(assertion, evidence([created(SUPPLIED), tools(['COMPOSIO_SEARCH_TOOLS'])]))
      )
    ).toEqual(['tool-response']);
    const bare = exchange({
      method: 'GET',
      path: '/api/v3.1/tool_router/session/trs_fixture/tools',
      response: {
        items: META.map(slug => {
          const definition = tool(slug);

          if (slug !== 'COMPOSIO_SEARCH_TOOLS') return definition;

          const { input_parameters: _schema, ...withoutSchema } = definition;

          return withoutSchema;
        }),
      },
    });

    expect(failed(assertExample(assertion, evidence([created(SUPPLIED), bare])))).toEqual([
      'tool-response',
    ]);
  });

  test('fails when no session was created through the base URL, or the backend refused it', () => {
    expect(failed(assertExample(assertion, evidence([tools(META)])))).toEqual(['session-created']);
    const refused = exchange({
      path: '/api/v3.1/tool_router/session',
      request: { user_id: SUPPLIED },
      status: 401,
      response: { error: { message: 'Invalid API key' } },
    });

    expect(failed(assertExample(assertion, evidence([refused, tools(META)])))).toContain(
      'session-created'
    );
  });
});

describe('offline run assertion', () => {
  const code = [
    "import { omitNullToolArguments } from '@composio/core';",
    'const toolArguments = omitNullToolArguments({ query: "open pull requests", limit: null }, {});',
    "console.log(toolArguments); // { query: 'open pull requests' }",
  ].join('\n');

  const evidence = (fields: Partial<Evidence>): Evidence => ({
    stdout: '{\n  query: "open pull requests",\n}\n',
    backend: [],
    model: [],
    provider: null,
    hackerNews: null,
    code,
    ...fields,
  });

  test('reads the output a snippet documents beside the line that prints it', () => {
    expect(documentedOutput(code)).toEqual(["{ query: 'open pull requests' }"]);
    expect(documentedOutput('print(session.mcp.url)      # MCP endpoint for this session')).toEqual(
      []
    );
  });

  test('passes when no request reached either endpoint and the documented output was printed', () => {
    const checks = assertExample({ kind: 'offline-run' }, evidence({}));

    expect(failed(checks)).toEqual([]);
    // The check sees the two endpoints the fixture stands in for, and says so.
    expect(checks.map(item => item.id)).toEqual(['no-backend-or-model-request', 'stdout-agrees']);
    expect(checks[0]?.evidence).toContain('requests to any other origin are not observed');
    expect(checks[0]?.evidence).not.toContain('left the process');
  });

  test('fails when the snippet sent a request to the backend or a model provider', () => {
    const toBackend = exchange({ method: 'GET', path: '/api/v3.1/tools', status: 503 });
    const toModel = exchange({ path: '/v1/messages', status: 503 });

    for (const fields of [{ backend: [toBackend] }, { model: [toModel] }]) {
      const checks = assertExample({ kind: 'offline-run' }, evidence(fields));

      expect(failed(checks)).toEqual(['no-backend-or-model-request']);
      expect(checks[0]?.evidence).toContain('1 request(s) reached the backend or model provider');
    }
  });

  test('fails when the documented output is not what was printed', () => {
    expect(
      failed(assertExample({ kind: 'offline-run' }, evidence({ stdout: '{ limit: null }' })))
    ).toEqual(['stdout-agrees']);
  });
});
