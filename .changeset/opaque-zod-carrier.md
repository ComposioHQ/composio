---
'@composio/json-schema-to-zod': minor
---

Converted schemas now validate against the JSON Schema document itself instead of a translation into Zod checks.

- `jsonSchemaToZod()` returns a `ZodObject` for `type: 'object'` schemas and an opaque Zod schema for everything else, so code that inspects a converted string, number, array, or union through its Zod class or definition should read `getJsonSchemaSource()` instead.
- Validation issues use the `custom` code, or `unrecognized_keys` for unknown properties, with the JSON Schema validator's message at the path of the argument that failed.
- `.partial()`, `.extend()`, `.strict()`, and other structural edits now work on object schemas whose assertions all belong to single properties. They still throw when the schema asserts something about the whole object.
- The `parserOverride` and `depth` options and the `ParserOverride`, `ParserSelector`, and `Refs` types are removed.
- The `/validation` entry adds `validationIssues()` and `JsonSchemaValidationIssue`.
