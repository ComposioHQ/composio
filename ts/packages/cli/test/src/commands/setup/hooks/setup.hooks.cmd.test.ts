import { describe, expect, it } from '@voila.dev/effect-bun-test';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { Effect } from 'effect';
import { enableLegacyPlugin, runHook, writeFile } from 'test/__utils__/agent-hooks';

const readJson = (file: string): unknown => JSON.parse(fs.readFileSync(file, 'utf8'));

const USER_SETTINGS = {
  model: 'opus',
  hooks: {
    SessionStart: [{ hooks: [{ type: 'command', command: '~/my-start.sh' }] }],
  },
};

describe('composio setup hooks', () => {
  it.effect('[Given] --target all --yes [Then] registers both hosts and reports JSON', () =>
    Effect.gen(function* () {
      const run = yield* runHook({
        args: ['setup', 'hooks', '--target', 'all', '--yes'],
        prepare: home => writeFile(path.join(home, '.claude', 'settings.json'), USER_SETTINGS),
      });

      expect(run.exitCode).toBe(0);
      const claudeFile = path.join(run.home, '.claude', 'settings.json');
      const codexFile = path.join(run.home, '.codex', 'hooks.json');
      expect(JSON.parse(run.stdout.join(''))).toStrictEqual([
        {
          target: 'claude',
          file: claudeFile,
          changed: true,
          registered: true,
          legacy_plugin_active: false,
        },
        {
          target: 'codex',
          file: codexFile,
          changed: true,
          registered: true,
          legacy_plugin_active: false,
        },
      ]);
      const claude = readJson(claudeFile) as {
        model: string;
        hooks: Record<string, Array<{ hooks: Array<{ command: string }> }>>;
      };
      expect(claude.model).toBe('opus');
      expect(claude.hooks.SessionStart?.[0]).toStrictEqual(USER_SETTINGS.hooks.SessionStart[0]);
      expect(claude.hooks.SessionStart?.[1]?.hooks[0]?.command).toEndWith(
        'internal hook session-start --host claude'
      );
      expect(claude.hooks.UserPromptSubmit?.[0]?.hooks[0]?.command).toEndWith(
        'internal hook user-prompt-submit --host claude'
      );
      expect(readJson(codexFile)).toMatchObject({
        hooks: { SessionStart: expect.any(Array), UserPromptSubmit: expect.any(Array) },
      });
    })
  );

  it.effect('[Given] auto [Then] registers only hosts with a config directory', () =>
    Effect.gen(function* () {
      const run = yield* runHook({
        args: ['setup', 'hooks', '--yes'],
        prepare: home => fs.mkdirSync(path.join(home, '.codex')),
      });
      expect(run.exitCode).toBe(0);
      expect(
        (JSON.parse(run.stdout.join('')) as Array<{ target: string }>).map(entry => entry.target)
      ).toStrictEqual(['codex']);
      expect(fs.existsSync(path.join(run.home, '.claude'))).toBe(false);
      expect(run.stderr.join('\n')).toContain('open `/hooks` and trust');
    })
  );

  it.effect('[Given] the Codex plugin is enabled [Then] explains the handover order', () =>
    Effect.gen(function* () {
      const run = yield* runHook({
        args: ['setup', 'hooks', '--target', 'codex', '--yes'],
        prepare: home => enableLegacyPlugin(home, 'codex'),
      });
      expect(run.exitCode).toBe(0);
      expect(run.stderr.join('\n')).toContain(
        'trust the two Composio CLI hooks. Then run `codex plugin remove composio@composio`'
      );
      expect(JSON.parse(run.stdout.join(''))).toMatchObject([
        { target: 'codex', registered: true, legacy_plugin_active: true },
      ]);
    })
  );

  it.effect('[Given] auto and no host [Then] fails without writing', () =>
    Effect.gen(function* () {
      const run = yield* runHook({ args: ['setup', 'hooks', '--yes'] });
      expect(run.exitCode).toBe(1);
      expect(run.stdout).toStrictEqual([]);
      expect(run.stderr.join('\n')).toContain('No supported agent host was detected.');
    })
  );

  it.effect('[Given] no --yes in a non-interactive shell [Then] fails without writing', () =>
    Effect.gen(function* () {
      const run = yield* runHook({ args: ['setup', 'hooks', '--target', 'claude'] });
      expect(run.exitCode).toBe(1);
      expect(run.stderr.join('\n')).toContain('requires `--yes`');
      expect(fs.existsSync(path.join(run.home, '.claude', 'settings.json'))).toBe(false);
    })
  );

  it.effect(
    '[Given] the legacy plugin enabled [Then] registers and warns the hooks stay silent',
    () =>
      Effect.gen(function* () {
        const run = yield* runHook({
          args: ['setup', 'hooks', '--target', 'claude', '--yes'],
          prepare: home => enableLegacyPlugin(home, 'claude'),
        });
        expect(run.exitCode).toBe(0);
        expect(JSON.parse(run.stdout.join(''))).toMatchObject([
          { target: 'claude', registered: true, legacy_plugin_active: true },
        ]);
        expect(run.stderr.join('\n')).toContain(
          'claude plugin uninstall composio@composio --scope user'
        );
        const settings = readJson(path.join(run.home, '.claude', 'settings.json')) as {
          enabledPlugins: unknown;
        };
        expect(settings.enabledPlugins).toStrictEqual({ 'composio@composio': true });
      })
  );

  it.effect('[Given] registered hooks [Then] --uninstall removes only them', () =>
    Effect.gen(function* () {
      const run = yield* runHook({
        args: ['setup', 'hooks', '--uninstall', '--target', 'claude', '--yes'],
        prepare: home => {
          const file = path.join(home, '.claude', 'settings.json');
          writeFile(file, {
            ...USER_SETTINGS,
            hooks: {
              ...USER_SETTINGS.hooks,
              UserPromptSubmit: [
                {
                  hooks: [
                    {
                      type: 'command',
                      command: 'composio internal hook user-prompt-submit --host claude',
                      timeout: 5,
                    },
                  ],
                },
              ],
            },
          });
        },
      });
      expect(run.exitCode).toBe(0);
      expect(JSON.parse(run.stdout.join(''))).toMatchObject([
        { target: 'claude', changed: true, registered: false },
      ]);
      expect(readJson(path.join(run.home, '.claude', 'settings.json'))).toStrictEqual(
        USER_SETTINGS
      );
    })
  );

  it.effect('[Given] a malformed settings file [Then] fails and leaves it untouched', () =>
    Effect.gen(function* () {
      const run = yield* runHook({
        args: ['setup', 'hooks', '--target', 'claude', '--yes'],
        prepare: home => writeFile(path.join(home, '.claude', 'settings.json'), '{ nope'),
      });
      expect(run.exitCode).toBe(1);
      expect(run.stderr.join('\n')).toContain('it is not a JSON object');
      expect(fs.readFileSync(path.join(run.home, '.claude', 'settings.json'), 'utf8')).toBe(
        '{ nope'
      );
    })
  );
});
