import { describe, expect, it } from '@voila.dev/effect-bun-test';
import * as path from 'node:path';
import { Effect } from 'effect';
import { TOOLKIT_CACHE_FILENAME } from 'src/services/agent-hook-toolkit-cache';
import {
  enableLegacyPlugin,
  parseHookOutput,
  runHook,
  writeFile,
} from 'test/__utils__/agent-hooks';

const warmCache = (home: string) =>
  writeFile(
    path.join(home, '.composio', TOOLKIT_CACHE_FILENAME),
    'gmail\ngooglecalendar\ngoogle calendar\ngithub\n'
  );

const prompt = (text: string) => JSON.stringify({ session_id: 'chat', prompt: text });

describe('composio internal hook user-prompt-submit', () => {
  it.effect.each([
    {
      host: 'claude',
      context:
        'You mentioned an app Composio can act on. Resolve the tool just-in-time: `composio search "<task>"` then `composio execute` (managed auth).',
    },
    {
      host: 'codex',
      context:
        'You mentioned a service Composio can act on. This terminal/Codex session has the local Composio CLI, so prefer it for the task. Use callable hosted Composio app tools only if the user explicitly requests them or the needed capability exists only there. Never replay an uncertain write through the other surface.',
    },
  ] as const)(
    '[Given] $host and a prompt naming a toolkit [Then] prints the nudge',
    ({ host, context }) =>
      Effect.gen(function* () {
        const run = yield* runHook({
          args: ['internal', 'hook', 'user-prompt-submit', '--host', host],
          payload: prompt('Put the launch on my Google Calendar, please'),
          prepare: warmCache,
        });
        expect(run.exitCode).toBe(0);
        expect(parseHookOutput(run.stdout)).toStrictEqual({
          hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: context },
        });
        expect(run.invocationCalls).toStrictEqual([]);
      })
  );

  it.effect.each([
    { name: 'no toolkit', text: 'refactor the parser' },
    { name: 'a toolkit inside a word', text: 'push to my githubby fork' },
    { name: 'half a multi-word name', text: 'google it' },
  ])('[Given] a prompt with $name [Then] prints nothing', ({ text }) =>
    Effect.gen(function* () {
      const run = yield* runHook({
        args: ['internal', 'hook', 'user-prompt-submit', '--host', 'claude'],
        payload: prompt(text),
        prepare: warmCache,
      });
      expect(run.exitCode).toBe(0);
      expect(run.stdout).toStrictEqual([]);
    })
  );

  it.effect('[Given] a cold cache [Then] prints nothing', () =>
    Effect.gen(function* () {
      const run = yield* runHook({
        args: ['internal', 'hook', 'user-prompt-submit', '--host', 'claude'],
        payload: prompt('send it with gmail'),
      });
      expect(run.exitCode).toBe(0);
      expect(run.stdout).toStrictEqual([]);
    })
  );

  it.effect('[Given] an empty cache [Then] prints nothing', () =>
    Effect.gen(function* () {
      const run = yield* runHook({
        args: ['internal', 'hook', 'user-prompt-submit', '--host', 'claude'],
        payload: prompt('send it with gmail'),
        prepare: home => writeFile(path.join(home, '.composio', TOOLKIT_CACHE_FILENAME), '\n'),
      });
      expect(run.stdout).toStrictEqual([]);
    })
  );

  it.effect.each([
    { name: 'plain text', payload: 'open an issue on GitHub' },
    { name: 'JSON without a prompt', payload: '{"text":"open an issue on GitHub"}' },
    { name: 'an empty prompt', payload: '{"prompt":"","note":"GitHub"}' },
  ])('[Given] $name on stdin [Then] matches the whole payload', ({ payload }) =>
    Effect.gen(function* () {
      const run = yield* runHook({
        args: ['internal', 'hook', 'user-prompt-submit', '--host', 'claude'],
        payload,
        prepare: warmCache,
      });
      expect(parseHookOutput(run.stdout).hookSpecificOutput.hookEventName).toBe('UserPromptSubmit');
    })
  );

  it.effect.each(['claude', 'codex'] as const)(
    '[Given] the legacy plugin enabled for %s [Then] prints nothing',
    host =>
      Effect.gen(function* () {
        const run = yield* runHook({
          args: ['internal', 'hook', 'user-prompt-submit', '--host', host],
          payload: prompt('send it with gmail'),
          prepare: home => {
            warmCache(home);
            enableLegacyPlugin(home, host);
          },
        });
        expect(run.exitCode).toBe(0);
        expect(run.stdout).toStrictEqual([]);
      })
  );
});
