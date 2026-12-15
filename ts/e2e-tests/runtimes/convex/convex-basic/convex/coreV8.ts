// Default Convex runtime (V8 isolate, no "use node"). Convex resolves package
// exports with the "convex" condition here, so @composio/core must load its
// workerd builds and bundle without any Node built-in.
import { Composio } from '@composio/core';
import { platform } from '@composio/core/platform';
import * as ssrfGuard from '@composio/core/utils/ssrf-guard';
import { v } from 'convex/values';
import { internalAction } from './_generated/server';

export const probe = internalAction({
  args: { connectedAccountId: v.string() },
  handler: async (_ctx, args) => {
    const composio = new Composio({
      apiKey: process.env.COMPOSIO_API_KEY,
      baseURL: process.env.COMPOSIO_BASE_URL,
      disableVersionCheck: true,
      allowTracking: false,
    });
    const account = await composio.connectedAccounts.get(args.connectedAccountId);

    return {
      supportsFileSystem: platform.supportsFileSystem,
      ssrfGuardExports: Object.keys(ssrfGuard).sort(),
      connectedAccountId: account.id,
      status: account.status,
    };
  },
});
