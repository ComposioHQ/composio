---
'@composio/python-sdk': patch
---

Fix tool parameter schemas that use `$ref` inside a composition or condition. References to a branch or definition beside a `$ref` keep their target, a referenced `if` or `not` no longer ignores objects with undeclared properties, and a definition shared by `if` and `dependentSchemas` closes the object. The TypeScript SDK already behaved this way.
