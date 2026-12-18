import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
} from 'node:fs';
import { join } from 'node:path';
import { expect, setDefaultTimeout, test } from 'bun:test';
import { temporaryDirectoryTask } from 'tempy';
import { runHook, writeFile } from 'test/__utils__/agent-hooks';

// Each test spawns the CLI from source; under the parallel suite a spawn can take seconds.
setDefaultTimeout(60_000);

type Check = { id: string; status: string; detail: string; fix?: string };

const LOGGED_IN = { COMPOSIO_USER_API_KEY: 'uak_doctor_test' };
const SHA = 'a'.repeat(64);

const parse = <Run extends { stdout: string }>(run: Run) => {
  // SAFETY: the doctor prints `{ok, checks}` on stdout, and each test asserts the fields it reads.
  const report = JSON.parse(run.stdout) as { ok: boolean; checks: Check[] };

  return { ...run, report, byId: new Map(report.checks.map(check => [check.id, check])) };
};

const doctor = (home: string, args: string[] = [], env: Record<string, string> = {}) =>
  parse(runHook(home, ['doctor', ...args], '', env));

/** A manifest-managed skill, linked for each of `hosts`. */
const installSkill = (home: string, hosts: string[], variant = 'default', version = '1.0.0') => {
  const canonical = join(home, '.agents/skills/composio-cli');

  writeFile(join(canonical, 'SKILL.md'), '# composio-cli\n');
  writeFile(
    join(canonical, '.composio-skill-meta.json'),
    JSON.stringify({ version, variant, sha256: SHA, installedAt: '2026-01-01T00:00:00.000Z' })
  );

  hosts.forEach(host => {
    mkdirSync(join(home, `.${host}/skills`), { recursive: true });
    symlinkSync(canonical, join(home, `.${host}/skills/composio-cli`));
  });
};

/** Every file under `dir` with a digest of its contents, to prove a run wrote nothing. */
const snapshot = (dir: string): Record<string, string> =>
  Object.fromEntries(
    readdirSync(dir, { recursive: true, encoding: 'utf8' })
      .filter(file => statSync(join(dir, file), { throwIfNoEntry: false })?.isFile())
      .map(file => [
        file,
        createHash('sha256')
          .update(readFileSync(join(dir, file)))
          .digest('hex'),
      ])
  );

test('a healthy Claude Code setup passes and changes nothing', () =>
  temporaryDirectoryTask(home => {
    expect(runHook(home, ['setup', 'hooks', '--target', 'claude', '--yes']).status).toBe(0);
    installSkill(home, ['claude']);
    const before = snapshot(home);
    const run = doctor(home, [], LOGGED_IN);

    expect(run.status).toBe(0);
    // Neither stream is a terminal, so the checks go to stdout as JSON and stderr stays empty.
    expect(run.stderr).toBe('');
    expect(run.report.ok).toBe(true);
    expect(run.report.checks.map(({ id, status }) => [id, status])).toEqual([
      ['cli.version', 'ok'],
      ['auth', 'ok'],
      ['skill.installed', 'ok'],
      ['hooks.claude.registered', 'ok'],
      ['hooks.claude.binary', 'ok'],
      ['hooks.claude.owner', 'ok'],
      ['telemetry', 'ok'],
    ]);
    expect(run.byId.get('skill.installed')?.detail).toBe(
      'composio-cli 1.0.0 (default), linked for Claude Code.'
    );
    expect(run.byId.get('hooks.claude.owner')?.detail).toBe('Hooks served by the Composio CLI.');
    expect(run.byId.get('telemetry')?.detail).toContain(
      'Turned off by COMPOSIO_CLI_TELEMETRY_DISABLED.'
    );
    expect(snapshot(home)).toEqual(before);
  }));

test('a fresh home fails on login, skill, and hooks', () =>
  temporaryDirectoryTask(home => {
    mkdirSync(join(home, '.claude'));
    const run = doctor(home);

    expect(run.status).toBe(1);
    expect(run.report.ok).toBe(false);
    expect(run.byId.get('auth')).toEqual({
      id: 'auth',
      status: 'fail',
      detail: 'Not logged in.',
      fix: 'composio login',
    });
    expect(run.byId.get('skill.installed')).toMatchObject({
      status: 'fail',
      fix: 'composio setup skill claude',
    });
    expect(run.byId.get('hooks.claude.registered')).toMatchObject({
      status: 'fail',
      fix: 'composio setup hooks --target claude --yes',
    });
    // Codex has no configuration directory, so only Claude Code is checked.
    expect(run.byId.has('hooks.codex.registered')).toBe(false);
    expect(existsSync(join(home, '.composio'))).toBe(false);
  }));

test('a login file it cannot read holds no login and is left as it is, like the CLI config', () =>
  temporaryDirectoryTask(home => {
    mkdirSync(join(home, '.claude'));
    writeFile(join(home, '.composio/user_data.json'), '{"api_key":"uak_doctor_test",}');
    writeFile(join(home, '.composio/config.json'), '{broken');
    const before = snapshot(join(home, '.composio'));
    const run = doctor(home);

    expect(run.byId.get('auth')).toMatchObject({ status: 'fail', detail: 'Not logged in.' });
    expect(snapshot(join(home, '.composio'))).toEqual(before);
  }));

test('a home without hosts says so', () =>
  temporaryDirectoryTask(home => {
    const run = doctor(home, [], LOGGED_IN);

    expect(run.byId.get('hosts')?.status).toBe('skip');
    expect(run.report.checks.some(({ id }) => id.startsWith('hooks.'))).toBe(false);
  }));

test('a hook file that cannot be read is named', () =>
  temporaryDirectoryTask(home => {
    const settings = join(home, '.claude/settings.json');

    writeFile(settings, JSON.stringify({ hooks: 'oops' }));

    const run = doctor(home, ['--host', 'claude'], LOGGED_IN);

    expect(run.status).toBe(1);
    expect(run.byId.get('hooks.claude.registered')).toEqual({
      id: 'hooks.claude.registered',
      status: 'fail',
      detail: `${settings}: its \`hooks\` setting is not an object.`,
      fix: `Repair ${settings}, then run \`composio setup hooks --target claude --yes\``,
    });
  }));

test('while the composio@composio plugin serves the hooks, unregistered CLI hooks pass', () =>
  temporaryDirectoryTask(home => {
    writeFile(
      join(home, '.claude/settings.json'),
      JSON.stringify({ enabledPlugins: { 'composio@composio': true } })
    );
    writeFile(
      join(home, '.claude/plugins/installed_plugins.json'),
      JSON.stringify({ plugins: { 'composio@composio': [{}] } })
    );
    installSkill(home, ['claude']);

    const run = doctor(home, ['--host', 'claude'], LOGGED_IN);

    expect(run.status).toBe(0);
    expect(run.report.checks.filter(({ id }) => id.startsWith('hooks.'))).toEqual([
      {
        id: 'hooks.claude.owner',
        status: 'ok',
        detail:
          'Hooks served by the composio@composio plugin. The CLI hooks stand by while it is enabled.',
      },
    ]);
  }));

test('the CLI hooks serve next to the composio@composio-claude MCP plugin', () =>
  temporaryDirectoryTask(home => {
    expect(runHook(home, ['setup', 'hooks', '--target', 'claude', '--yes']).status).toBe(0);
    const settings = join(home, '.claude/settings.json');

    writeFile(
      settings,
      JSON.stringify({
        ...JSON.parse(readFileSync(settings, 'utf8')),
        enabledPlugins: { 'composio@composio-claude': true },
      })
    );
    writeFile(
      join(home, '.claude/plugins/installed_plugins.json'),
      JSON.stringify({ plugins: { 'composio@composio-claude': [{}] } })
    );

    const run = doctor(home, ['--host', 'claude'], LOGGED_IN);

    expect(run.byId.get('hooks.claude.owner')).toEqual({
      id: 'hooks.claude.owner',
      status: 'ok',
      detail: 'Hooks served by the Composio CLI.',
    });
  }));

test.skipIf(process.platform === 'win32').each([
  { name: 'a missing file', binary: () => '/opt/old/composio' },
  {
    name: 'a file without the execute bit',
    binary: (home: string) => {
      writeFile(join(home, 'composio'), '');
      return join(home, 'composio');
    },
  },
])('hooks that run $name fail, and an unknown Codex trust warns', ({ binary }) =>
  temporaryDirectoryTask(home => {
    const hooks = join(home, '.codex/hooks.json');
    const executable = binary(home);

    expect(runHook(home, ['setup', 'hooks', '--target', 'codex', '--yes']).status).toBe(0);
    writeFile(
      hooks,
      readFileSync(hooks, 'utf8').replaceAll('"composio internal', `"\\"${executable}\\" internal`)
    );
    installSkill(home, ['codex']);

    // No `codex` on PATH.
    const run = doctor(home, ['--host', 'codex'], LOGGED_IN);

    expect(run.status).toBe(1);
    expect(run.byId.get('hooks.codex.registered')?.status).toBe('ok');
    expect(run.byId.get('hooks.codex.binary')).toEqual({
      id: 'hooks.codex.binary',
      status: 'fail',
      detail: `The hooks run ${executable}, which is not an executable file.`,
      fix: 'composio setup hooks --target codex --yes',
    });
    expect(run.byId.get('hooks.codex.trust')?.status).toBe('warn');
  })
);

test('a skill installed from a CLI release warns', () =>
  temporaryDirectoryTask(home => {
    writeFile(join(home, '.agents/skills/composio-cli/SKILL.md'), '# composio-cli\n');
    writeFile(
      join(home, '.agents/skills/composio-cli/.composio-release-tag'),
      '@composio/cli@0.2.0'
    );
    mkdirSync(join(home, '.claude'));

    const run = doctor(home, ['--host', 'claude'], LOGGED_IN);

    expect(run.byId.get('skill.installed')).toMatchObject({
      status: 'warn',
      fix: 'composio setup skill claude',
    });
  }));

test('a skill linked for one of two hosts warns with the command for the other', () =>
  temporaryDirectoryTask(home => {
    installSkill(home, ['claude']);
    mkdirSync(join(home, '.codex'));

    const run = doctor(home, [], LOGGED_IN);

    expect(run.byId.get('skill.installed')).toMatchObject({
      status: 'warn',
      detail: 'composio-cli 1.0.0 (default) is installed but not linked for Codex.',
      fix: 'composio setup skill codex',
    });
  }));

test.each([
  { name: 'skill metadata without its SKILL.md', release: false, directory: false },
  { name: 'a CLI release skill without its SKILL.md', release: true, directory: false },
  { name: 'a SKILL.md that is a directory', release: false, directory: true },
])('$name fails as not installed', ({ release, directory }) =>
  temporaryDirectoryTask(home => {
    const skillFile = join(home, '.agents/skills/composio-cli/SKILL.md');

    installSkill(home, ['claude']);
    rmSync(skillFile);

    if (directory) mkdirSync(skillFile);

    if (release) {
      writeFile(
        join(home, '.agents/skills/composio-cli/.composio-release-tag'),
        '@composio/cli@0.2.0'
      );
    }

    const run = doctor(home, ['--host', 'claude'], LOGGED_IN);

    expect(run.byId.get('skill.installed')).toEqual({
      id: 'skill.installed',
      status: 'fail',
      detail: 'The composio-cli skill is not installed.',
      fix: 'composio setup skill claude',
    });
  })
);
