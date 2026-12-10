import { Flag } from 'effect/cli';
import { HOOK_HOSTS } from 'src/services/agent-host';

/** The agent host running the hook; `composio setup hooks` writes it into each hook command. */
export const hostFlag = Flag.Literals('host', HOOK_HOSTS).pipe(
  Flag.withDescription('Agent host running the hook')
);
