/**
 * Codex on the Responses wire, through the recorder: its shell commands are `custom_tool_call`
 * items, it asks for encrypted reasoning, and it stops reading a stream at
 * `response.completed`. Every request must reach the provider, every turn must be recorded
 * with its custom calls, and a turn AIMock relays without saving must fail the recording.
 */
import { afterEach, describe, expect, test } from 'bun:test';
import { Effect, FileSystem } from 'effect';
import {
  AIMOCK_PLACEHOLDER_KEY,
  replayProblems,
  startRecording,
  startReplay,
} from '../src/llm/aimock';
import { modelOf, platform, startStub, type Stub } from './fixtures/model/support';

const REAL_KEY = 'real-key-that-must-stay-in-the-recorder';
const MODEL = modelOf('openai').catalogId ?? 'gpt-test';
const PROMPT = 'List the Composio tools you can use.';
/** What AIMock's synthetic encrypted reasoning starts with: base64 of `aimock-`. */
const SYNTHETIC_REASONING = 'YWltb2Nr';

type Event = Readonly<Record<string, unknown>>;
type Item = Readonly<Record<string, unknown>>;

const frame = (event: Event): string =>
  `event: ${String(event.type)}\ndata: ${JSON.stringify(event)}\n\n`;

const completed = (id: string, output: ReadonlyArray<Item>) => ({
  type: 'response.completed',
  response: {
    id,
    object: 'response',
    model: MODEL,
    status: 'completed',
    output,
    usage: { input_tokens: 10, output_tokens: 5, total_tokens: 15 },
  },
});

/** A Codex-shaped response: reasoning, then one shell command, or the final answer. */
const codexTurn = (n: number, answer: boolean): ReadonlyArray<Event> => {
  const reasoning = {
    type: 'reasoning',
    id: `rs_real_${n}`,
    summary: [],
    encrypted_content: `gAAAA_real_${n}`,
  };
  const last = answer
    ? {
        type: 'message',
        id: `msg_real_${n}`,
        role: 'assistant',
        status: 'completed',
        content: [{ type: 'output_text', text: 'exec and nothing else.', annotations: [] }],
      }
    : {
        type: 'custom_tool_call',
        id: `ctc_real_${n}`,
        call_id: `call_real_${n}`,
        name: 'exec',
        input: `composio tools list --page ${n}`,
        status: 'completed',
      };

  return [
    {
      type: 'response.created',
      response: {
        id: `resp_${n}`,
        object: 'response',
        model: MODEL,
        status: 'in_progress',
        output: [],
      },
    },
    { type: 'response.output_item.added', output_index: 0, item: reasoning },
    { type: 'response.output_item.done', output_index: 0, item: reasoning },
    {
      type: 'response.output_item.added',
      output_index: 1,
      item: answer ? { ...last, content: [] } : { ...last, input: '' },
    },
    ...(answer
      ? [
          {
            type: 'response.output_text.delta',
            output_index: 1,
            item_id: last.id,
            content_index: 0,
            delta: 'exec and nothing else.',
          },
        ]
      : [
          {
            type: 'response.custom_tool_call_input.delta',
            output_index: 1,
            item_id: last.id,
            delta: last.input,
          },
          {
            type: 'response.custom_tool_call_input.done',
            output_index: 1,
            item_id: last.id,
            input: last.input,
          },
        ]),
    { type: 'response.output_item.done', output_index: 1, item: last },
    completed(`resp_${n}`, [reasoning, last]),
  ];
};

/**
 * An SSE body that sends `events`, then keeps the connection open for `tailMs` before it
 * ends, as OpenAI does after `response.completed`. With `pauseAfter`, it also waits that
 * long after the first event.
 */
const stream = (events: ReadonlyArray<Event>, tailMs = 0, pauseAfterFirstMs = 0): Response =>
  new Response(
    new ReadableStream<Uint8Array>({
      async start(controller) {
        const encoder = new TextEncoder();

        for (const [index, event] of events.entries()) {
          controller.enqueue(encoder.encode(frame(event)));

          if (index === 0 && pauseAfterFirstMs > 0) await Bun.sleep(pauseAfterFirstMs);
        }

        if (tailMs > 0) await Bun.sleep(tailMs);

        controller.close();
      },
    }),
    { headers: { 'content-type': 'text/event-stream' } }
  );

/**
 * Posts one Codex request and reads the stream as Codex does: up to `stopAt`, then the
 * connection is closed. Returns the output items of the response.
 */
const post = async (
  origin: string,
  input: ReadonlyArray<Item>,
  stopAt = 'response.completed'
): Promise<ReadonlyArray<Item>> => {
  const abort = new AbortController();
  const response = await fetch(`${origin}/v1/responses`, {
    method: 'POST',
    signal: abort.signal,
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${AIMOCK_PLACEHOLDER_KEY}`,
    },
    body: JSON.stringify({
      model: MODEL,
      stream: true,
      store: false,
      include: ['reasoning.encrypted_content'],
      instructions: 'You are Codex.',
      tools: [{ type: 'custom', name: 'exec', description: 'Runs a shell command.' }],
      input,
    }),
  });
  const reader = response.body?.getReader();

  if (reader === undefined) throw new Error('no body');

  const decoder = new TextDecoder();

  let text = '';

  for (;;) {
    const { value, done } = await reader.read();

    if (done) break;

    text += decoder.decode(value, { stream: true });

    if (text.includes(`"type":"${stopAt}"`)) {
      abort.abort();
      break;
    }
  }

  // SAFETY: a response.output_item.done event carries its output item as a JSON object, as
  // codexTurn builds the upstream's events and the recorder and replay relay them.
  return text
    .split('\n')
    .filter(line => line.startsWith('data:'))
    .map((line): Event => JSON.parse(line.slice('data:'.length)))
    .filter(event => event.type === 'response.output_item.done')
    .map(event => event.item as Item);
};

/** A user turn as Codex runs it: each output item echoed, each command answered. */
const codexConversation = async (origin: string): Promise<ReadonlyArray<ReadonlyArray<Item>>> => {
  const history: Array<Item> = [
    { type: 'message', role: 'user', content: [{ type: 'input_text', text: PROMPT }] },
  ];
  const served: Array<ReadonlyArray<Item>> = [];

  for (let request = 0; request < 3; request += 1) {
    const items = await post(origin, history);

    served.push(items);
    history.push(...items);

    for (const item of items) {
      if (item.type === 'custom_tool_call') {
        history.push({ type: 'custom_tool_call_output', call_id: item.call_id, output: 'exec' });
      }
    }

    if (items.some(item => item.type === 'message')) break;
  }

  return served;
};

let stub: Stub | undefined;
afterEach(async () => {
  await stub?.stop();
  stub = undefined;
});

const record = <A>(use: (origin: string) => Promise<A>) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const directory = yield* fs.makeTempDirectoryScoped({ prefix: 'first-task-codex-test-' });
    const recorder = yield* startRecording({
      fixturesDir: directory,
      providerKeys: { openai: REAL_KEY },
      upstreams: { openai: stub?.url ?? '' },
    });
    const used = yield* Effect.promise(() => use(recorder.url));

    // AIMock saves a turn once the upstream stream ends, after the client has gone.
    yield* Effect.promise(() => Bun.sleep(400));
    const finished = yield* Effect.result(recorder.finish);

    return { directory, used, finished };
  });

describe('a Codex conversation on the Responses wire', () => {
  test('reaches the provider on every request and replays with its custom tool calls', async () => {
    stub = startStub((_request, index) => stream(codexTurn(index + 1, index === 2), 200));
    const outcome = await Effect.runPromise(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const recorded = yield* record(codexConversation);

        if (recorded.finished._tag !== 'Success') throw recorded.finished.failure;

        const file = JSON.parse(yield* fs.readFileString(recorded.finished.success.file));
        const replayed = yield* Effect.scoped(
          Effect.gen(function* () {
            const replayer = yield* startReplay({ fixturesDir: recorded.directory });
            const served = yield* Effect.promise(() => codexConversation(replayer.url));

            return { served, report: yield* replayer.report };
          })
        );

        return { recorded, file, replayed };
      }).pipe(Effect.scoped, Effect.provide(platform))
    );

    // Each request went upstream with the real key, and Codex got the provider's reasoning.
    expect(stub.requests).toHaveLength(3);

    for (const request of stub.requests) {
      expect(request.headers.get('authorization')).toBe(`Bearer ${REAL_KEY}`);
    }

    const servedLive = outcome.recorded.used.flat();
    const encrypted = servedLive.flatMap(item =>
      typeof item.encrypted_content === 'string' ? [item.encrypted_content] : []
    );

    expect(encrypted).toEqual(['gAAAA_real_1', 'gAAAA_real_2', 'gAAAA_real_3']);
    expect(servedLive.find(item => item.type === 'message')).toBeDefined();

    // Three turns, keyed apart, the first two with their command.
    const fixtures: ReadonlyArray<{
      match: { turnIndex: number; hasToolResult?: boolean };
      response: { customToolCalls?: ReadonlyArray<{ name: string; input: string }> };
    }> = outcome.file.fixtures;

    expect(fixtures.map(fixture => fixture.match.turnIndex)).toEqual([0, 1, 2]);
    expect(fixtures.map(fixture => fixture.response.customToolCalls?.[0]?.input)).toEqual([
      'composio tools list --page 1',
      'composio tools list --page 2',
      undefined,
    ]);

    // Replay serves each turn once, commands included.
    expect(replayProblems(outcome.replayed.report)).toEqual([]);
    expect(outcome.replayed.report.served).toHaveLength(3);
    const replayedCalls = outcome.replayed.served
      .flat()
      .filter(item => item.type === 'custom_tool_call')
      .map(item => item.input);

    expect(replayedCalls).toEqual(['composio tools list --page 1', 'composio tools list --page 2']);
  });

  test('a turn the client stops reading at response.completed is still recorded', async () => {
    stub = startStub(() => stream(codexTurn(3, true), 250));
    const outcome = await Effect.runPromise(
      record(origin =>
        post(origin, [
          { type: 'message', role: 'user', content: [{ type: 'input_text', text: PROMPT }] },
        ])
      ).pipe(Effect.scoped, Effect.provide(platform))
    );

    expect(stub.requests).toHaveLength(1);

    if (outcome.finished._tag !== 'Success') throw outcome.finished.failure;

    expect(outcome.finished.success.turns).toHaveLength(1);
  });

  test('a turn AIMock relays without saving fails the recording', async () => {
    // The client leaves before the response is complete, so AIMock saves nothing.
    stub = startStub(() => stream(codexTurn(3, true), 0, 300));
    const outcome = await Effect.runPromise(
      record(origin =>
        post(
          origin,
          [{ type: 'message', role: 'user', content: [{ type: 'input_text', text: PROMPT }] }],
          'response.created'
        )
      ).pipe(Effect.scoped, Effect.provide(platform))
    );

    if (outcome.finished._tag !== 'Failure') throw new Error('the recording was accepted');

    expect(outcome.finished.failure.operation).toBe('finish-recording');
    expect(outcome.finished.failure.message).toBe(
      '1 of 1 model request(s) were relayed but not recorded; record again'
    );
  });

  test('a recording whose every request failed upstream is an error, not an empty recording', async () => {
    stub = startStub(
      () =>
        new Response(JSON.stringify({ error: { message: 'Rate limited', type: 'rate_limit' } }), {
          status: 429,
          headers: { 'content-type': 'application/json' },
        })
    );
    const outcome = await Effect.runPromise(
      record(origin =>
        post(origin, [
          { type: 'message', role: 'user', content: [{ type: 'input_text', text: PROMPT }] },
        ])
      ).pipe(Effect.scoped, Effect.provide(platform))
    );

    if (outcome.finished._tag !== 'Failure') throw new Error('the recording was accepted');

    expect(outcome.finished.failure.message).toBe(
      'all 1 model request(s) failed upstream: openai 429 Rate limited'
    );
  });
});
