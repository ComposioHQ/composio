import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const writeFile = (file: string, contents: string) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, contents);
};

const CLI_ARGS = ['--no-env-file', 'run', 'src/bin.ts'];

const hookEnv = (home: string, env: Record<string, string>) => ({
  HOME: home,
  USERPROFILE: home,
  CLAUDE_CONFIG_DIR: join(home, '.claude'),
  CODEX_HOME: join(home, '.codex'),
  COMPOSIO_CACHE_DIR: join(home, '.composio'),
  COMPOSIO_CLI_TELEMETRY_DISABLED: '1',
  NO_COLOR: '1',
  ...env,
});

export const runHook = (
  home: string,
  args: string[],
  input = '',
  env: Record<string, string> = {}
) =>
  spawnSync(process.execPath, [...CLI_ARGS, ...args], {
    encoding: 'utf8',
    input,
    // A cold `bun run src/bin.ts` under the parallel suite can take several seconds.
    timeout: 20_000,
    env: hookEnv(home, env),
  });

/** `runHook` without blocking, for a test that serves the CLI's requests from this process. */
export const runHookAsync = (home: string, args: string[], env: Record<string, string> = {}) =>
  new Promise<{ status: number | null; stdout: string; stderr: string }>((resolve, reject) => {
    const child = spawn(process.execPath, [...CLI_ARGS, ...args], {
      env: hookEnv(home, env),
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 20_000,
    });

    let stdout = '';
    let stderr = '';

    child.stdout.setEncoding('utf8').on('data', (chunk: string) => (stdout += chunk));
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => (stderr += chunk));
    child.once('error', reject);
    child.once('close', status => resolve({ status, stdout, stderr }));
  });
