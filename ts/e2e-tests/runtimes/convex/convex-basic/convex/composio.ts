import { Composio } from '@composio/convex';
import { jsonSchema } from 'ai';
import { v } from 'convex/values';
import { components } from './_generated/api';
import { internalAction, internalMutation, internalQuery } from './_generated/server';

// The test sets COMPOSIO_API_KEY, COMPOSIO_BASE_URL (a local mock Composio
// API), and COMPOSIO_WEBHOOK_SECRET on the deployment before pushing.
export const composio = new Composio(components.composio, {
  baseURL: process.env.COMPOSIO_BASE_URL,
  webhookSecret: process.env.COMPOSIO_WEBHOOK_SECRET,
  identify: async ctx => {
    const identity = await ctx.auth.getUserIdentity();

    return identity ? { userId: identity.subject } : null;
  },
});

export const {
  createConnectLink,
  syncConnection,
  syncUserConnections,
  listConnections,
  disconnectAccount,
  listTriggerEvents,
} = composio.api();

// Server-side entry points the test calls with an admin key, the way an app's
// own internal functions call the component for a user it already trusts.

export const createConnectLinkFor = internalAction({
  args: {
    userId: v.string(),
    target: v.union(
      v.object({ kind: v.literal('authConfig'), authConfigId: v.string() }),
      v.object({ kind: v.literal('toolkit'), toolkit: v.string() })
    ),
  },
  handler: async (ctx, { userId, target }) => {
    switch (target.kind) {
      case 'authConfig':
        return composio.createConnectLink(ctx, { userId, authConfigId: target.authConfigId });
      case 'toolkit':
        return composio.createConnectLink(ctx, { userId, toolkit: target.toolkit });
      default: {
        const unexpected: never = target;

        throw new Error(`Unexpected connect target: ${JSON.stringify(unexpected)}`);
      }
    }
  },
});

export const syncConnectionFor = internalAction({
  args: { userId: v.string(), connectedAccountId: v.string() },
  handler: async (ctx, args) => composio.syncConnection(ctx, args),
});

export const listConnectionsFor = internalQuery({
  args: { userId: v.string() },
  handler: async (ctx, args) => composio.listConnections(ctx, args),
});

export const listTriggerEventsFor = internalQuery({
  args: { userId: v.string() },
  handler: async (ctx, args) => composio.listTriggerEvents(ctx, args),
});

/** Builds the AI SDK tool set and runs one tool, the way an agent step would. */
export const runAgentTool = internalAction({
  args: {
    userId: v.string(),
    toolSlug: v.string(),
    input: v.any(),
    maxOutputChars: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const tools = await composio.getTools(ctx, {
      userId: args.userId,
      jsonSchema,
      ...(args.maxOutputChars !== undefined && { maxOutputChars: args.maxOutputChars }),
    });
    const tool = tools[args.toolSlug];

    if (!tool) throw new Error(`Missing tool ${args.toolSlug}`);

    const output = await tool.execute(args.input);

    return { toolNames: Object.keys(tools).sort(), outputJson: JSON.stringify(output) };
  },
});

export const expireStaleConnections = internalMutation({
  args: { maxAgeMs: v.number() },
  handler: async (ctx, args) => composio.expireStaleConnections(ctx, args),
});

export const pruneTriggerEvents = internalMutation({
  args: { olderThanMs: v.number() },
  handler: async (ctx, args) => composio.pruneTriggerEvents(ctx, args),
});
