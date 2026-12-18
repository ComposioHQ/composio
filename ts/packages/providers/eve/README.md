# @composio/eve

Composio provider for the [eve](https://github.com/vercel/eve) agent framework. With `EveProvider` registered, `session.tools()` returns eve-native `defineTool`s, and `defineComposioTools` exposes them to an eve agent as a dynamic tool resolver.

## Installation

You need **Node.js 24 or newer** and **eve 1.4 or newer**.

```bash
npm install @composio/core @composio/eve eve
```

Set `COMPOSIO_API_KEY` from the [Composio dashboard](https://dashboard.composio.dev/settings), plus the credential for the model your eve agent uses.

## Quickstart

Register the provider and create a session:

```typescript title="agent/session.ts"
import { Composio } from '@composio/core';
import { EveProvider } from '@composio/eve';

const composio = new Composio({ provider: new EveProvider() });

export const session = composio.sessions.create('user_123');
```

Expose the session's tools from a file under `agent/tools/`:

```typescript title="agent/tools/composio.ts"
import { defineComposioTools } from '@composio/eve';
import { session } from '../session';

export default defineComposioTools(session);
```

eve runs the resolver before every model call. The provider caches `session.tools()` per resolved Composio session, and eve rebuilds the tools and their callbacks after a restart, so a call waiting for approval resumes with fresh tools. For a multi-user channel, pass a resolver: `defineComposioTools((ctx) => sessionFor(ctx.session.auth.current?.principalId))`.

## Hooks and approval

`EveProvider` takes `hooks` to intercept the Tool Router meta-tools with `(ctx, next)` handlers, and `needsApproval` to pause before a call:

```typescript
import { EveProvider, requireApprovalForTools } from '@composio/eve';

const provider = new EveProvider({
  needsApproval: requireApprovalForTools('GMAIL_SEND_EMAIL'),
  hooks: {
    remoteBash: (ctx, next) =>
      String(ctx.request.args.command ?? '').includes('rm -rf')
        ? ctx.deny('Destructive commands are blocked.')
        : next(),
  },
});
```

Every wrapped tool also applies eve's `steered()` policy. While someone else's message steers the turn, eve asks the turn's caller before a Composio tool runs on their connected accounts.

## Links

- [eve provider docs](https://docs.composio.dev/docs/providers/eve)
- [Composio documentation](https://docs.composio.dev)
