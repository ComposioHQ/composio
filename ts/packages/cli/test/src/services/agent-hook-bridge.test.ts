import { chmodSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { temporaryDirectory } from 'tempy';
import type { OpenCodeContext, PiApi } from '../../../agent-hook-bridge/extension';
import {
  BRIDGE_CONFIG_LINE,
  BRIDGE_SOURCE,
  type BridgeConfig,
  MANAGED_BRIDGE_HEADER,
  renderBridge,
} from 'src/services/agent-hook-bridge';
import { writeFile } from 'test/__utils__/agent-hooks';

const posix = process.platform !== 'win32';

test('the generated source is the checked-in extension, ready to rewrite', () => {
  const checkedIn = readFileSync(
    join(import.meta.dir, '../../../agent-hook-bridge/extension.ts'),
    'utf8'
  );
  // Stale? Run `pnpm --filter @composio/cli run bridge:source`.
  expect(BRIDGE_SOURCE).toBe(checkedIn);
  expect(BRIDGE_SOURCE.startsWith(MANAGED_BRIDGE_HEADER)).toBe(true);
  expect(BRIDGE_SOURCE.match(new RegExp(BRIDGE_CONFIG_LINE, 'gmu'))).toHaveLength(1);
});

test('the installed file imports only Node built-ins and exports only a default', () => {
  const rendered = renderBridge({ executable: '/opt/composio "x"/composio', host: 'opencode' });
  const transpiler = new Bun.Transpiler({ loader: 'ts' });
  expect(transpiler.scanImports(rendered).every(({ path }) => path.startsWith('node:'))).toBe(true);
  expect(transpiler.scan(rendered).exports).toEqual(['default']);
  expect(rendered).toContain(
    'const config: BridgeConfig = {"executable":"/opt/composio \\"x\\"/composio","host":"opencode"};'
  );
});

// A stand-in CLI: logs each call's arguments and stdin, and prints a line naming the event.
const fakeCli = (dir: string) => {
  const executable = join(dir, 'composio');
  const log = join(dir, 'calls.log');
  writeFile(
    executable,
    `#!/bin/sh\nprintf '%s|%s\\n' "$*" "$(cat)" >> '${log}'\nif [ "$3" = fail ]; then exit 1; fi\necho "context from $3 --host $5"\n`
  );
  chmodSync(executable, 0o755);
  const calls = () =>
    readFileSync(log, 'utf8')
      .trim()
      .split('\n')
      .map(line => {
        const [args, stdin] = line.split('|');
        return { args, input: JSON.parse(stdin ?? '{}') as Record<string, string> };
      });
  return { executable, calls };
};

let imported = 0;
const loadBridge = async (dir: string, config: BridgeConfig) => {
  const file = join(dir, `extension-${imported++}.ts`);
  writeFile(file, renderBridge(config));
  return ((await import(file)) as { default: unknown }).default;
};

const savedEnv = { ...process.env };
beforeEach(() => {
  delete process.env.COMPOSIO_AGENT_HOST;
  delete process.env.COMPOSIO_AGENT_SESSION_ID;
});
afterEach(() => {
  process.env.COMPOSIO_AGENT_HOST = savedEnv.COMPOSIO_AGENT_HOST;
  process.env.COMPOSIO_AGENT_SESSION_ID = savedEnv.COMPOSIO_AGENT_SESSION_ID;
  if (savedEnv.COMPOSIO_AGENT_HOST === undefined) delete process.env.COMPOSIO_AGENT_HOST;
  if (savedEnv.COMPOSIO_AGENT_SESSION_ID === undefined)
    delete process.env.COMPOSIO_AGENT_SESSION_ID;
});

type PiHandlers = Record<string, (event: unknown, ctx?: unknown) => Promise<unknown>>;
const loadPi = async (dir: string, executable: string) => {
  const extension = (await loadBridge(dir, { executable, host: 'pi' })) as (pi: PiApi) => void;
  const handlers: PiHandlers = {};
  extension({
    on: (event: string, handler: PiHandlers[string]) => {
      handlers[event] = handler;
    },
  } as PiApi);
  return handlers;
};
const piContext = (sessionId: string) => ({ sessionManager: { getSessionId: () => sessionId } });

test.skipIf(!posix)(
  'Pi: session context, prompt nudge, compaction, and session export',
  async () => {
    const dir = temporaryDirectory();
    const cli = fakeCli(dir);
    const pi = await loadPi(dir, cli.executable);

    await pi.session_start!({ reason: 'new' }, piContext('chat-1'));
    expect(process.env.COMPOSIO_AGENT_HOST).toBe('pi');
    expect(process.env.COMPOSIO_AGENT_SESSION_ID).toBe('chat-1');
    expect(await pi.before_agent_start!({ messageType: 'user', prompt: 'email Bob' })).toEqual({
      message: {
        customType: 'composio-cli',
        content: 'context from session-start --host pi\ncontext from user-prompt-submit --host pi',
        display: false,
      },
    });
    expect(await pi.before_agent_start!({ messageType: 'tool' })).toBeUndefined();
    await pi.session_compact!({}, piContext('chat-1'));

    expect(cli.calls()).toEqual([
      {
        args: 'internal hook session-start --host pi',
        input: { session_id: 'chat-1', source: 'startup' },
      },
      { args: 'internal hook user-prompt-submit --host pi', input: { prompt: 'email Bob' } },
      {
        args: 'internal hook session-start --host pi',
        input: { session_id: 'chat-1', source: 'compact' },
      },
    ]);
  }
);

test.skipIf(!posix)('Pi keeps a session exported by the host that started it', async () => {
  const dir = temporaryDirectory();
  process.env.COMPOSIO_AGENT_HOST = 'claude';
  process.env.COMPOSIO_AGENT_SESSION_ID = 'parent-chat';
  const pi = await loadPi(dir, fakeCli(dir).executable);
  await pi.session_start!({ reason: 'new' }, piContext('chat-1'));
  expect(process.env.COMPOSIO_AGENT_HOST).toBe('claude');
  expect(process.env.COMPOSIO_AGENT_SESSION_ID).toBe('parent-chat');
});

test('a hook that cannot run adds no context and never throws', async () => {
  const dir = temporaryDirectory();
  const pi = await loadPi(dir, join(dir, 'missing-composio'));
  await pi.session_start!({ reason: 'new' }, piContext('chat-1'));
  expect(
    await pi.before_agent_start!({ messageType: 'user', prompt: 'email Bob' })
  ).toBeUndefined();
});

test.skipIf(!posix)('OpenCode: one session start per session, nudges per prompt', async () => {
  const dir = temporaryDirectory();
  const cli = fakeCli(dir);
  const plugin = (await loadBridge(dir, { executable: cli.executable, host: 'opencode' })) as {
    id: string;
    setup: (ctx: OpenCodeContext) => Promise<() => Promise<unknown>>;
  };
  expect(plugin.id).toBe('composio-cli');
  const handlers: Record<string, (event: never) => unknown> = {};
  let disposed = 0;
  const dispose = await plugin.setup({
    session: {
      hook: async (name: string, handler: (event: never) => unknown) => {
        handlers[name] = handler;
        return { dispose: () => disposed++ };
      },
    },
  } as unknown as OpenCodeContext);

  const contextFor = async (messageID: string, text: string) => {
    (handlers.prompt as (event: unknown) => void)({
      sessionID: 's1',
      messageID,
      prompt: { text },
    });
    const system: Array<{ type: 'text'; text: string }> = [];
    await (handlers.context as (event: unknown) => Promise<void>)({
      sessionID: 's1',
      messages: [{ id: messageID, role: 'user' }],
      system,
    });
    return system.map(part => part.text);
  };
  expect(await contextFor('m1', 'email Bob')).toEqual([
    'context from session-start --host opencode\ncontext from user-prompt-submit --host opencode',
  ]);
  await contextFor('m2', 'and Alice');
  // Session start and the first prompt hook run concurrently, so their log order varies.
  expect(
    cli
      .calls()
      .map(call => call.args)
      .toSorted()
  ).toEqual([
    'internal hook session-start --host opencode',
    'internal hook user-prompt-submit --host opencode',
    'internal hook user-prompt-submit --host opencode',
  ]);
  await dispose();
  expect(disposed).toBe(2);
});
