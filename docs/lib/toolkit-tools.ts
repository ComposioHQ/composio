import { APIError } from '@composio/client';
import {
  createComposioClientFromEnv,
  LIVE_TRAVERSAL_TIMEOUT_MS,
  listToolkitTools,
} from './composio-api';
import { apiToolListSchema } from './toolkit-schema';
import type { Toolkit, Tool } from '../types/toolkit';

export async function fetchDetailedTools(toolkit: Toolkit): Promise<Tool[]> {
  const apiKey = process.env.COMPOSIO_API_KEY;
  if (!apiKey) return toolkit.tools;

  try {
    const client = createComposioClientFromEnv(process.env, { revalidate: 3600 });
    const parsed = apiToolListSchema.safeParse(
      await listToolkitTools(client, toolkit.slug, {
        signal: AbortSignal.timeout(LIVE_TRAVERSAL_TIMEOUT_MS),
      })
    );
    if (!parsed.success) {
      console.warn(`[Toolkits] Invalid tool response for ${toolkit.slug}; using catalog summaries`);
      return toolkit.tools;
    }
    const details = new Map(parsed.data.map(tool => [tool.slug, tool]));
    // Accept new releases (and snapshot misses) when the response covers the
    // catalog. A stale or truncated response can only enrich existing tools.
    if (toolkit.tools.every(tool => details.has(tool.slug))) return parsed.data;
    return toolkit.tools.map(tool => details.get(tool.slug) ?? tool);
  } catch (error) {
    const reason = error instanceof APIError && error.status !== undefined
      ? `HTTP ${error.status}`
      : 'Tool request failed';
    console.warn(`[Toolkits] Error fetching tools for ${toolkit.slug}: ${reason}`);
    return toolkit.tools;
  }
}
