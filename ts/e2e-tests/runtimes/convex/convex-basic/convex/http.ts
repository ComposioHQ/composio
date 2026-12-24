import { httpRouter } from 'convex/server';
import { composio } from './composio';

const http = httpRouter();

composio.registerRoutes(http, {
  path: '/composio/webhook',
  events: {
    'composio.connected_account.activated': (_ctx, event) => {
      console.log('connected account activated', event.data.id);
    },
  },
});

export default http;
