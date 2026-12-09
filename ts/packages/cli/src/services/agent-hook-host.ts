import { Effect, FileSystem, Option, Path } from 'effect';
import { HOST_CONFIG } from 'src/config';
import type { HookHost } from './agent-host';
import { hostConfigDirectory } from './agent-host-env';
import { NodeOs } from './node-os';

const otherHookDirectories = Effect.gen(function* () {
  const path = yield* Path.Path;
  const { homedir } = yield* NodeOs;
  const env = yield* Effect.orDie(HOST_CONFIG.HOOK_DIRECTORIES);
  return {
    pi: path.resolve(homedir, env.pi ?? '.pi/agent'),
    antigravity: path.resolve(homedir, '.gemini/config'),
    grok: path.resolve(homedir, env.grok ?? '.grok'),
    opencode: path.resolve(
      homedir,
      env.opencode ?? path.join(env.xdgConfigHome ?? '.config', 'opencode')
    ),
  };
});

const hookDirectory = (host: HookHost) =>
  host === 'claude' || host === 'codex'
    ? hostConfigDirectory(host)
    : Effect.map(otherHookDirectories, directories => directories[host]);

const hookFiles: Readonly<Record<HookHost, string>> = {
  claude: 'settings.json',
  codex: 'hooks.json',
  pi: 'extensions/composio-cli.ts',
  antigravity: 'hooks.json',
  grok: 'hooks/composio-cli.json',
  opencode: 'plugins/composio-cli/index.ts',
};

export const hookConfigFile = (host: HookHost) =>
  Effect.gen(function* () {
    const path = yield* Path.Path;
    return path.join(yield* hookDirectory(host), hookFiles[host]);
  });

export const hasHookDirectory = (host: HookHost) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const directory = yield* hookDirectory(host);
    // Antigravity can have a CLI profile before the shared config directory exists.
    const candidates =
      host === 'antigravity'
        ? [directory, path.resolve(directory, '../antigravity-cli')]
        : [directory];
    const present = yield* Effect.filter(candidates, candidate =>
      Effect.map(
        Effect.option(fs.stat(candidate)),
        Option.exists(info => info.type === 'Directory')
      )
    );
    return present.length > 0;
  });
