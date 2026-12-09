import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import { Effect, Option, Schema } from 'effect';
import { COMPOSIO_AGENT_PLUGIN_ID, type HookHost } from './agent-host';
import { hostConfigDirectory } from './agent-host-env';

export const readPluginConfigIfPresent = (file: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    return yield* fs.readFileString(file).pipe(
      Effect.map(Option.some),
      Effect.catchReason('PlatformError', 'NotFound', () => Effect.succeed(Option.none()))
    );
  });

const decodeClaudePluginSettings = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Struct({
      enabledPlugins: Schema.optionalKey(
        Schema.Struct({ [COMPOSIO_AGENT_PLUGIN_ID]: Schema.optionalKey(Schema.Boolean) })
      ),
    })
  )
);

// An unrecognized registry and an unrecognized entry carry different evidence about installs.
const ClaudePluginInstalls = Schema.NullOr(Schema.Array(Schema.Unknown)).pipe(
  Schema.catchDecoding(() => Effect.succeed(Option.some(null)))
);

export const decodeClaudeInstalledPlugins = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Struct({ plugins: Schema.Record(Schema.String, ClaudePluginInstalls) })
  )
);

const parseToml = Option.liftThrowable(Bun.TOML.parse);
const decodeCodexPlugins = Schema.decodeUnknownOption(
  Schema.Struct({
    plugins: Schema.optionalKey(
      Schema.Struct({
        [COMPOSIO_AGENT_PLUGIN_ID]: Schema.optionalKey(
          Schema.Struct({ enabled: Schema.optionalKey(Schema.Boolean) })
        ),
      })
    ),
  })
);

/** A decoded config may omit the plugin entry. A failed decode leaves its presence unknown. */
export const decodeCodexPluginEntry = (configToml: string) =>
  parseToml(configToml).pipe(
    Option.flatMap(decodeCodexPlugins),
    Option.map(config => config.plugins?.[COMPOSIO_AGENT_PLUGIN_ID])
  );

const claudePluginActive = Effect.gen(function* () {
  const path = yield* Path.Path;
  const configDir = yield* hostConfigDirectory('claude');
  const settings = yield* readPluginConfigIfPresent(path.join(configDir, 'settings.json'));
  const enabled = Option.flatMap(settings, decodeClaudePluginSettings);
  if (
    !Option.exists(enabled, config => config.enabledPlugins?.[COMPOSIO_AGENT_PLUGIN_ID] === true)
  ) {
    return false;
  }

  const installed = yield* readPluginConfigIfPresent(
    path.join(configDir, 'plugins', 'installed_plugins.json')
  );
  if (Option.isNone(installed)) return false;
  const registry = decodeClaudeInstalledPlugins(installed.value);
  if (Option.isNone(registry)) return true;
  return (registry.value.plugins[COMPOSIO_AGENT_PLUGIN_ID]?.length ?? 0) > 0;
});

const codexPluginActive = Effect.gen(function* () {
  const path = yield* Path.Path;
  const configDir = yield* hostConfigDirectory('codex');
  const config = yield* readPluginConfigIfPresent(path.join(configDir, 'config.toml'));
  return Option.exists(
    Option.flatMap(config, decodeCodexPluginEntry),
    plugin => plugin !== undefined && plugin.enabled !== false
  );
});

/** The hosts a `composio@composio` plugin with hooks of its own can be enabled for. */
const legacyPluginActive: Partial<Record<HookHost, typeof claudePluginActive>> = {
  claude: claudePluginActive,
  codex: codexPluginActive,
};

/** Defer to user-level legacy plugins while their hooks are enabled. */
export const isLegacyPluginActive = (host: HookHost) =>
  (legacyPluginActive[host] ?? Effect.succeed(false)).pipe(Effect.orElseSucceed(() => false));
