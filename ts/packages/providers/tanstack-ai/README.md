# @composio/tanstack-ai

Composio provider for [TanStack AI](https://tanstack.com/ai) (`@tanstack/ai`). It wraps Composio tools as TanStack AI server tools, so `chat()` can call them and act across 1000+ apps.

## Installation

You need **Node.js 22.22.3 or newer** and `@tanstack/ai` 1.11 or later. The SDK is **ESM-only**: use `import` rather than CommonJS `require()`, and set `"type": "module"` in your project's `package.json`.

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

Each Composio tool becomes a TanStack AI server tool named after the tool slug. Its `inputSchema` is the tool's input schema as plain JSON Schema, keeping `$defs` and their `$ref` pointers, so enums, defaults, nested objects and free-form objects reach the model adapter unchanged. Objects with named properties are closed unless the schema allows other keys. When the model calls the tool, the provider validates the arguments against the tool's input schema; invalid arguments fail the call without reaching Composio. Valid arguments run through Composio for the user or session that produced the tools, and the Composio response becomes the tool result the model sees. A failed Composio call is returned to the model as data, not thrown.

The tools are marked `replay: 'never'`, because a Composio call can change an external system: a host that recovers a run cut short by a crash does not run the call a second time.

## Links

- [Composio quickstart](https://docs.composio.dev/docs/quickstart)
- [Composio documentation](https://docs.composio.dev)
- [TanStack AI documentation](https://tanstack.com/ai)
