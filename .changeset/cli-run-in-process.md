---
'@composio/cli': minor
---

**Breaking:** `composio run` executes inline and file scripts in a JavaScript interpreter inside the CLI instead of in Bun.

- The injected helpers, async JavaScript, and TypeScript syntax still work.
- Scripts can import local files, `zod`, and `node:fs`, `node:path`, `node:os`, `node:url` and `node:process`, and use `Bun.file()` and `Bun.write()`. Scripts that import npm packages, start processes, or use other Node.js or Bun APIs need changes.
- A rejected promise that the script doesn't await no longer stops it. The run finishes, then exits `1`.
- Interrupting a run aborts its in-flight helper calls and `fetch()` requests, so a tool call that has not been sent yet is not sent.
- [Script compatibility](https://docs.composio.dev/docs/cli/workflows#script-compatibility) lists the differences from Bun.
- The CLI no longer installs the TypeScript compiler or executable companion modules.
