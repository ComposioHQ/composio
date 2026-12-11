/**
 * TanStack AI Example
 *
 * Runs TanStack AI's `chat()` with the tools of a Composio session.
 *
 * Prerequisites:
 * 1. Set COMPOSIO_API_KEY and GEMINI_API_KEY in the .env file
 * 2. Run the example: pnpm start
 *
 * For the approve-and-resume flow, which needs no keys, run: pnpm start:approval
 */
import { Composio } from '@composio/core';
import { TanStackAIProvider } from '@composio/tanstack-ai';
import { chat } from '@tanstack/ai';
import { geminiText } from '@tanstack/ai-gemini';
import 'dotenv/config';

const userId = 'default';

const composio = new Composio({ provider: new TanStackAIProvider() });

// Hacker News needs no connected account, so the example runs without auth setup.
const session = await composio.create(userId, { toolkits: ['hackernews'] });
const tools = await session.tools();
console.log(`Fetched ${tools.length} tools: ${tools.map(tool => tool.name).join(', ')}`);

const stream = chat({
  adapter: geminiText('gemini-3.8-flash'),
  systemPrompts: ['You are a helpful assistant. Use Composio tools to take action.'],
  messages: [{ role: 'user', content: "Tell me about the Hacker News user 'pg'" }],
  threadId: session.sessionId,
  tools,
});

let answer = '';

for await (const chunk of stream) {
  if (chunk.type === 'TOOL_CALL_START') console.log(`Calling ${chunk.toolCallName}`);

  if (chunk.type === 'TEXT_MESSAGE_CONTENT') answer += chunk.delta;

  if (chunk.type === 'RUN_ERROR') throw new Error(chunk.message);
}

console.log(answer);
