# @e2e-tests/node-eve

Runs `@composio/eve` inside a built eve server (`eve build` + `eve start`) with a mock model and fake Composio tools, so it needs no API keys. It covers a call that waits for approval across a server restart, and eve's `steered()` gate when a second user's message joins a running turn.
