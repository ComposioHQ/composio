import { Option, Schema } from 'effect';

/**
 * Which copy of the stored login is authoritative, decided from what `user_data.json` records
 * and what the OS keyring slot holds. Every function here is pure: `ComposioUserContext` reads
 * the file and the keyring under the credential lock, asks these functions what to do, and
 * carries it out. Keys never reach this module; it compares them by `KeyId`.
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
 * Keyring housekeeping a load does while the slot is reachable: remove an obsolete key the slot
 * still holds, then move the file's key into an empty slot. One command at a time; the
 * interpreter reports each outcome through `afterHousekeeping`.
 */
export const nextHousekeeping = (
  stored: Stored,
  slot: Slot
): Option.Option<'delete-obsolete' | 'move-file-key'> => {
  if (slot.state === 'inaccessible') return Option.none();

  if (slot.state === 'found' && Option.contains(stored.obsolete, slot.keyId)) {
    return Option.some('delete-obsolete');
  }

  return stored.authority.store === 'file' && slot.state === 'absent'
    ? Option.some('move-file-key')
    : Option.none();
};

/** The slot after a housekeeping command; a failed one leaves it unreachable for this load. */
export const afterHousekeeping = (
  stored: Stored,
  command: 'delete-obsolete' | 'move-file-key',
  succeeded: boolean
): Slot => {
  if (!succeeded) return INACCESSIBLE;

  return command === 'move-file-key' && stored.authority.store === 'file'
    ? { state: 'found', keyId: stored.authority.keyId }
    : ABSENT;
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
