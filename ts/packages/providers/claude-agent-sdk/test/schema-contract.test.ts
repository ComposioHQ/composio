import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createSdkMcpServer } from '@anthropic-ai/claude-agent-sdk';
import { ClaudeAgentSDKProvider } from '../src';
import { providerSchemaContract, recordingExecutor } from '../../test/schema-contract';

providerSchemaContract('typescript/claude-agent-sdk', async tool => {
  const recorder = recordingExecutor();
  const wrapped = new ClaudeAgentSDKProvider().wrapTool(tool, recorder.execute);
  const server = createSdkMcpServer({ name: 'schema-contract', version: '1', tools: [wrapped] });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'schema-contract-client', version: '1' });

  await server.instance.server.connect(serverTransport);
  await client.connect(clientTransport);
  const { tools } = await client.listTools();

  return {
    schema: tools[0].inputSchema,
    invoke: args => recorder.observe(() => client.callTool({ name: tool.slug, arguments: args })),
    close: () => client.close(),
  };
});
