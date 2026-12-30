---
'@composio/json-schema-to-zod': patch
---

Accept `null` for a closed `anyOf` of objects when one of its branches, or a schema a branch references, sets `nullable: true`. These unions were declared as `"type": "object"`, which rejected `null`. Schemas with an unused definition that references itself no longer overflow the stack, and a branch typed `["object"]` counts as an object. An authored `unevaluatedProperties` now decides which undeclared properties an object accepts.
