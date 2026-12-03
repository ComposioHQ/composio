# @composio/eve

## 0.1.0

### Minor Changes

- ce5a8a4: Add `@composio/eve`, the Composio provider for the eve agent framework (eve 1.4 or later, Node.js 24 or later). It ships `EveProvider`, `defineComposioTools`, `requireApprovalForTools`, `denyEveToolCall`, and the `(ctx, next)` hook types that `@composio/experimental/eve` exported. Change imports from `@composio/experimental/eve` to `@composio/eve`. Compared with `@composio/experimental/eve`, eve rebuilds the tools after a restart, so a call waiting for approval resumes in the new process, and every wrapped tool applies eve's `steered()` policy: while someone else's message steers the turn, eve asks the turn's caller before a Composio tool runs on their connected accounts.

### Patch Changes

- b68c6d0: Refresh TypeScript runtime and provider test dependencies, including the core OpenAI client and the Cloudflare Workers types. Update the Python release tooling to semver 3.1.3.
