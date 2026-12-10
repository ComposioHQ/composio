import { asSchema } from 'ai';
import { VercelProvider } from '../src';
import {
  providerSchemaContract,
  providerStrictSchemaContract,
  recordingExecutor,
  observeProjectionWarnings,
} from '../../test/schema-contract';

providerSchemaContract('typescript/vercel', tool => {
  const recorder = recordingExecutor();
  const wrapped = new VercelProvider().wrapTool(tool, recorder.execute);
  const input = asSchema(wrapped.inputSchema);

  return {
    schema: input.jsonSchema,
    invoke: args =>
      recorder.observe(async () => {
        const result = await input.validate?.(args);

        if (result?.success === false) return;

        await wrapped.execute?.(result?.success ? result.value : args, {} as never);
      }),
  };
});

providerStrictSchemaContract('typescript/vercel/strict', tool => {
  const recorder = recordingExecutor();
  const projection = observeProjectionWarnings(() =>
    new VercelProvider({ strict: true }).wrapTool(tool, recorder.execute)
  );
  const wrapped = projection.value;
  const input = asSchema(wrapped.inputSchema);

  return {
    schema: input.jsonSchema,
    strict: projection.supported,
    close: projection.close,
    invoke: args =>
      recorder.observe(async () => {
        const result = await input.validate?.(args);

        if (result?.success === false) return;

        await wrapped.execute?.(result?.success ? result.value : args, {} as never);
      }),
  };
});
