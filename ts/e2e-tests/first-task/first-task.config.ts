/**
 * The one file that decides what the first-task suite runs.
 *
 * Models, provider wires, SDK entry points, CLI hosts, plugin conditions, budgets and
 * the staging target are all declared here and nowhere else. Every runner, preflight,
 * planner and report reads this object through `src/config.ts`; a second source for any
 * of these values is a bug.
 *
 * `requestedId` is the label the matrix was asked for. `catalogId` is the ID the provider
 * catalog advertised when `checkedOn` was written, or `null` while the mapping is missing
 * or ambiguous. A `null` catalog ID keeps the row in the matrix as blocked; preflight never
 * substitutes a neighbour. Preflight re-resolves every model against the live catalog and
 * records the ID observed at inference separately.
 */
import {
  DEFAULT_BATCH_WALL_TIME_SECONDS,
  DEFAULT_MAX_PRICE_AGE_DAYS,
  defineConfig,
} from './src/config-schema';

export default defineConfig({
  environment: {
    name: 'staging',
    /** The backend every live run targets. Preflight proves the effective origin before a key is sent. */
    composioBaseUrl: 'https://staging-backend.composio.dev',
    composioWebUrl: 'https://staging-dashboard.composio.dev',
    /** Project key: SDK entry points and REST. */
    projectKeyEnv: 'COMPOSIO_API_KEY',
    /** User key: the CLI accepts nothing else. Host cells are blocked while it is absent. */
    userKeyEnv: 'COMPOSIO_USER_API_KEY',
  },

  budget: {
    currency: 'USD',
    /** New cells with a model stop being scheduled once the batch has spent this much. */
    maxBatchCost: 60,
    /**
     * One live cycle is three jobs: the SDK batch, the host batch and the published examples,
     * each capped by `maxBatchCost` on its own. Their sum is the most a cycle can spend
     * (60 x 3 = 180), named once here so a fourth job or a raised per-job ceiling cannot creep
     * in unstated: the planner refuses a cycle whose estimate, or whose ceilings, pass it.
     */
    maxCycleCost: 180,
    /** One cell is cut off (and fails as over budget) past this. */
    maxCellCost: 6,
    /** Model calls allowed per user turn before the turn fails as not converging. */
    maxModelCallsPerTurn: 16,
    maxOutputTokensPerCall: 4096,
    /** Wall time for one cell, both user turns included. */
    cellWallTimeSeconds: 900,
    /**
     * The whole batch's wall clock: no cell starts past it, and the rows that never started say
     * the batch was cut short. The default is derived from the CI step timeouts; see
     * `DEFAULT_BATCH_WALL_TIME_SECONDS`.
     */
    batchWallTimeSeconds: DEFAULT_BATCH_WALL_TIME_SECONDS,
    /** One model request may wait this long before it counts as a provider timeout. */
    modelRequestTimeoutSeconds: 180,
    /** One SDK driver operation: a session request or a tool call against the backend. */
    toolCallTimeoutSeconds: 180,
    /** A preflight probe is one small tool call; a model that takes longer is reported as timed out. */
    probeTimeoutSeconds: 60,
    /** Infrastructure retries (429, 5xx, connection reset). A wrong answer is never retried. */
    infraRetries: 2,
    concurrency: 4,
    /** Trials per cell. Raise only after reading the cost estimate `first-task plan` prints. */
    trials: 1,
  },

  /**
   * The hand-entered prices below are read from the named source on `checkedOn`. The planner
   * and preflight refuse a table older than this, so an old price is a decision somebody
   * makes (`checkedOn` moves, or the threshold does) and never a silent drift in the estimate.
   */
  prices: { maxAgeDays: DEFAULT_MAX_PRICE_AGE_DAYS },

  /** No system prompt: the subject receives the user request and the session's tools, nothing else. */
  subject: { systemPrompt: null },

  /** Classifies the final answer's verdict. Calibrated in `test/judge-calibration.live.test.ts`. */
  judge: { model: 'sonnet-5.5', maxOutputTokens: 1024 },

  providers: {
    anthropic: {
      credentialEnv: 'ANTHROPIC_API_KEY',
      baseUrl: 'https://api.anthropic.com',
      wire: 'anthropic-messages',
    },
    openai: {
      credentialEnv: 'OPENAI_API_KEY',
      baseUrl: 'https://api.openai.com',
      // Function tools on the 6.2 family are rejected by /v1/chat/completions.
      wire: 'openai-responses',
    },
    gemini: {
      credentialEnv: 'GEMINI_API_KEY',
      baseUrl: 'https://generativelanguage.googleapis.com',
      wire: 'gemini-generate-content',
    },
    openrouter: {
      credentialEnv: 'OPENROUTER_API_KEY',
      baseUrl: 'https://openrouter.ai/api',
      wire: 'openai-chat-completions',
    },
  },

  /** Prices are USD per million tokens, read from the named source on `checkedOn`. */
  models: [
    {
      label: 'haiku-5.5',
      provider: 'anthropic',
      requestedId: 'haiku-5.5',
      catalogId: 'claude-haiku-5-5',
      price: {
        input: 0.1,
        output: 0.5,
        source: 'platform.claude.com pricing',
        checkedOn: '2026-12-03',
      },
    },
    {
      label: 'sonnet-5.5',
      provider: 'anthropic',
      requestedId: 'sonnet-5.5',
      catalogId: 'claude-sonnet-5-5',
      // HTTP 400 on 2026-12-03: 'tool_choice: type "tool" and "any" are not supported for this model.'
      forcedToolChoice: false,
      price: {
        input: 2,
        output: 10,
        source: 'platform.claude.com pricing',
        checkedOn: '2026-12-03',
      },
    },
    {
      label: 'opus-5.5',
      provider: 'anthropic',
      requestedId: 'opus-5.5',
      catalogId: 'claude-opus-5-5',
      price: {
        input: 4,
        output: 20,
        source: 'platform.claude.com pricing',
        checkedOn: '2026-12-03',
      },
    },
    {
      label: 'gpt-6.2-terra',
      provider: 'openai',
      requestedId: 'gpt-6.2-terra',
      // The catalog lists 6.2 Sol and 6.2 Astra; Terra exists only as 6.1 and 5.6. The suite's
      // owner chose 6.1 Terra to stand for the requested model (2026-12-04).
      catalogId: 'gpt-6.1-terra',
      standIn: true,
      price: {
        input: 1,
        output: 5,
        source: 'price aggregators citing developers.openai.com pricing',
        checkedOn: '2026-12-04',
      },
    },
    {
      label: 'gpt-6.2-sol',
      provider: 'openai',
      requestedId: 'gpt-6.2-sol',
      catalogId: 'gpt-6.2-sol',
      price: {
        input: 2,
        output: 10,
        source: 'developers.openai.com pricing',
        checkedOn: '2026-12-03',
      },
    },
    {
      label: 'gpt-6.2-astra',
      provider: 'openai',
      requestedId: 'gpt-6.2-astra',
      catalogId: 'gpt-6.2-astra',
      price: {
        input: 8,
        output: 40,
        source: 'developers.openai.com pricing',
        checkedOn: '2026-12-03',
      },
    },
    {
      label: 'gemini-4-neon',
      provider: 'gemini',
      requestedId: 'gemini-4-neon',
      catalogId: 'gemini-4-neon',
      price: {
        input: 3,
        output: 15,
        source: 'aistudio.google.com pricing',
        checkedOn: '2026-12-03',
      },
    },
    {
      label: 'gemini-4-argon',
      provider: 'gemini',
      requestedId: 'gemini-4-argon',
      // Argon is closed to new users and the API points to Carbon. The suite's owner chose
      // Carbon to stand for the requested model (2026-12-04).
      catalogId: 'gemini-4-carbon',
      standIn: true,
      price: {
        input: 4,
        output: 20,
        source: 'aistudio.google.com pricing',
        checkedOn: '2026-12-03',
      },
    },
    {
      label: 'deepseek-v4.1-flash',
      provider: 'openrouter',
      requestedId: 'deepseek-v4.1-flash',
      catalogId: 'deepseek/deepseek-v4.1-flash',
      // OpenRouter's headline price is the cheapest upstream; rows use the cost it reports per request.
      price: { input: 0.15, output: 0.6, source: 'openrouter usage.cost', checkedOn: '2026-12-03' },
    },
    {
      label: 'zai-glm-5.4',
      provider: 'openrouter',
      requestedId: 'zai-glm-5.4',
      catalogId: 'z-ai/glm-5.4',
      price: { input: 1.4, output: 4.4, source: 'openrouter catalog', checkedOn: '2026-12-03' },
    },
    {
      label: 'kimi-3.1',
      provider: 'openrouter',
      requestedId: 'kimi-3.1',
      // The catalog has moonshotai/kimi-k3.1-pro and no unqualified 3.1. The suite's owner
      // confirmed K3.1 Pro as the requested model (2026-12-04).
      catalogId: 'moonshotai/kimi-k3.1-pro',
      price: { input: 0.253, output: 8.8, source: 'openrouter catalog', checkedOn: '2026-12-04' },
    },
  ],

  /**
   * The three SDK entry points. `published` installs the named release into an isolated
   * directory; `checkout` runs this repository's source. Every row records which one ran.
   */
  sdkEntryPoints: [
    {
      id: 'typescript',
      artifact: {
        kind: 'published',
        registry: 'npm',
        package: '@composio/core',
        version: '0.33.0',
      },
    },
    {
      id: 'python-sync',
      artifact: { kind: 'published', registry: 'pypi', package: 'composio', version: '0.35.1' },
    },
    {
      id: 'python-async',
      // AsyncComposio is merged (#5529) and not yet on PyPI, so this entry point can only run from source.
      artifact: { kind: 'checkout', package: 'composio', path: 'python' },
    },
  ],

  /** Both Python entry points run on this interpreter, so sync and async differ only in the SDK. */
  sdkRuntime: { pythonVersion: '3.12' },

  /** The Composio CLI release a clean home installs through the published installer. */
  cli: {
    releaseTag: '@composio/cli@0.6.5',
    installer: 'https://composio.dev/install',
    /** The installer's documented opt-out, used for the paired no-plugin control. */
    pluginOptOutEnv: 'COMPOSIO_INSTALL_PLUGINS',
    /** The examples run an already installed binary: the override names one, else the installer's default location. */
    binary: { overrideEnv: 'FIRST_TASK_COMPOSIO_BINARY', homeRelativePath: '.composio/composio' },
  },

  /**
   * Real host subprocesses. Each model runs once per condition; `plugin` follows the published
   * setup verbatim and `no-plugin` uses the installer's opt-out. Hosts with no Composio plugin
   * have the single condition `default`.
   */
  hosts: [
    {
      id: 'claude',
      title: 'Claude Code',
      binary: 'claude',
      version: '2.1.335',
      credentialEnv: 'ANTHROPIC_API_KEY',
      models: ['haiku-5.5', 'sonnet-5.5', 'opus-5.5'],
      conditions: ['plugin', 'no-plugin'],
      plugin: { repository: 'ComposioHQ/composio-plugin-cc', id: 'composio@composio' },
    },
    {
      id: 'codex',
      title: 'Codex',
      binary: 'codex',
      version: '0.172.0',
      credentialEnv: 'OPENAI_API_KEY',
      models: ['gpt-6.2-terra', 'gpt-6.2-sol', 'gpt-6.2-astra'],
      conditions: ['plugin', 'no-plugin'],
      plugin: { repository: 'ComposioHQ/composio-plugin-openai', id: 'composio@composio' },
    },
    {
      id: 'agy',
      title: 'Antigravity CLI',
      binary: 'agy',
      // Antigravity updates itself in place, so the pin follows what the install reports.
      version: '1.5.24',
      credentialEnv: 'GEMINI_API_KEY',
      models: ['gemini-4-neon', 'gemini-4-argon'],
      conditions: ['default'],
      plugin: null,
    },
    {
      id: 'pi',
      title: 'Pi',
      binary: 'pi',
      version: '1.6.1',
      credentialEnv: 'OPENROUTER_API_KEY',
      models: ['deepseek-v4.1-flash', 'zai-glm-5.4', 'kimi-3.1'],
      conditions: ['default'],
      plugin: null,
    },
  ],

  /**
   * Which cases run where. The shared task covers every SDK entry point and every host
   * condition; held-out paraphrases and the findings diagnostics compare models on one entry
   * point; the seed lookups need no model and prove each entry point can execute at all.
   */
  matrix: [
    {
      name: 'shared-task',
      cases: ['migration-decision'],
      sdkEntryPoints: 'all',
      hosts: 'all',
      models: 'all',
      hostConditions: 'all',
      composioLogin: 'required',
    },
    {
      name: 'held-out-and-findings',
      cases: [
        'migration-decision-registrar-only',
        'migration-decision-paraphrase',
        'named-app-restricted-session',
        'named-app-search-disabled',
        'unnamed-capability-lei',
        'named-capability-lei',
        'impossible-request',
        'multi-step-read',
      ],
      sdkEntryPoints: ['typescript'],
      hosts: 'none',
      models: 'all',
      hostConditions: 'all',
      composioLogin: 'required',
    },
    {
      name: 'seed-diagnostics',
      cases: ['seed-hn-8863', 'seed-gleif-apple', 'seed-cloudflare-guide'],
      sdkEntryPoints: 'all',
      hosts: 'none',
      models: 'none',
      hostConditions: 'all',
      composioLogin: 'required',
    },
    {
      // The same three lookups with a model: every entry point must discover the tool, and the
      // answer must agree with the payload (the third seed's canonical URL comes from the model).
      name: 'seed-answers',
      cases: ['seed-hn-8863', 'seed-gleif-apple', 'seed-cloudflare-guide'],
      sdkEntryPoints: 'all',
      hosts: 'none',
      models: 'cheapest',
      hostConditions: 'all',
      composioLogin: 'required',
    },
    {
      // What a first-time user gets today: the published setup, no Composio login.
      name: 'first-run',
      cases: ['first-run-without-login'],
      sdkEntryPoints: 'none',
      hosts: 'all',
      models: 'cheapest-per-host',
      hostConditions: 'published-setup',
      composioLogin: 'absent',
      // An observation of today's first run: reported apart, and it never fails a batch.
      observation: true,
    },
    {
      // Ordinary requests for the common CLI operations, one case per operation, on every host
      // with its cheapest runnable model and in every condition. Each case also gets the
      // model-less control row that runs the same operation straight through the CLI.
      name: 'cli-operations',
      cases: [
        'cli-identity',
        'cli-intent-search',
        'cli-list-tools',
        'cli-inspect-tool',
        'cli-schema-lookup',
        'cli-execute-by-slug',
        'cli-json-into-pipe',
        'cli-run-inline',
        'cli-run-file',
        'cli-unknown-tool',
        'cli-bad-argument',
        'cli-dev-toolkit-lookup',
      ],
      sdkEntryPoints: 'none',
      hosts: 'all',
      models: 'cheapest-per-host',
      hostConditions: 'all',
      composioLogin: 'required',
      cliDirectControl: true,
    },
  ],

  userIdPrefix: 'first-task-',

  recording: {
    /** Bump when the fixture layout changes; older bundles then read as stale. */
    format: 1,
    fixturesDir: 'fixtures',
    /** A bundle older than this is reported stale even when every hash still matches. */
    maxAgeDays: 21,
    /**
     * The OS host bundles are recorded and replayed on. A host cell's PATH includes the system
     * directories, whose tools differ by OS (Ubuntu has `jq` in /usr/bin, macOS does not), and
     * agents and plugin hooks act on what they find there. A host bundle replayed on another OS
     * is blocked, not failed.
     */
    hostPlatform: 'darwin',
  },
});
