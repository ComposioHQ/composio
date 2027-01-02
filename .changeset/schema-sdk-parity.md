---
'@composio/core': patch
'@composio/json-schema-to-zod': minor
'@composio/python-sdk': minor
---

Python and TypeScript now read a tool's JSON Schema the same way, so they accept and reject the same arguments.

- A schema whose keyword has a value of the wrong kind, such as `minLength: "3"` or `type: 5`, now fails when the tool is built. TypeScript used to ignore the keyword, and Python could raise a raw `TypeError`.
- Both SDKs check the same 11 string formats with the same rules. Every other `format` is an annotation.
- `contentEncoding: base64` applies to strings even when the schema declares no `type`.
- Patterns follow JavaScript's Unicode rules in both SDKs. In Python, `\d` and `\w` now match ASCII only. TypeScript now supports `\p{...}` for general categories and scripts.
- References that depend on a Draft 7 `$id` resolve the same way, and large schemas with many shared definitions convert much faster in Python.
