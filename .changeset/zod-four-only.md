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

Zod 4 rejects infinite numbers and unsafe integers in integer fields, and treats some objects and explicit `undefined` values differently.
