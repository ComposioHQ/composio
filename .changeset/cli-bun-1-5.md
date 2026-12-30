---
'@composio/cli': patch
---

Build the CLI with Bun 1.5.0, without the Bun command line (`--trim`), so the executable and its downloads are smaller than before.

Scripts run with `composio run` now follow [Bun 1.5 behaviour](https://bun.com/blog/release-notes/bun-v1.5.0#upgrading-to-1-5), with these differences:

- `process.execPath` is the Composio CLI and can no longer be used to run `bun`.
- A `bunfig.toml` in the working directory is no longer read.
- A file uploaded as `text/plain` no longer gets `;charset=utf-8` appended to its type.
