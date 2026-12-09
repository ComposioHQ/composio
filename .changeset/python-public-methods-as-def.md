---
'@composio/python-sdk': patch
---

`connected_accounts.get()`, `list()`, `delete()`, `update_status()`, `enable()` and `disable()`, and `triggers.list_enum()`, `delete()`, `enable()` and `disable()` are now regular methods with their own signatures and docstrings, so they appear in the SDK reference and in IDE hints. Call them as before; they no longer accept the generated client's request options such as `timeout` or `extra_headers`.
