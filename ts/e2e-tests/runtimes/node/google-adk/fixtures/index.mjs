import { Composio } from '@composio/core';
import { GoogleAdkProvider } from '@composio/google-adk';
import {
  InMemoryRunner,
  LlmAgent,
  getFunctionCalls,
  getFunctionResponses,
  isFinalResponse,
} from '@google/adk';

const MODEL = 'gemini-4-neon';
const APP_NAME = 'composio_e2e';
const userId = 'google-adk-e2e';

const composio = new Composio({ provider: new GoogleAdkProvider() });

// A Hacker News tool answers directly; COMPOSIO_MULTI_EXECUTE_TOOL nests one
// result per tool it ran.
const summarize = (name, response) => ({
  name,
  successful: response?.successful,
  error: response?.error,
  results: (name === 'COMPOSIO_MULTI_EXECUTE_TOOL'
    ? (response?.data?.results ?? [])
    : [{ tool_slug: name, response }]
  ).map(item => ({
    slug: item.tool_slug,
    successful: item.response?.successful === true && !item.error,
    payloadBytes: JSON.stringify(item.response?.data ?? null).length,
  })),
});

async function run(label, tools, prompt) {
  const agent = new LlmAgent({
    name: 'hackernews_assistant',
    model: MODEL,
    instruction: 'You are a helpful assistant. Use your tools to answer.',
    tools,
  });
  const runner = new InMemoryRunner({ agent, appName: APP_NAME });
  const session = await runner.sessionService.createSession({ appName: APP_NAME, userId });

  const calls = [];
  const responses = [];
  const errors = [];
  let text = '';
  for await (const event of runner.runAsync({
    userId,
    sessionId: session.id,
    newMessage: { role: 'user', parts: [{ text: prompt }] },
  })) {
    if (event.errorCode || event.errorMessage) {
      errors.push({ code: event.errorCode, message: event.errorMessage });
    }
    for (const call of getFunctionCalls(event)) calls.push({ name: call.name, args: call.args });
    for (const response of getFunctionResponses(event)) {
      responses.push(summarize(response.name, response.response));
    }
    if (isFinalResponse(event)) {
      text += (event.content?.parts ?? []).map(part => part.text ?? '').join('');
    }
  }
  console.log(`${label} ${JSON.stringify({ calls, responses, errors, text })}`);
}

await run(
  'DIRECT',
  await composio.tools.get(userId, { tools: ['HACKERNEWS_GET_USER'] }),
  "Use HACKERNEWS_GET_USER to look up the Hacker News user 'pg', then tell me their karma in one sentence."
);

// Hacker News needs no connected account.
const session = await composio.create(userId, { toolkits: ['hackernews'] });
await run(
  'SESSION',
  await session.tools(),
  "Use your tools to look up the Hacker News user 'pg', then tell me their karma in one sentence."
);
