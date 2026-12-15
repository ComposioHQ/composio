import { describe, it } from '@voila.dev/effect-bun-test';
import { assertEquals, assertTrue } from '@voila.dev/effect-bun-test/utils';
import * as BunFileSystem from '@effect/platform-bun/BunFileSystem';
import { Effect, Schema } from 'effect';
import * as Arbitrary from 'effect/Arbitrary';
import { initialTransition } from 'xstate';
import { getShortestPaths } from 'xstate/graph';
import {
  credentialModel,
  describeEvent,
  enabledEvents,
  serializeModel,
  type ModelContext,
  type ModelEvent,
  type ModelInput,
  type ProcessName,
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

/** Every event the processes of `input` can send. */
const allEvents = (input: ModelInput): ReadonlyArray<ModelEvent> => {
  const [initial] = initialTransition(credentialModel, input);
  const holding = {
    ...initial.context,
    online: false,
    processes: Object.fromEntries(
      (Object.keys(input.processes) as ProcessName[]).map(p => [
        p,
        { cache: input.processes[p]!, gen: 1, org: null },
      ])
    ),
  };

  return [{ type: 'disconnect' }, ...enabledEvents(holding)];
};

/**
 * Random walks of up to 40 events on the model, so every event is one the model enables. A
 * walk shrinks by dropping and lowering its choices; the failure names the trace it took.
 */
const traces = (input: ModelInput) => {
  const choices = Array.from({ length: 64 }, (_, choice) => choice) as [number, ...number[]];

  return Arbitrary.array(Arbitrary.schema(Schema.Literals(choices)), { maxLength: 40 }).pipe(
    Arbitrary.map(picked => walk(input, picked))
  );
};

const replayPaths = (input: ModelInput, paths: ReadonlyArray<ReadonlyArray<ModelEvent>>) =>
  Effect.forEach(paths, events => replay(input, events), { discard: true }).pipe(
    Effect.provide(BunFileSystem.layer)
  );

/**
 * The shortest trace to every model state, each followed by one more enabled event, taken in
 * turn so every event leaves some state. A failure is the shortest trace to the state it broke.
 */
const exhaustive = (input: ModelInput) => {
  const shortest = getShortestPaths(credentialModel, traversal(input));

  return shortest.map((path, index) => {
    const enabled = enabledEvents(path.state.context);

    return path.steps
      .map(step => step.event as ModelEvent)
      .concat(enabled[index % enabled.length]!);
  });
};

const coverage = (paths: ReadonlyArray<ReadonlyArray<ModelEvent>>) =>
  new Set(paths.flatMap(events => events.map(describeEvent))).size;

describe('credential lifecycle model', () => {
  it.live(
    'reaches every state, with every fault, with one process per cache directory',
    () => {
      const paths = exhaustive(ONE_PER_CACHE);

      assertTrue(paths.length > 400);
      // Every operation with every fault, and both keyring transitions.
      assertEquals(coverage(paths), allEvents(ONE_PER_CACHE).length + 1);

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
      assertEquals(coverage(paths), allEvents(input).length + 1);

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
