# @composio/google-adk

Composio provider for the [Agent Development Kit for TypeScript](https://google.github.io/adk-docs/) (`@google/adk`). It wraps Composio tools as ADK `FunctionTool`s so your ADK agents can act across 1000+ apps.

## Installation

You need **Node.js 22.22.3 or newer** and `@google/adk` 2.5 or later. The SDK is **ESM-only**: use `import` rather than CommonJS `require()`, and set `"type": "module"` in your project's `package.json`.

```bash
npm install @composio/core @composio/google-adk @google/adk
```

Set two environment variables:

- `COMPOSIO_API_KEY` from the [Composio dashboard](https://dashboard.composio.dev/settings)
- `GEMINI_API_KEY` from [Google AI Studio](https://aistudio.google.com/apikey)

## Quickstart

Create a session for your user, hand its tools to an agent, and run it:

```typescript
import { Composio } from '@composio/core';
import { GoogleAdkProvider } from '@composio/google-adk';
import { InMemoryRunner, LlmAgent, isFinalResponse } from '@google/adk';

const composio = new Composio({ provider: new GoogleAdkProvider() });

// Each session is scoped to one of your users
const session = await composio.create('user_123');
const tools = await session.tools();

const agent = new LlmAgent({
  name: 'personal_assistant',
  model: 'gemini-4-neon',
  instruction: 'You are a helpful assistant. Use Composio tools to take action.',
  tools,
});

const runner = new InMemoryRunner({ agent, appName: 'personal_assistant' });
const adkSession = await runner.sessionService.createSession({
  appName: 'personal_assistant',
  userId: 'user_123',
});

for await (const event of runner.runAsync({
  userId: 'user_123',
  sessionId: adkSession.id,
  newMessage: {
    role: 'user',
    parts: [{ text: 'Star the repository composiohq/composio on GitHub' }],
  },
})) {
  if (isFinalResponse(event) && event.content?.parts?.[0]?.text) {
    console.log(event.content.parts[0].text);
  }
}
```

For multi-turn use, store `session.sessionId` and reuse it with `composio.use(sessionId)` instead of creating a new session each turn.

## How tools are wrapped

Each Composio tool becomes a `FunctionTool` named after the tool slug. Its declaration sends the tool's input schema to Gemini as JSON Schema (`parametersJsonSchema`), keeping `$defs` and their `$ref` pointers, so enums, defaults, nested objects, array items and free-form objects reach the model unchanged. Objects with named properties are closed unless the schema allows other keys. When the agent calls the tool, the provider validates the arguments against the tool's input schema; invalid arguments fail the call without reaching Composio. Valid arguments run through Composio for the user or session that produced the tools, and the Composio response becomes the function response the model sees.

## Links

- [Composio quickstart](https://docs.composio.dev/docs/quickstart)
- [Composio documentation](https://docs.composio.dev)
- [Google ADK documentation](https://google.github.io/adk-docs/)
