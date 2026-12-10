/**
 * The CLI hosts stream. This proves AIMock 1.49.0 serves a tool call over SSE on the wire
 * each host speaks, by sending the raw streaming request and reading the events back:
 * Anthropic Messages (claude), OpenAI Responses (codex), Chat Completions through the
 * OpenRouter base (pi), and Gemini streamGenerateContent (agy).
 */
import { describe, expect, test } from 'bun:test';
import { Effect, Layer } from 'effect';
import { FetchHttpClient, HttpClient, HttpClientRequest } from 'effect/http';
import { type AimockReplay, startReplay } from '../src/llm/aimock';
import {
  fixturesDir,
  lookupTool,
  modelOf,
  parseSse,
  platform,
  type SseEvent,
} from './fixtures/model/support';

const PROMPT = 'What is the top story on Hacker News?';

interface Streamed {
  readonly status: number;
  readonly contentType: string;
  readonly events: ReadonlyArray<SseEvent>;
  /** True when the stream ended with the Chat Completions terminator. */
  readonly done: boolean;
}

const stream = (
  build: (replay: AimockReplay) => {
    readonly url: string;
    readonly headers: Record<string, string>;
    readonly body: unknown;
  }
): Promise<Streamed> =>
  Effect.runPromise(
    Effect.gen(function* () {
      const replay = yield* startReplay({ fixturesDir: fixturesDir('streaming') });
      const client = yield* HttpClient.HttpClient;
      const request = build(replay);
      const response = yield* client.execute(
        HttpClientRequest.post(request.url).pipe(
          HttpClientRequest.setHeaders(request.headers),
          HttpClientRequest.bodyJsonUnsafe(request.body)
        )
      );
      const text = yield* response.text;

      return {
        status: response.status,
        contentType: response.headers['content-type'] ?? '',
        ...parseSse(text),
      };
    }).pipe(Effect.scoped, Effect.provide(Layer.mergeAll(platform, FetchHttpClient.layer)))
  );

const schema = lookupTool.inputSchema;

describe('AIMock serves a streamed tool call', () => {
  test('Anthropic Messages SSE (claude)', async () => {
    const streamed = await stream(replay => ({
      url: `${replay.providerBaseUrl('anthropic')}/v1/messages`,
      headers: { 'x-api-key': 'unused', 'anthropic-version': '2023-06-01' },
      body: {
        model: modelOf('anthropic').catalogId,
        max_tokens: 256,
        stream: true,
        tools: [
          { name: lookupTool.name, description: lookupTool.description, input_schema: schema },
        ],
        messages: [{ role: 'user', content: PROMPT }],
      },
    }));

    expect(streamed.status).toBe(200);
    expect(streamed.contentType).toContain('text/event-stream');
    const types = streamed.events.map(event => event.data.type);

    expect(types[0]).toBe('message_start');
    expect(types.at(-1)).toBe('message_stop');
    // Every frame names its event, as the SDKs that parse this stream require.
    expect(streamed.events.every(event => event.event === event.data.type)).toBe(true);

    const start = streamed.events.find(
      event =>
        event.data.type === 'content_block_start' && event.data.content_block.type === 'tool_use'
    );

    expect(start?.data.content_block).toMatchObject({ id: 'call_stream_01', name: 'lookup_story' });
    const input = streamed.events
      .filter(
        event =>
          event.data.type === 'content_block_delta' && event.data.delta.type === 'input_json_delta'
      )
      .map(event => event.data.delta.partial_json)
      .join('');

    expect(JSON.parse(input)).toEqual({ rank: 1 });
    const delta = streamed.events.find(event => event.data.type === 'message_delta');

    expect(delta?.data.delta.stop_reason).toBe('tool_use');
  });

  test('OpenAI Responses SSE (codex)', async () => {
    const streamed = await stream(replay => ({
      url: `${replay.providerBaseUrl('openai')}/v1/responses`,
      headers: { authorization: 'Bearer unused' },
      body: {
        model: modelOf('openai').catalogId,
        stream: true,
        tools: [
          {
            type: 'function',
            name: lookupTool.name,
            description: lookupTool.description,
            parameters: schema,
          },
        ],
        input: [{ role: 'user', content: PROMPT }],
      },
    }));

    expect(streamed.status).toBe(200);
    expect(streamed.contentType).toContain('text/event-stream');
    const types = streamed.events.map(event => event.data.type);

    expect(types[0]).toBe('response.created');
    expect(types.at(-1)).toBe('response.completed');
    expect(streamed.events.every(event => event.event === event.data.type)).toBe(true);

    const added = streamed.events.find(
      event =>
        event.data.type === 'response.output_item.added' && event.data.item.type === 'function_call'
    );

    expect(added?.data.item).toMatchObject({ call_id: 'call_stream_01', name: 'lookup_story' });
    const args = streamed.events
      .filter(event => event.data.type === 'response.function_call_arguments.delta')
      .map(event => event.data.delta)
      .join('');

    expect(JSON.parse(args)).toEqual({ rank: 1 });
    const completed = streamed.events.at(-1)?.data.response;

    expect(completed.output.some((item: { type: string }) => item.type === 'function_call')).toBe(
      true
    );
  });

  test('Chat Completions SSE through the OpenRouter base (pi)', async () => {
    const streamed = await stream(replay => ({
      url: `${replay.providerBaseUrl('openrouter')}/v1/chat/completions`,
      headers: { authorization: 'Bearer unused' },
      body: {
        model: modelOf('openrouter').catalogId,
        stream: true,
        stream_options: { include_usage: true },
        tools: [
          {
            type: 'function',
            function: {
              name: lookupTool.name,
              description: lookupTool.description,
              parameters: schema,
            },
          },
        ],
        messages: [{ role: 'user', content: PROMPT }],
      },
    }));

    expect(streamed.status).toBe(200);
    expect(streamed.contentType).toContain('text/event-stream');
    expect(streamed.done).toBe(true);

    const deltas = streamed.events.flatMap(
      event => event.data.choices?.[0]?.delta?.tool_calls ?? []
    );

    expect(deltas.find((delta: { id?: string }) => delta.id !== undefined)).toMatchObject({
      id: 'call_stream_01',
      function: { name: 'lookup_story' },
    });
    const args = deltas
      .map((delta: { function?: { arguments?: string } }) => delta.function?.arguments ?? '')
      .join('');

    expect(JSON.parse(args)).toEqual({ rank: 1 });
    const finish = streamed.events
      .map(event => event.data.choices?.[0]?.finish_reason)
      .filter(reason => reason !== null && reason !== undefined);

    expect(finish).toEqual(['tool_calls']);
  });

  test('Gemini streamGenerateContent SSE (agy)', async () => {
    const streamed = await stream(replay => ({
      url: `${replay.providerBaseUrl('gemini')}/v1beta/models/${modelOf('gemini').catalogId}:streamGenerateContent?alt=sse`,
      headers: { 'x-goog-api-key': 'unused' },
      body: {
        contents: [{ role: 'user', parts: [{ text: PROMPT }] }],
        tools: [
          {
            functionDeclarations: [
              { name: lookupTool.name, description: lookupTool.description, parameters: schema },
            ],
          },
        ],
      },
    }));

    expect(streamed.status).toBe(200);
    expect(streamed.contentType).toContain('text/event-stream');

    const parts = streamed.events.flatMap(
      event => event.data.candidates?.[0]?.content?.parts ?? []
    );
    const call = parts.find((part: { functionCall?: unknown }) => part.functionCall !== undefined);

    expect(call.functionCall).toMatchObject({ name: 'lookup_story', args: { rank: 1 } });
    const finish = streamed.events
      .map(event => event.data.candidates?.[0]?.finishReason)
      .filter(reason => reason !== undefined);

    expect(finish.length).toBeGreaterThan(0);
  });
});
