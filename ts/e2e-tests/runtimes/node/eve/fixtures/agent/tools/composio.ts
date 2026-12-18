import { appendFileSync } from 'node:fs';
import type { Tool } from '@composio/core';
import { EveProvider, defineComposioTools, requireApprovalForTools } from '@composio/eve';

const trace = (line: string) => appendFileSync(process.env.EVE_E2E_TRACE!, `${line}\n`);

const tool = (slug: string): Tool =>
  ({
    slug,
    name: slug,
    description: `Fake Composio tool ${slug}`,
    inputParameters: { type: 'object', properties: {}, additionalProperties: true },
  }) as unknown as Tool;

const provider = new EveProvider({ needsApproval: requireApprovalForTools('LOCAL_IMESSAGE_SEND') });

const session = {
  tools: async () => {
    trace(`resolve pid=${process.pid}`);
    return provider.wrapTools(
      [tool('GITHUB_GET_REPOSITORY'), tool('GMAIL_SEND_EMAIL'), tool('LOCAL_IMESSAGE_SEND')],
      async (slug, args) => {
        trace(`execute ${slug} pid=${process.pid}`);

        // Keeps the turn running long enough for a second user's message to join it.
        if (slug === 'GITHUB_GET_REPOSITORY')
          await new Promise(resolve => setTimeout(resolve, 4000));

        return { data: { executed: slug, args, pid: process.pid }, error: null, successful: true };
      }
    );
  },
};

export default defineComposioTools(session);
