---
'@composio/python-sdk': patch
---

Fix `GeminiProvider.handle_response()` and `ahandle_response()` raising `AttributeError` when a Gemini response candidate has no content. Both now return `([], False)`.
