---
'@composio/python-sdk': patch
---

`AnthropicProvider` and strict `OpenAIResponsesProvider` now restore a tool call's arguments on any provider instance, not only the one that wrapped the tool. This covers the provider you passed to `AsyncComposio`, `composio.provider` running tools your own instance wrapped, and tools reused across instances. Before, those calls sent Anthropic arguments under their renamed parameter names, and strict Responses arguments with their `null` placeholders. `AnthropicProvider` helpers now accept `tools=` like `OpenAIResponsesProvider`, and both accept declarations wrapped by any instance. If different schemas were fetched for the same tool, pass `tools=` with the declarations you sent to the model.
