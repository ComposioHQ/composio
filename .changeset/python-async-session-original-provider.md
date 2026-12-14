---
'@composio/python-sdk': patch
---

`AnthropicProvider` and strict `OpenAIResponsesProvider` async helpers now raise a `RuntimeError` when you pass `session=` to the provider you gave `AsyncComposio` instead of to `composio.provider`, unless that provider wrapped the tool itself. These calls used to send Anthropic arguments under their renamed parameter names, and strict Responses arguments with their `null` placeholders.
