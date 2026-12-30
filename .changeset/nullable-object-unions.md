---
'@composio/json-schema-to-zod': patch
---

Accept `null` for a closed union of objects when one of its branches, or a schema a branch references, sets `nullable: true`. These unions were declared as `"type": "object"`, which rejected `null`.
