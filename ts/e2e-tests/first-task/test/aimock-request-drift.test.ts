/**
 * A replayed request whose last messages are the recorded ones and whose earlier messages are
 * not. The turn key covers a request from its last assistant message on; the replayer also
 * has to hold what comes before to the recording, or a loop that drops history, or an adapter
 * that echoes an answer differently, replays as if nothing had changed.
 */
import { afterEach, describe, expect, test } from 'bun:test';
import { Effect, FileSystem, type Path } from 'effect';
import type { Provider } from '../src/config';
import type { JsonObject } from '../src/domain';
import { replayProblems, type ReplayReport, startRecording, startReplay } from '../src/llm/aimock';
import { ModelClient } from '../src/services';
import {
  json,
  lookupTool,
  modelClient,
  modelOf,
  platform,
  type Sent,
  startStub,
  type Stub,
  type StubRequest,
} from './fixtures/model/support';

const FIRST = 'What is the top story on Hacker News?';
const SECOND = 'Now give me only the author.';
const SYSTEM = 'Answer briefly.';
const STORY = JSON.stringify({ rank: 1, title: 'Show HN: First', by: 'pg' });
const REAL_KEY = 'real-key-that-must-stay-in-the-recorder';

/** A provider-shaped text answer on whichever wire the request came in on. */
const answer = (request: StubRequest, text: string): Response => {
  if (request.path === '/v1/messages') {
    return json({
      id: 'msg_1',
      type: 'message',
      role: 'assistant',
      model: request.body.model,
      content: [{ type: 'text', text }],
      stop_reason: 'end_turn',
      usage: { input_tokens: 40, output_tokens: 4 },
    });
  }

  if (request.path === '/v1/responses') {
    return json({
      id: 'resp_1',
      object: 'response',
      model: request.body.model,
      status: 'completed',
      output: [
        {
          type: 'message',
          id: 'msg_recorded_01',
          role: 'assistant',
          status: 'completed',
          content: [{ type: 'output_text', text, annotations: [] }],
        },
      ],
      usage: { input_tokens: 40, output_tokens: 4, total_tokens: 44 },
    });
  }

  if (request.path.startsWith('/v1beta/models/')) {
    return json({
      candidates: [
        { content: { role: 'model', parts: [{ text }] }, finishReason: 'STOP', index: 0 },
      ],
      usageMetadata: { promptTokenCount: 40, candidatesTokenCount: 4, totalTokenCount: 44 },
      modelVersion: 'gemini-4-neon',
    });
  }

  if (request.path === '/api/v1/chat/completions') {
    return json({
      id: 'gen-1',
      object: 'chat.completion',
      model: request.body.model,
      choices: [
        {
          index: 0,
          finish_reason: 'stop',
          message: { role: 'assistant', content: text, refusal: null, reasoning: null },
        },
      ],
      usage: { prompt_tokens: 40, completion_tokens: 4, total_tokens: 44 },
    });
  }

  return json({ error: { message: `no stub for ${request.path}` } }, 404);
};

/** An Anthropic tool call with text beside it, as the first answer of a tool round. */
const toolCall = (request: StubRequest): Response =>
  json({
    id: 'msg_1',
    type: 'message',
    role: 'assistant',
    model: request.body.model,
    content: [
      { type: 'text', text: 'Let me check.' },
      { type: 'tool_use', id: 'toolu_recorded_01', name: 'lookup_story', input: { rank: 1 } },
    ],
    stop_reason: 'tool_use',
    usage: { input_tokens: 40, output_tokens: 12 },
  });

/** Two user turns, no tool call. */
const twoTurns = (provider: Provider) =>
  Effect.gen(function* () {
    const client = yield* ModelClient;
    const conversation = yield* client.open({
      model: modelOf(provider),
      system: SYSTEM,
      tools: [lookupTool],
      maxOutputTokens: 256,
    });
    const first = yield* conversation.user(FIRST);
    const second = yield* conversation.user(SECOND);

    return [first.text, second.text];
  });

/** One user turn and the tool round it leads to. */
const toolRound = (provider: Provider) =>
  Effect.gen(function* () {
    const client = yield* ModelClient;
    const conversation = yield* client.open({
      model: modelOf(provider),
      system: SYSTEM,
      tools: [lookupTool],
      maxOutputTokens: 256,
    });
    const first = yield* conversation.user(FIRST);
    const second = yield* conversation.toolResults(
      first.toolCalls.map(call => ({
        callId: call.id,
        name: call.name,
        content: STORY,
        isError: false,
      }))
    );

    return [first.text, second.text];
  });

// Request bodies are wire-shaped JSON these helpers only take apart and put back.
/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * The second request as a loop that lost the opening user message would send it: the same
 * system prompt, the same assistant message and the same last user message.
 */
const withoutFirstUserMessage = (provider: Provider, body: any): JsonObject => {
  if (provider === 'anthropic') return { ...body, messages: body.messages.slice(1) };

  if (provider === 'openai') {
    const firstUser = body.input.findIndex((item: any) => item.role === 'user');

    return {
      ...body,
      input: body.input.filter((_: unknown, index: number) => index !== firstUser),
    };
  }

  if (provider === 'gemini') return { ...body, contents: body.contents.slice(1) };

  return {
    ...body,
    messages: body.messages.filter((_: unknown, index: number) => index !== 1),
  };
};

/** The second request with the first answer echoed as other text than the model gave. */
const withOtherAnswerText = (provider: Provider, body: any): JsonObject => {
  const text = 'three';

  if (provider === 'anthropic') {
    const [user, , ...rest] = body.messages;

    return {
      ...body,
      messages: [user, { role: 'assistant', content: [{ type: 'text', text }] }, ...rest],
    };
  }

  if (provider === 'openai') {
    return {
      ...body,
      input: body.input.map((item: any) =>
        item.role === 'assistant' || item.type === 'message'
          ? { ...item, content: [{ type: 'output_text', text, annotations: [] }] }
          : item
      ),
    };
  }

  if (provider === 'gemini') {
    const [user, , ...rest] = body.contents;

    return { ...body, contents: [user, { role: 'model', parts: [{ text }] }, ...rest] };
  }

  const [system, user, echoed, ...rest] = body.messages;

  return { ...body, messages: [system, user, { ...echoed, content: text }, ...rest] };
};

/** The tool round with the echoed call asking for another rank than the model did. */
const withOtherCallArguments = (body: any): JsonObject => ({
  ...body,
  messages: body.messages.map((message: any) =>
    message.role === 'assistant'
      ? {
          ...message,
          content: message.content.map((block: any) =>
            block.type === 'tool_use' ? { ...block, input: { rank: 2 } } : block
          ),
        }
      : message
  ),
});

/* eslint-enable @typescript-eslint/no-explicit-any */

let stub: Stub | undefined;
afterEach(async () => {
  await stub?.stop();
  stub = undefined;
});

interface Shot {
  readonly status: number;
  readonly text: string;
}

interface Outcome {
  /** The conversation replayed as the client sends it. */
  readonly faithful: { readonly texts: ReadonlyArray<string>; readonly report: ReplayReport };
  /** The same two requests sent again, the second one changed. */
  readonly changed: { readonly first: Shot; readonly second: Shot; readonly report: ReplayReport };
}

const post = (origin: string, sent: Sent, body: unknown): Effect.Effect<Shot> =>
  Effect.promise(() => {
    const url = new URL(sent.url);

    return fetch(`${origin}${url.pathname}${url.search}`, {
      method: 'POST',
      headers: sent.headers,
      body: JSON.stringify(body),
    }).then(async response => ({ status: response.status, text: await response.text() }));
  });

/**
 * Records `conversation` from `respond`, replays it faithfully, then replays it once more with
 * the second request passed through `change`.
 */
const play = (
  provider: Provider,
  respond: (request: StubRequest, index: number) => Response,
  conversation: (provider: Provider) => Effect.Effect<ReadonlyArray<string>, unknown, ModelClient>,
  change: (body: unknown) => JsonObject
): Promise<Outcome> => {
  const started = startStub(respond);

  stub = started;

  const replayed = <A>(
    directory: string,
    use: (origin: string) => Effect.Effect<A, unknown, ModelClient>,
    sent: Array<Sent> = []
  ): Effect.Effect<
    { readonly value: A; readonly report: ReplayReport },
    unknown,
    FileSystem.FileSystem | Path.Path
  > =>
    Effect.scoped(
      Effect.gen(function* () {
        const replayer = yield* startReplay({ fixturesDir: directory });
        const value = yield* use(replayer.url).pipe(Effect.provide(modelClient(replayer, sent)));

        return { value, report: yield* replayer.report };
      })
    );

  return Effect.runPromise(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const directory = yield* fs.makeTempDirectoryScoped({ prefix: 'first-task-drift-test-' });

      yield* Effect.scoped(
        Effect.gen(function* () {
          const recorder = yield* startRecording({
            fixturesDir: directory,
            providerKeys: { [provider]: REAL_KEY },
            upstreams: { [provider]: started.url },
          });

          yield* conversation(provider).pipe(Effect.provide(modelClient(recorder)));
          return yield* recorder.finish;
        })
      );

      const sent: Array<Sent> = [];
      const faithful = yield* replayed(directory, () => conversation(provider), sent);
      const [opening, followUp] = sent;

      if (opening === undefined || followUp === undefined) {
        return yield* Effect.die(new Error('the faithful replay sent fewer than two requests'));
      }

      const changed = yield* replayed(directory, origin =>
        Effect.gen(function* () {
          const first = yield* post(origin, opening, opening.body);
          const second = yield* post(origin, followUp, change(followUp.body));

          return { first, second };
        })
      );

      return {
        faithful: { texts: faithful.value, report: faithful.report },
        changed: { ...changed.value, report: changed.report },
      };
    }).pipe(Effect.scoped, Effect.provide(platform))
  );
};

/** The first request replayed, the changed second one refused, and the report says which and why. */
const expectRefused = (outcome: Outcome, why: string) => {
  const [firstTurn, secondTurn] = outcome.faithful.report.served;

  expect(outcome.faithful.report.served).toHaveLength(2);
  expect(replayProblems(outcome.faithful.report)).toEqual([]);

  expect(outcome.changed.first.status).toBe(200);
  expect(outcome.changed.second.status).toBe(503);
  expect(outcome.changed.report.served).toEqual([firstTurn ?? 'no first turn']);
  expect(outcome.changed.report.unused).toEqual([secondTurn ?? 'no second turn']);
  expect(outcome.changed.report.unmatched).toHaveLength(1);
  // Its own key is the second turn's: only the earlier messages kept it from being served.
  expect(outcome.changed.report.unmatched[0]).toContain(
    `its last messages are those of ${secondTurn}`
  );
  expect(outcome.changed.report.unmatched[0]).toContain(why);
};

const twoAnswers = (request: StubRequest, index: number): Response =>
  answer(request, index === 0 ? 'one' : 'two');

const PROVIDERS: ReadonlyArray<Provider> = ['anthropic', 'openai', 'gemini', 'openrouter'];

describe('a request whose earlier messages are not the recorded ones', () => {
  for (const provider of PROVIDERS) {
    test(`${provider}: a second turn sent without the first user message is refused`, async () => {
      const outcome = await play(provider, twoAnswers, twoTurns, body =>
        withoutFirstUserMessage(provider, body)
      );

      expect(outcome.faithful.texts).toEqual(['one', 'two']);
      expectRefused(outcome, 'the messages before the answer of turn 0 are not a recorded request');
    });

    test(`${provider}: a second turn that echoes another first answer is refused`, async () => {
      const outcome = await play(provider, twoAnswers, twoTurns, body =>
        withOtherAnswerText(provider, body)
      );

      expectRefused(outcome, 'the answer echoed for turn 0 is not the one recorded as');
    });
  }

  test('a tool round that echoes other call arguments is refused', async () => {
    const outcome = await play(
      'anthropic',
      (request, index) => (index === 0 ? toolCall(request) : answer(request, 'It is "First".')),
      toolRound,
      withOtherCallArguments
    );

    expect(outcome.faithful.texts).toEqual(['Let me check.', 'It is "First".']);
    expectRefused(outcome, 'the answer echoed for turn 0 is not the one recorded as');
  });
});
