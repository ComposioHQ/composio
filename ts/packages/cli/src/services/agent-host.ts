export const AGENT_HOSTS = ['claude', 'codex'] as const;

export type AgentHost = (typeof AGENT_HOSTS)[number];

export const AGENT_HOST_LABELS: Readonly<Record<AgentHost, string>> = {
  claude: 'Claude Code',
  codex: 'Codex',
};

export const COMPOSIO_AGENT_PLUGIN_ID = 'composio@composio';

/** Hosts supported by CLI-owned hooks, in the order `composio setup hooks` reports them. */
export const HOOK_HOSTS = AGENT_HOSTS;
export type HookHost = (typeof HOOK_HOSTS)[number];

export interface HookHostProfile {
  readonly label: string;
  /** The variable that moves the host's configuration directory away from its default. */
  readonly configDirVariable: string;
  /** The settings or hooks file relative to the host's configuration directory. */
  readonly hookFile: string;
  /** Matcher for `SessionStart` hook registration. */
  readonly startMatcher: string;
}

export const HOOK_HOST_PROFILES: Readonly<Record<HookHost, HookHostProfile>> = {
  claude: {
    label: AGENT_HOST_LABELS.claude,
    configDirVariable: 'CLAUDE_CONFIG_DIR',
    hookFile: 'settings.json',
    startMatcher: 'startup|resume|clear|compact|fork',
  },
  codex: {
    label: AGENT_HOST_LABELS.codex,
    configDirVariable: 'CODEX_HOME',
    hookFile: 'hooks.json',
    startMatcher: 'startup|resume|clear|compact',
  },
};
