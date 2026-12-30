# @composio/google-adk + @google/adk Live Test

Runs `@composio/google-adk` with `@google/adk` against the live Composio API and a real Gemini model (`gemini-4-neon`). An `LlmAgent` runs in an `InMemoryRunner`, and the fixture records the `functionCall` and `functionResponse` events it emits. Hacker News needs no connected account.

## What It Tests

| Check                         | Description                                                                         |
| ----------------------------- | ----------------------------------------------------------------------------------- |
| `google adk typecheck passed` | The packed provider typechecks against `@google/adk@2.5.0` (`fixtures/index.ts`)    |
| `DIRECT`                      | `HACKERNEWS_GET_USER` from `composio.tools.get` as the agent's tools                |
| `SESSION`                     | The meta tools of a Hacker News session from `session.tools()` as the agent's tools |

For both runs the test asserts that the model called only the expected tools (`HACKERNEWS_GET_USER`, or the session's `COMPOSIO_*` meta tools), that each call got a Composio response, and that the model replied with text. The slug and arguments the model sends vary between runs, so the data check runs a fixed `HACKERNEWS_GET_USER` call for `pg` through the wrapped `FunctionTool`'s `runAsync` (inside `COMPOSIO_MULTI_EXECUTE_TOOL` for the session) and asserts that it returned the profile. No assertion depends on the model's wording or tool choices.

Each Gemini request times out after 60 seconds and is retried up to twice, so a stalled request fails the attempt instead of hanging the suite.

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
