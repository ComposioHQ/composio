import { httpRouter } from 'convex/server';
import { composio } from './composio.js';
import { failOnceIds, handled } from './webhookLog.js';

const http = httpRouter();

composio.registerRoutes(http, {
  maxPayloadChars: 2_000,
  events: {
    'composio.trigger.message': (_ctx, event) => {
      if (failOnceIds.delete(event.id)) {
        throw new Error('simulated transient handler failure');
      }

      handled.push({ handler: event.type, event });
    },
    'composio.trigger.disabled': (_ctx, event) => {
      handled.push({ handler: event.type, event });
    },
    'composio.connected_account.activated': (_ctx, event) => {
      handled.push({ handler: event.type, event });
    },
    'composio.connected_account.expired': (_ctx, event) => {
      handled.push({ handler: event.type, event });
    },
  },
  onEvent: (_ctx, event) => {
    handled.push({ handler: 'onEvent', event });
  },
});

export default http;
