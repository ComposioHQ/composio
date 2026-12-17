import { Config } from 'effect';
import { hasEnvironmentRoot, optionalFlag, optionalString } from './env';

const agentPrefixSignals = Config.all({
  codex: hasEnvironmentRoot('CODEX'),
  claude: hasEnvironmentRoot('CLAUDE'),
  openclaw: hasEnvironmentRoot('OPENCLAW'),
});

/**
 * Facts about the process that launched the CLI: the shell, CI, the package manager, and the
 * agent host (Claude Code, Codex, ...). Most of these variables are owned by other programs;
 * the string-to-domain normalization lives here so consumers never inspect raw values.
 */
export const HOST_CONFIG = {
  // POSIX shell variables `composio install` edits rc files for
  SHELL: optionalString('SHELL'),
  PATH: optionalString('PATH'),

  // The package manager that invoked the CLI, as reported by npm-compatible clients
  NPM_CONFIG_USER_AGENT: optionalString('npm_config_user_agent'),

  // https://no-color.org/
  NO_COLOR: optionalString('NO_COLOR').pipe(Config.map(value => value !== undefined)),

  // Output redaction is for recorded CI sessions and keys off the exact `CI=true` convention.
  // `INTERACTIVE_PERMISSION_UI_DISABLED` below reads the same variable tolerantly because
  // failing closed there is the safe reading of any non-falsy `CI` value.
  CI_REDACTION_ENABLED: optionalString('CI').pipe(
    Config.map(value => value?.toLowerCase() === 'true')
  ),

  // The browser approval page must never open from automated environments. The explicit
  // COMPOSIO_DISABLE_PERMISSION_UI knob wins in both directions; without it, CI and Vitest
  // runs disable the UI.
  INTERACTIVE_PERMISSION_UI_DISABLED: Config.all({
    explicit: optionalFlag('COMPOSIO_DISABLE_PERMISSION_UI'),
    ci: optionalFlag('CI'),
    vitest: optionalFlag('VITEST'),
  }).pipe(Config.map(({ explicit, ci, vitest }) => explicit ?? (ci === true || vitest === true))),

  // Markers and directories the agent hosts export to the processes they spawn
  AGENT_HOST: Config.all({
    claudeCode: optionalString('CLAUDECODE'),
    codexThreadId: optionalString('CODEX_THREAD_ID'),
    codexSandbox: optionalString('CODEX_SANDBOX'),
    claudeConfigDir: optionalString('CLAUDE_CONFIG_DIR'),
    codexHome: optionalString('CODEX_HOME'),
  }),

  // The agent chat this process runs in. The Composio plugin hook exports the first two as a
  // pair; the other three are the hosts' own session variables, read when the hook exported
  // nothing. `CODEX_THREAD_ID` is the same variable `AGENT_HOST` reads as a host marker.
  AGENT_SESSION: Config.all({
    hookHost: optionalString('COMPOSIO_AGENT_HOST'),
    hookSessionId: optionalString('COMPOSIO_AGENT_SESSION_ID'),
    claudeCodeSessionId: optionalString('CLAUDE_CODE_SESSION_ID'),
    codexSessionId: optionalString('CODEX_SESSION_ID'),
    codexThreadId: optionalString('CODEX_THREAD_ID'),
  }),

  // Who runs `composio internal hook`: `plugin` when a `composio@composio` plugin hook runs it
  // and prints its output, else the host through the CLI's own registration. The plugin sets it
  // in the environment because released CLIs reject a flag they do not know.
  HOOK_CALLER: optionalString('COMPOSIO_HOOK_TRANSPORT').pipe(
    Config.map(value => (value === 'plugin' ? 'plugin' : 'registration'))
  ),

  // The file Claude Code sources before each Bash tool command. A SessionStart hook appends
  // `export` lines to it so the chat's commands inherit them; unset outside such a hook.
  CLAUDE_ENV_FILE: optionalString('CLAUDE_ENV_FILE'),

  // Which agent, if any, drives this process: any `CODEX*` / `CLAUDE*` variable counts
  MASTER_SIGNALS: agentPrefixSignals.pipe(Config.map(({ codex, claude }) => ({ codex, claude }))),

  // The agent asking for a tool permission: an explicit name beats the prefix signals
  CALLER_AGENT_SIGNALS: Config.all({
    explicit: optionalString('COMPOSIO_CALLER_AGENT'),
    prefixes: agentPrefixSignals,
  }).pipe(Config.map(({ explicit, prefixes }) => ({ explicit, ...prefixes }))),
};

export type AgentHostEnvironment = Config.Success<typeof HOST_CONFIG.AGENT_HOST>;
export type AgentSessionEnvironment = Config.Success<typeof HOST_CONFIG.AGENT_SESSION>;
export type CallerAgentSignals = Config.Success<typeof HOST_CONFIG.CALLER_AGENT_SIGNALS>;
