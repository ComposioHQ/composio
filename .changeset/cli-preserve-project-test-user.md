---
'@composio/cli': patch
---

`composio dev` now keeps the project's test user when `.composio/.env` selects the same organization and project as the nearest valid `.composio/project.json`.
