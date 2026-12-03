import { ConvexError, v } from 'convex/values';
import { z } from 'zod';
import { internal } from './_generated/api.js';
import {
  action,
  internalMutation,
  internalQuery,
  mutation,
  query,
  type ActionCtx,
} from './_generated/server.js';
import {
  capJson,
  clampChars,
  collectPages,
  composioCall,
  createComposioClient,
  DEFAULT_MAX_OUTPUT_CHARS,
  parseJsonObject,
  sessionConfigKey,
  sessionCreateBody,
  type ComposioApi,
} from './shared.js';
import {
  credentials,
  sessionConfig,
  sessionToolResult,
  toolInfo,
  type SessionConfig,
  type SessionToolResult,
} from './validators.js';

const sessionRow = v.object({
  userId: v.string(),
  configKey: v.string(),
  sessionId: v.string(),
  createdAt: v.number(),
  updatedAt: v.number(),
});

export const lookupSession = internalQuery({
  args: { userId: v.string(), configKey: v.string() },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, args) => {
    const row = await ctx.db
      .query('sessions')
      .withIndex('by_user_config', q => q.eq('userId', args.userId).eq('configKey', args.configKey))
      .order('desc')
      .first();
    return row?.sessionId ?? null;
  },
});

export const saveSession = internalMutation({
  args: { userId: v.string(), configKey: v.string(), sessionId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const now = Date.now();
    const existing = await ctx.db
      .query('sessions')
      .withIndex('by_user_config', q => q.eq('userId', args.userId).eq('configKey', args.configKey))
      .collect();
    const [first, ...duplicates] = existing;
    for (const duplicate of duplicates) await ctx.db.delete(duplicate._id);
    if (first) {
      await ctx.db.patch(first._id, { sessionId: args.sessionId, updatedAt: now });
    } else {
      await ctx.db.insert('sessions', { ...args, createdAt: now, updatedAt: now });
    }
    return null;
  },
});

export const lookupSessionById = internalQuery({
  args: { sessionId: v.string() },
  returns: v.union(v.object({ userId: v.string() }), v.null()),
  handler: async (ctx, args) => {
    const row = await ctx.db
      .query('sessions')
      .withIndex('by_session_id', q => q.eq('sessionId', args.sessionId))
      .first();
    return row ? { userId: row.userId } : null;
  },
});

/**
 * Verifies a caller-supplied `sessionId` belongs to `userId`. Checks the local
 * `sessions` table first and falls back to `toolRouter.session.retrieve` for
 * sessions created outside the component.
 */
export const assertOwnedSession = async (
  ctx: ActionCtx,
  client: ComposioApi,
  userId: string,
  sessionId: string
): Promise<void> => {
  const local = await ctx.runQuery(internal.sessions.lookupSessionById, { sessionId });
  if (local) {
    if (local.userId !== userId) {
      throw new ConvexError({
        code: 'FORBIDDEN',
        message: 'Session belongs to a different user',
      });
    }
    return;
  }
  const remote = await composioCall('toolRouter.session.retrieve', () =>
    client.toolRouter.session.retrieve(sessionId)
  );
  if (remote.config.user_id !== userId) {
    throw new ConvexError({
      code: 'FORBIDDEN',
      message: 'Session belongs to a different user',
    });
  }
};

/**
 * Returns the cached session for `(userId, config)`, creating one when none
 * exists. Shared by `getOrCreateSession` and the toolkit connect-link path.
 */
export const ensureSession = async (
  ctx: ActionCtx,
  client: ComposioApi,
  args: { userId: string; config?: SessionConfig; forceNew?: boolean }
): Promise<{ sessionId: string; configKey: string; created: boolean }> => {
  const configKey = sessionConfigKey(args.config);
  if (!args.forceNew) {
    const sessionId = await ctx.runQuery(internal.sessions.lookupSession, {
      userId: args.userId,
      configKey,
    });
    if (sessionId !== null) return { sessionId, configKey, created: false };
  }
  const session = await composioCall('toolRouter.session.create', () =>
    client.toolRouter.session.create(sessionCreateBody(args.userId, args.config))
  );
  await ctx.runMutation(internal.sessions.saveSession, {
    userId: args.userId,
    configKey,
    sessionId: session.session_id,
  });
  return { sessionId: session.session_id, configKey, created: true };
};

/**
 * Returns the Tool Router session id for a user and session config, creating
 * and caching a session when none exists or when `forceNew` is set.
 *
 * Only the session id is stored. MCP URLs and headers are never persisted.
 */
export const getOrCreateSession = action({
  args: {
    ...credentials,
    userId: v.string(),
    config: v.optional(sessionConfig),
    forceNew: v.optional(v.boolean()),
  },
  returns: v.object({ sessionId: v.string(), configKey: v.string(), created: v.boolean() }),
  handler: async (ctx, args) =>
    ensureSession(ctx, createComposioClient(args), {
      userId: args.userId,
      config: args.config,
      forceNew: args.forceNew,
    }),
});

/** Reads the cached session for a user and session config, if any. */
export const getSession = query({
  args: { userId: v.string(), config: v.optional(sessionConfig) },
  returns: v.union(sessionRow, v.null()),
  handler: async (ctx, args) => {
    const configKey = sessionConfigKey(args.config);
    const row = await ctx.db
      .query('sessions')
      .withIndex('by_user_config', q => q.eq('userId', args.userId).eq('configKey', configKey))
      .order('desc')
      .first();
    if (!row) return null;
    return {
      userId: row.userId,
      configKey: row.configKey,
      sessionId: row.sessionId,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  },
});

/**
 * Forgets cached sessions so the next `getOrCreateSession` creates a new one.
 * Deletes the session for `config`, or every session of the user when
 * `allConfigs` is set.
 */
export const invalidateSession = mutation({
  args: {
    userId: v.string(),
    config: v.optional(sessionConfig),
    allConfigs: v.optional(v.boolean()),
  },
  returns: v.object({ deletedCount: v.number() }),
  handler: async (ctx, args) => {
    const configKey = sessionConfigKey(args.config);
    const rows = await ctx.db
      .query('sessions')
      .withIndex('by_user_config', q =>
        args.allConfigs
          ? q.eq('userId', args.userId)
          : q.eq('userId', args.userId).eq('configKey', configKey)
      )
      .collect();
    for (const row of rows) await ctx.db.delete(row._id);
    return { deletedCount: rows.length };
  },
});

/** Lists every tool a session exposes, across all pages. */
export const listSessionTools = action({
  args: { ...credentials, sessionId: v.string(), userId: v.optional(v.string()) },
  returns: v.array(toolInfo),
  handler: async (ctx, args) => {
    const client = createComposioClient(args);
    if (args.userId !== undefined) {
      await assertOwnedSession(ctx, client, args.userId, args.sessionId);
    }
    const { items: tools } = await collectPages(cursor =>
      composioCall('toolRouter.session.tools', () =>
        client.toolRouter.session.tools(args.sessionId, cursor === undefined ? {} : { cursor })
      )
    );
    return tools.map(tool => ({
      slug: tool.slug,
      name: tool.name,
      description: tool.description,
      toolkitSlug: tool.toolkit.slug,
      inputParametersJson: JSON.stringify(tool.input_parameters ?? {}),
    }));
  },
});

const sessionToolInputResponses = z.record(
  z.string(),
  z.object({
    action: z.enum(['accept', 'decline', 'cancel']),
    content: z.record(z.string(), z.unknown()).optional(),
  })
);

/**
 * Executes a tool, meta tools included, inside a Tool Router session.
 *
 * Output is capped at `maxOutputChars` (default 200,000, ceiling 300,000)
 * and flagged `truncated`, so a result never exceeds Convex's 1 MiB limit.
 */
export const executeSessionTool = action({
  args: {
    ...credentials,
    sessionId: v.string(),
    /** When provided, verifies `sessionId` belongs to `userId` before executing. */
    userId: v.optional(v.string()),
    toolSlug: v.string(),
    /** JSON object string of the tool arguments. */
    argumentsJson: v.optional(v.string()),
    /** Connected account alias or id to run as, for multi-account sessions. */
    account: v.optional(v.string()),
    inputResponsesJson: v.optional(v.string()),
    requestState: v.optional(v.string()),
    maxOutputChars: v.optional(v.number()),
  },
  returns: sessionToolResult,
  handler: async (ctx, args): Promise<SessionToolResult> => {
    const client = createComposioClient(args);
    if (args.userId !== undefined) {
      await assertOwnedSession(ctx, client, args.userId, args.sessionId);
    }
    const maxChars = clampChars(args.maxOutputChars, DEFAULT_MAX_OUTPUT_CHARS);
    const toolArguments = parseJsonObject(args.argumentsJson, 'argumentsJson');
    const inputResponses =
      args.inputResponsesJson === undefined
        ? undefined
        : sessionToolInputResponses.safeParse(
            parseJsonObject(args.inputResponsesJson, 'inputResponsesJson')
          );
    if (inputResponses?.success === false) {
      throw new ConvexError({
        code: 'INVALID_ARGUMENT',
        message: 'inputResponsesJson must contain answers keyed by input request id',
      });
    }
    const result = await composioCall('toolRouter.session.execute', () =>
      client.toolRouter.session.execute(
        args.sessionId,
        {
          tool_slug: args.toolSlug,
          ...(toolArguments !== undefined && { arguments: toolArguments }),
          ...(args.account !== undefined && { account: args.account }),
          ...(inputResponses !== undefined && { input_responses: inputResponses.data }),
          ...(args.requestState !== undefined && { request_state: args.requestState }),
          enable_auto_workbench_offload: true,
        },
        { maxRetries: 0 }
      )
    );
    switch (result.result_type) {
      case 'completed':
      case 'failed': {
        const data = capJson(result.data, maxChars);
        return {
          resultType: result.result_type,
          successful: result.result_type === 'completed' && result.error === null,
          error: result.error,
          dataJson: data.json,
          truncated: data.truncated,
          logId: result.log_id,
        };
      }
      case 'blocked':
        return {
          resultType: 'blocked',
          reason: result.reason.type,
          reasonJson: capJson(result.reason, maxChars).json,
          message: result.message,
          logId: result.log_id ?? null,
        };
      case 'input_required': {
        const requests = capJson(result.input_requests, maxChars);
        return {
          resultType: 'input_required',
          inputRequestsJson: requests.json,
          truncated: requests.truncated,
          requestState: result.request_state ?? null,
        };
      }
      default: {
        const unexpected: never = result;
        throw new Error(`Unexpected Tool Router result: ${JSON.stringify(unexpected)}`);
      }
    }
  },
});
