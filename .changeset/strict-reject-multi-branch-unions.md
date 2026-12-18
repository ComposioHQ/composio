---
'@composio/core': patch
'@composio/python-sdk': patch
---

Report `anyOf` and `oneOf` unions with multiple object or array branches as unsupported in strict mode so providers send those tools without strict mode instead of guessing union branches during null-placeholder omission.
