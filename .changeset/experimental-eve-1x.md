---
'@composio/experimental': minor
---

`@composio/experimental/eve` now targets eve 1.x and requires eve 1.4 or later; eve 0.x is no longer supported. `defineComposioTools` uses eve 1.x's `defineDynamic(fn)` resolver, so eve rebuilds Composio tools and their callbacks whenever it evaluates them, and a call parked for approval no longer fails after a process restart. Every wrapped tool now applies eve's `steered()` policy, so a call made while someone else's message steers the turn asks the turn's caller before it runs on their connected accounts.
