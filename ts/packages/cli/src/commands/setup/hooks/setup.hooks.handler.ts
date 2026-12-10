import { Effect, Match } from 'effect';
import { HOOK_HOST_PROFILES, HOOK_HOSTS, type HookHost } from 'src/services/agent-host';
import { hasHostConfigDirectory } from 'src/services/agent-host-env';
import { isLegacyPluginActive } from 'src/services/agent-hook-legacy-plugin';
import { updateHookRegistration } from 'src/services/agent-hook-registration';
import { SetupCommandError, type SetupFailureReasonCode } from 'src/services/setup-command-error';
import { TerminalUI } from 'src/services/terminal-ui';

type HookTarget = 'auto' | 'all' | HookHost;

export const resolveHookSetupHosts = Match.type<HookTarget>().pipe(
  Match.when('auto', () => Effect.filter(HOOK_HOSTS, hasHostConfigDirectory)),
  Match.when('all', () => Effect.succeed(HOOK_HOSTS)),
  Match.orElse(host => Effect.succeed([host]))
);

const registrationMessage = (label: string, file: string, uninstall: boolean, changed: boolean) =>
  Match.value({ uninstall, changed }).pipe(
    Match.when(
      { uninstall: true, changed: true },
      () => `Removed the Composio hooks for ${label} from ${file}.`
    ),
    Match.when({ uninstall: true }, () => `No Composio hooks registered for ${label}.`),
    Match.when({ changed: true }, () => `Registered the Composio hooks for ${label} in ${file}.`),
    Match.orElse(() => `The Composio hooks for ${label} are already registered.`)
  );

export const showHookInstallInstructions = (
  ui: typeof TerminalUI.Service,
  host: HookHost,
  legacy: boolean
) => {
  if (host === 'codex') {
    const trust = 'In Codex, open `/hooks` and trust the two Composio CLI hooks';

    return ui.error(
      legacy
        ? `${trust}. Then run \`codex plugin remove composio@composio\` to switch from the plugin hooks to the CLI hooks.`
        : `${trust} before using them.`
    );
  }

  if (legacy) {
    return ui.log.warn(
      'The Composio plugin is still enabled for Claude Code, so its own hooks keep running and the CLI hooks stay silent. Run `claude plugin uninstall composio@composio --scope user` to hand over to the CLI hooks.'
    );
  }

  return Effect.void;
};

const configureHost = (host: HookHost, uninstall: boolean) =>
  Effect.gen(function* () {
    const ui = yield* TerminalUI;
    const { file, changed, registered } = yield* updateHookRegistration(
      host,
      uninstall ? 'uninstall' : 'install'
    );
    const legacy = yield* isLegacyPluginActive(host);
    const message = registrationMessage(HOOK_HOST_PROFILES[host].label, file, uninstall, changed);

    yield* changed ? ui.log.success(message) : ui.log.info(message);

    if (!uninstall) yield* showHookInstallInstructions(ui, host, legacy);

    return { target: host, file, changed, registered, legacy_plugin_active: legacy };
  });

export const runSetupHooks = ({
  target,
  uninstall,
  yes,
}: {
  readonly target: HookTarget;
  readonly uninstall: boolean;
  readonly yes: boolean;
}) =>
  Effect.gen(function* () {
    const ui = yield* TerminalUI;
    const hosts = yield* resolveHookSetupHosts(target);
    const operation = uninstall ? 'uninstall' : 'setup';

    const fail = (reasonCode: SetupFailureReasonCode, message: string) =>
      ui
        .error(message)
        .pipe(
          Effect.andThen(Effect.fail(new SetupCommandError({ operation, reasonCode, message })))
        );

    if (hosts.length === 0) {
      return yield* fail(
        'no_host_detected',
        'No supported agent host was detected. Pass `--target` with a host name to configure it explicitly.'
      );
    }

    if (!yes && !(yield* ui.capabilities).canPrompt) {
      return yield* fail(
        'non_interactive_requires_yes',
        `Non-interactive ${uninstall ? 'removal' : 'setup'} of Composio hooks requires \`--yes\` to approve local changes.`
      );
    }

    const labels = hosts.map(host => HOOK_HOST_PROFILES[host].label).join(', ');
    const action = uninstall ? 'Remove the Composio hooks from' : 'Register the Composio hooks for';
    const confirmed =
      yes || (yield* ui.confirm(`${action} ${labels}?`, { defaultValue: !uninstall }));

    if (!confirmed) return yield* ui.log.info('No changes made.');

    const results = yield* Effect.forEach(hosts, host => configureHost(host, uninstall));

    yield* ui.output(JSON.stringify(results));
  });
