import { Command, Flag } from 'effect/cli';
import { Effect } from 'effect';
import { AGENT_HOST_LABELS, AGENT_HOSTS, type AgentHost } from 'src/services/agent-host';
import { probeHostInstallation } from 'src/services/agent-host-env';
import { isLegacyPluginActive } from 'src/services/agent-hook-legacy-plugin';
import { updateHookRegistration } from 'src/services/agent-hook-registration';
import { SetupCommandError } from 'src/services/setup-command-error';
import { TerminalUI } from 'src/services/terminal-ui';

const target = Flag.Literals('target', ['auto', ...AGENT_HOSTS, 'all'] as const).pipe(
  Flag.withDefault('auto'),
  Flag.withDescription(
    'Agent host to configure: auto (every host with a config directory), claude, codex, or all'
  )
);

const uninstall = Flag.Boolean('uninstall').pipe(
  Flag.withDefault(false),
  Flag.withDescription('Remove the Composio hooks instead of registering them')
);

const yes = Flag.Boolean('yes').pipe(
  Flag.withAlias('y'),
  Flag.withDefault(false),
  Flag.withDescription('Accept the configuration changes without prompting')
);

const formatHosts = (hosts: ReadonlyArray<AgentHost>): string =>
  hosts.map(host => AGENT_HOST_LABELS[host]).join(' and ');

const LEGACY_PLUGIN_REMOVAL: Readonly<Record<AgentHost, string>> = {
  claude: 'claude plugin uninstall composio@composio --scope user',
  codex: 'codex plugin remove composio@composio',
};

/** The hosts `target` names; `auto` keeps the ones whose configuration directory exists. */
const resolveHosts = (target: 'auto' | AgentHost | 'all') =>
  Effect.gen(function* () {
    if (target === 'all') return AGENT_HOSTS;
    if (target !== 'auto') return [target];
    const present = yield* Effect.forEach(AGENT_HOSTS, host =>
      Effect.map(probeHostInstallation(host), probe => probe.configDirPresent)
    );
    return AGENT_HOSTS.filter((_, index) => present[index]);
  });

const failSetup = (
  message: string,
  operation: 'setup' | 'uninstall',
  reasonCode: 'no_host_detected' | 'non_interactive_requires_yes'
) =>
  Effect.gen(function* () {
    const ui = yield* TerminalUI;
    yield* ui.error(message);
    return yield* new SetupCommandError({ message, operation, reasonCode });
  });

/**
 * `composio setup hooks`: registers the CLI-owned agent hooks (`composio internal hook …`) in
 * the user-level hook configuration of Claude Code and Codex, or removes them with
 * `--uninstall`. Idempotent; hooks that are not Composio's are kept as they are. Plain
 * `composio setup` is unchanged: it still installs the plugins, whose own hooks the CLI hooks
 * defer to while they are enabled (`agent-hook-legacy-plugin.ts`).
 *
 * Prints a JSON array with one `{ target, file, changed, registered, legacy_plugin_active }`
 * entry per host.
 */
export const setupHooksCmd = Command.make(
  'hooks',
  { target, uninstall, yes },
  ({ target, uninstall, yes }) =>
    Effect.gen(function* () {
      const ui = yield* TerminalUI;
      const terminal = yield* ui.capabilities;
      const operation = uninstall ? 'uninstall' : 'setup';
      const hosts = yield* resolveHosts(target);
      if (hosts.length === 0) {
        return yield* failSetup(
          'No supported agent host was detected. Install Claude Code or Codex, or pass `--target claude` or `--target codex`.',
          operation,
          'no_host_detected'
        );
      }

      if (!yes) {
        if (!terminal.canPrompt) {
          return yield* failSetup(
            `Non-interactive ${uninstall ? 'removal' : 'setup'} of Composio hooks requires \`--yes\` to approve local changes.`,
            operation,
            'non_interactive_requires_yes'
          );
        }
        const confirmed = yield* ui.confirm(
          uninstall
            ? `Remove the Composio hooks from ${formatHosts(hosts)}?`
            : `Register the Composio hooks for ${formatHosts(hosts)}?`,
          { defaultValue: !uninstall }
        );
        if (!confirmed) {
          yield* ui.log.info('No changes made.');
          return;
        }
      }

      const results = yield* Effect.forEach(hosts, host =>
        Effect.gen(function* () {
          const result = yield* updateHookRegistration(host, uninstall ? 'uninstall' : 'install');
          const legacyPluginActive = yield* isLegacyPluginActive(host);
          const label = AGENT_HOST_LABELS[host];
          if (uninstall) {
            yield* result.changed
              ? ui.log.success(`Removed the Composio hooks for ${label} from ${result.file}.`)
              : ui.log.info(`No Composio hooks registered for ${label}.`);
          } else {
            yield* result.changed
              ? ui.log.success(`Registered the Composio hooks for ${label} in ${result.file}.`)
              : ui.log.info(`The Composio hooks for ${label} are already registered.`);
            if (legacyPluginActive) {
              yield* ui.log.warn(
                `The Composio plugin is still enabled for ${label}, so its own hooks keep running and the CLI hooks stay silent. Run \`${LEGACY_PLUGIN_REMOVAL[host]}\` to hand over to the CLI hooks.`
              );
            }
          }
          return { ...result, legacyPluginActive };
        })
      );

      yield* ui.output(
        JSON.stringify(
          results.map(result => ({
            target: result.host,
            file: result.file,
            changed: result.changed,
            registered: result.registered,
            legacy_plugin_active: result.legacyPluginActive,
          }))
        )
      );
    })
).pipe(
  Command.withDescription('Register or remove the Composio CLI hooks for Claude Code and Codex.'),
  Command.withExamples([
    { command: 'composio setup hooks --yes' },
    { command: 'composio setup hooks --target claude --yes' },
    { command: 'composio setup hooks --uninstall --target all --yes' },
  ])
);
