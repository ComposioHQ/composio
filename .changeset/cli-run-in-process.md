---
'@composio/cli': minor
---

**Breaking:** `composio run` executes inline and file scripts in a JavaScript interpreter inside the CLI instead of in Bun.

- The injected helpers, async JavaScript, and TypeScript syntax still work.
- Runtime imports are limited to the built-in `zod` and `process` shims. Scripts that import local files or npm packages, or use Bun or other Node.js APIs, need changes.
- Interrupting a run aborts its in-flight helper calls and `fetch()` requests.
- The CLI no longer installs the TypeScript compiler or executable companion modules.
