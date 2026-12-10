/**
 * The journey recorder's real record/promote/replay path, with only the provider replaced by a
 * loopback stand-in. No paid API is called and the replay still has to consume every turn once.
 */
import { DEVELOPER_PROJECT, MEMBER, ORG } from '@e2e-tests/cli-fake-backend';
import { afterEach, describe, expect, it } from 'bun:test';
import { Effect } from 'effect';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { replayProblems, startRecording, startReplay } from '../../first-task/src/llm/aimock';
import {
  json,
  platform,
  startStub,
  type Stub,
  type StubRequest,
} from '../../first-task/test/fixtures/model/support';
import { recordJourney } from './record';
import { adapterFor, PLACEHOLDER_API_KEY } from './src/adapters';
import type { Evidence, Journey } from './src/journeys';
import { runJourney } from './src/run-journey';

const REAL_KEY = 'loopback-real-key-that-must-stay-in-the-recorder';
const MODEL = 'loopback-model';
const COMMAND = "printf 'loopback-ok\\n'";
const TIMEOUT_MS = 1_200_000;

const checks = (run: Evidence) => [
  {
    name: 'the model finished by itself',
    ok: run.transcript.stop === 'finished',
    seen: JSON.stringify(run.transcript.stop),
  },
  {
    name: 'the requested command ran once and printed its answer',
    ok:
      run.transcript.commands.length === 1 &&
      run.transcript.commands[0]?.command === COMMAND &&
      run.transcript.commands[0].exitCode === 0 &&
      run.transcript.commands[0].stdout === 'loopback-ok\n',
    seen: JSON.stringify(run.transcript.commands),
  },
];

const journey: Journey = {
  id: 'record-loopback',
  title: 'record and replay one local shell interaction',
  prompt: 'Run the loopback command, then stop.',
  split: 'train',
  setup: async () => {},
  checks,
};

const completion = (request: StubRequest, message: object, finishReason: string): Response =>
  json({
    id: 'chatcmpl-loopback',
    object: 'chat.completion',
    created: 0,
    model: request.body.model,
    choices: [{ index: 0, finish_reason: finishReason, message }],
    usage: { prompt_tokens: 20, completion_tokens: 5, total_tokens: 25 },
  });

const textAnswer = (request: StubRequest, text: string): Response =>
  completion(request, { role: 'assistant', content: text, refusal: null }, 'stop');

/** A provider-shaped tool call first and a final answer once its tool result comes back. */
const commandThenAnswer = (request: StubRequest, command = COMMAND): Response => {
  if (request.path !== '/v1/chat/completions') {
    return json({ error: { message: `unexpected path ${request.path}` } }, 404);
  }

  if (request.body.messages.at(-1)?.role === 'tool') {
    return textAnswer(request, 'Done.');
  }

  return completion(
    request,
    {
      role: 'assistant',
      content: null,
      refusal: null,
      tool_calls: [
        {
          id: 'call_loopback_shell',
          type: 'function',
          index: 0,
          function: { name: 'shell', arguments: JSON.stringify({ command }) },
        },
      ],
    },
    'tool_calls'
  );
};

let stub: Stub | undefined;
const temporaryDirectories: Array<string> = [];

const temporaryDirectory = (): string => {
  const directory = mkdtempSync(join(tmpdir(), 'agent-journeys-record-test-'));

  temporaryDirectories.push(directory);
  return directory;
};

afterEach(async () => {
  await stub?.stop();
  stub = undefined;

  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe('journey recording', () => {
  it('only forwards requests authenticated with the recording key', async () => {
    const upstream = startStub(request => textAnswer(request, 'Done.'));

    stub = upstream;
    await Effect.runPromise(
      Effect.gen(function* () {
        const clientApiKey = 'sk-aimock-current-recording';
        const recorder = yield* startRecording({
          fixturesDir: temporaryDirectory(),
          clientApiKey,
          providerKeys: { openai: REAL_KEY },
          upstreams: { openai: upstream.url },
        });

        const request = (key?: string) =>
          fetch(`${recorder.url}/v1/chat/completions`, {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              ...(key !== undefined && { authorization: `Bearer ${key}` }),
            },
            body: JSON.stringify({ model: MODEL, messages: [{ role: 'user', content: 'Hello' }] }),
          });

        for (const key of [undefined, PLACEHOLDER_API_KEY]) {
          const denied = yield* Effect.promise(() => request(key));

          expect(denied.status).toBe(401);
        }

        expect(upstream.requests).toHaveLength(0);
        const key = yield* recorder.providerCredential('openai');
        const response = yield* Effect.promise(() => request(key));

        expect(response.status).toBe(200);
        expect(upstream.requests[0]?.headers.get('authorization')).toBe(`Bearer ${REAL_KEY}`);
      }).pipe(Effect.scoped, Effect.provide(platform))
    );
  });

  it(
    'promotes a passing loopback recording and strictly replays the promoted fixture',
    async () => {
      stub = startStub(request => commandThenAnswer(request));
      const directory = temporaryDirectory();
      const target = join(directory, `${journey.id}.openai.${MODEL}.json`);

      writeFileSync(target, 'old fixture that a passing run must replace\n');

      const recording = await recordJourney({
        journey,
        provider: 'openai',
        model: MODEL,
        set: 'loopback-test',
        apiKey: REAL_KEY,
        upstream: stub.url,
        fixtureTarget: target,
        transcriptDirectory: join(directory, 'transcripts'),
      });

      expect(recording.reachedGoal).toBe(true);
      expect(recording.fixture).toBe(target);
      expect(recording.summary.upstreamErrors).toEqual([]);
      expect(recording.summary.turns).toHaveLength(2);
      expect(stub.requests).toHaveLength(2);

      for (const request of stub.requests) {
        expect(request.headers.get('authorization')).toContain(REAL_KEY);
        expect(request.headers.get('authorization')).not.toContain(PLACEHOLDER_API_KEY);
      }

      const written = readFileSync(target, 'utf8');

      expect(written).not.toBe('old fixture that a passing run must replace\n');
      expect(written).not.toContain(REAL_KEY);
      expect(written).not.toContain(PLACEHOLDER_API_KEY);
      // Shared recording owns the stronger keys; no journey post-processing adds them.
      expect(JSON.parse(written)).toMatchObject({
        fixtures: [
          {
            firstTask: {
              key: { systemSha256: expect.any(String), toolResultsSha256: null },
            },
          },
          {
            firstTask: {
              key: {
                systemSha256: expect.any(String),
                toolResultsSha256: expect.any(String),
              },
            },
          },
        ],
      });

      const replayed = await Effect.runPromise(
        Effect.gen(function* () {
          const replay = yield* startReplay({ fixturesDir: directory });
          const run = yield* Effect.tryPromise({
            try: () => runJourney(journey, adapterFor('openai', MODEL, replay.url)),
            catch: cause => new Error('the promoted loopback fixture did not replay', { cause }),
          });

          yield* Effect.addFinalizer(() => Effect.promise(() => run.rig.stop()));
          return {
            report: yield* replay.report,
            checks: journey.checks(run),
            commands: run.transcript.commands,
          };
        }).pipe(Effect.scoped, Effect.provide(platform))
      );

      expect(replayProblems(replayed.report)).toEqual([]);
      expect(replayed.report.served).toEqual(recording.summary.turns);
      expect(replayed.checks.filter(check => !check.ok)).toEqual([]);
      expect(replayed.commands.map(command => command.command)).toEqual([COMMAND]);
    },
    TIMEOUT_MS
  );

  it(
    'retains a clean transcript when the recorder rejects hidden provider reasoning',
    async () => {
      const unexpected = 'sk-ant-' + 'loopbackHiddenReasoning123';

      stub = startStub(request =>
        completion(
          request,
          { role: 'assistant', content: 'Clean answer.', reasoning_content: unexpected },
          'stop'
        )
      );
      const directory = temporaryDirectory();
      const target = join(directory, `${journey.id}.openai.${MODEL}.json`);
      const existing = '{"fixture":"keep-me"}\n';

      writeFileSync(target, existing);
      const transcriptDirectory = join(directory, 'transcripts');
      const failure = await recordJourney({
        journey,
        provider: 'openai',
        model: MODEL,
        set: 'loopback-test',
        apiKey: REAL_KEY,
        upstream: stub.url,
        fixtureTarget: target,
        transcriptDirectory,
      }).catch((error: unknown) => error);

      expect(failure).toBeInstanceOf(Error);
      expect(failure).toHaveProperty(
        'message',
        expect.stringMatching(/recording contains a credential/)
      );
      const transcript = readFileSync(join(transcriptDirectory, basename(target)), 'utf8');

      expect(transcript).toContain('Clean answer.');
      expect(transcript).not.toContain(unexpected);
      expect(readFileSync(target, 'utf8')).toBe(existing);
    },
    TIMEOUT_MS
  );

  it(
    'retains a transcript when the sole model request fails upstream',
    async () => {
      stub = startStub(() => json({ error: { message: 'Provider unavailable' } }, 503));
      const directory = temporaryDirectory();
      const target = join(directory, `${journey.id}.openai.${MODEL}.json`);
      const failure = await recordJourney({
        journey,
        provider: 'openai',
        model: MODEL,
        set: 'loopback-test',
        apiKey: REAL_KEY,
        upstream: stub.url,
        fixtureTarget: target,
        transcriptDirectory: directory,
      }).catch((error: unknown) => error);

      expect(failure).toBeInstanceOf(Error);
      expect(failure).toHaveProperty(
        'message',
        expect.stringMatching(/failed upstream|not recorded/)
      );
      expect(JSON.parse(readFileSync(target, 'utf8'))).toMatchObject({
        reachedGoal: false,
        modelTurns: 1,
        stop: { provider: 'recording-request-failed' },
      });
    },
    TIMEOUT_MS
  );

  it(
    'retains the transcript but leaves an existing fixture untouched when a check fails',
    async () => {
      stub = startStub(request => textAnswer(request, 'I stopped without running the command.'));
      const directory = temporaryDirectory();
      const target = join(directory, `${journey.id}.openai.${MODEL}.json`);
      const existing = '{"fixture":"keep-me"}\n';

      writeFileSync(target, existing);

      const recording = await recordJourney({
        journey,
        provider: 'openai',
        model: MODEL,
        set: 'loopback-test',
        apiKey: REAL_KEY,
        upstream: stub.url,
        fixtureTarget: target,
        transcriptDirectory: join(directory, 'transcripts'),
      });

      expect(recording.reachedGoal).toBe(false);
      expect(recording.fixture).toBeNull();
      expect(recording.summary.turns).toHaveLength(1);
      expect(readFileSync(target, 'utf8')).toBe(existing);
      expect(JSON.parse(readFileSync(recording.transcriptPath, 'utf8'))).toMatchObject({
        journey: journey.id,
        reachedGoal: false,
        stop: 'finished',
      });
      // The only new persistent output is the transcript; the temporary recording is gone.
      expect(readdirSync(directory).sort()).toEqual([basename(target), 'transcripts'].sort());
    },
    TIMEOUT_MS
  );

  it(
    'rejects a credential in the transcript without writing it or exposing its value',
    async () => {
      const credential = 'sk-ant-' + 'loopbackCredential123';

      // The cassette sees only the shell fragments; the complete key appears in command output.
      stub = startStub(request =>
        commandThenAnswer(request, `printf '%s%s\\n' 'sk-' 'ant-loopbackCredential123'`)
      );
      const directory = temporaryDirectory();
      const target = join(directory, `${journey.id}.openai.${MODEL}.json`);
      const existing = '{"fixture":"keep-me"}\n';

      writeFileSync(target, existing);
      const transcriptDirectory = join(directory, 'transcripts');
      const error = await recordJourney({
        journey,
        provider: 'openai',
        model: MODEL,
        set: 'loopback-test',
        apiKey: REAL_KEY,
        upstream: stub.url,
        fixtureTarget: target,
        transcriptDirectory,
      }).then(
        () => null,
        cause => (cause instanceof Error ? cause : null)
      );

      expect(error).toBeInstanceOf(Error);
      expect(error?.message).toContain('anthropic-key at transcript:');
      expect(error?.message).not.toContain(credential);
      expect(existsSync(join(transcriptDirectory, `${journey.id}.openai.${MODEL}.json`))).toBe(
        false
      );
      expect(readFileSync(target, 'utf8')).toBe(existing);
    },
    TIMEOUT_MS
  );

  it(
    'writes the explicitly allowed seeded identities without redacting them',
    async () => {
      const fakeValues = [
        MEMBER.email,
        ORG.id,
        ORG.name,
        DEVELOPER_PROJECT.apiKey,
        '/home/journey',
        'a@b.com',
      ];

      stub = startStub(request => textAnswer(request, fakeValues.join(' ')));
      const directory = temporaryDirectory();
      const recording = await recordJourney({
        journey,
        provider: 'openai',
        model: MODEL,
        set: 'loopback-test',
        apiKey: REAL_KEY,
        upstream: stub.url,
        transcriptDirectory: join(directory, 'transcripts'),
      });
      const transcript = readFileSync(recording.transcriptPath, 'utf8');

      for (const value of fakeValues) expect(transcript).toContain(value);
    },
    TIMEOUT_MS
  );
});
