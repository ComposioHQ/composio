---
'@composio/cli': patch
---

Stop sending CLI telemetry to PostHog. The CLI no longer spawns its analytics worker, makes PostHog capture requests, creates or sends an analytics install ID, or links a login to an analytics identity.
