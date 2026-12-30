---
'@composio/cli': patch
---

CLI usage telemetry is sent to PostHog again. The CLI spawns its analytics worker, sends capture requests, keeps an analytics install ID, and links a login to an analytics identity. Existing opt-outs still apply: set `COMPOSIO_CLI_TELEMETRY_DISABLED`, `COMPOSIO_DISABLE_TELEMETRY`, or `TELEMETRY_DISABLED` to turn it off. The CLI also sends nothing when `CI` is set.
