---
'@composio/python-sdk': patch
---

The Python OpenAI Chat Completions handlers `handle_tool_calls()` and `ahandle_tool_calls()` now raise `ValueError` before executing any tools if the first choice contains an unsupported tool call. Previously, a custom call could trigger an `AttributeError` after earlier functions had already run.
