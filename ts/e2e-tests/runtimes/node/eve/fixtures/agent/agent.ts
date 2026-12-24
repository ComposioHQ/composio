import { defineAgent } from 'eve';
import { mockModel } from 'eve/evals';

type ToolResult = { toolName?: string; name?: string; output?: unknown };

const call = (name: string) => ({
  toolCalls: [{ name, input: { to: '+15551234567', text: 'hi' } }],
});
const called = (results: readonly ToolResult[], name: string) =>
  results.some(result => (result.toolName ?? result.name) === name);

// The first user message picks the scenario; tool results drive each step.
export default defineAgent({
  model: mockModel(({ lastUserMessage, userMessages, toolResults }) => {
    const scenario = String(userMessages[0] ?? '');
    const summary = `done: ${toolResults.map(result => JSON.stringify(result.output)).join(' | ')}`;

    if (scenario.startsWith('restart')) {
      return called(toolResults, 'LOCAL_IMESSAGE_SEND') ? summary : call('LOCAL_IMESSAGE_SEND');
    }

    if (!called(toolResults, 'GITHUB_GET_REPOSITORY')) return call('GITHUB_GET_REPOSITORY');

    if (scenario.startsWith('steer') && !String(lastUserMessage).startsWith('join')) {
      return 'no steering message arrived';
    }

    return called(toolResults, 'GMAIL_SEND_EMAIL') ? summary : call('GMAIL_SEND_EMAIL');
  }),
});
