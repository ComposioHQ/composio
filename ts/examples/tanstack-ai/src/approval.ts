/**
 * Approve a tool call, then resume the run
 *
 * Runs without API keys: a scripted model (`fakeText` from `@tanstack/ai/testing`)
 * stands in for the LLM, and a fake executor stands in for Composio.
 *
 * 1. In one step, the model stars a GitHub repository and looks up a Hacker
 *    News user. The star is listed in `requireApproval`, so it pauses. The
 *    lookup runs.
 * 2. The run finishes with an interrupt. `readComposioApproval` reads it and
 *    `approve()` or `deny()` builds the answer.
 * 3. A second `chat()` call resumes the run with that answer. An approved star
 *    runs once; a denied one never reaches Composio.
 *
 * Run: pnpm start:approval
 */
import type { ExecuteToolFn, Tool } from '@composio/core';
import { TanStackAIProvider } from '@composio/tanstack-ai';
import { type ComposioApproval, readComposioApproval } from '@composio/tanstack-ai/client';
import { chat, type ModelMessage, type StreamChunk } from '@tanstack/ai';
import { fakeText } from '@tanstack/ai/testing';

const STAR = 'GITHUB_STAR_A_REPOSITORY_FOR_THE_AUTHENTICATED_USER';
const GET_USER = 'HACKERNEWS_GET_USER';
const THREAD_ID = 'thread_1';

// A real app gets these from `session.tools()`.
const tools: Tool[] = [
  {
    slug: STAR,
    name: 'Star a repository',
    description: 'Stars a GitHub repository for the authenticated user',
    inputParameters: {
      type: 'object',
      properties: { owner: { type: 'string' }, repo: { type: 'string' } },
      required: ['owner', 'repo'],
    },
  },
  {
    slug: GET_USER,
    name: 'Get a Hacker News user',
    description: 'Looks up a Hacker News user by username',
    inputParameters: {
      type: 'object',
      properties: { username: { type: 'string' } },
      required: ['username'],
    },
  },
];

const calls = [
  { id: 'call_star', name: STAR, input: { owner: 'composiohq', repo: 'composio' } },
  { id: 'call_read', name: GET_USER, input: { username: 'pg' } },
];

const question: ModelMessage = {
  role: 'user',
  content: "Star composiohq/composio on GitHub and look up the Hacker News user 'pg'",
};

// The assistant message that made the calls, as the client keeps it in its history.
const assistantCalls: ModelMessage = {
  role: 'assistant',
  content: null,
  toolCalls: calls.map(call => ({
    id: call.id,
    type: 'function',
    function: { name: call.name, arguments: JSON.stringify(call.input) },
  })),
};

export interface ApprovalExampleRun {
  /** The approval prompt the first run paused on. */
  approval: ComposioApproval;
  /** IDs of the interrupts the first run finished with. */
  interruptIds: string[];
  /** Tool results from the first run, by tool call ID. */
  firstResults: Record<string, string>;
  /** Tool results from the resumed run, by tool call ID. */
  resumedResults: Record<string, string>;
  /** Slugs the executor ran, in order. */
  executed: string[];
  /** The model's reply after the resumed run. */
  reply: string;
}

/** Runs one `chat()` turn to the end and reads what it produced. */
async function runTurn(stream: AsyncIterable<StreamChunk>) {
  const results: Record<string, string> = {};

  let reply = '';
  let finished: Extract<StreamChunk, { type: 'RUN_FINISHED' }> | undefined;

  for await (const chunk of stream) {
    if (chunk.type === 'TOOL_CALL_RESULT') {
      const { content } = chunk;

      results[chunk.toolCallId] = typeof content === 'string' ? content : JSON.stringify(content);
    }

    if (chunk.type === 'TEXT_MESSAGE_CONTENT') reply += chunk.delta;

    if (chunk.type === 'RUN_FINISHED') finished = chunk;
  }

  if (!finished) throw new Error('The run did not finish');

  const interrupts = finished.outcome?.type === 'interrupt' ? finished.outcome.interrupts : [];

  return { runId: finished.runId, interrupts, results, reply };
}

export async function runApprovalExample(
  answer: 'approve' | 'deny' = 'approve'
): Promise<ApprovalExampleRun> {
  // Stands in for Composio: records each call and echoes its arguments.
  const executed: string[] = [];

  const execute: ExecuteToolFn = async (slug, args) => {
    executed.push(slug);
    return { data: { slug, args }, error: null, successful: true };
  };

  // Keep one provider instance for both turns: by default it signs approval
  // tickets with a key held in memory.
  const provider = new TanStackAIProvider({ requireApproval: [STAR] });
  const wrappedTools = provider.wrapTools(tools, execute);
  // Turn 1: the model calls both tools. The read runs; the star pauses.
  const firstModel = fakeText();

  firstModel.setResponses([{ toolCalls: calls }]);
  const first = await runTurn(
    chat({ adapter: firstModel, messages: [question], threadId: THREAD_ID, tools: wrappedTools })
  );
  const [interrupt] = first.interrupts;
  const approval = interrupt && readComposioApproval(interrupt);

  if (!interrupt || !approval) throw new Error('The first run did not pause for approval');

  // In a browser, show approval.message and approval.calls and pass the answer
  // to interrupt.resolveInterrupt(). Here the answer is scripted.
  const payload = answer === 'approve' ? approval.approve() : approval.deny('Not this repository');
  // Turn 2: resume the paused run. Send back the result of every call that
  // already ran, so only the paused call runs now.
  const resumedModel = fakeText();

  resumedModel.setResponses([{ text: 'pg is Paul Graham, a co-founder of Y Combinator.' }]);
  const history: ModelMessage[] = [
    question,
    assistantCalls,
    ...Object.entries(first.results).map(([toolCallId, content]): ModelMessage => ({
      role: 'tool',
      toolCallId,
      content,
    })),
  ];
  const resumed = await runTurn(
    chat({
      adapter: resumedModel,
      messages: history,
      threadId: THREAD_ID,
      tools: wrappedTools,
      parentRunId: first.runId,
      resume: [{ interruptId: interrupt.id, status: 'resolved', payload }],
    })
  );

  return {
    approval,
    interruptIds: first.interrupts.map(({ id }) => id),
    firstResults: first.results,
    resumedResults: resumed.results,
    executed,
    reply: resumed.reply,
  };
}

if (import.meta.main) {
  const answer = process.argv.includes('--deny') ? 'deny' : 'approve';
  const run = await runApprovalExample(answer);

  console.log('Turn 1');

  for (const [id, result] of Object.entries(run.firstResults)) {
    console.log(`  ${id} result: ${result}`);
  }

  console.log(`  Paused ${run.interruptIds.join(', ')}: ${run.approval.message}`);

  for (const call of run.approval.calls) {
    console.log(`    ${call.slug} ${JSON.stringify(call.arguments ?? {})}`);
  }

  console.log(`Answer: ${answer}`);

  console.log('Turn 2');

  for (const [id, result] of Object.entries(run.resumedResults)) {
    console.log(`  ${id} result: ${result}`);
  }

  console.log(`  Model: ${run.reply}`);
  console.log(`Composio ran: ${run.executed.join(', ')}`);
}
