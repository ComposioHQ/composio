---
'@composio/core': minor
'@composio/slim': minor
'@composio/python-sdk': minor
---

Add types for two more webhook events from the platform's webhook contract: `composio.connected_account.activated`, sent when a connected account becomes active, and `composio.trigger.disabled`, sent when Composio disables a trigger on its own. In TypeScript, parse them with `ConnectionActivatedEventSchema` and `TriggerDisabledEventSchema`, or with `WebhookEventSchema`, which now covers both. `WebhookEventTypes` gains `CONNECTION_ACTIVATED` and `TRIGGER_DISABLED`. In Python, use the `ConnectionActivatedEvent` and `TriggerDisabledEvent` TypedDicts and the `is_connection_activated_event` and `is_trigger_disabled_event` guards. `WebhookEventType` gains the same two values. `triggers.parse()` handles these events as before and still returns them on the raw payload.
