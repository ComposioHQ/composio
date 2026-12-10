/**
 * Agent journeys, replayed.
 *
 * Each fixture file is one journey as one model played it. aimock serves that
 * file in strict mode, so a request the file does not answer fails the test;
 * the journey's checks then look at what the commands did, because a replay
 * alone passes even when every command failed.
 */

import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { summarize, worldHash } from '@e2e-tests/cli-fake-backend';
import { startCliRig } from '@e2e-tests/cli-fake-backend/rig';
import * as BunFileSystem from '@effect/platform-bun/BunFileSystem';
import * as BunPath from '@effect/platform-bun/BunPath';
import { Effect, FileSystem, Layer, Path } from 'effect';
import { join } from 'node:path';
import {
  replayProblems,
  type ReplayReport,
  startReplay,
} from '../../first-task/src/llm/aimock';
import { adapterFor } from './src/adapters';
import { HAND_AUTHORED, listFixtures } from './src/fixtures';
import { JOURNEYS, type JourneyRun } from './src/journeys';
import { runJourney } from './src/run-journey';

const JOURNEY_TIMEOUT_MS = 1_200_000;

// A fixture's `turnIndex` must hold exactly; aimock otherwise treats it as a hint.
process.env.AIMOCK_STRICT_TURN_INDEX = '1';

const fixtures = listFixtures();
const platform = Layer.mergeAll(BunFileSystem.layer, BunPath.layer);

/**
 * How long the idle rig is left alone. Only a request sent on its own within
 * this window is seen; a slower timer would get past the guard.
 */
const IDLE_MS = 5_000;

/** The world each attempt of a journey started from, by journey id. */
const startingWorlds = new Map<string, Array<{ fixture: string; hash: string }>>();

describe('the rig', () => {
  // A journey's journal is read as what the agent did. If the binary, or what a
  // setup started, kept sending requests once the setup was over, those would
  // land in the run's journal and be graded as the agent's.
  it(
    'left alone after a login, records no request, changes nothing, and still runs commands',
    async () => {
      const rig = await startCliRig({ label: 'idle' });

      try {
        await rig.login();
        const mark = rig.fake.journal.mark();
        const before = worldHash(rig.fake.world);

        await Bun.sleep(IDLE_MS);
        expect(summarize(rig.fake.journal.since(mark))).toEqual([]);
        expect(worldHash(rig.fake.world)).toBe(before);
        const alive = await rig.run('echo alive');

        expect(alive.exitCode).toBe(0);
        expect(alive.stdout.trim()).toBe('alive');
      } finally {
        await rig.stop();
      }
    },
    JOURNEY_TIMEOUT_MS
  );
});

describe('the fixture set', () => {
  it('has no fixture for a journey that does not exist', () => {
    const known = new Set(JOURNEYS.map(journey => journey.id));

    expect(fixtures.filter(fixture => !known.has(fixture.journeyId))).toEqual([]);
  });

  // The baseline: it needs no key to produce, and it is the only thing that
  // exercises the OpenAI wire format, so no journey may be without it.
  it('has the hand-authored OpenAI path of every journey', () => {
    const scripted = new Set(
      fixtures
        .filter(fixture => fixture.provider === 'openai' && fixture.model === HAND_AUTHORED)
        .map(fixture => fixture.journeyId)
    );

    expect(JOURNEYS.map(journey => journey.id).filter(id => !scripted.has(id))).toEqual([]);
  });
});

for (const journey of JOURNEYS) {
  describe(`journey: ${journey.title}`, () => {
    const played = fixtures.filter(fixture => fixture.journeyId === journey.id);

    if (!played.some(fixture => fixture.provider === 'anthropic')) {
      // A recording is kept only when the run reached the goal; see the README.
      it.todo(`anthropic: no recorded run of ${journey.id} reached its goal`);
    }

    for (const fixture of played) {
      const origin = fixture.model === HAND_AUTHORED ? 'hand-authored' : 'recorded';

      describe(`${fixture.provider} ${fixture.model} (${origin})`, () => {
        let report: ReplayReport;
        let run: JourneyRun;

        beforeAll(async () => {
          const outcome = await Effect.runPromise(
            Effect.gen(function* () {
              const fs = yield* FileSystem.FileSystem;
              const path = yield* Path.Path;
              const fixturesDir = yield* fs.makeTempDirectoryScoped({
                prefix: 'agent-journeys-replay-',
              });
              yield* fs.writeFileString(
                path.join(fixturesDir, path.basename(fixture.path)),
                yield* fs.readFileString(fixture.path)
              );
              const replay = yield* startReplay({ fixturesDir });
              const journeyRun = yield* Effect.tryPromise({
                try: () =>
                  runJourney(journey, adapterFor(fixture.provider, fixture.model, replay.url)),
                catch: cause => new Error(`Journey ${journey.id} failed during replay`, { cause }),
              });
              return { run: journeyRun, report: yield* replay.report };
            }).pipe(Effect.scoped, Effect.provide(platform))
          );
          run = outcome.run;
          report = outcome.report;
          const attempts = startingWorlds.get(journey.id) ?? [];

          attempts.push({
            fixture: `${fixture.provider} ${fixture.model}`,
            hash: run.startingWorldHash,
          });
          startingWorlds.set(journey.id, attempts);
        }, JOURNEY_TIMEOUT_MS);

        afterAll(async () => {
          // The container goes away even when the log cannot be written.
          try {
            await run?.rig.journey.writeDebugLog(
              join(import.meta.dir, `DEBUG.${journey.id}.${fixture.provider}.${fixture.model}.log`)
            );
          } finally {
            await run?.rig.stop();
          }
        });

        it('replays every recorded turn, and nothing else', () => {
          expect(replayProblems(report)).toEqual([]);
        });

        it('ran at least one command, and every command reached the container', () => {
          expect(run.transcript.commands.length).toBeGreaterThan(0);
          expect(run.rig.journey.steps().map(step => step.command)).toEqual(
            expect.arrayContaining(run.transcript.commands.map(command => command.command))
          );
        });

        it('reached the goal', () => {
          const failed = journey.checks(run).filter(check => !check.ok);

          expect(failed).toEqual([]);
        });

        if (origin === 'hand-authored') {
          // The scripted path is the one the skill teaches; it never leaves its tree.
          it('took no detour', () => {
            const taken = (journey.detours?.(run) ?? []).filter(check => !check.ok);

            expect(taken).toEqual([]);
          });
        }

        if (origin === 'hand-authored' && journey.scriptedChecks) {
          const { scriptedChecks } = journey;

          it('the CLI answered each scripted command as described', () => {
            const failed = scriptedChecks(run).filter(check => !check.ok);

            expect(failed).toEqual([]);
          });
        }
      });
    }
  });
}

// Runs after every journey above: bun runs a file's tests in the order they are
// defined. pass^k compares attempts of one journey, which says nothing about
// the agent if the fake handed them different starting worlds.
describe('attempt isolation', () => {
  it('started every attempt of a journey from the same world', () => {
    // An empty map would pass the comparison below without comparing anything.
    expect(startingWorlds.size).toBeGreaterThan(0);
    const differing = [...startingWorlds].filter(
      ([, attempts]) => new Set(attempts.map(attempt => attempt.hash)).size > 1
    );

    expect(Object.fromEntries(differing)).toEqual({});
  });
});
