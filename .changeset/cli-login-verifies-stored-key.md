---
'@composio/cli': patch
---

`composio login` now checks the stored login's API key with the backend before saying you're already logged in. When the key was revoked or rotated, it starts a new login instead of leaving you stuck with "Invalid or revoked user API key". A rejected key from `COMPOSIO_USER_API_KEY` or a saved agent identity fails with how to replace it. If the backend can't be reached, the stored login is kept as before.
