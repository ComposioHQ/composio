---
'@composio/cli': patch
---

`composio link gmial` now suggests `gmail` without retrying the link. The same typo hints appear in `dev connected-accounts link`, `dev toolkits info`, and `dev toolkits version`. `composio tools info` checks the available tool slugs for a typo before suggesting prefix matches.
