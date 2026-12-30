import { describe, expect, it, vi } from 'vitest';
import type { ExecuteToolFn, Tool } from '@composio/core';
import { chat, type ModelMessage, type TextOptions } from '@tanstack/ai';
import { fakeText } from '@tanstack/ai/testing';
import { TanStackAIProvider } from '../src';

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

describe('@tanstack/ai chat loop', () => {
  it('declares the tool to the model, runs its call through Composio, and returns the result', async () => {
    const execute = vi.fn<ExecuteToolFn>().mockResolvedValue(weather);
    const requests: TextOptions[] = [];
    const model = fakeText();

    model.setResponses([
      ({ request }) => {
        requests.push(request);
        return { toolCalls: [{ id: 'call_1', name: 'GET_WEATHER', input: { city: 'Rome' } }] };
      },
      ({ request }) => {
        requests.push(request);
        return { text: 'It is 21 degrees in Rome.' };
      },
    ]);

    const result = await chat({
      adapter: model,
      messages: [{ role: 'user', content: 'What is the weather in Rome?' }],
      threadId: 'thread_1',
      tools: new TanStackAIProvider().wrapTools([getWeather], execute),
      stream: false,
    });

    expect(requests[0]?.tools).toEqual([
      expect.objectContaining({
        name: 'GET_WEATHER',
        description: 'Get the current weather for a city',
        inputSchema: { ...getWeather.inputParameters, additionalProperties: false },
      }),
    ]);
    expect(execute).toHaveBeenCalledExactlyOnceWith(
      'GET_WEATHER',
      { city: 'Rome' },
      { onInputRequired: expect.any(Function) }
    );
    const toolMessages = (requests[1]?.messages ?? []).filter(
      (message: ModelMessage) => message.role === 'tool'
    );

    expect(toolMessages).toEqual([
      expect.objectContaining({ toolCallId: 'call_1', content: JSON.stringify(weather) }),
    ]);
    expect(result.text).toBe('It is 21 degrees in Rome.');
  });
});
