import { Command } from 'effect/cli';
import { withRegisteredSubcommands } from 'src/commands/registration';
import { withCommandMeta } from 'src/invocation/command-identity';
import { hookCmd } from './hook/hook.cmd';

/**
 * Commands other programs run on the CLI's behalf, not people: left out of help, and never a
 * public interface. Agent hosts call them on every session and prompt, so they run no invocation
 * hook (they print nothing but their own output) and report no lifecycle telemetry.
 */
export const internalCmd = Command.make('internal').pipe(
  Command.unlisted,
  Command.withDescription('Internal entry points for programs that integrate with the CLI.'),
  withCommandMeta({
    lifecycleTelemetry: false,
    hooks: {
      backendMismatch: false,
      updateNotice: false,
      pluginHint: false,
      backgroundUpdateCheck: false,
    },
  }),
  withRegisteredSubcommands([hookCmd])
);
