import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import { Effect, Option, Schema } from 'effect';
import { COMPOSIO_AGENT_PLUGIN_ID, type HookHost } from './agent-host';
import { hostConfigDirectory } from './agent-host-env';

/**
 * Plugins whose own hooks do what the CLI hooks do. `composio@composio-claude` also fires its
 * own `SessionStart` in Claude Code.
 */
const LEGACY_PLUGIN_IDS: Readonly<Record<HookHost, ReadonlyArray<string>>> = {
  claude: [COMPOSIO_AGENT_PLUGIN_ID, 'composio@composio-claude'],
  codex: [COMPOSIO_AGENT_PLUGIN_ID],
};

const NO_PLUGINS: ReadonlyArray<string> = [];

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
      enabledPlugins: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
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

const claudeActivePlugins = Effect.gen(function* () {
  const path = yield* Path.Path;
  const configDir = yield* hostConfigDirectory('claude');
  const settings = yield* readPluginConfigIfPresent(path.join(configDir, 'settings.json'));
  const enabledPlugins = Option.getOrUndefined(
    Option.flatMap(settings, decodeClaudePluginSettings)
  )?.enabledPlugins;
  const enabled = LEGACY_PLUGIN_IDS.claude.filter(id => enabledPlugins?.[id] === true);

  if (enabled.length === 0) return [];

  const installed = yield* readPluginConfigIfPresent(
    path.join(configDir, 'plugins', 'installed_plugins.json')
  );

  if (Option.isNone(installed)) return [];

  const registry = decodeClaudeInstalledPlugins(installed.value);

  if (Option.isNone(registry)) return enabled;

  return enabled.filter(id => (registry.value.plugins[id]?.length ?? 0) > 0);
});

const codexActivePlugins = Effect.gen(function* () {
  const path = yield* Path.Path;
  const configDir = yield* hostConfigDirectory('codex');
  const config = yield* readPluginConfigIfPresent(path.join(configDir, 'config.toml'));

  return Option.exists(
    Option.flatMap(config, decodeCodexPluginEntry),
    plugin => plugin !== undefined && plugin.enabled !== false
  )
    ? LEGACY_PLUGIN_IDS.codex
    : NO_PLUGINS;
});

const legacyActivePlugins: Record<HookHost, typeof codexActivePlugins> = {
  claude: claudeActivePlugins,
  codex: codexActivePlugins,
};

/** The user-level Composio plugins enabled for `host` whose own hooks replace the CLI hooks. */
export const activeLegacyPlugins = (host: HookHost) =>
  legacyActivePlugins[host].pipe(Effect.orElseSucceed((): ReadonlyArray<string> => []));

/** The command that removes the user-level plugin `id` from `host`. */
export const legacyPluginRemoval = (host: HookHost, id: string) =>
  host === 'claude' ? `claude plugin uninstall ${id} --scope user` : `codex plugin remove ${id}`;

/** Defer to user-level legacy plugins while their hooks are enabled. */
export const isLegacyPluginActive = (host: HookHost) =>
  Effect.map(activeLegacyPlugins(host), plugins => plugins.length > 0);
