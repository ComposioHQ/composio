import { chat } from '@tanstack/ai';
import { fakeText } from '@tanstack/ai/testing';
import { TanStackAIProvider, type TanStackAITool } from '../src';
import { providerSchemaContract, recordingExecutor } from '../../test/schema-contract';

// The schema the provider declares. chat() hands it to the model adapter
// without `$schema`, which model APIs ignore.
const declared = (wrapped: TanStackAITool) =>
  wrapped.inputSchema?.['~standard'].jsonSchema.input({ target: 'draft-2020-12' });

providerSchemaContract('typescript/tanstack-ai', tool => {
  const recorder = recordingExecutor();
  const wrapped = new TanStackAIProvider().wrapTool(tool, recorder.execute);

  return {
    schema: declared(wrapped),
    invoke: args =>
      recorder.observe(async () =>
        wrapped.execute?.(args, { toolCallId: 'call_1', emitCustomEvent: () => {} })
      ),
  };
});

// chat() can check and rewrite the arguments before the provider sees them,
// so run every case through it too.
providerSchemaContract('typescript/tanstack-ai through chat()', tool => {
  const recorder = recordingExecutor();
  const wrapped = new TanStackAIProvider().wrapTool(tool, recorder.execute);

  return {
    schema: declared(wrapped),
    invoke: args =>
      recorder.observe(async () => {
        const model = fakeText();

        model.setResponses([
          { toolCalls: [{ id: 'call_1', name: tool.slug, input: args }] },
          { text: 'Done.' },
        ]);
        return chat({
          adapter: model,
          messages: [{ role: 'user', content: 'Run the tool.' }],
          threadId: 'thread_1',
          tools: [wrapped],
          stream: false,
        });
      }),
  };
});
