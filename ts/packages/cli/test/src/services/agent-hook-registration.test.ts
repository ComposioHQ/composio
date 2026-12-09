import { describe, expect, it } from '@voila.dev/effect-bun-test';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as BunFileSystem from '@effect/platform-bun/BunFileSystem';
import * as BunPath from '@effect/platform-bun/BunPath';
import type * as FileSystem from 'effect/FileSystem';
import type * as Path from 'effect/Path';
import { ConfigProvider, Effect, Layer } from 'effect';
import * as tempy from 'tempy';
import type { AgentHost } from 'src/services/agent-host';
import {
  hasRegisteredAgentHooks,
  updateHookRegistration,
} from 'src/services/agent-hook-registration';
import { defaultNodeOs, NodeOs } from 'src/services/node-os';
import { NodeProcess } from 'src/services/node-process';

type Requirements = FileSystem.FileSystem | Path.Path | NodeOs | NodeProcess;

const inHome =
  (
    home: string,
    {
      env = {},
      execPath = path.join(home, '.composio', 'composio'),
    }: {
      env?: Record<string, string>;
      execPath?: string;
    } = {}
  ) =>
  <A, E>(effect: Effect.Effect<A, E, Requirements>) =>
    effect.pipe(
      Effect.provide(
        Layer.mergeAll(
          BunFileSystem.layer,
          BunPath.layer,
          Layer.succeed(NodeOs, defaultNodeOs({ homedir: home })),
          Layer.succeed(
            NodeProcess,
            NodeProcess.of({ cwd: home, execPath, platform: process.platform, arch: process.arch })
          )
        )
      ),
      Effect.provideService(ConfigProvider.ConfigProvider, ConfigProvider.fromEnvRecord(env))
    );

const SETTINGS_FILES: Readonly<Record<AgentHost, string>> = {
  claude: path.join('.claude', 'settings.json'),
  codex: path.join('.codex', 'hooks.json'),
};

const readJson = (file: string): unknown => JSON.parse(fs.readFileSync(file, 'utf8'));

const writeJson = (file: string, value: unknown) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
};

/** Hooks a user configured themselves, for every event Composio registers and one it does not. */
const userHooks = {
  PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: '~/guard.sh' }] }],
  SessionStart: [{ hooks: [{ type: 'command', command: '~/my-start.sh', timeout: 3 }] }],
  UserPromptSubmit: [
    {
      hooks: [
        { type: 'command', command: '/opt/tools/ingest --agent claude' },
        { type: 'command', command: 'echo "composio rocks"' },
      ],
    },
  ],
};

describe.each(['claude', 'codex'] as const)('updateHookRegistration: %s', host => {
  const executable = (home: string) => `"${path.join(home, '.composio', 'composio')}"`;

  const expectedSessionStart = (home: string) => ({
    matcher:
      host === 'claude' ? 'startup|resume|clear|compact|fork' : 'startup|resume|clear|compact',
    hooks: [
      {
        type: 'command',
        command: `${executable(home)} internal hook session-start --host ${host}`,
        timeout: 8,
      },
    ],
  });

  const expectedUserPromptSubmit = (home: string) => ({
    hooks: [
      {
        type: 'command',
        command: `${executable(home)} internal hook user-prompt-submit --host ${host}`,
        timeout: 5,
      },
    ],
  });

  it.effect('[Given] no configuration [Then] it creates one with both hooks', () =>
    Effect.gen(function* () {
      const home = tempy.temporaryDirectory();
      const file = path.join(home, SETTINGS_FILES[host]);

      const result = yield* updateHookRegistration(host, 'install').pipe(inHome(home));

      expect(result).toStrictEqual({ host, file, changed: true, registered: true });
      expect(readJson(file)).toStrictEqual({
        hooks: {
          SessionStart: [expectedSessionStart(home)],
          UserPromptSubmit: [expectedUserPromptSubmit(home)],
        },
      });
      expect(yield* hasRegisteredAgentHooks(host).pipe(inHome(home))).toBe(true);
    })
  );

  it.effect('[Given] user hooks and settings [Then] it keeps them verbatim, in place', () =>
    Effect.gen(function* () {
      const home = tempy.temporaryDirectory();
      const file = path.join(home, SETTINGS_FILES[host]);
      const settings = { model: 'opus', hooks: userHooks, enabledPlugins: { 'x@y': true } };
      writeJson(file, settings);

      yield* updateHookRegistration(host, 'install').pipe(inHome(home));

      const written = readJson(file) as {
        model: string;
        enabledPlugins: unknown;
        hooks: Record<string, unknown>;
      };
      expect(Object.keys(written)).toStrictEqual(['model', 'hooks', 'enabledPlugins']);
      expect(written.model).toBe('opus');
      expect(written.enabledPlugins).toStrictEqual({ 'x@y': true });
      expect(Object.keys(written.hooks)).toStrictEqual([
        'PreToolUse',
        'SessionStart',
        'UserPromptSubmit',
      ]);
      expect(written.hooks.PreToolUse).toStrictEqual(userHooks.PreToolUse);
      expect(written.hooks.SessionStart).toStrictEqual([
        ...userHooks.SessionStart,
        expectedSessionStart(home),
      ]);
      expect(written.hooks.UserPromptSubmit).toStrictEqual([
        ...userHooks.UserPromptSubmit,
        expectedUserPromptSubmit(home),
      ]);
    })
  );

  it.effect('[Given] the hooks are registered [Then] registering again writes nothing', () =>
    Effect.gen(function* () {
      const home = tempy.temporaryDirectory();
      const file = path.join(home, SETTINGS_FILES[host]);
      writeJson(file, { hooks: userHooks });
      yield* updateHookRegistration(host, 'install').pipe(inHome(home));
      const before = fs.readFileSync(file, 'utf8');
      const modifiedAt = fs.statSync(file).mtimeMs;

      const again = yield* updateHookRegistration(host, 'install').pipe(inHome(home));

      expect(again.changed).toBe(false);
      expect(fs.readFileSync(file, 'utf8')).toBe(before);
      expect(fs.statSync(file).mtimeMs).toBe(modifiedAt);
    })
  );

  it.effect('[Given] a stale or duplicated registration [Then] it leaves exactly one current', () =>
    Effect.gen(function* () {
      const home = tempy.temporaryDirectory();
      const file = path.join(home, SETTINGS_FILES[host]);
      writeJson(file, {
        hooks: {
          SessionStart: [
            {
              hooks: [
                {
                  type: 'command',
                  command: `composio internal hook session-start --host ${host}`,
                  timeout: 15,
                },
              ],
            },
            {
              hooks: [
                { type: 'command', command: '~/mine.sh' },
                {
                  type: 'command',
                  command: `/old/composio internal hook session-start --host ${host}`,
                },
              ],
            },
          ],
        },
      });

      const result = yield* updateHookRegistration(host, 'install').pipe(inHome(home));

      expect(result.changed).toBe(true);
      const written = readJson(file) as { hooks: Record<string, Array<unknown>> };
      expect(written.hooks.SessionStart).toStrictEqual([
        { hooks: [{ type: 'command', command: '~/mine.sh' }] },
        expectedSessionStart(home),
      ]);
      expect(yield* hasRegisteredAgentHooks(host).pipe(inHome(home))).toBe(true);
    })
  );

  it.effect('[Given] an old CLI installation [Then] both hooks count as registered', () =>
    Effect.gen(function* () {
      const home = tempy.temporaryDirectory();
      const file = path.join(home, SETTINGS_FILES[host]);
      writeJson(file, {
        hooks: {
          SessionStart: [
            {
              matcher: 'startup',
              hooks: [
                {
                  type: 'command',
                  command: `"/old cli/composio" internal hook session-start --host ${host}`,
                  timeout: 15,
                },
              ],
            },
          ],
          UserPromptSubmit: [
            {
              hooks: [
                {
                  type: 'command',
                  command: `composio internal hook user-prompt-submit --host ${host}`,
                },
              ],
            },
          ],
        },
      });

      expect(yield* hasRegisteredAgentHooks(host).pipe(inHome(home))).toBe(true);
    })
  );

  it.effect('[Given] managed-looking user hooks [Then] install and uninstall preserve them', () =>
    Effect.gen(function* () {
      const home = tempy.temporaryDirectory();
      const file = path.join(home, SETTINGS_FILES[host]);
      const owned = `composio internal hook session-start --host ${host}`;
      const otherHost = host === 'claude' ? 'codex' : 'claude';
      const sessionHooks = [
        { type: 'command', command: `/opt/tools/my${owned}` },
        { type: 'command', command: `printf '%s' '${owned}'` },
        { type: 'command', command: `${owned} && echo done` },
        { type: 'command', command: `composio internal hook session-start --host ${otherHost}` },
        { type: 'command', command: `composio internal hook user-prompt-submit --host ${host}` },
        { type: 'prompt', command: owned, prompt: 'keep this' },
        { type: 'future', data: { key: 'keep this too' } },
      ];
      const userGroups = [{ hooks: sessionHooks, matcher: 'startup' }, { hooks: null }, null];
      const settings = {
        hooks: { SessionStart: userGroups, FutureEvent: { value: 'preserve' } },
        theme: 'dark',
      };
      writeJson(file, settings);

      yield* updateHookRegistration(host, 'install').pipe(inHome(home));
      expect(readJson(file)).toStrictEqual({
        ...settings,
        hooks: {
          ...settings.hooks,
          SessionStart: [...userGroups, expectedSessionStart(home)],
          UserPromptSubmit: [expectedUserPromptSubmit(home)],
        },
      });

      yield* updateHookRegistration(host, 'uninstall').pipe(inHome(home));
      expect(readJson(file)).toStrictEqual(settings);
    })
  );

  it.effect('[Given] registered hooks [Then] removing them restores the user configuration', () =>
    Effect.gen(function* () {
      const home = tempy.temporaryDirectory();
      const file = path.join(home, SETTINGS_FILES[host]);
      const settings = { model: 'opus', hooks: userHooks };
      writeJson(file, settings);
      yield* updateHookRegistration(host, 'install').pipe(inHome(home));

      const removed = yield* updateHookRegistration(host, 'uninstall').pipe(inHome(home));
      const again = yield* updateHookRegistration(host, 'uninstall').pipe(inHome(home));

      expect(removed).toStrictEqual({ host, file, changed: true, registered: false });
      expect(again.changed).toBe(false);
      expect(readJson(file)).toStrictEqual(settings);
      expect(yield* hasRegisteredAgentHooks(host).pipe(inHome(home))).toBe(false);
    })
  );

  it.effect('[Given] only Composio hooks [Then] removing them drops the empty hooks key', () =>
    Effect.gen(function* () {
      const home = tempy.temporaryDirectory();
      const file = path.join(home, SETTINGS_FILES[host]);
      writeJson(file, { theme: 'dark' });
      yield* updateHookRegistration(host, 'install').pipe(inHome(home));

      yield* updateHookRegistration(host, 'uninstall').pipe(inHome(home));

      expect(readJson(file)).toStrictEqual({ theme: 'dark' });
    })
  );

  it.effect('[Given] no configuration [Then] removing hooks creates nothing', () =>
    Effect.gen(function* () {
      const home = tempy.temporaryDirectory();
      const result = yield* updateHookRegistration(host, 'uninstall').pipe(inHome(home));
      expect(result.changed).toBe(false);
      expect(fs.existsSync(path.join(home, SETTINGS_FILES[host]))).toBe(false);
    })
  );

  it.effect.each([
    { name: 'malformed JSON', contents: '{ "hooks": ', reason: 'it is not a JSON object' },
    { name: 'a JSON array', contents: '[]', reason: 'it is not a JSON object' },
    {
      name: 'hooks that are not an object',
      contents: '{"hooks": []}',
      reason: 'its `hooks` setting is not an object',
    },
    {
      name: 'an event that is not a list',
      contents: '{"hooks": {"SessionStart": {}}}',
      reason: 'its `hooks.SessionStart` setting is not a list',
    },
  ])('[Given] $name [Then] it fails without touching the file', ({ contents, reason }) =>
    Effect.gen(function* () {
      const home = tempy.temporaryDirectory();
      const file = path.join(home, SETTINGS_FILES[host]);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, contents);

      const failure = yield* Effect.flip(
        updateHookRegistration(host, 'install').pipe(inHome(home))
      );

      expect(failure).toMatchObject({ _tag: 'services/AgentHookConfigError', file });
      expect(failure.message).toContain(reason);
      expect(fs.readFileSync(file, 'utf8')).toBe(contents);
    })
  );
});

describe('updateHookRegistration: files', () => {
  it.effect('[Given] a symlinked settings file [Then] it writes through the link', () =>
    Effect.gen(function* () {
      const home = tempy.temporaryDirectory();
      const dotfiles = tempy.temporaryDirectory();
      const target = path.join(dotfiles, 'settings.json');
      writeJson(target, { model: 'opus' });
      fs.mkdirSync(path.join(home, '.claude'));
      fs.symlinkSync(target, path.join(home, '.claude', 'settings.json'));

      yield* updateHookRegistration('claude', 'install').pipe(inHome(home));

      expect(fs.lstatSync(path.join(home, '.claude', 'settings.json')).isSymbolicLink()).toBe(true);
      expect(readJson(target)).toMatchObject({ model: 'opus', hooks: expect.any(Object) });
    })
  );

  it.effect('[Given] a dangling configuration symlink [Then] it leaves the link untouched', () =>
    Effect.gen(function* () {
      const home = tempy.temporaryDirectory();
      const file = path.join(home, SETTINGS_FILES.claude);
      const target = path.join(home, 'missing.json');
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.symlinkSync(target, file);

      const failure = yield* Effect.flip(
        updateHookRegistration('claude', 'install').pipe(inHome(home))
      );

      expect(failure).toMatchObject({ _tag: 'services/AgentHookConfigError', file });
      expect(failure.message).toContain('its symbolic link target could not be resolved');
      expect(fs.readlinkSync(file)).toBe(target);
      expect(fs.existsSync(target)).toBe(false);
    })
  );

  it.effect('[Given] an existing file [Then] it keeps its permissions', () =>
    Effect.gen(function* () {
      const home = tempy.temporaryDirectory();
      const file = path.join(home, '.claude', 'settings.json');
      writeJson(file, {});
      fs.chmodSync(file, 0o666);

      yield* updateHookRegistration('claude', 'install').pipe(inHome(home));

      expect(fs.statSync(file).mode & 0o777).toBe(0o666);
    })
  );

  it.effect('[Given] CLAUDE_CONFIG_DIR and CODEX_HOME [Then] it writes there', () =>
    Effect.gen(function* () {
      const home = tempy.temporaryDirectory();
      const claudeDir = tempy.temporaryDirectory();
      const codexHome = tempy.temporaryDirectory();
      const env = { CLAUDE_CONFIG_DIR: claudeDir, CODEX_HOME: codexHome };

      const claude = yield* updateHookRegistration('claude', 'install').pipe(inHome(home, { env }));
      const codex = yield* updateHookRegistration('codex', 'install').pipe(inHome(home, { env }));

      expect(claude.file).toBe(path.join(claudeDir, 'settings.json'));
      expect(codex.file).toBe(path.join(codexHome, 'hooks.json'));
      expect(fs.existsSync(path.join(home, '.claude'))).toBe(false);
    })
  );

  it.effect.each([
    {
      name: 'a runtime (npm or source install)',
      execPath: '/usr/local/bin/bun',
      expected: 'composio',
    },
    { name: 'a relative path', execPath: 'composio', expected: 'composio' },
    { name: 'a path a shell expands', execPath: '/tmp/$HOME/composio', expected: 'composio' },
    {
      name: 'the composio binary',
      execPath: '/Users/me/.composio/composio',
      expected: '"/Users/me/.composio/composio"',
    },
    {
      name: 'a binary under a path with spaces',
      execPath: '/Users/my name/bin/composio',
      expected: '"/Users/my name/bin/composio"',
    },
  ])('[Given] $name [Then] the hook runs $expected', ({ execPath, expected }) =>
    Effect.gen(function* () {
      const home = tempy.temporaryDirectory();
      const result = yield* updateHookRegistration('codex', 'install').pipe(
        inHome(home, { execPath })
      );
      const written = readJson(result.file) as {
        hooks: { SessionStart: Array<{ hooks: Array<{ command: string }> }> };
      };
      expect(written.hooks.SessionStart[0]?.hooks[0]?.command).toBe(
        `${expected} internal hook session-start --host codex`
      );
    })
  );
});
