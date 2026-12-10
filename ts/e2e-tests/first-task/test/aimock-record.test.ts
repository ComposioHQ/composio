/**
 * The whole recording cycle without a key: AIMock records from a loopback stand-in for
 * each provider, `finish` keys the turns, and a strict replay serves them back. The same
 * run pins what each wire keeps and loses, which is what `replaySupport` claims, and that
 * the wire capture puts back what AIMock's own recording of a Gemini response loses.
 */
import { afterEach, describe, expect, test } from 'bun:test';
import { Effect, FileSystem, type Path, type Scope } from 'effect';
import type { Provider } from '../src/config';
import { firstTaskConfig } from '../src/config';
import type { ModelTurn } from '../src/domain';
import {
  AIMOCK_PLACEHOLDER_KEY,
  type RecordingSummary,
  replayProblems,
  type ReplayReport,
  replaySupport,
  startRecording,
  startReplay,
} from '../src/llm/aimock';
import {
  isCapturedStream,
  isCapturedWire,
  WIRE_CAPTURE_FILE,
  WIRE_CAPTURE_VERSION,
  type WireCapture,
} from '../src/llm/wire-capture';
import { ModelClient, type ModelError } from '../src/services';
import {
  json,
  lookupTool,
  modelClient,
  modelOf,
  parseSse,
  platform,
  type Sent,
  startStub,
  type Stub,
  type StubRequest,
} from './fixtures/model/support';

const PROMPT = 'What is the top story on Hacker News?';
const SYSTEM = 'Answer briefly.';
const STORY = JSON.stringify({ rank: 1, title: 'Show HN: First', by: 'pg' });
const REAL_KEY = 'real-key-that-must-stay-in-the-recorder';

/** Provider-shaped bodies: a tool call first, an answer once the request holds a result. */
const upstream = (request: StubRequest): Response => {
  const text = JSON.stringify(request.body);

  if (request.path === '/v1/messages') {
    return json(
      text.includes('tool_result')
        ? {
            id: 'msg_2',
            type: 'message',
            role: 'assistant',
            model: request.body.model,
            content: [{ type: 'text', text: 'It is "Show HN: First".' }],
            stop_reason: 'end_turn',
            usage: { input_tokens: 420, output_tokens: 12 },
          }
        : {
            id: 'msg_1',
            type: 'message',
            role: 'assistant',
            model: request.body.model,
            content: [
              { type: 'thinking', thinking: 'Look it up.', signature: 'REAL-THINKING-SIGNATURE' },
              { type: 'text', text: 'Let me check.' },
              {
                type: 'tool_use',
                id: 'toolu_recorded_01',
                name: 'lookup_story',
                input: { rank: 1 },
              },
            ],
            stop_reason: 'tool_use',
            usage: { input_tokens: 386, output_tokens: 48 },
          }
    );
  }

  if (request.path === '/v1/responses') {
    return json({
      id: 'resp_1',
      object: 'response',
      model: request.body.model,
      status: 'completed',
      output: text.includes('function_call_output')
        ? [
            {
              type: 'message',
              id: 'msg_recorded_02',
              role: 'assistant',
              status: 'completed',
              content: [{ type: 'output_text', text: 'It is "Show HN: First".', annotations: [] }],
            },
          ]
        : [
            {
              type: 'reasoning',
              id: 'rs_recorded_01',
              summary: [],
              encrypted_content: 'REAL-ENCRYPTED',
            },
            {
              type: 'function_call',
              id: 'fc_recorded_01',
              call_id: 'call_recorded_01',
              name: 'lookup_story',
              arguments: '{"rank":1}',
              status: 'completed',
            },
          ],
      usage: { input_tokens: 68, output_tokens: 19, total_tokens: 87 },
    });
  }

  if (request.path.startsWith('/v1beta/models/')) {
    return json({
      candidates: [
        {
          content: {
            role: 'model',
            parts: text.includes('functionResponse')
              ? [{ text: 'It is "Show HN: First".' }]
              : [
                  { text: 'The front page has it.', thought: true },
                  {
                    functionCall: {
                      name: 'lookup_story',
                      args: { rank: 1 },
                      id: 'call_native_gemini_01',
                    },
                    thoughtSignature: 'REAL-THOUGHT-SIGNATURE',
                  },
                ],
          },
          finishReason: 'STOP',
          index: 0,
        },
      ],
      usageMetadata: {
        promptTokenCount: 100,
        candidatesTokenCount: 23,
        thoughtsTokenCount: 7,
        totalTokenCount: 130,
      },
      modelVersion: 'gemini-4-neon',
      responseId: 'resp_native_gemini',
    });
  }

  if (request.path === '/api/v1/chat/completions') {
    const answered = request.body.messages.at(-1).role === 'tool';

    return json({
      id: 'gen-1',
      object: 'chat.completion',
      model: request.body.model,
      provider: 'Fireworks',
      choices: [
        {
          index: 0,
          finish_reason: answered ? 'stop' : 'tool_calls',
          native_finish_reason: answered ? 'stop' : 'tool_calls',
          message: answered
            ? {
                role: 'assistant',
                content: 'It is "Show HN: First".',
                refusal: null,
                reasoning: null,
              }
            : {
                role: 'assistant',
                content: null,
                refusal: null,
                reasoning: null,
                tool_calls: [
                  {
                    type: 'function',
                    index: 0,
                    id: 'call_recorded_or_01',
                    function: { name: 'lookup_story', arguments: '{"rank":1}' },
                  },
                ],
              },
        },
      ],
      usage: {
        prompt_tokens: 303,
        completion_tokens: 40,
        total_tokens: 343,
        cost: 0.00006945,
        cost_details: { upstream_inference_cost: 0.00006945 },
      },
    });
  }

  return json({ error: { message: `no stub for ${request.path}` } }, 404);
};

interface Exchange {
  readonly first: ModelTurn;
  readonly second: ModelTurn;
}

interface Script {
  readonly prompt?: string;
  readonly system?: string | null;
  readonly toolResult?: string;
}

/** One user turn, one tool round. */
const converse = (provider: Provider, script: Script = {}) =>
  Effect.gen(function* () {
    const client = yield* ModelClient;
    const conversation = yield* client.open({
      model: modelOf(provider),
      system: script.system === undefined ? SYSTEM : script.system,
      tools: [lookupTool],
      maxOutputTokens: 256,
    });
    const first = yield* conversation.user(script.prompt ?? PROMPT);
    const second = yield* conversation.toolResults(
      first.toolCalls.map(call => ({
        callId: call.id,
        name: call.name,
        content: script.toolResult ?? STORY,
        isError: false,
      }))
    );

    return { first, second } satisfies Exchange;
  });

let stub: Stub | undefined;
afterEach(async () => {
  await stub?.stop();
  stub = undefined;
});

interface Cycle {
  readonly recorded: Exchange;
  readonly summary: RecordingSummary;
  readonly file: string;
  /** The wire capture `finish` wrote beside the fixture file, when it wrote one. */
  readonly capture: string | null;
  readonly upstreamRequests: ReadonlyArray<StubRequest>;
  readonly replayed: Exchange;
  readonly replaySent: ReadonlyArray<Sent>;
  readonly report: ReplayReport;
  /** The outcome of replaying with one input changed, by what was changed. */
  readonly changed: Readonly<Record<'toolResult' | 'prompt' | 'system', ModelError>>;
}

const cycle = (provider: Provider): Promise<Cycle> => {
  const started = startStub(upstream);

  stub = started;
  return Effect.runPromise(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const directory = yield* fs.makeTempDirectoryScoped({ prefix: 'first-task-record-test-' });
      const { recorded, summary } = yield* Effect.scoped(
        Effect.gen(function* () {
          const recorder = yield* startRecording({
            fixturesDir: directory,
            providerKeys: { [provider]: REAL_KEY },
            upstreams: { [provider]: started.url },
          });
          const exchange = yield* converse(provider).pipe(Effect.provide(modelClient(recorder)));

          return { recorded: exchange, summary: yield* recorder.finish };
        })
      );
      const file = yield* fs.readFileString(summary.file);
      const capture =
        summary.wireCapture === null ? null : yield* fs.readFileString(summary.wireCapture.file);

      const replay = (script: Script, sent: Array<Sent> = []) =>
        Effect.scoped(
          Effect.gen(function* () {
            const replayer = yield* startReplay({ fixturesDir: directory });
            const outcome = yield* converse(provider, script).pipe(
              Effect.provide(modelClient(replayer, sent)),
              Effect.result
            );

            return { outcome, report: yield* replayer.report };
          })
        );

      const mustFail = (script: Script) =>
        Effect.map(replay(script), ({ outcome }) => {
          if (outcome._tag !== 'Failure') throw new Error('a changed input replayed');

          return outcome.failure;
        });

      const replaySent: Array<Sent> = [];
      const faithful = yield* replay({}, replaySent);

      if (faithful.outcome._tag !== 'Success') throw faithful.outcome.failure;

      return {
        recorded,
        summary,
        file,
        capture,
        upstreamRequests: started.requests,
        replayed: faithful.outcome.success,
        replaySent,
        report: faithful.report,
        changed: {
          toolResult: yield* mustFail({ toolResult: STORY.replace('First', 'Second') }),
          prompt: yield* mustFail({ prompt: `${PROMPT} Be quick.` }),
          system: yield* mustFail({ system: 'Answer at length.' }),
        },
      };
    }).pipe(Effect.scoped, Effect.provide(platform))
  );
};

/** What every wire must satisfy: the cycle closes, and a changed input does not replay. */
const expectCycle = (played: Cycle, keyHeader: string) => {
  // The caller only ever held the placeholder; the recorder put the real key upstream.
  expect(played.upstreamRequests).toHaveLength(2);

  for (const request of played.upstreamRequests) {
    expect(request.headers.get(keyHeader)).toContain(REAL_KEY);
    expect(request.headers.get(keyHeader)).not.toContain(AIMOCK_PLACEHOLDER_KEY);
  }

  for (const written of [played.file, played.capture ?? '']) {
    expect(written).not.toContain(REAL_KEY);
    expect(written).not.toContain(AIMOCK_PLACEHOLDER_KEY);
  }

  expect(played.summary.upstreamErrors).toEqual([]);
  expect(played.summary.turns).toHaveLength(2);
  expect(JSON.parse(played.file).format).toBe(firstTaskConfig.recording.format);

  // Replay reproduces what the trace is made of.
  expect(played.replayed.first.toolCalls.map(call => [call.name, call.arguments])).toEqual(
    played.recorded.first.toolCalls.map(call => [call.name, call.arguments])
  );
  expect(played.replayed.first.stop).toBe('tool_use');
  expect(played.replayed.second.text).toBe(played.recorded.second.text);
  expect(played.replayed.second.stop).toBe('end');
  expect(played.report.served).toEqual(played.summary.turns);
  expect(replayProblems(played.report)).toEqual([]);

  // A changed tool result fails at the tool round; a changed prompt or system prompt at once.
  for (const error of Object.values(played.changed)) {
    expect(error.kind).toBe('no-fixture-match');
    expect(error.status).toBe(503);
  }
};

describe('record, key, replay', () => {
  test('anthropic-messages keeps the call ID, the usage and the thinking signature', async () => {
    const played = await cycle('anthropic');

    expectCycle(played, 'x-api-key');
    expect(played.replayed.first.toolCalls[0]?.id).toBe('toolu_recorded_01');
    expect(played.replayed.first.text).toBe('Let me check.');
    expect(played.replayed.first.usage).toEqual(played.recorded.first.usage);
    expect(played.replayed.first.observedModelId).toBe(played.recorded.first.observedModelId);
    const echoed = played.replaySent[1]?.body.messages.at(-2).content;

    expect(echoed[0]).toMatchObject({ type: 'thinking', signature: 'REAL-THINKING-SIGNATURE' });
    expect(replaySupport['anthropic-messages'].lost).toEqual([]);
  });

  test('openai-chat-completions keeps the call ID, the usage and the reported cost', async () => {
    const played = await cycle('openrouter');

    expectCycle(played, 'authorization');
    expect(played.upstreamRequests[0]?.path).toBe('/api/v1/chat/completions');
    expect(played.replayed.first.toolCalls[0]?.id).toBe('call_recorded_or_01');
    expect(played.replayed.first.usage).toEqual(played.recorded.first.usage);
    expect(played.replayed.first.usage.reportedCost).toBe(0.00006945);
    expect(played.replayed.first.observedModelId).toBe(played.recorded.first.observedModelId);
    expect(replaySupport['openai-chat-completions'].lost).toEqual([]);
  });

  test('openai-responses keeps the call ID and the usage, and loses opaque items', async () => {
    const played = await cycle('openai');

    expectCycle(played, 'authorization');
    expect(played.replayed.first.toolCalls[0]?.id).toBe('call_recorded_01');
    expect(played.replayed.first.usage).toEqual(played.recorded.first.usage);
    expect(played.replayed.first.observedModelId).toBe(played.recorded.first.observedModelId);

    // The pinned losses: item IDs are new, and the reasoning item is AIMock's stand-in.
    const input = played.replaySent[1]?.body.input;
    const call = input.find((item: { type?: string }) => item.type === 'function_call');

    expect(call.call_id).toBe('call_recorded_01');
    expect(call.id).not.toBe('fc_recorded_01');
    const reasoning = input.find((item: { type?: string }) => item.type === 'reasoning');

    expect(reasoning.id).not.toBe('rs_recorded_01');
    expect(reasoning.encrypted_content).not.toBe('REAL-ENCRYPTED');
    expect(played.file).not.toContain('REAL-ENCRYPTED');
    expect(replaySupport['openai-responses'].lost).toHaveLength(2);
  });

  test('gemini-generate-content replays the provider bodies from its wire capture', async () => {
    const played = await cycle('gemini');

    expectCycle(played, 'x-goog-api-key');
    expect(played.recorded.first.toolCalls[0]?.id).toBe('call_native_gemini_01');
    // Thinking tokens count as output.
    expect(played.recorded.first.usage).toEqual({ inputTokens: 100, outputTokens: 30 });
    expect(played.recorded.first.observedModelId).toBe('gemini-4-neon');

    // AIMock's own fixture still drops what replaySupport lists; the capture holds it.
    expect(played.file).not.toContain('REAL-THOUGHT-SIGNATURE');
    expect(played.file).not.toContain('thoughtsTokenCount');
    const capture: WireCapture = JSON.parse(played.capture ?? '{}');

    expect(capture.version).toBe(WIRE_CAPTURE_VERSION);
    expect(capture.wire).toBe('gemini-generate-content');
    expect(capture.turns.map(turn => turn.id)).toEqual([...played.summary.turns]);
    expect(played.summary.wireCapture?.turns).toEqual(played.summary.turns);
    // The body is the provider's, field for field.
    expect(capture.turns[0]?.body).toEqual({
      candidates: [
        {
          content: {
            role: 'model',
            parts: [
              { text: 'The front page has it.', thought: true },
              {
                functionCall: {
                  name: 'lookup_story',
                  args: { rank: 1 },
                  id: 'call_native_gemini_01',
                },
                thoughtSignature: 'REAL-THOUGHT-SIGNATURE',
              },
            ],
          },
          finishReason: 'STOP',
          index: 0,
        },
      ],
      usageMetadata: {
        promptTokenCount: 100,
        candidatesTokenCount: 23,
        thoughtsTokenCount: 7,
        totalTokenCount: 130,
      },
      modelVersion: 'gemini-4-neon',
      responseId: 'resp_native_gemini',
    });

    // On replay the client is sent that body, so it echoes the model's content part for
    // part, signature included, and reports the recorded usage and model.
    const echoed = played.replaySent[1]?.body.contents[1].parts;
    // SAFETY: the Gemini stand-in above answered the first turn with a JSON body holding
    // candidates[].content.parts, and the wire capture stores that body as it was received.
    const capturedBody = capture.turns[0]?.body as {
      readonly candidates: ReadonlyArray<{ readonly content: { readonly parts: unknown } }>;
    };

    expect(echoed).toEqual(capturedBody.candidates[0]?.content.parts);
    expect(played.replayed.first.toolCalls[0]?.id).toBe('call_native_gemini_01');
    expect(played.replayed.first.usage).toEqual(played.recorded.first.usage);
    expect(played.replayed.second.usage).toEqual(played.recorded.second.usage);
    expect(played.replayed.first.observedModelId).toBe('gemini-4-neon');
    expect(played.replayed.second.observedModelId).toBe('gemini-4-neon');
    expect(played.report.wireCapture).toEqual({
      version: WIRE_CAPTURE_VERSION,
      wire: 'gemini-generate-content',
      served: [...played.summary.turns],
    });
    expect(replaySupport['gemini-generate-content']).toMatchObject({
      restoredBy: 'wire-capture',
    });
  });

  test('a wire that AIMock records whole gets no wire capture', async () => {
    const played = await cycle('anthropic');

    expect(played.summary.wireCapture).toBeNull();
    expect(played.capture).toBeNull();
    expect(played.report.wireCapture).toBeNull();
  });

  test('exactly the wires with a loss that matters are captured', () => {
    for (const [wire, support] of Object.entries(replaySupport)) {
      expect(support.restoredBy === 'wire-capture').toBe(isCapturedWire(wire));
    }
  });
});

/** Records the Gemini exchange into a directory and hands it over while it exists. */
const withGeminiRecording = <A>(
  use: (
    directory: string,
    summary: RecordingSummary
  ) => Effect.Effect<A, unknown, FileSystem.FileSystem | Path.Path | Scope.Scope>
): Promise<A> => {
  const started = startStub(upstream);

  stub = started;
  return Effect.runPromise(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const directory = yield* fs.makeTempDirectoryScoped({ prefix: 'first-task-record-test-' });
      const summary = yield* Effect.scoped(
        Effect.gen(function* () {
          const recorder = yield* startRecording({
            fixturesDir: directory,
            providerKeys: { gemini: REAL_KEY },
            upstreams: { gemini: started.url },
          });

          yield* converse('gemini').pipe(Effect.provide(modelClient(recorder)));
          return yield* recorder.finish;
        })
      );

      return yield* use(directory, summary);
    }).pipe(Effect.scoped, Effect.provide(platform))
  );
};

const replayGemini = (directory: string) =>
  Effect.scoped(
    Effect.gen(function* () {
      const replayer = yield* startReplay({ fixturesDir: directory });
      const sent: Array<Sent> = [];
      const exchange = yield* converse('gemini').pipe(Effect.provide(modelClient(replayer, sent)));

      return { exchange, sent, report: yield* replayer.report };
    })
  );

describe('a Gemini recording and its wire capture', () => {
  test('without the capture AIMock rebuilds the bodies and loses what replaySupport lists', async () => {
    const played = await withGeminiRecording((directory, summary) =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;

        yield* fs.remove(summary.wireCapture?.file ?? '');
        return yield* replayGemini(directory);
      })
    );
    // One assertion per entry of the list: this is why a bundle without a capture is refused.
    const echoed = played.sent[1]?.body.contents[1].parts.find(
      (part: { functionCall?: unknown }) => part.functionCall !== undefined
    );

    expect(echoed.functionCall.id).toBe('call_native_gemini_01');
    // The AI SDK substitutes this sentinel when the provider signature is absent.
    expect(echoed.thoughtSignature).toBe('skip_thought_signature_validator');
    expect(played.exchange.first.usage).toEqual({ inputTokens: 0, outputTokens: 0 });
    expect(played.exchange.first.observedModelId).toBe('');
    expect(replaySupport['gemini-generate-content'].lost).toHaveLength(3);
    expect(played.report.wireCapture).toBeNull();
  });

  const refused = <Tampered>(tamper: (capture: WireCapture) => Tampered) =>
    withGeminiRecording((directory, summary) =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const file = summary.wireCapture?.file ?? '';

        expect(file.endsWith(WIRE_CAPTURE_FILE)).toBe(true);
        const capture: WireCapture = JSON.parse(yield* fs.readFileString(file));

        yield* fs.writeFileString(file, JSON.stringify(tamper(capture)));
        return yield* startReplay({ fixturesDir: directory }).pipe(Effect.flip, Effect.scoped);
      })
    );

  test('a capture that lacks the body of a recorded turn is refused', async () => {
    const error = await refused(capture => ({ ...capture, turns: capture.turns.slice(0, 1) }));

    expect(error.operation).toBe('load-fixtures');
    expect(error.message).toContain(`${WIRE_CAPTURE_FILE} holds no body for turn 001-`);
  });

  test('a capture whose body is not the answer recorded for the turn is refused', async () => {
    const edited = (rank: number) => (capture: WireCapture) => ({
      ...capture,
      turns: capture.turns.map((turn, index) =>
        index === 0 && !isCapturedStream(turn.body)
          ? {
              ...turn,
              body: {
                ...turn.body,
                candidates: [
                  {
                    content: {
                      role: 'model',
                      parts: [{ functionCall: { name: 'lookup_story', args: { rank } } }],
                    },
                  },
                ],
              },
            }
          : turn
      ),
    });

    const error = await refused(edited(2));

    expect(error.operation).toBe('load-fixtures');
    expect(error.message).toContain('does not carry the text and function calls recorded');
    // Bodies given to the wrong turns are refused the same way.
    const swapped = await refused(capture => ({
      ...capture,
      turns: capture.turns.map((turn, index) => ({
        ...turn,
        body: capture.turns[1 - index]?.body,
      })),
    }));

    expect(swapped.message).toContain('does not carry the text and function calls recorded');
  });

  test('a capture with a body no fixture records is refused', async () => {
    const error = await refused(capture => ({
      ...capture,
      turns: [...capture.turns, { id: '999-stray', body: capture.turns[1]?.body }],
    }));

    expect(error.message).toContain('999-stray, which no fixture file records');
  });

  test('a capture of another version, another wire or another shape is refused', async () => {
    const version = await refused(capture => ({ ...capture, version: WIRE_CAPTURE_VERSION + 1 }));

    expect(version.message).toContain(
      `has version ${WIRE_CAPTURE_VERSION + 1}, not the supported version ${WIRE_CAPTURE_VERSION}`
    );
    const wire = await refused(capture => ({ ...capture, wire: 'anthropic-messages' }));

    expect(wire.message).toContain('is for the wire anthropic-messages');
    const shape = await refused(capture => ({ version: capture.version, turns: 'none' }));

    expect(shape.message).toContain(`${WIRE_CAPTURE_FILE} is not a wire capture`);
  });

  test('with its capture, a changed tool result still leaves the request unanswered', async () => {
    const outcome = await withGeminiRecording(directory =>
      Effect.scoped(
        Effect.gen(function* () {
          const replayer = yield* startReplay({ fixturesDir: directory });
          const error = yield* converse('gemini', { toolResult: '{"rank":2}' }).pipe(
            Effect.provide(modelClient(replayer)),
            Effect.flip
          );

          return { error, report: yield* replayer.report };
        })
      )
    );

    expect(outcome.error.kind).toBe('no-fixture-match');
    const problems = replayProblems(outcome.report);

    expect(problems.some(problem => problem.startsWith('unmatched request:'))).toBe(true);
    expect(problems.some(problem => problem.startsWith('unused fixture: 001-'))).toBe(true);
    expect(outcome.report.wireCapture?.served).toHaveLength(1);
  });
});

const sse = (events: ReadonlyArray<Record<string, unknown>>): Response =>
  new Response(
    events
      .map(event => `event: ${String(event.type)}\ndata: ${JSON.stringify(event)}\n\n`)
      .join(''),
    { headers: { 'content-type': 'text/event-stream' } }
  );

describe('a streamed exchange, as the CLI hosts send it', () => {
  test('records from SSE and replays as SSE with the same tool call', async () => {
    const model = modelOf('anthropic').catalogId;
    const started = startStub(() =>
      sse([
        {
          type: 'message_start',
          message: {
            id: 'msg_stream_1',
            type: 'message',
            role: 'assistant',
            model,
            content: [],
            stop_reason: null,
            usage: { input_tokens: 386, output_tokens: 1 },
          },
        },
        {
          type: 'content_block_start',
          index: 0,
          content_block: {
            type: 'tool_use',
            id: 'toolu_streamed_01',
            name: 'lookup_story',
            input: {},
          },
        },
        {
          type: 'content_block_delta',
          index: 0,
          delta: { type: 'input_json_delta', partial_json: '{"rank":1}' },
        },
        { type: 'content_block_stop', index: 0 },
        {
          type: 'message_delta',
          delta: { stop_reason: 'tool_use', stop_sequence: null },
          usage: { output_tokens: 48 },
        },
        { type: 'message_stop' },
      ])
    );

    stub = started;

    const send = (base: string) =>
      Effect.tryPromise(() =>
        fetch(`${base}/v1/messages`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-api-key': AIMOCK_PLACEHOLDER_KEY,
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify({
            model,
            max_tokens: 256,
            stream: true,
            tools: [
              {
                name: lookupTool.name,
                description: lookupTool.description,
                input_schema: lookupTool.inputSchema,
              },
            ],
            messages: [{ role: 'user', content: PROMPT }],
          }),
        }).then(async response => ({
          contentType: response.headers.get('content-type') ?? '',
          ...parseSse(await response.text()),
        }))
      );

    const outcome = await Effect.runPromise(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const directory = yield* fs.makeTempDirectoryScoped({ prefix: 'first-task-record-test-' });
        const summary = yield* Effect.scoped(
          Effect.gen(function* () {
            const recorder = yield* startRecording({
              fixturesDir: directory,
              providerKeys: { anthropic: REAL_KEY },
              upstreams: { anthropic: started.url },
            });

            yield* send(recorder.providerBaseUrl('anthropic'));
            return yield* recorder.finish;
          })
        );

        return yield* Effect.scoped(
          Effect.gen(function* () {
            const replayer = yield* startReplay({ fixturesDir: directory });
            const replayed = yield* send(replayer.providerBaseUrl('anthropic'));

            return { summary, replayed, report: yield* replayer.report };
          })
        );
      }).pipe(Effect.scoped, Effect.provide(platform))
    );

    expect(started.requests).toHaveLength(1);
    expect(started.requests[0]?.headers.get('x-api-key')).toBe(REAL_KEY);
    expect(outcome.summary.turns).toHaveLength(1);
    expect(outcome.replayed.contentType).toContain('text/event-stream');
    const block = outcome.replayed.events.find(event => event.data.type === 'content_block_start');

    expect(block?.data.content_block).toMatchObject({
      type: 'tool_use',
      id: 'toolu_streamed_01',
      name: 'lookup_story',
    });
    const input = outcome.replayed.events
      .filter(event => event.data.type === 'content_block_delta')
      .map(event => event.data.delta.partial_json)
      .join('');

    expect(JSON.parse(input)).toEqual({ rank: 1 });
    expect(replayProblems(outcome.report)).toEqual([]);
  });
});

describe('finish', () => {
  test('an upstream failure is reported and kept out of the fixture file', async () => {
    let calls = 0;
    const started = startStub(request => {
      calls += 1;
      return calls === 1
        ? json({ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }, 529)
        : upstream(request);
    });

    stub = started;
    const outcome = await Effect.runPromise(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const directory = yield* fs.makeTempDirectoryScoped({ prefix: 'first-task-record-test-' });
        const recorder = yield* startRecording({
          fixturesDir: directory,
          providerKeys: { anthropic: REAL_KEY },
          upstreams: { anthropic: started.url },
        });
        const failed = yield* converse('anthropic').pipe(
          Effect.provide(modelClient(recorder)),
          Effect.flip
        );

        // A different prompt is a different request, so it reaches the upstream.
        yield* converse('anthropic', { prompt: 'Top story, please.' }).pipe(
          Effect.provide(modelClient(recorder))
        );
        const summary = yield* recorder.finish;

        return { failed, summary, file: yield* fs.readFileString(summary.file) };
      }).pipe(Effect.scoped, Effect.provide(platform))
    );

    // The recorder relays every upstream failure as 502; the kind still comes out right.
    expect(outcome.failed.kind).toBe('provider-error');
    expect(outcome.failed.status).toBe(502);
    expect(outcome.summary.upstreamErrors).toEqual([
      { provider: 'anthropic', status: 529, message: 'Overloaded' },
    ]);
    expect(outcome.summary.turns).toHaveLength(2);
    expect(outcome.file).not.toContain('Overloaded');
  });

  test('redacts credentials and personal data before writing a compact fixture and wire capture', async () => {
    const mailbox = 'fixture-owner@example.test';
    const token = 'opaque-refresh-42';
    const prompt = 'Keep this request out of the recording.';
    const text = `Reply to ${mailbox}. Key: ${REAL_KEY}. {"refresh_token":"${token}"}`;
    const started = startStub(() =>
      json({
        candidates: [{ content: { role: 'model', parts: [{ text }] }, finishReason: 'STOP' }],
        usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, totalTokenCount: 15 },
        modelVersion: 'gemini-4-neon',
      })
    );

    stub = started;

    const ask = (endpoint: Parameters<typeof modelClient>[0]) =>
      Effect.gen(function* () {
        const client = yield* ModelClient;
        const conversation = yield* client.open({
          model: modelOf('gemini'),
          system: SYSTEM,
          tools: [],
          maxOutputTokens: 256,
        });

        return yield* conversation.user(prompt);
      }).pipe(Effect.provide(modelClient(endpoint)));

    await Effect.runPromise(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const directory = yield* fs.makeTempDirectoryScoped({
          prefix: 'first-task-record-redaction-',
        });
        const recorder = yield* startRecording({
          fixturesDir: directory,
          providerKeys: { gemini: REAL_KEY },
          upstreams: { gemini: started.url },
        });
        const original = yield* ask(recorder);

        expect(original.text).toBe(text);
        const written = yield* recorder.finish;

        expect(written.wireCapture).not.toBeNull();
        const fixture = yield* fs.readFileString(written.file);
        const capture = yield* fs.readFileString(written.wireCapture?.file ?? '');

        for (const generated of [fixture, capture]) {
          for (const privateValue of [mailbox, token, REAL_KEY, prompt]) {
            expect(generated).not.toContain(privateValue);
          }

          expect(generated.trim().split('\n')).toHaveLength(1);
        }

        expect(fixture).not.toContain('"userMessage"');
        const replayer = yield* startReplay({ fixturesDir: directory });

        expect((yield* ask(replayer)).text).toContain('<redacted:email>');
        expect(replayProblems(yield* replayer.report)).toEqual([]);
      }).pipe(Effect.scoped, Effect.provide(platform))
    );
  });

  test('a recording with no successful response is an error, not an empty fixture file', async () => {
    const outcome = await Effect.runPromise(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const directory = yield* fs.makeTempDirectoryScoped({ prefix: 'first-task-record-test-' });
        const recorder = yield* startRecording({ fixturesDir: directory, providerKeys: {} });

        return yield* Effect.flip(recorder.finish);
      }).pipe(Effect.scoped, Effect.provide(platform))
    );

    expect(outcome.operation).toBe('finish-recording');
  });
});

describe('replay report', () => {
  test('a fixture nobody asked for is a problem', async () => {
    const report = await Effect.runPromise(
      Effect.gen(function* () {
        const replayer = yield* startReplay({
          fixturesDir: `${import.meta.dir}/fixtures/model/streaming`,
        });

        return yield* replayer.report;
      }).pipe(Effect.scoped, Effect.provide(platform))
    );

    expect(report.present).toEqual(['turns.json#0']);
    expect(replayProblems(report)).toEqual(['unused fixture: turns.json#0']);
  });

  test('a directory that is not fixtures fails to load', async () => {
    const error = await Effect.runPromise(
      startReplay({ fixturesDir: `${import.meta.dir}/fixtures/model/does-not-exist` }).pipe(
        Effect.flip,
        Effect.scoped,
        Effect.provide(platform)
      )
    );

    expect(error.operation).toBe('load-fixtures');
  });
});
