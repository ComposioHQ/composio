---
'@composio/cli': patch
---

Show a cached upgrade notice on stderr when tools such as coding agents capture `composio version`. Keep stdout parseable, point to `composio version --check` in root help, and show a single update status when running the explicit check.
