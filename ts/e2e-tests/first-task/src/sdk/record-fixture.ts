/**
 * Records the SDK driver fixtures from staging, one cassette per entry point:
 *
 *   keyshroud run --only COMPOSIO_API_KEY -- bun run src/sdk/record-fixture.ts [entry-point ...]
 *
 * Each entry point runs the fixture journey through the recording proxy against the
 * configured backend, and the scrubbed cassette lands in `test/fixtures/backend/`. The
 * cassette is committed, so it goes through the suite's scanner like a replay bundle: bodies
 * are scrubbed as they are recorded, and a cassette that still has a finding is not written.
 * Run it again whenever a pinned SDK version changes or `test/sdk-drivers.test.ts` reports
 * a miss.
 */
import * as BunRuntime from '@effect/platform-bun/BunRuntime';
import * as BunServices from '@effect/platform-bun/BunServices';
import { Console, Effect, Path } from 'effect';
import { startBackendRecorder } from '../backend/recorder';
import { firstTaskConfig, type SdkEntryPointConfig } from '../config';
import { cassetteSanitizer } from '../endpoints';
import { describeArtifact, SdkDriverLive } from './driver';
import {
  backendOnlyEndpoints,
  FIXTURE_ITEM_ID,
  FIXTURE_USER_ID,
  fixtureCassettePath,
  hackerNewsItemIn,
  runFixtureJourney,
} from './fixture-journey';

const recordOne = (entryPoint: SdkEntryPointConfig, projectKey: string, fixturesDir: string) =>
  Effect.gen(function* () {
    const artifact = yield* describeArtifact(entryPoint);
    const cassettePath = fixtureCassettePath(fixturesDir, entryPoint.id);
    const recorder = yield* startBackendRecorder({
      mode: 'record',
      cassettePath,
      sanitize: cassetteSanitizer,
      secrets: [projectKey],
      meta: {
        entryPoint: entryPoint.id,
        artifact: artifact.kind,
        package: artifact.package,
        version: artifact.version,
        userId: FIXTURE_USER_ID,
      },
    });
    const result = yield* runFixtureJourney(entryPoint).pipe(
      // The driver's scope closes here, so its session delete is recorded before the write.
      Effect.scoped,
      Effect.provide(SdkDriverLive),
      Effect.provide(
        backendOnlyEndpoints({ mode: 'record', composioBaseUrl: recorder.baseUrl, projectKey })
      )
    );
    const item = yield* hackerNewsItemIn(result.multiExecute, FIXTURE_ITEM_ID);

    if (item === null || !result.search.successful || !result.multiExecute.successful) {
      return yield* Effect.fail(
        `${entryPoint.id}: the journey did not return item ${FIXTURE_ITEM_ID}; nothing was written`
      );
    }

    const report = yield* recorder.finish();

    if (report.unmatched.length > 0) {
      return yield* Effect.fail(
        `${entryPoint.id}: ${report.unmatched.length} request(s) failed upstream: ${report.unmatched[0]?.detail}`
      );
    }

    yield* Console.log(
      `${entryPoint.id}: ${result.info.sdkName}@${result.info.sdkVersion} (${result.info.artifact}), ${report.exchanges} exchanges -> ${cassettePath}`
    );
  }).pipe(Effect.scoped);

const main = Effect.gen(function* () {
  const path = yield* Path.Path;
  const keyName = firstTaskConfig.environment.projectKeyEnv;
  const projectKey = process.env[keyName] ?? '';

  if (projectKey === '') return yield* Effect.fail(`${keyName} is not set`);

  const wanted = process.argv.slice(2);
  const entryPoints = firstTaskConfig.sdkEntryPoints.filter(
    entryPoint => wanted.length === 0 || wanted.includes(entryPoint.id)
  );
  const fixturesDir = path.resolve(import.meta.dirname, '..', '..', 'test', 'fixtures', 'backend');

  yield* Effect.forEach(entryPoints, entryPoint => recordOne(entryPoint, projectKey, fixturesDir), {
    discard: true,
  });
});

BunRuntime.runMain(main.pipe(Effect.provide(BunServices.layer)));
