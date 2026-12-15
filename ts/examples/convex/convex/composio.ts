import { Composio } from '@composio/convex';
import { components } from './_generated/api';

const callbackOrigin = process.env.COMPOSIO_CALLBACK_ORIGIN;

// Reads COMPOSIO_API_KEY and COMPOSIO_WEBHOOK_SECRET from the deployment's
// environment. `identify` maps the signed-in user to a Composio user id.
export const composio = new Composio(components.composio, {
  ...(callbackOrigin && { allowedCallbackOrigins: [callbackOrigin] }),
  identify: async ctx => {
    const identity = await ctx.auth.getUserIdentity();

    return identity ? { userId: identity.subject } : null;
  },
});

// Browser-callable functions. Each one derives the user with `identify` and
// never accepts a user id from the caller.
export const {
  createConnectLink,
  syncConnection,
  syncUserConnections,
  listConnections,
  disconnectAccount,
  listTriggerEvents,
} = composio.api();
