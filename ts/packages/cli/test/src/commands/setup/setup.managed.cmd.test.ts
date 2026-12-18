import { existsSync, mkdirSync, readFileSync, realpathSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { expect, setDefaultTimeout, test } from 'bun:test';
import { temporaryDirectoryTask } from 'tempy';
import { runHook, writeFile } from 'test/__utils__/agent-hooks';

const unreachableSource = { COMPOSIO_SKILL_MANIFEST_URL: 'invalid URL' };

// Each test spawns the CLI from source several times; under the parallel suite a spawn can take seconds.
setDefaultTimeout(60_000);

test('verifies a linked skill, registers hooks in the same Codex home, and retains the plugin', () =>
  temporaryDirectoryTask(home => {
    const codex = join(home, 'custom-codex');
    const legacy = "[plugins.'composio@composio']\nenabled = true\n";

    writeFile(join(codex, 'config.toml'), legacy);
    const canonical = join(home, '.agents/skills/composio-cli');

    writeFile(join(canonical, 'SKILL.md'), '# Composio\n');
    writeFile(
      join(canonical, '.composio-skill-meta.json'),
      JSON.stringify({
        version: '0.1.0+abc1234',
        variant: 'control',
        sha256: 'a'.repeat(64),
        installedAt: '2026-12-10T00:00:00.000Z',
      })
    );
    const link = join(codex, 'skills/composio-cli');

    writeFile(join(codex, 'skills/personal/SKILL.md'), '# Personal\n');
    symlinkSync(canonical, link, process.platform === 'win32' ? 'junction' : 'dir');

    const run = (...args: string[]) =>
      runHook(home, ['setup', '--managed', '--yes', ...args], '', {
        ...unreachableSource,
        CODEX_HOME: codex,
      });

    const installed = run('--target', 'auto');

    expect(installed.status).toBe(0);
    expect(installed.stderr).toContain('trust the two Composio CLI hooks');
    expect(JSON.parse(installed.stdout)).toEqual([
      {
        target: 'codex',
        config_dir: codex,
        changed: true,
        hooks_registered: true,
        skill_ready: true,
        skill_version: '0.1.0+abc1234',
        skill_variant: 'control',
        legacy_plugin_active: true,
        codex_trust: 'unknown',
      },
    ]);
    expect(realpathSync(link)).toBe(realpathSync(canonical));
    expect(readFileSync(join(codex, 'hooks.json'), 'utf8')).toContain('UserPromptSubmit');
    expect(readFileSync(join(codex, 'config.toml'), 'utf8')).toBe(legacy);
    expect(JSON.parse(run('--target', 'codex').stdout)).toMatchObject([{ changed: false }]);

    const elsewhere = runHook(home, [
      'setup',
      '--managed',
      '--yes',
      '--target',
      'codex',
      '--uninstall',
    ]);

    expect(JSON.parse(elsewhere.stdout)).toMatchObject([
      { config_dir: join(home, '.codex'), changed: false, other_config_dirs: [codex] },
    ]);
    expect(realpathSync(link)).toBe(realpathSync(canonical));

    const removed = run('--target', 'codex', '--uninstall');

    expect(removed.status).toBe(0);
    expect(JSON.parse(removed.stdout)).toMatchObject([
      {
        config_dir: codex,
        changed: true,
        hooks_registered: false,
        skill_ready: false,
        legacy_plugin_active: true,
        other_config_dirs: [],
      },
    ]);
    expect(existsSync(link)).toBe(false);
    expect(existsSync(join(canonical, 'SKILL.md'))).toBe(true);
    expect(readFileSync(join(codex, 'config.toml'), 'utf8')).toBe(legacy);
    expect(existsSync(join(codex, 'skills/personal/SKILL.md'))).toBe(true);
    expect(JSON.parse(run('--target', 'codex', '--uninstall').stdout)).toMatchObject([
      { changed: false },
    ]);
  }));

test('uninstall removes damaged composio-cli link and keeps unrelated composio skill', () =>
  temporaryDirectoryTask(home => {
    const skills = join(home, '.agents/skills');

    writeFile(join(skills, 'composio/SKILL.md'), '# Developer router\n');
    writeFile(join(skills, 'composio-cli/.composio-skill-meta.json'), '{"damaged":');
    mkdirSync(join(home, '.codex/skills'), { recursive: true });
    const routerLink = join(home, '.codex/skills', 'composio');
    const cliLink = join(home, '.codex/skills', 'composio-cli');

    symlinkSync(
      join(skills, 'composio'),
      routerLink,
      process.platform === 'win32' ? 'junction' : 'dir'
    );
    symlinkSync(
      join(skills, 'composio-cli'),
      cliLink,
      process.platform === 'win32' ? 'junction' : 'dir'
    );
    const removed = runHook(home, [
      'setup',
      '--managed',
      '--yes',
      '--target',
      'codex',
      '--uninstall',
    ]);

    expect(removed.status).toBe(0);
    expect(JSON.parse(removed.stdout)).toMatchObject([{ changed: true }]);
    expect(existsSync(cliLink)).toBe(false);
    expect(existsSync(routerLink)).toBe(true);
    expect(existsSync(join(skills, 'composio-cli/.composio-skill-meta.json'))).toBe(true);
    expect(existsSync(join(skills, 'composio/SKILL.md'))).toBe(true);
  }));

test('requires confirmation and stops before registering hooks if the skill is unavailable', () =>
  temporaryDirectoryTask(home => {
    const claudeSettings = join(home, '.claude/settings.json');
    const original = '{"custom":true}\n';

    writeFile(claudeSettings, original);
    const args = ['setup', '--managed', '--target', 'claude'];
    const unconfirmed = runHook(home, args, '', unreachableSource);

    expect(unconfirmed.status).toBe(1);
    expect(unconfirmed.stderr).toContain('requires `--yes`');
    const missing = runHook(home, [...args, '--yes'], '', unreachableSource);

    expect(missing.status).toBe(1);
    expect(missing.stderr.split('Could not verify the managed skill for Claude Code')).toHaveLength(
      2
    );
    expect(missing.stdout).toBe('');
    expect(readFileSync(claudeSettings, 'utf8')).toBe(original);
  }));
