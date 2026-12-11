# @composio/tanstack-ai Keyless Test

Runs `@composio/tanstack-ai` with `chat()` from `@tanstack/ai`, with `fakeText()` from `@tanstack/ai/testing` as the model and a fake executor in place of Composio, so it needs no API keys. It covers the approval round trip the way a deployment serves it: each request runs in its own Node process, and the processes share an `approvals.secret` and an approval store backed by files.

## What It Tests

| Check                          | Description                                                                                                |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `tanstack ai typecheck passed` | The packed provider typechecks against `@tanstack/ai@1.11.0` (`fixtures/index.ts`)                         |
| `PAUSED`                       | A `GMAIL_SEND_EMAIL` call under `requireApproval` ends the run with a `composio_approval` interrupt, unrun |
| `APPROVED`                     | A new process resumes the run with `readComposioApproval(interrupt).approve()` and the call runs once      |
| `REPLAYED`                     | The same approval sent again from a third process returns "already answered" and does not run the call     |
| `DENIED` / `CANCELLED`         | A denial or a cancelled interrupt returns a "did not run" result and never reaches the executor            |
| `BATCH`                        | A `COMPOSIO_MULTI_EXECUTE_TOOL` batch with no protected tool runs without pausing                          |
| `EXECUTED`                     | Across all processes, the executor received only the approved call and the batch                           |

The interrupts pass through JSON between processes, as they would on the wire to a browser, before `readComposioApproval` reads them.

## Fixture

```
fixtures/
├── index.mjs      # Executed at runtime: runs each request in a new process, prints one JSON line per request
├── step.mjs       # One request: pause, approve, deny, cancel, or an unprotected batch
├── lib.mjs        # Fake tools and executor, the shared provider settings, and one chat() turn
├── index.ts       # Type-only (tsc --noEmit): asserts the provider's types line up with @tanstack/ai@1.11.0
└── package.json   # Pins @tanstack/ai, typescript and zod; installs the packed provider and @composio/core
```

The provider is installed the way consumers get it: `pnpm pack` of `@composio/json-schema-to-zod`, `@composio/core` and `@composio/tanstack-ai`, then `npm install` of the three tarballs, so the published `dist` and `peerDependencies` are exercised, not the workspace source.

## Setup

The `setup` phase runs `npm run install:tanstack-ai && npm run typecheck` in a Docker volume, then the fixture (`index.mjs`) runs with the installed `node_modules` mounted read-only.

## Isolation Tool

**Docker** with Node.js 22.23.5, 24.22.3 and 26.13.1. In CI each matrix job runs its own version in the keyless step of `ts.test-e2e.yml`.

## Running

Build `@composio/json-schema-to-zod`, `@composio/core` and `@composio/tanstack-ai` first; no keys are needed.

```bash
CI=true pnpm --filter @e2e-tests/node-tanstack-ai test:e2e
```
