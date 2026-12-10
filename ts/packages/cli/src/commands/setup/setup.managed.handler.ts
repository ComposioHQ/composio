import { Effect, Option } from 'effect';
import { getManagedSetupStageEvent } from 'src/analytics/events';
import { trackCliEventEffect } from 'src/analytics/dispatch';
import * as Path from 'effect/Path';
import {
  inspectManagedSkill,
  installSkill,
  managedSkillLinksElsewhere,
  recordManagedSkillLink,
  unlinkManagedSkill,
} from 'src/effects/install-skill';
import { AGENT_HOST_LABELS, HOOK_HOST_PROFILES, type HookHost } from 'src/services/agent-host';
import { hostConfigDirectory } from 'src/services/agent-host-env';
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
      return yield* new SetupCommandError({ message, operation: 'setup', reasonCode: 'unknown' });
    }
    const skill = inspected.value;
    yield* recordManagedSkillLink(target);
    yield* trackCliEventEffect(
      getManagedSetupStageEvent({ target, stage: 'skill', changed: skillChanged, skill })
    );

    const hooks = yield* updateHookRegistration(target, 'install');
    if (!(yield* hasRegisteredAgentHooks(target))) {
      const message = `Could not verify the CLI hooks for ${label}. Check ${hooks.file} and rerun setup.`;
      return yield* new SetupCommandError({ message, operation: 'setup', reasonCode: 'unknown' });
    }
    yield* trackCliEventEffect(
      getManagedSetupStageEvent({ target, stage: 'hooks', changed: hooks.changed, skill })
    );

    const legacy = yield* isLegacyPluginActive(target);
    const configDir = yield* hostConfigDirectory(target);
    yield* ui.log.success(
      `The Composio skill and CLI hooks are configured for ${label} in ${configDir}.`
    );
    yield* showHookInstallInstructions(ui, target, legacy);
    return {
      target,
      config_dir: configDir,
      changed: skillChanged || hooks.changed,
      hooks_registered: true,
      skill_ready: true,
      skill_version: skill.version,
      skill_variant: skill.variant,
      legacy_plugin_active: legacy,
    };
  });

/**
 * Uninstall acts on the configuration directory this environment selects, as the host does.
 * Other directories that still link the managed skill are reported with the command that removes
 * them, never changed.
 */
const removeManaged = (target: HookHost) =>
  Effect.gen(function* () {
    const ui = yield* TerminalUI;
    const path = yield* Path.Path;
    const { label, configDirVariable } = HOOK_HOST_PROFILES[target];
    const configDir = yield* hostConfigDirectory(target);
    const hooks = yield* updateHookRegistration(target, 'uninstall');
    const skillChanged = yield* unlinkManagedSkill(target);
    const changed = hooks.changed || skillChanged;
    yield* ui.log.info(
      changed
        ? `Removed the Composio CLI setup for ${label} from ${configDir}.`
        : `No Composio CLI setup found for ${label} in ${configDir}.`
    );

    const elsewhere = yield* managedSkillLinksElsewhere(target);
    const otherConfigDirs = elsewhere.map(link => path.dirname(path.dirname(link)));
    yield* Effect.forEach(otherConfigDirs, dir =>
      ui.log.warn(
        `Composio is still set up for ${label} in ${dir}. To remove it, run \`${configDirVariable}="${dir}" composio setup --managed --uninstall --yes --target ${target}\`.`
      )
    );
    const legacy = yield* isLegacyPluginActive(target);
    if (legacy) {
      yield* ui.log.info(
        `The Composio plugin is still installed for ${label} and runs its own hooks and skill. To remove it, run \`composio setup --uninstall --target ${target}\`.`
      );
    }
    return {
      target,
      config_dir: configDir,
      changed,
      hooks_registered: false,
      skill_ready: false,
      legacy_plugin_active: legacy,
      other_config_dirs: otherConfigDirs,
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
      return yield* new SetupCommandError({ message, operation, reasonCode: 'no_host_detected' });
    }
    if (!yes) {
      if (!(yield* ui.capabilities).canPrompt) {
        const message = 'Non-interactive managed setup requires `--yes` to approve local changes.';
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
