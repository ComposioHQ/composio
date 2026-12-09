import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import { Effect, Option } from 'effect';
import { COMPOSIO_AGENT_PLUGIN_ID, type AgentHost } from './agent-host';
import { hostConfigDirectory } from './agent-host-env';
import {
  decodeClaudeInstalledPlugins,
  decodeClaudePluginSettings,
  decodeCodexPluginEntry,
  readPluginConfigIfPresent,
} from './agent-plugin-config';
import { NodeOs } from './node-os';

/**
 * Coexistence with the hook-bearing plugins `composio setup` installs today
 * (`composio-plugin-cc` for Claude Code, `composio-plugin-openai` for Codex, both
 * `composio@composio`). Their SessionStart and UserPromptSubmit hooks do what the CLI hooks do,
 * so with both registered every chat would get its context twice and every compaction would be
 * counted twice. The plugins cannot see the CLI hooks, so the CLI hooks defer: while the plugin
 * is enabled for a host, they do nothing for it.
 *
 * Only the user-level configuration `composio setup` writes is read: a plugin enabled for one
 * project alone is not seen.
 */

/**
 * Claude Code runs the plugin when `settings.json` enables it (`enabledPlugins`) and
 * `plugins/installed_plugins.json` lists an install of it. An install list in a format this
 * version does not know counts as listing it, so an unknown format errs on the side of the
 * plugin's own hooks.
 */
const claudePluginActive = Effect.gen(function* () {
  const path = yield* Path.Path;
  const configDir = yield* hostConfigDirectory('claude');
  const settings = yield* readPluginConfigIfPresent(path.join(configDir, 'settings.json'));
  const configuration = Option.getOrUndefined(Option.flatMap(settings, decodeClaudePluginSettings));
  if (configuration?.enabledPlugins?.[COMPOSIO_AGENT_PLUGIN_ID] !== true) return false;

  const installed = yield* readPluginConfigIfPresent(
    path.join(configDir, 'plugins', 'installed_plugins.json')
  );
  if (Option.isNone(installed)) return false;
  const registry = decodeClaudeInstalledPlugins(installed.value);
  if (Option.isNone(registry)) return true;
  return (registry.value.plugins[COMPOSIO_AGENT_PLUGIN_ID]?.length ?? 0) > 0;
});

/**
 * Whether Codex's `config.toml` declares the plugin and does not disable it: Codex writes
 * `[plugins."composio@composio"]` with `enabled = true` when it adds the plugin and drops the
 * table when it removes it.
 */
export const codexConfigEnablesPlugin = (configToml: string): boolean =>
  Option.exists(
    decodeCodexPluginEntry(configToml),
    plugin => plugin !== undefined && plugin.enabled !== false
  );

const codexPluginActive = Effect.gen(function* () {
  const path = yield* Path.Path;
  const configDir = yield* hostConfigDirectory('codex');
  const config = yield* readPluginConfigIfPresent(path.join(configDir, 'config.toml'));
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
