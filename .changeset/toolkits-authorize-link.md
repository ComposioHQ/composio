---
'@composio/core': patch
'@composio/python-sdk': patch
---

Start `toolkits.authorize()` connections for Composio-managed OAuth through Connect Link. The legacy endpoint rejects these auth configs. The returned request is initially `INITIATED`. Send the user to its `redirectUrl` (`redirect_url` in Python) to complete authorization. Custom auth configs and other schemes continue to use direct initiation.
