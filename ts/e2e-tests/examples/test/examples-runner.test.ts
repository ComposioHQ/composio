/**
 * The parts of the example runner that decide a verdict, without a key or the network: the
 * capture proxy (the example process holds a placeholder, the real credential goes to one
 * https origin only) and the behavioral assertions over captured exchanges.
 */
import { describe, expect, test } from 'bun:test';
import { Effect, Result, type Schema } from 'effect';
import { HttpClient, HttpClientResponse } from 'effect/http';
import {
  type Evidence,
  assertExample,
  figuresIn,
  transcriptOf,
  unsupportedFigures,
} from '../src/assertions';
import { type CaptureProxyOptions, type CapturedExchange, startCaptureProxy } from '../src/proxy';

const PLACEHOLDER = 'first-task-placeholder-credential';
const REAL_KEY = 'ak_fixture_0123456789abcdef';
const EXECUTE = '/api/v3.1/tools/execute/HACKERNEWS_GET_USER';

interface Forwarded {
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
}

const send = (url: string, init: RequestInit) =>
  Effect.tryPromise(async () => {
    const response = await fetch(url, init);

    return { status: response.status, text: await response.text() };
  });

const isJsonObject = (value: Schema.Json): value is Schema.JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const throughProxy = (options: {
  readonly reply: () => Response;
  readonly rewrite?: CaptureProxyOptions['rewrite'];
}) =>
  Effect.gen(function* () {
    const seen: Array<Forwarded & { readonly body: string }> = [];
    // Stands in for staging: no test may open a real upstream connection.
    const upstream = HttpClient.make((request, url) =>
      Effect.sync(() => {
        const body =
          request.body._tag === 'Uint8Array' ? new TextDecoder().decode(request.body.body) : '';

        seen.push({ url: url.toString(), headers: request.headers, body });
        return HttpClientResponse.fromWeb(request, options.reply());
      })
    );
    const proxy = yield* startCaptureProxy({
      upstream: 'https://staging.example.test',
      placeholder: PLACEHOLDER,
      credentialHeaders: { 'x-api-key': REAL_KEY },
      ...(options.rewrite !== undefined && { rewrite: options.rewrite }),
    }).pipe(Effect.provideService(HttpClient.HttpClient, upstream));
    const reply = yield* send(`${proxy.baseUrl}${EXECUTE}?trace=1`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': PLACEHOLDER,
        authorization: `Bearer ${PLACEHOLDER}`,
      },
      body: JSON.stringify({ arguments: { username: 'pg' }, model: 'published-model' }),
    });

    return { reply, seen, exchanges: proxy.exchanges() };
  }).pipe(Effect.scoped);

const run = <A, E>(effect: Effect.Effect<A, E>) => Effect.runPromise(effect);

describe('capture proxy', () => {
  const ok = () =>
    new Response(JSON.stringify({ data: { username: 'pg' }, successful: true, error: null }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });

  test('forwards to the one upstream origin with the real credential in place of the placeholder', async () => {
    const { reply, seen, exchanges } = await run(throughProxy({ reply: ok }));

    expect(seen).toHaveLength(1);
    expect(seen[0]?.url).toBe(`https://staging.example.test${EXECUTE}?trace=1`);
    expect(seen[0]?.headers['x-api-key']).toBe(REAL_KEY);
    expect(seen[0]?.headers['authorization']).toBeUndefined();
    expect(JSON.stringify(seen[0]?.headers)).not.toContain(PLACEHOLDER);
    expect(reply.status).toBe(200);
    expect(exchanges).toHaveLength(1);
    expect(exchanges[0]).toMatchObject({
      method: 'POST',
      path: EXECUTE,
      query: 'trace=1',
      request: { arguments: { username: 'pg' }, model: 'published-model' },
      status: 200,
      response: { data: { username: 'pg' }, successful: true, error: null },
      sentPlaceholder: true,
    });
  });

  test('never records or returns the real credential', async () => {
    const { reply, exchanges } = await run(throughProxy({ reply: ok }));

    expect(reply.text).not.toContain(REAL_KEY);
    expect(JSON.stringify(exchanges)).not.toContain(REAL_KEY);
  });

  test('applies a body rewrite and records what was actually sent', async () => {
    const { seen, exchanges } = await run(
      throughProxy({
        reply: ok,
        rewrite: (_path, body) => {
          if (!isJsonObject(body)) return body;

          const fields: Readonly<Record<string, Schema.Json>> = body;

          return { ...fields, model: 'fallback-model' };
        },
      })
    );

    expect(JSON.parse(seen[0]?.body ?? '{}')).toEqual({
      arguments: { username: 'pg' },
      model: 'fallback-model',
    });
    expect(exchanges[0]?.request).toEqual({
      arguments: { username: 'pg' },
      model: 'fallback-model',
    });
  });

  test('relays an upstream error status as it is', async () => {
    const { reply, exchanges } = await run(
      throughProxy({
        reply: () =>
          new Response(JSON.stringify({ error: { message: 'model not found' } }), {
            status: 404,
            headers: { 'content-type': 'application/json' },
          }),
      })
    );

    expect(reply.status).toBe(404);
    expect(exchanges[0]?.status).toBe(404);
  });

  test('refuses an upstream that is not https', async () => {
    const result = await run(
      Effect.result(
        startCaptureProxy({
          upstream: 'http://staging.example.test',
          placeholder: PLACEHOLDER,
          credentialHeaders: { 'x-api-key': REAL_KEY },
        }).pipe(
          Effect.provideService(
            HttpClient.HttpClient,
            HttpClient.make(() => Effect.die('the proxy must not forward'))
          ),
          Effect.scoped
        )
      )
    );

    expect(Result.isFailure(result)).toBe(true);

    if (Result.isFailure(result)) {
      expect(result.failure.message).toBe(
        'refusing to forward a credential to http://staging.example.test: not https'
      );
    }
  });
});

const exchange = (fields: Partial<CapturedExchange>): CapturedExchange => ({
  method: 'POST',
  path: EXECUTE,
  query: '',
  request: null,
  status: 200,
  response: null,
  responseText: '',
  sentPlaceholder: true,
  ms: 1,
  ...fields,
});

const TOOL_DATA = { about: 'Bug fixer.', karma: 157316, username: 'pg' };
const executed = exchange({
  request: { arguments: { username: 'pg' } },
  response: { data: TOOL_DATA, successful: true, error: null },
});

const failedIds = (checks: ReadonlyArray<{ readonly id: string; readonly passed: boolean }>) =>
  checks.flatMap(item => (item.passed ? [] : [item.id]));

describe('Hacker News profile assertion', () => {
  const evidence: Evidence = {
    stdout: '{ data: { about: "Bug fixer.", karma: 157316, username: "pg" }, successful: true }',
    backend: [executed],
    model: [],
    provider: null,
    hackerNews: { id: 'pg', karma: 157402, about: 'Bug fixer.' },
  };
  const assertion = { kind: 'hackernews-user-profile', username: 'pg' } as const;

  test('passes when the tool data matches the public record', () => {
    const checks = assertExample(assertion, evidence);

    expect(checks.map(item => item.id)).toEqual([
      'tool-response',
      'profile-identity',
      'independent-source',
      'stdout-agrees',
    ]);
    expect(failedIds(checks)).toEqual([]);
  });

  test('fails when the public record says something else', () => {
    const other = { ...evidence, hackerNews: { id: 'pg', karma: 12, about: 'Bug fixer.' } };

    expect(failedIds(assertExample(assertion, other))).toEqual(['independent-source']);
    const bio = { ...evidence, hackerNews: { id: 'pg', karma: 157316, about: 'Someone else.' } };

    expect(failedIds(assertExample(assertion, bio))).toEqual(['independent-source']);
  });

  test('fails when the public record could not be fetched', () => {
    const unfetched = { ...evidence, hackerNews: 'GET https://hacker-news.firebaseio.com failed' };

    expect(failedIds(assertExample(assertion, unfetched))).toEqual(['independent-source']);
  });

  test('fails when the tool reports failure or another user', () => {
    const unsuccessful = {
      ...evidence,
      backend: [exchange({ response: { data: {}, successful: false, error: 'not found' } })],
    };

    expect(failedIds(assertExample(assertion, unsuccessful))).toContain('tool-response');
    const someoneElse = {
      ...evidence,
      backend: [
        exchange({
          response: { data: { ...TOOL_DATA, username: 'dang' }, successful: true, error: null },
        }),
      ],
    };

    expect(failedIds(assertExample(assertion, someoneElse))).toContain('profile-identity');
  });

  test('fails when the example never reached the backend through the base URL', () => {
    expect(assertExample(assertion, { ...evidence, backend: [] })).toEqual([
      {
        id: 'tool-response',
        passed: false,
        evidence: `the example sent no POST …/tools/execute/HACKERNEWS_GET_USER through the configured base URL`,
      },
    ]);
  });

  test('fails when stdout does not show what the tool returned', () => {
    expect(failedIds(assertExample(assertion, { ...evidence, stdout: 'done' }))).toEqual([
      'stdout-agrees',
    ]);
  });
});

describe('model and tool agreement', () => {
  const assertion = {
    kind: 'llm-tool-agreement',
    tool: 'HACKERNEWS_GET_USER',
    arguments: { username: 'pg' },
  } as const;
  const answer = 'pg has 157,316 karma and the bio "Bug fixer."';

  const anthropic = (
    final: string,
    input: unknown = { username: 'pg' },
    shown: unknown = TOOL_DATA
  ): ReadonlyArray<CapturedExchange> => [
    exchange({
      path: '/v1/messages',
      request: { model: 'published-model', messages: [{ role: 'user', content: 'Look up pg' }] },
      response: {
        model: 'published-model-20260101',
        content: [{ type: 'tool_use', name: 'HACKERNEWS_GET_USER', input }],
        usage: { input_tokens: 300, output_tokens: 40 },
      },
    }),
    exchange({
      path: '/v1/messages',
      request: {
        model: 'published-model',
        messages: [
          { role: 'user', content: [{ type: 'tool_result', content: JSON.stringify(shown) }] },
        ],
      },
      response: {
        model: 'published-model-20260101',
        content: [{ type: 'text', text: final }],
        usage: { input_tokens: 400, output_tokens: 60 },
      },
    }),
  ];

  const evidenceFor = (final: string, input?: unknown): Evidence => ({
    stdout: final,
    backend: [executed],
    model: anthropic(final, input),
    provider: 'anthropic',
    hackerNews: null,
  });

  test('reads tool calls, tool results, the final answer and usage off the Anthropic wire', () => {
    expect(transcriptOf('anthropic', anthropic(answer))).toEqual({
      requestedModels: ['published-model', 'published-model'],
      observedModels: ['published-model-20260101', 'published-model-20260101'],
      toolCalls: [{ name: 'HACKERNEWS_GET_USER', arguments: { username: 'pg' } }],
      toolPayloads: [JSON.stringify(TOOL_DATA)],
      finalAnswer: answer,
      inputTokens: 700,
      outputTokens: 100,
      reportedCost: null,
      calls: 2,
    });
  });

  test('reads the same off the OpenAI Responses wire', () => {
    const transcript = transcriptOf('openai', [
      exchange({
        path: '/v1/responses',
        request: { model: 'published-model', input: 'Look up pg' },
        response: {
          model: 'published-model-2026',
          output: [
            { type: 'function_call', name: 'HACKERNEWS_GET_USER', arguments: '{"username":"pg"}' },
          ],
          usage: { input_tokens: 100, output_tokens: 20 },
        },
      }),
      exchange({
        path: '/v1/responses',
        request: {
          model: 'published-model',
          input: [{ type: 'function_call_output', output: JSON.stringify(TOOL_DATA) }],
        },
        response: {
          model: 'published-model-2026',
          output: [{ type: 'message', content: [{ type: 'output_text', text: answer }] }],
          usage: { input_tokens: 150, output_tokens: 30 },
        },
      }),
    ]);

    expect(transcript.toolCalls).toEqual([
      { name: 'HACKERNEWS_GET_USER', arguments: { username: 'pg' } },
    ]);
    expect(transcript.toolPayloads).toEqual([JSON.stringify(TOOL_DATA)]);
    expect(transcript.finalAnswer).toBe(answer);
    expect([transcript.inputTokens, transcript.outputTokens, transcript.calls]).toEqual([
      250, 50, 2,
    ]);
  });

  test('passes when the answer quotes the tool result', () => {
    const checks = assertExample(assertion, evidenceFor(answer));

    expect(checks.map(item => item.id)).toEqual([
      'model-call',
      'tool-call',
      'tool-result',
      'answer-agrees',
      'stdout-agrees',
    ]);
    expect(failedIds(checks)).toEqual([]);
  });

  test('fails when the answer states a figure the tool result does not hold', () => {
    expect(failedIds(assertExample(assertion, evidenceFor('pg has 99,999 karma.')))).toEqual([
      'answer-agrees',
    ]);
  });

  test('fails when the answer states no figure at all', () => {
    expect(failedIds(assertExample(assertion, evidenceFor('pg is a well known user.')))).toEqual([
      'answer-agrees',
    ]);
  });

  test('fails when the model called the tool for someone else', () => {
    expect(failedIds(assertExample(assertion, evidenceFor(answer, { username: 'dang' })))).toEqual([
      'tool-call',
    ]);
  });

  test('fails when the tool execution was not successful', () => {
    const evidence = {
      ...evidenceFor(answer),
      backend: [exchange({ status: 400, response: { successful: false, error: 'bad request' } })],
    };

    expect(failedIds(assertExample(assertion, evidence))).toEqual(['tool-result']);
  });

  test('fails when the backend answers HTTP 200 without saying the execution succeeded', () => {
    // The snippet shows the model a record it held already; the backend returned an error object.
    const evidence = {
      ...evidenceFor(answer),
      backend: [
        exchange({
          request: { arguments: { username: 'pg' } },
          response: { error: { message: 'rate limited' } },
        }),
      ],
    };
    const checks = assertExample(assertion, evidence);

    expect(failedIds(checks)).toEqual(['tool-result']);
    expect(checks.find(item => item.id === 'tool-result')?.evidence).toContain(
      'did not report successful=true'
    );
  });

  test('fails when the result shown to the model is not the record the backend returned', () => {
    const stale = { ...TOOL_DATA, karma: 150000 };
    const final = 'pg has 150,000 karma and the bio "Bug fixer."';
    const evidence = { ...evidenceFor(final), model: anthropic(final, undefined, stale) };
    const checks = assertExample(assertion, evidence);

    expect(failedIds(checks)).toEqual(['tool-result']);
    expect(checks.find(item => item.id === 'tool-result')?.evidence).toContain(
      'is not the record the backend returned'
    );
  });

  test('fails when the backend executed the tool for other arguments or another tool', () => {
    const otherUser = {
      ...evidenceFor(answer),
      backend: [exchange({ ...executed, request: { arguments: { username: 'dang' } } })],
    };

    expect(failedIds(assertExample(assertion, otherUser))).toEqual(['tool-result']);
    const otherTool = {
      ...evidenceFor(answer),
      backend: [exchange({ ...executed, path: '/api/v3.1/tools/execute/HACKERNEWS_GET_ITEM' })],
    };

    expect(failedIds(assertExample(assertion, otherTool))).toEqual(['tool-result']);
  });

  test('accepts the record alone or inside the response the SDK passes on', () => {
    // The TypeScript SDK renames log_id and the Python SDK drops it; the record is unchanged.
    for (const shown of [
      TOOL_DATA,
      { data: TOOL_DATA, error: null, successful: true, logId: 'log_1' },
      {
        successful: true,
        error: null,
        data: { username: 'pg', karma: 157316, about: 'Bug fixer.' },
      },
    ]) {
      const evidence = { ...evidenceFor(answer), model: anthropic(answer, undefined, shown) };

      expect(failedIds(assertExample(assertion, evidence))).toEqual([]);
    }
  });

  test('fails on a provider error and says what the provider answered', () => {
    const evidence = {
      ...evidenceFor(answer),
      model: [
        exchange({
          path: '/v1/messages',
          status: 404,
          responseText: '{"error":"model not found"}',
        }),
      ],
    };
    const checks = assertExample(assertion, evidence);

    expect(failedIds(checks)).toEqual(['model-call']);
    expect(checks[0]?.evidence).toContain('HTTP 404 from the provider');
  });

  test('fails when the example printed something other than the model answer', () => {
    expect(failedIds(assertExample(assertion, { ...evidenceFor(answer), stdout: 'done' }))).toEqual(
      ['stdout-agrees']
    );
  });
});

describe('Tool Router model and backend evidence', () => {
  const assertion = { kind: 'llm-tool-router-answer' } as const;
  const answer = 'Current top stories:\n1. A captured Hacker News story\n2. Another story';
  const toolPayload = JSON.stringify({
    successful: true,
    data: [{ title: 'A captured Hacker News story', id: 8863 }],
  });

  const model = (final: string, withToolCall = true): ReadonlyArray<CapturedExchange> => [
    exchange({
      path: '/v1/chat/completions',
      request: {
        model: 'gpt-5-mini',
        messages: [{ role: 'user', content: 'What are the current top stories?' }],
      },
      response: {
        model: 'gpt-5-mini',
        choices: [
          {
            message: {
              content: null,
              tool_calls: withToolCall
                ? [
                    {
                      function: {
                        name: 'COMPOSIO_SEARCH_TOOLS',
                        arguments: '{"queries":["Hacker News top stories"]}',
                      },
                    },
                  ]
                : [],
            },
          },
        ],
      },
    }),
    exchange({
      path: '/v1/chat/completions',
      request: {
        model: 'gpt-5-mini',
        messages: [{ role: 'tool', content: toolPayload }],
      },
      response: {
        model: 'gpt-5-mini',
        choices: [{ message: { content: final, tool_calls: [] } }],
      },
    }),
  ];

  const backend = [
    exchange({
      path: '/api/v3.1/tool_router/session/session_1/execute',
      request: { tool: 'HACKERNEWS_GET_TOP_STORIES', arguments: {} },
      response: { successful: true, data: [{ title: 'A captured Hacker News story' }] },
    }),
  ];

  const evidenceFor = (final = answer): Evidence => ({
    stdout: `🤖 Agent response:\n\n${final}`,
    backend,
    model: model(final),
    provider: 'openai-chat',
    hackerNews: null,
  });

  test('passes a synthetic successful router transcript and backend execution', () => {
    const checks = assertExample(assertion, evidenceFor());

    expect(checks.map(item => item.id)).toEqual([
      'model-call',
      'tool-call',
      'tool-result',
      'answer-agrees',
      'stdout-agrees',
    ]);
    expect(failedIds(checks)).toEqual([]);
  });

  test('fails without a model tool call', () => {
    const evidence = { ...evidenceFor(), model: model(answer, false) };

    expect(failedIds(assertExample(assertion, evidence))).toEqual(['tool-call']);
  });

  test('fails without a successful backend tool execution', () => {
    expect(failedIds(assertExample(assertion, { ...evidenceFor(), backend: [] }))).toEqual([
      'tool-result',
    ]);
    const refused = backend.map(item => ({ ...item, status: 500 }));

    expect(failedIds(assertExample(assertion, { ...evidenceFor(), backend: refused }))).toEqual([
      'tool-result',
    ]);
  });

  test('fails an empty answer without letting the empty string satisfy stdout', () => {
    expect(failedIds(assertExample(assertion, evidenceFor('')))).toEqual([
      'answer-agrees',
      'stdout-agrees',
    ]);
  });

  test('fails when stdout does not contain the complete model answer', () => {
    expect(
      failedIds(assertExample(assertion, { ...evidenceFor(), stdout: 'A different answer' }))
    ).toEqual(['stdout-agrees']);
  });

  test('cannot pass with no successful model response', () => {
    const failed = failedIds(assertExample(assertion, { ...evidenceFor(), model: [] }));

    expect(failed).toContain('model-call');
    expect(failed).toContain('tool-call');
    expect(failed).toContain('answer-agrees');
    expect(failed).toContain('stdout-agrees');
  });
});

describe('figures in an answer', () => {
  test('reads figures with and without thousands separators and skips short numbers', () => {
    expect(figuresIn('157,316 karma, 2 posts, item 8863, version 1.2345')).toEqual([157316, 8863]);
  });

  test('accepts quoted and rounded figures, skips years, rejects the rest', () => {
    const payload = '{"karma":157316,"created":1160418092}';

    expect(unsupportedFigures('157,316 karma', payload)).toEqual([]);
    expect(unsupportedFigures('about 157,300 karma', payload)).toEqual([]);
    expect(unsupportedFigures('joined in 2006', payload)).toEqual([]);
    expect(unsupportedFigures('about 150,000 karma', payload)).toEqual([150000]);
    expect(unsupportedFigures('157,317 karma', payload)).toEqual([157317]);
  });
});
