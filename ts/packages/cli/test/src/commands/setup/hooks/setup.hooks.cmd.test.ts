import {
  chmodSync,
  existsSync,
  lstatSync,
  readFileSync,
  realpathSync,
  statSync,
  symlinkSync,
  unlinkSync,
  utimesSync,
} from 'node:fs';
import { delimiter, join } from 'node:path';
import { expect, setDefaultTimeout, test } from 'bun:test';
import { temporaryDirectoryTask } from 'tempy';
import { runHook, writeFile } from 'test/__utils__/agent-hooks';

// Each test spawns the CLI from source; under the parallel suite a spawn can take seconds.
setDefaultTimeout(60_000);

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
    // No `codex` on PATH, so the trust state stays unknown; Claude Code has no hook trust.
    expect(JSON.parse(installed.stdout)).toEqual([
      {
        target: 'claude',
        file: settings,
        changed: true,
        registered: true,
        legacy_plugin_active: false,
      },
      {
        target: 'codex',
        file: codex,
        changed: true,
        registered: true,
        legacy_plugin_active: true,
        codex_trust: 'unknown',
      },
    ]);
    // The plugin keeps everything else it provides, so setup never asks to remove it.
    expect(installed.stderr).not.toMatch(/plugin (uninstall|remove)/);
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

const composioHook = (eventName: string, command: string, trustStatus: string) => ({
  eventName,
  handlerType: 'command',
  command: `composio internal hook ${command} --host codex`,
  trustStatus,
});

const hooksListReply = (entries: ReadonlyArray<object>) => (cwd: string) => {
  const hooks = entries.map(entry => ({
    source: 'user',
    sourcePath: join(cwd, 'hooks.json'),
    ...entry,
  }));

  return JSON.stringify({ id: 2, result: { data: [{ cwd, hooks, warnings: [], errors: [] }] } });
};

const UNKNOWN_TRUST = 'Composio could not tell whether Codex trusts the Composio CLI hooks.';

const trustCases = [
  {
    name: 'both hooks trusted',
    reply: hooksListReply([
      composioHook('sessionStart', 'session-start', 'trusted'),
      composioHook('userPromptSubmit', 'user-prompt-submit', 'trusted'),
    ]),
    expected: 'trusted',
    warning: undefined,
  },
  {
    name: 'managed and inline commands precede the registered user hooks',
    reply: hooksListReply([
      {
        ...composioHook('sessionStart', 'session-start', 'managed'),
        source: 'cloudRequirements',
        sourcePath: '/etc/codex/requirements.toml',
      },
      {
        ...composioHook('sessionStart', 'session-start', 'trusted'),
        sourcePath: '/other/config.toml',
      },
      composioHook('sessionStart', 'session-start', 'untrusted'),
      composioHook('userPromptSubmit', 'user-prompt-submit', 'trusted'),
    ]),
    expected: 'untrusted',
    warning: 'Codex runs the Composio CLI hooks only after you trust them.',
  },
  {
    name: 'one hook changed after the user trusted it',
    reply: hooksListReply([
      composioHook('sessionStart', 'session-start', 'trusted'),
      composioHook('userPromptSubmit', 'user-prompt-submit', 'modified'),
    ]),
    expected: 'modified',
    warning: 'The Composio CLI hooks changed since you trusted them',
  },
  {
    name: 'one hook never trusted',
    reply: hooksListReply([
      composioHook('sessionStart', 'session-start', 'modified'),
      composioHook('userPromptSubmit', 'user-prompt-submit', 'untrusted'),
    ]),
    expected: 'untrusted',
    warning: 'Codex runs the Composio CLI hooks only after you trust them.',
  },
  {
    name: 'Codex does not list the Composio hooks',
    reply: hooksListReply([
      {
        eventName: 'sessionStart',
        handlerType: 'command',
        command: 'other',
        trustStatus: 'trusted',
      },
    ]),
    expected: 'unknown',
    warning: UNKNOWN_TRUST,
  },
  { name: 'Codex exits without answering', reply: '', expected: 'unknown', warning: UNKNOWN_TRUST },
  // Without the 5 second limit, setup would wait for this `codex` and spawnSync would kill it.
  {
    name: 'Codex ignores SIGTERM and never answers',
    reply: null,
    expected: 'unknown',
    warning: UNKNOWN_TRUST,
  },
] as const;

test.skipIf(process.platform === 'win32').each(trustCases)(
  'reports Codex hook trust from codex app-server when $name',
  ({ reply, expected, warning }) =>
    temporaryDirectoryTask(home => {
      const bin = join(home, 'bin');
      const config = join(home, '.codex/config.toml');
      const userConfig = 'model = "gpt-5"\n';

      writeFile(config, userConfig);
      writeFile(
        join(bin, 'reply.jsonl'),
        reply
          ? `{"method":"remoteControl/status/changed"}\n${reply(realpathSync(join(home, '.codex')))}\n`
          : ''
      );
      writeFile(
        join(bin, 'codex'),
        `#!/bin/sh
[ "$*" = app-server ] || exit 2
read -r initialize; read -r initialized; read -r list
case "$list" in *'"hooks/list"'*) ;; *) exit 3 ;; esac
printf '%s\\n' '{"id":1,"result":{}}'
${reply === null ? "trap '' TERM; exec sleep 25" : `cat "${bin}/reply.jsonl"`}
`
      );
      chmodSync(join(bin, 'codex'), 0o755);

      const result = runHook(home, ['setup', 'hooks', '--target', 'codex', '--yes'], '', {
        PATH: [bin, '/usr/bin', '/bin'].join(delimiter),
      });

      expect(result.status).toBe(0);
      expect(JSON.parse(result.stdout)).toMatchObject([{ target: 'codex', codex_trust: expected }]);
      // stderr is a pipe here, as for an agent running setup, so the warning is a plain line.
      expect(result.stderr.split('\n').filter(line => line.startsWith('Warning: '))).toEqual(
        warning === undefined ? [] : [expect.stringContaining(warning)]
      );
      expect(readFileSync(config, 'utf8')).toBe(userConfig);
    })
);

test.skipIf(process.platform === 'win32').each(['default', 'explicit'] as const)(
  'matches trusted hooks in a linked %s Codex home',
  mode =>
    temporaryDirectoryTask(home => {
      const target = join(home, 'target');
      const link = join(home, '.codex');
      const bin = join(home, 'bin');

      writeFile(join(target, 'config.toml'), '');
      symlinkSync(target, link, 'dir');

      // Codex preserves ~/.codex but canonicalizes an explicit CODEX_HOME, even at the same path.
      const source = mode === 'default' ? link : realpathSync(target);
      const reply = hooksListReply([
        composioHook('sessionStart', 'session-start', 'trusted'),
        composioHook('userPromptSubmit', 'user-prompt-submit', 'trusted'),
      ])(source);

      writeFile(
        join(bin, 'codex'),
        `#!/bin/sh
read -r initialize; read -r initialized; read -r list
cat <<'JSON'
${reply}
JSON
`
      );
      chmodSync(join(bin, 'codex'), 0o755);

      const result = runHook(home, ['setup', 'hooks', '--target', 'codex', '--yes'], '', {
        CODEX_HOME: mode === 'default' ? undefined : link,
        PATH: [bin, '/usr/bin', '/bin'].join(delimiter),
      });

      expect(result.status).toBe(0);
      expect(JSON.parse(result.stdout)).toMatchObject([{ codex_trust: 'trusted' }]);
      expect(result.stderr).not.toContain('Warning:');
    })
);
