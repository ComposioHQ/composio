import { Effect, Option } from 'effect';
import { getManagedSetupStageEvent } from 'src/analytics/events';
import { trackCliEventEffect } from 'src/analytics/dispatch';
import { inspectManagedSkill, installSkill, unlinkManagedSkill } from 'src/effects/install-skill';
import { AGENT_HOST_LABELS, type HookHost } from 'src/services/agent-host';
import { isLegacyPluginActive } from 'src/services/agent-hook-legacy-plugin';
import {
  hasRegisteredAgentHooks,
  updateHookRegistration,
} from 'src/services/agent-hook-registration';
import { SetupCommandError } from 'src/services/setup-command-error';
import { TerminalUI } from 'src/services/terminal-ui';
import type { SetupTarget } from 'src/services/setup';
import { resolveHookSetupHosts, showHookInstallInstructions } from './hooks/setup.hooks.handler';

const installManaged = (target: HookHost) =>
  Effect.gen(function* () {
    const ui = yield* TerminalUI;
    const label = AGENT_HOST_LABELS[target];
    const skillChanged = yield* installSkill({ target, manifestOnly: true, silent: true });
    const inspected = yield* inspectManagedSkill(target);
    if (Option.isNone(inspected)) {
      const message = `Could not verify the managed skill for ${label}. Check the skill source and rerun setup.`;
      yield* ui.error(message);
      return yield* new SetupCommandError({ message, operation: 'setup', reasonCode: 'unknown' });
    }
    const skill = inspected.value;
    yield* trackCliEventEffect(
      getManagedSetupStageEvent({ target, stage: 'skill', changed: skillChanged, skill })
    );

    const hooks = yield* updateHookRegistration(target, 'install');
    if (!(yield* hasRegisteredAgentHooks(target))) {
      const message = `Could not verify the CLI hooks for ${label}. Check ${hooks.file} and rerun setup.`;
      yield* ui.error(message);
      return yield* new SetupCommandError({ message, operation: 'setup', reasonCode: 'unknown' });
    }
    yield* trackCliEventEffect(
      getManagedSetupStageEvent({ target, stage: 'hooks', changed: hooks.changed, skill })
    );

    const legacy = yield* isLegacyPluginActive(target);
    yield* ui.log.success(`The Composio skill and CLI hooks are configured for ${label}.`);
    yield* showHookInstallInstructions(ui, target, legacy);
    return {
      target,
      changed: skillChanged || hooks.changed,
      hooks_registered: true,
      skill_ready: true,
      skill_version: skill.version,
      skill_variant: skill.variant,
      legacy_plugin_active: legacy,
    };
  });

const removeManaged = (target: HookHost) =>
  Effect.gen(function* () {
    const ui = yield* TerminalUI;
    const hooks = yield* updateHookRegistration(target, 'uninstall');
    const skillChanged = yield* unlinkManagedSkill(target);
    yield* ui.log.info(`Removed the Composio CLI setup for ${AGENT_HOST_LABELS[target]}.`);
    return {
      target,
      changed: hooks.changed || skillChanged,
      hooks_registered: false,
      skill_ready: false,
      legacy_plugin_active: yield* isLegacyPluginActive(target),
    };
  });

export const runManagedSetup = ({
  target,
  yes,
  ifPresent,
  uninstall,
}: {
  readonly target: SetupTarget;
  readonly yes: boolean;
  readonly ifPresent: boolean;
  readonly uninstall: boolean;
}) =>
  Effect.gen(function* () {
    const ui = yield* TerminalUI;
    const hosts = yield* resolveHookSetupHosts(target);
    const operation = uninstall ? 'uninstall' : 'setup';
    if (hosts.length === 0) {
      if (ifPresent) return yield* ui.output('[]');
      const message = 'No supported agent configuration found. Pass an explicit `--target`.';
      yield* ui.error(message);
      return yield* new SetupCommandError({ message, operation, reasonCode: 'no_host_detected' });
    }
    if (!yes) {
      if (!(yield* ui.capabilities).canPrompt) {
        const message = 'Non-interactive managed setup requires `--yes` to approve local changes.';
        yield* ui.error(message);
        return yield* new SetupCommandError({
          message,
          operation,
          reasonCode: 'non_interactive_requires_yes',
        });
      }
      const action = uninstall ? 'Remove' : 'Configure';
      const labels = hosts.map(host => AGENT_HOST_LABELS[host]).join(', ');
      const confirmed = yield* ui.confirm(`${action} CLI-managed Composio for ${labels}?`, {
        defaultValue: !uninstall,
      });
      if (!confirmed) return yield* ui.log.info('No changes made.');
    }

    const results = uninstall
      ? yield* Effect.forEach(hosts, removeManaged)
      : yield* Effect.forEach(hosts, installManaged);
    yield* ui.output(JSON.stringify(results));
  });
