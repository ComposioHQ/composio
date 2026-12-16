---
'@composio/cli': minor
---

The CLI now updates itself to the latest stable release in the background. Set `COMPOSIO_NO_AUTO_UPDATE=1` to turn this off. It is off in CI, for beta releases, in directories with a `.env` file, and for releases pinned with `composio upgrade <version>` or `COMPOSIO_INSTALL_VERSION`; run `composio upgrade` without a version to resume automatic updates. If an automatic update fails, the installed version stays in place.
