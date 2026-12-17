---
'@composio/python-sdk': patch
---

`triggers.subscribe()` now waits for every chunk of a trigger event before it calls your handler, in any arrival order, as the TypeScript SDK does. It used to deliver a truncated payload, and lose the event, when the final chunk arrived early or another chunk was missing. An event that stays incomplete is dropped after 60 seconds. Characters outside the Basic Multilingual Plane, such as emoji, are no longer corrupted when they are split between two chunks.
