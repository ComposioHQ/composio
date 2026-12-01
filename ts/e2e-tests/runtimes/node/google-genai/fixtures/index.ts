import { Composio } from '@composio/core';
import { GoogleProvider, type GoogleGenAIToolCollection } from '@composio/google';
import { GoogleGenAI, type FunctionDeclaration } from '@google/genai';

// Type-only: the packed provider's tools and tool calls must line up with the
// installed @google/genai, for both user ID and session execution.
export async function check(ai: GoogleGenAI) {
  const composio = new Composio({ provider: new GoogleProvider() });
  const tools: GoogleGenAIToolCollection = await composio.tools.get('user', {
    tools: ['HACKERNEWS_GET_USER'],
  });
  const session = await composio.create('user', { toolkits: ['hackernews'] });
  const sessionTools: FunctionDeclaration[] = await session.tools();

  const response = await ai.models.generateContent({
    model: 'gemini-4-neon',
    contents: 'hello',
    config: { tools: [{ functionDeclarations: [...tools, ...sessionTools] }] },
  });
  const call = response.functionCalls?.[0];
  const functionCall = { name: call?.name ?? '', args: call?.args ?? {} };

  const direct: string = await composio.provider.executeToolCall('user', functionCall, {
    connectedAccountId: 'ca_example',
  });
  const viaSession: string = await composio.provider.executeToolCall(session, functionCall);
  return [direct, viaSession];
}
