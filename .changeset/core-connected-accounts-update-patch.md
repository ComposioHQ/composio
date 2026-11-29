---
'@composio/core': minor
---

`composio.connectedAccounts.update()` accepts `alias` and `connection` again and sends them to the connected account in one request, as the docs and the Python SDK do. Both used to throw `ValidationError`. An empty `alias` clears it, and an update with neither field throws `ValidationError`. `UpdateConnectedAccountParams` now describes these fields instead of `{ enabled }`. `update(id, { enabled })` still works but is deprecated and logs a warning; use `enable()` or `disable()` instead. Combining `enabled` with `alias` or `connection` throws `ValidationError` without sending a request.
