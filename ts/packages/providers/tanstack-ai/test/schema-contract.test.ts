import { TanStackAIProvider } from '../src';
import { providerSchemaContract, recordingExecutor } from '../../test/schema-contract';

providerSchemaContract('typescript/tanstack-ai', tool => {
  const recorder = recordingExecutor();
  const wrapped = new TanStackAIProvider().wrapTool(tool, recorder.execute);
  return {
    schema: wrapped.inputSchema,
    invoke: args =>
      recorder.observe(async () =>
        wrapped.execute?.(args, { toolCallId: 'call_1', emitCustomEvent: () => {} })
      ),
  };
});
