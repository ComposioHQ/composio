import { Composio, normalizeToolArguments } from '@composio/core';
import { OpenAIResponsesProvider } from '@composio/openai';
import OpenAI from 'openai';

const MODEL = 'gpt-6.1-terra';
const USER_ID = 'example-user';
const MAX_STEPS = 10;

export interface ToolRouterHackerNewsAgentEnvironment {
  COMPOSIO_API_KEY?: string;
  OPENAI_API_KEY?: string;
}

function requireKey(
  env: ToolRouterHackerNewsAgentEnvironment,
  name: keyof ToolRouterHackerNewsAgentEnvironment
): string {
  const value = env[name];

  if (!value) {
    throw new Error(`${name} is required to run the HackerNews agent.`);
  }

  return value;
}

export async function runToolRouterHackerNewsAgent(
  env: ToolRouterHackerNewsAgentEnvironment
): Promise<string> {
  const composioApiKey = requireKey(env, 'COMPOSIO_API_KEY');
  const openaiApiKey = requireKey(env, 'OPENAI_API_KEY');
  const openai = new OpenAI({
    apiKey: openaiApiKey,
    maxRetries: 1,
    timeout: 60_000,
  });
  const composio = new Composio({
    apiKey: composioApiKey,
    provider: new OpenAIResponsesProvider(),
  });
  const session = await composio.sessions.create(USER_ID, {
    toolkits: ['hackernews'],
  });
  const tools = await session.tools();
  const instructions =
    'You are a helpful assistant. Use the available Composio tools to search for and read HackerNews data before answering.';

  let input: OpenAI.Responses.ResponseInput = [
    {
      role: 'user',
      content: 'What are the current top 3 HackerNews stories? Give me their titles.',
    },
  ];
  let previousResponseId: string | undefined;

  let hasSuccessfulToolExecution = false;

  for (let step = 0; step < MAX_STEPS; step += 1) {
    let toolChoice: 'auto' | 'required' = 'auto';

    if (!hasSuccessfulToolExecution) {
      toolChoice = 'required';
    }

    const response = await openai.responses.create({
      model: MODEL,
      instructions,
      input,
      tools,
      tool_choice: toolChoice,
      previous_response_id: previousResponseId,
    });
    const toolCalls = response.output.filter(item => item.type === 'function_call');

    if (!toolCalls.length) {
      if (!hasSuccessfulToolExecution) {
        throw new Error('Agent returned without successfully executing a Composio tool.');
      }

      const text = response.output_text.trim();

      if (!text) {
        throw new Error('Agent returned empty output — expected a non-empty response.');
      }

      return text;
    }

    previousResponseId = response.id;
    input = [];

    for (const toolCall of toolCalls) {
      const result = await session.execute(
        toolCall.name,
        normalizeToolArguments(toolCall.arguments, toolCall.name)
      );

      if (!result.error) {
        hasSuccessfulToolExecution = true;
      }

      input.push({
        type: 'function_call_output',
        call_id: toolCall.call_id,
        output: JSON.stringify(result),
      });
    }
  }

  throw new Error(`Agent exceeded the ${MAX_STEPS}-step tool-call budget.`);
}
