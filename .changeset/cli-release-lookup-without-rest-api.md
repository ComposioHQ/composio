---
'@composio/cli': patch
---

The CLI resolves the latest stable release from the `cli-release-metadata` branch's `latest.txt` and reads release assets from the release download URL, verified against the release's `checksums.txt`, instead of GitHub's REST API, which allows 60 anonymous requests an hour per IP. This covers the background update check, `composio upgrade`, and `composio setup` and `composio setup skill`, which installs the `composio-cli` skill. The beta channel, mirrors, custom `COMPOSIO_GITHUB_*` sources, and releases those paths cannot serve still use the release API, which now sends `COMPOSIO_GITHUB_ACCESS_TOKEN` when set. A rate-limited release lookup now says so, with the reset time, instead of reporting the release as not found.
