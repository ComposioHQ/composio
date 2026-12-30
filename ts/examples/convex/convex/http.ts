import { httpRouter } from 'convex/server';
import { composio } from './composio';

const http = httpRouter();

// Verifies the signature with COMPOSIO_WEBHOOK_SECRET and records each event
// once per `webhook-id`. Handlers run only for new events, after the event is
// stored, so keep them small and hand longer work to `ctx.scheduler`.
composio.registerRoutes(http, {
  path: '/composio/webhook',
  events: {
    'composio.trigger.message': async (_ctx, event) => {
      console.log('Trigger event', {
        triggerSlug: event.metadata.trigger_slug,
        connectedAccountId: event.metadata.connected_account_id,
      });
    },
    'composio.connected_account.activated': async (_ctx, event) => {
      // The component has already marked the stored connection ACTIVE.
      console.log('Connected account activated', {
        connectedAccountId: event.data.id,
        toolkit: event.data.toolkit.slug,
      });
    },
  },
});

export default http;
