---
'@composio/cli': minor
---

`composio internal hook` now answers a `composio@composio` plugin hook that runs it with `COMPOSIO_HOOK_TRANSPORT=plugin`, even while the plugin is enabled, and prints `{}` when it has nothing to add. Plugin versions that do this pass their SessionStart and UserPromptSubmit events to the CLI, so the CLI's hook logic serves them and the plugin keeps everything else it provides. Without that variable, the CLI hooks still stay silent while the plugin is enabled.
