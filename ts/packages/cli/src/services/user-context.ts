import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import type { PlatformError } from 'effect';
import { Effect, Match, Context, Data, Layer, Option, Predicate, Schema } from 'effect';
import { ExpectedFailure } from 'src/effects/expected-failure';
import { taggedState } from '@xstate/effect';
import { initialTransition, transition } from 'xstate';
import {
  ABSENT,
  CredentialRecord,
  credentials,
  INACCESSIBLE,
  isSameLogin,
  LOGGED_OUT,
  recordOf,
  storedOf,
  type KeyId,
  type Operation,
  type Slot,
  type Stored,
} from 'src/services/credential-authority';
import { sha256Hex } from 'src/utils/checksums';
import { type UserDataWithDefaults, UserData, userDataToJSON } from 'src/models/user-data';
import { JsonRecordSchema } from 'src/effects/json';
import { NodeOs } from 'src/services/node-os';
import { withCredentialLock } from 'src/services/credential-lock';
import { setupCacheDir } from 'src/effects/setup-cache-dir';
import * as constants from 'src/constants';
import { APP_CONFIG } from 'src/config';
import {
  backendMismatch,
  resolveBackend,
  type Backend,
  type BackendMismatch,
  type StoredBackend,
} from 'src/config/backend';
import { KeyringService, KeyringLiveWithBackend } from '@composio/cli-keyring/effect';
import type { KeyringServiceShape } from '@composio/cli-keyring/effect';
import { KeyringError, type MacOSBackend } from '@composio/cli-keyring';
import { ComposioCliUserConfig, ComposioCliUserConfigLive } from 'src/services/cli-user-config';
import { atomicWritePrivateFileString, ensurePrivateFileMode } from 'src/utils/atomic-write';
import { redactSensitiveLogValue } from 'src/utils/redact-sensitive';

/**
 * Keyring specifier for the Composio API key. `service` is a reverse
 * DNS identifier shared by every composio CLI install; `user` is a
 * single fixed slot because the API key is user-scoped (one per
 * logged-in account, independent of which org/project the user is
 * currently working in).
 */
const KEYRING_SERVICE = 'com.composio.cli';
const KEYRING_USER = 'default';
const decodeUserDataJsonObject = Schema.decodeUnknownEffect(
  Schema.fromJsonString(JsonRecordSchema)
);

const decodeCredentialRecord = Schema.decodeUnknownOption(CredentialRecord);

const normalizeEncodedUserData = (encoded: string, stored: Stored) =>
  Effect.gen(function* () {
    const decoded = yield* decodeUserDataJsonObject(encoded);
    const parsed = { ...decoded };

    parsed.credential = recordOf(stored);

    if (parsed.project_id === null) delete parsed.project_id;

    // Keep api_key: null for keyring logins. A legacy keyring writer omits that field
    // while copying unknown metadata, so a later reader can recognize the rewrite.

    return JSON.stringify(parsed);
  });

/** The `KeyId` of `apiKey`: never the key itself. */
const keyIdOf = (apiKey: string, recorded?: string) =>
  Effect.promise(() => sha256Hex(new TextEncoder().encode(apiKey))).pipe(
    Effect.map(digest => {
      const fingerprint = digest.slice(0, 32);

      return recorded?.startsWith(`${fingerprint}.`) ? recorded : fingerprint;
    })
  );

// Keep the OS password readable by older CLIs. All caches sharing the slot also share
// this non-secret generation file and the same lock. Ignore it if the password changed.
const slotOwnership = (fs: FileSystem.FileSystem, target: string) => ({
  read: fs
    .readFileString(target, 'utf8')
    .pipe(
      Effect.catch(error =>
        Predicate.isTagged(error.reason, 'NotFound')
          ? Effect.succeed(undefined)
          : Effect.fail(error)
      )
    ),
  clear: fs
    .remove(target, { force: true })
    .pipe(
      Effect.catch(error => Effect.logDebug('Could not clear the old keyring generation:', error))
    ),
  write: (keyId: KeyId) => atomicWritePrivateFileString({ fs, target, contents: keyId }),
});

/** user_data.json as stored: its fields, its record, and the key it keeps, if any. */
const readStoredLogin = (fs: FileSystem.FileSystem, jsonUserConfigPath: string) =>
  Effect.gen(function* () {
    const contents = yield* fs.readFileString(jsonUserConfigPath, 'utf8');

    yield* ensurePrivateFileMode({ fs, target: jsonUserConfigPath });
    const encoded = yield* decodeUserDataJsonObject(contents);
    const { credential, ...data } = yield* Schema.decodeUnknownEffect(UserData)(encoded);
    const record = decodeCredentialRecord(credential);
    const fileKeyId = yield* Option.match(data.apiKey, {
      onNone: () => Effect.succeedNone,
      onSome: key => Effect.map(keyIdOf(key, Option.getOrUndefined(record)?.key_id), Option.some),
    });

    yield* Effect.logDebug('User data (parsed):', redactSensitiveLogValue(data));

    return {
      data: data satisfies UserData,
      stored: storedOf({
        record,
        legacyWrite: !Object.hasOwn(encoded, 'api_key'),
        fileKeyId,
      }),
    };
  });

const EMPTY_USER_DATA: UserData = {
  apiKey: Option.none(),
  baseURL: Option.none(),
  webURL: Option.none(),
  orgId: Option.none(),
  projectId: Option.none(),
  testUserId: Option.none(),
};

// -----------------------------------------------------------------------------
// Keyring helpers — extracted from the generator so it stays within
// the max-lines-per-function lint limit. Each helper takes its deps
// as parameters rather than closing over the generator's locals.
// -----------------------------------------------------------------------------

type KeyringDeps = {
  keyring: KeyringServiceShape;
  useLegacyStorage: boolean;
  ownership: ReturnType<typeof slotOwnership>;
};

/**
 * Write `password` into the OS keyring. Returns `true` on success,
 * `false` on `NoStorageAccess` or unexpected errors so the caller
 * can fall back to plaintext. Never propagates — the CLI always
 * prefers "keep working with plaintext fallback" over "crash".
 */
const writeKeyring = (deps: KeyringDeps, password: string) =>
  Effect.gen(function* () {
    if (deps.useLegacyStorage) return false;

    return yield* deps.keyring.setPassword(KEYRING_SERVICE, KEYRING_USER, password).pipe(
      Effect.map(() => true),
      Effect.catch(err =>
        Effect.gen(function* () {
          if (err instanceof KeyringError && err.kind === 'NoStorageAccess') {
            yield* Effect.logDebug(
              'OS keyring unavailable, storing api_key in user_data.json as plaintext. ' +
                `Reason: ${err.message}`
            );
          } else {
            yield* Effect.logDebug(
              'Unexpected keyring error while writing api_key, falling back to plaintext: ' +
                (Predicate.isError(err) ? err.message : String(err))
            );
          }

          return false;
        })
      )
    );
  });

/** What the keyring slot holds, with the key itself kept apart from what decisions see. */
interface SlotRead {
  readonly slot: Slot;
  readonly apiKey: Option.Option<string>;
}

/**
 * Read the API key from the OS keyring. `NoEntry` is an absent slot; any other failure leaves
 * the slot unknown, which is never taken as absent.
 */
const readKeyring = (deps: KeyringDeps): Effect.Effect<SlotRead> =>
  deps.keyring.getPassword(KEYRING_SERVICE, KEYRING_USER).pipe(
    Effect.flatMap(apiKey =>
      deps.ownership.read.pipe(
        Effect.flatMap(id => keyIdOf(apiKey, id)),
        Effect.map(keyId => ({
          slot: { state: 'found' as const, keyId },
          apiKey: Option.some(apiKey),
        }))
      )
    ),
    Effect.catch(err =>
      Effect.gen(function* () {
        if (err instanceof KeyringError && err.kind === 'NoEntry') {
          yield* Effect.logDebug('No keyring entry found for Composio API key');
          return { slot: ABSENT, apiKey: Option.none() };
        }

        // Expected on headless Linux, containers and CI: debug only, as on every invocation.
        yield* Effect.logDebug(
          'OS keyring unavailable while reading api_key: ' +
            (Predicate.isError(err) ? err.message : String(err))
        );
        return { slot: INACCESSIBLE, apiKey: Option.none() };
      })
    )
  );

/**
 * Keyring delete. `true` once the slot is empty (`NoEntry` included); `false` when the keyring
 * could not be reached or refused, so the caller keeps the key recorded as obsolete.
 */
const deleteKeyring = (deps: KeyringDeps) =>
  Effect.gen(function* () {
    if (deps.useLegacyStorage) return false;

    const removed = yield* deps.keyring.deleteCredential(KEYRING_SERVICE, KEYRING_USER).pipe(
      Effect.as(true),
      Effect.catch(err =>
        Effect.gen(function* () {
          if (
            err instanceof KeyringError &&
            (err.kind === 'NoEntry' || err.kind === 'NoStorageAccess')
          ) {
            yield* Effect.logDebug(`Keyring delete skipped: ${err.kind}`);
            return err.kind === 'NoEntry';
          } else {
            yield* Effect.logWarning(
              'Keyring delete failed: ' + (Predicate.isError(err) ? err.message : String(err))
            );
            return false;
          }
        })
      )
    );

    if (removed) yield* deps.ownership.clear;

    return removed;
  });

/** What the record keeps beside the key, and the key the file holds when the login lives there. */
interface CredentialRecordIo {
  readonly data: UserData;
  readonly fileApiKey: Option.Option<string>;
}

interface CredentialDeps {
  readonly keyring: KeyringDeps;
  readonly writeJson: (
    data: UserData,
    stored: Stored,
    fileApiKey: Option.Option<string>
  ) => Effect.Effect<void, Schema.SchemaError | PlatformError.PlatformError>;
}

/**
 * Steps the `credentials` statechart through `operation` on the stored login `stored`, doing
 * what each state asks: `storing` and `migrating` write `record.fileApiKey` to the slot. Keys
 * stay here, out of the statechart; the one the slot holds is returned beside the final state.
 */
const stepCredentials = (
  deps: CredentialDeps,
  operation: Operation,
  stored: Stored,
  record: CredentialRecordIo
) =>
  Effect.gen(function* () {
    let [state] = initialTransition(credentials, { operation, stored });
    let slotApiKey = Option.none<string>();
    let failure = Option.none<Schema.SchemaError | PlatformError.PlatformError>();

    const outcome = (ok: boolean) => ({ type: ok ? 'succeeded' : 'failed' }) as const;

    const toSlot = Option.match(record.fileApiKey, {
      onNone: () => Effect.succeed(false),
      onSome: key =>
        Effect.gen(function* () {
          if (operation.kind === 'load' && stored.authority.store === 'file') {
            // Migration runs only with an empty slot under the writer lock. Establish
            // ownership first so a failed write leaves the file as the only copy.
            const prepared = yield* deps.keyring.ownership.write(stored.authority.keyId).pipe(
              Effect.tapError(error => Effect.logDebug('Deferring keyring migration:', error)),
              Effect.isSuccess
            );

            if (!prepared) return false;

            const copied = yield* writeKeyring(deps.keyring, key);

            if (!copied) yield* deps.keyring.ownership.clear;

            return copied;
          }

          if (operation.kind !== 'login') return false;

          if (!(yield* writeKeyring(deps.keyring, key))) return false;

          yield* deps.keyring.ownership.write(operation.keyId);
          return true;
        }),
    });

    const write = (next: Stored) =>
      deps
        .writeJson(
          record.data,
          next,
          next.authority.store === 'file' ? record.fileApiKey : Option.none()
        )
        .pipe(
          Effect.as(true),
          Effect.catch(error =>
            Effect.sync(() => {
              failure = Option.some(error);
              return false;
            })
          )
        );

    const observe = Effect.gen(function* () {
      const read = yield* deps.keyring.useLegacyStorage
        ? Effect.succeed({ slot: INACCESSIBLE, apiKey: Option.none<string>() })
        : readKeyring(deps.keyring);

      slotApiKey = read.apiKey;
      return { type: 'observed', slot: read.slot } as const;
    });

    const save = () => Effect.map(write(state.context.stored), outcome);

    const store = () => Effect.map(toSlot, outcome);

    const unexpected = () => Effect.die('Expected a stable credential state');

    while (state.status === 'active') {
      const event = yield* Match.value(taggedState(state)).pipe(
        Match.tag('reading', () => observe),
        Match.tag('storing', 'migrating', store),
        Match.tag('removing', () => Effect.map(deleteKeyring(deps.keyring), outcome)),
        Match.tag('recording', 'amending', 'retiring', save),
        Match.tag('starting', 'deciding', 'reconciling', 'settling', unexpected),
        Match.tag('failed', 'pending', 'unchanged', 'superseded', 'done', unexpected),
        Match.exhaustive
      );

      [state] = transition(credentials, state, event);
    }

    if (state.matches('failed')) {
      return yield* Option.match(failure, {
        onNone: () => Effect.die('The credential record failed without an error'),
        onSome: error => Effect.fail(error),
      });
    }

    if (state.matches('pending')) {
      yield* Effect.logDebug('Keyring cleanup left for a later load', ...Option.toArray(failure));
    }

    return { state, slotApiKey };
  });

// -----------------------------------------------------------------------------
// Service definition
// -----------------------------------------------------------------------------

export class ComposioUserContext extends Context.Service<
  ComposioUserContext,
  {
    /**
     * The stored user data, with `baseURL` and `webURL` resolved by `resolveBackend`, the API key
     * from `COMPOSIO_USER_API_KEY` and the org from `COMPOSIO_ORG_ID` when those are set.
     */
    readonly data: UserDataWithDefaults;
    /** Set when an env var sends the stored login's key to a backend other than its issuer. */
    readonly backendMismatch: Option.Option<BackendMismatch>;
    /** Set while `COMPOSIO_ORG_ID` selects the org, whatever org is stored. */
    readonly orgOverride: Option.Option<OrgOverride>;
    isLoggedIn: () => boolean;
    /**
     * Removes the stored login. With `'rejected'`, only while the stored login is still the one
     * this process loaded: `false` when another process replaced it while the request ran.
     * `superseded` clears only this cache. Stop before starting another browser login.
     * `true` means the removed key cannot come back: a key the keyring could not delete stays
     * recorded as obsolete until it can, and a key another cache directory stored is kept.
     */
    logout: (
      reason?: 'rejected'
    ) => Effect.Effect<
      boolean | 'superseded',
      Schema.SchemaError | PlatformError.PlatformError,
      never
    >;
    /**
     * Stores a login and records the backend that issued its key: by default the backend this
     * run resolved (the one the caller verified the key against), or with `issuer:
     * 'environment'` the backend the env vars select, ignoring any earlier stored login, for a
     * key no stored backend issued (an agent identity from agents.composio.dev).
     */
    login: (
      apiKey: string,
      orgId?: string,
      testUserId?: string,
      options?: LoginOptions
    ) => Effect.Effect<void, Schema.SchemaError | PlatformError.PlatformError, never>;
    /**
     * Changes stored fields of the login this process loaded; fails with
     * `CredentialChangedError` once another process replaced it. The login's backend is only
     * ever recorded by `login`.
     */
    update: (
      data: Partial<Omit<UserData, 'baseURL' | 'webURL'>>
    ) => Effect.Effect<
      void,
      Schema.SchemaError | PlatformError.PlatformError | CredentialChangedError,
      never
    >;
  }
>()('ComposioUserData') {}

/** The stored login changed after this process loaded it, so its fields were left unchanged. */
export class CredentialChangedError extends Data.TaggedError('services/CredentialChangedError')<{
  readonly message: string;
}> {
  get [ExpectedFailure]() {
    return true;
  }
}

/** `COMPOSIO_ORG_ID`, which commands act in, and the org `login` or `update` stored. */
export interface OrgOverride {
  readonly orgId: string;
  readonly storedOrgId: Option.Option<string>;
}

export interface LoginOptions {
  /** Which backend issued the key; `'resolved'` when absent. */
  readonly issuer?: 'resolved' | 'environment';
}

export const rawComposioUserContextLive = Layer.effect(
  ComposioUserContext,
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const apiKey = Option.fromNullishOr(yield* APP_CONFIG.USER_API_KEY);
    // Like the key, never written back: `userData.orgId` keeps the stored org.
    const envOrgId = Option.fromNullishOr(yield* APP_CONFIG.ORG_ID);
    const envBackend = yield* APP_CONFIG.BACKEND;
    const cliConfig = yield* ComposioCliUserConfig;
    const keyring = yield* KeyringService;
    // `security: "auto"` and `"json"` both keep the API key in
    // plaintext `user_data.json` (the legacy path — same behavior
    // as every prior CLI release). `"keychain-subprocess"` and
    // `"keychain"` opt into the OS credential store.
    const useLegacyStorage =
      cliConfig.data.security === 'auto' || cliConfig.data.security === 'json';
    const cacheDir = yield* setupCacheDir;
    const jsonUserConfigPath = path.join(cacheDir, constants.USER_CONFIG_FILE_NAME);
    const os = yield* NodeOs;
    // The OS keyring slot is shared even across COMPOSIO_CACHE_DIR overrides.
    const lockDir = useLegacyStorage
      ? cacheDir
      : path.join(os.homedir, constants.USER_COMPOSIO_DIR);

    if (lockDir !== cacheDir) yield* fs.makeDirectory(lockDir, { recursive: true });

    const kDeps = {
      keyring,
      useLegacyStorage,
      ownership: slotOwnership(fs, path.join(lockDir, 'keyring.id')),
    };
    const serialized = withCredentialLock(
      path.join(lockDir, `${constants.USER_CONFIG_FILE_NAME}.lock`)
    );

    // The stored login's key (user_data.json or the keyring). `userData.apiKey` is the key
    // requests use, COMPOSIO_USER_API_KEY first; only this one is ever written back, so an
    // update made while that variable is set cannot pair its key with the stored backend.
    let storedApiKey: Option.Option<string> = Option.none();
    // The stored login this process loaded or made, which `update` and a rejected logout act on.
    let loadedKeyId: Option.Option<KeyId> = Option.none();

    // `baseURL` and `webURL` hold what is stored: the backend the stored login was issued by.
    let userData = UserData.make({ ...EMPTY_USER_DATA, apiKey });

    // The backend the stored login was issued by. A key from COMPOSIO_USER_API_KEY is not
    // the stored login's, and a recorded backend without a stored key is no login.
    const storedLogin = (): Option.Option<StoredBackend> =>
      Option.isSome(apiKey) || Option.isNone(storedApiKey)
        ? Option.none()
        : Option.map(userData.baseURL, baseURL => ({ baseURL, webURL: userData.webURL }));

    let loginBackend: Backend | undefined;

    const currentBackend = () => loginBackend ?? resolveBackend(envBackend, storedLogin());

    /** Writes `snapshot` with the record `stored`, keeping `fileApiKey` in the file. */
    const writeJson = (snapshot: UserData, stored: Stored, fileApiKey: Option.Option<string>) =>
      Effect.gen(function* () {
        const onDisk: UserData = { ...snapshot, apiKey: fileApiKey };
        const encoded = yield* userDataToJSON(onDisk);
        const normalized = yield* normalizeEncodedUserData(encoded, stored);

        yield* Effect.logDebug('Saving user data:', redactSensitiveLogValue(onDisk));
        yield* atomicWritePrivateFileString({
          fs,
          target: jsonUserConfigPath,
          contents: normalized,
        });
      });

    const readJson = readStoredLogin(fs, jsonUserConfigPath);
    /** A concurrent deletion leaves no stored login. Other I/O errors must stop the write. */
    const readCurrent = readJson.pipe(
      Effect.catch(error =>
        Predicate.isTagged(error, 'PlatformError') && Predicate.isTagged(error.reason, 'NotFound')
          ? Effect.succeed({ data: EMPTY_USER_DATA, stored: LOGGED_OUT })
          : Effect.fail(error)
      )
    );

    const runCredentials = (operation: Operation, stored: Stored, record: CredentialRecordIo) =>
      stepCredentials({ keyring: kDeps, writeJson }, operation, stored, record);

    const logout = (reason?: 'rejected') =>
      Effect.gen(function* () {
        if (reason === 'rejected' && (Option.isSome(apiKey) || Option.isNone(loadedKeyId))) {
          return false;
        }

        const current = yield* readCurrent;
        const { state } = yield* runCredentials(
          { kind: 'logout', rejected: reason === 'rejected' ? loadedKeyId : Option.none() },
          current.stored,
          { data: EMPTY_USER_DATA, fileApiKey: Option.none() }
        );

        if (state.matches('unchanged')) return false;

        // A browser login can continue in this invocation after removing the rejected key.
        loginBackend = reason === 'rejected' ? currentBackend() : undefined;
        storedApiKey = Option.none();
        loadedKeyId = Option.none();
        userData = EMPTY_USER_DATA;
        return state.matches('superseded') ? ('superseded' as const) : true;
      }).pipe(serialized);

    const login = (apiKey: string, orgId?: string, testUserId?: string, options?: LoginOptions) =>
      Effect.gen(function* () {
        const backend =
          options?.issuer === 'environment'
            ? resolveBackend(envBackend, Option.none())
            : currentBackend();
        const keyId = `${yield* keyIdOf(apiKey)}.${crypto.randomUUID()}`;
        const current = yield* readCurrent;
        const next: UserData = {
          ...userData,
          apiKey: Option.some(apiKey),
          baseURL: Option.some(backend.baseURL),
          webURL: Option.some(backend.webURL),
          orgId: Option.fromNullishOr(orgId),
          projectId: userData.projectId,
          testUserId: Option.fromNullishOr(testUserId),
        };

        // A keyring write that fails (NoStorageAccess, headless Linux) keeps the key in the file.
        yield* runCredentials({ kind: 'login', keyId }, current.stored, {
          data: next,
          fileApiKey: Option.some(apiKey),
        });
        loginBackend = undefined;
        storedApiKey = Option.some(apiKey);
        loadedKeyId = Option.some(keyId);
        userData = next;
      }).pipe(serialized);

    const update = (data: Partial<Omit<UserData, 'baseURL' | 'webURL'>>) =>
      Effect.gen(function* () {
        const current = yield* readCurrent;

        if (!isSameLogin(current.stored, loadedKeyId)) {
          return yield* new CredentialChangedError({
            message:
              'The saved login changed while this command ran, so it was left unchanged. Run the command again.',
          });
        }

        const nextUserData = {
          ...current.data,
          ...data,
          apiKey: userData.apiKey,
          baseURL: current.data.baseURL,
          webURL: current.data.webURL,
        } satisfies UserData;
        const fileApiKey =
          current.stored.authority.store === 'file' ? current.data.apiKey : Option.none();

        yield* writeJson(nextUserData, current.stored, fileApiKey);
        userData = nextUserData;
        yield* Effect.logDebug('User data updated:', redactSensitiveLogValue(userData));
      }).pipe(serialized);

    const initialize = readJson.pipe(
      Effect.catch(error => {
        if (
          Predicate.isTagged(error, 'PlatformError') &&
          !Predicate.isTagged(error.reason, 'NotFound')
        ) {
          return Effect.fail(error);
        }

        return writeJson(userData, LOGGED_OUT, Option.none()).pipe(
          Effect.as({ data: EMPTY_USER_DATA, stored: LOGGED_OUT })
        );
      })
    );
    // Plaintext reads see one atomically replaced file, even on a read-only volume without a
    // lock file. Recheck under the writer lock before creating or repairing a missing login.
    const fileOnly = useLegacyStorage || Option.isSome(apiKey);
    const load = Effect.gen(function* () {
      const current = yield* fileOnly
        ? readJson.pipe(Effect.catch(() => serialized(initialize)))
        : initialize;
      const fileApiKey = current.data.apiKey;

      // COMPOSIO_USER_API_KEY and the plaintext storage modes never read the keyring.
      if (fileOnly) {
        const { authority } = current.stored;

        storedApiKey = authority.store === 'file' ? fileApiKey : Option.none();
        loadedKeyId =
          authority.store === 'file' || authority.store === 'keyring'
            ? Option.some(authority.keyId)
            : Option.none();
        userData = {
          ...userData,
          ...current.data,
          apiKey: Option.orElse(apiKey, () => storedApiKey),
        };
        return;
      }

      const { state, slotApiKey } = yield* runCredentials({ kind: 'load' }, current.stored, {
        data: current.data,
        fileApiKey,
      });
      const { session } = state.context;

      if (
        state.matches('done') &&
        current.stored.authority.store === 'file' &&
        state.context.stored.authority.store === 'keyring'
      ) {
        yield* Effect.logInfo('Composio API key migrated from user_data.json to the OS keyring');
      }

      if (session.use === 'none' && session.why === 'ambiguous') {
        yield* Effect.logWarning(
          'An older CLI changed the saved login. Run `composio login` to confirm which account to use.'
        );
      }

      yield* Effect.logDebug(
        session.use === 'none'
          ? `No stored login in use: ${session.why}`
          : `Using the stored login from the ${session.use}`
      );

      storedApiKey = Match.value(session.use).pipe(
        Match.when('file', () => fileApiKey),
        Match.when('keyring', () => slotApiKey),
        Match.when('none', () => Option.none<string>()),
        Match.exhaustive
      );
      loadedKeyId = session.use === 'none' ? Option.none() : Option.some(session.keyId);
      // Fields recorded for a login this process cannot use belong to no key it holds.
      userData =
        session.use === 'none'
          ? { ...current.data, ...EMPTY_USER_DATA }
          : { ...userData, ...current.data, apiKey: storedApiKey };
    });

    yield* fileOnly ? load : serialized(load);

    const isLoggedIn = () => Option.isSome(userData.apiKey);

    const snapshot = (): UserDataWithDefaults => ({
      ...userData,
      ...currentBackend(),
      orgId: Option.orElse(envOrgId, () => userData.orgId),
      projectId: userData.projectId,
      testUserId: userData.testUserId,
    });

    return ComposioUserContext.of({
      get data() {
        return snapshot();
      },
      get backendMismatch() {
        return backendMismatch(envBackend, storedLogin());
      },
      get orgOverride() {
        return Option.map(envOrgId, orgId => ({ orgId, storedOrgId: userData.orgId }));
      },
      isLoggedIn,
      update,
      login,
      logout,
    });
  })
);

/**
 * Map the config's `security` field onto the cli-keyring package's
 * `MacOSBackend` parameter.
 *
 * Only `"keychain"` opts into the FFI path. Everything else uses the
 * subprocess backend — including `"auto"` and `"json"`, which never
 * actually call the keyring (useLegacyStorage gates them off), but
 * we still build a usable subprocess store so the layer wiring stays
 * uniform.
 */
const resolveMacOSBackend = (
  security: 'auto' | 'json' | 'keychain-subprocess' | 'keychain'
): MacOSBackend => (security === 'keychain' ? 'ffi' : 'auto');

/**
 * Public layer that pre-provides the keyring and CLI-config deps,
 * leaving only `FileSystem` and `Path` as external requirements. The keyring
 * backend is chosen dynamically from the user's `config.json`
 * `security` field — `"auto"` / `"keychain-subprocess"` select the
 * subprocess path (default); `"keychain"` opts into the experimental
 * FFI path (requires Developer ID-signed binary to avoid dialogs).
 */
export const ComposioUserContextLive = Layer.unwrap(
  Effect.gen(function* () {
    const cliConfig = yield* ComposioCliUserConfig;
    const backend = resolveMacOSBackend(cliConfig.data.security);

    return Layer.provide(
      rawComposioUserContextLive,
      Layer.mergeAll(KeyringLiveWithBackend(backend), ComposioCliUserConfigLive)
    );
  }).pipe(Effect.provide(ComposioCliUserConfigLive))
);
