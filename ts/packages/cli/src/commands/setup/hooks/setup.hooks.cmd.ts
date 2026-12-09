import { Command, Flag } from 'effect/cli';
import { SETUP_TARGETS } from 'src/services/setup';
import { runSetupHooks } from './setup.hooks.handler';

const target = Flag.Literals('target', SETUP_TARGETS).pipe(
  Flag.withDefault('auto'),
  Flag.withDescription(
    'Agent host to configure: auto (every host with a config directory), claude, codex, or all'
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
  Command.withDescription('Register or remove the Composio CLI hooks for Claude Code and Codex.'),
  Command.withExamples([
    { command: 'composio setup hooks --yes' },
    { command: 'composio setup hooks --target claude --yes' },
    { command: 'composio setup hooks --uninstall --target all --yes' },
  ])
);
