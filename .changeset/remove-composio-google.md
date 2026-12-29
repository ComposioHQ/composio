---
'@composio/python-sdk': minor
---

Remove the deprecated `composio-google` package (`GoogleProvider`) and replace it with `composio-gemini` (`GeminiProvider`), which works with both the Gemini API and Vertex AI. `composio-google` 0.36.0 is the last release and stays installable from PyPI. `GeminiProvider` returns native tools, so run the tool loop with `handle_response` as its README shows: https://github.com/ComposioHQ/composio/tree/next/python/providers/gemini#readme
