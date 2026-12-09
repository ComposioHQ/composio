export const AGENT_HOSTS = ['claude', 'codex'] as const;

export type AgentHost = (typeof AGENT_HOSTS)[number];

export const AGENT_HOST_LABELS: Readonly<Record<AgentHost, string>> = {
  claude: 'Claude Code',
  codex: 'Codex',
};

export const COMPOSIO_AGENT_PLUGIN_ID = 'composio@composio';

/** Every host the CLI-owned hooks support, Claude Code and Codex first, in the order setup reports them. */
export const HOOK_HOSTS = [...AGENT_HOSTS, 'pi', 'antigravity', 'grok', 'opencode'] as const;
export type HookHost = (typeof HOOK_HOSTS)[number];

/**
 * What the CLI-owned hooks do for one agent host. Every host-specific choice the hook runtime
 * (`agent-hooks.ts`), setup (`agent-hook-registration.ts`, `agent-hook-host.ts`) and the
 * legacy-plugin guard make is read from here, so supporting a host is one entry.
 */
export interface HookHostProfile {
  readonly label: string;
  /**
   * How `composio setup hooks` registers the hooks: a `hooks` object of event groups in a JSON
   * settings file, Antigravity's named hook group, or a generated extension (Pi, OpenCode)
   * that calls the hook commands itself.
   */
  readonly registration: 'grouped' | 'antigravity' | 'bridge';
  /** The registration file, relative to the host's configuration directory. */
  readonly hookFile: string;
  /** The shape of a hook's stdout. `text` is plain context the host or the bridge injects. */
  readonly output: 'hook-specific-output' | 'antigravity-steps' | 'text';
  /** The session context wording, or none for a host that only records sessions. */
  readonly sessionContext: 'claude' | 'codex' | 'generic' | 'none';
  /** Whether a session start that only reports a compaction still prints context. */
  readonly contextOnCompact: boolean;
  /** Whether the prompt hook may print a toolkit nudge. */
  readonly promptNudge: boolean;
  /** Whether session start records the chat under `~/.composio/agent-compactions/<host>`. */
  readonly recordsCompactions: boolean;
}

export const HOOK_HOST_PROFILES = {
  claude: {
    label: AGENT_HOST_LABELS.claude,
    registration: 'grouped',
    hookFile: 'settings.json',
    output: 'hook-specific-output',
    sessionContext: 'claude',
    contextOnCompact: true,
    promptNudge: true,
    recordsCompactions: true,
  },
  codex: {
    label: AGENT_HOST_LABELS.codex,
    registration: 'grouped',
    hookFile: 'hooks.json',
    output: 'hook-specific-output',
    sessionContext: 'codex',
    contextOnCompact: true,
    promptNudge: true,
    recordsCompactions: true,
  },
  pi: {
    label: 'Pi',
    registration: 'bridge',
    hookFile: 'extensions/composio-cli.ts',
    output: 'text',
    sessionContext: 'generic',
    contextOnCompact: false,
    promptNudge: true,
    recordsCompactions: true,
  },
  antigravity: {
    label: 'Antigravity',
    registration: 'antigravity',
    hookFile: 'hooks.json',
    output: 'antigravity-steps',
    sessionContext: 'generic',
    contextOnCompact: true,
    promptNudge: true,
    recordsCompactions: false,
  },
  grok: {
    label: 'Grok',
    registration: 'grouped',
    hookFile: 'hooks/composio-cli.json',
    output: 'text',
    sessionContext: 'none',
    contextOnCompact: false,
    promptNudge: false,
    recordsCompactions: true,
  },
  opencode: {
    label: 'OpenCode',
    registration: 'bridge',
    hookFile: 'plugins/composio-cli/index.ts',
    output: 'text',
    sessionContext: 'generic',
    contextOnCompact: true,
    promptNudge: true,
    recordsCompactions: false,
  },
} as const satisfies Record<HookHost, HookHostProfile>;

/** The hosts whose hooks are registered as event groups in a JSON settings file. */
export type GroupedHookHost = {
  [H in HookHost]: (typeof HOOK_HOST_PROFILES)[H]['registration'] extends 'grouped' ? H : never;
}[HookHost];
/** The hosts whose hooks are a generated extension calling the hook commands. */
export type BridgeHookHost = {
  [H in HookHost]: (typeof HOOK_HOST_PROFILES)[H]['registration'] extends 'bridge' ? H : never;
}[HookHost];

export const isGroupedHookHost = (host: HookHost): host is GroupedHookHost =>
  HOOK_HOST_PROFILES[host].registration === 'grouped';
export const isBridgeHookHost = (host: HookHost): host is BridgeHookHost =>
  HOOK_HOST_PROFILES[host].registration === 'bridge';
