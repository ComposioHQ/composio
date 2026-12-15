import { Composio, type ExecuteToolFn, type Tool } from '@composio/core';
import {
  TanStackAIProvider,
  inMemoryStore,
  type TanStackAIToolCollection,
} from '@composio/tanstack-ai';
import { readComposioApproval, type ComposioApprovalAnswer } from '@composio/tanstack-ai/client';
import { chat, type StreamChunk } from '@tanstack/ai';
import { fakeText } from '@tanstack/ai/testing';

// Type-only: the packed provider's tools must be accepted by the installed
// @tanstack/ai chat(), and the client helper must read its interrupts.
export async function check(tools: Tool[], execute: ExecuteToolFn) {
  const provider = new TanStackAIProvider({
    requireApproval: ['GMAIL_SEND_EMAIL'],
    approvals: { secret: 'shared', store: inMemoryStore(), ttlSeconds: 60 },
  });
  const composio = new Composio({ provider });
  const session = await composio.create('user', { toolkits: ['gmail'] });
  const sessionTools: TanStackAIToolCollection = await session.tools();
  const wrapped: TanStackAIToolCollection = provider.wrapTools(tools, execute);
  const answers: ComposioApprovalAnswer[] = [];

  // SAFETY: chat() streams chunks unless it is called with stream: false.
  for await (const chunk of chat({
    adapter: fakeText(),
    messages: [{ role: 'user', content: 'Email Priya' }],
    threadId: 'thread_1',
    tools: [...wrapped, ...sessionTools],
  }) as AsyncIterable<StreamChunk>) {
    if (chunk.type !== 'RUN_FINISHED' || chunk.outcome?.type !== 'interrupt') continue;

    for (const interrupt of chunk.outcome.interrupts) {
      const approval = readComposioApproval(interrupt);

      if (approval) answers.push(approval.approve(), approval.deny('Wrong recipient'));
    }
  }

  return answers;
}
