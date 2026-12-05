---
'@composio/core': patch
'@composio/slim': patch
'@composio/python-sdk': patch
---

Run `session.tools()` execution modifiers once around each provider-visible call, including local tools and the full `COMPOSIO_MULTI_EXECUTE_TOOL` batch. `beforeExecute` can rewrite local and remote arguments before dispatch, and `afterExecute` can transform the merged response before it reaches the agent. A batch that mixes local and remote tools now sends its remote part first, so an approval or input request reaches the caller before any local tool runs.
