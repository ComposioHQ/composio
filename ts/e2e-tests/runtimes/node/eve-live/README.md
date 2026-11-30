# @e2e-tests/node-eve-live

Runs `@composio/eve` inside a built eve server against the live Composio API and a real Claude model. The agent searches for a Hacker News tool with `COMPOSIO_SEARCH_TOOLS` and runs it with `COMPOSIO_MULTI_EXECUTE_TOOL`. Requires `COMPOSIO_API_KEY` and `ANTHROPIC_API_KEY`; set `COMPOSIO_BASE_URL` to target staging.
