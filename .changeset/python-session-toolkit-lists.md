---
'@composio/python-sdk': patch
---

Sync and async sessions now accept `session.update(toolkits=["github"])`, just like session creation. A list replaces the toolkit allowlist. Pass `[]` for an empty allowlist or `None` to remove the filter.
