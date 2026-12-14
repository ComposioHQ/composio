---
'@composio/core': minor
'@composio/slim': minor
---

Add experimental approval helpers for provider authors. `toolCallTargets` lists the tools a call would run, including the ones nested in `COMPOSIO_MULTI_EXECUTE_TOOL`. `targetsRequiringApproval` checks them against a slug list or predicate. `answerInputRequests` answers a session's approval questions. Session tool executors also accept an optional `onInputRequired` callback, so a provider can answer an "Ask first" approval without handling the request state.
