import { RunContext } from '@openai/agents';
import { OpenAIAgentsProvider } from '../src';
import {
  providerSchemaContract,
  providerStrictSchemaContract,
  recordingExecutor,
} from '../../test/schema-contract';

providerSchemaContract('typescript/openai-agents', tool => {
  const recorder = recordingExecutor();
  const wrapped = new OpenAIAgentsProvider().wrapTool(tool, recorder.execute);

  return {
    schema: wrapped.parameters,
    invoke: args => recorder.observe(() => wrapped.invoke(new RunContext(), JSON.stringify(args))),
  };
});

providerStrictSchemaContract('typescript/openai-agents/strict', tool => {
  const recorder = recordingExecutor();
  const wrapped = new OpenAIAgentsProvider({ strict: true }).wrapTool(tool, recorder.execute);

  return {
    schema: wrapped.parameters,
    strict: wrapped.strict,
    invoke: args => recorder.observe(() => wrapped.invoke(new RunContext(), JSON.stringify(args))),
  };
});
