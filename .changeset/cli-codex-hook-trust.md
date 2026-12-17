---
'@composio/cli': minor
---

`composio setup hooks` and `composio setup --managed` now ask Codex whether it trusts the Composio CLI hooks, and report the answer as `codex_trust` (`trusted`, `untrusted`, `modified`, or `unknown`). The instruction to trust them in `/hooks` appears only when Codex does not, as a warning that names the "Hooks need review" dialog Codex shows at startup. While the `composio@composio` plugin is enabled, setup now says that its hooks serve and the CLI hooks stand by, instead of asking you to remove the plugin.
