---
'@composio/core': patch
'@composio/python-sdk': patch
---

Start `toolkits.authorize()` connections through the Connect Link endpoint. The legacy `POST /api/v3/connected_accounts` endpoint rejects Composio-managed OAuth auth configs, so `authorize()` failed with a 400 for the default managed setup. It now returns a connection request with a `redirectUrl` (`redirect_url` in Python) like `connectedAccounts.link()`.
