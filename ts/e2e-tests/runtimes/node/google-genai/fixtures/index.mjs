import { Composio } from '@composio/core';
import { GoogleProvider } from '@composio/google';
import { FunctionCallingConfigMode, GoogleGenAI } from '@google/genai';

const MODEL = 'gemini-4-neon';
const userId = 'google-genai-e2e';

// A stalled model request fails its attempt after 60 s and is retried, rather
// than hanging the suite.
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { timeout: 60_000, retryOptions: { attempts: 3 } },
});
const composio = new Composio({ provider: new GoogleProvider() });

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

const MAX_TURNS = 6;

async function run(label, { tools, target, prompt, fixedCall }) {
  const contents = [{ role: 'user', parts: [{ text: prompt }] }];
  const calls = [];
  const responses = [];
  for (let turn = 0; turn < MAX_TURNS; turn++) {
    const response = await ai.models.generateContent({
      model: MODEL,
      contents,
      config: {
        tools: [{ functionDeclarations: tools }],
        // ANY on the first turn: the model must call a tool, so every run goes
        // through executeToolCall. AUTO afterwards lets it finish and reply.
        toolConfig: {
          functionCallingConfig: {
            mode: turn === 0 ? FunctionCallingConfigMode.ANY : FunctionCallingConfigMode.AUTO,
          },
        },
      },
    });
    const functionCalls = response.functionCalls ?? [];
    if (functionCalls.length === 0) {
      const fixed = summarize(
        fixedCall.name,
        JSON.parse(await composio.provider.executeToolCall(target, fixedCall))
      );
      console.log(
        `${label} ${JSON.stringify({ calls, responses, fixed, text: response.text ?? '' })}`
      );
      return;
    }
    contents.push(response.candidates[0].content);
    const parts = [];
    for (const call of functionCalls) {
      calls.push({ name: call.name, args: call.args });
      const output = JSON.parse(
        await composio.provider.executeToolCall(target, { name: call.name, args: call.args ?? {} })
      );
      responses.push(summarize(call.name, output));
      parts.push({ functionResponse: { id: call.id, name: call.name, response: output } });
    }
    contents.push({ role: 'user', parts });
  }
  throw new Error(`${label}: the model was still calling tools after ${MAX_TURNS} turns`);
}

await run('DIRECT', {
  tools: await composio.tools.get(userId, { tools: ['HACKERNEWS_GET_USER'] }),
  target: userId,
  prompt:
    "Use HACKERNEWS_GET_USER to look up the Hacker News user 'pg', then tell me their karma in one sentence.",
  fixedCall: DIRECT_CALL,
});

// Hacker News needs no connected account.
const session = await composio.create(userId, { toolkits: ['hackernews'] });
await run('SESSION', {
  tools: await session.tools(),
  target: session,
  prompt:
    "Use your tools to look up the Hacker News user 'pg', then tell me their karma in one sentence.",
  fixedCall: SESSION_CALL,
});
