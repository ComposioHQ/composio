---
'@composio/core': patch
'@composio/python-sdk': patch
---

Listing a session's tools now fails with an error when the API repeats a pagination cursor or returns more than 100 pages, instead of requesting pages forever. TypeScript throws `ComposioToolFetchError`, and Python raises `ErrorFetchingResource`.
