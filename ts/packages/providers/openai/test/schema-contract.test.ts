import { OpenAIProvider, OpenAIResponsesProvider } from '../src';
import {
  providerSchemaContract,
  providerStrictSchemaContract,
  recordingExecutor,
} from '../../test/schema-contract';

providerSchemaContract('typescript/openai/chat', tool => {
  const wrapped = new OpenAIProvider().wrapTool(tool);

  if (wrapped.type !== 'function') throw new Error('Expected a function declaration');

  return { schema: wrapped.function.parameters };
});

providerSchemaContract('typescript/openai/responses', tool => ({
  schema: new OpenAIResponsesProvider().wrapTool(tool).parameters,
}));

providerStrictSchemaContract('typescript/openai/responses-strict', tool => {
  const provider = new OpenAIResponsesProvider({ strict: true });
  const recorder = recordingExecutor();

  provider._setExecuteToolFn(async (slug, request) => recorder.execute(slug, request.arguments));
  const wrapped = provider.wrapTool(tool);

  return {
    schema: wrapped.parameters,
    strict: wrapped.strict === true,
    rawFallback: true,
    invoke: args =>
      recorder.observe(() =>
        provider.executeToolCall('schema-contract-user', {
          type: 'function_call',
          id: 'schema-contract-call',
          call_id: 'schema-contract-call',
          name: tool.slug,
          arguments: JSON.stringify(args),
        })
      ),
  };
});
