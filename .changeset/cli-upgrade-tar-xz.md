---
'@composio/cli': patch
---

`composio upgrade` on macOS and Linux prefers checksummed `.tar.xz` release archives when available. ZIP remains available for Windows, existing installers, and older releases. The CLI verifies a SHA-256 checksum for every remote upgrade.
