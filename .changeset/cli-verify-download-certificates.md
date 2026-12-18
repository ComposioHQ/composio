---
'@composio/cli': patch
---

`composio upgrade`, the update check, skill installs, and the repair of missing support files now check TLS certificates even when `NODE_TLS_REJECT_UNAUTHORIZED=0`. Behind a proxy that signs its own certificates, set `NODE_EXTRA_CA_CERTS` to the proxy's certificate in your shell.
