---
'@composio/core': patch
'@composio/convex': patch
'@composio/python-sdk': patch
---

Update the TypeScript and Python API clients to 2.4.0. Toolkit auth details expose the scope catalog as `allScopes`. Shared connected accounts can omit ACL user lists, and Convex verifies ownership even when the API omits the account's user ID.
