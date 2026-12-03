---
'@composio/core': patch
'@composio/slim': patch
---

Concurrent `tools.execute()` calls for the same tool and version now share one schema fetch instead of each sending a request. A call that passes a `signal` still fetches on its own, so aborting it never fails another call. The schema cache now drops the least recently used schema past 500 entries, instead of the one fetched first.

Realtime trigger subscriptions retain at most 100 incomplete events per subscriber. Unfinished events expire 60 seconds after the first chunk, and chunk indices outside 0 through 1,000 are ignored.
