import { telemetry, withCommandTelemetry } from 'src/analytics/command-input';
import { setupSkillCmd } from './setup-skill.cmd';
import { runManagedSetup } from './setup/setup.managed.handler';
import { setupHooksCmd } from './setup/hooks/setup.hooks.cmd';
import { Command, Flag } from 'effect/cli';
import { Effect, Predicate } from 'effect';
import { trackCliEventEffect } from 'src/analytics/dispatch';
import {
  getSetupCancelledEvent,
  getSetupHostDetectedEvent,
  getSetupSkippedEvent,
} from 'src/analytics/events';
import { APP_VERSION } from 'src/constants';
import { AGENT_HOST_LABELS } from 'src/services/agent-host';
import {
  detectSetupTargets,
  inspectSetupTargets,
  installSetupTargets,
  isSetupPluginReady,
  isSetupReady,
  SETUP_TARGETS,
  uninstallSetupTargets,
  type AgentHost,
  type SetupTargetDetection,
  type SetupUnsupportedReasonCode,
} from 'src/services/setup';
import { SetupCommandError, type SetupFailureReasonCode } from 'src/services/setup-command-error';
import { TerminalUI } from 'src/services/terminal-ui';
import { SetupSkillInstaller } from 'src/services/setup-skill-installer';
import { cliInvocationContext } from 'src/services/runtime-cli-context';
import { withRegisteredSubcommands } from 'src/commands/registration';

const target = Flag.Literals('target', SETUP_TARGETS).pipe(
  Flag.withDefault('auto'),
  Flag.withDescription('Agent host to configure: auto, claude, codex, or all')
);

const yes = Flag.Boolean('yes').pipe(
  Flag.withAlias('y'),
  Flag.withDefault(false),
  Flag.withDescription('Accept setup changes without prompting')
);

const ifPresent = Flag.Boolean('if-present').pipe(
  Flag.withDefault(false),
  Flag.withDescription('Exit successfully when automatic detection finds no supported host')
);

const uninstall = Flag.Boolean('uninstall').pipe(
  Flag.withDefault(false),
  Flag.withDescription('Uninstall Composio plugins instead of installing them')
);

const managed = Flag.Boolean('managed').pipe(
  Flag.withDefault(false),
  Flag.withDescription('Preview setup with the CLI-managed skill and hooks')
);

const formatTargets = (targets: ReadonlyArray<AgentHost>): string =>
  targets.map(target => AGENT_HOST_LABELS[target]).join(' and ');

const errorMessage = (error: unknown): string =>
  Predicate.isError(error) ? error.message : String(error);

const setupCommandError = (
  message: string,
  operation: 'setup' | 'uninstall',
  reasonCode: SetupFailureReasonCode,
  cause?: unknown
) =>
  new SetupCommandError({
    message,
    operation,
    reasonCode,
    ...(cause === undefined ? {} : { cause }),
  });

/** Prints why setup failed and closes the session; the command then fails already reported. */
const renderSetupFailure = (error: SetupCommandError, managed: boolean) =>
  Effect.gen(function* () {
    const ui = yield* TerminalUI;
    const summary =
      error.operation === 'setup'
        ? 'Composio setup was unsuccessful.'
        : managed
          ? 'Removing the Composio CLI setup was unsuccessful.'
          : 'Composio plugin uninstall was unsuccessful.';

    if ((yield* ui.capabilities).canDecorate) {
      yield* ui.log.error(error.message);
      yield* ui.outro(summary);
    } else {
      yield* ui.error(`${summary} ${error.message}`);
    }
  });

// Only a host that is present but unsupported has a reason to report.
const unsupportedReasonCodeOf = (
  detection: SetupTargetDetection
): SetupUnsupportedReasonCode | undefined => {
  if (!detection.available || detection.supported) return undefined;

  return detection.unsupportedReasonCode ?? 'unknown';
};

const setupBaseCmd = Command.make(
  'setup',
  { target, yes, ifPresent, uninstall, managed },
  ({ target, yes, ifPresent, uninstall, managed }) =>
    Effect.gen(function* () {
      if (managed) return yield* runManagedSetup({ target, yes, ifPresent, uninstall });

      const ui = yield* TerminalUI;
      const terminal = yield* ui.capabilities;
      const { invocationOrigin } = yield* cliInvocationContext;
      const operation = uninstall ? 'uninstall' : 'setup';

      yield* ui.intro(uninstall ? 'composio setup --uninstall' : 'composio setup');

      const detections = yield* detectSetupTargets(target);

      yield* Effect.forEach(detections, detection =>
        trackCliEventEffect(
          getSetupHostDetectedEvent({
            operation,
            requestedTarget: target,
            target: detection.target,
            available: detection.available,
            supported: detection.supported,
            hostVersion: detection.version,
            unsupportedReasonCode: unsupportedReasonCodeOf(detection),
            hostConfigDirPresent: detection.configDirPresent,
            hostBinaryInKnownPaths: detection.binaryInKnownPaths,
            invocationOrigin,
            cliVersion: APP_VERSION,
          })
        )
      );
      const detected = detections.filter(result => result.available).map(result => result.target);
      const supported = detections.filter(result => result.available && result.supported);
      const unsupported = detections.filter(result => result.available && !result.supported);
      const notDetected = detections
        .filter(result => !result.available)
        .map(result => result.target);

      if (detected.length > 0) {
        yield* ui.log.success(`${formatTargets(detected)} detected.`);
      }

      if (notDetected.length > 0) {
        yield* ui.log.info(`${formatTargets(notDetected)} not detected.`);
      }

      if (target === 'all' && notDetected.length > 0) {
        return yield* setupCommandError(
          `\`--target all\` requires Claude Code and Codex. Missing: ${formatTargets(notDetected)}. Install the missing agent host, or use \`--target auto\` to operate on detected hosts only.`,
          operation,
          'all_requires_both_hosts'
        );
      }

      if (unsupported.length > 0) {
        const reason = unsupported
          .map(result => result.unsupportedReason)
          .filter((message): message is string => Boolean(message))
          .join(' ');

        if (target !== 'auto') {
          return yield* setupCommandError(reason, operation, 'unsupported_host');
        }

        yield* ui.log.warn(
          `${formatTargets(unsupported.map(result => result.target))} plugin setup skipped. ${reason}`
        );

        if (supported.length === 0) {
          if (ifPresent) {
            yield* trackCliEventEffect(
              getSetupSkippedEvent({
                operation,
                requestedTarget: target,
                invocationOrigin,
                cliVersion: APP_VERSION,
              })
            );
            yield* ui.outro(
              `No supported agent host detected; plugin ${uninstall ? 'uninstall' : 'setup'} skipped.`
            );
            return;
          }

          return yield* setupCommandError(reason, operation, 'unsupported_host');
        }
      }

      if (detected.length === 0) {
        if (target === 'claude' || target === 'codex') {
          return yield* setupCommandError(
            `${target} is not installed or not available on PATH. Install it and rerun \`composio setup${uninstall ? ' --uninstall' : ''} --yes --target ${target}\`.`,
            operation,
            'target_not_installed'
          );
        }

        if (!ifPresent || target !== 'auto') {
          return yield* setupCommandError(
            `No supported agent host was detected. Install Claude Code or Codex, then rerun \`composio setup${uninstall ? ' --uninstall' : ''} --yes\`.`,
            operation,
            'no_host_detected'
          );
        }

        yield* trackCliEventEffect(
          getSetupSkippedEvent({
            operation,
            requestedTarget: target,
            invocationOrigin,
            cliVersion: APP_VERSION,
          })
        );
        yield* ui.outro(
          `No supported agent host detected; plugin ${uninstall ? 'uninstall' : 'setup'} skipped.`
        );
        return;
      }

      const inspected = yield* inspectSetupTargets(detections, {
        allowMarketplaceConflict: uninstall,
        operation: uninstall ? 'uninstall' : 'setup',
      });

      if (uninstall) {
        const installed = inspected.filter(status => status.plugin_installed);
        const notInstalled = inspected.filter(status => !status.plugin_installed);
        const skillInstaller = yield* SetupSkillInstaller;
        const hasManagedClaudeSkill = inspected.some(status => status.target === 'claude')
          ? yield* skillInstaller.hasManagedClaudeSkill
          : false;
        const removable = inspected.filter(
          status => status.plugin_installed || (status.target === 'claude' && hasManagedClaudeSkill)
        );

        for (const status of installed) {
          yield* ui.log.success(
            `The Composio plugin for ${AGENT_HOST_LABELS[status.target]} is installed.`
          );
        }

        for (const status of notInstalled) {
          yield* ui.log.info(
            `The Composio plugin for ${AGENT_HOST_LABELS[status.target]} is not installed.`
          );
        }

        if (!yes && removable.length > 0) {
          if (!terminal.canPrompt) {
            return yield* setupCommandError(
              'Non-interactive uninstall requires `--yes` to approve local changes.',
              operation,
              'non_interactive_requires_yes'
            );
          }

          const confirmed = yield* ui.confirm(
            `Remove Composio from ${formatTargets(removable.map(status => status.target))}?`,
            { defaultValue: false }
          );

          if (!confirmed) {
            yield* trackCliEventEffect(
              getSetupCancelledEvent({
                operation,
                requestedTarget: target,
                invocationOrigin,
                cliVersion: APP_VERSION,
              })
            );
            yield* ui.outro('Uninstall cancelled.');
            return;
          }
        }

        const results = yield* uninstallSetupTargets(inspected);

        for (const result of results) {
          if (!result.plugin_changed) continue;

          yield* ui.log.success(
            `Successfully uninstalled the Composio plugin for ${AGENT_HOST_LABELS[result.target]}.`
          );
        }

        yield* ui.outro('Composio plugin uninstall complete.');
        return;
      }

      for (const status of inspected.filter(isSetupPluginReady)) {
        yield* ui.log.success(
          `The Composio plugin for ${AGENT_HOST_LABELS[status.target]} is already installed and enabled.`
        );
      }

      const pending = inspected.filter(
        status => !isSetupReady(status) || (yes && status.target === 'claude')
      );

      if (pending.length === 0) {
        yield* ui.outro('Composio setup complete.');
        return;
      }

      const pendingPlugins = pending.filter(status => !isSetupPluginReady(status));

      if (!yes) {
        if (!terminal.canPrompt) {
          return yield* setupCommandError(
            'Non-interactive setup requires `--yes` to approve local changes.',
            operation,
            'non_interactive_requires_yes'
          );
        }

        const prompt =
          pendingPlugins.length === pending.length
            ? `Install the Composio plugin for ${formatTargets(pendingPlugins.map(status => status.target))}?`
            : `Finish Composio setup for ${formatTargets(pending.map(status => status.target))}?`;
        const confirmed = yield* ui.confirm(prompt, { defaultValue: true });

        if (!confirmed) {
          yield* trackCliEventEffect(
            getSetupCancelledEvent({
              operation,
              requestedTarget: target,
              invocationOrigin,
              cliVersion: APP_VERSION,
            })
          );
          yield* ui.outro('Setup cancelled.');
          return;
        }
      }

      const results = yield* installSetupTargets(pending);

      for (const result of results) {
        if (!result.plugin_changed) continue;

        const initial = pending.find(status => status.target === result.target);

        if (!initial) {
          // v4 dropped `Effect.dieMessage`; `Effect.die` takes the defect directly.
          return yield* Effect.die(
            new Error(`Setup invariant violated: missing initial state for ${result.target}`)
          );
        }

        let action = 'configured and enabled';

        if (!initial.plugin_installed) action = 'installed and enabled';
        else if (!initial.plugin_enabled) action = 'enabled';

        yield* ui.log.success(
          `Successfully ${action} the Composio plugin for ${AGENT_HOST_LABELS[result.target]}.`
        );
      }

      yield* ui.outro('Composio setup complete.');
    }).pipe(
      Effect.mapError(error => {
        if (error instanceof SetupCommandError) return error;

        return setupCommandError(
          errorMessage(error),
          uninstall ? 'uninstall' : 'setup',
          'unknown',
          error
        );
      }),
      Effect.tapError(error => renderSetupFailure(error, managed))
    )
);

export const setupCmd = withCommandTelemetry(setupBaseCmd, input =>
  telemetry.fields({
    operation: {
      value: input.uninstall ? 'uninstall' : 'setup',
      flags: input.uninstall ? ['--uninstall'] : [],
    },
    target: telemetry.value(input.target),
    yes: telemetry.flag('--yes', input.yes),
    if_present: telemetry.flag('--if-present', input.ifPresent),
    managed: telemetry.flag('--managed', input.managed),
  })
).pipe(
  Command.withDescription('Install or uninstall Composio plugins for supported agent hosts.'),
  Command.withExamples([
    {
      command: 'composio setup',
    },
    {
      command: 'composio setup --target auto --yes',
    },
    {
      command: 'composio setup --uninstall --target auto --yes',
    },
    {
      command: 'composio setup --target all',
    },
  ]),
  withRegisteredSubcommands([setupSkillCmd, setupHooksCmd], { ownAction: true })
);
