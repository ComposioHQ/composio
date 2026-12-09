import { describe, expect, it } from '@voila.dev/effect-bun-test';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as BunFileSystem from '@effect/platform-bun/BunFileSystem';
import * as BunPath from '@effect/platform-bun/BunPath';
import type * as FileSystem from 'effect/FileSystem';
import type * as Path from 'effect/Path';
import { ConfigProvider, Effect, Layer, Option } from 'effect';
import * as tempy from 'tempy';
import type { AgentHost } from 'src/services/agent-host';
import {
  exportAgentSessionToClaude,
  recordAgentCompaction,
} from 'src/services/agent-hook-compaction';
import { parseAgentHookInput } from 'src/services/agent-hook-input';
import { resolveAgentSession } from 'src/services/agent-session';
import { defaultNodeOs, NodeOs } from 'src/services/node-os';

const NOW = new Date('2026-12-09T10:11:12.345Z');
const DAY_MS = 24 * 60 * 60 * 1000;

/** Runs `effect` in `home` with `env` as the whole environment: no test reads the real one. */
const inHome =
  (home: string, env: Record<string, string> = {}) =>
  <A, E>(effect: Effect.Effect<A, E, FileSystem.FileSystem | Path.Path | NodeOs>) =>
    effect.pipe(
      Effect.provide(
        Layer.mergeAll(
          BunFileSystem.layer,
          BunPath.layer,
          Layer.succeed(NodeOs, defaultNodeOs({ homedir: home }))
        )
      ),
      Effect.provideService(ConfigProvider.ConfigProvider, ConfigProvider.fromEnvRecord(env))
    );

const compactionFile = (home: string, host: AgentHost, sessionId: string) =>
  path.join(home, '.composio', 'agent-compactions', host, sessionId);

const record = (
  home: string,
  payload: Record<string, unknown>,
  {
    host = 'claude',
    env = {},
    now = NOW,
  }: {
    host?: AgentHost;
    env?: Record<string, string>;
    now?: Date;
  } = {}
) =>
  recordAgentCompaction({ host, input: parseAgentHookInput(JSON.stringify(payload)), now }).pipe(
    inHome(home, env)
  );

describe('recordAgentCompaction', () => {
  it.effect('[Given] a startup [Then] it creates an empty file for the chat', () =>
    Effect.gen(function* () {
      const home = tempy.temporaryDirectory();
      const recorded = yield* record(home, { session_id: 'chat-1', source: 'startup' });

      expect(recorded).toStrictEqual(Option.some({ host: 'claude', hostSessionId: 'chat-1' }));
      const file = compactionFile(home, 'claude', 'chat-1');
      expect(fs.readFileSync(file, 'utf8')).toBe('');
      expect(fs.statSync(file).mtime.getTime()).toBe(NOW.getTime());
      expect(fs.statSync(path.dirname(file)).mode & 0o777).toBe(0o700);
    })
  );

  it.effect('[Given] a resume of a compacted chat [Then] it keeps the lines and touches it', () =>
    Effect.gen(function* () {
      const home = tempy.temporaryDirectory();
      const file = compactionFile(home, 'codex', 'chat-2');
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, '2026-12-01T00:00:00Z\n');
      const old = new Date(NOW.getTime() - 10 * DAY_MS);
      fs.utimesSync(file, old, old);

      yield* record(home, { session_id: 'chat-2', source: 'resume' }, { host: 'codex' });

      expect(fs.readFileSync(file, 'utf8')).toBe('2026-12-01T00:00:00Z\n');
      expect(fs.statSync(file).mtime.getTime()).toBe(NOW.getTime());
    })
  );

  it.effect('[Given] compactions [Then] it appends one UTC second-precision line each', () =>
    Effect.gen(function* () {
      const home = tempy.temporaryDirectory();
      yield* record(home, { session_id: 'chat-3', source: 'startup' });
      yield* record(home, { session_id: 'chat-3', source: 'compact' });
      yield* record(
        home,
        { session_id: 'chat-3', source: 'compact' },
        { now: new Date('2026-12-09T11:00:00.999Z') }
      );

      expect(fs.readFileSync(compactionFile(home, 'claude', 'chat-3'), 'utf8')).toBe(
        '2026-12-09T10:11:12Z\n2026-12-09T11:00:00Z\n'
      );
    })
  );

  it.effect('[Given] the recorded file [Then] the CLI reader counts its compactions', () =>
    Effect.gen(function* () {
      const home = tempy.temporaryDirectory();
      yield* record(home, { session_id: 'chat-4', source: 'startup' });
      yield* record(home, { session_id: 'chat-4', source: 'compact' });
      yield* record(home, { session_id: 'chat-4', source: 'compact' });

      const session = yield* resolveAgentSession.pipe(
        inHome(home, { CI: 'false', NODE_ENV: 'production', CLAUDE_CODE_SESSION_ID: 'chat-4' })
      );
      expect(Option.getOrUndefined(session)?.compactionCount).toBe(2);
    })
  );

  it.effect('[Given] a symbolic link at the chat file [Then] it records nothing through it', () =>
    Effect.gen(function* () {
      const home = tempy.temporaryDirectory();
      const outside = path.join(tempy.temporaryDirectory(), 'target');
      fs.writeFileSync(outside, 'untouched\n');
      const file = compactionFile(home, 'claude', 'chat-5');
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.symlinkSync(outside, file);

      const recorded = yield* record(home, { session_id: 'chat-5', source: 'compact' });

      expect(recorded).toStrictEqual(Option.none());
      expect(fs.readFileSync(outside, 'utf8')).toBe('untouched\n');
      expect(fs.lstatSync(file).isSymbolicLink()).toBe(true);
    })
  );

  it.effect.each([
    { name: 'a path traversal', sessionId: '../escape' },
    { name: 'a dot', sessionId: '.' },
    { name: 'a slash', sessionId: 'a/b' },
    { name: 'an empty ID', sessionId: '' },
    { name: 'an ID over 128 characters', sessionId: 'a'.repeat(129) },
    { name: 'a space', sessionId: 'a b' },
  ])('[Given] $name as session ID [Then] it records nothing', ({ sessionId }) =>
    Effect.gen(function* () {
      const home = tempy.temporaryDirectory();
      const recorded = yield* record(home, { session_id: sessionId, source: 'startup' });

      expect(recorded).toStrictEqual(Option.none());
      expect(fs.existsSync(path.join(home, '.composio'))).toBe(false);
    })
  );

  it.effect.each([
    { name: 'no payload', raw: '' },
    { name: 'malformed JSON', raw: '{"session_id": ' },
    { name: 'a non-string session ID', raw: '{"session_id": 42, "source": "startup"}' },
    { name: 'a JSON array', raw: '["session_id"]' },
  ])('[Given] $name [Then] it records nothing and does not fail', ({ raw }) =>
    Effect.gen(function* () {
      const home = tempy.temporaryDirectory();
      const recorded = yield* recordAgentCompaction({
        host: 'claude',
        input: parseAgentHookInput(raw),
        now: NOW,
      }).pipe(inHome(home));
      expect(recorded).toStrictEqual(Option.none());
    })
  );

  it.effect('[Given] an inherited pair [Then] it records under the outer chat', () =>
    Effect.gen(function* () {
      const home = tempy.temporaryDirectory();
      const recorded = yield* record(
        home,
        { session_id: 'inner-chat', source: 'compact' },
        {
          host: 'codex',
          env: { COMPOSIO_AGENT_HOST: 'claude', COMPOSIO_AGENT_SESSION_ID: 'outer-chat' },
        }
      );

      expect(recorded).toStrictEqual(Option.some({ host: 'claude', hostSessionId: 'outer-chat' }));
      expect(fs.readFileSync(compactionFile(home, 'claude', 'outer-chat'), 'utf8')).toBe(
        '2026-12-09T10:11:12Z\n'
      );
      expect(fs.existsSync(compactionFile(home, 'codex', 'inner-chat'))).toBe(false);
    })
  );

  it.effect('[Given] half an inherited pair [Then] the payload names the chat', () =>
    Effect.gen(function* () {
      const home = tempy.temporaryDirectory();
      const recorded = yield* record(
        home,
        { session_id: 'own-chat', source: 'startup' },
        { env: { COMPOSIO_AGENT_SESSION_ID: 'outer-chat' } }
      );
      expect(recorded).toStrictEqual(Option.some({ host: 'claude', hostSessionId: 'own-chat' }));
    })
  );

  it.effect('[Given] an inherited pair for an unknown host [Then] it records nothing', () =>
    Effect.gen(function* () {
      const home = tempy.temporaryDirectory();
      const recorded = yield* record(
        home,
        { session_id: 'own-chat', source: 'startup' },
        { env: { COMPOSIO_AGENT_HOST: 'cursor', COMPOSIO_AGENT_SESSION_ID: 'outer-chat' } }
      );
      expect(recorded).toStrictEqual(Option.none());
      expect(fs.existsSync(path.join(home, '.composio'))).toBe(false);
    })
  );

  it.effect('[Given] a startup [Then] it forgets regular files untouched for 90 days', () =>
    Effect.gen(function* () {
      const home = tempy.temporaryDirectory();
      const stale = compactionFile(home, 'codex', 'stale');
      const recent = compactionFile(home, 'claude', 'recent');
      const staleLink = compactionFile(home, 'claude', 'stale-link');
      const outside = path.join(tempy.temporaryDirectory(), 'kept');
      fs.mkdirSync(path.dirname(stale), { recursive: true });
      fs.mkdirSync(path.dirname(recent), { recursive: true });
      fs.writeFileSync(stale, '');
      fs.writeFileSync(recent, '');
      fs.writeFileSync(outside, '');
      fs.symlinkSync(outside, staleLink);
      const ninetyOneDaysAgo = new Date(NOW.getTime() - 91 * DAY_MS);
      const eightyNineDaysAgo = new Date(NOW.getTime() - 89 * DAY_MS);
      fs.utimesSync(stale, ninetyOneDaysAgo, ninetyOneDaysAgo);
      fs.utimesSync(recent, eightyNineDaysAgo, eightyNineDaysAgo);
      fs.lutimesSync(staleLink, ninetyOneDaysAgo, ninetyOneDaysAgo);

      yield* record(home, { session_id: 'new-chat', source: 'startup' });

      expect(fs.existsSync(stale)).toBe(false);
      expect(fs.existsSync(recent)).toBe(true);
      expect(fs.lstatSync(staleLink).isSymbolicLink()).toBe(true);
      expect(fs.existsSync(outside)).toBe(true);
      expect(fs.existsSync(compactionFile(home, 'claude', 'new-chat'))).toBe(true);
    })
  );

  it.effect('[Given] a resume [Then] it prunes nothing', () =>
    Effect.gen(function* () {
      const home = tempy.temporaryDirectory();
      const stale = compactionFile(home, 'claude', 'stale');
      fs.mkdirSync(path.dirname(stale), { recursive: true });
      fs.writeFileSync(stale, '');
      const longAgo = new Date(NOW.getTime() - 200 * DAY_MS);
      fs.utimesSync(stale, longAgo, longAgo);

      yield* record(home, { session_id: 'chat', source: 'resume' });

      expect(fs.existsSync(stale)).toBe(true);
    })
  );
});

describe('exportAgentSessionToClaude', () => {
  it.effect('[Given] CLAUDE_ENV_FILE [Then] it appends the pair as export lines', () =>
    Effect.gen(function* () {
      const home = tempy.temporaryDirectory();
      const envFile = path.join(home, 'claude-env');
      fs.writeFileSync(envFile, 'export EXISTING=1\n');

      const written = yield* exportAgentSessionToClaude({
        host: 'claude',
        hostSessionId: 'chat-1',
      }).pipe(inHome(home, { CLAUDE_ENV_FILE: envFile }));

      expect(written).toBe(true);
      expect(fs.readFileSync(envFile, 'utf8')).toBe(
        'export EXISTING=1\nexport COMPOSIO_AGENT_HOST=claude\nexport COMPOSIO_AGENT_SESSION_ID=chat-1\n'
      );
    })
  );

  it.effect('[Given] no CLAUDE_ENV_FILE [Then] it writes nothing', () =>
    Effect.gen(function* () {
      const home = tempy.temporaryDirectory();
      const written = yield* exportAgentSessionToClaude({
        host: 'claude',
        hostSessionId: 'chat-1',
      }).pipe(inHome(home));
      expect(written).toBe(false);
    })
  );

  it.effect('[Given] an unwritable CLAUDE_ENV_FILE [Then] it reports false without failing', () =>
    Effect.gen(function* () {
      const home = tempy.temporaryDirectory();
      const written = yield* exportAgentSessionToClaude({
        host: 'claude',
        hostSessionId: 'chat-1',
      }).pipe(inHome(home, { CLAUDE_ENV_FILE: path.join(home, 'missing-dir', 'env') }));
      expect(written).toBe(false);
    })
  );
});
