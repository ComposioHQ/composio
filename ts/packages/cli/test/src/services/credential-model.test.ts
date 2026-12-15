import { describe, it } from '@voila.dev/effect-bun-test';
import { assertEquals, assertTrue } from '@voila.dev/effect-bun-test/utils';
import * as BunFileSystem from '@effect/platform-bun/BunFileSystem';
import { Effect } from 'effect';
import { initialTransition } from 'xstate';
import { getShortestPaths, getSimplePaths } from 'xstate/graph';
import {
  credentialModel,
  describeEvent,
  enabledEvents,
  serializeModel,
  type ModelContext,
  type ModelEvent,
  type ModelInput,
  type ProcessName,
} from 'test/__utils__/services/credential-model';
import { replay } from 'test/__utils__/services/credential-replay';

/**
 * Model-based tests of the stored login: event sequences generated from the reference model in
 * `credential-model.ts` are replayed against real `ComposioUserContext` instances over temporary
 * files, the real credential lock and an in-memory keyring with injected faults. A failure
 * names the trace that breaks the model.
 */

const ONE_PER_CACHE: ModelInput = { processes: { p1: 'A', p3: 'B' }, maxGenerations: 2 };

const traversal = (input: ModelInput) => ({
  input,
  events: (snapshot: { readonly context: ModelContext }) => enabledEvents(snapshot.context),
  serializeState: (snapshot: { readonly context: ModelContext }) =>
    serializeModel(snapshot.context),
});

/** Every event the processes of `input` can send, with every fault. */
export const allEvents = (input: ModelInput): ReadonlyArray<ModelEvent> => {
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

const replayPaths = (input: ModelInput, paths: ReadonlyArray<ReadonlyArray<ModelEvent>>) =>
  Effect.forEach(paths, events => replay(input, events), { discard: true }).pipe(
    Effect.provide(BunFileSystem.layer)
  );

describe('credential lifecycle model', () => {
  it.live.fails(
    'reaches every model state with one process per cache directory',
    () => {
      // @ts-expect-error -- the traversal options are typed per event case; the list form is valid.
      const shortest = getShortestPaths(credentialModel, traversal(ONE_PER_CACHE));
      // Each path then takes one more event, in turn, so every event leaves some state.
      const paths = shortest.map((path, index) => {
        const enabled = enabledEvents(path.state.context);

        return path.steps
          .map(step => step.event as ModelEvent)
          .concat(enabled[index % enabled.length]!);
      });
      const covered = new Set(paths.flatMap(events => events.map(describeEvent)));

      assertTrue(paths.length > 400);
      assertEquals(covered.size, allEvents(ONE_PER_CACHE).length + 1);

      return replayPaths(ONE_PER_CACHE, paths);
    },
    120_000
  );

  it.live.fails(
    'survives cycles of logins, outages and restarts',
    () => {
      const input = { ...ONE_PER_CACHE, maxGenerations: 1 };
      // @ts-expect-error -- the traversal options are typed per event case; the list form is valid.
      const paths = getSimplePaths(credentialModel, { ...traversal(input), limit: 2000 });

      return replayPaths(
        input,
        paths.slice(0, 200).map(path => path.steps.map(step => step.event as ModelEvent))
      );
    },
    120_000
  );
});
