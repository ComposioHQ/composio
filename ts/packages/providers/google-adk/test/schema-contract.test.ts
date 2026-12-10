import type { Context } from '@google/adk';
import { GoogleAdkProvider } from '../src';
import { providerSchemaContract, recordingExecutor } from '../../test/schema-contract';

// FunctionTool reads the context only for tools that require confirmation.
const toolContext = {} as Context;

providerSchemaContract('typescript/google-adk', tool => {
  const recorder = recordingExecutor();
  const wrapped = new GoogleAdkProvider().wrapTool(tool, recorder.execute);

  return {
    schema: wrapped._getDeclaration().parametersJsonSchema,
    invoke: args => recorder.observe(() => wrapped.runAsync({ args, toolContext })),
  };
});
