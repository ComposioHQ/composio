---
'@composio/cli': patch
---

Build the CLI with Bun 1.5.0, without the Bun command line (`--trim`), so the executable and its downloads are smaller than before.

A `text/plain` file that a `composio run` script uploads no longer gets `;charset=utf-8` appended to its type.
