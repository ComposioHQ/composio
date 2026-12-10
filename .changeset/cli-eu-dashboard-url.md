---
'@composio/cli': patch
---

`COMPOSIO_BASE_URL` set to a Composio backend now selects that backend's Dashboard when `COMPOSIO_WEB_URL` is not set, so `composio login` against the EU backend (`https://backend-eu.composio.dev`) opens the EU Dashboard instead of `dashboard.composio.dev`.

An EU login saved by an earlier CLI, which recorded the production Dashboard next to the EU backend, now uses the EU Dashboard too, so its key and tool executions stay in the EU deployment.
