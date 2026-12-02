import { Composio } from '@composio/core';
import { GoogleProvider } from '@composio/google';
import { GoogleGenAI } from '@google/genai';

const MODEL = 'gemini-4-neon';
const MAX_TURNS = 6;
const userId = 'google-genai-e2e';

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const composio = new Composio({ provider: new GoogleProvider() });

// A Hacker News tool answers directly; COMPOSIO_MULTI_EXECUTE_TOOL nests one
// result per tool it ran.
const summarize = (name, response) => ({
  name,
  successful: response.successful,
  error: response.error,
  results: (name === 'COMPOSIO_MULTI_EXECUTE_TOOL'
    ? (response.data?.results ?? [])
    : [{ tool_slug: name, response }]
  ).map(item => ({
    slug: item.tool_slug,
    successful: item.response?.successful === true && !item.error,
    payloadBytes: JSON.stringify(item.response?.data ?? null).length,
  })),
});

async function run(label, tools, target, prompt) {
  const contents = [{ role: 'user', parts: [{ text: prompt }] }];
  const calls = [];
  const responses = [];
  for (let turn = 0; turn < MAX_TURNS; turn++) {
    const response = await ai.models.generateContent({
      model: MODEL,
      contents,
      config: { tools: [{ functionDeclarations: tools }] },
    });
    const functionCalls = response.functionCalls ?? [];
    if (functionCalls.length === 0) {
      console.log(`${label} ${JSON.stringify({ calls, responses, text: response.text ?? '' })}`);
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

await run(
  'DIRECT',
  await composio.tools.get(userId, { tools: ['HACKERNEWS_GET_USER'] }),
  userId,
  "Use HACKERNEWS_GET_USER to look up the Hacker News user 'pg', then tell me their karma in one sentence."
);

// Hacker News needs no connected account.
const session = await composio.create(userId, { toolkits: ['hackernews'] });
await run(
  'SESSION',
  await session.tools(),
  session,
  "Use your tools to look up the Hacker News user 'pg', then tell me their karma in one sentence."
);
