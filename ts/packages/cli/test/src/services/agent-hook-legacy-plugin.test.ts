import { describe, expect, it } from '@voila.dev/effect-bun-test';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as BunFileSystem from '@effect/platform-bun/BunFileSystem';
import * as BunPath from '@effect/platform-bun/BunPath';
import { ConfigProvider, Effect, Layer } from 'effect';
import * as tempy from 'tempy';
import {
  codexConfigEnablesPlugin,
  isLegacyPluginActive,
} from 'src/services/agent-hook-legacy-plugin';
import type { AgentHost } from 'src/services/agent-host';
import { defaultNodeOs, NodeOs } from 'src/services/node-os';

const active = (home: string, host: AgentHost, env: Record<string, string> = {}) =>
  isLegacyPluginActive(host).pipe(
    Effect.provide(
      Layer.mergeAll(
        BunFileSystem.layer,
        BunPath.layer,
        Layer.succeed(NodeOs, defaultNodeOs({ homedir: home }))
      )
    ),
    Effect.provideService(ConfigProvider.ConfigProvider, ConfigProvider.fromEnvRecord(env))
  );

const write = (file: string, contents: unknown) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof contents === 'string' ? contents : JSON.stringify(contents));
};

const INSTALLED = {
  version: 2,
  plugins: { 'composio@composio': [{ scope: 'user', version: '0.4.0' }] },
};

describe('isLegacyPluginActive: claude', () => {
  it.effect('[Given] the plugin installed and enabled [Then] it is active', () =>
    Effect.gen(function* () {
      const home = tempy.temporaryDirectory();
      write(path.join(home, '.claude', 'settings.json'), {
        enabledPlugins: { 'composio@composio': true },
      });
      write(path.join(home, '.claude', 'plugins', 'installed_plugins.json'), INSTALLED);
      expect(yield* active(home, 'claude')).toBe(true);
    })
  );

  it.effect('[Given] CLAUDE_CONFIG_DIR [Then] it reads the plugin state there', () =>
    Effect.gen(function* () {
      const home = tempy.temporaryDirectory();
      const configDir = tempy.temporaryDirectory();
      write(path.join(configDir, 'settings.json'), {
        enabledPlugins: { 'composio@composio': true },
      });
      write(path.join(configDir, 'plugins', 'installed_plugins.json'), INSTALLED);
      expect(yield* active(home, 'claude')).toBe(false);
      expect(yield* active(home, 'claude', { CLAUDE_CONFIG_DIR: configDir })).toBe(true);
    })
  );

  it.effect.each([
    {
      name: 'disabled',
      settings: { enabledPlugins: { 'composio@composio': false } },
      installed: INSTALLED,
    },
    { name: 'not in enabledPlugins', settings: { enabledPlugins: {} }, installed: INSTALLED },
    { name: 'no settings', settings: undefined, installed: INSTALLED },
    {
      name: 'enabled but never installed',
      settings: { enabledPlugins: { 'composio@composio': true } },
      installed: undefined,
    },
    {
      name: 'enabled but uninstalled',
      settings: { enabledPlugins: { 'composio@composio': true } },
      installed: { version: 2, plugins: { 'composio@composio': [] } },
    },
    {
      name: 'enabled with a malformed install entry',
      settings: { enabledPlugins: { 'composio@composio': true } },
      installed: { version: 2, plugins: { 'composio@composio': { scope: 'user' } } },
    },
    {
      name: 'malformed settings',
      settings: '{ not json',
      installed: INSTALLED,
    },
  ])('[Given] the plugin $name [Then] it is not active', ({ settings, installed }) =>
    Effect.gen(function* () {
      const home = tempy.temporaryDirectory();
      if (settings !== undefined) write(path.join(home, '.claude', 'settings.json'), settings);
      if (installed !== undefined) {
        write(path.join(home, '.claude', 'plugins', 'installed_plugins.json'), installed);
      }
      expect(yield* active(home, 'claude')).toBe(false);
    })
  );

  it.effect('[Given] an install list in an unknown format [Then] the plugin counts as active', () =>
    Effect.gen(function* () {
      const home = tempy.temporaryDirectory();
      write(path.join(home, '.claude', 'settings.json'), {
        enabledPlugins: { 'composio@composio': true },
      });
      write(path.join(home, '.claude', 'plugins', 'installed_plugins.json'), '[]');
      expect(yield* active(home, 'claude')).toBe(true);
    })
  );
});

describe('isLegacyPluginActive: codex', () => {
  it.effect('[Given] the plugin table enabled [Then] it is active', () =>
    Effect.gen(function* () {
      const home = tempy.temporaryDirectory();
      write(
        path.join(home, '.codex', 'config.toml'),
        '[features]\nhooks = true\n\n[plugins."composio@composio"]\nenabled = true\n\n[plugins."slack@slack"]\nenabled = false\n'
      );
      expect(yield* active(home, 'codex')).toBe(true);
    })
  );

  it.effect('[Given] CODEX_HOME [Then] it reads config.toml there', () =>
    Effect.gen(function* () {
      const home = tempy.temporaryDirectory();
      const codexHome = tempy.temporaryDirectory();
      write(path.join(codexHome, 'config.toml'), '[plugins."composio@composio"]\nenabled = true\n');
      expect(yield* active(home, 'codex', { CODEX_HOME: codexHome })).toBe(true);
    })
  );

  it.effect('[Given] no config.toml [Then] it is not active', () =>
    Effect.gen(function* () {
      expect(yield* active(tempy.temporaryDirectory(), 'codex')).toBe(false);
    })
  );
});

describe('codexConfigEnablesPlugin', () => {
  it.each([
    { name: 'enabled', toml: '[plugins."composio@composio"]\nenabled = true\n', expected: true },
    {
      name: 'single-quoted table',
      toml: "[plugins.'composio@composio']\nenabled = true\n",
      expected: true,
    },
    {
      name: 'dotted key',
      toml: 'plugins."composio@composio".enabled = true\n',
      expected: true,
    },
    {
      name: 'inline table',
      toml: 'plugins = { "composio@composio" = { enabled = true } }\n',
      expected: true,
    },
    { name: 'without an enabled key', toml: '[plugins."composio@composio"]\n', expected: true },
    {
      name: 'with spacing and a comment',
      toml: '  [ plugins . "composio@composio" ]  # composio\n  enabled=true # on\n',
      expected: true,
    },
    { name: 'disabled', toml: '[plugins."composio@composio"]\nenabled = false\n', expected: false },
    {
      name: 'enabled only for another plugin',
      toml: '[plugins."composio@composio"]\nenabled = false\n[plugins."slack@slack"]\nenabled = true\n',
      expected: false,
    },
    { name: 'absent', toml: '[plugins."slack@slack"]\nenabled = true\n', expected: false },
    {
      name: 'another marketplace',
      toml: '[plugins."composio@other"]\nenabled = true\n',
      expected: false,
    },
    { name: 'empty', toml: '', expected: false },
    {
      name: 'malformed TOML',
      toml: '[plugins."composio@composio"]\nenabled = true garbage\n',
      expected: false,
    },
    {
      name: 'malformed enabled field',
      toml: '[plugins."composio@composio"]\nenabled = "true"\n',
      expected: false,
    },
    {
      name: 'table syntax in a multiline string',
      toml: 'instructions = """\n[plugins."composio@composio"]\nenabled = true\n"""\n',
      expected: false,
    },
  ])('$name: $expected', ({ toml, expected }) => {
    expect(codexConfigEnablesPlugin(toml)).toBe(expected);
  });
});
