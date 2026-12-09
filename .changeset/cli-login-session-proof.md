---
'@composio/cli': patch
---

`composio login` now proves that the terminal finishing a browser login is the one that started it, so a leaked login URL or session id no longer yields an API key. The CLI prints a confirmation code next to the login URL; check that the browser approval page shows the same code before you approve.
