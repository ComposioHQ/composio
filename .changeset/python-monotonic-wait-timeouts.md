---
'@composio/python-sdk': patch
---

`wait_for_connection()` and `triggers.subscribe()` in the sync Python SDK now measure their timeouts with a monotonic clock. Previously, a system clock change during the wait could end it early or extend it past the timeout.
