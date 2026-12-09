import { Command } from 'effect/cli';
import { withRegisteredSubcommands } from 'src/commands/registration';
import { hookCmd$SessionStart } from './session-start/hook.session-start.cmd';
import { hookCmd$UserPromptSubmit } from './user-prompt-submit/hook.user-prompt-submit.cmd';

/**
 * The agent host hooks `composio setup hooks` registers (`src/services/agent-hooks.ts`). Each
 * reads the host's JSON payload on stdin, prints at most one JSON line on stdout, and exits 0
 * whatever happens, so a hook never disrupts the host's session.
 */
export const hookCmd = Command.make('hook').pipe(
  Command.withDescription('Agent host hooks for Claude Code and Codex.'),
  withRegisteredSubcommands([hookCmd$SessionStart, hookCmd$UserPromptSubmit])
);
