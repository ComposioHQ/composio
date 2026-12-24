import { join } from 'node:path';
import { expect, test } from 'bun:test';
import { Option, Schema } from 'effect';
import { temporaryDirectoryTask } from 'tempy';
import { runHook, writeFile } from 'test/__utils__/agent-hooks';

type Host = 'claude' | 'codex';

/** Enables the user-level `composio@composio` plugin where each host records it. */
const ENABLE_PLUGIN: Readonly<Record<Host, (home: string) => void>> = {
  claude: home => {
    writeFile(
      join(home, '.claude/settings.json'),
      JSON.stringify({ enabledPlugins: { 'composio@composio': true } })
    );
    writeFile(
      join(home, '.claude/plugins/installed_plugins.json'),
      JSON.stringify({ plugins: { 'composio@composio': [{ scope: 'user' }] } })
    );
  },
  codex: home =>
    writeFile(join(home, '.codex/config.toml'), "[plugins.'composio@composio']\nenabled = true\n"),
};

const START = { event: 'session-start', session_id: 'chat-1', source: 'startup' } as const;
const NAMES_APP = {
  event: 'user-prompt-submit',
  session_id: 'chat-1',
  prompt: 'Send a Gmail',
} as const;
const NAMES_NONE = {
  event: 'user-prompt-submit',
  session_id: 'chat-1',
  prompt: 'Rename it',
} as const;

// A plugin hook prints what the CLI prints, or its own output when the CLI prints nothing.
const ROWS = [
  { caller: 'registration', plugin: false, input: START, prints: 'SessionStart' },
  { caller: 'registration', plugin: false, input: NAMES_APP, prints: 'UserPromptSubmit' },
  { caller: 'registration', plugin: false, input: NAMES_NONE, prints: '' },
  { caller: 'registration', plugin: true, input: START, prints: '' },
  { caller: 'registration', plugin: true, input: NAMES_APP, prints: '' },
  { caller: 'registration', plugin: true, input: NAMES_NONE, prints: '' },
  { caller: 'plugin', plugin: false, input: START, prints: 'SessionStart' },
  { caller: 'plugin', plugin: false, input: NAMES_APP, prints: 'UserPromptSubmit' },
  { caller: 'plugin', plugin: false, input: NAMES_NONE, prints: '{}' },
  { caller: 'plugin', plugin: true, input: START, prints: 'SessionStart' },
  { caller: 'plugin', plugin: true, input: NAMES_APP, prints: 'UserPromptSubmit' },
  { caller: 'plugin', plugin: true, input: NAMES_NONE, prints: '{}' },
] as const;

const HookContext = Schema.fromJsonString(
  Schema.Struct({
    hookSpecificOutput: Schema.Struct({
      hookEventName: Schema.String,
      additionalContext: Schema.NonEmptyString,
    }),
  })
);

/** What the hook printed: the event its context is for, or else the raw output (`{}` or nothing). */
const printed = (stdout: string) =>
  Option.match(Schema.decodeUnknownOption(HookContext)(stdout), {
    onNone: () => stdout.trim(),
    onSome: output => output.hookSpecificOutput.hookEventName,
  });

test.each((['claude', 'codex'] as const).flatMap(host => ROWS.map(row => ({ host, ...row }))))(
  '$host: called by $caller, plugin enabled $plugin, $input.event $input.prompt prints "$prints"',
  ({ host, caller, plugin, input: { event, ...payload }, prints }) =>
    temporaryDirectoryTask(home => {
      if (plugin) ENABLE_PLUGIN[host](home);

      writeFile(join(home, '.composio/agent-hook-toolkits.cache'), 'gmail\n');
      const run = runHook(
        home,
        ['internal', 'hook', event, '--host', host],
        JSON.stringify(payload),
        caller === 'plugin' ? { COMPOSIO_HOOK_TRANSPORT: 'plugin' } : {}
      );

      expect(run.status).toBe(0);
      expect(printed(run.stdout)).toBe(prints);
    })
);

test.each([
  { caller: 'registration', prints: '' },
  { caller: 'plugin', prints: '{}' },
])('claude: a foreign hook envelope called by $caller prints "$prints"', ({ caller, prints }) =>
  temporaryDirectoryTask(home => {
    const run = runHook(
      home,
      ['internal', 'hook', 'session-start', '--host', 'claude'],
      '{"hookEventName":"session_start","sessionId":"grok-chat"}',
      caller === 'plugin' ? { COMPOSIO_HOOK_TRANSPORT: 'plugin' } : {}
    );

    expect(run.status).toBe(0);
    expect(run.stdout.trim()).toBe(prints);
  })
);
