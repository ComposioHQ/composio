import { Command, Flag } from 'effect/cli';
import { HOOK_HOSTS } from 'src/services/agent-host';
import { runSetupHooks } from './setup.hooks.handler';

const target = Flag.Literals('target', ['auto', ...HOOK_HOSTS, 'all']).pipe(
  Flag.withDefault('auto'),
  Flag.withDescription(
    'Agent host to configure. Use auto for detected hosts or all for every supported host.'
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

export const setupHooksCmd = Command.make('hooks', { target, uninstall, yes }, runSetupHooks).pipe(
  Command.withDescription('Register or remove Composio CLI hooks for local agent hosts.'),
  Command.withExamples([
    { command: 'composio setup hooks --yes' },
    { command: 'composio setup hooks --target claude --yes' },
    { command: 'composio setup hooks --uninstall --target all --yes' },
  ])
);
