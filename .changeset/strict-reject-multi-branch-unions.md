---
'@composio/core': patch
'@composio/eve': patch
'@composio/mastra': patch
'@composio/openai': patch
'@composio/openai-agents': patch
'@composio/vercel': patch
'@composio/python-sdk': patch
---

Send tools whose parameters contain an `anyOf` or `oneOf` union with multiple object or array branches without strict mode, because a `null` inside such a union cannot be traced back to one branch. For the other strict tools, drop a `null` argument only where strict mode made an optional parameter required.
