import { Command } from 'effect/cli';
import { withRegisteredSubcommands } from 'src/commands/registration';
import { hookCmd$SessionStart } from './session-start/hook.session-start.cmd';
import { hookCmd$UserPromptSubmit } from './user-prompt-submit/hook.user-prompt-submit.cmd';

/**
 * The agent host hooks `composio setup hooks` registers (`src/services/agent-hooks.ts`). Each
 * reads the host's JSON payload on stdin and prints at most one JSON line on stdout.
 */
export const hookCmd = Command.make('hook').pipe(
  Command.withDescription('Agent host hooks that `composio setup hooks` registers.'),
  withRegisteredSubcommands([hookCmd$SessionStart, hookCmd$UserPromptSubmit])
);
