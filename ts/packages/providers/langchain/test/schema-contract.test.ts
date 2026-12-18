import { convertToOpenAITool } from '@langchain/core/utils/function_calling';
import { LangchainProvider } from '../src';
import { providerSchemaContract, recordingExecutor } from '../../test/schema-contract';

providerSchemaContract('typescript/langchain', tool => {
  const recorder = recordingExecutor();
  const wrapped = new LangchainProvider().wrapTool(tool, recorder.execute);

  return {
    schema: convertToOpenAITool(wrapped).function.parameters,
    invoke: args => recorder.observe(() => wrapped.invoke(args)),
  };
});
