# @composio/google-adk + @google/adk Live Test

Runs `@composio/google-adk` with `@google/adk` against the live Composio API and a real Gemini model (`gemini-4-neon`). An `LlmAgent` runs in an `InMemoryRunner`, and the fixture records the `functionCall` and `functionResponse` events it emits. Hacker News needs no connected account.

## What It Tests

| Check                         | Description                                                                         |
| ----------------------------- | ----------------------------------------------------------------------------------- |
| `google adk typecheck passed` | The packed provider typechecks against `@google/adk@2.5.0` (`fixtures/index.ts`)    |
| `DIRECT`                      | `HACKERNEWS_GET_USER` from `composio.tools.get` as the agent's tools                |
| `SESSION`                     | The meta tools of a Hacker News session from `session.tools()` as the agent's tools |

For both runs the test asserts that the expected tool was called, that every tool call got a response with `successful: true`, that a `HACKERNEWS_*` tool returned data, and that the model replied with text. No assertion depends on the model's wording.

## Fixture

```
fixtures/
├── index.mjs      # Executed at runtime: runs the agent twice, prints one JSON line per run
├── index.ts       # Type-only (tsc --noEmit): asserts the provider's types line up with @google/adk@2.5.0
└── package.json   # Pins @google/adk@2.5.0 and typescript; installs the packed provider and @composio/core
```

The provider is installed the way consumers get it: `pnpm pack` of `@composio/json-schema-to-zod`, `@composio/core` and `@composio/google-adk`, then `npm install` of the three tarballs, so the published `dist` and `peerDependencies` are exercised, not the workspace source.

## Setup

The `setup` phase runs `npm run install:google-adk && npm run typecheck` in a Docker volume, then the fixture (`index.mjs`) runs with the installed `node_modules` mounted read-only.

## Isolation Tool

**Docker** with the current Node.js version from `mise.toml` only, to bound model cost.

## Running

Requires `COMPOSIO_API_KEY` and `GEMINI_API_KEY`; set `COMPOSIO_BASE_URL` to target staging.

```bash
pnpm --filter @e2e-tests/node-google-adk test:e2e
```
