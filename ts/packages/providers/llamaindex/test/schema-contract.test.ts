import { LlamaindexProvider } from '../src';
import { providerSchemaContract, recordingExecutor } from '../../test/schema-contract';

providerSchemaContract('typescript/llamaindex', tool => {
  const recorder = recordingExecutor();
  const wrapped = new LlamaindexProvider().wrapTool(tool, recorder.execute);

  return {
    schema: wrapped.metadata.parameters,
    invoke: args => recorder.observe(async () => wrapped.call(args)),
  };
});
