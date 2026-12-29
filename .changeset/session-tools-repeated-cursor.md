---
'@composio/core': patch
'@composio/python-sdk': patch
---

Listing a session's tools now fails with an error when the API repeats a pagination cursor, instead of requesting pages forever. TypeScript throws `ComposioToolFetchError`, and Python raises `ErrorFetchingResource`.
