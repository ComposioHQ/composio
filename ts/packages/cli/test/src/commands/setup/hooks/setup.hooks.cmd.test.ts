import {
  chmodSync,
  existsSync,
  lstatSync,
  readFileSync,
  statSync,
  symlinkSync,
  unlinkSync,
  utimesSync,
} from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'bun:test';
import { temporaryDirectoryTask } from 'tempy';
import { runHook, writeFile } from 'test/__utils__/agent-hooks';

test('setup preserves other settings, registers both hosts, and is idempotent', () =>
  temporaryDirectoryTask(home => {
    const settings = join(home, '.claude/settings.json');
    const codex = join(home, '.codex/hooks.json');
    const user = {
      custom: 'setting',
      hooks: {
        SessionStart: [
          {
            hooks: [
              { type: 'command', command: 'my-composio internal hook session-start --host claude' },
            ],
          },
        ],
      },
    };
    writeFile(settings, JSON.stringify(user));
    writeFile(join(home, '.codex/config.toml'), "[plugins.'composio@composio']\nenabled = true\n");
    const setup = () => runHook(home, ['setup', 'hooks', '--yes']);
    const installed = setup();
    expect(installed.status).toBe(0);
    expect(installed.stderr).toContain('trust');
    expect(JSON.parse(installed.stdout)).toMatchObject([
      { target: 'claude', changed: true, registered: true, legacy_plugin_active: false },
      { target: 'codex', changed: true, registered: true, legacy_plugin_active: true },
    ]);
    expect(readFileSync(codex, 'utf8')).toContain(
      'composio internal hook user-prompt-submit --host codex'
    );
    const timestamp = new Date('2000-01-01');
    utimesSync(settings, timestamp, timestamp);
    const again = setup();
    expect(again.status).toBe(0);
    expect(JSON.parse(again.stdout)).toMatchObject([{ changed: false }, { changed: false }]);
    expect(statSync(settings).mtimeMs).toBe(timestamp.getTime());
    const removed = runHook(home, ['setup', 'hooks', '--target', 'all', '--yes', '--uninstall']);
    expect(removed.status).toBe(0);
    expect(JSON.parse(readFileSync(settings, 'utf8'))).toEqual(user);
    expect(JSON.parse(readFileSync(codex, 'utf8'))).toEqual({});
  }));

test('installs, preserves, and removes the native hook files for every harness', () =>
  temporaryDirectoryTask(home => {
    const env = {
      PI_CODING_AGENT_DIR: join(home, 'pi-home'),
      GROK_HOME: join(home, 'grok-home'),
      XDG_CONFIG_HOME: join(home, 'xdg'),
    };
    const pi = join(env.PI_CODING_AGENT_DIR, 'extensions/composio-cli.ts');
    const grok = join(env.GROK_HOME, 'hooks/composio-cli.json');
    const opencode = join(env.XDG_CONFIG_HOME, 'opencode/plugins/composio-cli/index.ts');
    const agy = join(home, '.gemini/config/hooks.json');
    const settings = { existing: { Stop: [{ command: 'existing-hook' }] } };
    writeFile(agy, JSON.stringify(settings));
    const setup = (extra: string[] = []) =>
      runHook(home, ['setup', 'hooks', '--target', 'all', '--yes', ...extra], '', env);
    const run = setup();
    expect(run.status).toBe(0);
    expect(JSON.parse(run.stdout).map(({ target }: { target: string }) => target)).toEqual([
      'claude',
      'codex',
      'pi',
      'antigravity',
      'grok',
      'opencode',
    ]);
    expect(readFileSync(pi, 'utf8')).toContain('export default piExtension');
    expect(readFileSync(opencode, 'utf8')).toContain('export default openCodePlugin');
    expect(JSON.parse(readFileSync(agy, 'utf8'))).toMatchObject({
      ...settings,
      'composio-cli': { PreInvocation: [{ type: 'command' }] },
    });
    expect(Object.keys(JSON.parse(readFileSync(grok, 'utf8')).hooks)).toEqual([
      'SessionStart',
      'PostCompact',
    ]);
    expect(JSON.parse(setup().stdout).every(({ changed }: { changed: boolean }) => !changed)).toBe(
      true
    );
    expect(setup(['--uninstall']).status).toBe(0);
    expect(existsSync(pi)).toBe(false);
    expect(existsSync(opencode)).toBe(false);
    expect(JSON.parse(readFileSync(agy, 'utf8'))).toEqual(settings);
    expect(JSON.parse(readFileSync(grok, 'utf8'))).toEqual({});
    writeFile(pi, '// user extension');
    expect(runHook(home, ['setup', 'hooks', '--target', 'pi', '--yes'], '', env).status).toBe(1);
    expect(readFileSync(pi, 'utf8')).toBe('// user extension');
  }));

test.skipIf(process.platform === 'win32')(
  'updates the target without replacing a settings link or its mode',
  () =>
    temporaryDirectoryTask(home => {
      const settings = join(home, '.claude/settings.json');
      const target = join(home, 'dotfiles/settings.json');
      writeFile(target, '{}');
      chmodSync(target, 0o640);
      writeFile(join(home, '.claude/.keep'), '');
      symlinkSync(target, settings);
      expect(runHook(home, ['setup', 'hooks', '--target', 'claude', '--yes']).status).toBe(0);
      expect(lstatSync(settings).isSymbolicLink()).toBe(true);
      expect(statSync(target).mode & 0o777).toBe(0o640);
      expect(readFileSync(target, 'utf8')).toContain('SessionStart');
      unlinkSync(target);
      expect(runHook(home, ['setup', 'hooks', '--target', 'claude', '--yes']).status).toBe(1);
      expect(lstatSync(settings).isSymbolicLink()).toBe(true);
    })
);

test.skipIf(process.platform === 'win32')(
  'follows a link to a managed extension and removes only the link',
  () =>
    temporaryDirectoryTask(home => {
      const env = { PI_CODING_AGENT_DIR: join(home, 'pi-home') };
      const pi = join(env.PI_CODING_AGENT_DIR, 'extensions/composio-cli.ts');
      const target = join(home, 'dotfiles/composio-cli.ts');
      const setup = (extra: string[] = []) =>
        runHook(home, ['setup', 'hooks', '--target', 'pi', '--yes', ...extra], '', env);
      writeFile(target, '// Managed by Composio CLI\n');
      writeFile(join(env.PI_CODING_AGENT_DIR, 'extensions/.keep'), '');
      symlinkSync(target, pi);
      expect(setup().status).toBe(0);
      expect(lstatSync(pi).isSymbolicLink()).toBe(true);
      expect(readFileSync(target, 'utf8')).toContain('export default piExtension');
      expect(setup(['--uninstall']).status).toBe(0);
      expect(existsSync(pi)).toBe(false);
      expect(existsSync(target)).toBe(true);
    })
);

test('fails without changes when no host is found or a non-interactive run lacks --yes', () =>
  temporaryDirectoryTask(home => {
    const none = runHook(home, ['setup', 'hooks', '--yes'], '', {
      PI_CODING_AGENT_DIR: join(home, 'pi-home'),
      GROK_HOME: join(home, 'grok-home'),
      XDG_CONFIG_HOME: join(home, 'xdg'),
    });
    expect(none.status).toBe(1);
    expect(none.stdout).toBe('');
    const unapproved = runHook(home, ['setup', 'hooks', '--target', 'claude']);
    expect(unapproved.status).toBe(1);
    expect(existsSync(join(home, '.claude/settings.json'))).toBe(false);
  }));

test('rejects malformed settings without overwriting them', () =>
  temporaryDirectoryTask(home => {
    const settings = join(home, '.claude/settings.json');
    writeFile(settings, '{broken');
    expect(runHook(home, ['setup', 'hooks', '--target', 'claude', '--yes']).status).toBe(1);
    expect(readFileSync(settings, 'utf8')).toBe('{broken');
  }));
