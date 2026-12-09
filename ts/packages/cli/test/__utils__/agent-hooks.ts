import { expect } from 'bun:test';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { ConfigProvider, Effect } from 'effect';
import type { Toolkits } from 'src/models/toolkits';
import { NodeOs } from 'src/services/node-os';
import { cliExit } from './cli';
import { recordedInvocationCalls } from './layers/invocation-hooks';
import * as MockConsole from './services/mock-console';
import { TestLayer as TestLive } from './services/test-layer';

/**
 * The variables every hook test pins, so the developer shell running the suite cannot leak in:
 * host directories under the test home, and no `CLAUDE_ENV_FILE`.
 */
const PINNED_ENV = { CLAUDE_CONFIG_DIR: '.claude', CODEX_HOME: '.codex', CLAUDE_ENV_FILE: '' };

export interface HookRun {
  readonly home: string;
  readonly exitCode: number;
  readonly stdout: ReadonlyArray<string>;
  readonly stderr: ReadonlyArray<string>;
  readonly invocationCalls: ReadonlyArray<unknown>;
}

/**
 * Runs `composio <args>` with `payload` on stdin in a fresh test home, after `prepare` set the
 * home up, and reports what it printed and which invocation hooks or telemetry it reached.
 */
export const runHook = (params: {
  readonly args: ReadonlyArray<string>;
  readonly payload?: string;
  readonly env?: Record<string, string>;
  readonly toolkits?: Toolkits;
  readonly prepare?: (home: string) => void;
}) =>
  Effect.gen(function* () {
    const home = (yield* NodeOs).homedir;
    params.prepare?.(home);
    const { exitCode } = yield* cliExit(params.args);
    return {
      home,
      exitCode,
      stdout: yield* MockConsole.getLines({ stream: 'stdout' }),
      stderr: yield* MockConsole.getLines({ stream: 'stderr' }),
      invocationCalls: yield* recordedInvocationCalls,
    } satisfies HookRun;
  }).pipe(
    Effect.provide(
      TestLive({
        baseConfigProvider: ConfigProvider.fromEnv({ env: { ...PINNED_ENV, ...params.env } }),
        stdin: { isTTY: false, data: params.payload ?? '' },
        ...(params.toolkits === undefined ? {} : { toolkitsData: { toolkits: params.toolkits } }),
      })
    )
  );

export const writeFile = (file: string, contents: unknown) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof contents === 'string' ? contents : JSON.stringify(contents));
};

/** Makes the legacy `composio@composio` plugin installed and enabled for `host` under `home`. */
export const enableLegacyPlugin = (home: string, host: 'claude' | 'codex') => {
  if (host === 'claude') {
    writeFile(path.join(home, '.claude', 'settings.json'), {
      enabledPlugins: { 'composio@composio': true },
    });
    writeFile(path.join(home, '.claude', 'plugins', 'installed_plugins.json'), {
      version: 2,
      plugins: { 'composio@composio': [{ scope: 'user' }] },
    });
  } else {
    writeFile(
      path.join(home, '.codex', 'config.toml'),
      '[plugins."composio@composio"]\nenabled = true\n'
    );
  }
};

export const parseHookOutput = (stdout: ReadonlyArray<string>) => {
  expect(stdout).toHaveLength(1);
  return JSON.parse(stdout[0] ?? '') as {
    hookSpecificOutput: { hookEventName: string; additionalContext: string };
  };
};
