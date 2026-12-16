---
'@composio/core': patch
'@composio/python-sdk': patch
---

Parse trigger webhooks the way the platform's webhook contract describes them, with the same behavior in TypeScript and Python.

- A trigger webhook whose `user_id` is `null` now parses, with `userId` / `user_id` set to `""`. TypeScript `triggers.parse()` used to report such a V3 event under the `composio.trigger.message` slug with empty IDs and rejected such a V2 event. Python `verify_webhook()` used to return `None` for a V2 event's `user_id`.
- A `composio.trigger.message` with missing or mistyped metadata is now rejected instead of being reported as a generic event. `triggers.parse()` and `verifyWebhook()` throw `ComposioWebhookPayloadError`, and Python `parse()` and `verify_webhook()` raise `WebhookPayloadError`. The error names the failing fields. `triggers.subscribe()` logs and skips such a message without calling your callback.
- The toolkit slug of a V3 trigger message now comes from its `toolkit_slug` field, uppercased, so `one_drive` triggers report `ONE_DRIVE` instead of `ONE`. Payloads without `toolkit_slug` still use the first segment of the trigger slug.
- A realtime trigger event in the legacy format whose `clientUniqueUserId` is `null` now reports an empty user id instead of `null` / `None`.
