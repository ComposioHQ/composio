import { Effect, Match } from 'effect';
import { AGENT_HOST_LABELS, AGENT_HOSTS } from 'src/services/agent-host';
import { isLegacyPluginActive } from 'src/services/agent-hook-legacy-plugin';
import { updateHookRegistration } from 'src/services/agent-hook-registration';
import { hasHostConfigDirectory } from 'src/services/agent-host-env';
import type { SetupTarget } from 'src/services/setup';
import { SetupCommandError, type SetupFailureReasonCode } from 'src/services/setup-command-error';
import { TerminalUI } from 'src/services/terminal-ui';

const resolveHosts = Match.type<SetupTarget>().pipe(
  Match.when('auto', () => Effect.filter(AGENT_HOSTS, hasHostConfigDirectory)),
  Match.when('all', () => Effect.succeed(AGENT_HOSTS)),
  Match.orElse(host => Effect.succeed([host]))
);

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
    const hosts = yield* resolveHosts(target);
    const operation = uninstall ? 'uninstall' : 'setup';
    const fail = (reasonCode: SetupFailureReasonCode, message: string) =>
      ui
        .error(message)
        .pipe(Effect.andThen(new SetupCommandError({ operation, reasonCode, message })));

    if (hosts.length === 0) {
      return yield* fail(
        'no_host_detected',
        'No supported agent host was detected. Install Claude Code or Codex, or pass `--target claude` or `--target codex`.'
      );
    }
    if (!yes && !(yield* ui.capabilities).canPrompt) {
      return yield* fail(
        'non_interactive_requires_yes',
        `Non-interactive ${uninstall ? 'removal' : 'setup'} of Composio hooks requires \`--yes\` to approve local changes.`
      );
    }
    const labels = hosts.map(host => AGENT_HOST_LABELS[host]).join(' and ');
    const action = uninstall ? 'Remove the Composio hooks from' : 'Register the Composio hooks for';
    const confirmed =
      yes || (yield* ui.confirm(`${action} ${labels}?`, { defaultValue: !uninstall }));
    if (!confirmed) return yield* ui.log.info('No changes made.');

    const mode = uninstall ? 'uninstall' : 'install';
    const results = yield* Effect.forEach(hosts, host =>
      Effect.gen(function* () {
        const { file, changed, registered } = yield* updateHookRegistration(host, mode);
        const label = AGENT_HOST_LABELS[host];
        const legacy = yield* isLegacyPluginActive(host);
        const message = Match.value({ uninstall, changed }).pipe(
          Match.when(
            { uninstall: true, changed: true },
            () => `Removed the Composio hooks for ${label} from ${file}.`
          ),
          Match.when({ uninstall: true }, () => `No Composio hooks registered for ${label}.`),
          Match.when(
            { changed: true },
            () => `Registered the Composio hooks for ${label} in ${file}.`
          ),
          Match.orElse(() => `The Composio hooks for ${label} are already registered.`)
        );
        yield* changed ? ui.log.success(message) : ui.log.info(message);
        yield* Match.value({ uninstall, host, legacy }).pipe(
          Match.when({ uninstall: false, host: 'codex' }, () =>
            ui.error(
              'In Codex, open `/hooks` and trust the two Composio CLI hooks' +
                (legacy
                  ? '. Then run `codex plugin remove composio@composio` to switch from the plugin hooks to the CLI hooks.'
                  : ' before using them.')
            )
          ),
          Match.when({ uninstall: false, legacy: true }, () =>
            ui.log.warn(
              'The Composio plugin is still enabled for Claude Code, so its own hooks keep running and the CLI hooks stay silent. Run `claude plugin uninstall composio@composio --scope user` to hand over to the CLI hooks.'
            )
          ),
          Match.orElse(() => Effect.void)
        );
        return { target: host, file, changed, registered, legacy_plugin_active: legacy };
      })
    );
    yield* ui.output(JSON.stringify(results));
  });
