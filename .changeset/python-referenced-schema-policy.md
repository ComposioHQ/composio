---
'@composio/python-sdk': patch
---

Fix tool parameter schemas that use `$ref` inside a composition or condition. References to a branch or definition beside a `$ref` keep their target, a referenced `if` or `not` no longer ignores objects with undeclared properties, and a definition shared by `if` and `dependentSchemas` closes the object. An authored `unevaluatedProperties` now decides which undeclared properties an object accepts. Both SDKs now treat these schemas the same way.
