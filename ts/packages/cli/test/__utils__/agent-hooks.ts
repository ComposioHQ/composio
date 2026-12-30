import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const writeFile = (file: string, contents: string) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, contents);
};

export const runHook = (
  home: string,
  args: string[],
  input = '',
  env: Record<string, string | undefined> = {}
) =>
  spawnSync(process.execPath, ['--no-env-file', 'run', 'src/bin.ts', ...args], {
    encoding: 'utf8',
    input,
    // A cold `bun run src/bin.ts` under the parallel suite can take several seconds.
    timeout: 20_000,
    env: {
      HOME: home,
      USERPROFILE: home,
      CLAUDE_CONFIG_DIR: join(home, '.claude'),
      CODEX_HOME: join(home, '.codex'),
      COMPOSIO_CACHE_DIR: join(home, '.composio'),
      COMPOSIO_CLI_TELEMETRY_DISABLED: '1',
      NO_COLOR: '1',
      ...env,
    },
  });
