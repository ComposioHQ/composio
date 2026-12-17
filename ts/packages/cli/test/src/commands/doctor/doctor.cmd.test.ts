import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { expect, setDefaultTimeout, test } from 'bun:test';
import { temporaryDirectoryTask } from 'tempy';
import { runHook, runHookAsync, writeFile } from 'test/__utils__/agent-hooks';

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
      ['skill.assignment', 'skip'],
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

test('a login file it cannot read is named and left as it is, like the CLI config', () =>
  temporaryDirectoryTask(home => {
    const userData = join(home, '.composio/user_data.json');

    mkdirSync(join(home, '.claude'));
    writeFile(userData, '{"api_key":"uak_doctor_test",}');
    writeFile(join(home, '.composio/config.json'), '{broken');
    const before = snapshot(join(home, '.composio'));
    const run = doctor(home);

    expect(run.byId.get('auth')).toEqual({
      id: 'auth',
      status: 'fail',
      detail: `Could not read ${userData}.`,
      fix: 'composio login',
    });
    expect(snapshot(join(home, '.composio'))).toEqual(before);
  }));

test('a home without hosts says so', () =>
  temporaryDirectoryTask(home => {
    const run = doctor(home, [], LOGGED_IN);

    expect(run.byId.get('hosts')?.status).toBe('skip');
    expect(run.report.checks.some(({ id }) => id.startsWith('hooks.'))).toBe(false);
  }));

test('a hook file that cannot be read is named, and the plugin that serves the hooks is reported', () =>
  temporaryDirectoryTask(home => {
    const settings = join(home, '.claude/settings.json');

    writeFile(
      settings,
      JSON.stringify({ hooks: 'oops', enabledPlugins: { 'composio@composio': true } })
    );
    writeFile(
      join(home, '.claude/plugins/installed_plugins.json'),
      JSON.stringify({ plugins: { 'composio@composio': [{}] } })
    );
    installSkill(home, ['claude']);

    const run = doctor(home, ['--host', 'claude'], LOGGED_IN);

    expect(run.status).toBe(1);
    expect(run.byId.get('hooks.claude.registered')).toEqual({
      id: 'hooks.claude.registered',
      status: 'fail',
      detail: `${settings}: its \`hooks\` setting is not an object.`,
      fix: `Repair ${settings}, then run \`composio setup hooks --target claude --yes\``,
    });
    expect(run.byId.get('hooks.claude.binary')?.status).toBe('skip');
    expect(run.byId.get('hooks.claude.owner')).toEqual({
      id: 'hooks.claude.owner',
      status: 'ok',
      detail:
        'Hooks served by the composio@composio plugin. The CLI hooks stand by while it is enabled.',
    });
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

test.skipIf(process.platform === 'win32')(
  'hooks that run a missing binary fail, and an unknown Codex trust warns',
  () =>
    temporaryDirectoryTask(home => {
      const hooks = join(home, '.codex/hooks.json');

      expect(runHook(home, ['setup', 'hooks', '--target', 'codex', '--yes']).status).toBe(0);
      writeFile(
        hooks,
        readFileSync(hooks, 'utf8').replaceAll(
          '"composio internal',
          '"\\"/opt/old/composio\\" internal'
        )
      );
      installSkill(home, ['codex']);

      // No `codex` on PATH.
      const run = doctor(home, ['--host', 'codex'], LOGGED_IN);

      expect(run.status).toBe(1);
      expect(run.byId.get('hooks.codex.registered')?.status).toBe('ok');
      expect(run.byId.get('hooks.codex.binary')).toEqual({
        id: 'hooks.codex.binary',
        status: 'fail',
        detail: 'The hooks run /opt/old/composio, which does not exist.',
        fix: 'composio setup hooks --target codex --yes',
      });
      expect(run.byId.get('hooks.codex.trust')?.status).toBe('warn');
    })
);

test('a skill installed from a CLI release warns', () =>
  temporaryDirectoryTask(home => {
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

const STORED_LOGIN = JSON.stringify({ api_key: LOGGED_IN.COMPOSIO_USER_API_KEY });

test.each([
  {
    source: 'COMPOSIO_USER_API_KEY',
    env: LOGGED_IN,
    userData: undefined,
    rejected: {
      detail: 'Composio rejected the API key in COMPOSIO_USER_API_KEY.',
      fix: 'Replace the key in COMPOSIO_USER_API_KEY',
    },
  },
  {
    source: 'the stored login',
    env: {},
    userData: STORED_LOGIN,
    rejected: { detail: 'Composio rejected the stored API key.', fix: 'composio login' },
  },
])(
  '--online checks the key from $source with Composio and the skill against its manifest',
  async ({ env, userData, rejected }) => {
    let base = '';
    const server = createServer((request, response) => {
      if (request.url === '/manifest.json') {
        response.setHeader('content-type', 'application/json');
        response.end(
          JSON.stringify({
            schemaVersion: 1,
            generatedAt: '2026-01-01T00:00:00Z',
            commit: 'abc1234',
            defaultVariant: 'next',
            variants: {
              // An override manifest serves its bundles from its own origin.
              next: { version: '2.0.0', weight: 1, url: `${base}/next.zip`, sha256: SHA },
            },
          })
        );
        return;
      }

      response.statusCode = 401;
      response.setHeader('content-type', 'application/json');
      response.end(
        JSON.stringify({
          error: {
            message: 'Invalid API key',
            code: 401,
            slug: 'UserApiKey_Unauthorized',
            status: 401,
          },
        })
      );
    });

    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));

    const address = server.address();

    base = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;

    try {
      await temporaryDirectoryTask(async home => {
        installSkill(home, []);

        if (userData !== undefined) writeFile(join(home, '.composio/user_data.json'), userData);

        // The server answers from this process, so the CLI must not block it.
        const run = parse(
          await runHookAsync(home, ['doctor', '--online'], {
            ...env,
            COMPOSIO_BASE_URL: base,
            COMPOSIO_SKILL_MANIFEST_URL: `${base}/manifest.json`,
          })
        );

        expect(run.status).toBe(1);
        expect(run.byId.get('auth')).toEqual({ id: 'auth', status: 'fail', ...rejected });
        // `default` has no weight in this manifest, so a refresh would move to `next`.
        expect(run.byId.get('skill.assignment')).toEqual({
          id: 'skill.assignment',
          status: 'warn',
          detail: 'The manifest now assigns next 2.0.0; default 1.0.0 is installed.',
          fix: 'composio setup skill claude',
        });
      });
    } finally {
      await new Promise(resolve => server.close(resolve));
    }
  }
);

test('--online warns when Composio cannot be reached', () =>
  temporaryDirectoryTask(home => {
    installSkill(home, []);

    const run = doctor(home, ['--online'], {
      ...LOGGED_IN,
      COMPOSIO_BASE_URL: 'http://127.0.0.1:9',
      COMPOSIO_SKILL_MANIFEST_URL: 'http://127.0.0.1:9/manifest.json',
    });

    expect(run.byId.get('auth')?.status).toBe('warn');
    expect(run.byId.get('skill.assignment')).toMatchObject({
      status: 'warn',
      detail: 'Could not read a skill manifest that applies to this CLI.',
    });
  }));
