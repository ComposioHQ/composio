import { Command } from 'effect/cli';
import { Effect, Option } from 'effect';
import { withCommandMeta } from 'src/invocation/command-identity';
import { readAgentHookInput } from 'src/services/agent-hook-input';
import { runUserPromptSubmitHook } from 'src/services/agent-hooks';
import { TerminalUI } from 'src/services/terminal-ui';
import { hostFlag } from '../hook.flags';

export const hookCmd$UserPromptSubmit = Command.make(
  'user-prompt-submit',
  { host: hostFlag },
  ({ host }) =>
    Effect.gen(function* () {
      const ui = yield* TerminalUI;
      const input = yield* readAgentHookInput(host);
      const output = yield* runUserPromptSubmitHook({ host, input });

      if (Option.isSome(output)) yield* ui.output(output.value, { force: true });
    }).pipe(Effect.catchCause(() => Effect.void))
).pipe(
  Command.withDescription('Run the UserPromptSubmit hook for an agent host.'),
  withCommandMeta({ initializeState: false })
);
