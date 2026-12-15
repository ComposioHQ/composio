# @composio/convex

<!-- START: Include on https://convex.dev/components -->

Give your Convex app's agents access to 1,000+ apps through [Composio](https://composio.dev): managed OAuth connections, Tool Router tools for AI agents, direct tool execution, and inbound trigger webhooks.

The component keeps its state in its own tables:

- `sessions`: one Tool Router session id per user and session config.
- `connectedAccounts`: the connected accounts your users created, with their status.
- `triggerEvents`: verified webhook events, recorded once per `webhook-id`.

It runs in Convex's default runtime (no `"use node"`). Your Composio API key stays in your app's environment and is passed to each call; no table stores it.

## Install

```sh
npm install @composio/convex
```

Add the component to `convex/convex.config.ts`:

```ts
import { defineApp } from 'convex/server';
import composio from '@composio/convex/convex.config';

const app = defineApp();
app.use(composio);

export default app;
```

Set your project API key, found in the Composio dashboard:

```sh
npx convex env set COMPOSIO_API_KEY <your-api-key>
```

## Set up the client

Create one `Composio` instance. `identify` tells the component who the signed-in user is, from your auth provider:

```ts
// convex/composio.ts
import { Composio } from '@composio/convex';
import { components } from './_generated/api';

export const composio = new Composio(components.composio, {
  identify: async ctx => {
    const identity = await ctx.auth.getUserIdentity();
    return identity ? { userId: identity.subject } : null;
  },
});

// Browser-callable functions. Each one derives the user with `identify`
// and never accepts a user id from the caller.
export const {
  createConnectLink,
  syncConnection,
  syncUserConnections,
  listConnections,
  disconnectAccount,
  listTriggerEvents,
} = composio.api();
```

From your own server functions, call the instance methods with a user id you already trust, such as `composio.syncUserConnections(ctx, { userId })` in an internal action.

## Use Composio tools in an agent

`getTools` builds AI SDK tools (v6 or v7) for the user's Tool Router session. Pass `jsonSchema` from `ai`, so `ai` stays an optional dependency for apps that do not build agents.

By default the session exposes a few meta tools: they search for the right tool, run it, and send the user a connect link in chat when an app is not connected yet. Pass `config` to scope it, for example `{ toolkits: ['gmail', 'github'] }`, or `{ sessionPreset: 'direct_tools', toolkits: ['github'] }` to expose the toolkit's tools directly.

```ts
// convex/agent.ts
import { Agent } from '@convex-dev/agent';
import { openai } from '@ai-sdk/openai';
import { jsonSchema, stepCountIs } from 'ai';
import { v } from 'convex/values';
import { components } from './_generated/api';
import { action } from './_generated/server';
import { composio } from './composio';
import { myTools } from './myTools';

const agent = new Agent(components.agent, {
  name: 'Assistant',
  languageModel: openai('gpt-6.2-sol'),
});

export const chat = action({
  args: { threadId: v.string(), prompt: v.string() },
  handler: async (ctx, { threadId, prompt }) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error('Not authenticated');
    const userId = identity.subject;

    const metadata = await agent.getThreadMetadata(ctx, { threadId });
    if (metadata.userId !== userId) throw new Error('Thread not found');

    const composioTools = await composio.getTools(ctx, { userId, jsonSchema });
    const { thread } = await agent.continueThread(ctx, { threadId, userId });
    const result = await thread.generateText({
      prompt,
      tools: { ...myTools, ...composioTools },
      // Leave room for search, connect, and execute steps.
      stopWhen: stepCountIs(8),
    });
    return result.text;
  },
});
```

Tool results are capped (200,000 characters by default, see `maxToolOutputChars`) so a large response never exceeds Convex's 1 MiB limit. A capped result reaches the model as `{ truncated: true, preview }`.

### Resume a tool after user input

Pass `onInputRequired` to `getTools` to receive the paused call on the server. Save it against the signed-in user and show the questions in `call.request.inputRequestsJson` to that user. Keep the stored call and its `requestState` on the server. The tool output contains the questions but excludes the opaque continuation state.

When the user answers, load the stored call in a server action, check its owner, and pass the answers to `resumeSessionTool`:

```ts
const result = await composio.resumeSessionTool(ctx, storedCall, {
  [questionId]: { action: 'accept', content: userAnswers },
});
```

Use `action: 'decline'` or `action: 'cancel'` when the user declines or cancels. If resuming returns another `input_required` result, save it as the call's new `request` and show the new questions. If the request was truncated, don't present a partial question as a complete form.

Do not call `waitForConnections`, or turn on `manageConnections.waitForConnections`, inside an action: waiting for a user to finish OAuth outlasts an action's time limit. Send the connect link, end the turn, and continue when the user returns. Never store `session.mcp.headers`: they carry credentials, and the component keeps only the session id.

## Connect accounts

`createConnectLink` starts an OAuth flow and returns the saved account status. Pass `{ kind: 'toolkit', toolkit }` to let Composio pick the auth config, or `{ kind: 'authConfig', authConfigId }` to use a specific one. Share the connect link only with the user who requested it.

To pass a `callbackUrl` from the browser, set `allowedCallbackOrigins: ['https://your.app']` in `new Composio()`. Without an allowlist, omit `callbackUrl` to use Composio's default redirect.

```tsx
const createConnectLink = useAction(api.composio.createConnectLink);

const { redirectUrl } = await createConnectLink({
  target: { kind: 'toolkit', toolkit: 'gmail' },
  callbackUrl: 'https://your.app/connected',
});
window.location.href = redirectUrl;
```

When the user lands back on your callback page, call `syncConnection` with the connected account id from the callback URL. The redirect's query parameters are not signed, so the component reads the account's real status from the Composio API and rejects accounts that belong to another user:

```tsx
const syncConnection = useAction(api.composio.syncConnection);

const connection = await syncConnection({ connectedAccountId });
// connection.status is 'ACTIVE' once the user finished OAuth
```

`listConnections` is a reactive query over the stored connections. To mark flows the user abandoned as `EXPIRED`, schedule `expireStaleConnections`:

```ts
// convex/crons.ts
import { cronJobs } from 'convex/server';
import { internal } from './_generated/api';

const crons = cronJobs();
crons.interval('expire stale Composio connections', { minutes: 10 }, internal.composioJobs.expire);
export default crons;

// convex/composioJobs.ts
import { internalMutation } from './_generated/server';
import { composio } from './composio';

export const expire = internalMutation({
  args: {},
  handler: async ctx => composio.expireStaleConnections(ctx),
});
```

`disconnectAccount` deletes the account at Composio after an ownership check and marks the stored row `REVOKED` (pass `deleteLocal: true` from server code to remove the row instead).

## Run tools directly

Server code can run a single tool without a Tool Router session:

```ts
const result = await composio.executeTool(ctx, {
  toolSlug: 'GITHUB_STAR_A_REPOSITORY_FOR_THE_AUTHENTICATED_USER',
  userId,
  arguments: { owner: 'ComposioHQ', repo: 'composio' },
});
```

A `connectedAccountId` requires the `userId` that owns it; the component rejects another user's account before running the tool.

`listTools`, `getTool`, `listTriggerTypes`, `createTrigger`, `listActiveTriggers`, `enableTrigger`, `disableTrigger`, and `deleteTrigger` are available the same way. `createTrigger`, `enableTrigger`, `disableTrigger`, and `deleteTrigger` take a `userId` and reject triggers or connected accounts that belong to another user.

## Receive trigger webhooks (optional)

Composio sends trigger events and connection lifecycle events to one V3 webhook subscription per project. Point it at your Convex site URL (`https://<deployment>.convex.site/composio/webhook`) and store its signing secret:

```sh
npx convex env set COMPOSIO_WEBHOOK_SECRET <your-webhook-secret>
```

Then mount the route:

```ts
// convex/http.ts
import { httpRouter } from 'convex/server';
import { internal } from './_generated/api';
import { composio } from './composio';

const http = httpRouter();

composio.registerRoutes(http, {
  events: {
    'composio.trigger.message': async (ctx, event) => {
      await ctx.runMutation(internal.inbox.onTrigger, {
        triggerSlug: event.metadata.trigger_slug,
        userId: event.metadata.user_id ?? undefined,
      });
    },
  },
});

export default http;
```

The route verifies the `webhook-signature` header with Web Crypto (accepting any signature in a rotated header), rejects timestamps older than five minutes with `401`, and validates the payload. A redelivery of a completed `webhook-id` returns `200` without running handlers again. A redelivery while a handler is running returns `503` so Composio can retry. `composio.connected_account.activated` and `composio.connected_account.expired` events also update `connectedAccounts`. Events are stored for `listTriggerEvents`; delete old ones with `pruneTriggerEvents` from a cron.

If a handler throws, the current claim is released before returning `500`. If the HTTP action terminates unexpectedly, its claim expires after 60 seconds. Each completion or release checks which attempt owns the claim. Make handlers idempotent using the event ID and hand longer work to `ctx.scheduler`.

## Testing

`@composio/convex/test` registers the component with [`convex-test`](https://www.npmjs.com/package/convex-test):

```ts
import { convexTest } from 'convex-test';
import composioTest from '@composio/convex/test';
import schema from './schema';

const modules = import.meta.glob('./**/*.ts');
const t = convexTest(schema, modules);
composioTest.register(t);
```

The helper uses Vite's `import.meta.glob`, so add the package to `server.deps.inline` in your Vitest config, next to `convex-test`.

<!-- END: Include on https://convex.dev/components -->

## Development

`src/component/_generated` is Convex codegen output. After changing a component function's arguments or return values, regenerate it against a deployment with `pnpm --filter @composio/convex codegen` and commit the result.
