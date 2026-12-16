---
'@composio/core': patch
'@composio/python-sdk': patch
---

Accept `composio.connected_account.expired` webhook events that omit the deprecated `data.user_id`. The platform's webhook contract marks the field optional and plans to stop sending it. `ConnectionExpiredEventSchema` used to reject such an event, and `ConnectionExpiredEvent['data']['user_id']` is now optional in both SDKs.
