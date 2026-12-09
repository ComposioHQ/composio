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

test('Antigravity injects context from a leading model invocation only', () =>
  temporaryDirectoryTask(home => {
    writeFile(join(home, '.composio/agent-hook-toolkits.cache'), 'google calendar\n');
    const invoke = (invocationNum: number) =>
      runHook(
        home,
        [...args.slice(0, -1), 'antigravity'],
        JSON.stringify({
          conversationId: 'chat-1',
          lastUserInput: 'Use Google Calendar',
          invocationNum,
        })
      );
    expect(JSON.parse(invoke(1).stdout)).toMatchObject({
      injectSteps: [
        { systemMessage: { systemMessage: expect.stringContaining('composio search') } },
      ],
    });
    expect(invoke(2).stdout).toBe('');
  }));
