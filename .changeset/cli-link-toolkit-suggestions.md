---
'@composio/cli': patch
---

`composio link` and `composio dev connected-accounts link` now suggest toolkits when the slug is not recognized. `composio link google-sheets` lists the closest toolkits under "Did you mean?" and prints the command that links the first one (`composio link googlesheets`). A suggestion that differs from what you typed only in case or separators comes first.
