import { describe, expect, it } from '@voila.dev/effect-bun-test';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { Effect } from 'effect';
import * as tempy from 'tempy';
import { TOOLKIT_CACHE_FILENAME } from 'src/services/agent-hook-toolkit-cache';
import {
  enableLegacyPlugin,
  parseHookOutput,
  runHook,
  writeFile,
} from 'test/__utils__/agent-hooks';
import { makeToolkitFixture } from 'test/__utils__/models/toolkits';

const LOGGED_IN = { COMPOSIO_USER_API_KEY: 'uak_test_key' };
const TELEMETRY_ENABLED = {
  COMPOSIO_CLI_TELEMETRY_DISABLED: '0',
  COMPOSIO_DISABLE_TELEMETRY: '0',
  TELEMETRY_DISABLED: '0',
  CI: '0',
  NODE_ENV: 'production',
};
const startup = (sessionId: string) => JSON.stringify({ session_id: sessionId, source: 'startup' });
const compactionFile = (home: string, host: string, sessionId: string) =>
  path.join(home, '.composio', 'agent-compactions', host, sessionId);

describe('composio internal hook session-start', () => {
  it.live('[Given] Claude Code, logged out [Then] records the chat and prints the context', () =>
    Effect.gen(function* () {
      const envFile = path.join(tempy.temporaryDirectory(), 'env');
      const run = yield* runHook({
        args: ['internal', 'hook', 'session-start', '--host', 'claude'],
        payload: startup('chat-1'),
        env: { ...TELEMETRY_ENABLED, CLAUDE_ENV_FILE: envFile },
      });

      expect(run.exitCode).toBe(0);
      const output = parseHookOutput(run.stdout);
      expect(output.hookSpecificOutput.hookEventName).toBe('SessionStart');
      expect(output.hookSpecificOutput.additionalContext).toStartWith(
        'Composio is available in this session.'
      );
      expect(output.hookSpecificOutput.additionalContext).toContain(
        'Auth is fully managed. Run `composio login` to connect. Run `composio --help`'
      );
      expect(output.hookSpecificOutput.additionalContext).not.toContain('composio upgrade');
      expect(fs.existsSync(compactionFile(run.home, 'claude', 'chat-1'))).toBe(true);
      expect(fs.readFileSync(envFile, 'utf8')).toBe(
        'export COMPOSIO_AGENT_HOST=claude\nexport COMPOSIO_AGENT_SESSION_ID=chat-1\n'
      );
      // No invocation hook and no lifecycle telemetry: a host runs this on every session.
      expect(run.invocationCalls).toStrictEqual([]);
      expect(fs.existsSync(path.join(run.home, '.composio', TOOLKIT_CACHE_FILENAME))).toBe(false);
    })
  );

  it.live(
    '[Given] telemetry is disabled [Then] skips compaction state and still warms the cache',
    () =>
      Effect.gen(function* () {
        const envFile = path.join(tempy.temporaryDirectory(), 'env');
        const run = yield* runHook({
          args: ['internal', 'hook', 'session-start', '--host', 'claude'],
          payload: JSON.stringify({ session_id: 'chat-private', source: 'compact' }),
          env: {
            ...TELEMETRY_ENABLED,
            ...LOGGED_IN,
            CLAUDE_ENV_FILE: envFile,
            COMPOSIO_CLI_TELEMETRY_DISABLED: '1',
          },
          toolkits: [makeToolkitFixture('gmail', 'Gmail')],
        });

        expect(run.exitCode).toBe(0);
        expect(parseHookOutput(run.stdout).hookSpecificOutput.additionalContext).toContain(
          "You're signed in to Composio."
        );
        expect(fs.existsSync(compactionFile(run.home, 'claude', 'chat-private'))).toBe(false);
        expect(fs.existsSync(envFile)).toBe(false);
        expect(
          fs.readFileSync(path.join(run.home, '.composio', TOOLKIT_CACHE_FILENAME), 'utf8')
        ).toBe('gmail\n');
      })
  );

  it.live('[Given] a login and a newer cached release [Then] says so and warms the cache', () =>
    Effect.gen(function* () {
      const run = yield* runHook({
        args: ['internal', 'hook', 'session-start', '--host', 'claude'],
        payload: startup('chat-2'),
        env: { ...LOGGED_IN, DEBUG_OVERRIDE_VERSION: '0.2.0' },
        toolkits: [
          makeToolkitFixture('gmail', 'Gmail'),
          makeToolkitFixture('googlecalendar', 'Google Calendar'),
        ],
        prepare: home =>
          writeFile(path.join(home, '.composio', 'update-check.json'), {
            lastChecked: '2026-12-09T00:00:00.000Z',
            latestVersion: '0.3.1',
          }),
      });

      const context = parseHookOutput(run.stdout).hookSpecificOutput.additionalContext;
      expect(context).toContain(
        "You're signed in to Composio. A newer Composio CLI (0.3.1) is available — run `composio upgrade`. Run `composio --help`"
      );
      expect(
        fs.readFileSync(path.join(run.home, '.composio', TOOLKIT_CACHE_FILENAME), 'utf8')
      ).toBe('gmail\ngooglecalendar\ngoogle calendar\n');
    })
  );

  it.live('[Given] a cache younger than a day [Then] keeps it without reading the catalog', () =>
    Effect.gen(function* () {
      const run = yield* runHook({
        args: ['internal', 'hook', 'session-start', '--host', 'claude'],
        payload: startup('chat-6'),
        env: LOGGED_IN,
        toolkits: [makeToolkitFixture('gmail', 'Gmail')],
        prepare: home => writeFile(path.join(home, '.composio', TOOLKIT_CACHE_FILENAME), 'slack\n'),
      });
      expect(
        fs.readFileSync(path.join(run.home, '.composio', TOOLKIT_CACHE_FILENAME), 'utf8')
      ).toBe('slack\n');
    })
  );

  it.live.each([
    {
      name: 'a stale cache',
      toolkits: [makeToolkitFixture('gmail', 'Gmail')],
      expected: 'gmail\n',
    },
    { name: 'a stale cache and an empty catalog', toolkits: [], expected: 'slack\n' },
  ])('[Given] $name [Then] the cache holds $expected', ({ toolkits, expected }) =>
    Effect.gen(function* () {
      const run = yield* runHook({
        args: ['internal', 'hook', 'session-start', '--host', 'claude'],
        payload: startup('chat-7'),
        env: LOGGED_IN,
        toolkits,
        prepare: home => {
          const file = path.join(home, '.composio', TOOLKIT_CACHE_FILENAME);
          writeFile(file, 'slack\n');
          // Long before any clock the suite runs under, so the cache is stale.
          const longAgo = new Date('2020-01-01T00:00:00.000Z');
          fs.utimesSync(file, longAgo, longAgo);
        },
      });
      expect(run.exitCode).toBe(0);
      expect(
        fs.readFileSync(path.join(run.home, '.composio', TOOLKIT_CACHE_FILENAME), 'utf8')
      ).toBe(expected);
    })
  );

  it.live.each([
    { name: 'the running version', latestVersion: '0.2.0' },
    { name: 'an older version', latestVersion: '0.1.9' },
    { name: 'a prerelease', latestVersion: '0.4.0-beta.1' },
    { name: 'garbage', latestVersion: 'latest' },
  ])('[Given] $name cached as latest [Then] no upgrade nudge', ({ latestVersion }) =>
    Effect.gen(function* () {
      const run = yield* runHook({
        args: ['internal', 'hook', 'session-start', '--host', 'codex'],
        payload: startup('chat-3'),
        env: { DEBUG_OVERRIDE_VERSION: '0.2.0' },
        prepare: home =>
          writeFile(path.join(home, '.composio', 'update-check.json'), {
            lastChecked: '2026-12-09T00:00:00.000Z',
            latestVersion,
          }),
      });
      expect(parseHookOutput(run.stdout).hookSpecificOutput.additionalContext).not.toContain(
        'composio upgrade'
      );
    })
  );

  it.live('[Given] Codex [Then] prints the Codex context and leaves CLAUDE_ENV_FILE alone', () =>
    Effect.gen(function* () {
      const envFile = path.join(tempy.temporaryDirectory(), 'env');
      const run = yield* runHook({
        args: ['internal', 'hook', 'session-start', '--host', 'codex'],
        payload: startup('thread-1'),
        env: {
          ...TELEMETRY_ENABLED,
          ...LOGGED_IN,
          CLAUDE_ENV_FILE: envFile,
          DEBUG_OVERRIDE_VERSION: '0.2.0',
        },
        prepare: home =>
          writeFile(path.join(home, '.composio', 'update-check.json'), {
            lastChecked: '2026-12-09T00:00:00.000Z',
            latestVersion: '1.0.0',
          }),
      });

      const context = parseHookOutput(run.stdout).hookSpecificOutput.additionalContext;
      expect(context).toStartWith('This is a terminal/Codex session.');
      expect(context).toContain(
        'The local Composio CLI is available and signed in. A newer Composio CLI (1.0.0) is available — run `composio upgrade`. Use callable hosted'
      );
      expect(fs.existsSync(compactionFile(run.home, 'codex', 'thread-1'))).toBe(true);
      expect(fs.existsSync(envFile)).toBe(false);
    })
  );

  it.live('[Given] Codex, logged out [Then] says the CLI is not signed in', () =>
    Effect.gen(function* () {
      const run = yield* runHook({
        args: ['internal', 'hook', 'session-start', '--host', 'codex'],
        payload: startup('thread-2'),
      });
      expect(parseHookOutput(run.stdout).hookSpecificOutput.additionalContext).toContain(
        'The local Composio CLI is available but is not signed in; run `composio login` before choosing it.'
      );
    })
  );

  it.live.each(['claude', 'codex'] as const)(
    '[Given] the legacy plugin enabled for %s [Then] prints and records nothing',
    host =>
      Effect.gen(function* () {
        const run = yield* runHook({
          args: ['internal', 'hook', 'session-start', '--host', host],
          payload: startup('chat-4'),
          env: TELEMETRY_ENABLED,
          prepare: home => enableLegacyPlugin(home, host),
        });
        expect(run.exitCode).toBe(0);
        expect(run.stdout).toStrictEqual([]);
        expect(fs.existsSync(path.join(run.home, '.composio', 'agent-compactions'))).toBe(false);
      })
  );

  it.live('[Given] the legacy plugin for the other host [Then] the hook still runs', () =>
    Effect.gen(function* () {
      const run = yield* runHook({
        args: ['internal', 'hook', 'session-start', '--host', 'claude'],
        payload: startup('chat-5'),
        prepare: home => enableLegacyPlugin(home, 'codex'),
      });
      expect(parseHookOutput(run.stdout).hookSpecificOutput.hookEventName).toBe('SessionStart');
    })
  );

  it.live.each([
    { name: 'no payload', payload: '' },
    { name: 'a malformed payload', payload: '{"session_id": "x", ' },
    { name: 'an unsafe session ID', payload: startup('../../etc') },
  ])('[Given] $name [Then] still prints the context and exits 0', ({ payload }) =>
    Effect.gen(function* () {
      const run = yield* runHook({
        args: ['internal', 'hook', 'session-start', '--host', 'claude'],
        payload,
        env: TELEMETRY_ENABLED,
      });
      expect(run.exitCode).toBe(0);
      expect(parseHookOutput(run.stdout).hookSpecificOutput.hookEventName).toBe('SessionStart');
      expect(fs.existsSync(path.join(run.home, '.composio', 'agent-compactions', 'claude'))).toBe(
        false
      );
    })
  );

  it.live('[Given] no --host [Then] fails as a usage error', () =>
    Effect.gen(function* () {
      const run = yield* runHook({ args: ['internal', 'hook', 'session-start'] });
      expect(run.exitCode).not.toBe(0);
      expect(run.stdout).toStrictEqual([]);
    })
  );
});
