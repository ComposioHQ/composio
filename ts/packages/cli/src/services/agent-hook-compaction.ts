import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import { Duration, Effect, Match, Option } from 'effect';
import { HOST_CONFIG } from 'src/config';
import { USER_COMPOSIO_DIR } from 'src/constants';
import { HOOK_HOSTS, type HookHost } from './agent-host';
import type { AgentHookInput } from './agent-hook-input';
import { AGENT_COMPACTIONS_DIR, FILE_SAFE_SESSION_ID } from './agent-session';
import { NodeOs } from './node-os';

const COMPACTION_RETENTION = Duration.toMillis(Duration.days(90));

const pruneCompactions = (root: string, cutoff: number) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;

    const expired = (entry: FileSystem.File.Info) =>
      entry.type === 'File' && Option.exists(entry.mtime, time => time.getTime() < cutoff);

    for (const name of yield* fs.readDirectory(root)) {
      const directory = path.join(root, name);
      const info = yield* Effect.option(fs.lstat(directory));

      if (!Option.exists(info, entry => entry.type === 'Directory')) continue;

      const files = yield* fs.readDirectory(directory).pipe(Effect.orElseSucceed(() => []));

      for (const file of files) {
        const target = path.join(directory, file);
        const entry = yield* Effect.option(fs.lstat(target));

        if (Option.exists(entry, expired)) yield* Effect.ignore(fs.remove(target));
      }
    }
  }).pipe(Effect.ignore);

/** Keep the inherited session and the timestamp format used by the legacy plugins. */
export const recordAgentCompaction = (params: {
  readonly host: HookHost;
  readonly input: AgentHookInput;
  readonly now: Date;
}) =>
  Effect.gen(function* () {
    const env = yield* Effect.orDie(HOST_CONFIG.AGENT_SESSION);
    const inherited = env.hookHost !== undefined && env.hookSessionId !== undefined;
    const host = HOOK_HOSTS.find(known => known === (inherited ? env.hookHost : params.host));
    const hostSessionId = inherited ? env.hookSessionId : params.input.sessionId;

    if (
      host === undefined ||
      hostSessionId === undefined ||
      !FILE_SAFE_SESSION_ID.test(hostSessionId)
    ) {
      return;
    }

    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const { homedir } = yield* NodeOs;
    const root = path.join(homedir, USER_COMPOSIO_DIR, AGENT_COMPACTIONS_DIR);
    const directory = path.join(root, host);
    const file = path.join(directory, hostSessionId);

    yield* fs.makeDirectory(directory, { recursive: true, mode: 0o700 });
    const existing = yield* Effect.option(fs.lstat(file));

    if (Option.exists(existing, entry => entry.type !== 'File')) return;

    const append = (contents: string) =>
      fs.writeFileString(file, contents, { flag: 'a', mode: 0o600 });

    const touch = append('').pipe(Effect.andThen(fs.utimes(file, params.now, params.now)));
    const prune = pruneCompactions(root, params.now.getTime() - COMPACTION_RETENTION);

    yield* Match.value(params.input.source).pipe(
      Match.when('compact', () =>
        append(`${params.now.toISOString().replace(/\.\d{3}Z$/u, 'Z')}\n`)
      ),
      Match.when('startup', () => touch.pipe(Effect.andThen(prune))),
      Match.orElse(() => touch)
    );

    const envFile =
      params.host === 'claude' ? yield* Effect.orDie(HOST_CONFIG.CLAUDE_ENV_FILE) : undefined;

    if (envFile === undefined) return;

    yield* fs.writeFileString(
      envFile,
      `export COMPOSIO_AGENT_HOST=${host}\nexport COMPOSIO_AGENT_SESSION_ID=${hostSessionId}\n`,
      { flag: 'a' }
    );
  }).pipe(Effect.catchCause(() => Effect.void));
