import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import { Effect, Context, Data, Layer, Option, PlatformError, Predicate, Schema } from 'effect';
import { ExpectedFailure } from 'src/effects/expected-failure';
import {
  ABSENT,
  afterHousekeeping,
  CredentialRecord,
  INACCESSIBLE,
  isSameLogin,
  LOGGED_OUT,
  needsSlot,
  nextHousekeeping,
  planLogout,
  recordOf,
  sessionOf,
  settle,
  storedOf,
  type KeyId,
  type Slot,
  type Stored,
} from 'src/services/credential-authority';
import { sha256Hex } from 'src/utils/checksums';
import {
  type UserDataWithDefaults,
  UserData,
  userDataFromJSON,
  userDataToJSON,
} from 'src/models/user-data';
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
    const parsed: Record<string, unknown> = { ...decoded, credential: recordOf(stored) };

    if (parsed.project_id === null) delete parsed.project_id;

    if (stored.authority.store === 'keyring' && parsed.api_key === null) delete parsed.api_key;

    return JSON.stringify(parsed);
  });

/** The `KeyId` of `apiKey`: never the key itself. */
const keyIdOf = (apiKey: string) =>
  Effect.promise(() => sha256Hex(new TextEncoder().encode(apiKey))).pipe(
    Effect.map(digest => digest.slice(0, 32))
  );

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
      keyIdOf(apiKey).pipe(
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

    return yield* deps.keyring.deleteCredential(KEYRING_SERVICE, KEYRING_USER).pipe(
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
  });

/** The slot, read only when deciding needs it; the plaintext storage modes never read it. */
const readSlot = (deps: KeyringDeps, stored: Stored): Effect.Effect<SlotRead> =>
  deps.useLegacyStorage
    ? Effect.succeed({ slot: INACCESSIBLE, apiKey: Option.none() })
    : needsSlot(stored)
      ? readKeyring(deps)
      : Effect.succeed({ slot: ABSENT, apiKey: Option.none() });

/** Removes an obsolete key the slot still holds, then moves the file's key into an empty slot. */
const housekeep = (
  deps: KeyringDeps,
  stored: Stored,
  slot: Slot,
  fileApiKey: Option.Option<string>
): Effect.Effect<Slot> =>
  Option.match(nextHousekeeping(stored, slot), {
    onNone: () => Effect.succeed(slot),
    onSome: command =>
      (command === 'delete-obsolete'
        ? deleteKeyring(deps)
        : Option.match(fileApiKey, {
            onNone: () => Effect.succeed(false),
            onSome: key => writeKeyring(deps, key),
          })
      ).pipe(
        Effect.flatMap(ok =>
          housekeep(deps, stored, afterHousekeeping(stored, command, ok), fileApiKey)
        )
      ),
  });

/** user_data.json as stored: its fields, its record, and the key it keeps, if any. */
const readUserDataFile = (fs: FileSystem.FileSystem, target: string) =>
  Effect.gen(function* () {
    yield* ensurePrivateFileMode({ fs, target });
    const { credential, ...data } = yield* fs
      .readFileString(target, 'utf8')
      .pipe(Effect.flatMap(userDataFromJSON));
    const fileKeyId = yield* Option.match(data.apiKey, {
      onNone: () => Effect.succeedNone,
      onSome: key => Effect.map(keyIdOf(key), Option.some),
    });

    yield* Effect.logDebug('User data (parsed):', redactSensitiveLogValue(data));

    return {
      data: data satisfies UserData,
      stored: storedOf({
        record: decodeCredentialRecord(credential),
        fileKeyId,
        hasBackend: Option.isSome(data.baseURL),
      }),
    };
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
     * `true` means the removed key cannot come back: a key the keyring could not delete stays
     * recorded as obsolete until it can, and a key another cache directory stored is kept.
     */
    logout: (
      reason?: 'rejected'
    ) => Effect.Effect<boolean, Schema.SchemaError | PlatformError.PlatformError, never>;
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
    const kDeps: KeyringDeps = { keyring, useLegacyStorage };

    const cacheDir = yield* setupCacheDir;
    const jsonUserConfigPath = path.join(cacheDir, constants.USER_CONFIG_FILE_NAME);
    const os = yield* NodeOs;
    // The OS keyring slot is shared even across COMPOSIO_CACHE_DIR overrides.
    const lockDir = useLegacyStorage
      ? cacheDir
      : path.join(os.homedir, constants.USER_COMPOSIO_DIR);

    if (lockDir !== cacheDir) yield* fs.makeDirectory(lockDir, { recursive: true });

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

    const readJson = readUserDataFile(fs, jsonUserConfigPath);

    /** user_data.json under the lock; a missing or unreadable one is no login. */
    const readCurrent = readJson.pipe(
      Effect.catch(error =>
        Effect.logDebug('No readable user data, reading it as no login:', error).pipe(
          Effect.as({ data: EMPTY_USER_DATA, stored: LOGGED_OUT })
        )
      )
    );

    const logout = (reason?: 'rejected') =>
      Effect.gen(function* () {
        if (reason === 'rejected' && (Option.isSome(apiKey) || Option.isNone(loadedKeyId))) {
          return false;
        }

        const current = yield* readCurrent;
        const { slot } = yield* readSlot(kDeps, current.stored);
        const plan = planLogout(
          current.stored,
          slot,
          reason === 'rejected' ? loadedKeyId : Option.none()
        );

        if (!plan.applies) return false;

        // The key stays recorded as obsolete until the keyring confirms it is gone, so a
        // failure from here on cannot bring it back.
        yield* writeJson(EMPTY_USER_DATA, plan.stored, Option.none());

        if (Option.isSome(plan.deleteFromSlot) && (yield* deleteKeyring(kDeps))) {
          yield* writeJson(
            EMPTY_USER_DATA,
            { ...plan.stored, obsolete: Option.none() },
            Option.none()
          ).pipe(Effect.catch(error => Effect.logDebug('Kept the obsolete key record:', error)));
        }

        // A browser login can continue in this invocation after removing the rejected key.
        loginBackend = reason === 'rejected' ? currentBackend() : undefined;
        storedApiKey = Option.none();
        loadedKeyId = Option.none();
        userData = EMPTY_USER_DATA;
        return true;
      }).pipe(serialized);

    const login = (apiKey: string, orgId?: string, testUserId?: string, options?: LoginOptions) =>
      Effect.gen(function* () {
        const backend =
          options?.issuer === 'environment'
            ? resolveBackend(envBackend, Option.none())
            : currentBackend();
        const keyId = yield* keyIdOf(apiKey);
        const current = yield* readCurrent;
        // Keyring write failed (NoStorageAccess / headless Linux): keep api_key in the JSON
        // so it survives across process restarts.
        const inKeyring = yield* writeKeyring(kDeps, apiKey);
        const stored: Stored = inKeyring
          ? { authority: { store: 'keyring', keyId }, obsolete: Option.none() }
          : { authority: { store: 'file', keyId }, obsolete: current.stored.obsolete };
        const next: UserData = {
          ...userData,
          apiKey: Option.some(apiKey),
          baseURL: Option.some(backend.baseURL),
          webURL: Option.some(backend.webURL),
          orgId: Option.fromNullishOr(orgId),
          projectId: userData.projectId,
          testUserId: Option.fromNullishOr(testUserId),
        };

        yield* writeJson(next, stored, inKeyring ? Option.none() : Option.some(apiKey));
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
          ...userData,
          ...data,
          baseURL: userData.baseURL,
          webURL: userData.webURL,
        } satisfies UserData;
        const fileApiKey =
          current.stored.authority.store === 'file' ? current.data.apiKey : Option.none();

        yield* writeJson(nextUserData, current.stored, fileApiKey);
        userData = nextUserData;
        yield* Effect.logDebug('User data updated:', redactSensitiveLogValue(userData));
      }).pipe(serialized);

    const load = Effect.gen(function* () {
      yield* Effect.logDebug('Loading user data from', jsonUserConfigPath);

      const exists = yield* fs.exists(jsonUserConfigPath);
      const current = exists
        ? yield* readJson.pipe(
            Effect.catch(error =>
              Effect.gen(function* () {
                yield* Effect.logDebug(
                  'Failed to load user data file (empty or corrupted), resetting to defaults:',
                  error
                );
                yield* writeJson(userData, LOGGED_OUT, Option.none());
                return { data: EMPTY_USER_DATA, stored: LOGGED_OUT };
              })
            )
          )
        : yield* Effect.logDebug('User data file does not exist, creating a new one').pipe(
            Effect.andThen(writeJson(userData, LOGGED_OUT, Option.none())),
            Effect.as({ data: EMPTY_USER_DATA, stored: LOGGED_OUT })
          );
      const fileApiKey = current.data.apiKey;

      // COMPOSIO_USER_API_KEY and the plaintext storage modes never read the keyring.
      if (Option.isSome(apiKey) || useLegacyStorage) {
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

      const read = yield* readSlot(kDeps, current.stored);
      const session = sessionOf(current.stored, read.slot);

      yield* Effect.logDebug(
        session.use === 'none'
          ? `No stored login in use: ${session.why}`
          : `Using the stored login from the ${session.use}`
      );

      storedApiKey =
        session.use === 'file'
          ? fileApiKey
          : session.use === 'keyring'
            ? read.apiKey
            : Option.none();
      loadedKeyId = session.use === 'none' ? Option.none() : Option.some(session.keyId);
      // Fields recorded for a login this process cannot use belong to no key it holds.
      userData =
        session.use === 'none'
          ? { ...current.data, ...EMPTY_USER_DATA }
          : { ...userData, ...current.data, apiKey: storedApiKey };

      const slot = yield* housekeep(kDeps, current.stored, read.slot, fileApiKey);
      const settled = settle(current.stored, slot);

      if (JSON.stringify(recordOf(settled)) !== JSON.stringify(recordOf(current.stored))) {
        yield* writeJson(
          current.data,
          settled,
          settled.authority.store === 'file' ? fileApiKey : Option.none()
        ).pipe(
          Effect.tap(() =>
            settled.authority.store === 'keyring' && Option.isSome(fileApiKey)
              ? Effect.logInfo('Composio API key migrated from user_data.json to the OS keyring')
              : Effect.void
          ),
          // The stored record stays as it was; the next load tries again.
          Effect.catch(error =>
            Effect.logDebug('Could not record the keyring housekeeping:', error)
          )
        );
      }
    });

    yield* serialized(load);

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
