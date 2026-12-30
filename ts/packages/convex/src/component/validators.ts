import { v, type Infer } from 'convex/values';

/**
 * Validators shared by the component functions and the app-side client.
 *
 * Values that carry arbitrary third-party JSON (tool arguments, tool output,
 * JSON Schemas, trigger configs, webhook payloads) cross the component
 * boundary as JSON strings: Convex rejects object keys such as `$ref` or
 * `$schema`, which JSON Schemas and provider payloads routinely contain.
 */

/** Per-call Composio credentials. The component never stores them. */
export const credentials = {
  apiKey: v.string(),
  baseURL: v.optional(v.string()),
};

export const connectionStatus = v.union(
  v.literal('INITIALIZING'),
  v.literal('INITIATED'),
  v.literal('ACTIVE'),
  v.literal('FAILED'),
  v.literal('EXPIRED'),
  v.literal('INACTIVE'),
  v.literal('REVOKED')
);
export type ConnectionStatus = Infer<typeof connectionStatus>;

/** A `connectedAccounts` row without Convex system fields. */
export const connection = v.object({
  userId: v.string(),
  connectedAccountId: v.string(),
  toolkitSlug: v.string(),
  authConfigId: v.optional(v.string()),
  status: v.string(),
  redirectUrl: v.optional(v.string()),
  createdAt: v.number(),
  updatedAt: v.number(),
});
export type Connection = Infer<typeof connection>;

export const connectLink = v.object({
  connectedAccountId: connection.fields.connectedAccountId,
  redirectUrl: v.string(),
  status: connection.fields.status,
});

const toolTag = v.union(
  v.literal('readOnlyHint'),
  v.literal('createHint'),
  v.literal('updateHint'),
  v.literal('destructiveHint'),
  v.literal('idempotentHint'),
  v.literal('openWorldHint')
);

const enableList = v.object({ enable: v.array(v.string()) });
const disableList = v.object({ disable: v.array(v.string()) });

/**
 * Tool Router session config, in the camelCase shape `@composio/core` uses.
 *
 * Omit it for the default Tool Router session: a small set of meta tools that
 * search tools, execute them, and send in-chat connect links.
 */
export const sessionConfig = v.object({
  /** `direct_tools` exposes every allowed tool directly and turns meta tools off by default. */
  sessionPreset: v.optional(v.literal('direct_tools')),
  toolkits: v.optional(v.union(v.array(v.string()), enableList, disableList)),
  /** Per-toolkit tool filters, keyed by toolkit slug. */
  tools: v.optional(v.record(v.string(), v.union(v.array(v.string()), enableList, disableList))),
  tags: v.optional(v.array(toolTag)),
  /** Auth config id per toolkit slug. */
  authConfigs: v.optional(v.record(v.string(), v.string())),
  /** Connected account ids per toolkit slug. */
  connectedAccounts: v.optional(v.record(v.string(), v.array(v.string()))),
  manageConnections: v.optional(
    v.union(
      v.boolean(),
      v.object({
        enable: v.optional(v.boolean()),
        callbackUrl: v.optional(v.string()),
        waitForConnections: v.optional(v.boolean()),
      })
    )
  ),
  workbench: v.optional(
    v.object({
      enable: v.optional(v.boolean()),
      autoOffloadThreshold: v.optional(v.number()),
    })
  ),
  multiAccount: v.optional(
    v.object({
      enable: v.optional(v.boolean()),
      maxAccountsPerToolkit: v.optional(v.number()),
      requireExplicitSelection: v.optional(v.boolean()),
    })
  ),
  /** Tool slugs to load into the session up front, or `all`. */
  preload: v.optional(v.union(v.literal('all'), v.array(v.string()))),
});
export type SessionConfig = Infer<typeof sessionConfig>;

/** Serializable tool metadata. `inputParametersJson` is a JSON Schema string. */
export const toolInfo = v.object({
  slug: v.string(),
  name: v.string(),
  description: v.string(),
  toolkitSlug: v.string(),
  inputParametersJson: v.string(),
});
export type ToolInfo = Infer<typeof toolInfo>;

export const toolDetails = v.object({
  slug: v.string(),
  name: v.string(),
  description: v.string(),
  toolkitSlug: v.string(),
  version: v.string(),
  inputParametersJson: v.string(),
  outputParametersJson: v.string(),
  noAuth: v.boolean(),
  tags: v.array(v.string()),
});
export type ToolDetails = Infer<typeof toolDetails>;

/** A tool's output, capped so it always fits in a Convex document. */
export const toolOutput = v.object({
  successful: v.boolean(),
  error: v.union(v.string(), v.null()),
  /** JSON-encoded `data`; cut short (and no longer valid JSON) when `truncated`. */
  dataJson: v.string(),
  truncated: v.boolean(),
  logId: v.union(v.string(), v.null()),
});
export type ToolOutput = Infer<typeof toolOutput>;

/** The four Tool Router execute outcomes. */
export const sessionToolResult = v.union(
  v.object({
    resultType: v.union(v.literal('completed'), v.literal('failed')),
    successful: v.boolean(),
    error: v.union(v.string(), v.null()),
    dataJson: v.string(),
    truncated: v.boolean(),
    logId: v.union(v.string(), v.null()),
  }),
  v.object({
    resultType: v.literal('blocked'),
    /** The block reason's `type`, such as `request_blocked`. */
    reason: v.string(),
    reasonJson: v.string(),
    message: v.string(),
    logId: v.union(v.string(), v.null()),
  }),
  v.object({
    resultType: v.literal('input_required'),
    inputRequestsJson: v.string(),
    truncated: v.boolean(),
    requestState: v.union(v.string(), v.null()),
  })
);
export type SessionToolResult = Infer<typeof sessionToolResult>;

export const triggerType = v.object({
  slug: v.string(),
  name: v.string(),
  description: v.string(),
  instructions: v.string(),
  type: v.string(),
  toolkitSlug: v.string(),
  version: v.string(),
  configJson: v.string(),
  payloadJson: v.string(),
});
export type TriggerType = Infer<typeof triggerType>;

export const activeTrigger = v.object({
  triggerId: v.string(),
  triggerSlug: v.string(),
  connectedAccountId: v.string(),
  userId: v.string(),
  type: v.string(),
  version: v.string(),
  triggerConfigJson: v.string(),
  disabledAt: v.union(v.string(), v.null()),
  updatedAt: v.string(),
});
export type ActiveTrigger = Infer<typeof activeTrigger>;

/** A `triggerEvents` row with its document id. */
export const triggerEvent = v.object({
  eventId: v.string(),
  webhookId: v.string(),
  eventType: v.string(),
  triggerSlug: v.optional(v.string()),
  toolkitSlug: v.optional(v.string()),
  triggerId: v.optional(v.string()),
  userId: v.optional(v.string()),
  connectedAccountId: v.optional(v.string()),
  payloadJson: v.string(),
  truncated: v.boolean(),
  receivedAt: v.number(),
});
export type TriggerEvent = Infer<typeof triggerEvent>;

export const nextCursor = v.union(v.string(), v.null());
