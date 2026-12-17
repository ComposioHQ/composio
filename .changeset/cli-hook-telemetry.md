---
'@composio/cli': minor
---

The Composio CLI hooks report two analytics events while PostHog telemetry is on: `CLI_AGENT_SESSION_STARTED` from `SessionStart`, and `CLI_AGENT_HOOK_NUDGED` from `UserPromptSubmit` when a prompt names a cached toolkit and the hook adds context. Neither sends prompt text, and the existing telemetry opt-outs stop both.
