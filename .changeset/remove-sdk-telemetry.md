---
'@composio/core': minor
'@composio/mastra': patch
'@composio/python-sdk': minor
---

The SDKs no longer send usage metrics or error reports to `telemetry.composio.dev`. Options that controlled it stay accepted but do nothing: `allowTracking` and `host` in TypeScript, `allow_tracking` in Python. `composio.flush()` and the exported `telemetry` object are deprecated no-ops kept for compatibility, and `telemetry.instrument()` still binds async methods. `@composio/mastra` no longer reports unresolved `$ref` warnings as telemetry; it still logs them.

Two side effects in `@composio/core`: the SDK no longer installs `beforeExit`, `SIGINT` and `SIGTERM` handlers to flush telemetry, so signals reach your own handlers and the process exits without waiting; and thrown errors no longer carry an `errorId` (`ComposioError.errorId` is deprecated and always `undefined`, and the global `Error.errorId` type is gone).
