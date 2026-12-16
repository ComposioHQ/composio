---
'@composio/cli': patch
---

`composio login` now checks a saved login with the backend before reporting that you are already logged in. If the backend has revoked the key, the CLI starts a new login on the same backend.
