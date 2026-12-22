# @composio/convex

## 0.1.1

### Patch Changes

- c7d7150: Update the API client dependencies to 2.7.0 to include the latest API changes.

## 0.1.0

### Minor Changes

- 41e90c3: Add `@composio/convex`, a Convex component for Composio. It stores Tool Router sessions, connected accounts, and verified webhook events in component tables, and runs in Convex's default V8 runtime. The `Composio` client builds AI SDK tools for `@convex-dev/agent`, starts and syncs OAuth connections, executes tools directly, manages triggers, and mounts a signed V3 webhook route. `composio.api()` exposes browser-callable functions that derive the user on the server.

  The component supports server-side continuation for tool calls that require approval or other user input. Webhook retries preserve unfinished deliveries, and connection reconciliation preserves updates that arrived after the sync began.

- 3ebc1fe: Refresh TypeScript SDK and provider dependencies.
