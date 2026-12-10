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

test('fails without changes when no host is found or a non-interactive run lacks --yes', () =>
  temporaryDirectoryTask(home => {
    const none = runHook(home, ['setup', 'hooks', '--yes']);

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
