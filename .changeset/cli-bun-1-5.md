---
'@composio/cli': patch
---

Build the CLI with Bun 1.5.0. The executable and its downloads are larger than before (about 50% on macOS ARM64). Scripts run with `composio run` now follow [Bun 1.5 behaviour](https://bun.com/blog/release-notes/bun-v1.5.0#upgrading-to-1-5), and a file uploaded as `text/plain` no longer gets `;charset=utf-8` appended to its type.
