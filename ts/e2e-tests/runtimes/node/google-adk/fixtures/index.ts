import { Composio } from '@composio/core';
import { GoogleAdkProvider, type GoogleAdkToolCollection } from '@composio/google-adk';
import { LlmAgent, type BaseTool } from '@google/adk';

// Type-only: the packed provider's tools must be accepted by the installed
// @google/adk, for both directly fetched tools and session tools.
export async function check() {
  const composio = new Composio({ provider: new GoogleAdkProvider() });
  const tools: GoogleAdkToolCollection = await composio.tools.get('user', {
    tools: ['HACKERNEWS_GET_USER'],
  });
  const session = await composio.create('user', { toolkits: ['hackernews'] });
  const sessionTools: BaseTool[] = await session.tools();

  return new LlmAgent({
    name: 'assistant',
    model: 'gemini-4-neon',
    tools: [...tools, ...sessionTools],
  });
}
