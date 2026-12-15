/**
 * Command-line client for the deployed Convex functions.
 *
 * The functions act for the signed-in user, so every call carries a JWT from
 * the auth provider configured in `convex/auth.config.ts`. Set:
 *
 *   CONVEX_URL         your deployment URL (`npx convex dev` writes it to .env.local)
 *   CONVEX_AUTH_TOKEN  a JWT for the user, issued by that auth provider
 *
 * Usage:
 *   pnpm client connect <toolkit> [callbackUrl]
 *   pnpm client sync <connectedAccountId>
 *   pnpm client connections
 *   pnpm client chat "<prompt>" [threadId]
 *   pnpm client events
 */
import { ConvexHttpClient } from 'convex/browser';
import { api } from '../convex/_generated/api.js';

const requireEnv = (name: string): string => {
  const value = process.env[name];

  if (!value) {
    console.error(`Set the ${name} environment variable.`);
    process.exit(1);
  }

  return value;
};

const requireArg = (value: string | undefined, usage: string): string => {
  if (!value) {
    console.error(`Usage: pnpm client ${usage}`);
    process.exit(1);
  }

  return value;
};

const client = new ConvexHttpClient(requireEnv('CONVEX_URL'));
client.setAuth(requireEnv('CONVEX_AUTH_TOKEN'));

const [command, ...args] = process.argv.slice(2);

switch (command) {
  case 'connect': {
    // Starts OAuth. Open the URL, finish the flow, then run `sync` with the
    // `connected_account_id` from the callback URL.
    const toolkit = requireArg(args[0], 'connect <toolkit> [callbackUrl]');
    const { connectedAccountId, redirectUrl } = await client.action(
      api.composio.createConnectLink,
      {
        target: { kind: 'toolkit', toolkit },
        ...(args[1] !== undefined && { callbackUrl: args[1] }),
      }
    );

    console.log(`Connected account: ${connectedAccountId}`);
    console.log(`Open this URL to connect ${toolkit}:\n${redirectUrl}`);
    break;
  }
  case 'sync': {
    // The callback's query parameters are not signed, so the component reads
    // the account's status from the Composio API before trusting it.
    const connectedAccountId = requireArg(args[0], 'sync <connectedAccountId>');
    const connection = await client.action(api.composio.syncConnection, { connectedAccountId });

    console.log(`${connection.toolkitSlug}: ${connection.status}`);
    break;
  }
  case 'connections': {
    const connections = await client.query(api.composio.listConnections, {});

    for (const connection of connections) {
      console.log(
        `${connection.connectedAccountId}  ${connection.toolkitSlug}  ${connection.status}`
      );
    }

    if (connections.length === 0) console.log('No connections yet.');

    break;
  }
  case 'chat': {
    const prompt = requireArg(args[0], 'chat "<prompt>" [threadId]');
    const threadId = args[1] ?? (await client.mutation(api.agent.createThread, {}));
    const reply = await client.action(api.agent.chat, { threadId, prompt });

    console.log(reply);
    console.log(`\nThread: ${threadId} (pass it to continue the conversation)`);
    break;
  }
  case 'events': {
    const events = await client.query(api.composio.listTriggerEvents, { limit: 20 });

    for (const event of events) {
      console.log(`${new Date(event.receivedAt).toISOString()}  ${event.eventType}`);
    }

    if (events.length === 0) console.log('No webhook events yet.');

    break;
  }
  default:
    console.error('Commands: connect, sync, connections, chat, events');
    process.exit(1);
}
