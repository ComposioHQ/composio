/**
 * Each wire adapter, driven through two user turns and one tool call against AIMock
 * replaying hand-authored fixtures. No key, no network beyond the loopback mock.
 */
import { describe, expect, test } from 'bun:test';
import { Effect } from 'effect';
import type { Provider } from '../src/config';
import type { ModelTurn } from '../src/domain';
import { type ReplayReport, startReplay } from '../src/llm/aimock';
import { ModelClient, type ModelError } from '../src/services';
import {
  fixturesDir,
  lookupTool,
  modelClient,
  modelOf,
  platform,
  type Sent,
} from './fixtures/model/support';

const FIRST = 'What is the top story on Hacker News?';
const SECOND = 'Now give me only the author.';
const STORY = JSON.stringify({ rank: 1, title: 'Show HN: First', by: 'pg' });

interface Played {
  readonly first: ModelTurn;
  readonly afterTool: ModelTurn;
  readonly second: ModelTurn;
  readonly miss: ModelError;
  readonly report: ReplayReport;
  readonly sent: ReadonlyArray<Sent>;
}

/** Plays the whole scripted conversation, then one request the fixtures do not hold. */
const play = (
  provider: Provider,
  fixtures: string,
  system: string | null = null
): Promise<Played> => {
  const sent: Array<Sent> = [];
  return Effect.runPromise(
    Effect.gen(function* () {
      const replay = yield* startReplay({ fixturesDir: fixturesDir(fixtures) });
      return yield* Effect.gen(function* () {
        const client = yield* ModelClient;
        const conversation = yield* client.open({
          model: modelOf(provider),
          system,
          tools: [lookupTool],
          maxOutputTokens: 256,
        });
        const first = yield* conversation.user(FIRST);
        const afterTool = yield* conversation.toolResults(
          first.toolCalls.map(call => ({
            callId: call.id,
            name: call.name,
            content: STORY,
            isError: false,
          }))
        );
        const second = yield* conversation.user(SECOND);
        const miss = yield* conversation.user('Something no fixture answers.').pipe(Effect.flip);
        return { first, afterTool, second, miss, report: yield* replay.report, sent };
      }).pipe(Effect.provide(modelClient({ ...replay, mode: 'replay' }, sent)));
    }).pipe(Effect.scoped, Effect.provide(platform))
  );
};

const expectScript = (played: Played) => {
  expect(played.first.stop).toBe('tool_use');
  expect(played.first.toolCalls).toHaveLength(1);
  expect(played.first.toolCalls[0]?.name).toBe('lookup_story');
  expect(played.first.toolCalls[0]?.arguments).toEqual({ rank: 1 });
  expect(played.afterTool.text).toBe('The top story is "Show HN: First" by pg.');
  expect(played.afterTool.stop).toBe('end');
  // Served by the fixture at turnIndex 2: the second user message is a later turn, not a
  // restart, and strict turn matching would have refused it anywhere else.
  expect(played.second.text).toBe('pg');
  expect(played.report.served).toEqual([0, 1, 2].map(index => `turns.json#${index}`));
  // The fourth request reached AIMock and nothing answered it.
  expect(played.sent).toHaveLength(4);
  expect(played.miss.kind).toBe('no-fixture-match');
  expect(played.miss.status).toBe(503);
  expect(played.report.unmatched).toHaveLength(1);
  expect(played.report.unused).toEqual(['turns.json#3']);
};

describe('anthropic-messages', () => {
  test('two user turns and a tool call replay, the miss and the unused fixture are reported', async () => {
    const played = await play('anthropic', 'anthropic-messages', 'Answer briefly.');
    expectScript(played);
    expect(played.first.text).toBe('Let me check.');
    expect(played.first.observedModelId).toBe(modelOf('anthropic').catalogId ?? '');
    expect(played.first.usage).toEqual({ inputTokens: 386, outputTokens: 48 });

    const [opening, toolRound] = played.sent;
    expect(new URL(opening?.url ?? '').pathname).toBe('/v1/messages');
    expect(opening?.headers['anthropic-version']).toBe('2023-06-01');
    expect(opening?.headers['x-api-key']).toBeDefined();
    expect(opening?.body.system).toBe('Answer briefly.');
    expect(opening?.body.tools[0].name).toBe('lookup_story');
    expect(opening?.body.tools[0].input_schema.type).toBe('object');

    // The ID the model issued is the ID the result is attached to.
    const result = toolRound?.body.messages.at(-1).content[0];
    expect(result.type).toBe('tool_result');
    expect(result.tool_use_id).toBe(played.first.toolCalls[0]?.id);
    expect(result.tool_use_id).toBe('toolu_first_task_01');
    // The assistant turn goes back block for block, thinking signature included.
    const echoed = toolRound?.body.messages.at(-2);
    expect(echoed.role).toBe('assistant');
    expect(echoed.content.map((block: { type: string }) => block.type)).toEqual([
      'thinking',
      'text',
      'tool_use',
    ]);
    expect(echoed.content[0].signature).toBe('aimock-placeholder-signature');
  });
});

describe('openai-responses', () => {
  test('output items are echoed as input and the result carries the call_id', async () => {
    const played = await play('openai', 'openai-responses', 'Answer briefly.');
    expectScript(played);
    expect(played.first.usage).toEqual({ inputTokens: 68, outputTokens: 19 });
    expect(played.first.toolCalls[0]?.id).toBe('call_first_task_01');

    const [opening, toolRound] = played.sent;
    expect(new URL(opening?.url ?? '').pathname).toBe('/v1/responses');
    expect(opening?.headers.authorization).toStartWith('Bearer ');
    expect(opening?.body.instructions).toBe('Answer briefly.');
    expect(opening?.body.store).toBe(false);
    expect(opening?.body.tools[0]).toMatchObject({
      type: 'function',
      name: 'lookup_story',
      strict: false,
    });

    const input = toolRound?.body.input;
    expect(input.map((item: { type?: string; role?: string }) => item.type ?? item.role)).toEqual([
      'user',
      'reasoning',
      'function_call',
      'function_call_output',
    ]);
    // Native items return untouched: the reasoning item keeps its ID and encrypted content.
    expect(input[1]).toEqual({
      type: 'reasoning',
      id: 'rs_first_task_01',
      summary: [],
      encrypted_content: 'ENCRYPTED-REASONING-01',
    });
    expect(input[2].id).toBe('fc_first_task_01');
    expect(input[3]).toEqual({
      type: 'function_call_output',
      call_id: played.first.toolCalls[0]?.id,
      output: STORY,
    });
  });
});

describe('gemini-generate-content', () => {
  test('an ID-less call gets a stable ID and the thought signature is echoed unchanged', async () => {
    const played = await play('gemini', 'gemini-generate-content', 'Answer briefly.');
    expectScript(played);
    expect(played.first.toolCalls[0]?.id).toBe('gemini-0-0-lookup_story');
    expect(played.first.observedModelId).toBe('gemini-4-neon');
    // Thinking tokens count as output.
    expect(played.first.usage).toEqual({ inputTokens: 100, outputTokens: 30 });

    const [opening, toolRound] = played.sent;
    const model = modelOf('gemini').catalogId ?? '';
    expect(new URL(opening?.url ?? '').pathname).toBe(`/v1beta/models/${model}:generateContent`);
    expect(opening?.headers['x-goog-api-key']).toBeDefined();
    expect(opening?.body.systemInstruction).toEqual({ parts: [{ text: 'Answer briefly.' }] });
    expect(opening?.body.tools[0].functionDeclarations[0].name).toBe('lookup_story');

    const contents = toolRound?.body.contents;
    expect(contents).toHaveLength(3);
    expect(contents[1]).toEqual({
      role: 'model',
      parts: [
        {
          functionCall: { name: 'lookup_story', args: { rank: 1 } },
          thoughtSignature: 'THOUGHT-SIGNATURE-01',
        },
      ],
    });
    // No ID exists on the wire, so the result is mapped back by name, in call order.
    expect(contents[2]).toEqual({
      role: 'user',
      parts: [
        {
          functionResponse: {
            name: 'lookup_story',
            response: { rank: 1, title: 'Show HN: First', by: 'pg' },
          },
        },
      ],
    });
  });

  test("a call that carries the provider's ID is answered with that ID", async () => {
    const sent: Array<Sent> = [];
    const first = await Effect.runPromise(
      Effect.gen(function* () {
        const replay = yield* startReplay({ fixturesDir: fixturesDir('gemini-native-id') });
        return yield* Effect.gen(function* () {
          const client = yield* ModelClient;
          const conversation = yield* client.open({
            model: modelOf('gemini'),
            system: null,
            tools: [lookupTool],
            maxOutputTokens: 256,
          });
          const turn = yield* conversation.user(FIRST);
          yield* conversation.toolResults(
            turn.toolCalls.map(call => ({
              callId: call.id,
              name: call.name,
              content: 'not json',
              isError: true,
            }))
          );
          expect(yield* replay.report.pipe(Effect.map(report => report.unused))).toEqual([]);
          return turn;
        }).pipe(Effect.provide(modelClient({ ...replay, mode: 'replay' }, sent)));
      }).pipe(Effect.scoped, Effect.provide(platform))
    );
    expect(first.toolCalls[0]?.id).toBe('call_5082776043362894489');
    expect(sent[1]?.body.contents.at(-1).parts[0].functionResponse).toEqual({
      id: 'call_5082776043362894489',
      name: 'lookup_story',
      response: { error: 'not json' },
    });
  });
});

describe('openai-chat-completions', () => {
  test('the tool message carries the call ID and the reported cost is kept', async () => {
    const played = await play('openrouter', 'openai-chat-completions', 'Answer briefly.');
    expectScript(played);
    expect(played.first.usage).toEqual({
      inputTokens: 303,
      outputTokens: 40,
      reportedCost: 0.00006945,
    });
    expect(played.first.observedModelId).toBe(modelOf('openrouter').catalogId ?? '');

    const [opening, toolRound] = played.sent;
    expect(new URL(opening?.url ?? '').pathname).toBe('/api/v1/chat/completions');
    expect(opening?.headers.authorization).toStartWith('Bearer ');
    expect(opening?.body.usage).toEqual({ include: true });
    expect(opening?.body.messages[0]).toEqual({ role: 'system', content: 'Answer briefly.' });

    const messages = toolRound?.body.messages;
    expect(messages.map((message: { role: string }) => message.role)).toEqual([
      'system',
      'user',
      'assistant',
      'tool',
    ]);
    expect(messages[2].tool_calls[0].id).toBe('call_first_task_01');
    expect(messages[3]).toEqual({
      role: 'tool',
      tool_call_id: played.first.toolCalls[0]?.id,
      content: STORY,
    });
  });
});
