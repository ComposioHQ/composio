---
'@composio/cli': patch
---

When Composio rejects a saved user key, the CLI logs you out and shows how to sign back in. Running `composio login` checks the saved key and starts a new login if it was revoked.
