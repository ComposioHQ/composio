---
'@composio/core': patch
'@composio/python-sdk': patch
---

Parse trigger webhooks whose `user_id` is `null`. TypeScript `triggers.parse()` no longer reports V3 events under the `composio.trigger.message` slug with empty IDs, or rejects V2 events, and Python `verify_webhook()` returns `""` instead of `None` for a V2 event's `user_id`.
