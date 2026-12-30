---
'@composio/cli': minor
---

Security fixes. Upgrade before you run the CLI in a directory you don't trust.

- The CLI and `composio run` scripts no longer load `bunfig.toml` or `.env` files from the working directory. A script that needs its project's `.env` can call `process.loadEnvFile()`. To configure the CLI, export variables in your shell.
- `proxy()` in `composio run` scripts now checks your tool permissions before each request, like `composio proxy`, and rejects when they deny it. If a toolkit has several connected accounts and none is aliased `default`, choose one with `proxy("gmail", { account: "work" })`. When Composio does not make the call, the error has the message that `composio proxy` prints, and no longer has `status` or `response`.
