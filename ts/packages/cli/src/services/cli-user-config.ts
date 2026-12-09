import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import type * as PlatformError from 'effect/PlatformError';
import { Context, Effect, Layer, Option, Predicate, Schema } from 'effect';
import { JsonRecordSchema } from 'src/effects/json';
import { resolveCacheDir, setupCacheDir } from 'src/effects/setup-cache-dir';
import { getVersion } from 'src/effects/version';
import {
  CliUserConfig,
  cliUserConfigFromJSON,
  cliUserConfigToJSON,
} from 'src/models/cli-user-config';
import { isExperimentalFeatureEnabledByDefault } from 'src/experimental-features';
import * as constants from 'src/constants';
import type { CliReleaseChannel } from 'src/constants';

export type CliUserConfigResolved = {
  readonly channel: CliReleaseChannel;
  readonly developerModeEnabled: boolean;
  readonly developerDangerousCommandsEnabled: boolean;
  readonly experimentalFeatures: Readonly<Record<string, boolean>>;
  readonly artifactDirectory: string | undefined;
  /**
   * Where the CLI stores the Composio API key. See the
   * `SecurityBackend` type in `src/models/cli-user-config.ts`.
   * Default: `"auto"` (plaintext `user_data.json`, backwards-compatible
   * with every prior CLI release).
   */
  readonly security: 'auto' | 'json' | 'keychain-subprocess' | 'keychain';
};

const detectReleaseChannel = (version: string): CliReleaseChannel =>
  /-[0-9A-Za-z.-]+$/.test(version) ? 'beta' : 'stable';

const DEFAULT_CLI_USER_CONFIG = CliUserConfig.make({
  developer: {
    enabled: true,
    destructiveActions: false,
  },
  experimentalFeatures: {},
  artifactDirectory: Option.none(),
  security: 'auto',
});

const decodeConfigJson = Schema.decodeUnknownEffect(Schema.fromJsonString(JsonRecordSchema));

export const resolveCliConfigPath = Effect.gen(function* () {
  const path = yield* Path.Path;
  const configDir = yield* setupCacheDir;
  return path.join(configDir, constants.CLI_CONFIG_FILE_NAME);
});

export class ComposioCliUserConfig extends Context.Service<
  ComposioCliUserConfig,
  {
    readonly data: CliUserConfigResolved;
    readonly raw: CliUserConfig;
    readonly channel: CliReleaseChannel;
    readonly isDevModeEnabled: () => boolean;
    readonly areDeveloperDangerousCommandsEnabled: () => boolean;
    readonly isExperimentalFeatureEnabled: (feature: string) => boolean;
    readonly update: (
      next: Partial<CliUserConfig>
    ) => Effect.Effect<void, Schema.SchemaError | PlatformError.PlatformError, never>;
  }
>()('ComposioCliUserConfig') {}

const resolveConfig = (raw: CliUserConfig, channel: CliReleaseChannel): CliUserConfigResolved => ({
  channel,
  developerModeEnabled: raw.developer.enabled,
  developerDangerousCommandsEnabled: raw.developer.destructiveActions,
  experimentalFeatures: raw.experimentalFeatures,
  artifactDirectory: Option.getOrUndefined(raw.artifactDirectory),
  security: raw.security,
});

const cliUserConfigLayer = (initialize: boolean) =>
  Layer.effect(
    ComposioCliUserConfig,
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const version = yield* getVersion;
      const channel = detectReleaseChannel(version);
      const path = yield* Path.Path;
      const configDir = yield* initialize ? setupCacheDir : resolveCacheDir;
      const jsonConfigPath = path.join(configDir, constants.CLI_CONFIG_FILE_NAME);

      let rawConfig = DEFAULT_CLI_USER_CONFIG;

      const normalizeRawConfigJson = (value: unknown): unknown => {
        if (!Predicate.isObject(value)) {
          return value;
        }

        const record = { ...value };
        const existingDeveloper = Predicate.isObject(record.developer)
          ? { ...record.developer }
          : {};

        if (!('enabled' in existingDeveloper) && 'developer_mode_enabled' in record) {
          existingDeveloper.enabled = record.developer_mode_enabled;
        }
        if (
          !('destructive_actions' in existingDeveloper) &&
          'developer_dangerous_commands_enabled' in record
        ) {
          existingDeveloper.destructive_actions = record.developer_dangerous_commands_enabled;
        }

        delete record.developer_mode_enabled;
        delete record.developer_dangerous_commands_enabled;

        record.developer = existingDeveloper;
        return record;
      };

      const persist = (next: CliUserConfig) =>
        Effect.gen(function* () {
          const encoded = yield* cliUserConfigToJSON(next);
          yield* fs.writeFileString(jsonConfigPath, encoded);
          rawConfig = next;
        });

      const update = (
        next: Partial<CliUserConfig>
      ): Effect.Effect<void, Schema.SchemaError | PlatformError.PlatformError, never> =>
        persist(
          CliUserConfig.make({
            ...rawConfig,
            ...next,
          })
        );

      const load = Effect.gen(function* () {
        const configJson = yield* fs.readFileString(jsonConfigPath, 'utf8');
        const parsed = yield* decodeConfigJson(configJson);
        rawConfig = yield* cliUserConfigFromJSON(JSON.stringify(normalizeRawConfigJson(parsed)));
        return rawConfig;
      });

      if (!initialize) {
        yield* Effect.ignore(load);
      } else if (yield* fs.exists(jsonConfigPath)) {
        yield* load.pipe(Effect.catch(() => persist(DEFAULT_CLI_USER_CONFIG)));
      } else {
        yield* persist(rawConfig);
      }

      const isExperimentalFeatureEnabled = (feature: string) => {
        const configured = resolveConfig(rawConfig, channel).experimentalFeatures[feature];
        return configured ?? isExperimentalFeatureEnabledByDefault(feature, channel);
      };

      return ComposioCliUserConfig.of({
        get data() {
          return resolveConfig(rawConfig, channel);
        },
        get raw() {
          return rawConfig;
        },
        channel,
        isDevModeEnabled: () => resolveConfig(rawConfig, channel).developerModeEnabled,
        areDeveloperDangerousCommandsEnabled: () =>
          resolveConfig(rawConfig, channel).developerDangerousCommandsEnabled,
        isExperimentalFeatureEnabled,
        update,
      });
    })
  );

/** Loads command visibility before parsing without creating or repairing the user config. */
export const CliUserConfigForParsing = cliUserConfigLayer(false);
export const ComposioCliUserConfigLive = cliUserConfigLayer(true);
