import { Command } from 'effect/cli';
import { withRegisteredSubcommands } from 'src/commands/registration';
import { withCommandMeta } from 'src/invocation/command-identity';
import { hookCmd } from './hook/hook.cmd';
import { internalCmd$ProxyGate } from './proxy-gate/internal.proxy-gate.cmd';

/**
 * Commands other programs run on the CLI's behalf, not people: left out of help, and not meant
 * for people to call. Agent hosts call them on every session and prompt, so they run no
 * invocation hook (they print nothing but their own output) and report no lifecycle telemetry.
 *
 * `internal hook` is frozen once released: `composio setup hooks` writes `<executable> internal
 * hook <event> --host <host>` into each host's configuration, so every CLI version keeps
 * accepting those paths, flags, and host names
 * (`test/src/commands/internal/hook/hook.contract.test.ts`). Add new events or hosts; never
 * rename or remove one.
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
  withRegisteredSubcommands([hookCmd, internalCmd$ProxyGate])
);
