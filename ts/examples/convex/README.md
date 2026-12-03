# Convex example

A Convex app that gives an [`@convex-dev/agent`](https://www.convex.dev/components/agent) agent Composio tools through the `@composio/convex` component. It covers:

- `convex/convex.config.ts`: mounts the `agent` and `composio` components.
- `convex/composio.ts`: the `Composio` client and the browser-callable connection functions.
- `convex/agent.ts`: an agent action with Tool Router tools next to the app's own tools.
- `convex/http.ts`: the signed webhook route for trigger and connection events.
- `convex/crons.ts` and `convex/housekeeping.ts`: expire abandoned connect flows and prune old webhook events.
- `src/index.ts`: a command-line client that calls those functions as a signed-in user.

## Prerequisites

- Node.js 22.22.3 or newer.
- A Composio project API key, from **Settings > API keys** in the Composio dashboard.
- An OpenAI API key.
- An OpenID Connect provider for sign-in, such as Clerk, Auth0, WorkOS, or Convex Auth. Every public function in this app acts for the signed-in user.

## Set up

1. Install dependencies and build `@composio/convex` from the repository root:

   ```bash
   pnpm install
   pnpm --filter @composio/convex build
   ```

2. Start a dev deployment. The first run asks you to log in and pick a project, writes `CONVEX_URL` to `.env.local`, and generates `convex/_generated/`:

   ```bash
   cd ts/examples/convex
   pnpm dev
   ```

3. In a second terminal, set the deployment's environment variables:

   ```bash
   npx convex env set COMPOSIO_API_KEY <your-composio-api-key>
   npx convex env set OPENAI_API_KEY <your-openai-api-key>
   npx convex env set AUTH_ISSUER_URL <your-auth-provider-issuer-url>
   ```

   `convex/auth.config.ts` trusts JWTs from `AUTH_ISSUER_URL` whose audience is `convex`. Until it's set, `pnpm dev` reports the missing variable; it deploys as soon as you set it.

4. (Optional) Receive trigger and connection events. Register your deployment's HTTP actions URL as the project's webhook subscription and store the signing secret it returns:

   ```bash
   curl -s -X POST https://backend.composio.dev/api/v3.1/webhook_subscriptions \
     -H "x-api-key: $COMPOSIO_API_KEY" \
     -H "Content-Type: application/json" \
     -d '{"webhook_url": "https://<deployment>.convex.site/composio/webhook", "enabled_events": ["composio.trigger.message", "composio.connected_account.activated", "composio.connected_account.expired"], "version": "V3"}' \
     | jq '{webhook_url, secret}'

   npx convex env set COMPOSIO_WEBHOOK_SECRET <secret>
   ```

   A project has one webhook subscription. If yours already exists, update it instead of creating a new one.

## Run the client

To use the custom callback URL in the example below, set `COMPOSIO_CALLBACK_ORIGIN` on the Convex deployment to your app's origin.

```bash
npx convex env set COMPOSIO_CALLBACK_ORIGIN https://your.app
```

Omit the callback URL from `pnpm client connect gmail` to use Composio's default redirect.

`src/index.ts` reads `CONVEX_URL` from `.env.local` and needs a JWT for the user in `CONVEX_AUTH_TOKEN` (see `.env.example`). Get one from your auth provider, then:

```bash
export CONVEX_AUTH_TOKEN=<jwt>

# Start OAuth for Gmail and open the printed URL.
pnpm client connect gmail https://your.app/connected

# After the redirect, confirm the connection with the
# `connected_account_id` from the callback URL.
pnpm client sync <connectedAccountId>

pnpm client connections
pnpm client chat "Summarize my three most recent unread emails"
pnpm client chat "Draft a reply to the first one" <threadId>
pnpm client events
```

If an app is not connected yet, the agent replies with a connect link and ends its turn. Finish the flow in the browser, then send the next message on the same thread.

## Why the agent does not wait for connections

Tool Router can wait for a user to finish OAuth (`waitForConnections`). Do not use it inside a Convex action: a user finishing OAuth can take longer than an action's time limit. The agent sends the link instead, and the next `chat` call sees the new connection.

## Typecheck

```bash
pnpm --filter convex-example typecheck
```

`convex/_generated/` is Convex codegen output. `pnpm dev` regenerates it whenever the functions change.
