import { EveProvider } from '../src';
import {
  observeProjectionWarnings,
  providerSchemaContract,
  providerStrictSchemaContract,
  recordingExecutor,
} from '../../test/schema-contract';

providerSchemaContract('typescript/eve', tool => {
  const recorder = recordingExecutor();
  const wrapped = new EveProvider().wrapTool(tool, recorder.execute);

  return {
    schema: wrapped.inputSchema,
    invoke: args => recorder.observe(async () => wrapped.execute(args, {} as never)),
  };
});

providerStrictSchemaContract('typescript/eve/strict', tool => {
  const recorder = recordingExecutor();
  const projection = observeProjectionWarnings(() =>
    new EveProvider({ strict: true }).wrapTool(tool, recorder.execute)
  );
  const wrapped = projection.value;

  return {
    schema: wrapped.inputSchema,
    strict: projection.supported,
    close: projection.close,
    invoke: args => recorder.observe(async () => wrapped.execute(args, {} as never)),
  };
});
