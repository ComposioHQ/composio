import { Command } from 'effect/cli';
import { Effect, Option } from 'effect';
import { readAgentHookInput } from 'src/services/agent-hook-input';
import { runUserPromptSubmitHook } from 'src/services/agent-hooks';
import { TerminalUI } from 'src/services/terminal-ui';
import { hostFlag } from '../hook.flags';

/**
 * The UserPromptSubmit hook: prints a one-line nudge when the prompt names a cached toolkit, and
 * nothing otherwise (`runUserPromptSubmitHook`). Local files only; exits 0 whatever happens.
 *
 * @example
 * ```bash
 * echo '{"prompt":"email the report via gmail"}' | composio internal hook user-prompt-submit --host codex
 * ```
 */
export const hookCmd$UserPromptSubmit = Command.make(
  'user-prompt-submit',
  { host: hostFlag },
  ({ host }) =>
    Effect.gen(function* () {
      const ui = yield* TerminalUI;
      const input = yield* readAgentHookInput;
      const output = yield* runUserPromptSubmitHook({ host, input });
      if (Option.isSome(output)) yield* ui.output(output.value, { force: true });
    }).pipe(Effect.catchCause(() => Effect.void))
).pipe(Command.withDescription('Run the UserPromptSubmit hook for an agent host.'));
