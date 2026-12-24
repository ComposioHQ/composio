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

// A stalled model request fails its attempt after 60 s and is retried, rather
// than hanging the suite.
const HTTP_OPTIONS = { timeout: 60_000, retryOptions: { attempts: 3 } };

// A Hacker News tool answers directly; COMPOSIO_MULTI_EXECUTE_TOOL nests one
// result per tool it ran.
const summarize = (name, response) => ({
  name,
  successful: response?.successful,
  error: response?.error ?? null,
  results: (name === 'COMPOSIO_MULTI_EXECUTE_TOOL'
    ? (response?.data?.results ?? [])
    : [{ tool_slug: name, response }]
  ).map(item => ({
    slug: item.tool_slug,
    successful: item.response?.successful === true && !item.error,
    error: item.error ?? item.response?.error ?? null,
    payloadBytes: JSON.stringify(item.response?.data ?? null).length,
  })),
});

// The Hacker News data check runs these fixed calls rather than the calls the
// model picks, so it does not depend on the slug and arguments the model sends.
const GET_PG = { tool_slug: 'HACKERNEWS_GET_USER', arguments: { username: 'pg' } };
const DIRECT_CALL = { name: GET_PG.tool_slug, args: GET_PG.arguments };
const SESSION_CALL = {
  name: 'COMPOSIO_MULTI_EXECUTE_TOOL',
  args: {
    tools: [GET_PG],
    thought: "Look up the Hacker News user 'pg'.",
    sync_response_to_workbench: false,
  },
};

async function run(label, tools, prompt, fixedCall) {
  const agent = new LlmAgent({
    name: 'hackernews_assistant',
    model: MODEL,
    instruction: 'You are a helpful assistant. Use your tools to answer.',
    tools,
    generateContentConfig: { httpOptions: HTTP_OPTIONS },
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

  // The wrapped tool the agent would call, run directly with fixed arguments.
  const tool = tools.find(candidate => candidate.name === fixedCall.name);
  const fixed = summarize(fixedCall.name, await tool.runAsync({ args: fixedCall.args }));

  console.log(`${label} ${JSON.stringify({ calls, responses, errors, fixed, text })}`);
}

await run(
  'DIRECT',
  await composio.tools.get(userId, { tools: ['HACKERNEWS_GET_USER'] }),
  "Use HACKERNEWS_GET_USER to look up the Hacker News user 'pg', then tell me their karma in one sentence.",
  DIRECT_CALL
);

// Hacker News needs no connected account.
const session = await composio.create(userId, { toolkits: ['hackernews'] });
await run(
  'SESSION',
  await session.tools(),
  "Use your tools to look up the Hacker News user 'pg', then tell me their karma in one sentence.",
  SESSION_CALL
);
