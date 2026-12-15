/**
 * Reference model of the CLI's stored login, written as an XState machine so `xstate/graph` can
 * explore it. It states what users observe, not how `ComposioUserContext` stores anything: one
 * OS keyring slot shared by every cache directory, the login each cache directory last made,
 * and what each running process holds in memory. Keys are symbolic generations: login `n`
 * stores `keyOf(n)` with org `orgOf(n)`.
 *
 * - A login made while the keyring is reachable takes the shared slot; a cache directory whose
 *   login lived in that slot no longer has one. A login made while it is unreachable stays in
 *   its own cache directory and moves into the slot later, when the slot is empty.
 * - A logout, or the cleanup of a rejected login, that cannot remove its key from the keyring
 *   leaves a tombstone that removes the key once the keyring is reachable, if the slot still
 *   holds it.
 * - A rejected login is only cleared while it is still the cache directory's login.
 * - An org switch only applies to the login the process loaded.
 * - An operation whose `user_data.json` write fails reports a failure and changes nothing but
 *   the keyring writes made before it.
 */
import { Array as Arr, Record as Rec } from 'effect';
import { createMachine, initialTransition, types } from 'xstate';
import { type CacheName, orgOf } from './credential-world';

export const PROCESSES = ['p1', 'p2', 'p3'] as const;
export type ProcessName = (typeof PROCESSES)[number];
export type Fault = 'file' | 'keyringDelete';

interface Holder {
  readonly gen: number;
  /** Whether the login depends on the shared keyring slot or lives in its own cache directory. */
  readonly where: 'slot' | 'file';
  readonly org: string;
}

interface CacheState {
  readonly holder: Holder | null;
  /** A generation to remove from the slot once the keyring is reachable. */
  readonly tombstone: number | null;
}

export interface ProcessState {
  readonly cache: CacheName;
  readonly gen: number | null;
  readonly org: string | null;
}

/** What the last event must return; `null` when the model ignores the event. */
export type Expected =
  | { readonly op: 'login' | 'logout' | 'switchOrg'; readonly ok: boolean }
  | { readonly op: 'reject'; readonly ok: boolean; readonly cleared: boolean | 'superseded' }
  | { readonly op: 'restart'; readonly gen: number | null; readonly org: string | null }
  | { readonly op: 'keyring' };

export interface ModelContext {
  readonly online: boolean;
  readonly slot: number | null;
  readonly next: number;
  readonly maxGenerations: number;
  readonly caches: Readonly<Record<CacheName, CacheState>>;
  readonly processes: Readonly<Partial<Record<ProcessName, ProcessState>>>;
  readonly expected: Expected | null;
}

export type ProcessOp = 'login' | 'logout' | 'reject' | 'switchOrg' | 'restart';

export type ModelEvent =
  | { readonly type: ProcessOp; readonly p: ProcessName; readonly fault?: Fault }
  | { readonly type: 'disconnect' }
  | { readonly type: 'reconnect' };

export interface ModelInput {
  readonly processes: Readonly<Partial<Record<ProcessName, CacheName>>>;
  readonly maxGenerations: number;
}

export const switchedOrg = (gen: number) => `${orgOf(gen)}_switched`;

const visible = (ctx: ModelContext, cache: CacheName): Holder | null => {
  const { holder } = ctx.caches[cache];

  if (holder === null || holder.where === 'file') return holder;

  return ctx.online && ctx.slot === holder.gen ? holder : null;
};

const withCache = (ctx: ModelContext, cache: CacheName, patch: Partial<CacheState>) => ({
  ...ctx,
  caches: { ...ctx.caches, [cache]: { ...ctx.caches[cache], ...patch } },
});

const withProcess = (ctx: ModelContext, p: ProcessName, patch: Partial<ProcessState>) => {
  const current = ctx.processes[p];

  return current === undefined
    ? ctx
    : { ...ctx, processes: { ...ctx.processes, [p]: { ...current, ...patch } } };
};

/** Keyring housekeeping on load: tombstone removal, then moving a fallback login into the slot. */
const housekeeping = (ctx: ModelContext, cache: CacheName, fault: Fault | undefined) => {
  if (!ctx.online) return ctx;

  const { holder, tombstone } = ctx.caches[cache];

  let slot = ctx.slot;
  let nextTombstone = tombstone;
  let fileWrite = false;

  if (tombstone !== null) {
    if (slot !== tombstone) {
      nextTombstone = null;
      fileWrite = true;
    } else if (fault !== 'keyringDelete') {
      slot = null;
      nextTombstone = null;
      fileWrite = true;
    }
  }

  let nextHolder = holder;

  if (holder?.where === 'file' && (slot === null || slot === holder.gen)) {
    slot = holder.gen;
    nextHolder = { ...holder, where: 'slot' };
    fileWrite = true;
  }

  // The one user_data.json write of a load failed: only the keyring changed.
  if (fileWrite && fault === 'file') return { ...ctx, slot };

  return withCache({ ...ctx, slot }, cache, { holder: nextHolder, tombstone: nextTombstone });
};

/** Removes the cache directory's login, as an explicit logout or a confirmed rejection does. */
const clear = (ctx: ModelContext, cache: CacheName, fault: Fault | undefined) => {
  const { holder, tombstone } = ctx.caches[cache];
  const obsolete = holder?.gen === ctx.slot ? holder.gen : (tombstone ?? holder?.gen ?? null);
  const loggedOut = withCache(ctx, cache, { holder: null, tombstone: obsolete });

  return housekeeping(loggedOut, cache, fault);
};

export const applyEvent = (ctx: ModelContext, event: ModelEvent): ModelContext => {
  if (event.type === 'disconnect' || event.type === 'reconnect') {
    return { ...ctx, online: event.type === 'reconnect', expected: { op: 'keyring' } };
  }

  const process = ctx.processes[event.p];

  // Only a process that holds a login can see it rejected or switch its org.
  if (process === undefined) return { ...ctx, expected: null };

  if ((event.type === 'reject' || event.type === 'switchOrg') && process.gen === null) {
    return { ...ctx, expected: null };
  }

  const { cache } = process;
  const { fault } = event;

  switch (event.type) {
    case 'restart': {
      const seen = visible(ctx, cache);
      const loaded = withProcess(housekeeping(ctx, cache, fault), event.p, {
        gen: seen?.gen ?? null,
        org: seen?.org ?? null,
      });

      return {
        ...loaded,
        expected: { op: 'restart', gen: seen?.gen ?? null, org: seen?.org ?? null },
      };
    }
    case 'login': {
      const gen = ctx.next;
      const holder: Holder = { gen, where: ctx.online ? 'slot' : 'file', org: orgOf(gen) };
      const advanced = { ...ctx, next: gen + 1, slot: ctx.online ? gen : ctx.slot };

      if (fault === 'file') return { ...advanced, expected: { op: 'login', ok: false } };

      const previous = ctx.caches[cache];
      const obsolete = previous.holder?.where === 'slot' ? previous.holder.gen : previous.tombstone;
      const stored = withCache(advanced, cache, {
        holder,
        tombstone: ctx.online ? null : obsolete,
      });

      return {
        ...withProcess(stored, event.p, { gen, org: holder.org }),
        expected: { op: 'login', ok: true },
      };
    }
    case 'logout': {
      if (fault === 'file') return { ...ctx, expected: { op: 'logout', ok: false } };

      return {
        ...withProcess(clear(ctx, cache, fault), event.p, { gen: null, org: null }),
        expected: { op: 'logout', ok: true },
      };
    }
    case 'reject': {
      const saved = ctx.caches[cache].holder;
      const replaced =
        saved?.where === 'slot' && ctx.online && ctx.slot !== null && ctx.slot !== saved.gen;

      if (process.gen === null || saved?.gen !== process.gen) {
        return { ...ctx, expected: { op: 'reject', ok: true, cleared: false } };
      }

      if (fault === 'file')
        return { ...ctx, expected: { op: 'reject', ok: false, cleared: false } };

      return {
        ...withProcess(clear(ctx, cache, fault), event.p, { gen: null, org: null }),
        expected: { op: 'reject', ok: true, cleared: replaced ? 'superseded' : true },
      };
    }
    case 'switchOrg': {
      const holder = ctx.caches[cache].holder;

      if (process.gen === null || holder?.gen !== process.gen || fault === 'file') {
        return { ...ctx, expected: { op: 'switchOrg', ok: false } };
      }

      const org = switchedOrg(process.gen);

      return {
        ...withProcess(withCache(ctx, cache, { holder: { ...holder, org } }), event.p, { org }),
        expected: { op: 'switchOrg', ok: true },
      };
    }
  }
};

const FAULTS: Record<ProcessOp, ReadonlyArray<Fault | undefined>> = {
  login: [undefined, 'file'],
  logout: [undefined, 'file', 'keyringDelete'],
  reject: [undefined, 'file', 'keyringDelete'],
  switchOrg: [undefined, 'file'],
  restart: [undefined, 'file', 'keyringDelete'],
};

/** The events worth sending from `ctx`: each one changes what the model expects. */
export const enabledEvents = (ctx: ModelContext): ReadonlyArray<ModelEvent> => {
  const processEvents = PROCESSES.filter(p => ctx.processes[p] !== undefined).flatMap(p =>
    Rec.keys(FAULTS)
      .filter(op => {
        const held = ctx.processes[p]?.gen ?? null;

        if (op === 'login') return ctx.next <= ctx.maxGenerations;

        return op === 'reject' || op === 'switchOrg' ? held !== null : true;
      })
      .flatMap(op =>
        FAULTS[op].map(fault =>
          fault === undefined ? { type: op, p } : ({ type: op, p, fault } satisfies ModelEvent)
        )
      )
  );

  return [{ type: ctx.online ? 'disconnect' : 'reconnect' }, ...processEvents];
};

export const credentialModel = createMachine({
  id: 'credentials',
  schemas: {
    input: types<ModelInput>(),
    context: types<ModelContext>(),
    events: {
      login: types<{ p: ProcessName; fault?: Fault }>(),
      logout: types<{ p: ProcessName; fault?: Fault }>(),
      reject: types<{ p: ProcessName; fault?: Fault }>(),
      switchOrg: types<{ p: ProcessName; fault?: Fault }>(),
      restart: types<{ p: ProcessName; fault?: Fault }>(),
      disconnect: types<object>(),
      reconnect: types<object>(),
    },
  },
  context: ({ input }) => ({
    online: true,
    slot: null,
    next: 1,
    maxGenerations: input.maxGenerations,
    caches: { A: { holder: null, tombstone: null }, B: { holder: null, tombstone: null } },
    processes: Object.fromEntries(
      Object.entries(input.processes).map(([p, cache]) => [p, { cache, gen: null, org: null }])
    ),
    expected: null,
  }),
  on: {
    login: ({ context, event }) => ({ context: applyEvent(context, event) }),
    logout: ({ context, event }) => ({ context: applyEvent(context, event) }),
    reject: ({ context, event }) => ({ context: applyEvent(context, event) }),
    switchOrg: ({ context, event }) => ({ context: applyEvent(context, event) }),
    restart: ({ context, event }) => ({ context: applyEvent(context, event) }),
    disconnect: ({ context, event }) => ({ context: applyEvent(context, event) }),
    reconnect: ({ context, event }) => ({ context: applyEvent(context, event) }),
  },
});

/** The trace a random walk on the model takes, choosing among the enabled events by `choices`. */
export const walk = (
  input: ModelInput,
  choices: ReadonlyArray<number>
): ReadonlyArray<ModelEvent> => {
  const [initial] = initialTransition(credentialModel, input);

  return choices.reduce<{ context: ModelContext; trace: ReadonlyArray<ModelEvent> }>(
    ({ context, trace }, choice) => {
      const enabled = enabledEvents(context);
      const event = Arr.getUnsafe(enabled, choice % enabled.length);

      return { context: applyEvent(context, event), trace: [...trace, event] };
    },
    { context: initial.context, trace: [] }
  ).trace;
};

/** A snapshot's identity for graph traversal: what the model expects next, without the last result. */
export const serializeModel = (ctx: ModelContext) => {
  const { expected: _expected, maxGenerations: _max, ...state } = ctx;

  return JSON.stringify(state);
};

export const describeEvent = (event: ModelEvent) =>
  event.type === 'disconnect' || event.type === 'reconnect'
    ? event.type
    : `${event.type}(${event.p}${event.fault === undefined ? '' : `, ${event.fault} fault`})`;
