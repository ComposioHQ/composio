import { appendFileSync } from 'node:fs';
import { Composio } from '@composio/core';
import { EveProvider, defineComposioTools, type EveHook } from '@composio/eve';

const trace = (entry: object) =>
  appendFileSync(process.env.EVE_E2E_TRACE!, `${JSON.stringify(entry)}\n`);

const record: EveHook = async (ctx, next) => {
  const result = await next();
  trace({ slug: ctx.request.slug, successful: result.successful, error: result.error });
  return result;
};

const composio = new Composio({
  provider: new EveProvider({ hooks: { search: record, execute: record } }),
});

export default defineComposioTools(
  composio.sessions.create('eve-e2e-live', { toolkits: ['hackernews'] })
);
