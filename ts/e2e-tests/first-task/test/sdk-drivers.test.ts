/**
 * The three SDK entry points, each as its own process, against cassettes recorded from
 * staging. No key and no backend are involved; the pinned SDK artifacts must be installable
 * (npm, uv) the first time, after which they are served from the local caches.
 *
 * Re-record with: keyshroud run --only COMPOSIO_API_KEY -- bun run src/sdk/record-fixture.ts
 */
import * as BunServices from '@effect/platform-bun/BunServices';
import { describe, expect, test } from 'bun:test';
import { Effect, type FileSystem, type Path, Schema, type Scope } from 'effect';
import {
  Cassette,
  type RecorderReport,
  REPLAY_MISS_STATUS,
  startBackendRecorder,
} from '../src/backend/recorder';
import { effectiveSdkEntryPoint, firstTaskConfig, type SdkEntryPointConfig } from '../src/config';
import { classifyDriverFailure, describeArtifact, SdkDriverLive } from '../src/sdk/driver';
import {
  backendOnlyEndpoints,
  FIXTURE_ITEM_ID,
  FIXTURE_SESSION,
  FIXTURE_USER_ID,
  fixtureCassettePath,
  type FixtureJourneyResult,
  type HackerNewsItem,
  hackerNewsItemIn,
  REPLAY_PROJECT_KEY,
  runFixtureJourney,
} from '../src/sdk/fixture-journey';
import { SdkDriver } from '../src/services';

const FIXTURES = `${import.meta.dirname}/fixtures/backend`;
/** Covers a cold start: the first run installs the artifact. */
const TIMEOUT_MS = 300_000;

// PR replay sets FIRST_TASK_SDK_SOURCE=checkout, so the artifact that runs is the effective one.
const entryPoints = firstTaskConfig.sdkEntryPoints.map(entry => effectiveSdkEntryPoint(entry));

const run = <A, E>(
  effect: Effect.Effect<A, E, Scope.Scope | FileSystem.FileSystem | Path.Path>
): Promise<A> => Effect.runPromise(effect.pipe(Effect.scoped, Effect.provide(BunServices.layer)));

/** Runs `body` with a driver pointed at a replay of `cassette`; the driver exits first. */
const withReplay = <A, E>(
  cassette: string | Cassette,
  body: Effect.Effect<A, E, SdkDriver | Scope.Scope>
) =>
  Effect.gen(function* () {
    const recorder = yield* startBackendRecorder({ mode: 'replay', cassette });
    const value = yield* body.pipe(
      Effect.scoped,
      Effect.provide(SdkDriverLive),
      Effect.provide(
        backendOnlyEndpoints({
          mode: 'replay',
          composioBaseUrl: recorder.baseUrl,
          projectKey: REPLAY_PROJECT_KEY,
        })
      )
    );

    return { value, report: yield* recorder.finish(), baseUrl: recorder.baseUrl };
  });

interface Journey {
  readonly result: FixtureJourneyResult;
  readonly item: HackerNewsItem | null;
  readonly report: RecorderReport;
  readonly baseUrl: string;
}

const journeys = new Map<string, Promise<Journey>>();

/** Each entry point runs the journey once; the cross-entry-point comparison reuses the results. */
const journeyOf = (entryPoint: SdkEntryPointConfig): Promise<Journey> => {
  const existing = journeys.get(entryPoint.id);

  if (existing !== undefined) return existing;

  const started = run(
    Effect.gen(function* () {
      const { value, report, baseUrl } = yield* withReplay(
        fixtureCassettePath(FIXTURES, entryPoint.id),
        runFixtureJourney(entryPoint)
      );
      const item = yield* hackerNewsItemIn(value.multiExecute, FIXTURE_ITEM_ID);

      return { result: value, item, report, baseUrl };
    })
  );

  journeys.set(entryPoint.id, started);
  return started;
};

const loadCassette = (entryPoint: SdkEntryPointConfig) =>
  Effect.flatMap(
    Effect.promise(() => Bun.file(fixtureCassettePath(FIXTURES, entryPoint.id)).text()),
    Schema.decodeUnknownEffect(Schema.fromJsonString(Cassette))
  );

describe('fixture journey over a recorded cassette', () => {
  for (const entryPoint of entryPoints) {
    test(
      `${entryPoint.id}: open, tools, search, multi-execute, close`,
      async () => {
        const { result, item, report, baseUrl } = await journeyOf(entryPoint);
        const artifact = await Effect.runPromise(describeArtifact(entryPoint));

        expect(result.info.userId).toBe(FIXTURE_USER_ID);
        expect(result.info.sessionId).toMatch(/^trs_/);
        expect(result.info.artifact).toBe(entryPoint.artifact.kind);
        expect(result.info.sdkName).toBe(entryPoint.artifact.package);
        expect(result.info.sdkVersion).toBe(artifact.version);
        expect(new URL(result.info.effectiveBaseUrl).origin).toBe(baseUrl);

        const names = result.tools.map(tool => tool.name);

        expect(names).toContain('COMPOSIO_SEARCH_TOOLS');
        expect(names).toContain('COMPOSIO_MULTI_EXECUTE_TOOL');

        for (const tool of result.tools) {
          expect(tool.description.length).toBeGreaterThan(0);
          expect(tool.inputSchema['type']).toBe('object');
        }

        expect(result.search.successful).toBe(true);
        expect(result.search.content).toContain('HACKERNEWS_GET_ITEM');
        expect(result.multiExecute.successful).toBe(true);
        expect(item).toMatchObject({ id: FIXTURE_ITEM_ID, type: 'story', by: 'dhouston' });

        // The driver deleted its session on the way out, so nothing recorded is left over.
        expect(report.unmatched).toEqual([]);
        expect(report.unused).toEqual([]);
        expect(report.exchanges).toBe(5);
      },
      TIMEOUT_MS
    );
  }

  test(
    'the entry points expose the same tools and return the same record',
    async () => {
      const all = await Promise.all(entryPoints.map(journeyOf));
      const [first, ...rest] = all;

      for (const other of rest) {
        expect(other.result.tools).toEqual(first?.result.tools ?? []);
        expect(other.item).toEqual(first?.item ?? null);
      }
    },
    TIMEOUT_MS
  );
});

describe('failures', () => {
  for (const entryPoint of entryPoints) {
    test(
      `${entryPoint.id}: an unrecorded request fails the driver once and is reported`,
      async () => {
        const { value, report } = await run(
          withReplay(
            fixtureCassettePath(FIXTURES, entryPoint.id),
            Effect.gen(function* () {
              const driver = yield* SdkDriver;

              return yield* driver
                .open(entryPoint, { ...FIXTURE_SESSION, userId: 'first-task-not-recorded' })
                .pipe(Effect.flip);
            })
          )
        );

        expect(value._tag).toBe('first-task/SdkDriverError');
        expect(value.entryPoint).toBe(entryPoint.id);
        expect(value.operation).toBe('open');
        expect(value.message).toContain(String(REPLAY_MISS_STATUS));
        // One request, not a retry storm: the SDK honoured the proxy's no-retry header.
        expect(report.unmatched).toHaveLength(1);
        expect(report.unmatched[0]).toMatchObject({
          method: 'POST',
          reason: 'no-recorded-exchange',
        });
        expect(report.unused).toHaveLength(5);
      },
      TIMEOUT_MS
    );

    test(
      `${entryPoint.id}: a tool the backend refuses comes back as a failed outcome`,
      async () => {
        const { value, report } = await run(
          Effect.gen(function* () {
            const recorded = yield* loadCassette(entryPoint);
            const [create, , , , remove] = recorded.exchanges;

            if (create === undefined || remove === undefined) {
              return yield* Effect.die('the recorded cassette is shorter than the journey');
            }

            const sessionPath = remove.path;
            const refused: Cassette = {
              ...recorded,
              exchanges: [
                create,
                {
                  method: 'POST',
                  path: `${sessionPath}/execute`,
                  query: '',
                  requestBody: { json: { tool_slug: 'HACKERNEWS_NO_SUCH_TOOL', arguments: {} } },
                  status: 404,
                  responseHeaders: { 'content-type': 'application/json' },
                  responseBody: {
                    json: {
                      error: {
                        message: 'Tool HACKERNEWS_NO_SUCH_TOOL not found',
                        slug: 'Tool_ToolNotFound',
                        status: 404,
                      },
                    },
                  },
                },
                remove,
              ],
            };

            return yield* withReplay(
              refused,
              Effect.gen(function* () {
                const driver = yield* SdkDriver;
                const session = yield* driver.open(entryPoint, FIXTURE_SESSION);

                return yield* session.execute('HACKERNEWS_NO_SUCH_TOOL', {});
              })
            );
          })
        );

        expect(value.successful).toBe(false);
        expect(value.content).toContain('404');
        expect(value.content).toContain('HACKERNEWS_NO_SUCH_TOOL');
        expect(report.unmatched).toEqual([]);
        expect(report.unused).toEqual([]);
      },
      TIMEOUT_MS
    );

    test(
      `${entryPoint.id}: refuses to start without a base URL and says why`,
      async () => {
        const error = await run(
          Effect.gen(function* () {
            const driver = yield* SdkDriver;

            return yield* driver.open(entryPoint, FIXTURE_SESSION).pipe(Effect.flip);
          }).pipe(
            Effect.scoped,
            Effect.provide(SdkDriverLive),
            Effect.provide(
              backendOnlyEndpoints({
                mode: 'replay',
                composioBaseUrl: '',
                projectKey: REPLAY_PROJECT_KEY,
              })
            )
          )
        );

        expect(error._tag).toBe('first-task/SdkDriverError');
        expect(error.message).toContain('exited with code 78');
        expect(error.message).toContain('COMPOSIO_BASE_URL is not set');
      },
      TIMEOUT_MS
    );
  }
});

describe('classifyDriverFailure', () => {
  const failure = (status: number | null, name = 'Error', message = '') => ({
    name,
    message,
    status,
    body: null,
  });

  test('a refused request belongs to the tool call', () => {
    for (const status of [400, 403, 404, 409, 422]) {
      expect(classifyDriverFailure(failure(status))).toBe('tool-error');
    }

    expect(classifyDriverFailure(failure(null, 'ValidationError', 'id is required'))).toBe(
      'tool-error'
    );
  });

  test('authentication, limits, server errors and lost connections do not', () => {
    for (const status of [401, 408, 429, 500, 502, REPLAY_MISS_STATUS]) {
      expect(classifyDriverFailure(failure(status))).toBe('infrastructure');
    }

    expect(classifyDriverFailure(failure(null, 'APIConnectionError', 'Connection error.'))).toBe(
      'infrastructure'
    );
    expect(classifyDriverFailure(failure(null, 'APITimeoutError', 'Request timed out.'))).toBe(
      'infrastructure'
    );
  });
});

describe('describeArtifact', () => {
  test('labels every configured entry point with a version', async () => {
    const labels = await Effect.runPromise(Effect.forEach(entryPoints, describeArtifact));

    for (const [index, label] of labels.entries()) {
      const artifact = entryPoints[index]?.artifact;

      expect(label.kind).toBe(artifact?.kind ?? 'published');
      expect(label.version).toMatch(/^\d+\.\d+\.\d+/);

      if (artifact?.kind === 'published') {
        expect(label.version).toBe(artifact.version);
        expect(label.source).toBe(artifact.registry);
      } else {
        expect(label.source).toBe(artifact?.path ?? '');
      }
    }
  });
});
