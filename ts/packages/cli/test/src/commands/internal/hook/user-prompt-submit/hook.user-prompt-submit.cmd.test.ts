import { readdirSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'bun:test';
import { temporaryDirectoryTask } from 'tempy';
import { runHook, writeFile } from 'test/__utils__/agent-hooks';

const args = ['internal', 'hook', 'user-prompt-submit', '--host', 'codex'];
const prompt = '{"prompt":"Schedule this in Google Calendar"}';

test('prompt submit matches normalized whole keywords without initializing user state', () =>
  temporaryDirectoryTask(home => {
    const cache = join(home, '.composio');
    const file = join(cache, 'agent-hook-toolkits.cache');

    writeFile(file, 'google calendar\n');
    const timestamp = new Date('2000-01-01');

    utimesSync(file, timestamp, timestamp);
    const run = runHook(home, args, prompt, {
      COMPOSIO_USER_API_KEY: 'uak_test',
      COMPOSIO_BASE_URL: 'http://127.0.0.1:9',
    });

    expect(run.status).toBe(0);
    expect(JSON.parse(run.stdout)).toMatchObject({
      hookSpecificOutput: { hookEventName: 'UserPromptSubmit' },
    });
    expect(readdirSync(cache)).toEqual(['agent-hook-toolkits.cache']);
    expect(runHook(home, args, '{"prompt":"Schedule this in mygoogle calendar"}').stdout).toBe('');
  }));

test.each([
  "[plugins.'composio@composio']\nenabled = true",
  'plugins."composio@composio".enabled = true',
  'plugins = { "composio@composio" = { enabled = true } }',
])('prompt submit honors the legacy plugin configured as %s', toml =>
  temporaryDirectoryTask(home => {
    writeFile(join(home, '.composio/agent-hook-toolkits.cache'), 'google calendar\n');
    writeFile(join(home, '.codex/config.toml'), toml);
    const run = runHook(home, args, prompt);

    expect(run.status).toBe(0);
    expect(run.stdout).toBe('');
  })
);

test('claude prompt submit stays silent for a foreign hook envelope', () =>
  temporaryDirectoryTask(home => {
    writeFile(join(home, '.composio/agent-hook-toolkits.cache'), 'google calendar\n');
    const run = runHook(
      home,
      ['internal', 'hook', 'user-prompt-submit', '--host', 'claude'],
      '{"hookEventName":"user_prompt_submit","sessionId":"grok-chat","text":"Google Calendar"}'
    );

    expect(run.status).toBe(0);
    expect(run.stdout).toBe('');
  }));

test.each([
  {
    name: 'a prompt that names a cached toolkit',
    text: 'Schedule this in Google Calendar',
    nudged: true,
  },
  { name: 'any other prompt', text: 'Refactor this function', nudged: false },
])('prompt submit tracks a nudge only for $name', ({ text, nudged }) =>
  temporaryDirectoryTask(home => {
    writeFile(join(home, '.composio/agent-hook-toolkits.cache'), 'google calendar\n');
    const run = runHook(home, args, JSON.stringify({ session_id: 'chat-1', prompt: text }), {
      COMPOSIO_CLI_TELEMETRY_DISABLED: '0',
      COMPOSIO_CLI_TELEMETRY_DEBUG: '1',
    });

    expect(run.status).toBe(0);
    expect(run.stdout !== '').toBe(nudged);
    expect(run.stderr.match(/CLI_AGENT_HOOK_NUDGED/g) ?? []).toHaveLength(nudged ? 1 : 0);
    expect(run.stderr).not.toContain(text);
  })
);
