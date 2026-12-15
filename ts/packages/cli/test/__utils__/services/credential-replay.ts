import { Cause, Effect, Exit, Option } from 'effect';
import fs from 'node:fs';
import { initialTransition, transition } from 'xstate';
import type { ComposioUserContext } from 'src/services/user-context';
import {
  CACHES,
  generationOfKey,
  generationOfOrg,
  keyOf,
  makeCredentialWorld,
  orgOf,
  type CredentialWorld,
} from './credential-world';
import {
  credentialModel,
  PROCESSES,
  describeEvent,
  switchedOrg,
  type ModelContext,
  type ModelEvent,
  type ModelInput,
  type ProcessName,
} from './credential-model';

type Context = ComposioUserContext['Service'];

export class TraceViolation extends Error {}

const fail = (trace: ReadonlyArray<ModelEvent>, message: string): never => {
  throw new TraceViolation(
    `${message}\n  after: ${trace.length === 0 ? '(start)' : trace.map(describeEvent).join(' → ')}`
  );
};

/** Every string in a parsed JSON value, with the key it sits under. */
const strings = (value: unknown, key = ''): Array<[string, string]> => {
  if (typeof value === 'string') return [[key, value]];

  if (Array.isArray(value)) return value.flatMap(item => strings(item, key));

  if (value === null || typeof value !== 'object') return [];

  return Object.entries(value).flatMap(([k, v]) => strings(v, k));
};

const checkInvariants = (
  world: CredentialWorld,
  contexts: Map<ProcessName, Context>,
  model: ModelContext,
  trace: ReadonlyArray<ModelEvent>
) => {
  for (const [p, ctx] of contexts) {
    const expected = model.processes[p];
    const key = Option.getOrNull(ctx.data.apiKey);
    const org = Option.getOrNull(ctx.data.orgId);

    if (key !== null && org !== null && generationOfKey(key) !== generationOfOrg(org)) {
      fail(trace, `${p} pairs ${key} with ${org}`);
    }

    if (
      (key === null ? null : generationOfKey(key)) !== (expected?.gen ?? null) ||
      org !== (expected?.org ?? null)
    ) {
      fail(trace, `${p} holds ${key}/${org}, model expects ${expected?.gen}/${expected?.org}`);
    }
  }

  const slot = world.keyringValue();

  if (slot !== (model.slot === null ? undefined : keyOf(model.slot))) {
    fail(trace, `keyring holds ${slot}, model expects ${model.slot}`);
  }

  for (const cache of CACHES) {
    const file = world.userDataPath(cache);

    if (!fs.existsSync(file)) continue;

    const stored: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
    const holder = model.caches[cache].holder;
    const plaintext = holder?.where === 'file' ? keyOf(holder.gen) : null;

    for (const [key, value] of strings(stored)) {
      if (value.includes('uak_') && !(key === 'api_key' && value === plaintext)) {
        fail(trace, `${cache}/user_data.json stores a key under "${key}"`);
      }
    }
  }
};

const run = (world: CredentialWorld, ctx: Context, model: ModelContext, event: ModelEvent) => {
  switch (event.type) {
    case 'login':
      return ctx.login(keyOf(model.next), orgOf(model.next)).pipe(Effect.as(undefined));
    case 'logout':
      return ctx.logout().pipe(Effect.as(undefined));
    case 'reject':
      return ctx.logout('rejected');
    case 'switchOrg': {
      const gen = generationOfKey(Option.getOrThrow(ctx.data.apiKey));

      return ctx.update({ orgId: Option.some(switchedOrg(gen)) }).pipe(Effect.as(undefined));
    }
    default:
      return Effect.succeed(undefined);
  }
};

/**
 * Replays `events` against the model and against real `ComposioUserContext` instances in a
 * fresh world, checking every result and the invariants after each step. Events the model
 * does not enable are skipped.
 */
export const replay = (input: ModelInput, events: ReadonlyArray<ModelEvent>) =>
  Effect.gen(function* () {
    const world = yield* makeCredentialWorld;
    const contexts = new Map<ProcessName, Context>();

    let [snapshot] = initialTransition(credentialModel, input);
    const trace: ModelEvent[] = [];

    for (const p of PROCESSES) {
      const cache = input.processes[p];

      if (!cache) continue;

      contexts.set(p, yield* world.open(cache));
    }

    checkInvariants(world, contexts, snapshot.context, trace);

    for (const event of events) {
      const before = snapshot.context;
      const [next] = transition(credentialModel, snapshot, event);
      const expected = next.context.expected;

      if (expected === null) continue;

      trace.push(event);
      snapshot = next;

      if (event.type === 'disconnect' || event.type === 'reconnect') {
        world.faults.online = event.type === 'reconnect';
        checkInvariants(world, contexts, next.context, trace);
        continue;
      }

      world.faults.failNextFileWrite = event.fault === 'file';
      world.faults.failNextKeyringDelete = event.fault === 'keyringDelete';

      const cache = before.processes[event.p]?.cache ?? fail(trace, 'missing process');

      if (event.type === 'restart') {
        const exit = yield* Effect.exit(world.open(cache));

        contexts.set(
          event.p,
          Exit.isSuccess(exit)
            ? exit.value
            : fail(trace, `${event.p} could not load: ${Cause.pretty(exit.cause)}`)
        );
      } else {
        const exit = yield* Effect.exit(
          run(world, contexts.get(event.p) ?? fail(trace, 'missing context'), before, event)
        );
        const ok = Exit.isSuccess(exit);

        if (expected.op !== 'restart' && expected.op !== 'keyring' && ok !== expected.ok) {
          fail(
            trace,
            `${describeEvent(event)} ${ok ? 'succeeded' : 'failed'}, model expects otherwise`
          );
        }

        if (expected.op === 'reject' && Exit.isSuccess(exit) && exit.value !== expected.cleared) {
          fail(trace, `rejected cleanup returned ${exit.value}, model expects ${expected.cleared}`);
        }
      }

      world.faults.failNextFileWrite = false;
      world.faults.failNextKeyringDelete = false;
      checkInvariants(world, contexts, next.context, trace);
    }

    return trace.length;
  }).pipe(Effect.scoped);
