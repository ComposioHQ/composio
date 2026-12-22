import { openai } from '@ai-sdk/openai';
import { Agent, getThreadMetadata } from '@convex-dev/agent';
import { jsonSchema, stepCountIs, tool } from 'ai';
import { v } from 'convex/values';
import { components } from './_generated/api';
import { action, mutation, type ActionCtx, type MutationCtx } from './_generated/server';
import { composio } from './composio';

const agent = new Agent(components.agent, {
  name: 'Assistant',
  languageModel: openai('gpt-6.2-sol'),
  instructions:
    'You help the user get things done in their apps. If an app is not connected yet, ' +
    'share the connect link and ask the user to come back once they have finished.',
});

// The app's own tools. Spread them before the Composio tools below so both
// sets reach the model.
const myTools = {
  currentTime: tool({
    description: 'Returns the current time as an ISO 8601 string.',
    inputSchema: jsonSchema<Record<string, never>>({ type: 'object', properties: {} }),
    execute: async () => new Date().toISOString(),
  }),
};

const requireUserId = async (ctx: ActionCtx | MutationCtx): Promise<string> => {
  const identity = await ctx.auth.getUserIdentity();

  if (!identity) throw new Error('Not authenticated');

  return identity.subject;
};

export const createThread = mutation({
  args: {},
  returns: v.string(),
  handler: async ctx => {
    const userId = await requireUserId(ctx);
    const { threadId } = await agent.createThread(ctx, { userId });

    return threadId;
  },
});

export const chat = action({
  args: { threadId: v.string(), prompt: v.string() },
  returns: v.string(),
  handler: async (ctx, { threadId, prompt }): Promise<string> => {
    const userId = await requireUserId(ctx);
    const metadata = await getThreadMetadata(ctx, components.agent, { threadId });

    if (metadata.userId !== userId) throw new Error('Thread not found');

    // Tool Router tools for this user: they search for the right tool, run
    // it, and return a connect link when the app is not connected yet.
    //
    // Do not pass `manageConnections.waitForConnections` or call
    // `waitForConnections` here. Waiting for the user to finish OAuth
    // outlasts an action's time limit. The agent sends the connect link and
    // ends the turn; the next `chat` call picks up the new connection.
    const composioTools = await composio.getTools(ctx, { userId, jsonSchema });
    const { thread } = await agent.continueThread(ctx, { threadId, userId });
    const result = await thread.generateText({
      prompt,
      tools: { ...myTools, ...composioTools },
      // Leave room for search, connect, and execute steps.
      stopWhen: stepCountIs(8),
    });

    return result.text;
  },
});
