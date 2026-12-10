import * as BunFileSystem from '@effect/platform-bun/BunFileSystem';
import * as BunPath from '@effect/platform-bun/BunPath';
import { describe, expect, test } from 'bun:test';
import { Effect, Layer, Result } from 'effect';
import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import { firstTaskConfig } from '../src/config';
import type { ToolDefinition } from '../src/domain';
import {
  aimockTurnId,
  failedEvidenceDir,
  fixturesRoot,
  MANIFEST_FILE,
  promoteRecording,
  readBundle,
  readIndexedBundle,
  writeBundle,
  writeFailedEvidence,
  type Recording,
} from '../src/fixtures/bundle';
import { checkIndex, indexStateOf, readIndex, rebuildIndex } from '../src/fixtures/bundle-index';
import { caseSourceHash, toolSchemaDigest } from '../src/fixtures/digest';
import { checkBundle, type CurrentState, type Manifest } from '../src/fixtures/manifest';
import {
  replayIssues,
  verdictDifferences,
  verifyReplay,
  type ReplayReport,
} from '../src/fixtures/replay';
import { planMatrix } from '../src/plan';
import { countRows } from '../src/report/index';
import { staleRow } from '../src/rows';
import { assertClean, type ScanOptions } from '../src/scan/index';

const platform = Layer.mergeAll(BunFileSystem.layer, BunPath.layer);
const BARE: ScanOptions = { credentials: [], home: null };

const ROW_ID = 'hn-research__staging__sdk-typescript__haiku-5.5__t1';
const TOOLS: ReadonlyArray<ToolDefinition> = [
  {
    name: 'COMPOSIO_SEARCH_TOOLS',
    description: 'Find tools',
    inputSchema: { type: 'object', properties: { q: { type: 'string' } } },
  },
  {
    name: 'COMPOSIO_MULTI_EXECUTE_TOOL',
    description: 'Run tools',
    inputSchema: { type: 'object' },
  },
];
const SOURCE = {
  id: 'hn-research',
  userTurns: ['Find the story', 'Check the year'],
  session: { toolkits: null, search: true },
  scorerRevision: 1,
};

const turnVerdict = (turn: number, passed: boolean) => ({
  turn,
  passed,
  checks: [
    { id: 'grounded-answer', passed, evidence: passed ? 'cites story 8863' : 'cites nothing' },
  ],
  firstFailedOperation: passed ? null : 'grounded-answer',
});

const recording = (overrides: Partial<Recording> = {}): Recording => ({
  meta: {
    rowId: ROW_ID,
    case: { id: 'hn-research', sourceHash: caseSourceHash(SOURCE) },
    model: { label: 'haiku-5.5', advertisedId: 'claude-haiku-5-5', observedId: 'claude-haiku-5-5' },
    surface: { kind: 'sdk', entryPoint: 'typescript' },
    versions: { sdk: '0.33.0', cli: null, host: null, plugin: null },
    toolSchemaDigest: toolSchemaDigest(TOOLS),
    promptRevisionDigest: 'sha256:rubric-1',
    recordedAt: '2026-12-01T09:00:00.000Z',
    provenance: { batchId: 'batch-live-1', repoSha: 'fd90a9f0f' },
  },
  llm: {
    'turns.json': {
      $comment: 'recorded',
      fixtures: [
        { match: { turnIndex: 0, userMessage: 'Find the story' }, response: { toolCalls: [] } },
        { match: { turnIndex: 1 }, response: { content: 'Story 8863' } },
      ],
    },
  },
  backend: {
    interactions: [
      {
        id: 'b0',
        request: { method: 'POST', path: '/api/v3/tool_router/session' },
        response: { status: 201 },
      },
      {
        id: 'b1',
        request: { method: 'POST', path: '/api/v3/tools/execute' },
        response: { status: 200 },
      },
    ],
  },
  judge: {
    'verdict.json': { fixtures: [{ match: { turnIndex: 0 }, response: { content: '{}' } }] },
  },
  trace: {
    events: [
      { type: 'user', turn: 1, text: 'Find the story' },
      { type: 'final', turn: 1, text: 'Story 8863', ended: 'answered' },
    ],
  },
  verdict: {
    turns: [turnVerdict(1, true), turnVerdict(2, true)],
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
  ...overrides,
});

const inTempDir = <A, E>(
  use: (dir: string) => Effect.Effect<A, E, FileSystem.FileSystem | Path.Path>
): Promise<A> =>
  Effect.runPromise(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const here = yield* path.fromFileUrl(new URL('.', import.meta.url));
      const parent = path.join(here, '..', '.cache', 'test-tmp');

      yield* fs.makeDirectory(parent, { recursive: true });
      const dir = yield* fs.makeTempDirectoryScoped({ directory: parent, prefix: 'bundle-' });

      return yield* use(dir);
    }).pipe(Effect.scoped, Effect.provide(platform))
  );

const writtenManifest = (): Promise<Manifest> =>
  inTempDir(dir => Effect.map(writeBundle(dir, recording(), BARE), written => written.manifest));

describe('the bundle on disk', () => {
  test('a passing recording is written as the documented layout and reads back', async () => {
    const result = await inTempDir(dir =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const written = yield* writeBundle(dir, recording(), BARE);
        const files = (yield* fs.readDirectory(written.dir, { recursive: true })).sort();

        return { written, files, bundle: yield* readBundle(dir, ROW_ID) };
      })
    );

    expect(result.files).toEqual([
      'backend.cassette.json',
      'judge',
      'judge/verdict.json',
      'llm',
      'llm/turns.json',
      'manifest.json',
      'trace.json',
      'verdict.json',
    ]);
    const { manifest } = result.bundle;

    expect(manifest).toEqual(result.written.manifest);
    expect(manifest).toMatchObject({
      format: firstTaskConfig.recording.format,
      rowId: ROW_ID,
      case: { id: 'hn-research', sourceHash: caseSourceHash(SOURCE) },
      model: {
        label: 'haiku-5.5',
        advertisedId: 'claude-haiku-5-5',
        observedId: 'claude-haiku-5-5',
      },
      surface: { kind: 'sdk', entryPoint: 'typescript' },
      versions: { sdk: '0.33.0', cli: null, host: null, plugin: null },
      toolSchemaDigest: toolSchemaDigest(TOOLS),
      promptRevisionDigest: 'sha256:rubric-1',
      recordedAt: '2026-12-01T09:00:00.000Z',
      provenance: { batchId: 'batch-live-1', repoSha: 'fd90a9f0f', recordedBy: 'trusted-live' },
      lastLiveVerdict: {
        status: 'passed',
        turns: [
          { turn: 1, passed: true, failedChecks: [] },
          { turn: 2, passed: true, failedChecks: [] },
        ],
        firstAttempt: true,
        recovered: false,
      },
      turns: {
        llm: ['llm/turns.json#0', 'llm/turns.json#1'],
        backend: ['b0', 'b1'],
        judge: ['judge/verdict.json#0'],
      },
    });
    expect(manifest.files.map(file => file.path)).toEqual([
      'backend.cassette.json',
      'judge/verdict.json',
      'llm/turns.json',
      'trace.json',
      'verdict.json',
    ]);
    expect(result.bundle.present).toEqual(manifest.turns);
    expect(result.bundle.llm['turns.json']).toEqual(recording().llm['turns.json']);
    expect(result.bundle.backend).toEqual(recording().backend);
    expect(result.bundle.trace).toEqual(recording().trace);
    // The live verdict is its own file, marked as live, apart from anything replay computes.
    expect(result.bundle.verdict).toMatchObject({
      source: 'live',
      batchId: 'batch-live-1',
      passed: true,
    });
    expect(result.bundle.verdict.turns).toEqual(recording().verdict.turns);
    expect(aimockTurnId('llm', 'turns.json', 1)).toBe('llm/turns.json#1');
  });

  test('secrets and personal data are scrubbed before anything is written', async () => {
    const key = 'sk-' + 'ant-' + 'k9'.repeat(20);
    const dirty = recording({
      backend: {
        interactions: [
          {
            id: 'b0',
            request: {
              headers: { 'x-api-key': 'opaque-project-key-value', accept: 'application/json' },
            },
            response: {
              status: 200,
              body: { author: 'someone@example.com', cwd: '/Users/someone/repo' },
            },
          },
        ],
      },
      trace: {
        events: [
          { type: 'user', turn: 1, text: 'Find the story' },
          {
            type: 'tool',
            turn: 1,
            callId: 'c1',
            name: 'shell',
            arguments: { command: 'env' },
            outcome: 'executed',
            exitCode: 0,
            result: 'ANTHROPIC_API_KEY=' + key,
            resultBytes: 60,
            ms: 12,
          },
        ],
      },
    });
    const result = await inTempDir(dir =>
      Effect.gen(function* () {
        const written = yield* writeBundle(dir, dirty, BARE);

        yield* assertClean({ tree: written.dir }, BARE);
        return yield* readBundle(dir, ROW_ID);
      })
    );

    expect(JSON.stringify(result)).not.toContain(key);
    expect(result.backend.interactions[0]).toEqual({
      id: 'b0',
      request: { headers: { 'x-api-key': '<redacted:header>', accept: 'application/json' } },
      response: { status: 200, body: { author: '<redacted:email>', cwd: '<home>/repo' } },
    });
    expect(result.trace.events[1]).toMatchObject({
      result: 'ANTHROPIC_API_KEY=<redacted:anthropic-key>',
    });
  });

  test('a recording whose live verdict failed is accepted, with the failed verdict kept', async () => {
    const failing = recording({
      verdict: {
        ...recording().verdict,
        turns: [turnVerdict(1, true), turnVerdict(2, false)],
        firstAttempt: false,
      },
    });
    const result = await inTempDir(dir =>
      Effect.gen(function* () {
        const written = yield* promoteRecording(dir, failing, BARE);

        return {
          manifest: written.manifest,
          bundle: yield* readBundle(dir, ROW_ID),
          indexed: yield* indexStateOf(dir, ROW_ID),
        };
      })
    );

    expect(result.manifest.lastLiveVerdict).toEqual({
      status: 'failed',
      turns: [
        { turn: 1, passed: true, failedChecks: [] },
        { turn: 2, passed: false, failedChecks: ['grounded-answer'] },
      ],
      firstAttempt: false,
      recovered: false,
    });
    expect(result.bundle.verdict.passed).toBe(false);
    expect(result.bundle.verdict.turns.map(turn => turn.passed)).toEqual([true, false]);
    expect(result.indexed).toBe('ok');
  });

  test('a manifest whose verdict disagrees with verdict.json fails the read', async () => {
    const error = await inTempDir(dir =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const written = yield* writeBundle(dir, recording(), BARE);
        const file = path.join(written.dir, 'manifest.json');
        const manifest = JSON.parse(yield* fs.readFileString(file));

        manifest.lastLiveVerdict.status = 'failed';
        yield* fs.writeFileString(file, JSON.stringify(manifest, null, 2) + '\n');
        return yield* Effect.flip(readBundle(dir, ROW_ID));
      })
    );

    expect(error).toMatchObject({ kind: 'corrupt', path: 'manifest.json' });
    expect(error.message).toContain('disagrees with verdict.json');
  });

  test('a file the manifest does not list fails the read, wherever it sits', async () => {
    const result = await inTempDir(dir =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const written = yield* writeBundle(dir, recording(), BARE);
        // A fixture file AIMock would load before the listed one, and serve in its place.
        const shadow = path.join(written.dir, 'judge', 'aaa-shadow.json');

        yield* fs.writeFileString(shadow, JSON.stringify({ fixtures: [] }));
        const inChannel = yield* Effect.flip(readBundle(dir, ROW_ID));

        yield* fs.remove(shadow);
        yield* fs.writeFileString(path.join(written.dir, 'notes.txt'), 'x');
        const atTop = yield* Effect.flip(readBundle(dir, ROW_ID));

        return { inChannel, atTop };
      })
    );

    expect(result.inChannel).toMatchObject({ kind: 'corrupt', path: 'judge/aaa-shadow.json' });
    expect(result.inChannel.message).toContain('not listed in the manifest');
    expect(result.atTop).toMatchObject({ kind: 'corrupt', path: 'notes.txt' });
  });

  test('a recording with no graded turn is refused as a bundle and kept as failed evidence', async () => {
    const failing = recording({
      verdict: { ...recording().verdict, turns: [], firstAttempt: false },
    });
    const result = await inTempDir(dir =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const fixtures = path.join(dir, 'fixtures');
        const results = path.join(dir, 'results');
        const refused = yield* Effect.flip(writeBundle(fixtures, failing, BARE));
        const promoted = yield* Effect.flip(promoteRecording(fixtures, failing, BARE));
        const evidence = yield* writeFailedEvidence(results, failing, BARE);
        const expectedDir = yield* failedEvidenceDir(results, 'batch-live-1', ROW_ID);

        return {
          refused,
          promoted,
          evidence,
          expectedDir,
          relative: path.relative(dir, evidence.dir).split(path.sep).join('/'),
          files: (yield* fs.readDirectory(evidence.dir)).sort(),
          fixturesExists: yield* fs.exists(path.join(fixtures, ROW_ID)),
          // Pointing the reader straight at the evidence must not turn it into a recording.
          readEvidence: yield* Effect.flip(readBundle(path.dirname(evidence.dir), ROW_ID)),
          readFixtures: yield* Effect.flip(readBundle(fixtures, ROW_ID)),
        };
      })
    );

    expect(result.refused).toMatchObject({ _tag: 'first-task/BundleError', kind: 'not-graded' });
    expect(result.promoted).toMatchObject({ kind: 'not-graded' });
    expect(result.fixturesExists).toBe(false);
    expect(result.evidence.dir).toBe(result.expectedDir);
    expect(result.relative).toBe('results/batch-live-1/failed-evidence/' + ROW_ID);
    expect(result.files).toEqual([
      'backend.cassette.json',
      'evidence.json',
      'judge',
      'llm',
      'trace.json',
      'verdict.json',
    ]);
    expect(result.readEvidence.kind).toBe('failed-evidence');
    expect(result.readFixtures.kind).toBe('not-found');
  });

  test('a file that was edited or removed after recording fails the read', async () => {
    const result = await inTempDir(dir =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const written = yield* writeBundle(dir, recording(), BARE);
        const turns = path.join(written.dir, 'llm', 'turns.json');
        const original = yield* fs.readFileString(turns);

        yield* fs.writeFileString(turns, original.replace('Story 8863', 'Story 1'));
        const edited = yield* Effect.flip(readBundle(dir, ROW_ID));

        yield* fs.remove(turns);
        const removed = yield* Effect.flip(readBundle(dir, ROW_ID));

        yield* fs.writeFileString(turns, original);
        yield* fs.writeFileString(path.join(written.dir, 'manifest.json'), '{"format":1}');
        const malformed = yield* Effect.flip(readBundle(dir, ROW_ID));

        return { edited, removed, malformed };
      })
    );

    expect(result.edited).toMatchObject({ kind: 'corrupt', path: 'llm/turns.json' });
    expect(result.removed).toMatchObject({ kind: 'corrupt', path: 'llm/turns.json' });
    expect(result.malformed).toMatchObject({ kind: 'malformed', path: 'manifest.json' });
  });

  test('names that could leave the bundle directory are refused', async () => {
    const result = await inTempDir(dir =>
      Effect.gen(function* () {
        const outside = yield* Effect.flip(
          writeBundle(dir, recording({ llm: { '../escape.json': { fixtures: [] } } }), BARE)
        );
        const badRow = yield* Effect.flip(
          writeBundle(dir, recording({ meta: { ...recording().meta, rowId: '../other' } }), BARE)
        );
        const read = yield* Effect.flip(readBundle(dir, '..'));

        return { outside, badRow, read };
      })
    );

    expect(result.outside).toMatchObject({ kind: 'invalid-name', path: 'llm/../escape.json' });
    expect(result.badRow).toMatchObject({ kind: 'invalid-name' });
    expect(result.read.kind).toBe('invalid-name');
  });
});

describe('the index', () => {
  test('promoting lists the bundle, and a lost bundle is named for recovery', async () => {
    const second = ROW_ID.replace('__t1', '__t2');
    const result = await inTempDir(dir =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const empty = yield* readIndex(dir);

        yield* promoteRecording(dir, recording(), BARE);
        yield* promoteRecording(
          dir,
          recording({ meta: { ...recording().meta, rowId: second } }),
          BARE
        );
        const index = yield* readIndex(dir);
        const intact = yield* checkIndex(dir);

        // A cache eviction or a partial checkout: one bundle is gone, one appeared unindexed.
        yield* fs.remove(path.join(dir, second), { recursive: true });
        const third = ROW_ID.replace('__t1', '__t3');

        yield* writeBundle(dir, recording({ meta: { ...recording().meta, rowId: third } }), BARE);
        yield* writeBundle(
          dir,
          recording({ meta: { ...recording().meta, recordedAt: '2026-12-02T09:00:00.000Z' } }),
          BARE
        );
        const damaged = yield* checkIndex(dir);
        const rebuilt = yield* rebuildIndex(dir);

        return { empty, index, intact, damaged, rebuilt, third, after: yield* checkIndex(dir) };
      })
    );

    expect(result.empty.bundles).toEqual([]);
    expect(result.index.format).toBe(firstTaskConfig.recording.format);
    expect(result.index.bundles.map(entry => entry.rowId)).toEqual([ROW_ID, second]);
    expect(result.index.bundles[0]).toMatchObject({
      caseId: 'hn-research',
      caseSourceHash: caseSourceHash(SOURCE),
      surface: 'sdk-typescript',
      model: 'haiku-5.5',
      recordedAt: '2026-12-01T09:00:00.000Z',
      files: 5,
    });
    expect(result.intact).toEqual({ missing: [], unindexed: [], changed: [] });
    expect(result.damaged).toEqual({
      missing: [second],
      unindexed: [result.third],
      changed: [ROW_ID],
    });
    expect(result.rebuilt.bundles.map(entry => entry.rowId)).toEqual([ROW_ID, result.third]);
    expect(result.after).toEqual({ missing: [], unindexed: [], changed: [] });
  });

  test('loads the approved manifest even if it changes after the index check reads it', async () => {
    const result = await inTempDir(root =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const { dir, manifest } = yield* promoteRecording(root, recording(), BARE);
        const file = path.join(dir, MANIFEST_FILE);
        const edited = { ...manifest, recordedAt: '2026-12-02T09:00:00.000Z' };
        const checked = yield* readIndexedBundle(root, ROW_ID).pipe(
          Effect.provideService(FileSystem.FileSystem, {
            ...fs,
            readFileString: (name, encoding) =>
              fs
                .readFileString(name, encoding)
                .pipe(
                  Effect.tap(() =>
                    name === file ? fs.writeFileString(file, JSON.stringify(edited)) : Effect.void
                  )
                ),
          })
        );

        return { checked, stateAfterEdit: yield* indexStateOf(root, ROW_ID), manifest };
      })
    );

    expect(result.stateAfterEdit).toBe('changed');
    expect(result.checked.state).toBe('ok');

    if (result.checked.state !== 'ok') throw new Error('expected an indexed bundle');

    expect(Result.isSuccess(result.checked.bundle)).toBe(true);

    if (Result.isFailure(result.checked.bundle)) throw result.checked.bundle.failure;

    expect(result.checked.bundle.success.manifest).toEqual(result.manifest);
  });

  test('the fixtures directory comes from the config', async () => {
    const root = await Effect.runPromise(fixturesRoot('/pkg').pipe(Effect.provide(platform)));

    expect(root).toBe('/pkg/' + firstTaskConfig.recording.fixturesDir);
  });
});

describe('checkBundle', () => {
  const current = (manifest: Manifest, overrides: Partial<CurrentState> = {}): CurrentState => ({
    now: '2026-12-03T09:00:00.000Z',
    caseSourceHash: manifest.case.sourceHash,
    toolSchemaDigest: manifest.toolSchemaDigest,
    sdkVersion: manifest.versions.sdk,
    modelAdvertisedId: manifest.model?.advertisedId ?? null,
    allowExpired: false,
    ...overrides,
  });

  const codes = (manifest: Manifest, overrides: Partial<CurrentState>): ReadonlyArray<string> => {
    const result = checkBundle(manifest, current(manifest, overrides));

    return result.status === 'fresh' ? [] : result.reasons.map(reason => reason.code);
  };

  test('a bundle whose sources are unchanged is fresh', async () => {
    const manifest = await writtenManifest();

    expect(checkBundle(manifest, current(manifest))).toEqual({ status: 'fresh' });
    expect(
      checkBundle(manifest, current(manifest, { now: new Date('2026-12-22T08:59:59.000Z') }))
    ).toEqual({
      status: 'fresh',
    });
  });

  test('each change makes it stale, with its own reason', async () => {
    const manifest = await writtenManifest();

    expect(codes(manifest, { format: manifest.format + 1 })).toEqual(['format-changed']);
    expect(codes(manifest, { caseSourceHash: 'sha256:other' })).toEqual(['case-source-changed']);
    expect(codes(manifest, { toolSchemaDigest: 'sha256:other' })).toEqual(['tool-schema-changed']);
    expect(codes(manifest, { sdkVersion: '0.34.0' })).toEqual(['sdk-version-changed']);
    expect(codes(manifest, { modelAdvertisedId: 'claude-haiku-5-5-20261201' })).toEqual([
      'model-id-changed',
    ]);
    expect(codes(manifest, { now: '2026-12-22T09:00:00.001Z' })).toEqual(['too-old']);
    expect(codes(manifest, { cliVersion: '0.6.6' })).toEqual(['cli-version-changed']);
    expect(codes(manifest, { hostVersion: '2.1.336' })).toEqual(['host-version-changed']);
    expect(codes(manifest, { pluginVersion: 'abc' })).toEqual(['plugin-version-changed']);
    expect(codes(manifest, { promptRevisionDigest: 'sha256:rubric-2' })).toEqual([
      'prompt-revision-changed',
    ]);
  });

  test('a recording dated ahead of the clock is stale instead of never ageing out', async () => {
    const manifest = { ...(await writtenManifest()), recordedAt: '2099-01-01T00:00:00.000Z' };

    expect(codes(manifest, {})).toEqual(['recorded-in-future']);
    // A few minutes of clock skew between the recorder and the replayer are not the future.
    const skewed = { ...manifest, recordedAt: '2026-12-03T09:04:00.000Z' };

    expect(codes(skewed, {})).toEqual([]);
  });

  test('the age limit is the one in the config', async () => {
    const manifest = await writtenManifest();
    const days = firstTaskConfig.recording.maxAgeDays;

    const at = (offsetMs: number) =>
      new Date(Date.parse(manifest.recordedAt) + days * 24 * 60 * 60 * 1000 + offsetMs);

    expect(codes(manifest, { now: at(0) })).toEqual([]);
    expect(codes(manifest, { now: at(1) })).toEqual(['too-old']);
    expect(codes(manifest, { now: 'not a date' })).toEqual(['too-old']);
  });

  test('every reason is listed, not only the first', async () => {
    const manifest = await writtenManifest();
    const result = checkBundle(
      manifest,
      current(manifest, {
        format: 2,
        caseSourceHash: 'sha256:other',
        toolSchemaDigest: null,
        sdkVersion: '0.34.0',
        modelAdvertisedId: null,
        now: '2027-06-01T00:00:00.000Z',
      })
    );

    expect(result.status).toBe('stale');

    if (result.status !== 'stale') return;

    expect(result.reasons.map(reason => reason.code)).toEqual([
      'format-changed',
      'case-source-changed',
      'tool-schema-changed',
      'sdk-version-changed',
      'model-id-changed',
      'too-old',
    ]);
    expect(result.reasons[3]?.detail).toBe(
      'SDK version was 0.33.0 when recorded and is 0.34.0 now'
    );
  });

  test('a recording of a case whose source changed is stale and cannot count as a pass', async () => {
    const manifest = await writtenManifest();
    // The request text of the case was edited after the recording was made.
    const edited = caseSourceHash({
      ...SOURCE,
      userTurns: ['Find the story about Dropbox', 'Check the year'],
    });

    expect(edited).not.toBe(manifest.case.sourceHash);
    const result = checkBundle(manifest, current(manifest, { caseSourceHash: edited }));

    expect(result.status).toBe('stale');

    if (result.status !== 'stale') return;

    expect(result.reasons).toEqual([
      {
        code: 'case-source-changed',
        detail:
          'source of hn-research (prompt, session or grader) was ' +
          manifest.case.sourceHash +
          ' when recorded and is ' +
          edited +
          ' now',
      },
    ]);
    // The recorded live verdict passed; the row the replay batch writes for it does not.
    expect(manifest.lastLiveVerdict.status).toBe('passed');
    const variant = planMatrix([
      { id: 'hn-research', split: 'dev', needsModel: true },
    ]).variants.find(candidate => candidate.rowId === ROW_ID);

    if (variant === undefined) throw new Error('the plan lacks the recorded variant');

    const row = staleRow(
      variant,
      {
        batchId: 'replay-1',
        startedAt: '2026-12-03T09:00:00.000Z',
        mode: 'replay',
        repoSha: 'abc',
        caseSourceHash: edited,
      },
      result.reasons.map(reason => reason.detail)
    );

    expect(row.status).toBe('stale');
    expect(countRows([row])).toMatchObject({ planned: 1, passed: 0, executed: 0, stale: 1 });
  });

  test('digests ignore key order and tool order, and notice a changed schema', () => {
    const reordered: ReadonlyArray<ToolDefinition> = [
      {
        inputSchema: { type: 'object' },
        description: 'Run tools',
        name: 'COMPOSIO_MULTI_EXECUTE_TOOL',
      },
      {
        name: 'COMPOSIO_SEARCH_TOOLS',
        description: 'Find tools',
        inputSchema: { properties: { q: { type: 'string' } }, type: 'object' },
      },
    ];

    expect(toolSchemaDigest(reordered)).toBe(toolSchemaDigest(TOOLS));
    const changed = TOOLS.map(tool =>
      tool.name === 'COMPOSIO_SEARCH_TOOLS' ? { ...tool, description: 'Find tools quickly' } : tool
    );

    expect(toolSchemaDigest(changed)).not.toBe(toolSchemaDigest(TOOLS));
    expect(caseSourceHash({ ...SOURCE, scorerRevision: 2 })).not.toBe(caseSourceHash(SOURCE));
  });
});

describe('verifyReplay', () => {
  const expectation = {
    manifest: {
      rowId: ROW_ID,
      turns: {
        llm: ['llm/turns.json#0', 'llm/turns.json#1'],
        backend: ['b0', 'b1'],
        judge: ['judge/verdict.json#0'],
      },
    },
    present: {
      llm: ['llm/turns.json#0', 'llm/turns.json#1'],
      backend: ['b0', 'b1'],
      judge: ['judge/verdict.json#0'],
    },
  };
  const exact: ReplayReport = {
    llm: { served: ['llm/turns.json#0', 'llm/turns.json#1'], unmatched: [] },
    backend: { served: ['b0', 'b1'], unmatched: [] },
    judge: { served: ['judge/verdict.json#0'], unmatched: [] },
  };

  const fails = (report: ReplayReport, bundle = expectation) =>
    Effect.runPromise(Effect.flip(verifyReplay(bundle, report)));

  test('a replay that served every recorded turn once passes', async () => {
    expect(replayIssues(expectation, exact)).toEqual([]);
    await Effect.runPromise(verifyReplay(expectation, exact));
  });

  test('an unused turn fails', async () => {
    const error = await fails({ ...exact, llm: { served: ['llm/turns.json#0'], unmatched: [] } });

    expect(error._tag).toBe('first-task/ReplayMismatch');
    expect(error.issues).toEqual([{ channel: 'llm', kind: 'unused', turn: 'llm/turns.json#1' }]);
    expect(error.message).toContain('unused llm turn llm/turns.json#1');
  });

  test('an unmatched request fails', async () => {
    const error = await fails({
      ...exact,
      backend: { served: ['b0', 'b1'], unmatched: ['POST /api/v3/tools/execute (third call)'] },
    });

    expect(error.issues).toEqual([
      { channel: 'backend', kind: 'unmatched', turn: 'POST /api/v3/tools/execute (third call)' },
    ]);
  });

  test('a turn the manifest lists and the files lack is missing', async () => {
    const truncated = { ...expectation, present: { ...expectation.present, judge: [] } };
    const error = await fails({ ...exact, judge: { served: [], unmatched: [] } }, truncated);

    expect(error.issues).toEqual([
      { channel: 'judge', kind: 'missing', turn: 'judge/verdict.json#0' },
    ]);
  });

  test('a replayer that reports nothing leaves every turn unused', async () => {
    const error = await fails({});

    expect(error.issues.map(issue => issue.kind)).toEqual([
      'unused',
      'unused',
      'unused',
      'unused',
      'unused',
    ]);
  });

  test('a turn served twice, or one that is not part of the bundle, fails', async () => {
    const error = await fails({
      ...exact,
      llm: {
        served: ['llm/turns.json#0', 'llm/turns.json#1', 'llm/turns.json#1', 'llm/other.json#0'],
        unmatched: [],
      },
    });

    expect(error.issues).toEqual([
      { channel: 'llm', kind: 'duplicate', turn: 'llm/turns.json#1' },
      { channel: 'llm', kind: 'foreign', turn: 'llm/other.json#0' },
    ]);
  });

  test('a turn the files or the replayer hold and the manifest does not list fails', async () => {
    const extraInFile = {
      ...expectation,
      present: { ...expectation.present, llm: [...expectation.present.llm, 'llm/turns.json#2'] },
    };

    expect((await fails(exact, extraInFile)).issues).toEqual([
      { channel: 'llm', kind: 'unlisted', turn: 'llm/turns.json#2' },
    ]);
    const loadedByReplayer = await fails({
      ...exact,
      judge: {
        served: ['judge/verdict.json#0'],
        unmatched: [],
        loaded: ['judge/verdict.json#0', '000-shadow'],
      },
    });

    expect(loadedByReplayer.issues).toEqual([
      { channel: 'judge', kind: 'unlisted', turn: '000-shadow' },
    ]);
    expect(loadedByReplayer.message).toContain('unlisted judge turn 000-shadow');
  });

  test('the replayed verdict has to be the last live one, passed or failed', async () => {
    const funnel = {
      setup: true,
      discovery: true,
      correctTool: true,
      execution: true,
      groundedAnswer: false,
    };
    const live = {
      passed: false,
      turns: [turnVerdict(1, true), turnVerdict(2, false)],
      firstAttempt: false,
      recovered: false,
      funnel,
    };
    const bundle = { ...expectation, verdict: live };

    expect(verdictDifferences(live, live)).toEqual([]);
    await Effect.runPromise(verifyReplay(bundle, exact, live));

    const nowPasses = { turns: [turnVerdict(1, true), turnVerdict(2, true)] };
    const error = await Effect.runPromise(Effect.flip(verifyReplay(bundle, exact, nowPasses)));

    expect(error.issues).toEqual([]);
    expect(error.verdict).toEqual([
      'turn 2 failed live (grounded-answer) and passed in the replay (no failed check)',
    ]);

    const otherCheck = {
      turns: [
        turnVerdict(1, true),
        {
          ...turnVerdict(2, false),
          checks: [{ id: 'cites-comment', passed: false, evidence: 'no link' }],
        },
      ],
    };

    expect(verdictDifferences(live, otherCheck)).toEqual([
      'turn 2 failed live (grounded-answer) and failed in the replay (cites-comment)',
    ]);
    // A diagnostic check never decides a verdict, so it is not part of the comparison.
    const withDiagnostic = {
      turns: [
        {
          ...turnVerdict(1, true),
          checks: [{ id: 'fast', passed: false, evidence: 'slow', diagnostic: true }],
        },
        turnVerdict(2, false),
      ],
    };

    expect(verdictDifferences(live, withDiagnostic)).toEqual([]);
    expect(verdictDifferences(live, null)).toEqual(['the replay produced no verdict']);
    expect(verdictDifferences(live, { turns: [turnVerdict(1, true)] })).toEqual([
      'the live run graded 2 turn(s) and the replay 1',
    ]);
  });

  test('the headline the row reports is compared too, as `regrade` compares it', () => {
    const live = {
      passed: true,
      turns: [turnVerdict(1, true), turnVerdict(2, true)],
      firstAttempt: true,
      recovered: false,
      funnel: {
        setup: true,
        discovery: true,
        correctTool: true,
        execution: true,
        groundedAnswer: true,
      },
    };

    // Same per-turn verdicts, different headline: this is what the replay path used to ignore.
    expect(
      verdictDifferences(live, {
        turns: live.turns,
        firstAttempt: false,
        recovered: true,
        funnel: { ...live.funnel, discovery: null },
      })
    ).toEqual([
      "the live run's firstAttempt was true and the replay's is false",
      "the live run's recovered was false and the replay's is true",
      'the funnel step discovery reached live and not reached in the replay',
    ]);
    // A caller that holds only per-turn verdicts compares only those.
    expect(verdictDifferences(live, { turns: live.turns })).toEqual([]);
  });

  test('a bundle read from disk is checked the same way', async () => {
    const error = await inTempDir(dir =>
      Effect.gen(function* () {
        yield* writeBundle(dir, recording(), BARE);
        const bundle = yield* readBundle(dir, ROW_ID);

        yield* verifyReplay(bundle, exact);
        return yield* Effect.flip(
          verifyReplay(bundle, {
            ...exact,
            judge: { served: [], unmatched: ['POST /v1/messages (judge)'] },
          })
        );
      })
    );

    expect(error.issues).toEqual([
      { channel: 'judge', kind: 'unused', turn: 'judge/verdict.json#0' },
      { channel: 'judge', kind: 'unmatched', turn: 'POST /v1/messages (judge)' },
    ]);
  });
});
