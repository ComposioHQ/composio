---
'@composio/cli': patch
---

`composio execute --account instant_account` runs the tool on the Composio Instant account instead of failing with `No connected account matched "instant_account"`. It works for toolkits you haven't connected and in `--parallel` runs, and fails instead of falling back to your own account when the toolkit has no Instant account. With enhanced controls on, Instant calls follow their own permission rules and approvals, and users with no connected accounts now get the default `ask_every_call` policy instead of none.
