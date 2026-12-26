---
'@composio/python-sdk': patch
---

Declare `"type": "object"` on composed tool parameters that only accept objects, such as an `anyOf` of object schemas, so Python sends providers the same schema as the TypeScript SDK. Unions that also accept other types stay untyped. In Draft 7 schemas, keywords beside a `$ref` are left as authored.
