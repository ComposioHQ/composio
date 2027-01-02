---
'@composio/core': minor
'@composio/slim': minor
'@composio/json-schema-to-zod': minor
'@composio/claude-agent-sdk': minor
'@composio/mastra': minor
'@composio/typesafe': minor
---

**Breaking change.** Install `zod@^4.6.7` and rebuild your custom tool schemas with imports from `zod`. Earlier Zod releases are no longer supported.

If you catch validation errors, import `ZodError` from `zod`. Checks against `zod/v3` no longer match. Read `error.issues` instead of `error.errors`. The same applies to the cause of a Composio `ValidationError`.

The SDK also follows Zod 4 where it differs from Zod 3. Numbers such as `limit` must be finite, integer fields such as `timeout` must be safe integers, and headers and other string maps must be plain objects.
