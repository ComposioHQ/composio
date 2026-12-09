import { Effect } from 'effect';
import { AGENT_HOST_LABELS, AGENT_HOSTS, type AgentHost } from 'src/services/agent-host';
import { hasHostConfigDirectory } from 'src/services/agent-host-env';
import { isLegacyPluginActive } from 'src/services/agent-hook-legacy-plugin';
import { updateHookRegistration } from 'src/services/agent-hook-registration';
import type { SetupTarget } from 'src/services/setup';
import { SetupCommandError } from 'src/services/setup-command-error';
import { TerminalUI } from 'src/services/terminal-ui';

const formatHosts = (hosts: ReadonlyArray<AgentHost>): string =>
  hosts.map(host => AGENT_HOST_LABELS[host]).join(' and ');

const LEGACY_PLUGIN_REMOVAL: Readonly<Record<AgentHost, string>> = {
  claude: 'claude plugin uninstall composio@composio --scope user',
  codex: 'codex plugin remove composio@composio',
};

const resolveHosts = (target: SetupTarget) => {
  if (target === 'auto') return Effect.filter(AGENT_HOSTS, hasHostConfigDirectory);
  return Effect.succeed(target === 'all' ? AGENT_HOSTS : [target]);
};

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

export const runSetupHooks = ({
  target,
  uninstall,
  yes,
}: {
  readonly target: SetupTarget;
  readonly uninstall: boolean;
  readonly yes: boolean;
}) =>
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
          if (host === 'codex' && legacyPluginActive) {
            yield* ui.error(
              'In Codex, open `/hooks` and trust the two Composio CLI hooks. Then run `codex plugin remove composio@composio` to switch from the plugin hooks to the CLI hooks.'
            );
          } else if (host === 'codex') {
            yield* ui.error(
              'In Codex, open `/hooks` and trust the two Composio CLI hooks before using them.'
            );
          } else if (legacyPluginActive) {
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
  });
