import { jsonSchema } from 'ai';
import { internalActionGeneric, internalMutationGeneric } from 'convex/server';
import { v } from 'convex/values';
import {
  Composio,
  type ComposioConvexOptions,
  type PendingSessionToolCall,
} from '../../client/index.js';
import { sessionConfig } from '../../component/validators.js';
import { components } from './_generated/api.js';

export const WEBHOOK_SECRET = 'whsec_test_secret';

const options = {
  apiKey: 'test_api_key',
  webhookSecret: WEBHOOK_SECRET,
  identify: async ctx => {
    const identity = await ctx.auth.getUserIdentity();

    return identity ? { userId: identity.subject } : null;
  },
} satisfies ComposioConvexOptions;

export const composio = new Composio(components.composio, {
  ...options,
  allowedCallbackOrigins: ['https://app.example.com/'],
});

export const createConnectLinkWithoutAllowlist = new Composio(components.composio, options).api()
  .createConnectLink;

export const {
  createConnectLink,
  syncConnection,
  syncUserConnections,
  listConnections,
  disconnectAccount,
  listTriggerEvents,
} = composio.api();

/** Builds the AI SDK tool set and runs one tool, the way an agent step would. */
export const runAgentTool = internalActionGeneric({
  args: {
    userId: v.string(),
    config: v.optional(sessionConfig),
    sessionId: v.optional(v.string()),
    toolSlug: v.string(),
    input: v.any(),
    maxOutputChars: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const pendingCalls: PendingSessionToolCall[] = [];
    const tools = await composio.getTools(ctx, {
      userId: args.userId,
      jsonSchema,
      onInputRequired: call => {
        pendingCalls.push(call);
      },
      ...(args.config !== undefined && { config: args.config }),
      ...(args.sessionId !== undefined && { sessionId: args.sessionId }),
      ...(args.maxOutputChars !== undefined && { maxOutputChars: args.maxOutputChars }),
    });
    const tool = tools[args.toolSlug];

    if (!tool) throw new Error(`Missing tool ${args.toolSlug}`);

    const output = await tool.execute(args.input);
    const pending = pendingCalls[0];

    return {
      toolNames: Object.keys(tools).sort(),
      schemaJson: JSON.stringify(tool.inputSchema.jsonSchema),
      outputJson: JSON.stringify(output),
      ...(pending && {
        resumed: await composio.resumeSessionTool(ctx, pending, {
          question_1: { action: 'accept' },
        }),
      }),
    };
  },
});

export const executeDirect = internalActionGeneric({
  args: { toolSlug: v.string(), userId: v.string(), arguments: v.any() },
  handler: async (ctx, args) => {
    const result = await composio.executeTool(ctx, args);

    return { ...result, data: JSON.stringify(result.data) };
  },
});

export const missingIdentify = new Composio(components.composio, { apiKey: 'k' }).api()
  .listConnections;

/** Seeds an ACTIVE connection the way a verified `activated` webhook would. */
export const seedConnection = internalMutationGeneric({
  args: { userId: v.string(), connectedAccountId: v.string() },
  handler: async (ctx, args) => {
    await ctx.runMutation(components.composio.webhooks.recordWebhookEvent, {
      webhookId: `seed_${args.connectedAccountId}`,
      eventType: 'composio.connected_account.activated',
      userId: args.userId,
      connectedAccountId: args.connectedAccountId,
      toolkitSlug: 'gmail',
      payloadJson: '{}',
    });
  },
});
