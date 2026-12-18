---
'@composio/cli': patch
---

Remove environment variables that duplicated other settings. The CLI no longer reads `COMPOSIO_GITHUB_OWNER`, `COMPOSIO_GITHUB_REPO`, `COMPOSIO_AGENT` (use `COMPOSIO_CALLER_AGENT`), or the unprefixed `GITHUB_TAG`, `GITHUB_ACCESS_TOKEN`, `GITHUB_API_BASE_URL`, `GITHUB_OWNER` and `GITHUB_REPO` when it restores missing support files (use `COMPOSIO_GITHUB_TAG` and `COMPOSIO_GITHUB_ACCESS_TOKEN`). The shell installer, `install.sh`, still accepts `COMPOSIO_GITHUB_OWNER` and `COMPOSIO_GITHUB_REPO`.
