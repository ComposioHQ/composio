/**
 * The environment a host subprocess receives, built from nothing.
 *
 * No variable is copied from the parent process: `PATH` is the variant's own directories plus
 * the system ones, `HOME` is the variant's clean home, and the only secrets are the one provider
 * credential and (when it exists) the Composio user key. `allowedVariables` names everything
 * that can ever appear, which is what the isolation test checks.
 *
 * This bounds what a host is handed, not what it can reach. Both secrets are the real values
 * whenever a host runs: no local proxy stands between a host and its provider, or between the
 * Composio CLI and the backend, that could hold them instead. A host also runs a shell as the
 * same operating-system user as the suite, with an open network, so it can read the
 * environment of the process that spawned it. "Security of host variants" in the README states
 * which keys a batch with host variants may be given.
 */
import type { HostId } from '../config';

/** Where one variant's files live. Every path is absolute. */
export interface HostLayout {
  readonly variant: string;
  /**
   * `run-<id>` in a new `/tmp/first-task-<id>`: a directory no other run uses, so everything below starts
   * empty. It sits outside this repository, like `work`: the home, the host's config and the
   * shims all show up in what a host tells the model, and a path into the repository leads the
   * agent to the suite's own sources and recorded answers. The logs are copied to
   * `<hostsCacheRoot>/<variant>/run-<id>` (the same run name) when the run ends, which is outside
   * this repository too.
   */
  readonly root: string;
  readonly home: string;
  /** Shims for the host binary (and its interpreter), so nothing else of the developer's PATH leaks in. */
  readonly bin: string;
  readonly logs: string;
  /**
   * The agent's working directory. It sits outside this repository on purpose: Claude Code and
   * Codex load `CLAUDE.md`, `AGENTS.md` and `.claude/skills` from the directories above the
   * working directory, and this repository ships a Composio skill of its own.
   */
  readonly work: string;
  readonly tmp: string;
}

export interface NamedSecret {
  /** The environment variable NAME. */
  readonly name: string;
  readonly value: string;
}

/** The variable that moves a host's configuration directory, and its default place under HOME. */
export const HOST_CONFIG_DIRECTORY: Readonly<
  Record<HostId, { readonly variable: string | null; readonly relative: string }>
> = {
  claude: { variable: 'CLAUDE_CONFIG_DIR', relative: '.claude' },
  codex: { variable: 'CODEX_HOME', relative: '.codex' },
  pi: { variable: 'PI_CODING_AGENT_DIR', relative: '.pi/agent' },
  // agy documents no such variable; its settings path is fixed relative to HOME.
  agy: { variable: null, relative: '.gemini/antigravity-cli' },
  opencode: { variable: null, relative: '.config/opencode' },
};

export const SYSTEM_PATH: ReadonlyArray<string> = ['/usr/bin', '/bin', '/usr/sbin', '/sbin'];

/** Variables that keep a host from updating itself or phoning home; none changes how it answers. */
const HOST_FIXED: Readonly<Record<HostId, Readonly<Record<string, string>>>> = {
  claude: { DISABLE_AUTOUPDATER: '1' },
  codex: {},
  pi: { PI_SKIP_VERSION_CHECK: '1', PI_TELEMETRY: '0' },
  agy: {},
  opencode: {},
};

const BASE_VARIABLES = ['HOME', 'PATH', 'TERM', 'SHELL', 'TMPDIR', 'LANG'] as const;

const COMPOSIO_VARIABLES = [
  'COMPOSIO_BASE_URL',
  'COMPOSIO_WEB_URL',
  'COMPOSIO_CLI_TELEMETRY_DISABLED',
] as const;

export interface ComposioTarget {
  readonly baseUrl: string;
  readonly webUrl: string;
  /** Absent while the CLI cannot be logged in. */
  readonly userKey: NamedSecret | null;
}

export const hostConfigDirectory = (layout: HostLayout, host: HostId): string =>
  `${layout.home}/${HOST_CONFIG_DIRECTORY[host].relative}`;

/** Environment variables by name, as a command of a variant receives them. */
export interface EnvironmentVariables {
  [name: string]: string;
}

/** PATH, HOME and the other variables every command of a variant gets, with no credential. */
export const baseEnvironment = (layout: HostLayout, host: HostId): EnvironmentVariables => {
  const variable = HOST_CONFIG_DIRECTORY[host].variable;

  return {
    HOME: layout.home,
    // `~/.local/bin` is where the published installer puts the `composio` entry point.
    PATH: [`${layout.home}/.local/bin`, layout.bin, ...SYSTEM_PATH].join(':'),
    TERM: 'dumb',
    // The installer configures the login shell it finds in SHELL, as it does for a real user.
    SHELL: '/bin/zsh',
    // The Composio plugins cache toolkits under TMPDIR; a shared one would leak between variants.
    TMPDIR: layout.tmp,
    LANG: 'en_US.UTF-8',
    ...(variable !== null && { [variable]: hostConfigDirectory(layout, host) }),
    ...HOST_FIXED[host],
  };
};

export const composioEnvironment = (target: ComposioTarget): EnvironmentVariables => ({
  COMPOSIO_BASE_URL: target.baseUrl,
  COMPOSIO_WEB_URL: target.webUrl,
  COMPOSIO_CLI_TELEMETRY_DISABLED: '1',
  ...(target.userKey !== null && { [target.userKey.name]: target.userKey.value }),
});

/** The full environment of a host session. `extra` carries host-specific non-secret settings. */
export const hostEnvironment = (params: {
  readonly layout: HostLayout;
  readonly host: HostId;
  readonly credential: NamedSecret | null;
  readonly composio: ComposioTarget;
  readonly extra?: Readonly<Record<string, string>>;
}): EnvironmentVariables => ({
  ...baseEnvironment(params.layout, params.host),
  ...composioEnvironment(params.composio),
  ...(params.credential !== null && { [params.credential.name]: params.credential.value }),
  ...params.extra,
});

/** Every variable name a host session may receive. Anything else is a leak. */
export const allowedVariables = (params: {
  readonly host: HostId;
  readonly credentialNames: ReadonlyArray<string>;
  readonly extraNames?: ReadonlyArray<string>;
}): ReadonlySet<string> => {
  const variable = HOST_CONFIG_DIRECTORY[params.host].variable;

  return new Set<string>([
    ...BASE_VARIABLES,
    ...COMPOSIO_VARIABLES,
    ...Object.keys(HOST_FIXED[params.host]),
    ...(variable === null ? [] : [variable]),
    ...params.credentialNames,
    ...(params.extraNames ?? []),
  ]);
};

/**
 * Replaces every secret value with its variable name. A host prints credentials more easily
 * than it seems (`env`, and `composio whoami` prints the key), so every string that leaves a
 * variant passes through this.
 */
export const scrubber = (secrets: ReadonlyArray<NamedSecret>) => {
  const live = secrets.filter(secret => secret.value.length >= 6);

  return (text: string): string =>
    live.reduce((scrubbed, secret) => scrubbed.split(secret.value).join(`<${secret.name}>`), text);
};
