---
'@composio/core': patch
'@composio/slim': patch
---

`@composio/core` and `@composio/slim` now load V8-compatible builds in default Convex actions. Use a `"use node"` action for SDK-managed file transfers so the SDK can validate the destination before fetching.
