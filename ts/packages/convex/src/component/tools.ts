import { ConvexError, v } from 'convex/values';
import { internal } from './_generated/api.js';
import { action } from './_generated/server.js';
import { retrieveOwnedAccount } from './connections.js';
import {
  capJson,
  clampChars,
  composioCall,
  createComposioClient,
  DEFAULT_MAX_OUTPUT_CHARS,
  parseJsonObject,
} from './shared.js';
import { credentials, nextCursor, toolDetails, toolInfo, toolOutput } from './validators.js';

/** Lists tools from the Composio catalog, one page at a time. */
export const listTools = action({
  args: {
    ...credentials,
    toolkitSlug: v.optional(v.string()),
    toolSlugs: v.optional(v.array(v.string())),
    search: v.optional(v.string()),
    tags: v.optional(v.array(v.string())),
    limit: v.optional(v.number()),
    cursor: v.optional(v.string()),
  },
  returns: v.object({ items: v.array(toolInfo), nextCursor }),
  handler: async (_ctx, args) => {
    const client = createComposioClient(args);
    const page = await composioCall('tools.list', () =>
      client.tools.list({
        ...(args.toolkitSlug !== undefined && { toolkit_slug: args.toolkitSlug }),
        ...(args.toolSlugs !== undefined && { tool_slugs: args.toolSlugs.join(',') }),
        ...(args.search !== undefined && { search: args.search }),
        ...(args.tags !== undefined && { tags: args.tags }),
        ...(args.limit !== undefined && { limit: args.limit }),
        ...(args.cursor !== undefined && { cursor: args.cursor }),
      })
    );
    return {
      items: page.items.map(tool => ({
        slug: tool.slug,
        name: tool.name,
        description: tool.description,
        toolkitSlug: tool.toolkit.slug,
        inputParametersJson: JSON.stringify(tool.input_parameters ?? {}),
      })),
      nextCursor: page.next_cursor ?? null,
    };
  },
});

/** Fetches one tool's details, including its input and output JSON Schemas. */
export const getTool = action({
  args: { ...credentials, toolSlug: v.string(), version: v.optional(v.string()) },
  returns: toolDetails,
  handler: async (_ctx, args) => {
    const client = createComposioClient(args);
    const tool = await composioCall('tools.retrieve', () =>
      client.tools.retrieve(
        args.toolSlug,
        args.version === undefined ? {} : { version: args.version }
      )
    );
    return {
      slug: tool.slug,
      name: tool.name,
      description: tool.description,
      toolkitSlug: tool.toolkit.slug,
      version: tool.version,
      inputParametersJson: JSON.stringify(tool.input_parameters ?? {}),
      outputParametersJson: JSON.stringify(tool.output_parameters ?? {}),
      noAuth: tool.no_auth,
      tags: tool.tags,
    };
  },
});

/**
 * Executes one tool directly, outside a Tool Router session.
 *
 * Output is capped at `maxOutputChars` (default 200,000, ceiling 300,000)
 * and flagged `truncated`.
 */
export const executeTool = action({
  args: {
    ...credentials,
    toolSlug: v.string(),
    userId: v.optional(v.string()),
    connectedAccountId: v.optional(v.string()),
    /** JSON object string of the tool arguments. */
    argumentsJson: v.optional(v.string()),
    /** Natural-language instruction, used instead of `argumentsJson`. */
    text: v.optional(v.string()),
    version: v.optional(v.string()),
    maxOutputChars: v.optional(v.number()),
  },
  returns: toolOutput,
  handler: async (ctx, args) => {
    const client = createComposioClient(args);
    if (args.userId !== undefined && args.connectedAccountId !== undefined) {
      const local = await ctx.runQuery(internal.connections.getConnectionRow, {
        connectedAccountId: args.connectedAccountId,
      });
      if (local) {
        if (local.userId !== args.userId) {
          throw new ConvexError({
            code: 'FORBIDDEN',
            message: 'Connected account belongs to a different user',
          });
        }
      } else {
        await retrieveOwnedAccount(client, args.userId, args.connectedAccountId);
      }
    }
    const toolArguments = parseJsonObject(args.argumentsJson, 'argumentsJson');
    const result = await composioCall('tools.execute', () =>
      client.tools.execute(
        args.toolSlug,
        {
          ...(args.userId !== undefined && { user_id: args.userId }),
          ...(args.connectedAccountId !== undefined && {
            connected_account_id: args.connectedAccountId,
          }),
          ...(toolArguments !== undefined && { arguments: toolArguments }),
          ...(args.text !== undefined && { text: args.text }),
          ...(args.version !== undefined && { version: args.version }),
        },
        { maxRetries: 0 }
      )
    );
    const data = capJson(result.data, clampChars(args.maxOutputChars, DEFAULT_MAX_OUTPUT_CHARS));
    return {
      successful: result.successful,
      error: result.error,
      dataJson: data.json,
      truncated: data.truncated,
      logId: result.log_id ?? null,
    };
  },
});
