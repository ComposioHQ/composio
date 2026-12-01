---
'@composio/core': patch
'@composio/slim': patch
---

`@composio/core` and `@composio/slim` now declare a `convex` export condition, so Convex actions running in the default V8 runtime bundle the edge builds of `#platform`, file handling, config defaults and the SSRF guard instead of failing on Node built-ins. `"use node"` actions still resolve the Node builds.
