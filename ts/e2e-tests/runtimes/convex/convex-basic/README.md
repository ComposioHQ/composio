# Convex Runtime Tests

Verifies that `@composio/core` and `@composio/convex` bundle, deploy, and run on a real Convex backend.

## Why This Exists

Convex bundles each function file with esbuild and runs it in one of two runtimes:

- The default runtime is a V8 isolate with no Node.js built-ins. It resolves package exports with the `convex` condition, so `@composio/core` must load its workerd builds.
- Files that start with `"use node"` run on Node.js and resolve the `node` condition first, so `@composio/core` must keep its Node builds there.

Unit tests with `convex-test` do not bundle or push anything, so they cannot catch a package that fails to bundle for the isolate or that leaks a Node built-in into it.

## What It Tests

| Test                    | Description                                                                                      |
| ----------------------- | ------------------------------------------------------------------------------------------------ |
| Deployment              | The app, with `@composio/core` in V8 and `"use node"` files and the component, pushes cleanly    |
| `@composio/core` in V8  | Runs with the workerd build and calls the Composio API over `fetch`                              |
| `@composio/core` (Node) | A `"use node"` action gets the Node build (file system support and the SSRF guard)               |
| `api()` auth            | Browser-callable functions reject a caller with no identity (`UNAUTHENTICATED`)                  |
| Connections             | `createConnectLink` stores `INITIATED`; `syncConnection` moves it to `ACTIVE`                    |
| Tool Router tools       | `getTools` builds the session's tools, executes one, and caps an oversized result below 1 MiB    |
| Webhook route           | Signed events return `202`, replays `200 duplicate`, unknown types `202 ignored`, bad ones `401` |
| Housekeeping            | `expireStaleConnections` and `pruneTriggerEvents` clean up                                       |
| Uses LLMs?              | ❌                                                                                               |
| Needs API keys?         | ❌                                                                                               |

## How It Runs

`test/convex.e2e.test.ts` does everything in `beforeAll` and undoes it in `afterAll`:

1. Starts a mock Composio API on `127.0.0.1` (`test/mockComposio.ts`). Convex actions call it over real HTTP.
2. Starts `convex-local-backend`, the open-source backend that `npx convex dev --local` runs, as a self-hosted deployment on free local ports (`test/backend.ts`). The release is pinned; the first run downloads it into the Convex CLI cache, `~/.cache/convex/binaries`.
3. Stages the app in a temporary directory: this folder's `convex/` functions, with `@composio/core` and `@composio/convex` copied the way `npm install` lays them out (`package.json` and `files` only). Linking the workspace packages directly would let esbuild apply their development `tsconfig.json` `paths` to the bundle, which users never see.
4. Sets the deployment's environment variables and pushes with `npx convex deploy`.
5. Calls functions through the deployment's HTTP API with its admin key (`test/convexHttp.ts`) and posts signed webhooks to its HTTP actions.

All state lives in one temporary directory, removed with the backend process after the run.

## Running

From the repository root:

```bash
pnpm run test:e2e:convex
```

This builds the workspace packages first. To rerun against existing builds:

```bash
pnpm --filter @e2e-tests/convex-basic test:e2e
```

The suite needs `unzip` on the first run, to extract the backend download.

## Regenerating `convex/_generated`

`convex/_generated` is Convex codegen output from the staged app. After changing a function in `convex/`, regenerate it during a run and commit the result:

```bash
CONVEX_E2E_CODEGEN=1 pnpm --filter @e2e-tests/convex-basic test:e2e
```
