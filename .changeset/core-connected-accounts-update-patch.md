---
'@composio/core': minor
---

`composio.connectedAccounts.update()` accepts `alias` and `connection` again and sends them in one request, as the docs and the Python SDK do. Use `PatchConnectedAccountParams` to type these updates. An empty `alias` clears it, and a PATCH update requires at least one of `alias` or `connection`.

`update(id, { enabled })` still works and logs a deprecation warning. `UpdateConnectedAccountParams` and `UpdateConnectedAccountParamsSchema` still describe `{ enabled }`. The method now rejects extra fields on the status input with `ValidationError` before sending a request. If you passed a larger object, pass only `{ enabled }` or use `enable()` or `disable()`.
