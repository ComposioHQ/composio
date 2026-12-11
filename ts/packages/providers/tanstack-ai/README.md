# @composio/tanstack-ai

Composio provider for [TanStack AI](https://tanstack.com/ai) (`@tanstack/ai`). It wraps Composio tools as TanStack AI server tools, so `chat()` can call them and act across 1000+ apps.

## Installation

You need Node.js 22.22.3 or newer and `@tanstack/ai` 1.11 or later. The package is ESM-only, so use `import` instead of CommonJS `require()`.

```bash
npm install @composio/core @composio/tanstack-ai @tanstack/ai @tanstack/ai-openai
```

Set two environment variables:

- `COMPOSIO_API_KEY` from the [Composio dashboard](https://dashboard.composio.dev/settings)
- `OPENAI_API_KEY` for the OpenAI adapter, or the key of the TanStack AI adapter you use

## Quickstart

Create a session for your user, hand its tools to `chat()`, and read the answer:

```typescript
import { Composio } from '@composio/core';
import { TanStackAIProvider } from '@composio/tanstack-ai';
import { chat } from '@tanstack/ai';
import { openaiText } from '@tanstack/ai-openai';

const composio = new Composio({ provider: new TanStackAIProvider() });

// Each session is scoped to one of your users
const session = await composio.create('user_123');
const tools = await session.tools();

const { text } = await chat({
  adapter: openaiText('gpt-5.5'),
  messages: [{ role: 'user', content: 'Star the repository composiohq/composio on GitHub' }],
  threadId: 'thread_1',
  tools,
  stream: false,
});

console.log(text);
```

In a server route, leave `stream` unset and return `toServerSentEventsResponse(stream)` to stream the run to the client. Tools run on the server, so keep `COMPOSIO_API_KEY` there.

For multi-turn use, store `session.sessionId` and reuse it with `composio.use(sessionId)` instead of creating a new session each turn.

## How tools are wrapped

- Each Composio tool becomes a TanStack AI server tool named after the tool slug.
- Its `inputSchema` is a Standard JSON Schema that carries the tool's JSON Schema, including `$defs` and their `$ref` pointers. Enums, defaults, nested objects, and free-form objects reach the model adapter unchanged. Objects with named properties are closed unless the schema allows other keys.
- The provider validates the model's arguments against that schema, in place of the check `chat()` runs on plain JSON Schema tools. That check can reject valid arguments, such as a string that matches a pattern with an inline flag like `(?i)`, or rewrite them, for example `"5"` to `5`. Invalid arguments fail the call before anything reaches Composio.
- Valid arguments run through Composio for the user or session that produced the tools. The Composio response becomes the tool result the model sees, and a failed call returns to the model as data instead of throwing.
- Every tool is marked `replay: 'never'`, because a Composio call can change an external system. A host that recovers a run cut short by a crash doesn't run the call a second time.

## Approvals

Pass `requireApproval` to pause a call until the user approves it. The call stops as a TanStack AI interrupt, and nothing reaches Composio until the answer arrives.

```typescript
const provider = new TanStackAIProvider({
  requireApproval: ['GMAIL_SEND_EMAIL', 'GITHUB_CREATE_AN_ISSUE'],
});
```

- A slug list also checks the tools inside `COMPOSIO_MULTI_EXECUTE_TOOL`. A batch with no listed tool runs without pausing.
- With a slug list, remote workbench, remote bash and proxy execute calls always pause, because they can reach any connected app.
- A predicate, `(target) => boolean`, decides for every call instead, including those three.
- A session created with approval settings pauses the same way, without `requireApproval`. Session approval settings are enabled per project while approvals are experimental. In a project without them, creating such a session fails with a `400` error.

Answer the interrupt in the browser with the helper from `@composio/tanstack-ai/client`, which does not load `@composio/core`:

```tsx
import { readComposioApproval } from '@composio/tanstack-ai/client';

const approval = readComposioApproval(interrupt);
if (approval) {
  // Show approval.message and approval.calls, then:
  interrupt.resolveInterrupt(approval.approve()); // or approval.deny('Wrong recipient')
}
```

Your route must pass `parentRunId` and `resume` back to `chat()`, along with the full message history. That history must include the results of any calls in the paused turn that already ran, or TanStack AI runs them again. A denied or cancelled call never runs, even if an approval for it arrives later, and the model receives a short "did not run" result.

Each pause carries a signed ticket bound to the thread, the call and its arguments. Each paused call takes one answer, so an approval runs the call at most once. By default each provider instance signs with a random key and remembers answered calls in memory, so the answer must reach the same process. When several processes serve one conversation, give them the same `approvals.secret` and an `approvals.store` backed by shared storage:

```typescript
new TanStackAIProvider({
  requireApproval: ['GMAIL_SEND_EMAIL'],
  approvals: {
    secret: process.env.COMPOSIO_APPROVAL_SECRET,
    store: {
      // Return true only the first time an id is claimed, for example with Redis SET NX.
      claim: async (id, expiresAt) =>
        (await redis.set(`approval:${id}`, '1', { NX: true, PXAT: expiresAt })) === 'OK',
      has: async id => (await redis.exists(`approval:${id}`)) === 1,
    },
  },
});
```

## Links

- [Composio quickstart](https://docs.composio.dev/docs/quickstart)
- [Composio documentation](https://docs.composio.dev)
- [TanStack AI documentation](https://tanstack.com/ai)
