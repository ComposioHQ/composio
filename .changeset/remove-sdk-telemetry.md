---
'@composio/core': minor
'@composio/mastra': patch
'@composio/python-sdk': minor
---

The SDKs no longer send usage metrics or error reports to `telemetry.composio.dev`. Options that controlled it stay accepted but do nothing: `allowTracking` and `host` in TypeScript, `allow_tracking` in Python. `composio.flush()` and the exported `telemetry` object are deprecated no-ops kept for compatibility. `@composio/mastra` no longer reports unresolved `$ref` warnings as telemetry; it still logs them.
