---
'@composio/eve': minor
---

Add `@composio/eve`, the Composio provider for the eve agent framework (eve 1.4 or later, Node.js 24 or later). It ships `EveProvider`, `defineComposioTools`, `requireApprovalForTools`, `denyEveToolCall`, and the `(ctx, next)` hook types that `@composio/experimental/eve` exported. Change imports from `@composio/experimental/eve` to `@composio/eve`. Compared with `@composio/experimental/eve`, eve rebuilds the tools after a restart, so a call waiting for approval resumes in the new process, and every wrapped tool applies eve's `steered()` policy: while someone else's message steers the turn, eve asks the turn's caller before a Composio tool runs on their connected accounts.
