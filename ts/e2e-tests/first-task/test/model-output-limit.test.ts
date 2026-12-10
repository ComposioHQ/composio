import { expect, test } from 'bun:test';
import { Effect } from 'effect';
import type { Provider } from '../src/config';
import { ModelClient } from '../src/services';
import {
  json,
  lookupTool,
  modelClient,
  modelOf,
  startStub,
  stubSource,
} from './fixtures/model/support';

const cases: ReadonlyArray<readonly [Provider, unknown]> = [
  [
    'anthropic',
    {
      id: 'msg-1',
      type: 'message',
      role: 'assistant',
      model: 'claude-haiku-5-5',
      usage: { input_tokens: 1, output_tokens: 32 },
      stop_reason: 'max_tokens',
      content: [{ type: 'tool_use', id: 'call-1', name: 'lookup_story', input: { rank: 1 } }],
    },
  ],
  [
    'openai',
    {
      id: 'resp-1',
      object: 'response',
      model: 'gpt-6.1-terra',
      status: 'incomplete',
      incomplete_details: { reason: 'max_output_tokens' },
      output: [
        {
          type: 'function_call',
          id: 'fc-1',
          call_id: 'call-1',
          name: 'lookup_story',
          arguments: '{"rank":1}',
          status: 'completed',
        },
      ],
    },
  ],
  [
    'gemini',
    {
      candidates: [
        {
          finishReason: 'MAX_TOKENS',
          content: { parts: [{ functionCall: { name: 'lookup_story', args: { rank: 1 } } }] },
        },
      ],
    },
  ],
  [
    'openrouter',
    {
      choices: [
        {
          finish_reason: 'length',
          message: {
            role: 'assistant',
            tool_calls: [
              { id: 'call-1', function: { name: 'lookup_story', arguments: '{"rank":1}' } },
            ],
          },
        },
      ],
    },
  ],
];

for (const [provider, response] of cases) {
  test(`${provider} reports the output limit even when the response contains a tool call`, async () => {
    const stub = startStub(() => json(response));

    try {
      const turn = await Effect.runPromise(
        Effect.gen(function* () {
          const client = yield* ModelClient;
          const conversation = yield* client.open({
            model: modelOf(provider),
            system: null,
            tools: [lookupTool],
            maxOutputTokens: 32,
          });

          return yield* conversation.user('Look up the first story');
        }).pipe(Effect.provide(modelClient(stubSource(stub.url))))
      );

      expect(turn.stop).toBe('max_tokens');
    } finally {
      await stub.stop();
    }
  });
}
