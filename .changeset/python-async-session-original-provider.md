---
'@composio/python-sdk': patch
---

`AnthropicProvider` and strict `OpenAIResponsesProvider` now raise a `RuntimeError` when you execute a tool call on a provider you passed to `AsyncComposio`, if the call is for a tool that the client's copy wrapped. These calls used to send Anthropic arguments under their renamed parameter names, and strict Responses arguments with their `null` placeholders. Call the helpers on `composio.provider` instead.
