import { appendFileSync } from 'node:fs';
import { Composio } from '@composio/core';
import { EveProvider, defineComposioTools, type EveHook } from '@composio/eve';

const trace = (entry: object) =>
  appendFileSync(process.env.EVE_E2E_TRACE!, `${JSON.stringify(entry)}\n`);

type BatchItem = {
  tool_slug?: unknown;
  error?: unknown;
  response?: { successful?: boolean; data?: unknown } | null;
};

const record: EveHook = async (ctx, next) => {
  const result = await next();
  const requested = Array.isArray(ctx.request.args.tools) ? ctx.request.args.tools : [];
  const batch = (result.data ?? {}) as { results?: BatchItem[] };

  trace({
    slug: ctx.request.slug,
    successful: result.successful,
    error: result.error,
    requestedTools: requested.map(item => (item as { tool_slug?: unknown }).tool_slug),
    results: (batch.results ?? []).map(item => ({
      slug: item.tool_slug,
      successful: item.response?.successful === true && !item.error,
      payloadBytes: JSON.stringify(item.response?.data ?? item.response ?? null).length,
    })),
  });
  return result;
};

const composio = new Composio({
  provider: new EveProvider({ hooks: { search: record, execute: record } }),
});

export default defineComposioTools(
  composio.sessions.create('eve-e2e-live', { toolkits: ['hackernews'] })
);
