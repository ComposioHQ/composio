---
'@composio/cli': patch
---

`composio link gmial` now suggests `gmail` without retrying the link. The CLI suggests a spelling only when both names have at least four characters and a single edit points to one clear match. For example, `otion` could mean either `motion` or `notion`, so the CLI shows how to browse toolkits instead.

The same typo hints appear in `dev connected-accounts link`, `dev toolkits info`, and `dev toolkits version`. `composio tools info` checks the available tool slugs for a typo before suggesting prefix matches.
