import z from 'zod/v3';
import type { BaseComposioProvider } from '../provider/BaseProvider';
import { SessionMetaToolOptions } from './modifiers.types';
import { ConnectionRequest } from './connectionRequest.types';
import type { ComposioRequestOptions } from './requestOptions.types';
import type { ToolRouterSessionFilesMount } from '../models/ToolRouterSessionFileMount';
import { ConnectedAccountExperimentalSchema } from './connectedAccounts.types';
import type { ConnectedAccountExperimental } from './connectedAccounts.types';
import type {
  SessionConfigHistoryResponse,
  SessionCreateResponse,
  SessionExecuteMetaParams,
  SessionExecuteParams,
} from '@composio/client/resources/tool-router/session';
import type {
  LocalTool,
  LocalToolkit,
  InlineCustomToolsWirePayload,
  RegisteredLocalTool,
  RegisteredLocalToolkit,
} from './customTool.types';
import { PRELOAD_TOOLS_ALL } from '../lib/toolRouterConstants';
import { addSessionConfigConflictIssue } from '../lib/sessionConfigConflict';

export const SessionPreset = {
  DIRECT_TOOLS: 'direct_tools',
} as const;
export type SessionPreset = (typeof SessionPreset)[keyof typeof SessionPreset];

export const MCPServerTypeSchema = z.enum(['http', 'sse']);
export type MCPServerType = z.infer<typeof MCPServerTypeSchema>;

/**
 * Sandbox compute tier for the session sandbox.
 *
 * | Tier     | vCPU | RAM   |
 * | -------- | ---- | ----- |
 * | standard | 1    | 1 GB  |
 * | medium   | 2    | 2 GB  |
 * | large    | 4    | 4 GB  |
 * | xlarge   | 8    | 8 GB  |
 *
 * Defaults to `standard` server-side when omitted.
 */
export const SandboxSizeSchema = z.enum(['standard', 'medium', 'large', 'xlarge']);
export type SandboxSize = z.infer<typeof SandboxSizeSchema>;

export const ToolRouterSandboxConfigSchema = z.object({
  enable: z
    .boolean()
    .default(true)
    .describe(
      'Whether to enable the sandbox entirely. Defaults to true. When set to false, no code execution tools (COMPOSIO_REMOTE_WORKBENCH, COMPOSIO_REMOTE_BASH_TOOL) are available in the session.'
    ),
  enableProxyExecution: z
    .boolean()
    .optional()
    .describe('Whether to enable proxy execution in the session sandbox'),
  autoOffloadThreshold: z
    .number()
    .optional()
    .describe(
      'The auto offload threshold in characters for tool execution to move into the sandbox'
    ),
  sandboxSize: SandboxSizeSchema.optional().describe(
    'Sandbox compute tier. One of "standard" (1 vCPU / 1 GB), "medium" (2 vCPU / 2 GB), "large" (4 vCPU / 4 GB), or "xlarge" (8 vCPU / 8 GB). Defaults to "standard" server-side. Changing this on an existing session recreates the session sandbox on next access; the in-memory FS is lost, but /mnt/files/ persists.'
  ),
});
export type ToolRouterSandboxConfig = z.infer<typeof ToolRouterSandboxConfigSchema>;

// manage connections
export const ToolRouterConfigManageConnectionsSchema = z
  .object({
    enable: z
      .boolean()
      .default(true)
      .optional()
      .describe(
        'Whether to use tools to manage connections in the tool router session. Defaults to true, if set to false, you need to manage connections manually'
      ),
    callbackUrl: z
      .string()
      .optional()
      .describe('The callback uri to use in the tool router session'),
    waitForConnections: z
      .boolean()
      .optional()
      .describe(
        'Whether to wait for users to finish authenticating connections before proceeding to the next step. Defaults to false, if set to true, a wait for connections tool call will happen and finish when the connections are ready'
      ),
  })
  .strict();

// toolkits
export const ToolRouterToolkitsParamSchema = z
  .array(z.string())
  .describe('List of toolkits to enable in the tool router session');

export const ToolRouterToolkitsDisabledConfigSchema = z
  .object({
    disable: ToolRouterToolkitsParamSchema.describe(
      'List of toolkits to disable in the tool router session'
    ),
  })
  .strict();
export const ToolRouterToolkitsEnabledConfigSchema = z
  .object({
    enable: ToolRouterToolkitsParamSchema.describe(
      'List of toolkits to enable in the tool router session'
    ),
  })
  .strict();

/**
 * Toolkits whose tools need the user's approval before they run. A call that
 * needs approval doesn't run: `session.execute()` throws
 * `ComposioToolInputRequiredError` with the question to show the user.
 * @experimental
 */
const ToolRouterToolkitsRequireApprovalSchema = ToolRouterToolkitsParamSchema.describe(
  'Experimental. Toolkits whose tools need the user approval before they run'
);

/** Session toolkit policy: a list to enable, an enable/disable object, or only an approval list. */
const ToolRouterSessionToolkitsSchema = z.union([
  ToolRouterToolkitsParamSchema,
  ToolRouterToolkitsDisabledConfigSchema.extend({
    requireApproval: ToolRouterToolkitsRequireApprovalSchema.optional(),
  }).strict(),
  ToolRouterToolkitsEnabledConfigSchema.extend({
    requireApproval: ToolRouterToolkitsRequireApprovalSchema.optional(),
  }).strict(),
  z.object({ requireApproval: ToolRouterToolkitsRequireApprovalSchema }).strict(),
]);

/**
 * What happens to a call that needs the user's approval when the session's MCP
 * client can't ask the user.
 * @experimental
 */
const ToolRouterNoElicitationSupportFallbackSchema = z
  .enum(['deny', 'allow'])
  .describe(
    'Experimental. What happens to a call that needs approval when the MCP client cannot ask the user'
  );

/** Experimental Instant usage policy for a Session. */
export const ToolRouterInstantSchema = z.union([
  z.literal(false),
  z
    .object({
      toolkits: z
        .union([ToolRouterToolkitsEnabledConfigSchema, ToolRouterToolkitsDisabledConfigSchema])
        .optional(),
      tools: z
        .record(
          z.string(),
          z.union([
            z.object({ enable: z.array(z.string()) }).strict(),
            z.object({ disable: z.array(z.string()) }).strict(),
          ])
        )
        .optional(),
      /**
       * Return the actual Instant charge in Session tool responses. Controls
       * visibility only; on update, any policy object still re-enables Instant
       * usage on a Session set to `false`.
       */
      returnInstantCharge: z.boolean().optional(),
      /**
       * Experimental. Show each Instant tool's price in Session search
       * results, under `toolkitConnectionStatuses[].instantAccount.prices`.
       * Controls visibility only.
       */
      returnPricesInSearch: z.boolean().optional(),
    })
    .strict(),
]);
export type ToolRouterInstant = z.infer<typeof ToolRouterInstantSchema>;

export const ToolRouterManageConnectionsConfigSchema = z.object({
  enable: z
    .boolean()
    .optional()
    .describe(
      'Whether to use tools to manage connections in the tool router session. Defaults to true, if set to false, you need to manage connections manually'
    )
    .default(true),
  callbackUrl: z.string().optional().describe('The callback url to use in the tool router session'),
});

// Tags
export const ToolRouterTagsParamSchema = z
  .array(
    z.enum([
      'readOnlyHint',
      'createHint',
      'updateHint',
      'destructiveHint',
      'idempotentHint',
      'openWorldHint',
    ])
  )
  .describe('The tags to filter the tools by');
export const ToolRouterTagsEnableDisableSchema = z
  .object({
    enable: ToolRouterTagsParamSchema.optional().describe(
      'The tags to enable in the tool router session'
    ),
    disable: ToolRouterTagsParamSchema.optional().describe(
      'The tags to disable in the tool router session'
    ),
    /**
     * Tools with any of these tags need the user's approval before they run.
     * @experimental
     */
    requireApproval: ToolRouterTagsParamSchema.optional().describe(
      'Experimental. Tools with any of these tags need the user approval before they run'
    ),
  })
  .strict();
export const ToolRouterConfigTagsSchema = z
  .union([ToolRouterTagsParamSchema, ToolRouterTagsEnableDisableSchema])
  .describe('The tags to use in the tool router session');
export type ToolRouterConfigTags = z.infer<typeof ToolRouterConfigTagsSchema>;

/**
 *  Tools config - Configure tools per toolkit using toolkit slug as key
 * @example
 * ```typescript
 *  {
 *      gmail: {
 *          enable: ['gmail_search', 'gmail_send']
 *      },
 *      slack: {
 *          disable: ['slack_delete_message']
 *      }
 *  }
 * ```
 *
 * @example
 * ```typescript
 *  {
 *      gmail: ['gmail_search', 'gmail_send'],
 *      slack: { tags: ['readOnlyHint'] }
 *  }
 * ```
 */
export const ToolRouterToolsParamSchema = z
  .array(z.string())
  .describe('The tools to use in the tool router session');
export type ToolRouterToolsParam = z.infer<typeof ToolRouterToolsParamSchema>;

/**
 * Tools of the toolkit that need the user's approval before they run.
 * @experimental
 */
const ToolRouterToolsRequireApprovalSchema = ToolRouterToolsParamSchema.describe(
  'Experimental. Tools of this toolkit that need the user approval before they run'
);

export const ToolRouterConfigToolsSchema = z
  .union([
    ToolRouterToolsParamSchema,
    z
      .object({
        enable: ToolRouterToolsParamSchema.describe(
          'The tools to enable in the tool router session'
        ),
        requireApproval: ToolRouterToolsRequireApprovalSchema.optional(),
      })
      .strict(),
    z
      .object({
        disable: ToolRouterToolsParamSchema.describe(
          'The tools to disable in the tool router session'
        ),
        requireApproval: ToolRouterToolsRequireApprovalSchema.optional(),
      })
      .strict(),
    z
      .object({
        tags: ToolRouterConfigTagsSchema.describe(
          'The tags to filter the tools by, this will override the global tags'
        ),
        requireApproval: ToolRouterToolsRequireApprovalSchema.optional(),
      })
      .strict(),
    z.object({ requireApproval: ToolRouterToolsRequireApprovalSchema }).strict(),
  ])
  .superRefine((val, ctx) => {
    // If it's an object (not an array), allow at most one of enable, disable and tags
    if (typeof val === 'object' && !Array.isArray(val)) {
      const keys = Object.keys(val).filter(key => key !== 'requireApproval');

      if (keys.length > 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Only one of 'enable', 'disable', or 'tags' can be specified, but found: ${keys.join(', ')}`,
          path: keys,
        });
      }
    }
  });
export type ToolRouterConfigTools = z.infer<typeof ToolRouterConfigToolsSchema>;

/**
 * Proxy execute settings for a session. `enable: true` exposes the
 * `COMPOSIO_PROXY_EXECUTE` meta tool and `enable: false` also turns off the
 * sandbox `proxy_execute()` helper. Leaving the block out keeps the meta tool
 * off while `sandbox.enableProxyExecution` controls the helper.
 */
export const ToolRouterProxyExecuteConfigSchema = z
  .object({
    enable: z
      .boolean()
      .describe(
        'true exposes the COMPOSIO_PROXY_EXECUTE meta tool. false also turns off the sandbox proxy_execute() helper.'
      ),
  })
  .strict();
export type ToolRouterProxyExecuteConfig = z.infer<typeof ToolRouterProxyExecuteConfigSchema>;

/**
 * `proxyExecute` as accepted by `sessions.create()` and `session.update()`:
 * a boolean is shorthand for `{ enable: boolean }`.
 */
export const ToolRouterProxyExecuteSchema = z.union([
  z.boolean(),
  ToolRouterProxyExecuteConfigSchema,
]);
export type ToolRouterProxyExecute = z.infer<typeof ToolRouterProxyExecuteSchema>;

/** Which tool calls a hook runs on: `'all'`, or only calls to the listed toolkits (including their proxy calls). */
export const ToolRouterHookAppliesToSchema = z.union([
  z.literal('all'),
  z.object({ toolkits: z.array(z.string()).describe('Toolkit slugs') }).strict(),
]);
export type ToolRouterHookAppliesTo = z.infer<typeof ToolRouterHookAppliesToSchema>;

/** Blocks a call or result when it matches `condition`, a plain sentence describing what to block. */
export const ToolRouterHookConditionCheckHandlerSchema = z
  .object({
    type: z.literal('condition_check'),
    condition: z
      .string()
      .describe(
        'What to block, written as a plain sentence. For example: "Sending email to anyone outside example.org".'
      ),
    action: z.literal('block'),
  })
  .strict();
export type ToolRouterHookConditionCheckHandler = z.infer<
  typeof ToolRouterHookConditionCheckHandlerSchema
>;

/** A pre-defined check that blocks results with text that tries to give the agent instructions. */
export const ToolRouterHookPromptInjectionCheckHandlerSchema = z
  .object({
    type: z.literal('prompt_injection_check'),
    action: z.literal('block'),
  })
  .strict();
export type ToolRouterHookPromptInjectionCheckHandler = z.infer<
  typeof ToolRouterHookPromptInjectionCheckHandlerSchema
>;

/**
 * Sends the call to the project's session webhook URL and waits for your
 * endpoint's answer: let it run, block it, or change it. Read the request in
 * your endpoint with `composio.sessions.webhooks.parse()`.
 */
export const ToolRouterHookWebhookHandlerSchema = z
  .object({
    type: z.literal('webhook'),
    fallbackAction: z
      .enum(['block', 'continue'])
      .describe(
        "What happens to the call when your endpoint times out, can't be reached, or sends an answer that can't be read."
      ),
    timeoutMs: z
      .number()
      .int()
      .optional()
      .describe('How long to wait for your endpoint to answer, in milliseconds. Defaults to 3000.'),
  })
  .strict();
export type ToolRouterHookWebhookHandler = z.infer<typeof ToolRouterHookWebhookHandlerSchema>;

const toolRouterHookIdentityFields = {
  id: z.string().describe('Unique within the session. Shows up in results and logs.'),
  name: z
    .string()
    .optional()
    .describe('A readable name. The agent sees it when this hook blocks a call.'),
  appliesTo: ToolRouterHookAppliesToSchema,
};

/**
 * A hook on a session's tool calls. A `before_execute` hook can block a call
 * before it runs; an `after_execute` hook can block its result before the
 * agent sees it. A hook with a `webhook` handler can also change the call or
 * its result.
 */
export const ToolRouterHookSchema = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('before_execute'),
      ...toolRouterHookIdentityFields,
      handler: z.discriminatedUnion('type', [
        ToolRouterHookConditionCheckHandlerSchema,
        ToolRouterHookWebhookHandlerSchema,
      ]),
    })
    .strict(),
  z
    .object({
      type: z.literal('after_execute'),
      ...toolRouterHookIdentityFields,
      handler: z.discriminatedUnion('type', [
        ToolRouterHookConditionCheckHandlerSchema,
        ToolRouterHookPromptInjectionCheckHandlerSchema,
        ToolRouterHookWebhookHandlerSchema,
      ]),
    })
    .strict(),
]);
export type ToolRouterHook = z.infer<typeof ToolRouterHookSchema>;

const ToolRouterCreateSessionConfigBaseSchema = z
  .object({
    sessionPreset: z
      .literal(SessionPreset.DIRECT_TOOLS)
      .optional()
      .describe(
        'Shortcut to expose every tool allowed by the session filters directly in session.tools() and the MCP tool list. This disables meta tools by default (search, multi-execute, manage-connections, and workbench). Use when all tools are known upfront and helper/meta tools are not needed. Without this preset, ToolRouter uses its default configuration with meta tools enabled.'
      ),

    mcp: z
      .boolean()
      .optional()
      .describe(
        'When true, the returned session surfaces its hosted MCP endpoint (`session.mcp.url` / `session.mcp.headers`) in the type, and an MCP URL that is not on the API base URL origin throws `ComposioMCPDestinationError` instead of leaving `session.mcp.headers` empty with a warning. The endpoint exists on every session at runtime regardless of this flag, but is only typed when `mcp: true` is passed. Default native tools (`session.tools()`) are unaffected. See https://docs.composio.dev/docs/sessions-via-mcp'
      ),

    tools: z
      .record(z.string(), z.union([ToolRouterToolsParamSchema, ToolRouterConfigToolsSchema]))
      .optional()
      .describe('The tools to use in the tool router session'),

    tags: ToolRouterConfigTagsSchema.optional().describe('Global tags to filter the tools by'),

    toolkits: ToolRouterSessionToolkitsSchema.optional().describe(
      'The toolkits to use in the tool router session'
    ),

    instant: ToolRouterInstantSchema.optional().describe(
      'Experimental Instant usage policy. Omission permits eligible tools when the project allows Instant usage; false disables it for this Session.'
    ),

    authConfigs: z
      .record(z.string(), z.string())
      .describe(
        'The auth configs to use in the tool router session. The key is the toolkit slug, the value is the auth config id.'
      )
      .default({}),
    connectedAccounts: z
      .record(z.string(), z.union([z.string(), z.array(z.string())]))
      .describe(
        'The connected accounts to use in the tool router session. The key is the toolkit slug, the value is a connected account id or an array of ids. Only one account per toolkit is allowed when multi-account mode is disabled.'
      )
      .default({}),
    manageConnections: z
      .union([z.boolean(), ToolRouterConfigManageConnectionsSchema])
      .optional()
      .default(true)
      .describe(
        'The config for the manage connections in the tool router session. Defaults to true, if set to false, you need to manage connections manually. If set to an object, you can configure the manage connections settings.'
      ),
    sandbox: ToolRouterSandboxConfigSchema.optional().describe(
      'The sandbox config for this session. Prefer this over workbench.'
    ),
    workbench: ToolRouterSandboxConfigSchema.optional().describe(
      'Deprecated alias for sandbox. Accepted for backwards compatibility.'
    ),
    multiAccount: z
      .object({
        enable: z
          .boolean()
          .default(false)
          .describe('When true, enables multi-account mode for this session. Defaults to false.'),
        maxAccountsPerToolkit: z
          .number()
          .int()
          .min(2)
          .max(10)
          .optional()
          .describe(
            'Maximum number of connected accounts allowed per toolkit. Defaults to 5 when multi-account is enabled.'
          ),
        requireExplicitSelection: z
          .boolean()
          .optional()
          .describe(
            'When true, require explicit account selection when multiple accounts are connected. When false (default), use the first/default account.'
          ),
      })
      .optional()
      .describe('Multi-account configuration for this session'),

    proxyExecute: ToolRouterProxyExecuteSchema.optional().describe(
      'Proxy execute configuration for this session; a boolean is shorthand for `{ enable }`. Rejected by the API when enable is false and sandbox.enableProxyExecution is true.'
    ),

    hooks: z
      .array(ToolRouterHookSchema)
      .optional()
      .describe(
        "Hooks that run on this session's tool calls. A hook can block a call before it runs, or block its result before the agent sees it."
      ),

    preload: z
      .object({
        tools: z
          .union([z.array(z.string()), z.literal(PRELOAD_TOOLS_ALL)])
          .optional()
          .describe(
            'Tool slugs to preload into session.tools() and the MCP tool list, or "all" to preload every app tool allowed by the session filters. "all" requires a positive filter such as toolkits, tools, or tags; the backend validates and caps the final tool set.'
          ),
      })
      .strict()
      .optional()
      .describe('Preload configuration for tools that should be exposed without search.'),

    experimental: z
      .object({
        assistivePrompt: z
          .object({
            userTimezone: z
              .string()
              .optional()
              .describe(
                'IANA timezone identifier (e.g., "America/New_York", "Europe/London") for timezone-aware assistive prompts'
              ),
          })
          .optional()
          .describe('Configuration for assistive prompt generation'),
        localTools: z
          .array(z.custom<LocalTool>())
          .optional()
          .describe(
            'Local tools to include in this session. They run in your process. Created via experimental_createTool() from @composio/core.'
          ),
        localToolkits: z
          .array(z.custom<LocalToolkit>())
          .optional()
          .describe(
            'Toolkits of local tools to include in this session. Created via experimental_createToolkit() from @composio/core.'
          ),
        /** @deprecated Use `localTools` instead. */
        customTools: z
          .array(z.custom<LocalTool>())
          .optional()
          .describe('Deprecated alias for localTools. Accepted for backwards compatibility.'),
        /** @deprecated Use `localToolkits` instead. */
        customToolkits: z
          .array(z.custom<LocalToolkit>())
          .optional()
          .describe('Deprecated alias for localToolkits. Accepted for backwards compatibility.'),
        sessionConfigId: z
          .string()
          .min(1)
          .optional()
          .describe(
            'ID of a saved Session config (`sc_…`) to apply when the session is created. Cannot be combined with toolkits, tools, tags, localTools or localToolkits.'
          ),
        /**
         * What happens to a call that needs the user's approval when the
         * session's MCP client can't ask the user: `deny` (the default) or
         * `allow`.
         * @experimental
         */
        noElicitationSupportFallback: ToolRouterNoElicitationSupportFallbackSchema.optional(),
      })
      .optional()
      .describe('Experimental features configuration - not stable, may be modified or removed'),
  })
  .partial()
  .superRefine((config, ctx) => {
    // "Provided" means `!== undefined`, so empty arrays conflict too.
    if (config.experimental?.sessionConfigId !== undefined) {
      addSessionConfigConflictIssue(
        ctx,
        [
          config.toolkits !== undefined && 'toolkits',
          config.tools !== undefined && 'tools',
          config.tags !== undefined && 'tags',
          config.hooks !== undefined && 'hooks',
          config.experimental.localTools !== undefined && 'experimental.localTools',
          config.experimental.localToolkits !== undefined && 'experimental.localToolkits',
          config.experimental.customTools !== undefined && 'experimental.customTools',
          config.experimental.customToolkits !== undefined && 'experimental.customToolkits',
        ].filter((field): field is string => field !== false)
      );
    }

    if (config.sandbox !== undefined && config.workbench !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          'Pass either sandbox or workbench, not both. workbench is a backwards-compatible alias for sandbox.',
        path: ['sandbox'],
      });
    }
  })
  .describe('The config for the tool router session');

const applyDirectToolsPresetDefaults = (value: unknown): unknown => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return value;
  }

  const config = value as Record<string, unknown>;

  if (config.sessionPreset !== SessionPreset.DIRECT_TOOLS) {
    return value;
  }

  const hasSandboxConfig = config.sandbox !== undefined || config.workbench !== undefined;

  return {
    ...config,
    manageConnections: config.manageConnections === undefined ? false : config.manageConnections,
    ...(hasSandboxConfig ? {} : { sandbox: { enable: false } }),
    preload: config.preload === undefined ? { tools: PRELOAD_TOOLS_ALL } : config.preload,
  };
};

export const ToolRouterCreateSessionConfigSchema = z
  .preprocess(applyDirectToolsPresetDefaults, ToolRouterCreateSessionConfigBaseSchema)
  .describe('The config for the tool router session');
/**
 * The config for the tool router session.
 *
 * @param {SessionPreset} [sessionPreset] - Shortcut that exposes every tool allowed by the session filters directly in session.tools() and the MCP tool list. Disables search, multi-execute, manage-connections, and sandbox by default; explicit overrides for supported fields still win. Without this preset, ToolRouter uses the default configuration with meta tools enabled.
 * @param {ToolRouterToolkitsParamSchema | ToolRouterToolkitsDisabledConfigSchema | ToolRouterToolkitsEnabledConfigSchema} toolkits - The toolkits to use in the tool router session
 * @param {Record<string, ToolRouterToolsParam | ToolRouterConfigTools>} tools - The tools to configure per toolkit (key is toolkit slug)
 * @param {Array<'readOnlyHint' | 'createHint' | 'updateHint' | 'destructiveHint'>} tags - Global tags to filter tools by the type of action they take
 * @param {Record<string, string>} authConfigs - The auth configs to use in the tool router session
 * @param {Record<string, string | string[]>} connectedAccounts - The connected accounts to use in the tool router session. A single string is coerced to a single-element array before being sent to the backend.
 * @param {ToolRouterInstant} [instant] - Experimental Instant usage policy. The project must allow Instant usage.
 * @param {ToolRouterConfigManageConnectionsSchema | boolean} manageConnections - The config for the manage connections in the tool router session. Defaults to true, if set to false, you need to manage connections manually. If set to an object, you can configure the manage connections settings.
 * @param {boolean} [manageConnections.enable] - Whether to use tools to manage connections in the tool router session @default true
 * @param {string} [manageConnections.callbackUrl] - The callback url to use in the tool router session
 * @param {object} sandbox - Sandbox configuration for code execution. Preferred over workbench.
 * @param {boolean} [sandbox.enable] - Whether to enable the sandbox entirely. Defaults to true. When false, no code execution tools are available.
 * @param {boolean} [sandbox.enableProxyExecution] - Whether to enable proxy execution
 * @param {number} [sandbox.autoOffloadThreshold] - Auto offload threshold in characters for moving execution to the sandbox
 * @param {SandboxSize} [sandbox.sandboxSize] - Sandbox compute tier: 'standard' (1 vCPU/1 GB, default), 'medium' (2 vCPU/2 GB), 'large' (4 vCPU/4 GB), or 'xlarge' (8 vCPU/8 GB)
 * @param {object} workbench - Deprecated alias for sandbox. Accepted for backwards compatibility.
 * @param {object} [multiAccount] - Multi-account configuration for this session
 * @param {boolean} [multiAccount.enable] - When true, enables multi-account mode. Falls back to org/project-level config when not set.
 * @param {number} [multiAccount.maxAccountsPerToolkit] - Max connected accounts per toolkit (2-10, default 5)
 * @param {boolean} [multiAccount.requireExplicitSelection] - When true, require explicit account selection when multiple accounts are connected
 * @param {boolean | object} [proxyExecute] - Proxy execute configuration for this session. A boolean is shorthand for `{ enable }`.
 * @param {boolean} proxyExecute.enable - `true` exposes the `COMPOSIO_PROXY_EXECUTE` meta tool. `false` also turns off the sandbox `proxy_execute()` helper.
 * @param {ToolRouterHook[]} [hooks] - Hooks that run on this session's tool calls. A `before_execute` hook can block a call before it runs; an `after_execute` hook can block its result before the agent sees it. Cannot be combined with `experimental.sessionConfigId`.
 * @param {object} [preload] - Tools to preload into session.tools() and the MCP tool list
 * @param {string[] | 'all'} [preload.tools] - Tool slugs to preload, or "all" to preload every app tool allowed by the session filters. "all" requires a positive filter such as toolkits, tools, or tags; the backend validates and caps the final tool set.
 * @param {object} [experimental] - Experimental features configuration. Not stable; may change or be removed.
 * @param {LocalTool[]} [experimental.localTools] - Local tools to include in this session, created with `experimental_createTool()`. They run in your process.
 * @param {LocalToolkit[]} [experimental.localToolkits] - Toolkits of local tools to include in this session, created with `experimental_createToolkit()`.
 * @param {LocalTool[]} [experimental.customTools] - Deprecated alias for `experimental.localTools`.
 * @param {LocalToolkit[]} [experimental.customToolkits] - Deprecated alias for `experimental.localToolkits`.
 * @param {string} [experimental.sessionConfigId] - ID of a saved Session config (`sc_…`) to apply at creation; see `composio.sessionConfigs`. Cannot be combined with `toolkits`, `tools`, `tags`, `hooks`, `experimental.localTools` or `experimental.localToolkits` (or their deprecated aliases `experimental.customTools` / `experimental.customToolkits`). Per-session fields such as `authConfigs`, `connectedAccounts`, `manageConnections`, `sandbox`, `multiAccount` and `preload` stay allowed.
 */
export type ToolRouterCreateSessionConfig =
  InlineAccessCreateSessionConfig | SavedConfigCreateSessionConfig;

type ParsedCreateSessionConfig = z.infer<typeof ToolRouterCreateSessionConfigSchema>;
type ParsedCreateSessionExperimental = NonNullable<ParsedCreateSessionConfig['experimental']>;

/** Create input that sets access inline and applies no saved Session config. */
type InlineAccessCreateSessionConfig = Omit<ParsedCreateSessionConfig, 'experimental'> & {
  experimental?: Omit<ParsedCreateSessionExperimental, 'sessionConfigId'> & {
    sessionConfigId?: never;
  };
};

/** Create input that takes its access policy from a saved Session config. */
type SavedConfigCreateSessionConfig = Omit<
  ParsedCreateSessionConfig,
  'toolkits' | 'tools' | 'tags' | 'hooks' | 'experimental'
> & {
  toolkits?: never;
  tools?: never;
  tags?: never;
  hooks?: never;
  experimental: Omit<
    ParsedCreateSessionExperimental,
    'sessionConfigId' | 'localTools' | 'localToolkits' | 'customTools' | 'customToolkits'
  > & {
    sessionConfigId: string;
    localTools?: never;
    localToolkits?: never;
    customTools?: never;
    customToolkits?: never;
  };
};

export const ToolkitConnectionStateSchema = z
  .object({
    slug: z.string().describe('The slug of a toolkit'),
    name: z.string().describe('The name of a toolkit'),
    logo: z.string().optional().describe('The logo of a toolkit'),
    isNoAuth: z.boolean().default(false).describe('Whether the toolkit is no auth or not'),
    connection: z
      .object({
        isActive: z.boolean().describe('Whether the connection is active or not'),
        authConfig: z
          .object({
            id: z.string().describe('The id of the auth config'),
            mode: z.string().describe('The auth scheme used by the auth config'),
            isComposioManaged: z
              .boolean()
              .describe('Whether the auth config is managed by Composio'),
          })
          .nullish()
          .describe('The auth config of a toolkit'),
        connectedAccount: z
          .object({
            id: z.string().describe('The id of the connected account'),
            status: z.string().describe('The status of the connected account'),
          })
          .optional()
          .describe('The connected account of a toolkit'),
      })
      .optional()
      .describe('The connection of a toolkit'),
  })
  .describe('The connection state of a toolkit');

export const ToolkitConnectionsDetailsSchema = z.object({
  items: z.array(ToolkitConnectionStateSchema),
  cursor: z.string().optional(),
  totalPages: z.number(),
});
export type ToolkitConnectionsDetails = z.infer<typeof ToolkitConnectionsDetailsSchema>;

export type ToolkitConnectionState = z.infer<typeof ToolkitConnectionStateSchema>;

export const ToolRouterMCPServerConfigSchema = z.object({
  type: MCPServerTypeSchema,
  url: z.string(),
  headers: z.record(z.string(), z.string()).optional(),
});
export type ToolRouterMCPServerConfig = z.infer<typeof ToolRouterMCPServerConfigSchema>;

export type ToolRouterToolsFn<
  TToolCollection,
  TTool,
  TProvider extends BaseComposioProvider<TToolCollection, TTool, unknown>,
> = (modifiers?: SessionMetaToolOptions) => Promise<ReturnType<TProvider['wrapTools']>>;

export type ToolRouterAuthorizeFn = (
  toolkit: string,
  options?: { callbackUrl?: string; alias?: string; experimental?: ConnectedAccountExperimental }
) => Promise<ConnectionRequest>;

export const ToolRouterToolkitsOptionsSchema = z.object({
  toolkits: z.array(z.string()).optional(),
  cursor: z.string().optional(),
  limit: z.number().optional(),
  isConnected: z.boolean().optional(),
  search: z.string().optional(),
});
export type ToolRouterToolkitsOptions = z.infer<typeof ToolRouterToolkitsOptionsSchema>;

export type ToolRouterToolkitsFn = (
  options?: ToolRouterToolkitsOptions
) => Promise<ToolkitConnectionsDetails>;

// --- Session search response schemas (camelCase) ---

const ToolRouterSessionSearchResultReferenceWorkbenchSnippetSchema = z.object({
  code: z.string(),
  description: z.string(),
});

const ToolRouterSessionSearchResultSchema = z.object({
  index: z.number(),
  useCase: z.string(),
  primaryToolSlugs: z.array(z.string()),
  relatedToolSlugs: z.array(z.string()),
  toolkits: z.array(z.string()),
  difficulty: z.string().optional(),
  error: z.string().nullable().optional(),
  executionGuidance: z.string().optional(),
  knownPitfalls: z.array(z.string()).optional(),
  memory: z.record(z.string(), z.array(z.string())).optional(),
  planId: z.string().optional(),
  recommendedPlanSteps: z.array(z.string()).optional(),
  referenceWorkbenchSnippets: z
    .array(ToolRouterSessionSearchResultReferenceWorkbenchSnippetSchema)
    .optional(),
});

const ToolRouterSessionSearchSessionSchema = z.object({
  id: z.string(),
  generateId: z.boolean(),
  instructions: z.string(),
});

const ToolRouterSessionSearchTimeInfoSchema = z.object({
  currentTimeUtc: z.string(),
  currentTimeUtcEpochSeconds: z.number(),
  message: z.string(),
});

const ToolRouterSessionSearchToolSchemasSchemaRefSchema = z.object({
  args: z.object({ toolSlugs: z.array(z.string()) }),
  message: z.string().optional(),
  tool: z.literal('COMPOSIO_GET_TOOL_SCHEMAS'),
});

const ToolRouterSessionSearchToolSchemaSchema = z.object({
  toolSlug: z.string(),
  toolkit: z.string(),
  description: z.string().optional(),
  hasFullSchema: z.boolean().optional(),
  inputSchema: z.record(z.string(), z.unknown()).optional(),
  outputSchema: z.record(z.string(), z.unknown()).optional(),
  schemaRef: ToolRouterSessionSearchToolSchemasSchemaRefSchema.optional(),
});

const ToolRouterSessionSearchToolkitConnectionStatusSchema = z.object({
  toolkit: z.string(),
  description: z.string(),
  hasActiveConnection: z.boolean(),
  statusMessage: z.string(),
  connectionDetails: z.record(z.string(), z.unknown()).optional(),
  currentUserInfo: z.record(z.string(), z.unknown()).optional(),
  /** Present when the toolkit runs on a Composio Instant account; only these tools run on it. */
  instantAccount: z
    .object({
      allowedToolSlugs: z.array(z.string()),
      /**
       * Price of each tool, keyed by tool slug. Present only when the Session
       * sets `instant.returnPricesInSearch`.
       */
      prices: z
        .record(
          z.string(),
          z.object({
            description: z.string().optional(),
            discount: z.string().nullable().optional(),
          })
        )
        .optional(),
    })
    .optional(),
});

export const ToolRouterSessionSearchResponseSchema = z.object({
  success: z.boolean(),
  error: z.string().nullable(),
  results: z.array(ToolRouterSessionSearchResultSchema),
  toolSchemas: z.record(z.string(), ToolRouterSessionSearchToolSchemaSchema),
  toolkitConnectionStatuses: z.array(ToolRouterSessionSearchToolkitConnectionStatusSchema),
  nextStepsGuidance: z.array(z.string()),
  session: ToolRouterSessionSearchSessionSchema,
  timeInfo: ToolRouterSessionSearchTimeInfoSchema,
});
export type ToolRouterSessionSearchResponse = z.infer<typeof ToolRouterSessionSearchResponseSchema>;

// --- Session hook results (camelCase) ---

/**
 * What one session hook decided about a call. `unavailable` means the hook
 * could not be evaluated (for example it timed out), and `detail` says why
 * when the API gives a reason. An unavailable hook does not block the call,
 * unless it has a `webhook` handler with `fallbackAction: 'block'`.
 */
export const ToolRouterHookResultSchema = z.discriminatedUnion('status', [
  z.object({
    id: z.string().describe('The hook id'),
    status: z.literal('evaluated'),
    outcome: z.enum(['continue', 'block']).describe('What the hook decided'),
  }),
  z.object({
    id: z.string().describe('The hook id'),
    status: z.literal('unavailable'),
    detail: z.string().optional().describe('Why the hook could not be evaluated'),
  }),
]);
export type ToolRouterHookResult = z.infer<typeof ToolRouterHookResultSchema>;

/**
 * Why a session hook blocked a call. `request_blocked`: a `before_execute` hook
 * blocked it and the tool did not run. `response_blocked`: the tool ran and an
 * `after_execute` hook blocked its result.
 */
export const ToolRouterBlockReasonSchema = z.object({
  type: z.enum(['request_blocked', 'response_blocked']),
  hookId: z.string(),
});
export type ToolRouterBlockReason = z.infer<typeof ToolRouterBlockReasonSchema>;

// --- Session execute response schema (camelCase) ---

export const ToolRouterSessionExecuteResponseSchema = z.object({
  data: z.record(z.string(), z.unknown()),
  error: z.string().nullable(),
  logId: z.string(),
  /**
   * Whether the tool ran and succeeded (`completed`), ran and failed
   * (`failed`), or was blocked by a session hook (`blocked`). A failed
   * execution can carry a `null` or empty `error`, so read this rather than
   * `error` to tell them apart. A blocked call has empty `data` and the
   * agent-facing message in `error`.
   */
  resultType: z.enum(['completed', 'failed', 'blocked']),
  /** Actual Instant usage charge when the Session opts into returning it. */
  instantCharge: z.unknown().optional(),
  /** Set when `resultType` is `blocked`: which hook blocked the call, and at which stage. */
  blockReason: ToolRouterBlockReasonSchema.optional(),
  /** Every session hook that applied to this call. Absent when none applied. */
  hookResults: z.array(ToolRouterHookResultSchema).optional(),
});
export type ToolRouterSessionExecuteResponse = z.infer<
  typeof ToolRouterSessionExecuteResponseSchema
>;

// --- Session proxy execute response (matches ToolProxyResponse from client) ---

/** A proxied request that was sent. */
export interface ToolRouterSessionProxyExecuteCompleted {
  resultType: 'completed';
  /** The HTTP status code returned from the proxied API */
  status: number;
  /** The response data from the proxied API */
  data?: unknown;
  /** HTTP headers from the proxied API */
  headers?: Record<string, string>;
  /** Binary response data (present when response is a file) */
  binaryData?: {
    contentType: string;
    size: number;
    url: string;
    expiresAt?: string;
  };
  /** Every session hook that applied to this request. Absent when none applied. */
  hookResults?: ToolRouterHookResult[];
}

/** A proxied request that a session hook blocked. */
export interface ToolRouterSessionProxyExecuteBlocked {
  resultType: 'blocked';
  /** Which hook blocked the request, and at which stage. */
  blockReason: ToolRouterBlockReason;
  /** A message for the agent. It names the hook when the hook has a `name`. */
  message: string;
  /** Every session hook that applied to this request. */
  hookResults?: ToolRouterHookResult[];
}

/**
 * Result of `session.proxyExecute()`. Check `resultType` before reading
 * `status`: a request a session hook blocked has no HTTP response.
 */
export type ToolRouterSessionProxyExecuteResponse =
  ToolRouterSessionProxyExecuteCompleted | ToolRouterSessionProxyExecuteBlocked;

/**
 * Experimental features on a tool router session.
 * Contains features that may be modified or removed in future versions.
 */
export interface SessionExperimental {
  /**
   * The assistive system prompt to inject into your agent for optimal tool router usage.
   * Only returned on session creation, not on GET.
   */
  assistivePrompt?: string;
  /**
   * File mount operations (list, upload, download, delete) for the session's virtual filesystem.
   */
  files: ToolRouterSessionFilesMount;
  /**
   * The last saved Session config applied to this session, set from the
   * create, `use()` and `update()` responses. Later inline access updates
   * keep it. It reflects the last response this object saw: an update from
   * another process leaves it stale until `sessions.use()`.
   * @experimental
   */
  sourceSessionConfig?: { id: string };
}

export type ToolRouterSessionSearchFn = (params: {
  query: string;
  toolkits?: string[];
}) => Promise<ToolRouterSessionSearchResponse>;

export type ToolRouterSessionExecuteFn = (
  toolSlug: string,
  arguments_?: Record<string, unknown>,
  options?: ToolRouterSessionExecuteOptions
) => Promise<ToolRouterSessionExecuteResponse>;

export interface ToolRouterSessionExecuteOptions {
  /**
   * Account identifier for direct app tool execution. In multi-account sessions,
   * an account ID or alias picks one of the user's connected accounts. Use
   * `instant_account` in any session to explicitly select the Composio Instant
   * account, even when the user has connected the toolkit themselves; the call
   * fails rather than falling back to another account.
   * Meta/helper tools either ignore this top-level field or define
   * their own account-selection fields, for example
   * COMPOSIO_MULTI_EXECUTE_TOOL.tools[].account.
   */
  account?: string;
  /**
   * The user's answers to the questions of a `ComposioToolInputRequiredError`,
   * keyed by the IDs in its `inputRequests`. Send them by repeating the same
   * call (same tool and arguments). An approved call runs; a denied or
   * declined one returns `resultType: 'failed'`.
   * @experimental
   */
  inputResponses?: Record<string, ToolRouterInputResponse>;
  /**
   * The `requestState` of the `ComposioToolInputRequiredError`, sent back
   * unchanged with `inputResponses`.
   * @experimental
   */
  requestState?: string;
}

/**
 * The user's answer to one question, in the shape of an MCP elicitation
 * result: `accept` with the form's fields in `content`, `decline` when they
 * said no, or `cancel` when they dismissed it. For an approval, `content` is
 * `{ decision: 'approve' }`, `{ decision: 'always_approve' }` or
 * `{ decision: 'deny' }`.
 * @experimental
 */
export type ToolRouterInputResponse = NonNullable<SessionExecuteParams['input_responses']>[string];

/**
 * Slug of a Composio meta tool (`COMPOSIO_*`) that `session.executeMeta()` can
 * run, for example `COMPOSIO_SEARCH_TOOLS`.
 */
export type ToolRouterSessionMetaToolSlug = SessionExecuteMetaParams['slug'];

/** Options for `session.executeMeta()`: the user's answers to an earlier `input_required` call. */
export type ToolRouterSessionExecuteMetaOptions = Pick<
  ToolRouterSessionExecuteOptions,
  'inputResponses' | 'requestState'
>;

export type ToolRouterSessionExecuteMetaFn = (
  slug: ToolRouterSessionMetaToolSlug,
  arguments_?: Record<string, unknown>,
  options?: ToolRouterSessionExecuteMetaOptions,
  requestOptions?: ComposioRequestOptions
) => Promise<ToolRouterSessionExecuteResponse>;

export type ToolRouterSessionPreloadConfig = NonNullable<
  SessionCreateResponse['config']
>['preload'];

export type ToolRouterSessionWorkbenchConfig = NonNullable<
  NonNullable<SessionCreateResponse['config']>['workbench']
>;

export type ToolRouterSessionWarning = NonNullable<SessionCreateResponse['warnings']>[number];

/**
 * Server-side session configuration as returned by the API: toolkit/tool
 * allowlists, tags, auth configs, connected accounts, manage_connections,
 * preload, sandbox (`workbench`), search, execute, proxy execute and Instant
 * settings.
 */
export type ToolRouterSessionConfig = NonNullable<SessionCreateResponse['config']>;

export interface ToolRouterSessionMetadata {
  /** Present on every session built from an API response; the constructor synthesises a minimal config when absent. */
  config?: ToolRouterSessionConfig;
  preload?: ToolRouterSessionPreloadConfig;
  workbench?: ToolRouterSessionWorkbenchConfig;
  configVersion?: number;
  warnings?: ToolRouterSessionWarning[];
  preloadedCustomToolSlugs?: string[];
  inlineCustomToolsPayload?: InlineCustomToolsWirePayload;
}

export const SessionProxyExecuteParamsSchema = z.object({
  /** The toolkit whose connected account to use for auth (e.g. 'gmail', 'github') */
  toolkit: z.string(),
  /** The API endpoint URL to call */
  endpoint: z.string(),
  /** HTTP method */
  method: z.enum(['GET', 'POST', 'PUT', 'DELETE', 'PATCH']),
  /** Request body (for POST/PUT/PATCH) */
  body: z.unknown().optional(),
  /** Query params or headers to include */
  parameters: z
    .array(
      z.object({
        in: z.enum(['query', 'header']),
        name: z.string(),
        value: z.union([z.string(), z.number()]),
      })
    )
    .optional(),
});
export type SessionProxyExecuteParams = z.infer<typeof SessionProxyExecuteParamsSchema>;

export type ToolRouterSessionProxyExecuteFn = (
  params: SessionProxyExecuteParams
) => Promise<ToolRouterSessionProxyExecuteResponse>;

/**
 * `manageConnections` shape accepted by `session.update()`. Unlike the create
 * schema, `callbackUrl: null` removes the stored callback URL while leaving
 * the sibling connection settings untouched.
 */
export const ToolRouterUpdateManageConnectionsSchema = z
  .object({
    enable: z
      .boolean()
      .nullable()
      .optional()
      .describe(
        'Whether to expose connection management tools in the session. Pass null to restore the default (true).'
      ),
    callbackUrl: z
      .string()
      .nullable()
      .optional()
      .describe(
        'The callback url to use in the tool router session. `null` removes the stored callback url; sibling settings are untouched'
      ),
    waitForConnections: z
      .boolean()
      .optional()
      .describe(
        'Whether to wait for users to finish authenticating connections before proceeding to the next step. Defaults to false, if set to true, a wait for connections tool call will happen and finish when the connections are ready'
      ),
    enableConnectionRemoval: z
      .boolean()
      .nullable()
      .optional()
      .describe(
        'Whether the session exposes the connection removal tool. `null` removes the stored override'
      ),
  })
  .strict();
export type ToolRouterUpdateManageConnectionsConfig = z.infer<
  typeof ToolRouterUpdateManageConnectionsSchema
>;

const ToolRouterElicitationDefaultSchema = z.enum([
  'allow_all',
  'ask_every_call',
  'ask_once_per_session',
]);
const ToolRouterElicitationOverrideSchema = z.enum([
  'always_allow',
  'always_deny',
  'ask_once',
  'ask_always',
]);

/**
 * `experimental` block accepted by `session.update()`. Each leaf follows the
 * PATCH contract of the API: omit to keep the stored value, `null` to remove
 * it, a value to replace it.
 */
export const ToolRouterUpdateExperimentalSchema = z
  .object({
    permissions: z
      .object({
        default: ToolRouterElicitationDefaultSchema,
        overrides: z.record(z.string(), ToolRouterElicitationOverrideSchema).optional(),
      })
      .strict()
      .nullable()
      .optional()
      .describe('Per-tool elicitation permission config. `null` removes the stored block'),
    linkUrlOverwrite: z
      .string()
      .nullable()
      .optional()
      .describe(
        'Base URL override for connection link redirects. `null` removes the stored override'
      ),
    fastMode: z
      .boolean()
      .nullable()
      .optional()
      .describe('Fast search mode. `null` removes the stored override'),
    submitFeedback: z
      .object({ enable: z.boolean() })
      .strict()
      .nullable()
      .optional()
      .describe(
        'Exposes the COMPOSIO_SUBMIT_FEEDBACK helper tool. `null` removes the stored block'
      ),
    /**
     * What happens to a call that needs the user's approval when the session's
     * MCP client can't ask the user: `deny` or `allow`.
     * @experimental
     */
    noElicitationSupportFallback: ToolRouterNoElicitationSupportFallbackSchema.optional(),
    sessionConfigId: z
      .string()
      .min(1)
      .optional()
      .describe(
        "Apply the latest active saved Session config (`sc_…`) from this project to this session. Replaces the session's toolkit, tool and tag access and cannot be combined with toolkits, tools or tags"
      ),
  })
  .strict();
export type ToolRouterUpdateExperimentalConfig = z.infer<typeof ToolRouterUpdateExperimentalSchema>;

/**
 * Options for `session.update()`. For every policy block, omitting the key
 * preserves the stored value and `null` removes the stored override (which can
 * increase access: `toolkits: null` restores the unrestricted default, unlike
 * `toolkits: []`, which denies every app toolkit).
 */
export const ToolRouterUpdateSessionConfigSchema = z
  .object({
    instant: ToolRouterInstantSchema.optional().describe(
      'Experimental Instant usage policy. False disables it. Any supplied object, even one that only sets returnInstantCharge, re-enables it. Omitted subfields keep their stored values.'
    ),
    toolkits: ToolRouterSessionToolkitsSchema.nullable()
      .optional()
      .describe(
        'Toolkit policy. An empty allowlist (`[]` or `{ enable: [] }`) is sent as-is and denies every app toolkit; `null` removes the stored policy and restores the unrestricted default'
      ),
    tools: z
      .record(z.string(), z.union([ToolRouterToolsParamSchema, ToolRouterConfigToolsSchema]))
      .nullable()
      .optional()
      .describe('Replaces the entire stored tools map; `null` removes the override'),
    tags: ToolRouterConfigTagsSchema.nullable()
      .optional()
      .describe('Replaces the global tag policy; `null` removes the override'),
    authConfigs: z
      .record(z.string(), z.string())
      .nullable()
      .optional()
      .describe('Replaces the entire stored auth config map; `null` removes the override'),
    connectedAccounts: z
      .record(z.string(), z.union([z.string(), z.array(z.string())]))
      .transform(rec => {
        const out: Record<string, string[]> = {};

        for (const [k, v] of Object.entries(rec)) {
          out[k] = typeof v === 'string' ? [v] : v;
        }

        return out;
      })
      .nullable()
      .optional()
      .describe('Replaces the entire stored connected accounts map; `null` removes the override'),
    manageConnections: z
      .union([z.boolean(), ToolRouterUpdateManageConnectionsSchema])
      .nullable()
      .optional(),
    sandbox: ToolRouterSandboxConfigSchema.partial().nullable().optional(),
    workbench: ToolRouterSandboxConfigSchema.partial().nullable().optional(),
    multiAccount: z
      .object({
        enable: z.boolean().optional(),
        maxAccountsPerToolkit: z
          .number()
          .int()
          .min(2)
          .max(10)
          .nullable()
          .optional()
          .describe('`null` removes the stored maximum so the default applies again'),
        requireExplicitSelection: z.boolean().optional(),
      })
      .nullable()
      .optional()
      .describe('`null` removes the session override; the mode then resolves to disabled'),
    proxyExecute: ToolRouterProxyExecuteSchema.nullable()
      .optional()
      .describe(
        'Replaces the proxy execute block; a boolean is shorthand for `{ enable }` and `null` removes it'
      ),
    hooks: z
      .array(ToolRouterHookSchema)
      .nullable()
      .optional()
      .describe('Replaces the whole list of hooks; `null` removes every hook'),
    preload: z
      .object({
        tools: z.union([z.array(z.string()), z.literal('all')]).optional(),
      })
      .strict()
      .nullable()
      .optional()
      .describe('Replaces the stored preload; `null` removes it'),
    search: z
      .object({ enable: z.boolean().optional() })
      .strict()
      .nullable()
      .optional()
      .describe('Replaces the search block; `null` removes it and restores the defaults'),
    execute: z
      .object({ enableMultiExecute: z.boolean().optional() })
      .strict()
      .nullable()
      .optional()
      .describe('Replaces the execute block; `null` removes it and restores the defaults'),
    experimental: ToolRouterUpdateExperimentalSchema.nullable()
      .optional()
      .describe('Experimental settings; `null` removes the stored block'),
    expectedConfigVersion: z
      .union([z.number().int().positive(), z.literal(false)])
      .optional()
      .describe(
        'Precondition sent as `expected_config_version`. A positive integer (for example `session.configVersion`) makes the update conditional, so a concurrent change surfaces as ComposioSessionConfigConflictError instead of being overwritten; the API must support the field. Omitted or `false`: no precondition (last writer wins)'
      ),
  })
  .partial()
  .superRefine((config, ctx) => {
    // "Provided" means `!== undefined`, so `null` conflicts too.
    if (config.experimental?.sessionConfigId !== undefined) {
      addSessionConfigConflictIssue(
        ctx,
        [
          config.toolkits !== undefined && 'toolkits',
          config.tools !== undefined && 'tools',
          config.tags !== undefined && 'tags',
          config.hooks !== undefined && 'hooks',
        ].filter((field): field is string => field !== false)
      );
    }

    if (config.sandbox !== undefined && config.workbench !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          'Pass either sandbox or workbench, not both. workbench is a backwards-compatible alias for sandbox.',
        path: ['sandbox'],
      });
    }
  });

/**
 * Options for `session.update()`. `experimental.sessionConfigId` applies a
 * saved Session config and cannot be combined with `toolkits`, `tools`,
 * `tags` or `hooks` (including `null`).
 */
export type ToolRouterUpdateSessionConfig =
  InlineAccessUpdateSessionConfig | SavedConfigUpdateSessionConfig;

type ParsedUpdateSessionConfig = z.infer<typeof ToolRouterUpdateSessionConfigSchema>;
type ParsedUpdateSessionExperimental = NonNullable<ParsedUpdateSessionConfig['experimental']>;

/** Update input that sets access inline and applies no saved Session config. */
type InlineAccessUpdateSessionConfig = Omit<ParsedUpdateSessionConfig, 'experimental'> & {
  experimental?:
    (Omit<ParsedUpdateSessionExperimental, 'sessionConfigId'> & { sessionConfigId?: never }) | null;
};

/** Update input that applies a saved Session config. */
type SavedConfigUpdateSessionConfig = Omit<
  ParsedUpdateSessionConfig,
  'toolkits' | 'tools' | 'tags' | 'hooks' | 'experimental'
> & {
  toolkits?: never;
  tools?: never;
  tags?: never;
  hooks?: never;
  experimental: Omit<ParsedUpdateSessionExperimental, 'sessionConfigId'> & {
    sessionConfigId: string;
  };
};

export type ToolRouterSessionUpdateFn = (
  config: ToolRouterUpdateSessionConfig
) => Promise<ToolRouterSessionConfig>;

export const ToolRouterSessionDeleteResponseSchema = z.object({
  sessionId: z.string(),
  deleted: z.literal(true),
});
export type ToolRouterSessionDeleteResponse = z.infer<typeof ToolRouterSessionDeleteResponseSchema>;

/**
 * Options for `session.listConfigHistory()`.
 */
export const ToolRouterSessionListConfigHistoryOptionsSchema = z.object({
  /** Cursor from a previous response's `nextCursor`. */
  cursor: z.string().optional(),
  /** Number of items per page, max allowed is 100. */
  limit: z.number().optional(),
});
export type ToolRouterSessionListConfigHistoryOptions = z.infer<
  typeof ToolRouterSessionListConfigHistoryOptionsSchema
>;

/**
 * The session configuration at one version, as stored by the API. This is
 * the wire shape (snake_case), with the Instant policy under `instant`.
 */
export type ToolRouterSessionConfigHistoryConfig = NonNullable<
  SessionConfigHistoryResponse['items'][number]['config']
>;

export type ToolRouterSessionConfigHistoryItem = {
  /** The config version this entry represents. */
  version: number;
  /** ISO timestamp — for archived rows, when the version was superseded by an update. */
  createdAt: string;
  /** True only for the live (current) config, present on the first page. */
  isCurrent: boolean;
  /** The session configuration at this version. */
  config: ToolRouterSessionConfigHistoryConfig;
};

export type ToolRouterSessionListConfigHistoryResponse = {
  items: ToolRouterSessionConfigHistoryItem[];
  nextCursor: string | null;
  totalPages: number;
  currentPage: number;
  totalItems: number;
};

export type ToolRouterSessionListConfigHistoryFn = (
  options?: ToolRouterSessionListConfigHistoryOptions,
  requestOptions?: ComposioRequestOptions
) => Promise<ToolRouterSessionListConfigHistoryResponse>;

export type ToolRouterSessionDeleteFn = (
  requestOptions?: ComposioRequestOptions
) => Promise<ToolRouterSessionDeleteResponse>;

export const ToolRouterSessionEnsureConnectedOptionsSchema = z.object({
  callbackUrl: z.string().optional(),
  alias: z.string().optional(),
  experimental: ConnectedAccountExperimentalSchema.optional(),
  /** Max time to wait for a newly-initiated connection to become active, in milliseconds. Defaults to 60000. */
  timeout: z.number().int().positive().optional(),
});
export type ToolRouterSessionEnsureConnectedOptions = z.infer<
  typeof ToolRouterSessionEnsureConnectedOptionsSchema
>;

export type ToolRouterSessionEnsureConnectedResult = {
  /** Canonical slug of the toolkit this call ensured. */
  toolkit: string;
  /** True when the session already had an active connection (or a no-auth toolkit) — no link was created. */
  wasConnected: boolean;
  /** The active connected account backing the toolkit. Omitted for no-auth toolkits. */
  connectedAccount?: {
    id: string;
    status: string;
  };
};

export type ToolRouterSessionEnsureConnectedFn = (
  toolkit: string,
  options?: ToolRouterSessionEnsureConnectedOptions,
  requestOptions?: ComposioRequestOptions
) => Promise<ToolRouterSessionEnsureConnectedResult>;

/** Session type returned by ToolRouter.create() and ToolRouter.use() */
export interface Session<
  TToolCollection,
  TTool,
  TProvider extends BaseComposioProvider<TToolCollection, TTool, unknown>,
> {
  sessionId: string;
  mcp: ToolRouterMCPServerConfig;
  /**
   * The session's current configuration (policy snapshot and runtime
   * settings). Refreshed in place by `update()`. For saved, reusable Session
   * configs, see `composio.sessionConfigs`.
   */
  config: ToolRouterSessionConfig;
  /** Stored preload configuration for this session. */
  preload: ToolRouterSessionPreloadConfig;
  /**
   * Resolved sandbox (code-execution) config returned by the API. `enable` defaults to `true` server-side.
   *
   * This is the read-side counterpart to the `sandbox` key you pass into `create()`.
   */
  sandbox?: ToolRouterSessionWorkbenchConfig;
  /**
   * Resolved sandbox config for the session.
   *
   * @deprecated Use `sandbox` instead. `workbench` is a backwards-compatible alias and will be removed in a future release.
   */
  workbench?: ToolRouterSessionWorkbenchConfig;
  /** Server-side config version when returned by the API. */
  configVersion?: number;
  /** Non-blocking session creation warnings returned by the API. */
  warnings: ToolRouterSessionWarning[];
  tools: ToolRouterToolsFn<TToolCollection, TTool, TProvider>;
  authorize: ToolRouterAuthorizeFn;
  /** Ensure a toolkit has an active connection, linking and waiting only when needed. */
  ensureConnected: ToolRouterSessionEnsureConnectedFn;
  toolkits: ToolRouterToolkitsFn;
  /** Search for tools by semantic use case */
  search: ToolRouterSessionSearchFn;
  /** Execute a tool within the session */
  execute: ToolRouterSessionExecuteFn;
  /** Execute a Composio meta tool (`COMPOSIO_*`) within the session */
  executeMeta: ToolRouterSessionExecuteMetaFn;
  /** Update the session configuration. Mutates this session in-place and resolves to the updated `config`. */
  update: ToolRouterSessionUpdateFn;
  /** Delete the session. Deleted sessions are no longer retrievable or executable. */
  delete: ToolRouterSessionDeleteFn;
  /** Page through the session's configuration history (newest first). */
  listConfigHistory: ToolRouterSessionListConfigHistoryFn;
  /** Proxy an API call through Composio's auth layer using the session's connected account */
  proxyExecute: ToolRouterSessionProxyExecuteFn;
  /** List local tools registered in this session, with their final slugs and schemas */
  localTools: (options?: { toolkit?: string }) => RegisteredLocalTool[];
  /** List toolkits of local tools registered in this session, with final slugs on nested tools */
  localToolkits: () => RegisteredLocalToolkit[];
  /** @deprecated Use `localTools()` instead. */
  customTools: (options?: { toolkit?: string }) => RegisteredLocalTool[];
  /** @deprecated Use `localToolkits()` instead. */
  customToolkits: () => RegisteredLocalToolkit[];
  /** Experimental features (files, assistive prompt, etc.) */
  experimental: SessionExperimental;
}

/**
 * Session type without the typed `mcp` endpoint.
 *
 * Returned by `create()` / `use()` when `{ mcp: true }` is not passed. The
 * hosted MCP endpoint still exists on the underlying session at runtime — this
 * only hides it from the type so MCP is an explicit opt-in. Pass `{ mcp: true }`
 * to get a `Session` with `session.mcp` surfaced. See
 * https://docs.composio.dev/docs/sessions-via-mcp
 */
export type SessionWithoutMcp<
  TToolCollection,
  TTool,
  TProvider extends BaseComposioProvider<TToolCollection, TTool, unknown>,
> = Omit<Session<TToolCollection, TTool, TProvider>, 'mcp'>;
