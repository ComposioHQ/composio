---
'@composio/cli': patch
---

The CLI now requires a published SHA-256 checksum before it restores its missing support files or installs its agent skill, as `composio upgrade` already does. Before, it skipped the check when the release didn't publish a checksum for the file.
