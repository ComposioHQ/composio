/**
 * Live smokes: one tool-call round trip per provider through its wire adapter, then one
 * recorded and replayed exchange through AIMock. Each test needs its provider's key in the
 * environment and skips without it; nothing here runs in a keyless `bun test`.
 *
 *   keyshroud run --only ANTHROPIC_API_KEY,OPENAI_API_KEY,OPENROUTER_API_KEY,GEMINI_API_KEY \
 *     -- bun test test/model-wires.live.test.ts
 */
import { describe, expect, test } from 'bun:test';
import { Effect, FileSystem, Path } from 'effect';
import { firstTaskConfig, type ModelConfig, type Provider } from '../src/config';
import type { ModelTurn, ToolDefinition } from '../src/domain';
import {
  AIMOCK_PLACEHOLDER_KEY,
  replayProblems,
  startRecording,
  startReplay,
} from '../src/llm/aimock';
import { costOf } from '../src/model/pricing';
import type { TransportPolicy } from '../src/model/transport';
import { ModelClient, ModelError } from '../src/services';
import {
  type EndpointSource,
  modelClient,
  modelLabelled,
  platform,
  type Sent,
} from './fixtures/model/support';

const keyOf = (provider: Provider): string | undefined => {
  const value = process.env[firstTaskConfig.providers[provider].credentialEnv];

  return value === undefined || value === '' ? undefined : value;
};

const live: EndpointSource = {
  mode: 'live',
  providerBaseUrl: provider => firstTaskConfig.providers[provider].baseUrl,
  providerCredential: provider =>
    Effect.suspend(() => {
      const key = keyOf(provider);

      return key === undefined
        ? Effect.fail(
            new ModelError({
              kind: 'missing-credential',
              model: provider,
              status: null,
              message: `${firstTaskConfig.providers[provider].credentialEnv} is not set`,
            })
          )
        : Effect.succeed(key);
    }),
};

const getItem: ToolDefinition = {
  name: 'get_item',
  description: 'Fetch a Hacker News item by id.',
  inputSchema: { type: 'object', properties: { id: { type: 'integer' } }, required: ['id'] },
};
const PROMPT = 'What is the title of Hacker News item 8863? Use the tool, then answer in one line.';
/** What the read-only Hacker News item API returns for 8863; no third party is called here. */
const ITEM = JSON.stringify({
  id: 8863,
  type: 'story',
  by: 'dhouston',
  title: 'My YC app: Dropbox - Throw away your USB drive',
  score: 111,
});

interface RoundTrip {
  readonly first: ModelTurn;
  readonly answer: ModelTurn;
}

const roundTrip = (model: ModelConfig) =>
  Effect.gen(function* () {
    const client = yield* ModelClient;
    const conversation = yield* client.open({
      model,
      system: firstTaskConfig.subject.systemPrompt,
      tools: [getItem],
      maxOutputTokens: 1024,
    });
    const first = yield* conversation.user(PROMPT);
    const answer = yield* conversation.toolResults(
      first.toolCalls.map(call => ({
        callId: call.id,
        name: call.name,
        content: ITEM,
        isError: false,
      }))
    );

    return { first, answer } satisfies RoundTrip;
  });

const describeTrip = (model: ModelConfig, trip: RoundTrip) => ({
  model: model.label,
  observedModelId: trip.first.observedModelId,
  toolCalls: trip.first.toolCalls.map(call => `${call.name}(${JSON.stringify(call.arguments)})`),
  answer: trip.answer.text.slice(0, 120),
  usage: [trip.first.usage, trip.answer.usage],
  cost: [costOf(trip.first.usage, model), costOf(trip.answer.usage, model)],
});

const expectRoundTrip = (trip: RoundTrip) => {
  expect(trip.first.stop).toBe('tool_use');
  expect(trip.first.toolCalls).toHaveLength(1);
  expect(trip.first.toolCalls[0]?.name).toBe('get_item');
  expect(trip.first.toolCalls[0]?.arguments).toEqual({ id: 8863 });
  expect(trip.first.toolCalls[0]?.id).not.toBe('');
  expect(trip.answer.stop).toBe('end');
  expect(trip.answer.text).toContain('Dropbox');
  expect(trip.first.usage.inputTokens).toBeGreaterThan(0);
  expect(trip.answer.usage.outputTokens).toBeGreaterThan(0);
};

const smoke = (label: string, policy: Partial<TransportPolicy> = {}) =>
  Effect.runPromise(
    roundTrip(modelLabelled(label)).pipe(
      Effect.result,
      Effect.provide(
        modelClient(live, [], { ...policy, requestTimeout: policy.requestTimeout ?? '180 seconds' })
      )
    )
  );

const LIVE_TIMEOUT_MS = 240_000;

describe('live round trip', () => {
  test.skipIf(keyOf('anthropic') === undefined)(
    'anthropic claude-haiku-5-5',
    async () => {
      const model = modelLabelled('haiku-5.5');
      const result = await smoke(model.label);

      if (result._tag !== 'Success') throw result.failure;

      console.log('live', JSON.stringify(describeTrip(model, result.success)));
      expectRoundTrip(result.success);
      expect(result.success.first.observedModelId).toBe(model.catalogId ?? '');
    },
    LIVE_TIMEOUT_MS
  );

  test.skipIf(keyOf('openai') === undefined)(
    'openai gpt-6.2-sol',
    async () => {
      const model = modelLabelled('gpt-6.2-sol');
      const result = await smoke(model.label);

      if (result._tag !== 'Success') throw result.failure;

      console.log('live', JSON.stringify(describeTrip(model, result.success)));
      expectRoundTrip(result.success);
      expect(result.success.first.observedModelId).toStartWith(model.catalogId ?? '?');
    },
    LIVE_TIMEOUT_MS
  );

  test.skipIf(keyOf('openrouter') === undefined)(
    'openrouter deepseek/deepseek-v4.1-flash',
    async () => {
      const model = modelLabelled('deepseek-v4.1-flash');
      const result = await smoke(model.label);

      if (result._tag !== 'Success') throw result.failure;

      console.log('live', JSON.stringify(describeTrip(model, result.success)));
      expectRoundTrip(result.success);
      expect(result.success.first.observedModelId).toBe(model.catalogId ?? '');
      // OpenRouter bills per upstream; the adapter must surface what it charged.
      expect(result.success.first.usage.reportedCost).toBeGreaterThan(0);
      expect(costOf(result.success.first.usage, model).basis).toBe('provider-reported');
    },
    LIVE_TIMEOUT_MS
  );

  // Direct Gemini 4 Neon returned no bytes on every attempt when the catalog was scouted.
  // The smoke states what the adapter makes of that: a round trip, or a typed timeout.
  test.skipIf(keyOf('gemini') === undefined)(
    'gemini gemini-4-neon answers or times out as a ModelError',
    async () => {
      const model = modelLabelled('gemini-4-neon');
      const result = await smoke(model.label, { requestTimeout: '60 seconds' });

      if (result._tag === 'Success') {
        console.log('live', JSON.stringify(describeTrip(model, result.success)));
        expectRoundTrip(result.success);
      } else {
        console.log(
          'live',
          JSON.stringify({
            model: model.label,
            error: result.failure.kind,
            status: result.failure.status,
          })
        );
        expect(result.failure.kind).toBe('timeout');
      }
    },
    LIVE_TIMEOUT_MS
  );
});

describe('live record, then keyless replay', () => {
  test.skipIf(keyOf('anthropic') === undefined)(
    'anthropic: record through AIMock, key the turns, replay strictly',
    async () => {
      const model = modelLabelled('haiku-5.5');
      const key = keyOf('anthropic') ?? '';
      const recordSent: Array<Sent> = [];
      const replaySent: Array<Sent> = [];
      const outcome = await Effect.runPromise(
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem;
          const path = yield* Path.Path;
          // Kept after the run so the recorded fixture can be read; .cache is git-ignored.
          const directory = path.join(
            import.meta.dir,
            '..',
            '.cache',
            'model-wires-live',
            'anthropic'
          );

          yield* fs.remove(directory, { recursive: true, force: true });

          const { recorded, summary } = yield* Effect.scoped(
            Effect.gen(function* () {
              const recorder = yield* startRecording({
                fixturesDir: directory,
                providerKeys: { anthropic: key },
              });
              const trip = yield* roundTrip(model).pipe(
                Effect.provide(modelClient(recorder, recordSent, { requestTimeout: '180 seconds' }))
              );

              return { recorded: trip, summary: yield* recorder.finish };
            })
          );
          const file = yield* fs.readFileString(summary.file);
          const { replayed, report } = yield* Effect.scoped(
            Effect.gen(function* () {
              const replayer = yield* startReplay({ fixturesDir: directory });
              const trip = yield* roundTrip(model).pipe(
                Effect.provide(modelClient(replayer, replaySent))
              );

              return { replayed: trip, report: yield* replayer.report };
            })
          );

          return { recorded, summary, file, replayed, report };
        }).pipe(Effect.scoped, Effect.provide(platform))
      );

      console.log('live record', JSON.stringify(describeTrip(model, outcome.recorded)));
      expectRoundTrip(outcome.recorded);
      expect(outcome.summary.upstreamErrors).toEqual([]);
      expect(outcome.summary.turns).toHaveLength(2);

      // The key never left the recorder: not in a request the adapter sent, not in the file.
      for (const request of [...recordSent, ...replaySent]) {
        expect(request.headers['x-api-key']).toBe(AIMOCK_PLACEHOLDER_KEY);
        expect(new URL(request.url).hostname).toBe('127.0.0.1');
      }

      expect(outcome.file).not.toContain(key);

      // The replay is the recorded exchange, turn for turn.
      expect(outcome.replayed.first.toolCalls).toEqual(outcome.recorded.first.toolCalls);
      expect(outcome.replayed.first.text).toBe(outcome.recorded.first.text);
      expect(outcome.replayed.answer.text).toBe(outcome.recorded.answer.text);
      expect(outcome.replayed.answer.usage).toEqual(outcome.recorded.answer.usage);
      expect(outcome.replayed.first.observedModelId).toBe(outcome.recorded.first.observedModelId);
      expect(outcome.report.served).toEqual(outcome.summary.turns);
      expect(replayProblems(outcome.report)).toEqual([]);
    },
    LIVE_TIMEOUT_MS
  );
});
