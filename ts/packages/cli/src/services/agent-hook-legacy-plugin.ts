import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import { Effect, Option, Predicate, Schema } from 'effect';
import { COMPOSIO_AGENT_PLUGIN_ID, type AgentHost } from './agent-host';
import { hostConfigDirectory } from './agent-host-env';
import { NodeOs } from './node-os';

/**
 * Coexistence with the hook-bearing plugins `composio setup` installs today
 * (`composio-plugin-cc` for Claude Code, `composio-plugin-openai` for Codex, both
 * `composio@composio`). Their SessionStart and UserPromptSubmit hooks do what the CLI hooks do,
 * so with both registered every chat would get its context twice and every compaction would be
 * counted twice. The plugins cannot see the CLI hooks, so the CLI hooks defer: while the plugin
 * is enabled for a host, they do nothing for it. Removing the plugin hands over to the CLI hooks
 * with no other step.
 *
 * Only the user-level configuration `composio setup` writes is read: a plugin enabled for one
 * project alone is not seen. Remove this module once the plugins carry no hooks (CLI v1.0.0).
 */

const decodeJson = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Unknown));

const asRecord = (value: unknown): Record<string, unknown> | undefined =>
  Predicate.isObject(value) && !Array.isArray(value) ? value : undefined;

/** The file's contents, or none when it does not exist. Fails when it exists but is unreadable. */
const readIfPresent = (file: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    if (!(yield* fs.exists(file))) return Option.none<string>();
    return Option.some(yield* fs.readFileString(file));
  });

/**
 * Claude Code runs the plugin when `settings.json` enables it (`enabledPlugins`) and
 * `plugins/installed_plugins.json` lists an install of it. An install list in a format this
 * version does not know counts as listing it, so an unknown format errs on the side of the
 * plugin's own hooks.
 */
const claudePluginActive = Effect.gen(function* () {
  const path = yield* Path.Path;
  const configDir = yield* hostConfigDirectory('claude');
  const settings = yield* readIfPresent(path.join(configDir, 'settings.json'));
  const enabledPlugins = asRecord(
    asRecord(Option.getOrUndefined(Option.flatMap(settings, decodeJson)))?.enabledPlugins
  );
  if (enabledPlugins?.[COMPOSIO_AGENT_PLUGIN_ID] !== true) return false;

  const installed = yield* readIfPresent(path.join(configDir, 'plugins', 'installed_plugins.json'));
  if (Option.isNone(installed)) return false;
  const plugins = asRecord(asRecord(Option.getOrUndefined(decodeJson(installed.value)))?.plugins);
  if (plugins === undefined) return true;
  const installs = plugins[COMPOSIO_AGENT_PLUGIN_ID];
  return Array.isArray(installs) && installs.length > 0;
});

const CODEX_PLUGIN_TABLE = new RegExp(
  `^\\[\\s*plugins\\s*\\.\\s*"${COMPOSIO_AGENT_PLUGIN_ID.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}"\\s*\\]\\s*(?:#.*)?$`,
  'u'
);
const TOML_ENABLED = /^enabled\s*=\s*(true|false)\b/u;

/**
 * Whether Codex's `config.toml` declares the plugin and does not disable it: Codex writes
 * `[plugins."composio@composio"]` with `enabled = true` when it adds the plugin and drops the
 * table when it removes it.
 */
export const codexConfigEnablesPlugin = (configToml: string): boolean => {
  let inPluginTable = false;
  let declared = false;
  let enabled = true;
  for (const line of configToml.split(/\r?\n/u)) {
    const trimmed = line.trim();
    if (trimmed.startsWith('[')) {
      inPluginTable = CODEX_PLUGIN_TABLE.test(trimmed);
      declared ||= inPluginTable;
      continue;
    }
    if (!inPluginTable) continue;
    const setting = TOML_ENABLED.exec(trimmed);
    if (setting !== null) enabled = setting[1] === 'true';
  }
  return declared && enabled;
};

const codexPluginActive = Effect.gen(function* () {
  const path = yield* Path.Path;
  const configDir = yield* hostConfigDirectory('codex');
  const config = yield* readIfPresent(path.join(configDir, 'config.toml'));
  return Option.exists(config, codexConfigEnablesPlugin);
});

/**
 * Whether the legacy Composio plugin's own hooks run for `host`, so the CLI hooks must stay
 * silent. A configuration that cannot be read counts as no plugin. Never fails.
 */
export const isLegacyPluginActive = (
  host: AgentHost
): Effect.Effect<boolean, never, FileSystem.FileSystem | Path.Path | NodeOs> =>
  (host === 'claude' ? claudePluginActive : codexPluginActive).pipe(
    Effect.orElseSucceed(() => false)
  );
