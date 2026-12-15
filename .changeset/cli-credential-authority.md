---
'@composio/cli': patch
---

When the OS keyring is unavailable, logging out or clearing a rejected login now stays in effect after a restart. The CLI preserves newer logins in other cache directories and prevents stale commands from changing a replacement login's organization. Commands such as `composio whoami` can read a saved JSON login from a read-only home.
