import { Option, Schema } from 'effect';
import { setup, types } from 'xstate';

/**
 * Which copy of the stored login is authoritative, decided from what `user_data.json` records
 * and what the OS keyring slot holds. Everything here is pure: `ComposioUserContext` reads the
 * file under the credential lock, then steps the `credentials` statechart with the pure
 * `transition` API, carrying out what each state asks (read the slot, write or delete it, write
 * the record) and reporting the outcome as the next event. Keys never reach this module; it
 * compares them by `KeyId`.
 *
 * The keyring slot is shared by every cache directory (`COMPOSIO_CACHE_DIR`), so a cache
 * directory's `user_data.json` records which key its metadata (org, backend) belongs to, and
 * only ever removes that key from the slot.
 */

/**
 * The first 32 hex digits of an API key's SHA-256 digest. It identifies a key so a stored
 * record can tell its own key from a newer one; it is not a credential.
 */
export type KeyId = string;

/** Where `user_data.json` says its login keeps the key. */
export type Authority =
  | { readonly store: 'none' }
  | { readonly store: 'file'; readonly keyId: KeyId }
  | { readonly store: 'keyring'; readonly keyId: KeyId }
  /** Written by a release that recorded nothing: the file's key, else whatever the slot holds. */
  | { readonly store: 'unrecorded' };

export interface Stored {
  readonly authority: Authority;
  /** A key a logout could not remove from the keyring, removed once the slot is reachable. */
  readonly obsolete: Option.Option<KeyId>;
}

/** What the keyring slot was observed to hold, under the credential lock. */
export type Slot =
  | { readonly state: 'found'; readonly keyId: KeyId }
  | { readonly state: 'absent' }
  | { readonly state: 'inaccessible' };

/** The key a process uses after loading, or why it has none. */
export type Session =
  | { readonly use: 'file' | 'keyring'; readonly keyId: KeyId }
  | { readonly use: 'none'; readonly why: 'logged-out' | 'absent' | 'inaccessible' | 'superseded' };

/** The `credential` field of `user_data.json`. Earlier releases ignore it and keep it as is. */
export const CredentialRecord = Schema.Struct({
  store: Schema.Literals(['none', 'file', 'keyring']),
  key_id: Schema.optional(Schema.String),
  obsolete_key_id: Schema.optional(Schema.String),
});
export type CredentialRecord = typeof CredentialRecord.Type;

export const ABSENT: Slot = { state: 'absent' };
export const INACCESSIBLE: Slot = { state: 'inaccessible' };
export const LOGGED_OUT: Stored = { authority: { store: 'none' }, obsolete: Option.none() };

/**
 * The authority `user_data.json` records. A key in the file always wins: an earlier release
 * stored it there when the keyring was unavailable, after the slot's key was written. A record
 * an earlier release's login made stale (it keeps unknown fields) reads as unrecorded.
 */
export const storedOf = (file: {
  readonly record: Option.Option<CredentialRecord>;
  readonly fileKeyId: Option.Option<KeyId>;
  readonly hasBackend: boolean;
}): Stored => {
  const obsolete = Option.flatMap(file.record, record =>
    Option.fromUndefinedOr(record.obsolete_key_id)
  );
  const recorded = Option.getOrUndefined(file.record);

  if (Option.isSome(file.fileKeyId)) {
    return { authority: { store: 'file', keyId: file.fileKeyId.value }, obsolete };
  }

  if (recorded?.store === 'none' && !file.hasBackend) {
    return { authority: { store: 'none' }, obsolete };
  }

  if (recorded?.store === 'keyring' && recorded.key_id !== undefined) {
    return { authority: { store: 'keyring', keyId: recorded.key_id }, obsolete };
  }

  return { authority: { store: 'unrecorded' }, obsolete };
};

export const recordOf = (stored: Stored): CredentialRecord => {
  const obsolete = Option.getOrUndefined(stored.obsolete);
  const { authority } = stored;
  const base =
    authority.store === 'keyring'
      ? { store: authority.store, key_id: authority.keyId }
      : { store: authority.store === 'file' ? ('file' as const) : ('none' as const) };

  return obsolete === undefined ? base : { ...base, obsolete_key_id: obsolete };
};

/** Whether deciding needs the keyring slot. */
export const needsSlot = (stored: Stored) =>
  stored.authority.store !== 'none' || Option.isSome(stored.obsolete);

/** The key a process loading `stored` uses, given the slot. */
export const sessionOf = (stored: Stored, slot: Slot): Session => {
  const { authority } = stored;

  switch (authority.store) {
    case 'none':
      return { use: 'none', why: 'logged-out' };
    case 'file':
      return { use: 'file', keyId: authority.keyId };
    case 'keyring':
      if (slot.state === 'found') {
        return slot.keyId === authority.keyId
          ? { use: 'keyring', keyId: slot.keyId }
          : { use: 'none', why: 'superseded' };
      }

      return { use: 'none', why: slot.state };
    case 'unrecorded':
      return slot.state === 'found'
        ? { use: 'keyring', keyId: slot.keyId }
        : { use: 'none', why: slot.state };
  }
};

/** The key `stored` currently names, when the slot needs no reading to tell. */
const namedKey = (stored: Stored, slot: Slot): Option.Option<KeyId> => {
  const session = sessionOf(stored, slot);

  if (session.use !== 'none') return Option.some(session.keyId);

  return stored.authority.store === 'keyring' ? Option.some(stored.authority.keyId) : Option.none();
};

/**
 * What `user_data.json` records once housekeeping ended with the slot observed as `slot`: the
 * file's key once the slot holds it, an earlier release's keyring login bound to its key, and
 * no obsolete key the slot no longer holds.
 */
export const settle = (stored: Stored, slot: Slot): Stored => {
  if (slot.state === 'inaccessible') return stored;

  const obsolete = Option.filter(
    stored.obsolete,
    keyId => slot.state === 'found' && slot.keyId === keyId
  );
  const { authority } = stored;
  const bound =
    slot.state === 'found' &&
    ((authority.store === 'file' && authority.keyId === slot.keyId) ||
      authority.store === 'unrecorded');

  return {
    authority: bound ? { store: 'keyring', keyId: slot.keyId } : authority,
    obsolete,
  };
};

/** How a logout removes the cache directory's login. */
export interface LogoutPlan {
  /** False when a rejected login is no longer the stored one: nothing changes. */
  readonly applies: boolean;
  /** The slot holds the login's key: record it as obsolete, delete it, then forget it. */
  readonly deleteFromSlot: Option.Option<KeyId>;
  /** What `user_data.json` records once the login is gone, before any deletion. */
  readonly stored: Stored;
}

/**
 * A logout of whatever login is stored (`rejected` none), or of the rejected key `rejected`
 * only while it is still the stored login. A key the slot holds for another cache directory is
 * never removed; a key the slot cannot be checked for is recorded as obsolete.
 */
export const planLogout = (
  stored: Stored,
  slot: Slot,
  rejected: Option.Option<KeyId>
): LogoutPlan => {
  const current = namedKey(stored, slot);

  if (Option.isSome(rejected) && !Option.contains(current, rejected.value)) {
    return { applies: false, deleteFromSlot: Option.none(), stored };
  }

  const inSlot = stored.authority.store === 'keyring' || stored.authority.store === 'unrecorded';
  const deleteFromSlot =
    inSlot && slot.state === 'found'
      ? Option.filter(current, id => id === slot.keyId)
      : Option.none();
  const unreachable =
    stored.authority.store === 'keyring' && slot.state === 'inaccessible' ? current : Option.none();

  return {
    applies: true,
    deleteFromSlot,
    stored: {
      authority: { store: 'none' },
      obsolete: Option.firstSomeOf([deleteFromSlot, unreachable, stored.obsolete]),
    },
  };
};

/** What a process does to the stored login. */
export type Operation =
  | { readonly kind: 'load' }
  | { readonly kind: 'login'; readonly keyId: KeyId }
  /** With `rejected`, only while that key is still the stored login. */
  | { readonly kind: 'logout'; readonly rejected: Option.Option<KeyId> };

export interface Credentials {
  readonly operation: Operation;
  /** What `user_data.json` records, or will once the state writing it succeeds. */
  readonly stored: Stored;
  /** What the slot was last observed to hold; inaccessible until then. */
  readonly slot: Slot;
  /** The key a load uses, decided from the slot as first read. */
  readonly session: Session;
}

/**
 * A login stored in the slot, or in the file when the slot refused it. A keyring login the
 * file login replaces stays recorded as obsolete: the slot may still hold it, and a later load
 * removes it only if it still does, never a newer key another cache directory stored.
 */
const loggedIn = ({ operation, stored }: Credentials, inKeyring: boolean) => {
  if (operation.kind !== 'login') return { stored, slot: INACCESSIBLE };

  const { keyId } = operation;

  if (inKeyring) {
    return {
      stored: { authority: { store: 'keyring', keyId }, obsolete: Option.none() },
      slot: { state: 'found', keyId },
    } satisfies Pick<Credentials, 'stored' | 'slot'>;
  }

  const replaced = Option.filter(
    stored.authority.store === 'keyring' ? Option.some(stored.authority.keyId) : Option.none(),
    id => id !== keyId
  );

  return {
    stored: {
      authority: { store: 'file', keyId },
      obsolete: Option.orElse(replaced, () => stored.obsolete),
    },
    slot: INACCESSIBLE,
  } satisfies Pick<Credentials, 'stored' | 'slot'>;
};

const sameRecord = (a: Stored, b: Stored) =>
  JSON.stringify(recordOf(a)) === JSON.stringify(recordOf(b));

/**
 * One load, login or logout under the credential lock. States the interpreter acts in:
 * `reading` (send `observed` with the slot), `storing` (write the login's key to the slot),
 * `recording` and `amending` (write `stored` to `user_data.json`), `removing` (delete the slot)
 * and `migrating` (write the file's key to the slot); each reports `succeeded` or `failed`.
 *
 * Final states: `done`; `pending`, when keyring cleanup or its record is left for a later load
 * (the obsolete key stays recorded, so it cannot come back); `unchanged`, when a rejected login
 * is no longer the stored one; `failed`, when the record could not be written.
 */
export const credentials = setup({
  schemas: {
    input: types<Pick<Credentials, 'operation' | 'stored'>>(),
    context: types<Credentials>(),
    events: {
      observed: types<{ readonly slot: Slot }>(),
      succeeded: types<object>(),
      failed: types<object>(),
    },
  },
}).createMachine({
  context: ({ input }): Credentials => ({
    ...input,
    slot: INACCESSIBLE,
    session: { use: 'none', why: 'logged-out' },
  }),
  initial: 'starting',
  states: {
    starting: {
      always: ({ context }) => {
        if (context.operation.kind === 'login') return { target: 'storing' };
        if (needsSlot(context.stored)) return { target: 'reading' };
        return { target: 'deciding', context: { ...context, slot: ABSENT } };
      },
    },
    reading: {
      on: {
        observed: ({ context, event }) => ({
          target: 'deciding',
          context: { ...context, slot: event.slot },
        }),
      },
    },
    deciding: {
      always: ({ context }) => {
        const { operation, stored, slot } = context;

        if (operation.kind !== 'logout') {
          return {
            target: 'reconciling',
            context: { ...context, session: sessionOf(stored, slot) },
          };
        }

        const plan = planLogout(stored, slot, operation.rejected);

        // The removed key stays recorded as obsolete until the slot no longer holds it.
        return plan.applies
          ? { target: 'recording', context: { ...context, stored: plan.stored } }
          : { target: 'unchanged' };
      },
    },
    storing: {
      on: {
        succeeded: ({ context }) => ({
          target: 'recording',
          context: { ...context, ...loggedIn(context, true) },
        }),
        failed: ({ context }) => ({
          target: 'recording',
          context: { ...context, ...loggedIn(context, false) },
        }),
      },
    },
    recording: {
      on: { succeeded: { target: 'reconciling' }, failed: { target: 'failed' } },
    },
    reconciling: {
      always: ({ context: { stored, slot } }) => {
        if (slot.state === 'found' && Option.contains(stored.obsolete, slot.keyId)) {
          return { target: 'removing' };
        }
        if (slot.state === 'absent' && stored.authority.store === 'file') {
          return { target: 'migrating' };
        }
        return { target: 'settling' };
      },
    },
    removing: {
      on: {
        succeeded: ({ context }) => ({
          target: 'reconciling',
          context: { ...context, slot: ABSENT },
        }),
        failed: { target: 'pending' },
      },
    },
    migrating: {
      on: {
        succeeded: ({ context }) => {
          const { authority } = context.stored;

          return authority.store === 'file'
            ? {
                target: 'settling',
                context: { ...context, slot: { state: 'found', keyId: authority.keyId } },
              }
            : { target: 'settling' };
        },
        // The slot stays empty, so the next load moves the file's key again.
        failed: { target: 'settling' },
      },
    },
    settling: {
      always: ({ context }) => {
        const settled = settle(context.stored, context.slot);

        return sameRecord(settled, context.stored)
          ? { target: 'done' }
          : { target: 'amending', context: { ...context, stored: settled } };
      },
    },
    amending: {
      // The record stays as it was; the next load settles it again.
      on: { succeeded: { target: 'done' }, failed: { target: 'pending' } },
    },
    done: { type: 'final' },
    pending: { type: 'final' },
    unchanged: { type: 'final' },
    failed: { type: 'final' },
  },
});

/** Whether a process that loaded the login `loaded` may still change its metadata. */
export const isSameLogin = (stored: Stored, loaded: Option.Option<KeyId>) => {
  const { authority } = stored;

  switch (authority.store) {
    case 'none':
      return Option.isNone(loaded);
    case 'file':
    case 'keyring':
      return Option.contains(loaded, authority.keyId);
    case 'unrecorded':
      return true;
  }
};
