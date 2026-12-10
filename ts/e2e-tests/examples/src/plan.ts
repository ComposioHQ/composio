/**
 * Which published examples this suite executes, and what each must show. A plan names the
 * blocks by where they are published and a string they must contain; the bytes that run are
 * whatever the inventory extracts there, never a copy kept in this file.
 */
import type { Provider } from '../../first-task/src/config';

export interface BlockSelector {
  readonly path: string;
  readonly language: string;
  /** Must match exactly one block of `path` in `language`. */
  readonly contains: string;
}

/** What an executed example must show. Each kind is implemented once, in assertions.ts. */
export type Assertion =
  /** The captured tool response is this Hacker News user, as the public HN API also reports it. */
  | { readonly kind: 'hackernews-user-profile'; readonly username: string }
  /** The printed tool definition is the one the backend returned for this slug. */
  | { readonly kind: 'raw-tool-definition'; readonly slug: string; readonly toolkit: string }
  /** The model called this tool with these arguments and its answer agrees with the tool result. */
  | {
      readonly kind: 'llm-tool-agreement';
      readonly tool: string;
      readonly arguments: Readonly<Record<string, string>>;
    }
  /**
   * For an example that prints the tool result instead of asking the model to summarize it:
   * the model called this tool with these arguments, and the record printed is the one the
   * tool returned and the public Hacker News API also reports.
   */
  | {
      readonly kind: 'llm-tool-record';
      readonly tool: string;
      readonly arguments: Readonly<Record<string, string>>;
      readonly username: string;
    }
  /**
   * A session was created for the user the suite supplied, and the tools the SDK received
   * for it include these meta tools, each with a description and an input schema.
   */
  | { readonly kind: 'session-meta-tools'; readonly tools: ReadonlyArray<string> }
  /**
   * A Tool Router agent called a model tool, executed a tool through the backend, and printed
   * the non-empty answer its final successful model response returned.
   */
  | { readonly kind: 'llm-tool-router-answer' }
  /** Ran with no backend: exit 0, no request to the backend or a model provider, documented output printed. */
  | { readonly kind: 'offline-run' };

/** The request shape an example's model SDK speaks; one transcript reader exists per wire. */
export type ExampleWire = 'anthropic' | 'openai' | 'openai-chat' | 'gemini';

/**
 * How an LLM example meets the configured models. `provider-specific`: the code is written
 * against one provider's SDK and runs once as published and once per configured model of
 * that provider. `portable`: the code speaks OpenAI chat completions, which every configured
 * provider serves, and runs once per provider on that provider's cheapest resolved model.
 */
export type ModelPlan =
  | { readonly kind: 'provider-specific'; readonly provider: Provider; readonly wire: ExampleWire }
  | { readonly kind: 'portable'; readonly home: Provider; readonly wire: 'openai-chat' };

export interface RunPlan {
  readonly id: string;
  readonly title: string;
  readonly runtime: 'typescript' | 'python';
  /** Run in this order in one module, so a later block sees what an earlier one defined. */
  readonly blocks: ReadonlyArray<BlockSelector>;
  /**
   * Published packages the code imports besides the SDK under test. Unpinned on purpose:
   * a reader following the example installs the newest release, and the row records which.
   */
  readonly packages: ReadonlyArray<string>;
  /** The model SDK the example calls, and which configured models it is run on. */
  readonly model: ModelPlan | null;
  /**
   * Run the block's file from this pnpm workspace package in the checkout, with its real
   * relative imports and workspace dependencies. Omit for the published-package installer.
   */
  readonly source?: { readonly package: string };
  /**
   * `none`: the code names no user. `hard-coded-stateless`: the code passes a literal user ID
   * to direct execution of a no-auth tool, which stores nothing under that user.
   * `hard-coded-session`: the code creates a session for a literal user ID; the backend proxy
   * replaces that ID with one in the suite's namespace and the snippet bytes stay as published.
   */
  readonly userId:
    | { readonly kind: 'none' }
    | { readonly kind: 'hard-coded-stateless'; readonly value: string }
    | { readonly kind: 'hard-coded-session'; readonly value: string };
  readonly assertion: Assertion;
  /** The observable result, in words. */
  readonly expected: string;
}

const HN_PROFILE =
  'the tool response is successful and carries the Hacker News profile of pg; its karma and ' +
  'bio match what https://hacker-news.firebaseio.com/v0/user/pg.json reports';

const RAW_TOOL =
  'stdout is the JSON definition of HACKERNEWS_GET_LATEST_POSTS: same slug, toolkit ' +
  'hackernews, and the input parameters the backend returned for that slug';

const LLM_RECORD =
  'the model calls HACKERNEWS_GET_USER for pg, the tool response is successful, and the profile ' +
  'printed is the one the tool returned and https://hacker-news.firebaseio.com/v0/user/pg.json reports';

/** The meta tools a default session hands an agent, per docs/content/docs/how-composio-works.mdx. */
const META_TOOLS = ['COMPOSIO_SEARCH_TOOLS', 'COMPOSIO_MULTI_EXECUTE_TOOL'];

const SESSION =
  'a session is created for the supplied first-task- user and the tools returned for it include ' +
  `${META_TOOLS.join(' and ')}, each with a description and an input schema`;

const HN_USER = { tool: 'HACKERNEWS_GET_USER', arguments: { username: 'pg' } } as const;

const LLM_AGREEMENT =
  'the model calls HACKERNEWS_GET_USER for pg, the tool result it is shown is successful, and ' +
  'every figure in the final answer appears in that tool result';

const SOURCE_LLM_AGREEMENT =
  'the model calls HACKERNEWS_GET_USER_BY_USERNAME for pg, the tool result it is shown is ' +
  'successful, and every figure in the final answer appears in that tool result';

const TOOL_ROUTER_ANSWER =
  'the model calls at least one Tool Router tool, a tool execution reaches the backend and ' +
  'returns HTTP 2xx, and stdout contains the non-empty final model answer';

const SOURCE_HN_USER = {
  tool: 'HACKERNEWS_GET_USER_BY_USERNAME',
  arguments: { username: 'pg' },
} as const;

const OPENAI_SOURCE_MODEL = {
  kind: 'provider-specific',
  provider: 'openai',
  wire: 'openai-chat',
} as const;

export const RUN_PLANS: ReadonlyArray<RunPlan> = [
  {
    id: 'docs.unattended-authentication.typescript',
    title: 'Authenticate an unattended agent: verify a live tool call (TypeScript)',
    runtime: 'typescript',
    blocks: [
      {
        path: 'docs/content/docs/agent-setup/unattended-authentication.mdx',
        language: 'typescript',
        contains: '/api/v3.1/tools/execute/HACKERNEWS_GET_USER',
      },
    ],
    packages: [],
    model: null,
    userId: { kind: 'none' },
    assertion: { kind: 'hackernews-user-profile', username: 'pg' },
    expected: HN_PROFILE,
  },
  {
    id: 'docs.unattended-authentication.python',
    title: 'Authenticate an unattended agent: verify a live tool call (Python)',
    runtime: 'python',
    blocks: [
      {
        path: 'docs/content/docs/agent-setup/unattended-authentication.mdx',
        language: 'python',
        contains: '/api/v3.1/tools/execute/HACKERNEWS_GET_USER',
      },
    ],
    packages: [],
    model: null,
    userId: { kind: 'none' },
    assertion: { kind: 'hackernews-user-profile', username: 'pg' },
    expected: HN_PROFILE,
  },
  {
    id: 'docs.migration-guide.raw-tool.typescript',
    title: 'Migration guide: fetch a raw tool definition (TypeScript)',
    runtime: 'typescript',
    blocks: [
      {
        path: 'docs/content/docs/migration-guide/new-sdk.mdx',
        language: 'typescript',
        contains: "getRawComposioToolBySlug('HACKERNEWS_GET_LATEST_POSTS')",
      },
    ],
    packages: [],
    model: null,
    userId: { kind: 'none' },
    assertion: {
      kind: 'raw-tool-definition',
      slug: 'HACKERNEWS_GET_LATEST_POSTS',
      toolkit: 'hackernews',
    },
    expected: RAW_TOOL,
  },
  {
    id: 'docs.migration-guide.raw-tool.python',
    title: 'Migration guide: fetch a raw tool definition (Python)',
    runtime: 'python',
    blocks: [
      {
        path: 'docs/content/docs/migration-guide/new-sdk.mdx',
        language: 'python',
        contains: 'get_raw_composio_tool_by_slug("HACKERNEWS_GET_LATEST_POSTS")',
      },
    ],
    packages: [],
    model: null,
    userId: { kind: 'none' },
    assertion: {
      kind: 'raw-tool-definition',
      slug: 'HACKERNEWS_GET_LATEST_POSTS',
      toolkit: 'hackernews',
    },
    expected: RAW_TOOL,
  },
  {
    id: 'program.typescript.anthropic-index',
    title: 'ts/examples/anthropic: tool call and summary with the Anthropic provider',
    runtime: 'typescript',
    blocks: [
      {
        path: 'ts/examples/anthropic/src/index.ts',
        language: 'typescript',
        contains: 'HACKERNEWS_GET_USER',
      },
    ],
    packages: ['@composio/anthropic', '@anthropic-ai/sdk', 'dotenv'],
    model: { kind: 'provider-specific', provider: 'anthropic', wire: 'anthropic' },
    userId: { kind: 'hard-coded-stateless', value: 'default' },
    assertion: {
      kind: 'llm-tool-agreement',
      tool: 'HACKERNEWS_GET_USER',
      arguments: { username: 'pg' },
    },
    expected: LLM_AGREEMENT,
  },
  {
    id: 'program.typescript.openai-index',
    title: 'ts/examples/openai: direct tools from the workspace source',
    runtime: 'typescript',
    blocks: [
      {
        path: 'ts/examples/openai/src/index.ts',
        language: 'typescript',
        contains: 'runDirectHackerNewsAgent(process.env)',
      },
    ],
    packages: [],
    model: OPENAI_SOURCE_MODEL,
    source: { package: 'openai-example' },
    userId: { kind: 'hard-coded-stateless', value: 'example-user' },
    assertion: { kind: 'llm-tool-agreement', ...SOURCE_HN_USER },
    expected: SOURCE_LLM_AGREEMENT,
  },
  {
    id: 'program.typescript.openai-tool-router',
    title: 'ts/examples/openai: Tool Router from the workspace source',
    runtime: 'typescript',
    blocks: [
      {
        path: 'ts/examples/openai/src/tool-router.ts',
        language: 'typescript',
        contains: 'runToolRouterHackerNewsAgent(process.env)',
      },
    ],
    packages: [],
    model: OPENAI_SOURCE_MODEL,
    source: { package: 'openai-example' },
    userId: { kind: 'hard-coded-session', value: 'example-user' },
    assertion: { kind: 'llm-tool-router-answer' },
    expected: TOOL_ROUTER_ANSWER,
  },
  {
    id: 'program.typescript.mastra-index',
    title: 'ts/examples/mastra: direct tools from the workspace source',
    runtime: 'typescript',
    blocks: [
      {
        path: 'ts/examples/mastra/src/index.ts',
        language: 'typescript',
        contains: 'runDirectHackerNewsAgent(process.env)',
      },
    ],
    packages: [],
    model: OPENAI_SOURCE_MODEL,
    source: { package: 'mastra-example' },
    userId: { kind: 'hard-coded-stateless', value: 'default' },
    assertion: { kind: 'llm-tool-agreement', ...SOURCE_HN_USER },
    expected: SOURCE_LLM_AGREEMENT,
  },
  {
    id: 'program.typescript.mastra-tool-router',
    title: 'ts/examples/mastra: Tool Router from the workspace source',
    runtime: 'typescript',
    blocks: [
      {
        path: 'ts/examples/mastra/src/tool-router.ts',
        language: 'typescript',
        contains: 'runToolRouterHackerNewsAgent(process.env)',
      },
    ],
    packages: [],
    model: OPENAI_SOURCE_MODEL,
    source: { package: 'mastra-example' },
    userId: { kind: 'hard-coded-session', value: 'example-user' },
    assertion: { kind: 'llm-tool-router-answer' },
    expected: TOOL_ROUTER_ANSWER,
  },
  {
    id: 'program.python.openai-responses-demo',
    title: 'python/providers/openai: Responses API tool loop',
    runtime: 'python',
    blocks: [
      {
        path: 'python/providers/openai/openai_responses_demo.py',
        language: 'python',
        contains: 'HACKERNEWS_GET_USER',
      },
    ],
    packages: ['composio-openai', 'openai'],
    model: { kind: 'provider-specific', provider: 'openai', wire: 'openai' },
    userId: { kind: 'hard-coded-stateless', value: 'default' },
    assertion: {
      kind: 'llm-tool-agreement',
      tool: 'HACKERNEWS_GET_USER',
      arguments: { username: 'pg' },
    },
    expected: LLM_AGREEMENT,
  },
  {
    id: 'program.typescript.google-index',
    title: 'ts/examples/google: one Gemini function call, executed and printed',
    runtime: 'typescript',
    blocks: [
      {
        path: 'ts/examples/google/src/index.ts',
        language: 'typescript',
        contains: 'HACKERNEWS_GET_USER',
      },
    ],
    packages: ['@composio/google', '@google/genai', 'dotenv'],
    model: { kind: 'provider-specific', provider: 'gemini', wire: 'gemini' },
    userId: { kind: 'hard-coded-stateless', value: 'default' },
    assertion: { kind: 'llm-tool-record', ...HN_USER, username: 'pg' },
    expected: LLM_RECORD,
  },
  {
    id: 'program.typescript.openai-chat-completions',
    title: 'ts/examples/openai: chat completions tool call and answer, on every provider',
    runtime: 'typescript',
    blocks: [
      {
        path: 'ts/examples/openai/src/chat-completions.ts',
        language: 'typescript',
        contains: 'HACKERNEWS_GET_USER',
      },
    ],
    packages: ['openai', 'dotenv'],
    model: { kind: 'portable', home: 'openai', wire: 'openai-chat' },
    userId: { kind: 'hard-coded-stateless', value: 'default' },
    assertion: { kind: 'llm-tool-agreement', ...HN_USER },
    expected: LLM_AGREEMENT,
  },
  {
    id: 'readme.typescript.core-quickstart',
    title: '@composio/core README quickstart: create a session and fetch its tools',
    runtime: 'typescript',
    blocks: [
      {
        path: 'ts/packages/core/README.md',
        language: 'typescript',
        contains: '// Each session is scoped to one of your users',
      },
    ],
    packages: [],
    model: null,
    userId: { kind: 'hard-coded-session', value: 'user_123' },
    assertion: { kind: 'session-meta-tools', tools: META_TOOLS },
    expected: SESSION,
  },
  {
    id: 'readme.typescript.workspace-quickstart',
    title: 'ts/README.md quickstart: create a session and fetch its tools',
    runtime: 'typescript',
    blocks: [
      {
        path: 'ts/README.md',
        language: 'typescript',
        contains: "const session = await composio.create('user_123');",
      },
    ],
    packages: [],
    model: null,
    userId: { kind: 'hard-coded-session', value: 'user_123' },
    assertion: { kind: 'session-meta-tools', tools: META_TOOLS },
    expected: SESSION,
  },
  {
    id: 'readme.python.quickstart-sync',
    title: 'python/README.md quickstart (sync): create a session and fetch its tools',
    runtime: 'python',
    blocks: [
      {
        path: 'python/README.md',
        language: 'python',
        contains: 'tools = session.tools()  # OpenAI-format tool definitions by default',
      },
    ],
    packages: [],
    model: null,
    userId: { kind: 'hard-coded-session', value: 'user_123' },
    assertion: { kind: 'session-meta-tools', tools: META_TOOLS },
    expected: SESSION,
  },
  {
    id: 'readme.python.quickstart-async',
    title: 'python/README.md quickstart (async): create a session and fetch its tools',
    runtime: 'python',
    blocks: [
      {
        path: 'python/README.md',
        language: 'python',
        contains: 'tools = await session.tools()  # OpenAI-format tool definitions by default',
      },
    ],
    packages: [],
    model: null,
    userId: { kind: 'hard-coded-session', value: 'user_123' },
    assertion: { kind: 'session-meta-tools', tools: META_TOOLS },
    expected: SESSION,
  },
];

/** What the planner needs to know about one configured model. Built from the config in suite.ts. */
export interface PlannedModel {
  readonly label: string;
  readonly provider: Provider;
  /** The ID the provider's catalog advertises, or null while the label is unresolved. */
  readonly catalogId: string | null;
  readonly unresolved: {
    readonly reason: 'not-listed' | 'ambiguous';
    readonly note: string;
  } | null;
  /** Per million tokens. */
  readonly price: { readonly input: number; readonly output: number } | null;
}

export const AS_PUBLISHED = 'as-published';

/** One planned execution of an LLM example: the example, on one model. */
export interface ModelVariant {
  /** A config model label, or `as-published` for the model ID the code itself names. */
  readonly label: string;
  readonly provider: Provider;
  /** The catalog ID the proxy sends in place of the code's own; null runs the code's own. */
  readonly override: string | null;
  /** Set when the config has no catalog ID for the label: the row is planned and blocked. */
  readonly unavailable: {
    readonly reason: 'model-not-listed' | 'model-ambiguous';
    readonly detail: string;
  } | null;
  readonly price: { readonly input: number; readonly output: number } | null;
}

const variantOf = (model: PlannedModel): ModelVariant => ({
  label: model.label,
  provider: model.provider,
  override: model.catalogId,
  unavailable:
    model.catalogId !== null
      ? null
      : {
          reason: model.unresolved?.reason === 'ambiguous' ? 'model-ambiguous' : 'model-not-listed',
          detail: model.unresolved?.note ?? `the config holds no catalog ID for ${model.label}`,
        },
  price: model.price,
});

const cheapest = (models: ReadonlyArray<PlannedModel>): PlannedModel | undefined =>
  [...models]
    .filter(model => model.catalogId !== null && model.price !== null)
    .sort(
      (a, b) =>
        (a.price?.input ?? 0) +
        (a.price?.output ?? 0) -
        (b.price?.input ?? 0) -
        (b.price?.output ?? 0)
    )[0];

/**
 * Every execution a plan stands for. A plan with no model is one execution. A
 * provider-specific LLM example runs as published and then on each configured model of its
 * provider; a portable one runs as published and then on each provider. A model the config
 * could not resolve still yields its variant, so the row exists and says why it did not run.
 */
export const variantsOf = (
  plan: RunPlan,
  models: ReadonlyArray<PlannedModel>
): ReadonlyArray<ModelVariant | null> => {
  const spec = plan.model;

  if (spec === null) return [null];

  const published = (provider: Provider): ModelVariant => ({
    label: AS_PUBLISHED,
    provider,
    override: null,
    unavailable: null,
    price: null,
  });

  if (spec.kind === 'provider-specific') {
    return [
      published(spec.provider),
      ...models.flatMap(model => (model.provider === spec.provider ? [variantOf(model)] : [])),
    ];
  }

  const providers = [...new Set(models.map(model => model.provider))];

  return [
    published(spec.home),
    ...providers.flatMap(provider => {
      const offered = models.filter(model => model.provider === provider);
      const chosen = cheapest(offered) ?? offered[0];

      return chosen === undefined ? [] : [variantOf(chosen)];
    }),
  ];
};

/** `plan@label`: what `--only` takes to rerun one execution, and the artifact directory name. */
export const variantId = (plan: RunPlan, variant: ModelVariant | null): string =>
  variant === null ? plan.id : `${plan.id}@${variant.label}`;

/**
 * Examples this suite cannot execute, paired with the executed plan that does the same job.
 * The original keeps its own coverage status; this only records where the job is exercised.
 */
export const EQUIVALENTS: ReadonlyArray<BlockSelector & { readonly plan: string }> = [
  {
    path: 'docs/content/reference/authenticating-to-composio/index.mdx',
    language: 'typescript',
    contains: 'COMPOSIO_SCOPED_API_KEY',
    plan: 'docs.unattended-authentication.typescript',
  },
  {
    path: 'docs/content/reference/authenticating-to-composio/index.mdx',
    language: 'python',
    contains: 'COMPOSIO_SCOPED_API_KEY',
    plan: 'docs.unattended-authentication.python',
  },
  {
    path: 'docs/content/docs/agent-setup/unattended-authentication.mdx',
    language: 'bash',
    contains: '/api/v3.1/tools/execute/HACKERNEWS_GET_USER',
    plan: 'docs.unattended-authentication.typescript',
  },
  {
    path: 'python/providers/openai/openai_demo.py',
    language: 'python',
    contains: 'handle_tool_calls',
    plan: 'program.python.openai-responses-demo',
  },
  {
    path: 'python/providers/anthropic/anthropic_demo.py',
    language: 'python',
    contains: 'handle_tool_calls',
    plan: 'program.typescript.anthropic-index',
  },
  // Quickstarts whose request needs a connected account: the same tool loop runs here on a
  // tool that needs none.
  {
    path: 'README.md',
    language: 'typescript',
    contains: 'Summarize my emails from today',
    plan: 'program.typescript.openai-chat-completions',
  },
  {
    path: 'README.md',
    language: 'python',
    contains: 'Summarize my emails from today',
    plan: 'program.python.openai-responses-demo',
  },
  {
    path: 'python/README.md',
    language: 'python',
    contains: 'Summarize my emails from today',
    plan: 'program.python.openai-responses-demo',
  },
  {
    path: 'ts/packages/providers/anthropic/README.md',
    language: 'typescript',
    contains: 'handleToolCalls(session, response)',
    plan: 'program.typescript.anthropic-index',
  },
  {
    path: 'python/providers/anthropic/README.md',
    language: 'python',
    contains: 'handle_tool_calls(session=session, response=response)',
    plan: 'program.typescript.anthropic-index',
  },
  {
    path: 'ts/packages/providers/openai/README.md',
    language: 'typescript',
    contains: 'handleToolCalls(session, response.output',
    plan: 'program.python.openai-responses-demo',
  },
  {
    path: 'python/providers/openai/README.md',
    language: 'python',
    contains: 'handle_tool_calls(response=response, session=session',
    plan: 'program.python.openai-responses-demo',
  },
  {
    path: 'ts/packages/providers/google/README.md',
    language: 'typescript',
    contains: 'executeToolCall(session',
    plan: 'program.typescript.google-index',
  },
  {
    path: 'python/providers/gemini/README.md',
    language: 'python',
    contains: 'provider.handle_response(response, session=session',
    plan: 'program.typescript.google-index',
  },
  {
    path: 'python/providers/gemini/gemini_demo.py',
    language: 'python',
    contains: 'GeminiProvider',
    plan: 'program.typescript.google-index',
  },
];

export const selects = (
  selector: BlockSelector,
  block: { readonly path: string; readonly language: string; readonly code: string }
): boolean =>
  block.path === selector.path &&
  block.language === selector.language &&
  block.code.includes(selector.contains);
