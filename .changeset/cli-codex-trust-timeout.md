---
'@composio/cli': patch
---

Prevent `composio setup hooks` and `composio setup --managed` from hanging when Codex ignores the shutdown signal after a hook trust check times out.
