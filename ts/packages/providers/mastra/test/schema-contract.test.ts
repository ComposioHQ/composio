import { MastraProvider } from '../src';
import { standardSchemaToJSONSchema } from '@mastra/schema-compat';
import {
  observeProjectionWarnings,
  providerSchemaContract,
  providerStrictSchemaContract,
  recordingExecutor,
} from '../../test/schema-contract';

providerSchemaContract('typescript/mastra', tool => {
  const recorder = recordingExecutor();
  const wrapped = new MastraProvider().wrapTool(tool, recorder.execute);
  const schema = wrapped.inputSchema;
  const emitted = standardSchemaToJSONSchema(schema!, { io: 'input' });

  return {
    schema: emitted,
    invoke: args => recorder.observe(async () => wrapped.execute?.(args, {} as never)),
  };
});

providerStrictSchemaContract('typescript/mastra/strict', tool => {
  const recorder = recordingExecutor();
  const projection = observeProjectionWarnings(() =>
    new MastraProvider({ strict: true }).wrapTool(tool, recorder.execute)
  );
  const wrapped = projection.value;
  const schema = wrapped.inputSchema;
  const emitted = standardSchemaToJSONSchema(schema!, { io: 'input' });

  return {
    schema: emitted,
    strict: projection.supported,
    close: projection.close,
    invoke: args => recorder.observe(async () => wrapped.execute?.(args, {} as never)),
  };
});
