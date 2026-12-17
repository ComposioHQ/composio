---
'@composio/cli': minor
---

Add `composio doctor [--host claude|codex] [--online]`, which checks the CLI version, login, the `composio-cli` skill, the agent hooks, Codex hook trust, legacy Composio plugins, and telemetry without changing anything. It prints a checklist on stderr, JSON on stdout when piped, and exits 1 when a check fails. The hooks now also defer to an enabled `composio@composio-claude` plugin in Claude Code.
