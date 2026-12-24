import { GoogleProvider } from '../src';
import { providerSchemaContract } from '../../test/schema-contract';

providerSchemaContract('typescript/google', tool => ({
  schema: new GoogleProvider().wrapTool(tool).parametersJsonSchema,
}));
