---
'@composio/cli': patch
---

`COMPOSIO_ORG_ID` now selects the org for every command, ahead of the one `composio login` or `composio orgs switch` stored. With `COMPOSIO_USER_API_KEY`, it lets the CLI run without a stored login, as in a container. While it is set, `composio orgs switch` fails without changing the stored org, `composio login` warns when it stores a different org, and `composio whoami` reports the org's source in `current_org_source`.
