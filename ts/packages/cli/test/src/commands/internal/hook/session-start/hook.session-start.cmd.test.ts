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

test.each(['composio@composio', 'composio@composio-claude'])(
  'session start stays silent under the legacy Claude plugin %s',
  plugin =>
    temporaryDirectoryTask(home => {
      writeFile(
        join(home, '.claude/settings.json'),
        JSON.stringify({ enabledPlugins: { [plugin]: true } })
      );
      writeFile(
        join(home, '.claude/plugins/installed_plugins.json'),
        JSON.stringify({ plugins: { [plugin]: [{}] } })
      );
      const run = runHook(
        home,
        ['internal', 'hook', 'session-start', '--host', 'claude'],
        '{"session_id":"chat-1","source":"startup"}'
      );

      expect(run.status).toBe(0);
      expect(run.stdout).toBe('');
      expect(existsSync(join(home, '.composio/agent-compactions'))).toBe(false);
    })
);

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

test('claude session start stays silent for a foreign hook envelope', () =>
  temporaryDirectoryTask(home => {
    const run = runHook(
      home,
      ['internal', 'hook', 'session-start', '--host', 'claude'],
      '{"hookEventName":"session_start","sessionId":"grok-chat"}',
      { COMPOSIO_CLI_TELEMETRY_DISABLED: '0' }
    );

    expect(run.status).toBe(0);
    expect(run.stdout).toBe('');
    expect(existsSync(join(home, '.composio/agent-compactions'))).toBe(false);
  }));

// With telemetry enabled, the telemetry debug output names every event the hook tracks, whether
// or not this build sends it to PostHog.
const telemetryDebug = { COMPOSIO_CLI_TELEMETRY_DISABLED: '0', COMPOSIO_CLI_TELEMETRY_DEBUG: '1' };

test.each([
  { name: 'a new session', legacy: false, stdout: true },
  { name: 'a session the legacy plugin serves', legacy: true, stdout: false },
])('session start tracks $name once', ({ legacy, stdout }) =>
  temporaryDirectoryTask(home => {
    if (legacy) {
      writeFile(
        join(home, '.codex/config.toml'),
        "[plugins.'composio@composio']\nenabled = true\n"
      );
    }

    const run = runHook(
      home,
      ['internal', 'hook', 'session-start', '--host', 'codex'],
      '{"session_id":"chat-1","source":"startup"}',
      telemetryDebug
    );

    expect(run.status).toBe(0);
    expect(run.stdout !== '').toBe(stdout);
    expect(run.stderr.match(/CLI_AGENT_SESSION_STARTED/g)).toHaveLength(1);
  })
);

test('session start tracks nothing for a foreign hook envelope', () =>
  temporaryDirectoryTask(home => {
    const run = runHook(
      home,
      ['internal', 'hook', 'session-start', '--host', 'claude'],
      '{"hookEventName":"session_start","sessionId":"grok-chat"}',
      telemetryDebug
    );

    expect(run.status).toBe(0);
    expect(run.stderr).not.toContain('CLI_AGENT_SESSION_STARTED');
  }));
