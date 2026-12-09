import { Command } from 'effect/cli';
import { DateTime, Effect, Option } from 'effect';
import { getVersion } from 'src/effects/version';
import { readAgentHookInput } from 'src/services/agent-hook-input';
import { runSessionStartHook } from 'src/services/agent-hooks';
import { TerminalUI } from 'src/services/terminal-ui';
import { hostFlag } from '../hook.flags';

/**
 * The SessionStart hook: records the chat for compaction tracking, refreshes the toolkit cache,
 * and prints the session context (`runSessionStartHook`). Exits 0 whatever happens.
 *
 * @example
 * ```bash
 * echo '{"session_id":"abc","source":"startup"}' | composio internal hook session-start --host claude
 * ```
 */
export const hookCmd$SessionStart = Command.make('session-start', { host: hostFlag }, ({ host }) =>
  Effect.gen(function* () {
    const ui = yield* TerminalUI;
    const input = yield* readAgentHookInput;
    const now = DateTime.toDateUtc(yield* DateTime.now);
    const cliVersion = yield* getVersion.pipe(Effect.orElseSucceed(() => ''));
    const output = yield* runSessionStartHook({ host, input, now, cliVersion });
    if (Option.isSome(output)) yield* ui.output(output.value, { force: true });
  }).pipe(Effect.catchCause(() => Effect.void))
).pipe(Command.withDescription('Run the SessionStart hook for an agent host.'));
