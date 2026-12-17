---
'@composio/python-sdk': patch
---

`LlamaIndexProvider` now validates tool arguments on native async calls (`AsyncComposio`), the same way it does on sync calls. Invalid arguments raise a `ValidationError` instead of reaching the API, and schema defaults are filled in.
