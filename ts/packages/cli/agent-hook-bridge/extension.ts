// Managed by Composio CLI
/**
 * The Pi extension and OpenCode plugin that `composio setup hooks` installs. Pi and OpenCode
 * load hooks as modules rather than commands, so this module runs the CLI's hook commands
 * itself and hands their output to the host.
 *
 * It runs inside Pi or OpenCode, never inside the CLI: setup copies this file as it is, with
 * only the `config` line below rewritten (`src/services/agent-hook-bridge.ts`). So it imports
 * nothing but Node built-ins, uses only syntax TypeScript can erase, and has a single default
 * export (`tsconfig.bridge.json` and `test/src/services/agent-hook-bridge.test.ts` hold it to
 * that). The first line marks the installed file as Composio's to rewrite or remove.
 *
 * The hook commands it calls are a frozen contract: see `src/commands/internal/internal.cmd.ts`.
 */
import { execFile } from 'node:child_process';

export interface BridgeConfig {
  /** The CLI executable, absolute, or `composio` to resolve it from `PATH`. */
  readonly executable: string;
  readonly host: 'pi' | 'opencode';
}

const config: BridgeConfig = { executable: 'composio', host: 'pi' };

type HookCommand = 'session-start' | 'user-prompt-submit';

/** The hook's stdout, or nothing when it fails or times out: a hook never breaks the host. */
function runHook(command: HookCommand, input: Record<string, string | undefined>) {
  return new Promise<string>(resolve => {
    const child = execFile(
      config.executable,
      ['internal', 'hook', command, '--host', config.host],
      { timeout: command === 'session-start' ? 8000 : 5000, windowsHide: true },
      (error, output) => resolve(error ? '' : output.trim())
    );
    child.stdin?.on('error', () => {});
    child.stdin?.end(JSON.stringify(input));
  });
}

// The parts of Pi's extension API (1.8 and later) this extension uses.
interface PiSessionStartEvent {
  readonly reason: string;
}
interface PiBeforeAgentStartEvent {
  readonly messageType?: string;
  readonly prompt?: string;
}
interface PiContext {
  readonly sessionManager: { getSessionId(): string | undefined };
}
interface PiMessageResult {
  readonly message: {
    readonly customType: string;
    readonly content: string;
    readonly display: false;
  };
}
export interface PiApi {
  on(
    event: 'session_start',
    handler: (event: PiSessionStartEvent, ctx: PiContext) => Promise<void>
  ): void;
  on(event: 'session_compact', handler: (event: unknown, ctx: PiContext) => Promise<void>): void;
  on(
    event: 'before_agent_start',
    handler: (event: PiBeforeAgentStartEvent) => Promise<PiMessageResult | undefined>
  ): void;
}

function piExtension(pi: PiApi) {
  let sessionContext = '';
  // Commands Pi runs inherit the chat, so the CLI attributes their requests to it. A pair
  // already set came from a host that started Pi, and stays, as it does for every hook.
  const exportsSession = !process.env.COMPOSIO_AGENT_HOST;
  pi.on('session_start', async (event, ctx) => {
    const sessionId = ctx.sessionManager.getSessionId();
    if (exportsSession && sessionId) {
      process.env.COMPOSIO_AGENT_HOST = config.host;
      process.env.COMPOSIO_AGENT_SESSION_ID = sessionId;
    }
    sessionContext = await runHook('session-start', {
      session_id: sessionId,
      source: event.reason === 'new' ? 'startup' : event.reason,
    });
  });
  pi.on('session_compact', async (_event, ctx) => {
    await runHook('session-start', {
      session_id: ctx.sessionManager.getSessionId(),
      source: 'compact',
    });
  });
  pi.on('before_agent_start', async event => {
    const nudge =
      event.messageType === 'user'
        ? await runHook('user-prompt-submit', { prompt: event.prompt })
        : '';
    const content = [sessionContext, nudge].filter(Boolean).join('\n');
    sessionContext = '';
    return content
      ? { message: { customType: 'composio-cli', content, display: false } }
      : undefined;
  });
}

// The parts of OpenCode's server plugin API (2.x) this plugin uses.
interface OpenCodePromptEvent {
  readonly sessionID: string;
  readonly messageID: string;
  readonly prompt: { readonly text: string };
}
interface OpenCodeContextEvent {
  readonly sessionID: string;
  readonly messages: ReadonlyArray<{ readonly id: string; readonly role: string }>;
  readonly system: Array<{ type: 'text'; text: string }>;
}
interface OpenCodeHookHandle {
  dispose(): unknown;
}
export interface OpenCodeContext {
  readonly session: {
    hook(
      name: 'prompt',
      handler: (event: OpenCodePromptEvent) => void
    ): Promise<OpenCodeHookHandle>;
    hook(
      name: 'context',
      handler: (event: OpenCodeContextEvent) => Promise<void>
    ): Promise<OpenCodeHookHandle>;
  };
}

// One OpenCode server serves many sessions; remember the newest few, not all of them.
const MAX_SESSIONS = 32;
const MAX_PROMPTS = 128;

function remember<V>(map: Map<string, V>, key: string, limit: number, value: () => V) {
  const known = map.get(key);
  if (known !== undefined) return known;
  if (map.size >= limit) map.delete(map.keys().next().value as string);
  const created = value();
  map.set(key, created);
  return created;
}

async function setupOpenCode(ctx: OpenCodeContext) {
  const sessions = new Map<string, Promise<string>>();
  const prompts = new Map<string, Promise<string>>();
  const sessionContext = (sessionID: string) =>
    remember(sessions, sessionID, MAX_SESSIONS, () =>
      runHook('session-start', { session_id: sessionID, source: 'startup' })
    );
  const hooks = await Promise.all([
    ctx.session.hook('prompt', event => {
      void sessionContext(event.sessionID);
      void remember(prompts, event.messageID, MAX_PROMPTS, () =>
        runHook('user-prompt-submit', { prompt: event.prompt.text })
      );
    }),
    ctx.session.hook('context', async event => {
      const message = event.messages.findLast(message => message.role === 'user');
      const text = (
        await Promise.all([
          sessionContext(event.sessionID),
          message === undefined ? '' : prompts.get(message.id),
        ])
      )
        .filter(Boolean)
        .join('\n');
      if (text) event.system.push({ type: 'text', text });
    }),
  ]);
  return () => Promise.all(hooks.map(hook => hook.dispose()));
}

const openCodePlugin = { id: 'composio-cli', setup: setupOpenCode };

export default config.host === 'pi' ? piExtension : openCodePlugin;
