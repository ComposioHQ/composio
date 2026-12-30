/**
 * Google ADK Example
 *
 * Runs a Google ADK agent with the tools of a Composio session.
 *
 * Prerequisites:
 * 1. Set COMPOSIO_API_KEY and GEMINI_API_KEY in the .env file
 * 2. Run the example: pnpm start
 */
import { Composio } from '@composio/core';
import { GoogleAdkProvider } from '@composio/google-adk';
import { InMemoryRunner, LlmAgent, isFinalResponse } from '@google/adk';
import 'dotenv/config';

const userId = 'default';

const composio = new Composio({ provider: new GoogleAdkProvider() });

// Hacker News needs no connected account, so the example runs without auth setup.
const session = await composio.create(userId, { toolkits: ['hackernews'] });
const tools = await session.tools();
console.log(`Fetched ${tools.length} tools: ${tools.map(tool => tool.name).join(', ')}`);

const agent = new LlmAgent({
  name: 'hackernews_assistant',
  model: 'gemini-4-neon',
  instruction: 'You are a helpful assistant. Use Composio tools to take action.',
  tools,
});

const runner = new InMemoryRunner({ agent, appName: 'hackernews_assistant' });
const adkSession = await runner.sessionService.createSession({
  appName: 'hackernews_assistant',
  userId,
});

for await (const event of runner.runAsync({
  userId,
  sessionId: adkSession.id,
  newMessage: { role: 'user', parts: [{ text: "Tell me about the Hacker News user 'pg'" }] },
})) {
  for (const part of event.content?.parts ?? []) {
    if (part.functionCall) console.log(`Calling ${part.functionCall.name}`);
  }

  if (isFinalResponse(event) && event.content?.parts?.[0]?.text) {
    console.log(event.content.parts[0].text);
  }
}
