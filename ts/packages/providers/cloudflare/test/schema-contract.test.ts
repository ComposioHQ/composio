import { CloudflareProvider } from '../src';
import { providerSchemaContract } from '../../test/schema-contract';

providerSchemaContract('typescript/cloudflare', tool => ({
  schema: new CloudflareProvider().wrapTool(tool).function.parameters,
}));
