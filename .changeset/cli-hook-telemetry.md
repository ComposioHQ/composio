---
'@composio/cli': minor
---

The Composio CLI hooks report two analytics events while PostHog telemetry is on: `CLI_AGENT_SESSION_STARTED` from `SessionStart`, and `CLI_AGENT_HOOK_NUDGED` from `UserPromptSubmit` with the number of cached toolkits a prompt named when the hook adds context. Neither sends prompt text or toolkit names, and the existing telemetry opt-outs stop both.
