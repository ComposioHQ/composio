---
'@composio/core': patch
'@composio/eve': patch
'@composio/mastra': patch
'@composio/openai': patch
'@composio/openai-agents': patch
'@composio/python-sdk': patch
'@composio/vercel': patch
---

Replace runtime union-branch guessing during strict null omission with a single conservative kind classifier and a projection-compiled `StrictOmissionPlan` (`placeholders` and `owners`). Unions with multiple candidate object or array branches are reported in `strict.unsupported`, and strict providers replay the compiled plan directly.
