---
'@composio/cli': patch
---

With `security` set to `keychain` or `keychain-subprocess`, a logout stays in effect after a restart, even when the OS keyring was unavailable while you logged in or out. The CLI no longer pairs an older keyring key with a newer login's org, no longer removes a login another cache directory (`COMPOSIO_CACHE_DIR`) saved to the shared keyring, and `composio orgs switch` no longer changes a login another process replaced.
