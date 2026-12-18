---
'@composio/cli': patch
---

Release builds of the CLI ignore the variables meant for working on the CLI itself: `COMPOSIO_GITHUB_API_BASE_URL`, `COMPOSIO_SKILL_MANIFEST_URL`, `DEBUG_OVERRIDE_UPGRADE_TARGET`, and `DEBUG_OVERRIDE_VERSION`. `COMPOSIO_GITHUB_ACCESS_TOKEN` is ignored too when `COMPOSIO_GITHUB_API_BASE_URL` names another address, because the token belongs to that address. `COMPOSIO_GITHUB_TAG` still pins the release that `composio upgrade` installs, and the installers still accept `COMPOSIO_GITHUB_API_BASE_URL`.
