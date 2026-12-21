---
'@composio/cli': minor
---

The CLI now updates itself to the latest stable release in the background. It installs only releases signed with the Composio release key, waits 48 hours after a release is published, and doesn't retry a release that failed to install for 24 hours. The next command you run in a terminal says which version it installed, or why the update failed.

Run `composio upgrade --auto off` to turn background updates off for an install, and `--auto on` to turn them back on. `composio upgrade <version> --pin` stays on a release. `composio upgrade <older-version>` goes back without turning updates off: the updater skips the release you left. Set `COMPOSIO_NO_AUTO_UPDATE=1` to turn updates off for one shell. Updates don't run in CI, in containers, for beta releases, inside `composio run` scripts, or in directories with a `.env` file.

The installers, `composio upgrade` and the background updater now take turns on an install, put back the files they replaced when an update fails partway, and remove what earlier updates left behind, including Windows executables set aside as `composio.exe.old-*`.
