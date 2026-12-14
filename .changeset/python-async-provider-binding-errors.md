---
'@composio/python-sdk': patch
---

Raise a clear error when you call an async execution helper on the provider you passed to `AsyncComposio` instead of on `composio.provider`. `GeminiProvider.ahandle_response()` previously returned `([], False)` without running the tool, and other providers raised an `AttributeError`.
