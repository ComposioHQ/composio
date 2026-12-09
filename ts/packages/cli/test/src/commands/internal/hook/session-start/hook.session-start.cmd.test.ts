import { existsSync, readFileSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'bun:test';
import { temporaryDirectoryTask } from 'tempy';
import { runHook, writeFile } from 'test/__utils__/agent-hooks';

test.each([false, true])(
  'session start reports cached context with telemetry disabled=%s',
  disabled =>
    temporaryDirectoryTask(home => {
      const envFile = join(home, 'claude-env');
      writeFile(
        join(home, '.composio/update-check.json'),
        JSON.stringify({
          lastChecked: '2000-01-01T00:00:00.000Z',
          latestVersion: '0.3.1',
        })
      );
      const run = runHook(
        home,
        ['internal', 'hook', 'session-start', '--host', 'claude'],
        '{"session_id":"chat-1","source":"compact"}',
        {
          CLAUDE_ENV_FILE: envFile,
          DEBUG_OVERRIDE_VERSION: '0.2.0',
          COMPOSIO_GITHUB_API_BASE_URL: 'http://127.0.0.1:9',
          COMPOSIO_CLI_TELEMETRY_DISABLED: disabled ? '1' : '0',
        }
      );
      expect(run.status).toBe(0);
      expect(JSON.parse(run.stdout)).toMatchObject({
        hookSpecificOutput: {
          hookEventName: 'SessionStart',
          additionalContext: expect.stringContaining('0.3.1'),
        },
      });
      expect(existsSync(join(home, '.composio/update-check.json.attempt'))).toBe(false);
      const compactions = join(home, '.composio/agent-compactions/claude/chat-1');
      expect(existsSync(compactions)).toBe(!disabled);
      expect(existsSync(envFile)).toBe(!disabled);
      if (!disabled) {
        expect(readFileSync(compactions, 'utf8')).toMatch(/^\d{4}-\d\d-\d\dT.*Z\n$/);
        expect(readFileSync(envFile, 'utf8')).toBe(
          'export COMPOSIO_AGENT_HOST=claude\nexport COMPOSIO_AGENT_SESSION_ID=chat-1\n'
        );
      }
    })
);

test('session start stays silent under the legacy Claude plugin', () =>
  temporaryDirectoryTask(home => {
    writeFile(join(home, '.claude/settings.json'), '{"enabledPlugins":{"composio@composio":true}}');
    writeFile(
      join(home, '.claude/plugins/installed_plugins.json'),
      '{"plugins":{"composio@composio":[{}]}}'
    );
    const run = runHook(
      home,
      ['internal', 'hook', 'session-start', '--host', 'claude'],
      '{"session_id":"chat-1","source":"startup"}'
    );
    expect(run.status).toBe(0);
    expect(run.stdout).toBe('');
    expect(existsSync(join(home, '.composio/agent-compactions'))).toBe(false);
  }));

test('session startup removes stale records for both hosts', () =>
  temporaryDirectoryTask(home => {
    const stale = join(home, '.composio/agent-compactions/codex/old');
    writeFile(stale, '');
    const timestamp = new Date('2000-01-01');
    utimesSync(stale, timestamp, timestamp);
    const run = runHook(
      home,
      ['internal', 'hook', 'session-start', '--host', 'claude'],
      '{"session_id":"chat-1","source":"startup"}',
      { COMPOSIO_CLI_TELEMETRY_DISABLED: '0' }
    );
    expect(run.status).toBe(0);
    expect(existsSync(stale)).toBe(false);
    expect(readFileSync(join(home, '.composio/agent-compactions/claude/chat-1'), 'utf8')).toBe('');
  }));

test('Grok records completed compactions once across its native and imported Claude hooks', () =>
  temporaryDirectoryTask(home => {
    const env = { COMPOSIO_CLI_TELEMETRY_DISABLED: '0' };
    const argv = ['internal', 'hook', 'session-start', '--host'];
    const start = '{"hookEventName":"session_start","sessionId":"grok-chat"}';
    expect(runHook(home, [...argv, 'claude'], start, env).stdout).toBe('');
    expect(runHook(home, [...argv, 'grok'], start, env).stdout).toBe('');
    const compact = '{"hookEventName":"post_compact","sessionId":"grok-chat"}';
    expect(runHook(home, [...argv, 'grok'], compact, env).status).toBe(0);
    const file = join(home, '.composio/agent-compactions/grok/grok-chat');
    expect(readFileSync(file, 'utf8')).toMatch(/^\d{4}-\d\d-\d\dT[^\n]+Z\n$/);
    expect(existsSync(join(home, '.composio/agent-compactions/claude'))).toBe(false);
  }));
