/**
 * A Gemini bundle carries the provider's response bodies in `llm.wire.json`, and a replay of
 * the row needs that file to be there and to be the recorded one. Each test takes the file
 * away or changes it in one way and reads the reason the row, or the read of the bundle,
 * gives.
 */
import * as BunServices from '@effect/platform-bun/BunServices';
import { describe, expect, test } from 'bun:test';
import { Effect } from 'effect';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CASSETTE_FORMAT } from '../src/backend/recorder';
import { modelByLabel, providerOf } from '../src/config';
import { sourceHashOf } from '../src/cases/index';
import {
  MANIFEST_FILE,
  promoteRecording,
  readBundle,
  type Recording,
} from '../src/fixtures/bundle';
import {
  capturedAnswerOf,
  isCapturedStream,
  parseSseJsonFrames,
  passthroughResponse,
  WIRE_CAPTURE_FILE,
  WIRE_CAPTURE_VERSION,
  wireCaptureBundleFile,
  type WireCapture,
} from '../src/llm/wire-capture';
import { describeCases, planMatrix } from '../src/plan';
import { RUN_CASES, runCaseById } from '../src/run/variants';
import {
  promptRevisionDigestOf,
  sdkVersionOf,
  stageFixtureFiles,
  WIRE_CAPTURE_ARTIFACT,
} from '../src/run/replay';
import type { ScanOptions } from '../src/scan/index';
import { readJson, replayRow, reseal, writeJson } from './run-support';

const BARE: ScanOptions = { credentials: [], home: null };
const WIRE_FILE = wireCaptureBundleFile('llm');

const variant = planMatrix(describeCases(RUN_CASES).descriptors).variants.find(
  candidate =>
    candidate.surface.kind === 'sdk' &&
    candidate.surface.entryPoint === 'typescript' &&
    candidate.blocked === null &&
    candidate.model !== null &&
    providerOf(candidate.model).wire === 'gemini-generate-content'
);

if (variant === undefined || variant.model === null)
  throw new Error('no Gemini SDK row is planned');

const kase = runCaseById(variant.case.id);

if (kase === undefined) throw new Error(`case ${variant.case.id} is not registered`);

const MODEL = variant.model.catalogId ?? '';
const TURN = '000-0123456789ab';
const ANSWER = 'It is "Show HN: First". Write to pg@example.com.';

const capture = (text: string): WireCapture => ({
  version: WIRE_CAPTURE_VERSION,
  wire: 'gemini-generate-content',
  turns: [
    {
      id: TURN,
      body: {
        candidates: [
          {
            content: {
              role: 'model',
              parts: [{ text, thoughtSignature: 'U0lHTkFUVVJFLW9uLXRoZS1maXJzdC1wYXJ0' }],
            },
            finishReason: 'STOP',
            index: 0,
          },
        ],
        usageMetadata: { promptTokenCount: 812, candidatesTokenCount: 14, thoughtsTokenCount: 96 },
        modelVersion: MODEL,
      },
    },
  ],
});

/** A recording of the planned Gemini row that is fresh by every measure a replay checks. */
const recording = (wireCapture: Recording['wireCapture']): Promise<Recording> =>
  Effect.runPromise(
    Effect.gen(function* () {
      return {
        meta: {
          rowId: variant.rowId,
          case: { id: variant.case.id, sourceHash: sourceHashOf(kase) },
          model: { label: variant.model?.label ?? '', advertisedId: MODEL, observedId: MODEL },
          surface: variant.surface,
          userId: 'first-task-0123456789abcdef',
          versions: { sdk: yield* sdkVersionOf(variant), cli: null, host: null, plugin: null },
          toolSchemaDigest: 'sha256:tools-1',
          promptRevisionDigest: promptRevisionDigestOf(kase),
          recordedAt: new Date().toISOString(),
          provenance: { batchId: 'batch-live-1', repoSha: 'fd90a9f0f' },
        },
        llm: {
          'recording.json': {
            fixtures: [
              {
                match: { model: MODEL, turnIndex: 0 },
                response: { content: ANSWER },
                firstTask: {
                  id: TURN,
                  key: {
                    model: MODEL,
                    turnIndex: 0,
                    previousToolCallId: null,
                    toolResultsSha256: null,
                    userSha256: null,
                    systemSha256: null,
                  },
                  toolsSha256: null,
                },
              },
            ],
          },
        },
        backend: {
          format: CASSETTE_FORMAT,
          origin: 'https://staging-backend.composio.dev',
          recordedAt: new Date().toISOString(),
          meta: {},
          interactions: [],
        },
        judge: {},
        ...(wireCapture === undefined ? {} : { wireCapture }),
        trace: {
          events: [
            { type: 'user', turn: 1, text: 'What is the top story?' },
            { type: 'final', turn: 1, text: ANSWER, ended: 'answered' },
          ],
        },
        verdict: {
          turns: [
            {
              turn: 1,
              passed: true,
              checks: [{ id: 'grounded-answer', passed: true, evidence: 'names the story' }],
              firstFailedOperation: null,
            },
          ],
          funnel: {
            setup: true,
            discovery: true,
            correctTool: true,
            execution: true,
            groundedAnswer: true,
          },
          firstAttempt: true,
          recovered: false,
        },
      } satisfies Recording;
    }).pipe(Effect.provide(BunServices.layer))
  );

/** Promotes the recording into a fixtures directory of its own, as a record run would. */
const promoted = async (wireCapture: Recording['wireCapture']) => {
  const root = mkdtempSync(join(tmpdir(), 'first-task-fixtures-'));
  const written = await Effect.runPromise(
    promoteRecording(root, await recording(wireCapture), BARE).pipe(
      Effect.provide(BunServices.layer)
    )
  );

  return { root, dir: written.dir, manifest: written.manifest };
};

const read = (root: string) =>
  Effect.runPromise(readBundle(root, variant.rowId).pipe(Effect.provide(BunServices.layer)));
const readError = (root: string) =>
  Effect.runPromise(
    readBundle(root, variant.rowId).pipe(Effect.flip, Effect.provide(BunServices.layer))
  );

describe('the wire capture in a bundle', () => {
  test('is a file of its own that the manifest vouches for, scrubbed like the fixture it belongs to', async () => {
    const { root, dir, manifest } = await promoted({ llm: capture(ANSWER) });

    expect(readdirSync(dir).sort()).toEqual(
      [
        'backend.cassette.json',
        'llm',
        WIRE_FILE,
        MANIFEST_FILE,
        'trace.json',
        'verdict.json',
      ].sort()
    );
    expect(manifest.files.map(file => file.path)).toContain(WIRE_FILE);
    // The capture adds no turn: the turns are AIMock's, and the format is the bundles' own.
    expect(manifest.turns.llm).toEqual(['llm/recording.json#0']);

    const bundle = await read(root);
    const stored = bundle.wireCapture.llm;

    expect(stored?.version).toBe(WIRE_CAPTURE_VERSION);
    expect(bundle.wireCapture.judge).toBeUndefined();
    const body = JSON.stringify(stored?.turns[0]?.body);

    expect(body).toContain('U0lHTkFUVVJFLW9uLXRoZS1maXJzdC1wYXJ0');
    expect(body).toContain('"thoughtsTokenCount":96');
    // The same replacement in both files, so the body is still the fixture's answer.
    expect(body).not.toContain('pg@example.com');
    expect(body).toContain('<redacted:email>');
    expect(JSON.stringify(bundle.llm)).toContain('<redacted:email>');
  });

  test('a bundle recorded on another wire has none, and reads as before', async () => {
    const { root, dir, manifest } = await promoted(undefined);

    expect(readdirSync(dir)).not.toContain(WIRE_FILE);
    expect(manifest.files.map(file => file.path)).not.toContain(WIRE_FILE);
    expect((await read(root)).wireCapture).toEqual({});
  });

  test('a capture that is listed and absent, or edited, fails the read', async () => {
    const absent = await promoted({ llm: capture(ANSWER) });

    rmSync(join(absent.dir, WIRE_FILE));
    expect(await readError(absent.root)).toMatchObject({
      kind: 'corrupt',
      path: WIRE_FILE,
      message: `${WIRE_FILE} is listed in the manifest and absent`,
    });

    const edited = await promoted({ llm: capture(ANSWER) });
    const stored = readJson<WireCapture>(join(edited.dir, WIRE_FILE));

    writeJson(join(edited.dir, WIRE_FILE), {
      ...stored,
      turns: stored.turns.map(turn =>
        !isCapturedStream(turn.body)
          ? {
              ...turn,
              body: {
                ...turn.body,
                usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1 },
              },
            }
          : turn
      ),
    });
    expect(await readError(edited.root)).toMatchObject({
      kind: 'corrupt',
      path: WIRE_FILE,
      message: `${WIRE_FILE} differs from the digest in the manifest`,
    });
  });

  test('staging hands the capture to the replayer under its own name, which no fixture file may have', async () => {
    const result = await Effect.runPromise(
      Effect.gen(function* () {
        const staged = yield* stageFixtureFiles(
          'llm',
          { 'recording.json': { fixtures: [] } },
          capture(ANSWER)
        );
        const error = yield* Effect.flip(
          stageFixtureFiles('llm', { [WIRE_CAPTURE_FILE]: { fixtures: [] } })
        );

        return { names: readdirSync(staged).sort(), error };
      }).pipe(Effect.scoped, Effect.provide(BunServices.layer))
    );

    expect(result.names).toEqual(['recording.json', WIRE_CAPTURE_FILE]);
    expect(result.error).toMatchObject({ kind: 'invalid-name' });
  });
});

describe('replaying a Gemini row', () => {
  test('a bundle without a wire capture is stale, and says what the capture is needed for', async () => {
    const { root } = await promoted(undefined);
    const row = await replayRow(variant.rowId, root);

    expect(row.status).toBe('stale');
    expect(row.blocked).toBeNull();
    expect(row.statusDetail).toContain(`the bundle has no ${WIRE_FILE}`);
    expect(row.statusDetail).toContain('thoughtSignature on function-call parts');
    expect(row.statusDetail).toContain('record the row again');
  });

  test('a capture removed from the bundle, or edited in place, makes the row stale as a corrupt bundle', async () => {
    const absent = await promoted({ llm: capture(ANSWER) });

    rmSync(join(absent.dir, WIRE_FILE));
    const missing = await replayRow(variant.rowId, absent.root);

    expect(missing.status).toBe('stale');
    expect(missing.statusDetail).toContain(
      `the bundle cannot be read (corrupt in ${WIRE_FILE}): ${WIRE_FILE} is listed in the manifest and absent`
    );

    const edited = await promoted({ llm: capture(ANSWER) });

    writeJson(join(edited.dir, WIRE_FILE), capture('Another answer.'));
    const changed = await replayRow(variant.rowId, edited.root);

    expect(changed.status).toBe('stale');
    expect(changed.statusDetail).toContain(`${WIRE_FILE} differs from the digest in the manifest`);
  });

  test('a capture edited and vouched for again fails the row: its body is not the recorded answer', async () => {
    const { root, dir } = await promoted({ llm: capture(ANSWER) });

    writeJson(join(dir, WIRE_FILE), capture('Another answer.'));
    reseal(dir);
    const row = await replayRow(variant.rowId, root);

    expect(row.status).toBe('failed');
    expect(row.statusDetail).toContain('the recording could not be replayed');
    expect(row.statusDetail).toContain(
      `the body ${WIRE_CAPTURE_FILE} holds for turn ${TURN} does not carry the text and function calls recorded for that turn`
    );
    expect(row.artifacts[WIRE_CAPTURE_ARTIFACT]).toBeUndefined();
  });

  test('a capture of a version this suite does not read fails the row and asks for a new recording', async () => {
    const { root, dir } = await promoted({ llm: capture(ANSWER) });

    writeJson(join(dir, WIRE_FILE), { ...capture(ANSWER), version: WIRE_CAPTURE_VERSION + 1 });
    reseal(dir);
    const row = await replayRow(variant.rowId, root);

    expect(row.status).toBe('failed');
    expect(row.statusDetail).toContain(
      `not the supported version ${WIRE_CAPTURE_VERSION}; record again`
    );
  });

  test('the model of the planned row is one the capture applies to', () => {
    expect(modelByLabel(variant.model?.label ?? '')?.provider).toBe('gemini');
  });

  test('captures and replays streamed Gemini SSE frames while skipping thought parts', () => {
    const sse = [
      `data: ${JSON.stringify({
        candidates: [
          { content: { role: 'model', parts: [{ text: 'thinking...', thought: true }] } },
        ],
      })}`,
      '',
      `data: ${JSON.stringify({
        candidates: [
          {
            content: {
              role: 'model',
              parts: [
                { text: 'Hello ' },
                {
                  functionCall: { id: 'fc_1', name: 'bash', args: { command: 'composio whoami' } },
                  thoughtSignature: 'sig-1',
                },
              ],
            },
          },
        ],
      })}`,
      '',
      `data: ${JSON.stringify({
        candidates: [
          { content: { role: 'model', parts: [{ text: 'world.' }] }, finishReason: 'STOP' },
        ],
      })}`,
      '',
      'data: [DONE]',
      '',
    ].join('\n');
    const frames = parseSseJsonFrames(sse);

    expect(frames).toHaveLength(3);
    expect(capturedAnswerOf('gemini-generate-content', frames)).toEqual({
      text: 'Hello world.',
      calls: [{ id: 'fc_1', name: 'bash', arguments: { command: 'composio whoami' } }],
    });
    expect(passthroughResponse('gemini-generate-content', frames)).toEqual({
      raw: { wire: 'gemini', events: frames },
    });
  });
});
