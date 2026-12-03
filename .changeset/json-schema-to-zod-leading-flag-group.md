---
'@composio/json-schema-to-zod': patch
---

A `pattern` or `patternProperties` key that starts with `(?i)`, `(?s)`, `(?is)`, or `(?si)` now converts instead of throwing `InvalidPatternError`. The group makes the whole pattern case-insensitive, lets `.` match line terminators, or both, matching what the Python SDK already accepts. JSON Schema emitted from the converted model keeps the authored pattern. Other inline flag syntax, such as `(?m)` or a flag group after the start of the pattern, still fails conversion.
