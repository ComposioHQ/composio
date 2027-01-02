---
'@composio/core': minor
'@composio/json-schema-to-zod': minor
'@composio/python-sdk': minor
---

Python and TypeScript now read a tool's JSON Schema by the same rules, and CI compares their answers.

- A schema whose keyword has a value of the wrong kind, such as `minLength: "3"` or `type: 5`, now fails when the tool is built. TypeScript used to ignore the keyword, and Python could raise a raw `TypeError`.
- Both SDKs check the same 11 string formats with the same rules, plus the numeric `int64`. Every other `format` is an annotation.
- `contentEncoding: base64` applies to strings even when the schema declares no `type`.
- Patterns follow JavaScript's Unicode rules in both SDKs. In Python, `\d` and `\w` now match ASCII only. TypeScript now supports `\p{...}` for general categories and scripts.
- References that depend on a Draft 7 `$id` resolve the same way, and large schemas with many shared definitions convert much faster in Python.
- Building a tool now fails when its schema declares the same `$id` or anchor twice, nests deeper than 128 levels, or holds more than 16,384 characters of patterns.
- TypeScript no longer refuses a tool whose schema names an unknown type. No value matches that type. `JSONSchemaProperty['type']` therefore allows any string, and editors still suggest the seven standard names.
- Python models keep property names such as `_id` and `model_config`, and build nested objects that are declared through `allOf`.
- Infinity and NaN fail validation everywhere, including inside arrays and objects.
