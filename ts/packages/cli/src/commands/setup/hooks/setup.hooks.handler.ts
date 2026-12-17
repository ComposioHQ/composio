import { Effect, Match } from 'effect';
import { printWarning } from 'src/effects/print-warning';
import {
  COMPOSIO_AGENT_PLUGIN_ID,
  HOOK_HOST_PROFILES,
  HOOK_HOSTS,
  type HookHost,
} from 'src/services/agent-host';
import { hasHostConfigDirectory } from 'src/services/agent-host-env';
import { isLegacyPluginActive } from 'src/services/agent-hook-legacy-plugin';
import { updateHookRegistration } from 'src/services/agent-hook-registration';
import { detectCodexHookTrust, type CodexHookTrust } from 'src/services/codex-hook-trust';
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

const pluginServesHooks = (host: HookHost) =>
  `The ${COMPOSIO_AGENT_PLUGIN_ID} plugin is enabled for ${HOOK_HOST_PROFILES[host].label}, so its own hooks serve and the CLI hooks stand by.`;

const TRUST_STEP = 'choose "Review hooks", or open `/hooks`, and trust the two Composio CLI hooks.';

const CODEX_TRUST_WARNINGS: Readonly<Record<Exclude<CodexHookTrust, 'trusted'>, string>> = {
  untrusted: `Codex runs the Composio CLI hooks only after you trust them. When Codex shows "Hooks need review" at startup, ${TRUST_STEP}`,
  modified: `The Composio CLI hooks changed since you trusted them, so Codex stopped running them. When Codex shows "Hooks need review" at startup, ${TRUST_STEP}`,
  unknown: `Composio could not tell whether Codex trusts the Composio CLI hooks. If Codex shows "Hooks need review" at startup, ${TRUST_STEP}`,
};

/**
 * Says whether the plugin's hooks serve instead of the CLI hooks, warns about what keeps Codex
 * from running the CLI hooks, and returns the fields that report both in the command's JSON output.
 */
export const reportHookReadiness = (host: HookHost) =>
  Effect.gen(function* () {
    const ui = yield* TerminalUI;
    const legacy = yield* isLegacyPluginActive(host);

    if (legacy) yield* ui.log.info(pluginServesHooks(host));

    if (host === 'claude') return { legacy_plugin_active: legacy };

    const trust = yield* detectCodexHookTrust;

    if (trust !== 'trusted') yield* printWarning(ui, CODEX_TRUST_WARNINGS[trust]);

    return { legacy_plugin_active: legacy, codex_trust: trust };
  });

const configureHost = (host: HookHost, uninstall: boolean) =>
  Effect.gen(function* () {
    const ui = yield* TerminalUI;
    const { file, changed, registered } = yield* updateHookRegistration(
      host,
      uninstall ? 'uninstall' : 'install'
    );
    const message = registrationMessage(HOOK_HOST_PROFILES[host].label, file, uninstall, changed);

    yield* changed ? ui.log.success(message) : ui.log.info(message);

    if (uninstall) {
      return {
        target: host,
        file,
        changed,
        registered,
        legacy_plugin_active: yield* isLegacyPluginActive(host),
      };
    }

    return { target: host, file, changed, registered, ...(yield* reportHookReadiness(host)) };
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
