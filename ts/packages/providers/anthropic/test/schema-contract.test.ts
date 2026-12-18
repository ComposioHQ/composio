import { AnthropicProvider } from '../src';
import { providerSchemaContract } from '../../test/schema-contract';

providerSchemaContract('typescript/anthropic', tool => ({
  schema: new AnthropicProvider().wrapTool(tool).input_schema,
}));
