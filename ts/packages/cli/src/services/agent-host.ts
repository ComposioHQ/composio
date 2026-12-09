export const AGENT_HOSTS = ['claude', 'codex'] as const;

export type AgentHost = (typeof AGENT_HOSTS)[number];

export const AGENT_HOST_LABELS: Readonly<Record<AgentHost, string>> = {
  claude: 'Claude Code',
  codex: 'Codex',
};

export const COMPOSIO_AGENT_PLUGIN_ID = 'composio@composio';

export const HOOK_HOSTS = [...AGENT_HOSTS, 'pi', 'antigravity', 'grok', 'opencode'] as const;
export type HookHost = (typeof HOOK_HOSTS)[number];

export const HOOK_HOST_LABELS: Readonly<Record<HookHost, string>> = {
  ...AGENT_HOST_LABELS,
  pi: 'Pi',
  antigravity: 'Antigravity',
  grok: 'Grok',
  opencode: 'OpenCode',
};
