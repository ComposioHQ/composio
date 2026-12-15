import { describe, it } from '@voila.dev/effect-bun-test';
import { assertEquals, assertTrue } from '@voila.dev/effect-bun-test/utils';
import * as BunFileSystem from '@effect/platform-bun/BunFileSystem';
import { Effect, Schema } from 'effect';
import * as Arbitrary from 'effect/Arbitrary';
import { getShortestPaths } from 'xstate/graph';
import {
  credentialModel,
  describeEvent,
  enabledEvents,
  serializeModel,
  type ModelContext,
  type ModelEvent,
  type ModelInput,
  walk,
} from 'test/__utils__/services/credential-model';
import { replay } from 'test/__utils__/services/credential-replay';

/**
 * Model-based tests of the stored login: event sequences generated from the reference model in
 * `credential-model.ts` are replayed against real `ComposioUserContext` instances over temporary
 * files, the real credential lock and an in-memory keyring with injected faults. A failure
 * names the trace that breaks the model.
 */

const ONE_PER_CACHE: ModelInput = { processes: { p1: 'A', p3: 'B' }, maxGenerations: 2 };
/** A second process on cache directory A, which goes stale when p1 changes the login. */
const STALE_PROCESS: ModelInput = { processes: { p1: 'A', p2: 'A', p3: 'B' }, maxGenerations: 3 };

const traversal = (input: ModelInput) => ({
  input,
  events: (snapshot: { readonly context: ModelContext }) => enabledEvents(snapshot.context),
  serializeState: (snapshot: { readonly context: ModelContext }) =>
    serializeModel(snapshot.context),
});

/**
 * Random walks of up to 40 events on the model, so every event is one the model enables. A
 * walk shrinks by dropping and lowering its choices; the failure names the trace it took.
 */
const traces = (input: ModelInput) => {
  const choices: [number, ...number[]] = [0, ...Array.from({ length: 63 }, (_, n) => n + 1)];

  return Arbitrary.array(Arbitrary.schema(Schema.Literals(choices)), { maxLength: 40 }).pipe(
    Arbitrary.map(picked => walk(input, picked))
  );
};

const replayPaths = (input: ModelInput, paths: ReadonlyArray<ReadonlyArray<ModelEvent>>) =>
  Effect.forEach(paths, events => replay(input, events), { discard: true }).pipe(
    Effect.provide(BunFileSystem.layer)
  );

// Reach every state, then exercise each distinct operation and fault from the shortest
// path that enables it. Exclude XState's synthetic initialization event from replay.
const exhaustive = (input: ModelInput) => {
  const paths: ModelEvent[][] = [];
  const covered = new Set<string>();

  getShortestPaths(credentialModel, traversal(input)).forEach(path => {
    const trace = path.steps.slice(1).map(({ event }) => event);

    paths.push(trace);
    enabledEvents(path.state.context).forEach(event => {
      const name = describeEvent(event);

      if (covered.has(name)) return;

      covered.add(name);
      paths.push([...trace, event]);
    });
  });

  assertEquals(covered.size, 2 + 13 * Object.keys(input.processes).length);
  return paths;
};

describe('credential lifecycle model', () => {
  it.live(
    'reaches every state, with every fault, with one process per cache directory',
    () => {
      const paths = exhaustive(ONE_PER_CACHE);

      assertTrue(paths.length > 400);

      return replayPaths(ONE_PER_CACHE, paths);
    },
    120_000
  );

  it.live(
    'reaches every state, with every fault, with a stale process',
    () => {
      const input: ModelInput = { processes: { p1: 'A', p2: 'A' }, maxGenerations: 2 };
      const paths = exhaustive(input);

      assertTrue(paths.length > 400);

      return replayPaths(input, paths);
    },
    120_000
  );

  // Random walks revisit states: logins and logouts repeat across outages, restarts and faults
  // while a second process on cache directory A goes stale.
  it.live.prop(
    'matches the model on random walks with faults and a stale process',
    { trace: traces(STALE_PROCESS) },
    ({ trace }) => replay(STALE_PROCESS, trace).pipe(Effect.provide(BunFileSystem.layer)),
    { timeout: 120_000, arbitrary: { runs: 60, size: 40, seed: 20261215 } }
  );
});
