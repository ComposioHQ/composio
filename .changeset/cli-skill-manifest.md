---
'@composio/cli': minor
---

Deliver Composio skills from the decoupled `ComposioHQ/plugins` manifest with deterministic A/B variant bucketing. Confirm selected official bundles against their published release manifest and attach `skill_version` and `skill_variant` for the default managed skill to CLI telemetry events.

Refresh CLI-managed skills in the background during `composio execute`, `composio proxy`, and `composio run`. Re-running `composio setup --yes` checks for a new manifest skill, and interactive login installs the skill for Codex when it detects a Codex session.
