import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import {
  Data,
  Effect,
  Context,
  Layer,
  Option,
  type PlatformError,
  Predicate,
  Schema,
} from 'effect';
import {
  type UserDataWithDefaults,
  UserData,
  userDataFromJSON,
  userDataToJSON,
} from 'src/models/user-data';
import { JsonRecordSchema } from 'src/effects/json';
import { resolveCacheDir, setupCacheDir } from 'src/effects/setup-cache-dir';
import * as constants from 'src/constants';
import { APP_CONFIG } from 'src/config';
import {
  backendMismatch,
  resolveBackend,
  type BackendMismatch,
  type StoredBackend,
} from 'src/config/backend';
import { KeyringService, KeyringLiveWithBackend } from '@composio/cli-keyring/effect';
import type { KeyringServiceShape } from '@composio/cli-keyring/effect';
import { KeyringError, type MacOSBackend } from '@composio/cli-keyring';
import {
  CliUserConfigForParsing,
  ComposioCliUserConfig,
  ComposioCliUserConfigLive,
} from 'src/services/cli-user-config';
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

const normalizeEncodedUserData = (encoded: string, omitApiKey: boolean) =>
  Effect.gen(function* () {
    const decoded = yield* decodeUserDataJsonObject(encoded);
    const parsed = { ...decoded };

    if (parsed.project_id === null) delete parsed.project_id;

    if (omitApiKey && parsed.api_key === null) delete parsed.api_key;

    return JSON.stringify(parsed);
  });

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

/**
 * Read the API key from the OS keyring. Returns `Option.some(value)`
 * if found, `Option.none()` on NoEntry or any failure (with warning
 * logged). The caller falls back to plaintext on `none`.
 */
const readKeyring = (deps: KeyringDeps) =>
  Effect.gen(function* () {
    if (deps.useLegacyStorage) return Option.none<string>();

    return yield* deps.keyring.getPassword(KEYRING_SERVICE, KEYRING_USER).pipe(
      Effect.map(Option.some),
      Effect.catch(err =>
        Effect.gen(function* () {
          if (err instanceof KeyringError && err.kind === 'NoEntry') {
            yield* Effect.logDebug('No keyring entry found for Composio API key');
          } else if (err instanceof KeyringError && err.kind === 'NoStorageAccess') {
            // Expected normal path on headless Linux / containers /
            // CI — log at debug to avoid polluting stdout on every
            // CLI invocation. Only the first write attempt would
            // warn loudly (see `writeKeyring`).
            yield* Effect.logDebug(
              'OS keyring unavailable, falling back to user_data.json. ' + `Reason: ${err.message}`
            );
          } else {
            yield* Effect.logDebug(
              'Unexpected keyring error while reading api_key, falling back to plaintext: ' +
                (Predicate.isError(err) ? err.message : String(err))
            );
          }

          return Option.none<string>();
        })
      )
    );
  });

/**
 * Best-effort keyring delete. Swallows `NoEntry` (idempotent) and
 * `NoStorageAccess` (logout should not fail because the keyring is
 * unreachable).
 */
const deleteKeyring = (deps: KeyringDeps) =>
  Effect.gen(function* () {
    if (deps.useLegacyStorage) return;

    yield* deps.keyring.deleteCredential(KEYRING_SERVICE, KEYRING_USER).pipe(
      Effect.catch(err =>
        Effect.gen(function* () {
          if (
            err instanceof KeyringError &&
            (err.kind === 'NoEntry' || err.kind === 'NoStorageAccess')
          ) {
            yield* Effect.logDebug(`Keyring delete skipped: ${err.kind}`);
          } else {
            yield* Effect.logWarning(
              'Keyring delete failed: ' + (Predicate.isError(err) ? err.message : String(err))
            );
          }
        })
      )
    );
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
    logout: Effect.Effect<void, Schema.SchemaError | PlatformError.PlatformError, never>;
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
    /** Changes stored fields. The login's backend is only ever recorded by `login`. */
    update: (
      data: Partial<Omit<UserData, 'baseURL' | 'webURL'>>
    ) => Effect.Effect<void, Schema.SchemaError | PlatformError.PlatformError, never>;
  }
>()('ComposioUserData') {}

/** `COMPOSIO_ORG_ID`, which commands act in, and the org `login` or `update` stored. */
export interface OrgOverride {
  readonly orgId: string;
  readonly storedOrgId: Option.Option<string>;
}

export interface LoginOptions {
  /** Which backend issued the key; `'resolved'` when absent. */
  readonly issuer?: 'resolved' | 'environment';
}

/** `user_data.json` exists but cannot be read. Only a context that repairs nothing fails with it. */
export class UserDataReadError extends Data.TaggedError('services/UserDataReadError')<{
  readonly file: string;
  readonly cause: unknown;
}> {}

/**
 * The user context. `initialize` creates a missing `user_data.json`, resets one that cannot be
 * read, and moves the API key between the file and the keyring as `security` asks. Without it,
 * the context only reads, and fails with `UserDataReadError` on a file it cannot read.
 */
const makeUserContext = (initialize: boolean) =>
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

    // Whether the API key must stay in user_data.json: always for the legacy storage, and in
    // the keychain modes while the keyring could not take it.
    let keepApiKeyInFile = useLegacyStorage;

    const cacheDir = yield* initialize ? setupCacheDir : resolveCacheDir;
    const jsonUserConfigPath = path.join(cacheDir, constants.USER_CONFIG_FILE_NAME);

    // The stored login's key (user_data.json or the keyring). `userData.apiKey` is the key
    // requests use, COMPOSIO_USER_API_KEY first; only this one is ever written back, so an
    // update made while that variable is set cannot pair its key with the stored backend.
    let storedApiKey: Option.Option<string> = Option.none();

    // `baseURL` and `webURL` hold what is stored: the backend the stored login was issued by.
    let userData = UserData.make({
      apiKey,
      baseURL: Option.none(),
      webURL: Option.none(),
      orgId: Option.none(),
      projectId: Option.none(),
      testUserId: Option.none(),
    });

    // The backend the stored login was issued by. A key from COMPOSIO_USER_API_KEY is not
    // the stored login's, and a recorded backend without a stored key is no login.
    const storedLogin = (): Option.Option<StoredBackend> =>
      Option.isSome(apiKey) || Option.isNone(storedApiKey)
        ? Option.none()
        : Option.map(userData.baseURL, baseURL => ({ baseURL, webURL: userData.webURL }));

    const currentBackend = () => resolveBackend(envBackend, storedLogin());

    const writeJson = (snapshot: UserData) =>
      Effect.gen(function* () {
        const onDisk: UserData = {
          ...snapshot,
          apiKey: keepApiKeyInFile ? storedApiKey : Option.none(),
        };
        const encoded = yield* userDataToJSON(onDisk);
        const normalized = yield* normalizeEncodedUserData(encoded, !keepApiKeyInFile);

        yield* Effect.logDebug('Saving user data:', redactSensitiveLogValue(onDisk));
        yield* atomicWritePrivateFileString({
          fs,
          target: jsonUserConfigPath,
          contents: normalized,
        });
      });

    const logout = Effect.gen(function* () {
      yield* deleteKeyring(kDeps);
      storedApiKey = Option.none();
      const cleared: UserData = {
        apiKey: Option.none(),
        baseURL: Option.none(),
        webURL: Option.none(),
        orgId: Option.none(),
        projectId: Option.none(),
        testUserId: Option.none(),
      };

      userData = cleared;
      yield* writeJson(cleared);
    });

    const login = (apiKey: string, orgId?: string, testUserId?: string, options?: LoginOptions) =>
      Effect.gen(function* () {
        const backend =
          options?.issuer === 'environment'
            ? resolveBackend(envBackend, Option.none())
            : currentBackend();
        const keyringOk = yield* writeKeyring(kDeps, apiKey);

        // Keyring write failed (NoStorageAccess / headless Linux): keep api_key in the JSON
        // so it survives across process restarts.
        keepApiKeyInFile = useLegacyStorage || !keyringOk;
        storedApiKey = Option.some(apiKey);
        const next: UserData = {
          ...userData,
          apiKey: Option.some(apiKey),
          baseURL: Option.some(backend.baseURL),
          webURL: Option.some(backend.webURL),
          orgId: Option.fromNullishOr(orgId),
          projectId: userData.projectId,
          testUserId: Option.fromNullishOr(testUserId),
        };

        userData = next;
        yield* writeJson(next);
      });

    const update = (data: Partial<Omit<UserData, 'baseURL' | 'webURL'>>) =>
      Effect.gen(function* () {
        const nextUserData = {
          ...userData,
          ...data,
          baseURL: userData.baseURL,
          webURL: userData.webURL,
        } satisfies UserData;

        userData = nextUserData;
        yield* writeJson(nextUserData);
        yield* Effect.logDebug('User data updated:', redactSensitiveLogValue(userData));
      });

    const load = Effect.gen(function* () {
      yield* Effect.logDebug('Loading user data from', jsonUserConfigPath);

      if (initialize) yield* ensurePrivateFileMode({ fs, target: jsonUserConfigPath });

      const userDataJson = yield* fs.readFileString(jsonUserConfigPath, 'utf8');
      const parsedUserData = (yield* userDataFromJSON(userDataJson)) satisfies UserData;

      yield* Effect.logDebug('User data (parsed):', redactSensitiveLogValue(parsedUserData));
      storedApiKey = parsedUserData.apiKey;

      const overriddenUserData = {
        ...userData,
        ...parsedUserData,
        apiKey: apiKey.pipe(Option.orElse(() => parsedUserData.apiKey)),
        orgId: parsedUserData.orgId,
        projectId: parsedUserData.projectId,
        testUserId: parsedUserData.testUserId,
      } satisfies UserData;

      yield* Effect.logDebug(
        'User data (API key overridden from env vars):',
        redactSensitiveLogValue(overriddenUserData)
      );
      userData = overriddenUserData;
      return userData;
    });

    if (yield* fs.exists(jsonUserConfigPath)) {
      yield* Effect.logDebug('User data file exists, loading it');
      yield* load.pipe(
        Effect.catch(error =>
          Effect.gen(function* () {
            if (!initialize) {
              return yield* new UserDataReadError({ file: jsonUserConfigPath, cause: error });
            }

            yield* Effect.logDebug(
              'Failed to load user data file (empty or corrupted), resetting to defaults:',
              error
            );
            yield* writeJson(userData);
          })
        )
      );
    } else if (initialize) {
      yield* Effect.logDebug('User data file does not exist, creating a new one');
      yield* writeJson(userData);
    }

    // Resolve API key: env var > keyring > legacy plaintext.
    if (Option.isNone(apiKey) && !useLegacyStorage) {
      const plaintextOnDisk = userData.apiKey;
      const fromKeyring = yield* readKeyring(kDeps);

      if (Option.isSome(fromKeyring)) {
        storedApiKey = fromKeyring;
        userData = { ...userData, apiKey: fromKeyring };

        if (initialize && Option.isSome(plaintextOnDisk)) {
          yield* Effect.logDebug('Clearing stale plaintext api_key from user_data.json');
          yield* writeJson(userData);
        }
      } else if (initialize && Option.isSome(plaintextOnDisk)) {
        yield* Effect.logDebug('Migrating legacy api_key from user_data.json to the OS keyring');
        const migrated = yield* writeKeyring(kDeps, plaintextOnDisk.value);

        keepApiKeyInFile = !migrated;

        if (migrated) {
          yield* Effect.logInfo('Composio API key migrated from user_data.json to the OS keyring');
          yield* writeJson(userData);
        }
      }
    }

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
  });

export const rawComposioUserContextLive = Layer.effect(ComposioUserContext, makeUserContext(true));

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
const userContextLayer = (initialize: boolean) => {
  const config = initialize ? ComposioCliUserConfigLive : CliUserConfigForParsing;

  return Layer.unwrap(
    Effect.gen(function* () {
      const cliConfig = yield* ComposioCliUserConfig;
      const backend = resolveMacOSBackend(cliConfig.data.security);

      return Layer.provide(
        Layer.effect(ComposioUserContext, makeUserContext(initialize)),
        Layer.mergeAll(KeyringLiveWithBackend(backend), config)
      );
    }).pipe(Effect.provide(config))
  );
};

export const ComposioUserContextLive = userContextLayer(true);

/**
 * The user context of a command that only inspects the stored login: it creates, repairs, and
 * migrates nothing, `config.json` included, and fails with `UserDataReadError` when
 * `user_data.json` cannot be read.
 */
export const ComposioUserContextForInspection = userContextLayer(false);
