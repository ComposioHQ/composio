import { appendFileSync, closeSync, existsSync, openSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TanStackAIProvider } from '@composio/tanstack-ai';
import { chat } from '@tanstack/ai';
import { fakeText } from '@tanstack/ai/testing';

const tool = (slug, properties) => ({
  slug,
  name: slug,
  description: `Runs ${slug}`,
  inputParameters: { type: 'object', properties, required: [] },
  tags: [],
});

export const MULTI = 'COMPOSIO_MULTI_EXECUTE_TOOL';

const TOOLS = [
  tool('GMAIL_SEND_EMAIL', { to: { type: 'string' } }),
  tool(MULTI, {
    tools: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          tool_slug: { type: 'string' },
          arguments: { type: 'object', additionalProperties: true },
        },
        required: ['tool_slug'],
      },
    },
  }),
];

// One answer per call across processes: the first process to create the
// claim file wins.
const fileStore = dir => ({
  claim: id => {
    try {
      closeSync(openSync(join(dir, `claim-${id}`), 'wx'));
      return true;
    } catch (error) {
      if (error.code === 'EEXIST') return false;
      throw error;
    }
  },
  has: id => existsSync(join(dir, `claim-${id}`)),
});

// Every process signs with the same secret and records answers in the same
// directory, as several servers behind one conversation would.
const createProvider = dir =>
  new TanStackAIProvider({
    requireApproval: ['GMAIL_SEND_EMAIL'],
    approvals: { secret: process.env.APPROVAL_SECRET, store: fileStore(dir) },
  });

const executedLog = dir => join(dir, 'executed.jsonl');

// Stands in for Composio: records each call it receives, in every process.
const fakeExecutor = dir => async (slug, args) => {
  appendFileSync(executedLog(dir), `${JSON.stringify({ pid: process.pid, slug, args })}\n`);
  return { data: { ok: true }, error: null, successful: true };
};

export const readExecuted = dir =>
  existsSync(executedLog(dir))
    ? readFileSync(executedLog(dir), 'utf8')
        .trim()
        .split('\n')
        .map(line => JSON.parse(line))
    : [];

export const userMessage = { role: 'user', content: 'Send the report' };

export const assistantCalling = calls => ({
  role: 'assistant',
  content: null,
  toolCalls: calls.map(call => ({
    id: call.id,
    type: 'function',
    function: { name: call.name, arguments: JSON.stringify(call.input) },
  })),
});

/** Runs one chat() turn with a fresh provider and returns what a server would stream back. */
export async function runTurn({ dir, threadId, responses, messages = [userMessage], ...rest }) {
  const model = fakeText();
  model.setResponses(responses);
  const chunks = [];
  for await (const chunk of chat({
    adapter: model,
    messages,
    threadId,
    tools: createProvider(dir).wrapTools(TOOLS, fakeExecutor(dir)),
    ...rest,
  })) {
    chunks.push(chunk);
  }
  const finished = chunks.filter(chunk => chunk.type === 'RUN_FINISHED').at(-1);
  if (!finished) throw new Error('The run did not finish');
  return {
    runId: finished.runId,
    // The interrupts go through JSON, as they would on the wire to a browser.
    interrupts: JSON.parse(
      JSON.stringify(finished.outcome?.type === 'interrupt' ? finished.outcome.interrupts : [])
    ),
    results: chunks
      .filter(chunk => chunk.type === 'TOOL_CALL_RESULT')
      .map(chunk => ({ toolCallId: chunk.toolCallId, content: chunk.content })),
  };
}
