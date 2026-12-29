---
'@composio/cli': minor
---

The CLI now updates itself to the latest stable release in the background. It installs only releases signed with the Composio release key, waits 48 hours after a release is published, and doesn't retry a release that failed to install for 24 hours. The next command you run in a terminal says which version it installed, or why the update failed.

Run `composio upgrade --auto off` to turn background updates off for an install, and `--auto on` to turn them back on. `composio upgrade <version> --pin` stays on a release. `composio upgrade <older-version>` goes back without turning updates off: the updater skips the release you left. Set `COMPOSIO_NO_AUTO_UPDATE=1` to turn updates off for one shell. Updates are off by default in CI and containers. Set `COMPOSIO_NO_AUTO_UPDATE=0` to allow them there. Updates don't run for beta releases, inside `composio run` scripts, or in directories with a `.env` file.

The installers, `composio upgrade`, and the background updater take turns changing an install. If a CLI upgrade stops partway, the next CLI update restores the previous files. The CLI also removes old files, including Windows executables set aside as `composio.exe.old-*`.
