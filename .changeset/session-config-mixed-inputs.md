---
'@composio/core': patch
'@composio/slim': patch
'@composio/python-sdk': patch
---

You can now combine a linked Session config with `toolkits`, `tools` or `tags` when creating or updating a session. Both sets of restrictions apply. Apollo rejects these fields with a copied config. Both SDKs reject hooks and local tool definitions with a config ID.

Python now forwards `experimental={"session_config_id": "sc_…"}` on create. To detach a config and keep the session’s own filters, pass `experimental: { sessionConfigId: null }` to `session.update()` in TypeScript or `experimental={"session_config_id": None}` in Python.
