import * as BunPath from '@effect/platform-bun/BunPath';
import { makeKeyringService, KeyringService } from '@composio/cli-keyring/effect';
import { type CredentialStore, CredentialPersistence, KeyringError } from '@composio/cli-keyring';
import { ConfigProvider, Effect, Layer, Option, PlatformError, Schema } from 'effect';
import * as FileSystem from 'effect/FileSystem';
import path from 'node:path';
import { CliUserConfig } from 'src/models/cli-user-config';
import { ComposioCliUserConfig } from 'src/services/cli-user-config';
import { defaultNodeOs, NodeOs } from 'src/services/node-os';
import { ComposioUserContext, rawComposioUserContextLive } from 'src/services/user-context';

/** Two cache directories that share one OS keyring slot, as `COMPOSIO_CACHE_DIR` allows. */
export const CACHES = ['A', 'B'] as const;
export type CacheName = (typeof CACHES)[number];

/** Login `n` stores `keyOf(n)` with org `orgOf(n)`, so a pairing can be checked by name alone. */
export const keyOf = (generation: number) => `uak_gen_${generation}`;
export const orgOf = (generation: number) => `org_${generation}`;
export const generationOfKey = (key: string) => Number(key.replace('uak_gen_', ''));
export const generationOfOrg = (org: string) => Number(org.split('_')[1]);

const cliConfig = (security: 'auto' | 'keychain') =>
  Layer.succeed(
    ComposioCliUserConfig,
    ComposioCliUserConfig.of({
      data: {
        channel: 'beta',
        developerModeEnabled: true,
        developerDangerousCommandsEnabled: false,
        experimentalFeatures: {},
        artifactDirectory: undefined,
        security,
      },
      raw: CliUserConfig.make({
        developer: { enabled: true, destructiveActions: false },
        experimentalFeatures: {},
        artifactDirectory: Option.none(),
        security,
      }),
      channel: 'beta',
      isDevModeEnabled: () => true,
      areDeveloperDangerousCommandsEnabled: () => false,
      isExperimentalFeatureEnabled: () => true,
      update: () => Effect.void,
    })
  );

const injected = (method: string, target: string) =>
  PlatformError.systemError({
    _tag: 'Unknown',
    module: 'FileSystem',
    method,
    pathOrDescriptor: target,
    description: 'injected fault',
  });

/**
 * A temporary home with real files, the real credential lock, and an in-memory keyring that
 * can be disconnected or made to fail once. Every `open` is a fresh process context.
 */
export const makeCredentialWorld = Effect.gen(function* () {
  const disk = yield* FileSystem.FileSystem;
  const home = yield* disk.makeTempDirectoryScoped();
  const slot = new Map<string, Uint8Array>();
  const faults = {
    online: true,
    failNextKeyringDelete: false,
    failNextKeyringWrite: false,
    failNextFileWrite: false,
    failNextOwnershipWrite: false,
  };

  const offline = () => new KeyringError({ kind: 'NoStorageAccess', cause: 'disconnected' });

  const store: CredentialStore = {
    id: 'memory',
    vendor: 'test',
    persistence: () => CredentialPersistence.UntilDelete,
    async setSecret(service, user, secret) {
      if (!faults.online) throw offline();

      if (faults.failNextKeyringWrite) {
        faults.failNextKeyringWrite = false;
        throw new KeyringError({ kind: 'PlatformFailure', cause: 'injected write failure' });
      }

      slot.set(`${service}\0${user}`, new Uint8Array(secret));
    },
    async getSecret(service, user) {
      if (!faults.online) throw offline();

      const value = slot.get(`${service}\0${user}`);

      if (!value) throw new KeyringError({ kind: 'NoEntry' });

      return value;
    },
    async deleteCredential(service, user) {
      if (!faults.online) throw offline();

      if (faults.failNextKeyringDelete) {
        faults.failNextKeyringDelete = false;
        throw new KeyringError({ kind: 'PlatformFailure', cause: 'injected fault' });
      }

      if (!slot.delete(`${service}\0${user}`)) throw new KeyringError({ kind: 'NoEntry' });
    },
  };
  // The last step of every user_data.json write, so a failure leaves the old file in place.
  const files = FileSystem.make({
    ...disk,
    rename: (from, to) => {
      if (faults.failNextOwnershipWrite && to.endsWith('keyring.id')) {
        faults.failNextOwnershipWrite = false;
        return Effect.fail(injected('rename', to));
      }

      if (faults.failNextFileWrite && to.endsWith('user_data.json')) {
        faults.failNextFileWrite = false;
        return disk
          .remove(from, { force: true })
          .pipe(Effect.ignore, Effect.andThen(Effect.fail(injected('rename', to))));
      }

      return disk.rename(from, to);
    },
  });

  const cacheDir = (cache: CacheName) => path.join(home, `cache-${cache}`);

  const open = (
    cache: CacheName,
    options: { readonly env?: Record<string, string>; readonly security?: 'auto' | 'keychain' } = {}
  ) =>
    ComposioUserContext.pipe(
      Effect.provide(rawComposioUserContextLive),
      Effect.provide(
        Layer.mergeAll(
          cliConfig(options.security ?? 'keychain'),
          Layer.succeed(KeyringService, makeKeyringService(store)),
          Layer.succeed(FileSystem.FileSystem, files),
          BunPath.layer,
          Layer.succeed(NodeOs, defaultNodeOs({ homedir: home })),
          Layer.succeed(
            ConfigProvider.ConfigProvider,
            ConfigProvider.fromEnv({
              env: { COMPOSIO_CACHE_DIR: cacheDir(cache), ...options.env },
            })
          )
        )
      )
    );

  const keyringValue = () => {
    const value = [...slot.values()][0];

    return value === undefined ? undefined : new TextDecoder().decode(value);
  };

  const rewrite = (cache: CacheName, patch: Record<string, string>) =>
    Effect.gen(function* () {
      const file = path.join(cacheDir(cache), 'user_data.json');
      const decode = Schema.decodeUnknownEffect(
        Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown))
      );
      const { api_key: _oldKey, ...rest } = yield* disk
        .readFileString(file)
        .pipe(Effect.flatMap(decode));

      yield* disk.writeFileString(file, JSON.stringify({ ...rest, ...patch }));
    });

  return {
    home,
    generationPath: path.join(home, '.composio', 'keyring.id'),
    restoreBackend: (cache: CacheName) => rewrite(cache, { base_url: 'https://example.com' }),
    legacyLogin: (cache: CacheName, key: string, org: string) =>
      Effect.gen(function* () {
        slot.set('com.composio.cli\0default', new TextEncoder().encode(key));
        yield* rewrite(cache, { org_id: org, base_url: 'https://example.com' });
      }),
    faults,
    open,
    keyringValue,
    userDataPath: (cache: CacheName) => path.join(cacheDir(cache), 'user_data.json'),
  };
});

export type CredentialWorld = Effect.Success<typeof makeCredentialWorld>;
