---
'@composio/core': patch
'@composio/json-schema-to-zod': patch
'@composio/python-sdk': patch
---

Strict mode: omit null placeholders correctly when `anyOf` object branches overlap. `omitNullToolArguments` (`omit_null_tool_arguments` in Python) kept a placeholder `null` when two branches shared a property or when a required field of the matching branch also accepted `null`, so the tool rejected arguments the strict schema allowed. Each branch is now tried with only the nulls it rejects left out, and the first branch in schema order that accepts the result decides. Python now reads OpenAPI `nullable` the way TypeScript does when it picks a branch, so both SDKs return the same arguments. A property name that contains `%` no longer hides the union below it in TypeScript.

`@composio/json-schema-to-zod/validation` adds `createJsonSchemaValidatorsAt()`, which validates many branches of one document and prepares the document once.
