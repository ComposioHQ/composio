import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import { Duration, Effect, Option } from 'effect';
import { HOST_CONFIG } from 'src/config';
import { USER_COMPOSIO_DIR } from 'src/constants';
import { AGENT_HOSTS, type AgentHost } from './agent-host';
import type { AgentHookInput } from './agent-hook-input';
import { AGENT_COMPACTIONS_DIR, FILE_SAFE_SESSION_ID, type HostSession } from './agent-session';
import { NodeOs } from './node-os';

/**
 * The writer side of "Agent compaction state" (README): one file per chat at
 * `~/.composio/agent-compactions/<host>/<host session ID>`, created empty when the chat starts,
 * with one ISO-8601 line appended per compaction. `resolveAgentSession` (`agent-session.ts`) is
 * the reader. Only the host's session ID and a timestamp are stored; nothing leaves the device.
 *
 * Ported from the `composio-plugin-cc` and `composio-plugin-openai` SessionStart hooks, which
 * own the same files until a user moves to the CLI hooks: both sides must keep this contract.
 */

/** Chats whose file was last touched longer ago than this are forgotten on a `startup`. */
export const COMPACTION_RETENTION = Duration.days(90);

/** `2026-12-09T10:11:12Z`: the timestamp the shell hooks write (`date -u +%Y-%m-%dT%H:%M:%SZ`). */
const compactionTimestamp = (now: Date): string => now.toISOString().replace(/\.\d{3}Z$/u, 'Z');

/**
 * Forgets chats untouched for longer than `COMPACTION_RETENTION`: regular files two levels
 * under the compactions directory. Symbolic links and anything else are left alone.
 */
const pruneCompactions = (root: string, now: Date) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const cutoff = now.getTime() - Duration.toMillis(COMPACTION_RETENTION);
    const hostDirectories = yield* fs.readDirectory(root);
    yield* Effect.forEach(
      hostDirectories,
      name =>
        Effect.gen(function* () {
          const directory = path.join(root, name);
          if ((yield* fs.lstat(directory)).type !== 'Directory') return;
          const files = yield* fs.readDirectory(directory);
          yield* Effect.forEach(
            files,
            file =>
              Effect.gen(function* () {
                const target = path.join(directory, file);
                const info = yield* fs.lstat(target);
                const modifiedAt = Option.getOrUndefined(info.mtime)?.getTime();
                if (info.type === 'File' && modifiedAt !== undefined && modifiedAt < cutoff) {
                  yield* fs.remove(target);
                }
              }).pipe(Effect.ignore),
            { discard: true }
          );
        }).pipe(Effect.ignore),
      { discard: true }
    );
  }).pipe(Effect.ignore);

/**
 * Records the chat a SessionStart hook runs for and returns it, or none when nothing was
 * recorded. The chat is the one the hook payload names for `host`, unless the process
 * inherited a `COMPOSIO_AGENT_HOST` / `COMPOSIO_AGENT_SESSION_ID` pair from an outer chat's hook:
 * the CLI resolves that pair (`resolveAgentSession`), so this chat's compactions count for it.
 *
 * A `compact` source appends a timestamp; any other creates the file without truncating it and
 * marks the chat as recently used; a `startup` then forgets stale chats. Nothing is recorded for
 * an unknown host, a session ID that is not a safe file name, or a file that is a symbolic link
 * or anything but a regular file. Never fails.
 */
export const recordAgentCompaction = (params: {
  readonly host: AgentHost;
  readonly input: AgentHookInput;
  readonly now: Date;
}): Effect.Effect<Option.Option<HostSession>, never, FileSystem.FileSystem | Path.Path | NodeOs> =>
  Effect.gen(function* () {
    const env = yield* Effect.orDie(HOST_CONFIG.AGENT_SESSION);
    const inherited = env.hookHost !== undefined && env.hookSessionId !== undefined;
    const requestedHost = inherited ? env.hookHost : params.host;
    const host = AGENT_HOSTS.find(known => known === requestedHost);
    const hostSessionId = inherited ? env.hookSessionId : params.input.sessionId;
    if (host === undefined || hostSessionId === undefined) return Option.none();
    if (!FILE_SAFE_SESSION_ID.test(hostSessionId)) return Option.none();

    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const os = yield* NodeOs;
    const root = path.join(os.homedir, USER_COMPOSIO_DIR, AGENT_COMPACTIONS_DIR);
    const directory = path.join(root, host);
    const file = path.join(directory, hostSessionId);
    yield* fs.makeDirectory(directory, { recursive: true, mode: 0o700 });

    const existing = yield* Effect.option(fs.lstat(file));
    if (Option.isSome(existing) && existing.value.type !== 'File') return Option.none();

    if (params.input.source === 'compact') {
      yield* fs.writeFileString(file, `${compactionTimestamp(params.now)}\n`, {
        flag: 'a',
        mode: 0o600,
      });
    } else {
      yield* fs.writeFileString(file, '', { flag: 'a', mode: 0o600 });
      yield* fs.utimes(file, params.now, params.now);
    }
    if (params.input.source === 'startup') {
      yield* pruneCompactions(root, params.now);
    }
    return Option.some<HostSession>({ host, hostSessionId });
  }).pipe(Effect.catchCause(() => Effect.succeed(Option.none<HostSession>())));

/**
 * Appends the recorded chat to `CLAUDE_ENV_FILE` as `export` lines, so later Bash tool commands
 * in the Claude Code chat, and any agent started from them, inherit the pair. Both values were
 * validated (a known host, a file-safe session ID), so they need no shell quoting. Returns
 * whether the lines were written; never fails.
 */
export const exportAgentSessionToClaude = (
  session: HostSession
): Effect.Effect<boolean, never, FileSystem.FileSystem> =>
  Effect.gen(function* () {
    const envFile = yield* Effect.orDie(HOST_CONFIG.CLAUDE_ENV_FILE);
    if (envFile === undefined) return false;
    const fs = yield* FileSystem.FileSystem;
    yield* fs.writeFileString(
      envFile,
      `export COMPOSIO_AGENT_HOST=${session.host}\nexport COMPOSIO_AGENT_SESSION_ID=${session.hostSessionId}\n`,
      { flag: 'a' }
    );
    return true;
  }).pipe(Effect.catchCause(() => Effect.succeed(false)));
