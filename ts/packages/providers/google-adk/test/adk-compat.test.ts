import { describe, expect, it, vi } from 'vitest';
import type { ExecuteToolFn, Tool } from '@composio/core';
import {
  BaseLlm,
  InMemoryRunner,
  LlmAgent,
  type Event,
  type LlmRequest,
  type LlmResponse,
} from '@google/adk';
import { GoogleAdkProvider } from '../src';

const getWeather: Tool = {
  slug: 'GET_WEATHER',
  name: 'Get weather',
  description: 'Get the current weather for a city',
  inputParameters: {
    type: 'object',
    properties: { city: { type: 'string', description: 'City name' } },
    required: ['city'],
  },
  tags: [],
};

const weather = { data: { temp: 21 }, error: null, successful: true };

/** A model that answers each turn with the next scripted reply and records what it was sent. */
class ScriptedLlm extends BaseLlm {
  readonly requests: LlmRequest[] = [];

  constructor(private readonly replies: LlmResponse[]) {
    super({ model: 'scripted' });
  }

  async *generateContentAsync(request: LlmRequest): AsyncGenerator<LlmResponse, void> {
    this.requests.push(request);
    const reply = this.replies[this.requests.length - 1];

    if (!reply) throw new Error(`no scripted reply for turn ${this.requests.length}`);

    yield reply;
  }

  async connect(): Promise<never> {
    throw new Error('live connections are not scripted');
  }
}

async function runAgent(agent: LlmAgent, text: string): Promise<Event[]> {
  const runner = new InMemoryRunner({ agent, appName: 'composio' });
  const session = await runner.sessionService.createSession({
    appName: 'composio',
    userId: 'user_1',
  });
  const events: Event[] = [];

  for await (const event of runner.runAsync({
    userId: 'user_1',
    sessionId: session.id,
    newMessage: { role: 'user', parts: [{ text }] },
  })) {
    events.push(event);
  }

  return events;
}

describe('@google/adk agent loop', () => {
  it('declares the tool to the model, runs its call through Composio, and returns the result', async () => {
    const execute = vi.fn<ExecuteToolFn>().mockResolvedValue(weather);
    const model = new ScriptedLlm([
      {
        content: {
          role: 'model',
          parts: [{ functionCall: { id: 'call_1', name: 'GET_WEATHER', args: { city: 'Rome' } } }],
        },
      },
      { content: { role: 'model', parts: [{ text: 'It is 21 degrees in Rome.' }] } },
    ]);
    const agent = new LlmAgent({
      name: 'assistant',
      model,
      instruction: 'Use the tools.',
      tools: new GoogleAdkProvider().wrapTools([getWeather], execute),
    });
    const events = await runAgent(agent, 'What is the weather in Rome?');

    expect(model.requests[0]?.config?.tools).toContainEqual({
      functionDeclarations: [
        {
          name: 'GET_WEATHER',
          description: 'Get the current weather for a city',
          parametersJsonSchema: { ...getWeather.inputParameters, additionalProperties: false },
        },
      ],
    });
    expect(execute).toHaveBeenCalledExactlyOnceWith('GET_WEATHER', { city: 'Rome' });
    const responses = events.flatMap(event =>
      (event.content?.parts ?? []).flatMap(part =>
        part.functionResponse ? [part.functionResponse] : []
      )
    );

    expect(responses).toEqual([
      expect.objectContaining({ name: 'GET_WEATHER', response: weather }),
    ]);
    expect(events.at(-1)?.content?.parts?.[0]?.text).toBe('It is 21 degrees in Rome.');
  });
});

// Runs only when GEMINI_API_KEY is set, e.g. `keyshroud run --only GEMINI_API_KEY -- pnpm test`.
describe.skipIf(!process.env.GEMINI_API_KEY)('live Gemini through ADK', () => {
  it('accepts JSON Schema declarations and calls the tool', async () => {
    const execute = vi.fn<ExecuteToolFn>().mockResolvedValue(weather);
    const searchIssues: Tool = {
      ...getWeather,
      slug: 'SEARCH_ISSUES',
      description: 'Search issues',
      inputParameters: {
        type: 'object',
        properties: {
          state: { type: 'string', enum: ['open', 'closed'], default: 'open' },
          labels: { type: 'array', items: { anyOf: [{ type: 'string' }, { type: 'null' }] } },
          filters: { properties: { since: { type: 'string', format: 'date-time' } } },
          metadata: { type: 'object', additionalProperties: true },
          channel: { const: 'email', examples: ['email'] },
          owner: { $ref: '#/$defs/Owner' },
        },
        required: ['owner'],
        additionalProperties: true,
        $defs: { Owner: { type: 'string', description: 'Repository owner' } },
      },
    };
    const agent = new LlmAgent({
      name: 'assistant',
      model: 'gemini-4-neon',
      instruction: 'Answer weather questions with the GET_WEATHER tool.',
      tools: new GoogleAdkProvider().wrapTools([getWeather, searchIssues], execute),
    });
    const events = await runAgent(agent, 'What is the weather in Rome? Use the tool.');

    expect(events.flatMap(event => (event.errorMessage ? [event.errorMessage] : []))).toEqual([]);
    expect(execute).toHaveBeenCalledWith('GET_WEATHER', { city: expect.stringMatching(/rome/i) });
  }, 60_000);
});
