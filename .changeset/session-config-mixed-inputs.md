---
'@composio/core': patch
'@composio/slim': patch
'@composio/python-sdk': patch
---

`sessions.create()` and `session.update()` now send `toolkits`, `tools`, `tags` and local tools together with `experimental.sessionConfigId` instead of throwing a `ValidationError` before the request. The API decides whether the combination is allowed and returns its own error when it isn't. `session.update()` also accepts `experimental: { sessionConfigId: null }` (Python: `experimental={"session_config_id": None}`) and sends it as `session_config_id: null`.
