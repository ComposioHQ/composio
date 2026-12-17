---
'@composio/core': minor
'@composio/slim': minor
'@composio/python-sdk': minor
---

Add types for two more webhook events from the platform's webhook contract: `composio.connected_account.activated`, sent when a connected account becomes active, and `composio.trigger.disabled`, sent when Composio disables a trigger on its own. In TypeScript, parse them with `ConnectionActivatedEventSchema` and `TriggerDisabledEventSchema`, or with `WebhookEventSchema`, which now covers both. `WebhookEventTypes` gains `CONNECTION_ACTIVATED` and `TRIGGER_DISABLED`. In Python, use the `ConnectionActivatedEvent` and `TriggerDisabledEvent` TypedDicts and the `is_connection_activated_event` and `is_trigger_disabled_event` guards. `WebhookEventType` gains the same two values. `triggers.parse()` handles these events as before and still returns them on the raw payload.

In Python, `is_connection_expired_event`, `is_connection_activated_event`, and `is_trigger_disabled_event` now check the whole payload, not just its `type`. A guard returns `True` only when every field its TypedDict requires is present with the right type, without converting values such as `"false"` for a boolean. That's the same set of payloads the matching TypeScript schema accepts. Fields the SDK doesn't know are still allowed. This changes `is_connection_expired_event`: a payload with the right `type` but a missing or malformed field now returns `False`. The connection event TypedDicts also accept a null `id_token` and a fractional `expires_in` in the connection state, as the contract allows.

Python session webhooks accept a file size in `binary_data.size` that is not a whole number, as the webhook contract and the TypeScript SDK do. Before, `sessions.webhooks.parse()` rejected such an `after_execute` event.
