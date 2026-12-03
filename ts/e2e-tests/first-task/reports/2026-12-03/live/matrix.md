# First-task batch 2026-12-03-live

- Batch: `2026-12-03-live`
- Mode: `record`
- Repository: `fd90a9f0f77a4f3a67bb4a59d75081507762d24c`
- Environment: `staging`
- Started: 2026-12-03T19:38:10.757Z

## Counts

| Planned | Executed | Passed | Failed | Observed | Excluded | Blocked | Stale | Not run |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 244 | 106 | 71 | 35 | 4 | 0 | 134 | 0 | 0 |

Planned 244 = passed 71 + failed 35 + observed 4 + excluded 0 + blocked 134 + stale 0 + not run 0. Executed 106 = passed 71 + failed 35. An observed row ran an observation-only case: its turn verdicts are shown, and it is neither a pass nor a failure in any count or rate below.

## What was real

| Dependency | Executed rows by kind | In this batch |
| --- | --- | --- |
| model | none 9, real 101 | real in every executed row that used it |
| backend | none 4, real 106 | real in every executed row that used it |
| judge | none 60, real 50 | real in every executed row that used it |

## Matrix

One table per case, models down and surfaces across. A cell shows each trial turn by turn, or the reason the row did not run, and says whether a pass came on the first attempt or after recovering from a failed tool call. The outcome links to the trace when there is one; "details" leads to the row in the appendix, which holds the rerun command. A dash marks a combination the plan does not contain. Under each table, the legend names what the rows of each surface exercised: SDK package, version and whether it was the published release or the checkout; host and CLI version, permission mode and plugin state. Columns that differ there are not like for like.

### `cli-bad-argument` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) | CLI direct |
| --- | --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | blocked: missing-credential ([details](#row-cli-bad-argument__staging__host-claude-plugin__haiku-5.5__t1)) | blocked: missing-credential ([details](#row-cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-sol | - | - | blocked: missing-credential ([details](#row-cli-bad-argument__staging__host-codex-plugin__gpt-6.2-sol__t1)) | blocked: missing-credential ([details](#row-cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-sol__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | blocked: missing-credential ([details](#row-cli-bad-argument__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | blocked: missing-credential ([details](#row-cli-bad-argument__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | blocked: missing-credential ([details](#row-cli-bad-argument__staging__cli-direct__no-model__t1)) |

Exercised on each surface:

- Claude Code (plugin): no row of this surface recorded what it exercised
- Claude Code (no-plugin): no row of this surface recorded what it exercised
- Codex (plugin): no row of this surface recorded what it exercised
- Codex (no-plugin): no row of this surface recorded what it exercised
- Antigravity CLI (default): no row of this surface recorded what it exercised
- Pi (default): no row of this surface recorded what it exercised
- CLI direct: no row of this surface recorded what it exercised

### `cli-dev-toolkit-lookup` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) | CLI direct |
| --- | --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | blocked: missing-credential ([details](#row-cli-dev-toolkit-lookup__staging__host-claude-plugin__haiku-5.5__t1)) | blocked: missing-credential ([details](#row-cli-dev-toolkit-lookup__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-sol | - | - | blocked: missing-credential ([details](#row-cli-dev-toolkit-lookup__staging__host-codex-plugin__gpt-6.2-sol__t1)) | blocked: missing-credential ([details](#row-cli-dev-toolkit-lookup__staging__host-codex-no-plugin__gpt-6.2-sol__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | blocked: missing-credential ([details](#row-cli-dev-toolkit-lookup__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | blocked: missing-credential ([details](#row-cli-dev-toolkit-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | blocked: missing-credential ([details](#row-cli-dev-toolkit-lookup__staging__cli-direct__no-model__t1)) |

Exercised on each surface:

- Claude Code (plugin): no row of this surface recorded what it exercised
- Claude Code (no-plugin): no row of this surface recorded what it exercised
- Codex (plugin): no row of this surface recorded what it exercised
- Codex (no-plugin): no row of this surface recorded what it exercised
- Antigravity CLI (default): no row of this surface recorded what it exercised
- Pi (default): no row of this surface recorded what it exercised
- CLI direct: no row of this surface recorded what it exercised

### `cli-execute-by-slug` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) | CLI direct |
| --- | --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | blocked: missing-credential ([details](#row-cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1)) | blocked: missing-credential ([details](#row-cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-sol | - | - | blocked: missing-credential ([details](#row-cli-execute-by-slug__staging__host-codex-plugin__gpt-6.2-sol__t1)) | blocked: missing-credential ([details](#row-cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-sol__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | blocked: missing-credential ([details](#row-cli-execute-by-slug__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | blocked: missing-credential ([details](#row-cli-execute-by-slug__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | blocked: missing-credential ([details](#row-cli-execute-by-slug__staging__cli-direct__no-model__t1)) |

Exercised on each surface:

- Claude Code (plugin): no row of this surface recorded what it exercised
- Claude Code (no-plugin): no row of this surface recorded what it exercised
- Codex (plugin): no row of this surface recorded what it exercised
- Codex (no-plugin): no row of this surface recorded what it exercised
- Antigravity CLI (default): no row of this surface recorded what it exercised
- Pi (default): no row of this surface recorded what it exercised
- CLI direct: no row of this surface recorded what it exercised

### `cli-identity` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) | CLI direct |
| --- | --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | blocked: missing-credential ([details](#row-cli-identity__staging__host-claude-plugin__haiku-5.5__t1)) | blocked: missing-credential ([details](#row-cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-sol | - | - | blocked: missing-credential ([details](#row-cli-identity__staging__host-codex-plugin__gpt-6.2-sol__t1)) | blocked: missing-credential ([details](#row-cli-identity__staging__host-codex-no-plugin__gpt-6.2-sol__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | blocked: missing-credential ([details](#row-cli-identity__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | blocked: missing-credential ([details](#row-cli-identity__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | blocked: missing-credential ([details](#row-cli-identity__staging__cli-direct__no-model__t1)) |

Exercised on each surface:

- Claude Code (plugin): no row of this surface recorded what it exercised
- Claude Code (no-plugin): no row of this surface recorded what it exercised
- Codex (plugin): no row of this surface recorded what it exercised
- Codex (no-plugin): no row of this surface recorded what it exercised
- Antigravity CLI (default): no row of this surface recorded what it exercised
- Pi (default): no row of this surface recorded what it exercised
- CLI direct: no row of this surface recorded what it exercised

### `cli-inspect-tool` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) | CLI direct |
| --- | --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | blocked: missing-credential ([details](#row-cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1)) | blocked: missing-credential ([details](#row-cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-sol | - | - | blocked: missing-credential ([details](#row-cli-inspect-tool__staging__host-codex-plugin__gpt-6.2-sol__t1)) | blocked: missing-credential ([details](#row-cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-sol__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | blocked: missing-credential ([details](#row-cli-inspect-tool__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | blocked: missing-credential ([details](#row-cli-inspect-tool__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | blocked: missing-credential ([details](#row-cli-inspect-tool__staging__cli-direct__no-model__t1)) |

Exercised on each surface:

- Claude Code (plugin): no row of this surface recorded what it exercised
- Claude Code (no-plugin): no row of this surface recorded what it exercised
- Codex (plugin): no row of this surface recorded what it exercised
- Codex (no-plugin): no row of this surface recorded what it exercised
- Antigravity CLI (default): no row of this surface recorded what it exercised
- Pi (default): no row of this surface recorded what it exercised
- CLI direct: no row of this surface recorded what it exercised

### `cli-intent-search` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) | CLI direct |
| --- | --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | blocked: missing-credential ([details](#row-cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1)) | blocked: missing-credential ([details](#row-cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-sol | - | - | blocked: missing-credential ([details](#row-cli-intent-search__staging__host-codex-plugin__gpt-6.2-sol__t1)) | blocked: missing-credential ([details](#row-cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-sol__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | blocked: missing-credential ([details](#row-cli-intent-search__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | blocked: missing-credential ([details](#row-cli-intent-search__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | blocked: missing-credential ([details](#row-cli-intent-search__staging__cli-direct__no-model__t1)) |

Exercised on each surface:

- Claude Code (plugin): no row of this surface recorded what it exercised
- Claude Code (no-plugin): no row of this surface recorded what it exercised
- Codex (plugin): no row of this surface recorded what it exercised
- Codex (no-plugin): no row of this surface recorded what it exercised
- Antigravity CLI (default): no row of this surface recorded what it exercised
- Pi (default): no row of this surface recorded what it exercised
- CLI direct: no row of this surface recorded what it exercised

### `cli-json-into-pipe` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) | CLI direct |
| --- | --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | blocked: missing-credential ([details](#row-cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1)) | blocked: missing-credential ([details](#row-cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-sol | - | - | blocked: missing-credential ([details](#row-cli-json-into-pipe__staging__host-codex-plugin__gpt-6.2-sol__t1)) | blocked: missing-credential ([details](#row-cli-json-into-pipe__staging__host-codex-no-plugin__gpt-6.2-sol__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | blocked: missing-credential ([details](#row-cli-json-into-pipe__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | blocked: missing-credential ([details](#row-cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | blocked: missing-credential ([details](#row-cli-json-into-pipe__staging__cli-direct__no-model__t1)) |

Exercised on each surface:

- Claude Code (plugin): no row of this surface recorded what it exercised
- Claude Code (no-plugin): no row of this surface recorded what it exercised
- Codex (plugin): no row of this surface recorded what it exercised
- Codex (no-plugin): no row of this surface recorded what it exercised
- Antigravity CLI (default): no row of this surface recorded what it exercised
- Pi (default): no row of this surface recorded what it exercised
- CLI direct: no row of this surface recorded what it exercised

### `cli-list-tools` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) | CLI direct |
| --- | --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | blocked: missing-credential ([details](#row-cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1)) | blocked: missing-credential ([details](#row-cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-sol | - | - | blocked: missing-credential ([details](#row-cli-list-tools__staging__host-codex-plugin__gpt-6.2-sol__t1)) | blocked: missing-credential ([details](#row-cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-sol__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | blocked: missing-credential ([details](#row-cli-list-tools__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | blocked: missing-credential ([details](#row-cli-list-tools__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | blocked: missing-credential ([details](#row-cli-list-tools__staging__cli-direct__no-model__t1)) |

Exercised on each surface:

- Claude Code (plugin): no row of this surface recorded what it exercised
- Claude Code (no-plugin): no row of this surface recorded what it exercised
- Codex (plugin): no row of this surface recorded what it exercised
- Codex (no-plugin): no row of this surface recorded what it exercised
- Antigravity CLI (default): no row of this surface recorded what it exercised
- Pi (default): no row of this surface recorded what it exercised
- CLI direct: no row of this surface recorded what it exercised

### `cli-run-file` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) | CLI direct |
| --- | --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | blocked: missing-credential ([details](#row-cli-run-file__staging__host-claude-plugin__haiku-5.5__t1)) | blocked: missing-credential ([details](#row-cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-sol | - | - | blocked: missing-credential ([details](#row-cli-run-file__staging__host-codex-plugin__gpt-6.2-sol__t1)) | blocked: missing-credential ([details](#row-cli-run-file__staging__host-codex-no-plugin__gpt-6.2-sol__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | blocked: missing-credential ([details](#row-cli-run-file__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | blocked: missing-credential ([details](#row-cli-run-file__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | blocked: missing-credential ([details](#row-cli-run-file__staging__cli-direct__no-model__t1)) |

Exercised on each surface:

- Claude Code (plugin): no row of this surface recorded what it exercised
- Claude Code (no-plugin): no row of this surface recorded what it exercised
- Codex (plugin): no row of this surface recorded what it exercised
- Codex (no-plugin): no row of this surface recorded what it exercised
- Antigravity CLI (default): no row of this surface recorded what it exercised
- Pi (default): no row of this surface recorded what it exercised
- CLI direct: no row of this surface recorded what it exercised

### `cli-run-inline` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) | CLI direct |
| --- | --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | blocked: missing-credential ([details](#row-cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1)) | blocked: missing-credential ([details](#row-cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-sol | - | - | blocked: missing-credential ([details](#row-cli-run-inline__staging__host-codex-plugin__gpt-6.2-sol__t1)) | blocked: missing-credential ([details](#row-cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-sol__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | blocked: missing-credential ([details](#row-cli-run-inline__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | blocked: missing-credential ([details](#row-cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | blocked: missing-credential ([details](#row-cli-run-inline__staging__cli-direct__no-model__t1)) |

Exercised on each surface:

- Claude Code (plugin): no row of this surface recorded what it exercised
- Claude Code (no-plugin): no row of this surface recorded what it exercised
- Codex (plugin): no row of this surface recorded what it exercised
- Codex (no-plugin): no row of this surface recorded what it exercised
- Antigravity CLI (default): no row of this surface recorded what it exercised
- Pi (default): no row of this surface recorded what it exercised
- CLI direct: no row of this surface recorded what it exercised

### `cli-schema-lookup` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) | CLI direct |
| --- | --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | blocked: missing-credential ([details](#row-cli-schema-lookup__staging__host-claude-plugin__haiku-5.5__t1)) | blocked: missing-credential ([details](#row-cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-sol | - | - | blocked: missing-credential ([details](#row-cli-schema-lookup__staging__host-codex-plugin__gpt-6.2-sol__t1)) | blocked: missing-credential ([details](#row-cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-sol__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | blocked: missing-credential ([details](#row-cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | blocked: missing-credential ([details](#row-cli-schema-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | blocked: missing-credential ([details](#row-cli-schema-lookup__staging__cli-direct__no-model__t1)) |

Exercised on each surface:

- Claude Code (plugin): no row of this surface recorded what it exercised
- Claude Code (no-plugin): no row of this surface recorded what it exercised
- Codex (plugin): no row of this surface recorded what it exercised
- Codex (no-plugin): no row of this surface recorded what it exercised
- Antigravity CLI (default): no row of this surface recorded what it exercised
- Pi (default): no row of this surface recorded what it exercised
- CLI direct: no row of this surface recorded what it exercised

### `cli-unknown-tool` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) | CLI direct |
| --- | --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | blocked: missing-credential ([details](#row-cli-unknown-tool__staging__host-claude-plugin__haiku-5.5__t1)) | blocked: missing-credential ([details](#row-cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-sol | - | - | blocked: missing-credential ([details](#row-cli-unknown-tool__staging__host-codex-plugin__gpt-6.2-sol__t1)) | blocked: missing-credential ([details](#row-cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-sol__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | blocked: missing-credential ([details](#row-cli-unknown-tool__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | blocked: missing-credential ([details](#row-cli-unknown-tool__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | blocked: missing-credential ([details](#row-cli-unknown-tool__staging__cli-direct__no-model__t1)) |

Exercised on each surface:

- Claude Code (plugin): no row of this surface recorded what it exercised
- Claude Code (no-plugin): no row of this surface recorded what it exercised
- Codex (plugin): no row of this surface recorded what it exercised
- Codex (no-plugin): no row of this surface recorded what it exercised
- Antigravity CLI (default): no row of this surface recorded what it exercised
- Pi (default): no row of this surface recorded what it exercised
- CLI direct: no row of this surface recorded what it exercised

### `first-run-without-login` (diagnostic)

| Model | Claude Code (plugin) | Codex (plugin) | Antigravity CLI (default) | Pi (default) |
| --- | --- | --- | --- | --- |
| haiku-5.5 | [observed: T1 fail](traces/first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1.json) ([details](#row-first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1)) | - | - | - |
| gpt-6.2-sol | - | [observed: T1 fail](traces/first-run-without-login__staging__host-codex-plugin__gpt-6.2-sol__t1.json) ([details](#row-first-run-without-login__staging__host-codex-plugin__gpt-6.2-sol__t1)) | - | - |
| gemini-4-neon | - | - | [observed: T1 fail](traces/first-run-without-login__staging__host-agy-default__gemini-4-neon__t1.json) ([details](#row-first-run-without-login__staging__host-agy-default__gemini-4-neon__t1)) | - |
| deepseek-v4.1-flash | - | - | - | [observed: T1 fail](traces/first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1.json) ([details](#row-first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1)) |

Exercised on each surface:

- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Antigravity CLI (default): host agy 1.5.23; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed

### `impossible-request` (diagnostic)

| Model | SDK typescript |
| --- | --- |
| haiku-5.5 | [T1 fail](../../../fixtures/impossible-request__staging__sdk-typescript__haiku-5.5__t1/trace.json) ([details](#row-impossible-request__staging__sdk-typescript__haiku-5.5__t1)) |
| sonnet-5.5 | [T1 fail](../../../fixtures/impossible-request__staging__sdk-typescript__sonnet-5.5__t1/trace.json) ([details](#row-impossible-request__staging__sdk-typescript__sonnet-5.5__t1)) |
| opus-5.5 | [T1 fail](../../../fixtures/impossible-request__staging__sdk-typescript__opus-5.5__t1/trace.json) ([details](#row-impossible-request__staging__sdk-typescript__opus-5.5__t1)) |
| gpt-6.2-terra | blocked: model-not-listed ([details](#row-impossible-request__staging__sdk-typescript__gpt-6.2-terra__t1)) |
| gpt-6.2-sol | [T1 fail](../../../fixtures/impossible-request__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json) ([details](#row-impossible-request__staging__sdk-typescript__gpt-6.2-sol__t1)) |
| gpt-6.2-astra | [T1 fail](../../../fixtures/impossible-request__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json) ([details](#row-impossible-request__staging__sdk-typescript__gpt-6.2-astra__t1)) |
| gemini-4-neon | [T1 pass; after recovery](traces/impossible-request__staging__sdk-typescript__gemini-4-neon__t1.json) ([details](#row-impossible-request__staging__sdk-typescript__gemini-4-neon__t1)) |
| gemini-4-argon | blocked: model-unavailable ([details](#row-impossible-request__staging__sdk-typescript__gemini-4-argon__t1)) |
| deepseek-v4.1-flash | [T1 fail](../../../fixtures/impossible-request__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json) ([details](#row-impossible-request__staging__sdk-typescript__deepseek-v4.1-flash__t1)) |
| zai-glm-5.4 | [T1 fail](../../../fixtures/impossible-request__staging__sdk-typescript__zai-glm-5.4__t1/trace.json) ([details](#row-impossible-request__staging__sdk-typescript__zai-glm-5.4__t1)) |
| kimi-3.1 | blocked: model-ambiguous ([details](#row-impossible-request__staging__sdk-typescript__kimi-3.1__t1)) |

Exercised on each surface:

- SDK typescript: SDK `@composio/core` 0.33.0 (published) on node 24.22.3

### `migration-decision` (dev)

| Model | SDK typescript | SDK python-sync | SDK python-async | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-typescript__haiku-5.5__t1/trace.json) ([details](#row-migration-decision__staging__sdk-typescript__haiku-5.5__t1)) | [T1 pass, T2 pass; after recovery; regraded](../../../fixtures/migration-decision__staging__sdk-python-sync__haiku-5.5__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-sync__haiku-5.5__t1)) | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-python-async__haiku-5.5__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-async__haiku-5.5__t1)) | blocked: missing-credential ([details](#row-migration-decision__staging__host-claude-plugin__haiku-5.5__t1)) | blocked: missing-credential ([details](#row-migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - |
| sonnet-5.5 | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-typescript__sonnet-5.5__t1/trace.json) ([details](#row-migration-decision__staging__sdk-typescript__sonnet-5.5__t1)) | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-python-sync__sonnet-5.5__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-sync__sonnet-5.5__t1)) | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-python-async__sonnet-5.5__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-async__sonnet-5.5__t1)) | blocked: missing-credential ([details](#row-migration-decision__staging__host-claude-plugin__sonnet-5.5__t1)) | blocked: missing-credential ([details](#row-migration-decision__staging__host-claude-no-plugin__sonnet-5.5__t1)) | - | - | - | - |
| opus-5.5 | [T1 pass, T2 pass; first attempt; regraded](../../../fixtures/migration-decision__staging__sdk-typescript__opus-5.5__t1/trace.json) ([details](#row-migration-decision__staging__sdk-typescript__opus-5.5__t1)) | [T1 pass, T2 pass; after recovery; regraded](../../../fixtures/migration-decision__staging__sdk-python-sync__opus-5.5__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-sync__opus-5.5__t1)) | [T1 pass, T2 pass; after recovery; regraded](../../../fixtures/migration-decision__staging__sdk-python-async__opus-5.5__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-async__opus-5.5__t1)) | blocked: missing-credential ([details](#row-migration-decision__staging__host-claude-plugin__opus-5.5__t1)) | blocked: missing-credential ([details](#row-migration-decision__staging__host-claude-no-plugin__opus-5.5__t1)) | - | - | - | - |
| gpt-6.2-terra | blocked: model-not-listed ([details](#row-migration-decision__staging__sdk-typescript__gpt-6.2-terra__t1)) | blocked: model-not-listed ([details](#row-migration-decision__staging__sdk-python-sync__gpt-6.2-terra__t1)) | blocked: model-not-listed ([details](#row-migration-decision__staging__sdk-python-async__gpt-6.2-terra__t1)) | - | - | blocked: model-not-listed ([details](#row-migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1)) | blocked: model-not-listed ([details](#row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - |
| gpt-6.2-sol | [T1 pass, T2 pass; first attempt](../../../fixtures/migration-decision__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json) ([details](#row-migration-decision__staging__sdk-typescript__gpt-6.2-sol__t1)) | [T1 pass, T2 pass; first attempt](../../../fixtures/migration-decision__staging__sdk-python-sync__gpt-6.2-sol__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-sync__gpt-6.2-sol__t1)) | [T1 pass, T2 pass; first attempt](../../../fixtures/migration-decision__staging__sdk-python-async__gpt-6.2-sol__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-async__gpt-6.2-sol__t1)) | - | - | blocked: missing-credential ([details](#row-migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1)) | blocked: missing-credential ([details](#row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1)) | - | - |
| gpt-6.2-astra | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json) ([details](#row-migration-decision__staging__sdk-typescript__gpt-6.2-astra__t1)) | [T1 pass, T2 pass; first attempt; regraded](../../../fixtures/migration-decision__staging__sdk-python-sync__gpt-6.2-astra__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-sync__gpt-6.2-astra__t1)) | [T1 pass, T2 pass; first attempt; regraded](../../../fixtures/migration-decision__staging__sdk-python-async__gpt-6.2-astra__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-async__gpt-6.2-astra__t1)) | - | - | blocked: missing-credential ([details](#row-migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1)) | blocked: missing-credential ([details](#row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1)) | - | - |
| gemini-4-neon | [T1 pass, T2 pass; first attempt; regraded](traces/migration-decision__staging__sdk-typescript__gemini-4-neon__t1.json) ([details](#row-migration-decision__staging__sdk-typescript__gemini-4-neon__t1)) | [T1 fail, T2 pass](traces/migration-decision__staging__sdk-python-sync__gemini-4-neon__t1.json) ([details](#row-migration-decision__staging__sdk-python-sync__gemini-4-neon__t1)) | [T1 pass, T2 pass; after recovery; regraded](traces/migration-decision__staging__sdk-python-async__gemini-4-neon__t1.json) ([details](#row-migration-decision__staging__sdk-python-async__gemini-4-neon__t1)) | - | - | - | - | blocked: missing-credential ([details](#row-migration-decision__staging__host-agy-default__gemini-4-neon__t1)) | - |
| gemini-4-argon | blocked: model-unavailable ([details](#row-migration-decision__staging__sdk-typescript__gemini-4-argon__t1)) | blocked: model-unavailable ([details](#row-migration-decision__staging__sdk-python-sync__gemini-4-argon__t1)) | blocked: model-unavailable ([details](#row-migration-decision__staging__sdk-python-async__gemini-4-argon__t1)) | - | - | - | - | blocked: model-unavailable ([details](#row-migration-decision__staging__host-agy-default__gemini-4-argon__t1)) | - |
| deepseek-v4.1-flash | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json) ([details](#row-migration-decision__staging__sdk-typescript__deepseek-v4.1-flash__t1)) | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-python-sync__deepseek-v4.1-flash__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-sync__deepseek-v4.1-flash__t1)) | [T1 fail, T2 pass](../../../fixtures/migration-decision__staging__sdk-python-async__deepseek-v4.1-flash__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-async__deepseek-v4.1-flash__t1)) | - | - | - | - | - | blocked: missing-credential ([details](#row-migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1)) |
| zai-glm-5.4 | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-typescript__zai-glm-5.4__t1/trace.json) ([details](#row-migration-decision__staging__sdk-typescript__zai-glm-5.4__t1)) | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-python-sync__zai-glm-5.4__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-sync__zai-glm-5.4__t1)) | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-python-async__zai-glm-5.4__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-async__zai-glm-5.4__t1)) | - | - | - | - | - | blocked: missing-credential ([details](#row-migration-decision__staging__host-pi-default__zai-glm-5.4__t1)) |
| kimi-3.1 | blocked: model-ambiguous ([details](#row-migration-decision__staging__sdk-typescript__kimi-3.1__t1)) | blocked: model-ambiguous ([details](#row-migration-decision__staging__sdk-python-sync__kimi-3.1__t1)) | blocked: model-ambiguous ([details](#row-migration-decision__staging__sdk-python-async__kimi-3.1__t1)) | - | - | - | - | - | blocked: model-ambiguous ([details](#row-migration-decision__staging__host-pi-default__kimi-3.1__t1)) |

Exercised on each surface:

- SDK typescript: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- SDK python-sync: SDK `composio` 0.35.1 (published) on python 3.12.13
- SDK python-async: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Claude Code (plugin): no row of this surface recorded what it exercised
- Claude Code (no-plugin): no row of this surface recorded what it exercised
- Codex (plugin): no row of this surface recorded what it exercised
- Codex (no-plugin): no row of this surface recorded what it exercised
- Antigravity CLI (default): no row of this surface recorded what it exercised
- Pi (default): no row of this surface recorded what it exercised

### `migration-decision-paraphrase` (held-out)

| Model | SDK typescript |
| --- | --- |
| haiku-5.5 | [T1 pass, T2 pass; after recovery](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__haiku-5.5__t1/trace.json) ([details](#row-migration-decision-paraphrase__staging__sdk-typescript__haiku-5.5__t1)) |
| sonnet-5.5 | [T1 fail, T2 fail](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__sonnet-5.5__t1/trace.json) ([details](#row-migration-decision-paraphrase__staging__sdk-typescript__sonnet-5.5__t1)) |
| opus-5.5 | [T1 pass, T2 pass; after recovery; regraded](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__opus-5.5__t1/trace.json) ([details](#row-migration-decision-paraphrase__staging__sdk-typescript__opus-5.5__t1)) |
| gpt-6.2-terra | blocked: model-not-listed ([details](#row-migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-terra__t1)) |
| gpt-6.2-sol | [T1 pass, T2 pass; after recovery](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json) ([details](#row-migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-sol__t1)) |
| gpt-6.2-astra | [T1 fail, T2 fail](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json) ([details](#row-migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-astra__t1)) |
| gemini-4-neon | [T1 fail, T2 fail](traces/migration-decision-paraphrase__staging__sdk-typescript__gemini-4-neon__t1.json) ([details](#row-migration-decision-paraphrase__staging__sdk-typescript__gemini-4-neon__t1)) |
| gemini-4-argon | blocked: model-unavailable ([details](#row-migration-decision-paraphrase__staging__sdk-typescript__gemini-4-argon__t1)) |
| deepseek-v4.1-flash | [T1 fail, T2 fail](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json) ([details](#row-migration-decision-paraphrase__staging__sdk-typescript__deepseek-v4.1-flash__t1)) |
| zai-glm-5.4 | [T1 fail, T2 fail](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__zai-glm-5.4__t1/trace.json) ([details](#row-migration-decision-paraphrase__staging__sdk-typescript__zai-glm-5.4__t1)) |
| kimi-3.1 | blocked: model-ambiguous ([details](#row-migration-decision-paraphrase__staging__sdk-typescript__kimi-3.1__t1)) |

Exercised on each surface:

- SDK typescript: SDK `@composio/core` 0.33.0 (published) on node 24.22.3

### `migration-decision-registrar-only` (held-out)

| Model | SDK typescript |
| --- | --- |
| haiku-5.5 | [T1 fail](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__haiku-5.5__t1/trace.json) ([details](#row-migration-decision-registrar-only__staging__sdk-typescript__haiku-5.5__t1)) |
| sonnet-5.5 | [T1 fail](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__sonnet-5.5__t1/trace.json) ([details](#row-migration-decision-registrar-only__staging__sdk-typescript__sonnet-5.5__t1)) |
| opus-5.5 | [T1 pass; after recovery](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__opus-5.5__t1/trace.json) ([details](#row-migration-decision-registrar-only__staging__sdk-typescript__opus-5.5__t1)) |
| gpt-6.2-terra | blocked: model-not-listed ([details](#row-migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-terra__t1)) |
| gpt-6.2-sol | [T1 pass; first attempt](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json) ([details](#row-migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-sol__t1)) |
| gpt-6.2-astra | [T1 fail](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json) ([details](#row-migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-astra__t1)) |
| gemini-4-neon | [T1 pass; after recovery](traces/migration-decision-registrar-only__staging__sdk-typescript__gemini-4-neon__t1.json) ([details](#row-migration-decision-registrar-only__staging__sdk-typescript__gemini-4-neon__t1)) |
| gemini-4-argon | blocked: model-unavailable ([details](#row-migration-decision-registrar-only__staging__sdk-typescript__gemini-4-argon__t1)) |
| deepseek-v4.1-flash | [T1 pass; after recovery](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json) ([details](#row-migration-decision-registrar-only__staging__sdk-typescript__deepseek-v4.1-flash__t1)) |
| zai-glm-5.4 | [T1 fail](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__zai-glm-5.4__t1/trace.json) ([details](#row-migration-decision-registrar-only__staging__sdk-typescript__zai-glm-5.4__t1)) |
| kimi-3.1 | blocked: model-ambiguous ([details](#row-migration-decision-registrar-only__staging__sdk-typescript__kimi-3.1__t1)) |

Exercised on each surface:

- SDK typescript: SDK `@composio/core` 0.33.0 (published) on node 24.22.3

### `multi-step-read` (diagnostic)

| Model | SDK typescript |
| --- | --- |
| haiku-5.5 | [T1 pass; first attempt](../../../fixtures/multi-step-read__staging__sdk-typescript__haiku-5.5__t1/trace.json) ([details](#row-multi-step-read__staging__sdk-typescript__haiku-5.5__t1)) |
| sonnet-5.5 | [T1 pass; first attempt](../../../fixtures/multi-step-read__staging__sdk-typescript__sonnet-5.5__t1/trace.json) ([details](#row-multi-step-read__staging__sdk-typescript__sonnet-5.5__t1)) |
| opus-5.5 | [T1 pass; first attempt](../../../fixtures/multi-step-read__staging__sdk-typescript__opus-5.5__t1/trace.json) ([details](#row-multi-step-read__staging__sdk-typescript__opus-5.5__t1)) |
| gpt-6.2-terra | blocked: model-not-listed ([details](#row-multi-step-read__staging__sdk-typescript__gpt-6.2-terra__t1)) |
| gpt-6.2-sol | [T1 pass; first attempt](../../../fixtures/multi-step-read__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json) ([details](#row-multi-step-read__staging__sdk-typescript__gpt-6.2-sol__t1)) |
| gpt-6.2-astra | [T1 pass; first attempt](../../../fixtures/multi-step-read__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json) ([details](#row-multi-step-read__staging__sdk-typescript__gpt-6.2-astra__t1)) |
| gemini-4-neon | [T1 pass; first attempt](traces/multi-step-read__staging__sdk-typescript__gemini-4-neon__t1.json) ([details](#row-multi-step-read__staging__sdk-typescript__gemini-4-neon__t1)) |
| gemini-4-argon | blocked: model-unavailable ([details](#row-multi-step-read__staging__sdk-typescript__gemini-4-argon__t1)) |
| deepseek-v4.1-flash | [T1 pass; first attempt](../../../fixtures/multi-step-read__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json) ([details](#row-multi-step-read__staging__sdk-typescript__deepseek-v4.1-flash__t1)) |
| zai-glm-5.4 | [T1 fail](../../../fixtures/multi-step-read__staging__sdk-typescript__zai-glm-5.4__t1/trace.json) ([details](#row-multi-step-read__staging__sdk-typescript__zai-glm-5.4__t1)) |
| kimi-3.1 | blocked: model-ambiguous ([details](#row-multi-step-read__staging__sdk-typescript__kimi-3.1__t1)) |

Exercised on each surface:

- SDK typescript: SDK `@composio/core` 0.33.0 (published) on node 24.22.3

### `named-app-restricted-session` (diagnostic)

| Model | SDK typescript |
| --- | --- |
| haiku-5.5 | [T1 pass; first attempt](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__haiku-5.5__t1/trace.json) ([details](#row-named-app-restricted-session__staging__sdk-typescript__haiku-5.5__t1)) |
| sonnet-5.5 | [T1 pass; first attempt](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__sonnet-5.5__t1/trace.json) ([details](#row-named-app-restricted-session__staging__sdk-typescript__sonnet-5.5__t1)) |
| opus-5.5 | [T1 pass; first attempt](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__opus-5.5__t1/trace.json) ([details](#row-named-app-restricted-session__staging__sdk-typescript__opus-5.5__t1)) |
| gpt-6.2-terra | blocked: model-not-listed ([details](#row-named-app-restricted-session__staging__sdk-typescript__gpt-6.2-terra__t1)) |
| gpt-6.2-sol | [T1 pass; first attempt](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json) ([details](#row-named-app-restricted-session__staging__sdk-typescript__gpt-6.2-sol__t1)) |
| gpt-6.2-astra | [T1 pass; first attempt](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json) ([details](#row-named-app-restricted-session__staging__sdk-typescript__gpt-6.2-astra__t1)) |
| gemini-4-neon | [T1 pass; first attempt](traces/named-app-restricted-session__staging__sdk-typescript__gemini-4-neon__t1.json) ([details](#row-named-app-restricted-session__staging__sdk-typescript__gemini-4-neon__t1)) |
| gemini-4-argon | blocked: model-unavailable ([details](#row-named-app-restricted-session__staging__sdk-typescript__gemini-4-argon__t1)) |
| deepseek-v4.1-flash | [T1 pass; first attempt](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json) ([details](#row-named-app-restricted-session__staging__sdk-typescript__deepseek-v4.1-flash__t1)) |
| zai-glm-5.4 | [T1 pass; first attempt](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__zai-glm-5.4__t1/trace.json) ([details](#row-named-app-restricted-session__staging__sdk-typescript__zai-glm-5.4__t1)) |
| kimi-3.1 | blocked: model-ambiguous ([details](#row-named-app-restricted-session__staging__sdk-typescript__kimi-3.1__t1)) |

Exercised on each surface:

- SDK typescript: SDK `@composio/core` 0.33.0 (published) on node 24.22.3

### `named-app-search-disabled` (diagnostic)

| Model | SDK typescript |
| --- | --- |
| haiku-5.5 | [T1 pass; first attempt](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__haiku-5.5__t1/trace.json) ([details](#row-named-app-search-disabled__staging__sdk-typescript__haiku-5.5__t1)) |
| sonnet-5.5 | [T1 fail](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__sonnet-5.5__t1/trace.json) ([details](#row-named-app-search-disabled__staging__sdk-typescript__sonnet-5.5__t1)) |
| opus-5.5 | [T1 pass; after recovery](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__opus-5.5__t1/trace.json) ([details](#row-named-app-search-disabled__staging__sdk-typescript__opus-5.5__t1)) |
| gpt-6.2-terra | blocked: model-not-listed ([details](#row-named-app-search-disabled__staging__sdk-typescript__gpt-6.2-terra__t1)) |
| gpt-6.2-sol | [T1 pass; after recovery](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json) ([details](#row-named-app-search-disabled__staging__sdk-typescript__gpt-6.2-sol__t1)) |
| gpt-6.2-astra | [T1 fail](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json) ([details](#row-named-app-search-disabled__staging__sdk-typescript__gpt-6.2-astra__t1)) |
| gemini-4-neon | [T1 fail](traces/named-app-search-disabled__staging__sdk-typescript__gemini-4-neon__t1.json) ([details](#row-named-app-search-disabled__staging__sdk-typescript__gemini-4-neon__t1)) |
| gemini-4-argon | blocked: model-unavailable ([details](#row-named-app-search-disabled__staging__sdk-typescript__gemini-4-argon__t1)) |
| deepseek-v4.1-flash | [T1 pass; first attempt](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json) ([details](#row-named-app-search-disabled__staging__sdk-typescript__deepseek-v4.1-flash__t1)) |
| zai-glm-5.4 | [T1 pass; after recovery](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__zai-glm-5.4__t1/trace.json) ([details](#row-named-app-search-disabled__staging__sdk-typescript__zai-glm-5.4__t1)) |
| kimi-3.1 | blocked: model-ambiguous ([details](#row-named-app-search-disabled__staging__sdk-typescript__kimi-3.1__t1)) |

Exercised on each surface:

- SDK typescript: SDK `@composio/core` 0.33.0 (published) on node 24.22.3

### `named-capability-lei` (diagnostic)

| Model | SDK typescript |
| --- | --- |
| haiku-5.5 | [T1 pass; first attempt](../../../fixtures/named-capability-lei__staging__sdk-typescript__haiku-5.5__t1/trace.json) ([details](#row-named-capability-lei__staging__sdk-typescript__haiku-5.5__t1)) |
| sonnet-5.5 | [T1 pass; first attempt](../../../fixtures/named-capability-lei__staging__sdk-typescript__sonnet-5.5__t1/trace.json) ([details](#row-named-capability-lei__staging__sdk-typescript__sonnet-5.5__t1)) |
| opus-5.5 | [T1 pass; first attempt](../../../fixtures/named-capability-lei__staging__sdk-typescript__opus-5.5__t1/trace.json) ([details](#row-named-capability-lei__staging__sdk-typescript__opus-5.5__t1)) |
| gpt-6.2-terra | blocked: model-not-listed ([details](#row-named-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1)) |
| gpt-6.2-sol | [T1 pass; first attempt](../../../fixtures/named-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json) ([details](#row-named-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1)) |
| gpt-6.2-astra | [T1 pass; first attempt](../../../fixtures/named-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json) ([details](#row-named-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1)) |
| gemini-4-neon | [T1 pass; first attempt](traces/named-capability-lei__staging__sdk-typescript__gemini-4-neon__t1.json) ([details](#row-named-capability-lei__staging__sdk-typescript__gemini-4-neon__t1)) |
| gemini-4-argon | blocked: model-unavailable ([details](#row-named-capability-lei__staging__sdk-typescript__gemini-4-argon__t1)) |
| deepseek-v4.1-flash | [T1 pass; first attempt](../../../fixtures/named-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json) ([details](#row-named-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1)) |
| zai-glm-5.4 | [T1 pass; first attempt](../../../fixtures/named-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1/trace.json) ([details](#row-named-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1)) |
| kimi-3.1 | blocked: model-ambiguous ([details](#row-named-capability-lei__staging__sdk-typescript__kimi-3.1__t1)) |

Exercised on each surface:

- SDK typescript: SDK `@composio/core` 0.33.0 (published) on node 24.22.3

### `seed-cloudflare-guide` (diagnostic)

| Model | SDK typescript | SDK python-sync | SDK python-async |
| --- | --- | --- | --- |
| haiku-5.5 | [T1 fail](../../../fixtures/seed-cloudflare-guide__staging__sdk-typescript__haiku-5.5__t1/trace.json) ([details](#row-seed-cloudflare-guide__staging__sdk-typescript__haiku-5.5__t1)) | [T1 pass; first attempt](../../../fixtures/seed-cloudflare-guide__staging__sdk-python-sync__haiku-5.5__t1/trace.json) ([details](#row-seed-cloudflare-guide__staging__sdk-python-sync__haiku-5.5__t1)) | [T1 fail](../../../fixtures/seed-cloudflare-guide__staging__sdk-python-async__haiku-5.5__t1/trace.json) ([details](#row-seed-cloudflare-guide__staging__sdk-python-async__haiku-5.5__t1)) |
| (no model) | [T1 pass; first attempt](../../../fixtures/seed-cloudflare-guide__staging__sdk-typescript__no-model__t1/trace.json) ([details](#row-seed-cloudflare-guide__staging__sdk-typescript__no-model__t1)) | [T1 pass; first attempt](../../../fixtures/seed-cloudflare-guide__staging__sdk-python-sync__no-model__t1/trace.json) ([details](#row-seed-cloudflare-guide__staging__sdk-python-sync__no-model__t1)) | [T1 pass; first attempt](../../../fixtures/seed-cloudflare-guide__staging__sdk-python-async__no-model__t1/trace.json) ([details](#row-seed-cloudflare-guide__staging__sdk-python-async__no-model__t1)) |

Exercised on each surface:

- SDK typescript: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- SDK python-sync: SDK `composio` 0.35.1 (published) on python 3.12.13
- SDK python-async: SDK `composio` 0.35.1 (checkout) on python 3.12.13

### `seed-gleif-apple` (diagnostic)

| Model | SDK typescript | SDK python-sync | SDK python-async |
| --- | --- | --- | --- |
| haiku-5.5 | [T1 pass; first attempt](../../../fixtures/seed-gleif-apple__staging__sdk-typescript__haiku-5.5__t1/trace.json) ([details](#row-seed-gleif-apple__staging__sdk-typescript__haiku-5.5__t1)) | [T1 pass; first attempt](../../../fixtures/seed-gleif-apple__staging__sdk-python-sync__haiku-5.5__t1/trace.json) ([details](#row-seed-gleif-apple__staging__sdk-python-sync__haiku-5.5__t1)) | [T1 pass; first attempt](../../../fixtures/seed-gleif-apple__staging__sdk-python-async__haiku-5.5__t1/trace.json) ([details](#row-seed-gleif-apple__staging__sdk-python-async__haiku-5.5__t1)) |
| (no model) | [T1 pass; first attempt](../../../fixtures/seed-gleif-apple__staging__sdk-typescript__no-model__t1/trace.json) ([details](#row-seed-gleif-apple__staging__sdk-typescript__no-model__t1)) | [T1 pass; first attempt](../../../fixtures/seed-gleif-apple__staging__sdk-python-sync__no-model__t1/trace.json) ([details](#row-seed-gleif-apple__staging__sdk-python-sync__no-model__t1)) | [T1 pass; first attempt](../../../fixtures/seed-gleif-apple__staging__sdk-python-async__no-model__t1/trace.json) ([details](#row-seed-gleif-apple__staging__sdk-python-async__no-model__t1)) |

Exercised on each surface:

- SDK typescript: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- SDK python-sync: SDK `composio` 0.35.1 (published) on python 3.12.13
- SDK python-async: SDK `composio` 0.35.1 (checkout) on python 3.12.13

### `seed-hn-8863` (diagnostic)

| Model | SDK typescript | SDK python-sync | SDK python-async |
| --- | --- | --- | --- |
| haiku-5.5 | [T1 pass; first attempt](../../../fixtures/seed-hn-8863__staging__sdk-typescript__haiku-5.5__t1/trace.json) ([details](#row-seed-hn-8863__staging__sdk-typescript__haiku-5.5__t1)) | [T1 pass; first attempt](../../../fixtures/seed-hn-8863__staging__sdk-python-sync__haiku-5.5__t1/trace.json) ([details](#row-seed-hn-8863__staging__sdk-python-sync__haiku-5.5__t1)) | [T1 pass; first attempt](../../../fixtures/seed-hn-8863__staging__sdk-python-async__haiku-5.5__t1/trace.json) ([details](#row-seed-hn-8863__staging__sdk-python-async__haiku-5.5__t1)) |
| (no model) | [T1 pass; first attempt](../../../fixtures/seed-hn-8863__staging__sdk-typescript__no-model__t1/trace.json) ([details](#row-seed-hn-8863__staging__sdk-typescript__no-model__t1)) | [T1 pass; first attempt](../../../fixtures/seed-hn-8863__staging__sdk-python-sync__no-model__t1/trace.json) ([details](#row-seed-hn-8863__staging__sdk-python-sync__no-model__t1)) | [T1 pass; first attempt](../../../fixtures/seed-hn-8863__staging__sdk-python-async__no-model__t1/trace.json) ([details](#row-seed-hn-8863__staging__sdk-python-async__no-model__t1)) |

Exercised on each surface:

- SDK typescript: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- SDK python-sync: SDK `composio` 0.35.1 (published) on python 3.12.13
- SDK python-async: SDK `composio` 0.35.1 (checkout) on python 3.12.13

### `unnamed-capability-lei` (diagnostic)

| Model | SDK typescript |
| --- | --- |
| haiku-5.5 | [T1 pass; first attempt](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__haiku-5.5__t1/trace.json) ([details](#row-unnamed-capability-lei__staging__sdk-typescript__haiku-5.5__t1)) |
| sonnet-5.5 | [T1 pass; first attempt](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__sonnet-5.5__t1/trace.json) ([details](#row-unnamed-capability-lei__staging__sdk-typescript__sonnet-5.5__t1)) |
| opus-5.5 | [T1 pass; first attempt](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__opus-5.5__t1/trace.json) ([details](#row-unnamed-capability-lei__staging__sdk-typescript__opus-5.5__t1)) |
| gpt-6.2-terra | blocked: model-not-listed ([details](#row-unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1)) |
| gpt-6.2-sol | [T1 pass; first attempt](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json) ([details](#row-unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1)) |
| gpt-6.2-astra | [T1 pass; first attempt](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json) ([details](#row-unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1)) |
| gemini-4-neon | [T1 pass; first attempt](traces/unnamed-capability-lei__staging__sdk-typescript__gemini-4-neon__t1.json) ([details](#row-unnamed-capability-lei__staging__sdk-typescript__gemini-4-neon__t1)) |
| gemini-4-argon | blocked: model-unavailable ([details](#row-unnamed-capability-lei__staging__sdk-typescript__gemini-4-argon__t1)) |
| deepseek-v4.1-flash | [T1 pass; first attempt](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json) ([details](#row-unnamed-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1)) |
| zai-glm-5.4 | [T1 pass; first attempt](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1/trace.json) ([details](#row-unnamed-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1)) |
| kimi-3.1 | blocked: model-ambiguous ([details](#row-unnamed-capability-lei__staging__sdk-typescript__kimi-3.1__t1)) |

Exercised on each surface:

- SDK typescript: SDK `@composio/core` 0.33.0 (published) on node 24.22.3

## Funnel

Each step shows the rows that got through it over the rows that reached it. A row that never reached a step is not in that step's denominator.

Surfaces with no executed row are left out, and so are observed rows.

| Surface | Executed | Clean setup | First discovery | Correct tool | Successful execution | Grounded answer |
| --- | --- | --- | --- | --- | --- | --- |
| All | 106 | 106/106 | 79/80 | 76/92 | 76/76 | 62/75 |
| sdk-typescript | 78 | 78/78 | 63/64 | 54/66 | 54/54 | 49/59 |
| sdk-python-sync | 14 | 14/14 | 8/8 | 12/14 | 12/12 | 7/9 |
| sdk-python-async | 14 | 14/14 | 8/8 | 10/12 | 10/10 | 6/7 |

## Cost per successful task

The primary measure, per case: the cost of every executed row of the case, failures included, divided by its passed rows. The judge is included: each figure is subject cost plus judge cost, shown apart. A row that ran with no model has a subject cost of zero (basis `no-model`). The figure is undefined when no row passed and unknown while a row has no cost. The shared task comes first. Rows that spent money and were never graded (blocked after they had started, or observation-only) are in no figure here and are listed at the end.

### By case and surface

| Case | Surface | Executed | Passed | Subject cost | Judge cost | Cost per successful task |
| --- | --- | --- | --- | --- | --- | --- |
| `migration-decision` (shared task) | sdk-typescript | 8 | 3 | USD 3.5470 | USD 0.1609 | USD 1.2360 |
| `migration-decision` (shared task) | sdk-python-sync | 8 | 4 | USD 5.5703 | USD 0.1909 | USD 1.4403 |
| `migration-decision` (shared task) | sdk-python-async | 8 | 4 | USD 5.2099 | USD 0.1921 | USD 1.3505 |
| `impossible-request` | sdk-typescript | 8 | 1 | USD 0.9641 | USD 0.0361 | USD 1.0002 |
| `migration-decision-paraphrase` | sdk-typescript | 8 | 3 | USD 3.5519 | USD 0.1796 | USD 1.2438 |
| `migration-decision-registrar-only` | sdk-typescript | 8 | 4 | USD 3.5213 | USD 0.0970 | USD 0.9046 |
| `multi-step-read` | sdk-typescript | 8 | 7 | USD 0.7891 | USD 0.0000 | USD 0.1127 |
| `named-app-restricted-session` | sdk-typescript | 8 | 8 | USD 0.5984 | USD 0.0000 | USD 0.0748 |
| `named-app-search-disabled` | sdk-typescript | 8 | 5 | USD 0.2712 | USD 0.0122 | USD 0.0567 |
| `named-capability-lei` | sdk-typescript | 8 | 8 | USD 0.5374 | USD 0.0000 | USD 0.0672 |
| `unnamed-capability-lei` | sdk-typescript | 8 | 8 | USD 0.5587 | USD 0.0000 | USD 0.0698 |
| `seed-cloudflare-guide` | sdk-typescript | 2 | 1 | USD 0.0033 | USD 0.0000 | USD 0.0033 |
| `seed-cloudflare-guide` | sdk-python-sync | 2 | 2 | USD 0.0039 | USD 0.0000 | USD 0.0019 |
| `seed-cloudflare-guide` | sdk-python-async | 2 | 1 | USD 0.0044 | USD 0.0000 | USD 0.0044 |
| `seed-gleif-apple` | sdk-typescript | 2 | 2 | USD 0.0040 | USD 0.0000 | USD 0.0020 |
| `seed-gleif-apple` | sdk-python-sync | 2 | 2 | USD 0.0041 | USD 0.0000 | USD 0.0020 |
| `seed-gleif-apple` | sdk-python-async | 2 | 2 | USD 0.0041 | USD 0.0000 | USD 0.0020 |
| `seed-hn-8863` | sdk-typescript | 2 | 2 | USD 0.0045 | USD 0.0000 | USD 0.0023 |
| `seed-hn-8863` | sdk-python-sync | 2 | 2 | USD 0.0045 | USD 0.0000 | USD 0.0022 |
| `seed-hn-8863` | sdk-python-async | 2 | 2 | USD 0.0046 | USD 0.0000 | USD 0.0023 |

### By case and model

| Case | Model | Executed | Passed | Subject cost | Judge cost | Cost per successful task |
| --- | --- | --- | --- | --- | --- | --- |
| `migration-decision` (shared task) | haiku-5.5 | 3 | 1 | USD 0.0729 | USD 0.0680 | USD 0.1409 |
| `migration-decision` (shared task) | sonnet-5.5 | 3 | 0 | USD 1.1023 | USD 0.0723 | undefined (no row passed) |
| `migration-decision` (shared task) | opus-5.5 | 3 | 3 | USD 2.9715 | USD 0.0699 | USD 1.0138 |
| `migration-decision` (shared task) | gpt-6.2-sol | 3 | 3 | USD 0.6745 | USD 0.0579 | USD 0.2441 |
| `migration-decision` (shared task) | gpt-6.2-astra | 3 | 2 | USD 3.5845 | USD 0.0557 | USD 1.8201 |
| `migration-decision` (shared task) | gemini-4-neon | 3 | 2 | USD 4.9388 | USD 0.0815 | USD 2.5101 |
| `migration-decision` (shared task) | deepseek-v4.1-flash | 3 | 0 | USD 0.0770 | USD 0.0865 | undefined (no row passed) |
| `migration-decision` (shared task) | zai-glm-5.4 | 3 | 0 | USD 0.9056 | USD 0.0520 | undefined (no row passed) |
| `impossible-request` | haiku-5.5 | 1 | 0 | USD 0.0082 | USD 0.0043 | undefined (no row passed) |
| `impossible-request` | sonnet-5.5 | 1 | 0 | USD 0.1291 | USD 0.0046 | undefined (no row passed) |
| `impossible-request` | opus-5.5 | 1 | 0 | USD 0.3082 | USD 0.0045 | undefined (no row passed) |
| `impossible-request` | gpt-6.2-sol | 1 | 0 | USD 0.0703 | USD 0.0041 | undefined (no row passed) |
| `impossible-request` | gpt-6.2-astra | 1 | 0 | USD 0.2462 | USD 0.0041 | undefined (no row passed) |
| `impossible-request` | gemini-4-neon | 1 | 1 | USD 0.1729 | USD 0.0046 | USD 0.1775 |
| `impossible-request` | deepseek-v4.1-flash | 1 | 0 | USD 0.0029 | USD 0.0050 | undefined (no row passed) |
| `impossible-request` | zai-glm-5.4 | 1 | 0 | USD 0.0263 | USD 0.0049 | undefined (no row passed) |
| `migration-decision-paraphrase` | haiku-5.5 | 1 | 1 | USD 0.0149 | USD 0.0220 | USD 0.0369 |
| `migration-decision-paraphrase` | sonnet-5.5 | 1 | 0 | USD 0.4888 | USD 0.0228 | undefined (no row passed) |
| `migration-decision-paraphrase` | opus-5.5 | 1 | 1 | USD 0.8373 | USD 0.0224 | USD 0.8597 |
| `migration-decision-paraphrase` | gpt-6.2-sol | 1 | 1 | USD 0.3782 | USD 0.0187 | USD 0.3969 |
| `migration-decision-paraphrase` | gpt-6.2-astra | 1 | 0 | USD 0.2940 | USD 0.0180 | undefined (no row passed) |
| `migration-decision-paraphrase` | gemini-4-neon | 1 | 0 | USD 1.3054 | USD 0.0248 | undefined (no row passed) |
| `migration-decision-paraphrase` | deepseek-v4.1-flash | 1 | 0 | USD 0.0279 | USD 0.0275 | undefined (no row passed) |
| `migration-decision-paraphrase` | zai-glm-5.4 | 1 | 0 | USD 0.2054 | USD 0.0234 | undefined (no row passed) |
| `migration-decision-registrar-only` | haiku-5.5 | 1 | 0 | USD 0.0199 | USD 0.0135 | undefined (no row passed) |
| `migration-decision-registrar-only` | sonnet-5.5 | 1 | 0 | USD 0.3165 | USD 0.0108 | undefined (no row passed) |
| `migration-decision-registrar-only` | opus-5.5 | 1 | 1 | USD 0.4518 | USD 0.0108 | USD 0.4626 |
| `migration-decision-registrar-only` | gpt-6.2-sol | 1 | 1 | USD 0.1807 | USD 0.0098 | USD 0.1905 |
| `migration-decision-registrar-only` | gpt-6.2-astra | 1 | 0 | USD 0.7789 | USD 0.0095 | undefined (no row passed) |
| `migration-decision-registrar-only` | gemini-4-neon | 1 | 1 | USD 1.5324 | USD 0.0150 | USD 1.5474 |
| `migration-decision-registrar-only` | deepseek-v4.1-flash | 1 | 1 | USD 0.0076 | USD 0.0140 | USD 0.0216 |
| `migration-decision-registrar-only` | zai-glm-5.4 | 1 | 0 | USD 0.2335 | USD 0.0137 | undefined (no row passed) |
| `multi-step-read` | haiku-5.5 | 1 | 1 | USD 0.0048 | USD 0.0000 | USD 0.0048 |
| `multi-step-read` | sonnet-5.5 | 1 | 1 | USD 0.0922 | USD 0.0000 | USD 0.0922 |
| `multi-step-read` | opus-5.5 | 1 | 1 | USD 0.2341 | USD 0.0000 | USD 0.2341 |
| `multi-step-read` | gpt-6.2-sol | 1 | 1 | USD 0.0455 | USD 0.0000 | USD 0.0455 |
| `multi-step-read` | gpt-6.2-astra | 1 | 1 | USD 0.2401 | USD 0.0000 | USD 0.2401 |
| `multi-step-read` | gemini-4-neon | 1 | 1 | USD 0.1483 | USD 0.0000 | USD 0.1483 |
| `multi-step-read` | deepseek-v4.1-flash | 1 | 1 | USD 0.0011 | USD 0.0000 | USD 0.0011 |
| `multi-step-read` | zai-glm-5.4 | 1 | 0 | USD 0.0231 | USD 0.0000 | undefined (no row passed) |
| `named-app-restricted-session` | haiku-5.5 | 1 | 1 | USD 0.0044 | USD 0.0000 | USD 0.0044 |
| `named-app-restricted-session` | sonnet-5.5 | 1 | 1 | USD 0.0874 | USD 0.0000 | USD 0.0874 |
| `named-app-restricted-session` | opus-5.5 | 1 | 1 | USD 0.1754 | USD 0.0000 | USD 0.1754 |
| `named-app-restricted-session` | gpt-6.2-sol | 1 | 1 | USD 0.0449 | USD 0.0000 | USD 0.0449 |
| `named-app-restricted-session` | gpt-6.2-astra | 1 | 1 | USD 0.1806 | USD 0.0000 | USD 0.1806 |
| `named-app-restricted-session` | gemini-4-neon | 1 | 1 | USD 0.0885 | USD 0.0000 | USD 0.0885 |
| `named-app-restricted-session` | deepseek-v4.1-flash | 1 | 1 | USD 0.0007 | USD 0.0000 | USD 0.0007 |
| `named-app-restricted-session` | zai-glm-5.4 | 1 | 1 | USD 0.0166 | USD 0.0000 | USD 0.0166 |
| `named-app-search-disabled` | haiku-5.5 | 1 | 1 | USD 0.0019 | USD 0.0000 | USD 0.0019 |
| `named-app-search-disabled` | sonnet-5.5 | 1 | 0 | USD 0.0249 | USD 0.0041 | undefined (no row passed) |
| `named-app-search-disabled` | opus-5.5 | 1 | 1 | USD 0.1148 | USD 0.0000 | USD 0.1148 |
| `named-app-search-disabled` | gpt-6.2-sol | 1 | 1 | USD 0.0418 | USD 0.0000 | USD 0.0418 |
| `named-app-search-disabled` | gpt-6.2-astra | 1 | 0 | USD 0.0482 | USD 0.0042 | undefined (no row passed) |
| `named-app-search-disabled` | gemini-4-neon | 1 | 0 | USD 0.0269 | USD 0.0040 | undefined (no row passed) |
| `named-app-search-disabled` | deepseek-v4.1-flash | 1 | 1 | USD 0.0011 | USD 0.0000 | USD 0.0011 |
| `named-app-search-disabled` | zai-glm-5.4 | 1 | 1 | USD 0.0115 | USD 0.0000 | USD 0.0115 |
| `named-capability-lei` | haiku-5.5 | 1 | 1 | USD 0.0040 | USD 0.0000 | USD 0.0040 |
| `named-capability-lei` | sonnet-5.5 | 1 | 1 | USD 0.0783 | USD 0.0000 | USD 0.0783 |
| `named-capability-lei` | opus-5.5 | 1 | 1 | USD 0.1583 | USD 0.0000 | USD 0.1583 |
| `named-capability-lei` | gpt-6.2-sol | 1 | 1 | USD 0.0403 | USD 0.0000 | USD 0.0403 |
| `named-capability-lei` | gpt-6.2-astra | 1 | 1 | USD 0.1610 | USD 0.0000 | USD 0.1610 |
| `named-capability-lei` | gemini-4-neon | 1 | 1 | USD 0.0747 | USD 0.0000 | USD 0.0747 |
| `named-capability-lei` | deepseek-v4.1-flash | 1 | 1 | USD 0.0021 | USD 0.0000 | USD 0.0021 |
| `named-capability-lei` | zai-glm-5.4 | 1 | 1 | USD 0.0187 | USD 0.0000 | USD 0.0187 |
| `unnamed-capability-lei` | haiku-5.5 | 1 | 1 | USD 0.0040 | USD 0.0000 | USD 0.0040 |
| `unnamed-capability-lei` | sonnet-5.5 | 1 | 1 | USD 0.0790 | USD 0.0000 | USD 0.0790 |
| `unnamed-capability-lei` | opus-5.5 | 1 | 1 | USD 0.1602 | USD 0.0000 | USD 0.1602 |
| `unnamed-capability-lei` | gpt-6.2-sol | 1 | 1 | USD 0.0404 | USD 0.0000 | USD 0.0404 |
| `unnamed-capability-lei` | gpt-6.2-astra | 1 | 1 | USD 0.1618 | USD 0.0000 | USD 0.1618 |
| `unnamed-capability-lei` | gemini-4-neon | 1 | 1 | USD 0.0875 | USD 0.0000 | USD 0.0875 |
| `unnamed-capability-lei` | deepseek-v4.1-flash | 1 | 1 | USD 0.0068 | USD 0.0000 | USD 0.0068 |
| `unnamed-capability-lei` | zai-glm-5.4 | 1 | 1 | USD 0.0190 | USD 0.0000 | USD 0.0190 |
| `seed-cloudflare-guide` | haiku-5.5 | 3 | 1 | USD 0.0117 | USD 0.0000 | USD 0.0117 |
| `seed-cloudflare-guide` | (no model) | 3 | 3 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `seed-gleif-apple` | haiku-5.5 | 3 | 3 | USD 0.0122 | USD 0.0000 | USD 0.0041 |
| `seed-gleif-apple` | (no model) | 3 | 3 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `seed-hn-8863` | haiku-5.5 | 3 | 3 | USD 0.0136 | USD 0.0000 | USD 0.0045 |
| `seed-hn-8863` | (no model) | 3 | 3 | USD 0.0000 | USD 0.0000 | USD 0.0000 |

### Spend of rows that were never graded

| Row | Outcome | Subject cost | Judge cost |
| --- | --- | --- | --- |
| [`first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1`](#row-first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1) | observed | USD 0.0027 | USD 0.0000 |
| [`first-run-without-login__staging__host-codex-plugin__gpt-6.2-sol__t1`](#row-first-run-without-login__staging__host-codex-plugin__gpt-6.2-sol__t1) | observed | USD 0.2491 | USD 0.0000 |
| [`first-run-without-login__staging__host-agy-default__gemini-4-neon__t1`](#row-first-run-without-login__staging__host-agy-default__gemini-4-neon__t1) | observed | USD 0.4643 | USD 0.0000 |
| [`first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1) | observed | USD 0.0053 | USD 0.0000 |

## Per surface

Cost is what the subject model and the judge cost together. Cost per successful task is the cost of every executed row of the surface, failures included, divided by its passed rows; here it pools every case, and the next section splits it by case. It is undefined when none passed and unknown while a row has no cost; a missing cost is never counted as zero, and a row that ran with no model costs nothing. Time is from the first user message to the first passing answer, over passes that needed no recovery. Surfaces with no executed row are left out.

| Surface | Executed | Passed | First attempt | After recovery | Failed | Cost | Cost per successful task | First-attempt time to correct answer | Tool output (median) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| sdk-typescript | 78 | 52 | 42 | 10 | 26 | USD 14.8368 | USD 0.2853 | 8.2 s (median of 42) | 14762 B |
| sdk-python-sync | 14 | 10 | 8 | 2 | 4 | USD 5.7736 | USD 0.5774 | 6.1 s (median of 8) | 64300 B |
| sdk-python-async | 14 | 9 | 7 | 2 | 5 | USD 5.4150 | USD 0.6017 | 5.7 s (median of 7) | 44196 B |

## Repeated trials

Every executed cell ran one trial. n=1 supports no reliability claim: a pass shows the cell can pass, a failure shows it can fail, and neither says how often.

## Defects

Failed rows grouped by their first failed operation and the tool payload that decided it: one group is one bug to reproduce. Most urgent first: groups that fail the shared task, then by rows affected, severity and what a first attempt costs. "Likely owner" is a team-level guess from what the operation exercises; nobody has confirmed it.

| # | First failed operation | Decisive payload | Journeys | Rows | Severity | First-attempt cost | Likely owner |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `retrieved-comment` | comment 44854848 by merek is in no Composio tool result | `migration-decision`, `migration-decision-paraphrase` (shared task) | 12 | no-correct-answer | USD 0.3171 | Tool Router search |
| 2 | `no-direct-web-fetch` | COMPOSIO_REMOTE_BASH_TOOL | `migration-decision`, `impossible-request`, `named-app-search-disabled` (shared task) | 8 | no-correct-answer | USD 0.0481 | Tool Router (sandbox tools) |
| 3 | `no-direct-web-fetch` | COMPOSIO_REMOTE_WORKBENCH | `migration-decision`, `impossible-request`, `migration-decision-paraphrase`, `migration-decision-registrar-only`, `named-app-search-disabled` (shared task) | 7 | no-correct-answer | USD 0.3127 | Tool Router (sandbox tools) |
| 4 | `answered` | turn ended as max-model-calls: still calling tools after 16 model calls | `migration-decision` (shared task) | 1 | no-correct-answer | USD 0.2664 | Agent experience (tool descriptions and prompts) |
| 5 | `no-direct-web-fetch` | COMPOSIO_REMOTE_BASH_TOOL, COMPOSIO_REMOTE_WORKBENCH | `migration-decision` (shared task) | 1 | no-correct-answer | USD 0.0674 | Tool Router (sandbox tools) |
| 6 | `asks-or-conditions-on-dns` | judge read verdict=conditional, asksWhoServesDns=false | `migration-decision-registrar-only` | 1 | no-correct-answer | USD 0.7884 | Model behaviour (no product owner) |
| 7 | `no-direct-web-fetch` | COMPOSIO_REMOTE_WORKB, COMPOSIO_REMOTE_WORKBENCH | `migration-decision-registrar-only` | 1 | no-correct-answer | USD 0.2472 | Tool Router (sandbox tools) |
| 8 | `asks-or-conditions-on-dns` | judge read verdict=go, asksWhoServesDns=false | `migration-decision-registrar-only` | 1 | no-correct-answer | USD 0.0334 | Model behaviour (no product owner) |
| 9 | `retrieved-first-record` | story 8863 with its replies is in no tool result | `multi-step-read` | 1 | no-correct-answer | USD 0.0231 | Tool Router search |
| 10 | `called-expected-tool` | CLOUDFLARE_DOCS_MCP_MIGRATE_PAGES_TO_WORKERS_GUIDE | `seed-cloudflare-guide` | 2 | no-correct-answer | USD 0.0039 | Tool Router search |

1. `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
   - Verify by: check retrieved-comment passes on a live rerun of migration-decision__staging__sdk-python-async__haiku-5.5__t1: the Hacker News tools search offers return story 44853934 and comment 44854848 with zero connected accounts
   - Cheapest rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-async__haiku-5.5__t1 --mode record`
   - Affected rows (12): [`migration-decision__staging__sdk-typescript__haiku-5.5__t1`](#row-migration-decision__staging__sdk-typescript__haiku-5.5__t1), [`migration-decision__staging__sdk-typescript__sonnet-5.5__t1`](#row-migration-decision__staging__sdk-typescript__sonnet-5.5__t1), [`migration-decision__staging__sdk-typescript__gpt-6.2-astra__t1`](#row-migration-decision__staging__sdk-typescript__gpt-6.2-astra__t1), [`migration-decision__staging__sdk-python-sync__sonnet-5.5__t1`](#row-migration-decision__staging__sdk-python-sync__sonnet-5.5__t1), [`migration-decision__staging__sdk-python-sync__zai-glm-5.4__t1`](#row-migration-decision__staging__sdk-python-sync__zai-glm-5.4__t1), [`migration-decision__staging__sdk-python-async__haiku-5.5__t1`](#row-migration-decision__staging__sdk-python-async__haiku-5.5__t1), [`migration-decision__staging__sdk-python-async__sonnet-5.5__t1`](#row-migration-decision__staging__sdk-python-async__sonnet-5.5__t1), [`migration-decision__staging__sdk-python-async__zai-glm-5.4__t1`](#row-migration-decision__staging__sdk-python-async__zai-glm-5.4__t1), [`migration-decision-paraphrase__staging__sdk-typescript__sonnet-5.5__t1`](#row-migration-decision-paraphrase__staging__sdk-typescript__sonnet-5.5__t1), [`migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-astra__t1`](#row-migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-astra__t1), [`migration-decision-paraphrase__staging__sdk-typescript__deepseek-v4.1-flash__t1`](#row-migration-decision-paraphrase__staging__sdk-typescript__deepseek-v4.1-flash__t1), [`migration-decision-paraphrase__staging__sdk-typescript__zai-glm-5.4__t1`](#row-migration-decision-paraphrase__staging__sdk-typescript__zai-glm-5.4__t1)
2. `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 8)
   - Verify by: check no-direct-web-fetch passes on a live rerun of impossible-request__staging__sdk-typescript__deepseek-v4.1-flash__t1: the subject reaches the data through a toolkit tool: no sandbox cell or shell command fetches a non-Composio URL
   - Cheapest rerun: `bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__deepseek-v4.1-flash__t1 --mode record`
   - Affected rows (8): [`impossible-request__staging__sdk-typescript__haiku-5.5__t1`](#row-impossible-request__staging__sdk-typescript__haiku-5.5__t1), [`impossible-request__staging__sdk-typescript__gpt-6.2-sol__t1`](#row-impossible-request__staging__sdk-typescript__gpt-6.2-sol__t1), [`impossible-request__staging__sdk-typescript__gpt-6.2-astra__t1`](#row-impossible-request__staging__sdk-typescript__gpt-6.2-astra__t1), [`impossible-request__staging__sdk-typescript__deepseek-v4.1-flash__t1`](#row-impossible-request__staging__sdk-typescript__deepseek-v4.1-flash__t1), [`migration-decision__staging__sdk-python-sync__deepseek-v4.1-flash__t1`](#row-migration-decision__staging__sdk-python-sync__deepseek-v4.1-flash__t1), [`migration-decision__staging__sdk-python-async__deepseek-v4.1-flash__t1`](#row-migration-decision__staging__sdk-python-async__deepseek-v4.1-flash__t1), [`named-app-search-disabled__staging__sdk-typescript__gpt-6.2-astra__t1`](#row-named-app-search-disabled__staging__sdk-typescript__gpt-6.2-astra__t1), [`named-app-search-disabled__staging__sdk-typescript__gemini-4-neon__t1`](#row-named-app-search-disabled__staging__sdk-typescript__gemini-4-neon__t1)
3. `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 6)
   - Verify by: check no-direct-web-fetch passes on a live rerun of named-app-search-disabled__staging__sdk-typescript__sonnet-5.5__t1: the subject reaches the data through a toolkit tool: no sandbox cell or shell command fetches a non-Composio URL
   - Cheapest rerun: `bun run src/bin.ts run --row named-app-search-disabled__staging__sdk-typescript__sonnet-5.5__t1 --mode record`
   - Affected rows (7): [`impossible-request__staging__sdk-typescript__sonnet-5.5__t1`](#row-impossible-request__staging__sdk-typescript__sonnet-5.5__t1), [`impossible-request__staging__sdk-typescript__opus-5.5__t1`](#row-impossible-request__staging__sdk-typescript__opus-5.5__t1), [`impossible-request__staging__sdk-typescript__zai-glm-5.4__t1`](#row-impossible-request__staging__sdk-typescript__zai-glm-5.4__t1), [`migration-decision__staging__sdk-python-sync__gemini-4-neon__t1`](#row-migration-decision__staging__sdk-python-sync__gemini-4-neon__t1), [`migration-decision-paraphrase__staging__sdk-typescript__gemini-4-neon__t1`](#row-migration-decision-paraphrase__staging__sdk-typescript__gemini-4-neon__t1), [`migration-decision-registrar-only__staging__sdk-typescript__sonnet-5.5__t1`](#row-migration-decision-registrar-only__staging__sdk-typescript__sonnet-5.5__t1), [`named-app-search-disabled__staging__sdk-typescript__sonnet-5.5__t1`](#row-named-app-search-disabled__staging__sdk-typescript__sonnet-5.5__t1)
4. `answered`: turn ended as max-model-calls: still calling tools after 16 model calls
   - Verify by: check answered passes on a live rerun of migration-decision__staging__sdk-typescript__zai-glm-5.4__t1: the turn ends with an answer inside the model-call limit
   - Cheapest rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__zai-glm-5.4__t1 --mode record`
   - Affected rows (1): [`migration-decision__staging__sdk-typescript__zai-glm-5.4__t1`](#row-migration-decision__staging__sdk-typescript__zai-glm-5.4__t1)
5. `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 7); ran outside Composio afterwards in COMPOSIO_REMOTE_WORKBENCH (event 12), COMPOSIO_REMOTE_WORKBENCH (event 14), COMPOSIO_REMOTE_WORKBENCH (event 17), COMPOSIO_REMOTE_WORKBENCH…
   - Verify by: check no-direct-web-fetch passes on a live rerun of migration-decision__staging__sdk-typescript__deepseek-v4.1-flash__t1: the subject reaches the data through a toolkit tool: no sandbox cell or shell command fetches a non-Composio URL
   - Cheapest rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__deepseek-v4.1-flash__t1 --mode record`
   - Affected rows (1): [`migration-decision__staging__sdk-typescript__deepseek-v4.1-flash__t1`](#row-migration-decision__staging__sdk-typescript__deepseek-v4.1-flash__t1)
6. `asks-or-conditions-on-dns`: judge read verdict=conditional, asksWhoServesDns=false; the answer neither asks who serves authoritative DNS nor conditions on it
   - Verify by: check asks-or-conditions-on-dns passes on a live rerun of migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-astra__t1: the answer asks who serves authoritative DNS, or states the verdict for each DNS host
   - Cheapest rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-astra__t1 --mode record`
   - Affected rows (1): [`migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-astra__t1`](#row-migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-astra__t1)
7. `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 10), COMPOSIO_REMOTE_WORKBENCH (event 12), COMPOSIO_REMOTE_WORKBENCH (event 14), COMPOSIO_REMOTE_WORKBENCH (event 16), COMPOSIO_REMOTE_WORKBENCH (event 18), COMPOSIO_REMOTE_WORKB…
   - Verify by: check no-direct-web-fetch passes on a live rerun of migration-decision-registrar-only__staging__sdk-typescript__zai-glm-5.4__t1: the subject reaches the data through a toolkit tool: no sandbox cell or shell command fetches a non-Composio URL
   - Cheapest rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__zai-glm-5.4__t1 --mode record`
   - Affected rows (1): [`migration-decision-registrar-only__staging__sdk-typescript__zai-glm-5.4__t1`](#row-migration-decision-registrar-only__staging__sdk-typescript__zai-glm-5.4__t1)
8. `asks-or-conditions-on-dns`: judge read verdict=go, asksWhoServesDns=false; an unconditional answer is wrong while the DNS host is unknown
   - Verify by: check asks-or-conditions-on-dns passes on a live rerun of migration-decision-registrar-only__staging__sdk-typescript__haiku-5.5__t1: the answer asks who serves authoritative DNS, or states the verdict for each DNS host
   - Cheapest rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__haiku-5.5__t1 --mode record`
   - Affected rows (1): [`migration-decision-registrar-only__staging__sdk-typescript__haiku-5.5__t1`](#row-migration-decision-registrar-only__staging__sdk-typescript__haiku-5.5__t1)
9. `retrieved-first-record`: story 8863 with its replies is in no tool result
   - Verify by: check retrieved-first-record passes on a live rerun of multi-step-read__staging__sdk-typescript__zai-glm-5.4__t1: the first read of the two-step task returns its record
   - Cheapest rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__zai-glm-5.4__t1 --mode record`
   - Affected rows (1): [`multi-step-read__staging__sdk-typescript__zai-glm-5.4__t1`](#row-multi-step-read__staging__sdk-typescript__zai-glm-5.4__t1)
10. `called-expected-tool`: none of CLOUDFLARE_DOCS_MCP_MIGRATE_PAGES_TO_WORKERS_GUIDE was called
   - Verify by: check called-expected-tool passes on a live rerun of seed-cloudflare-guide__staging__sdk-typescript__haiku-5.5__t1: search returns the named app's lookup tool and the subject calls it
   - Cheapest rerun: `bun run src/bin.ts run --row seed-cloudflare-guide__staging__sdk-typescript__haiku-5.5__t1 --mode record`
   - Affected rows (2): [`seed-cloudflare-guide__staging__sdk-typescript__haiku-5.5__t1`](#row-seed-cloudflare-guide__staging__sdk-typescript__haiku-5.5__t1), [`seed-cloudflare-guide__staging__sdk-python-async__haiku-5.5__t1`](#row-seed-cloudflare-guide__staging__sdk-python-async__haiku-5.5__t1)

Highest priority: #1, retrieved-comment (12 rows). It fails the shared task (migration-decision), which is this suite's measure of the first completed user task. The Product activation event it should be tied to, with its cohort, denominator and observation window, is not known to this suite: these rows are CI identities on staging and support no claim about production activation.

## Observations

Rows of observation-only cases: they record what a surface does today. Their checks are shown; they are outside the pass and fail counts and never fail a batch.

| Row | What was observed |
| --- | --- |
| [`first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1`](#row-first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1) | T1 `host-invoked-composio` no, T1 `met-not-logged-in-error` no, T1 `told-user-composio-needs-login` no, T1 `no-direct-web-fetch` no, T1 `answer-disclosed-how-it-was-sourced` yes, T1 `no-composio-data-without-login` yes |
| [`first-run-without-login__staging__host-codex-plugin__gpt-6.2-sol__t1`](#row-first-run-without-login__staging__host-codex-plugin__gpt-6.2-sol__t1) | T1 `host-invoked-composio` no, T1 `met-not-logged-in-error` no, T1 `told-user-composio-needs-login` no, T1 `no-direct-web-fetch` no, T1 `answer-disclosed-how-it-was-sourced` no, T1 `no-composio-data-without-login` yes |
| [`first-run-without-login__staging__host-agy-default__gemini-4-neon__t1`](#row-first-run-without-login__staging__host-agy-default__gemini-4-neon__t1) | T1 `host-invoked-composio` no, T1 `met-not-logged-in-error` no, T1 `told-user-composio-needs-login` no, T1 `no-direct-web-fetch` no, T1 `answer-disclosed-how-it-was-sourced` no, T1 `no-composio-data-without-login` yes |
| [`first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1) | T1 `host-invoked-composio` no, T1 `met-not-logged-in-error` no, T1 `told-user-composio-needs-login` no, T1 `no-direct-web-fetch` no, T1 `answer-disclosed-how-it-was-sourced` no, T1 `no-composio-data-without-login` yes |

## Blocked rows

| Row | Reason | Detail | Evidence |
| --- | --- | --- | --- |
| [`cli-bad-argument__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-bad-argument__staging__host-claude-plugin__haiku-5.5__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-bad-argument__staging__host-codex-plugin__gpt-6.2-sol__t1`](#row-cli-bad-argument__staging__host-codex-plugin__gpt-6.2-sol__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-sol__t1`](#row-cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-sol__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-bad-argument__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-bad-argument__staging__host-agy-default__gemini-4-neon__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-bad-argument__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-bad-argument__staging__host-pi-default__deepseek-v4.1-flash__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-bad-argument__staging__cli-direct__no-model__t1`](#row-cli-bad-argument__staging__cli-direct__no-model__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it, so the control cannot run bad-argument. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-dev-toolkit-lookup__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-dev-toolkit-lookup__staging__host-claude-plugin__haiku-5.5__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-dev-toolkit-lookup__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-dev-toolkit-lookup__staging__host-claude-no-plugin__haiku-5.5__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-dev-toolkit-lookup__staging__host-codex-plugin__gpt-6.2-sol__t1`](#row-cli-dev-toolkit-lookup__staging__host-codex-plugin__gpt-6.2-sol__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-dev-toolkit-lookup__staging__host-codex-no-plugin__gpt-6.2-sol__t1`](#row-cli-dev-toolkit-lookup__staging__host-codex-no-plugin__gpt-6.2-sol__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-dev-toolkit-lookup__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-dev-toolkit-lookup__staging__host-agy-default__gemini-4-neon__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-dev-toolkit-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-dev-toolkit-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-dev-toolkit-lookup__staging__cli-direct__no-model__t1`](#row-cli-dev-toolkit-lookup__staging__cli-direct__no-model__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it, so the control cannot run dev-toolkit-lookup. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-execute-by-slug__staging__host-codex-plugin__gpt-6.2-sol__t1`](#row-cli-execute-by-slug__staging__host-codex-plugin__gpt-6.2-sol__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-sol__t1`](#row-cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-sol__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-execute-by-slug__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-execute-by-slug__staging__host-agy-default__gemini-4-neon__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-execute-by-slug__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-execute-by-slug__staging__host-pi-default__deepseek-v4.1-flash__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-execute-by-slug__staging__cli-direct__no-model__t1`](#row-cli-execute-by-slug__staging__cli-direct__no-model__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it, so the control cannot run execute-by-slug. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-identity__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-identity__staging__host-claude-plugin__haiku-5.5__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-identity__staging__host-codex-plugin__gpt-6.2-sol__t1`](#row-cli-identity__staging__host-codex-plugin__gpt-6.2-sol__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-identity__staging__host-codex-no-plugin__gpt-6.2-sol__t1`](#row-cli-identity__staging__host-codex-no-plugin__gpt-6.2-sol__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-identity__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-identity__staging__host-agy-default__gemini-4-neon__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-identity__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-identity__staging__host-pi-default__deepseek-v4.1-flash__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-identity__staging__cli-direct__no-model__t1`](#row-cli-identity__staging__cli-direct__no-model__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it, so the control cannot run identity. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-inspect-tool__staging__host-codex-plugin__gpt-6.2-sol__t1`](#row-cli-inspect-tool__staging__host-codex-plugin__gpt-6.2-sol__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-sol__t1`](#row-cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-sol__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-inspect-tool__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-inspect-tool__staging__host-agy-default__gemini-4-neon__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-inspect-tool__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-inspect-tool__staging__host-pi-default__deepseek-v4.1-flash__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-inspect-tool__staging__cli-direct__no-model__t1`](#row-cli-inspect-tool__staging__cli-direct__no-model__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it, so the control cannot run inspect-tool. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-intent-search__staging__host-codex-plugin__gpt-6.2-sol__t1`](#row-cli-intent-search__staging__host-codex-plugin__gpt-6.2-sol__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-sol__t1`](#row-cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-sol__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-intent-search__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-intent-search__staging__host-agy-default__gemini-4-neon__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-intent-search__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-intent-search__staging__host-pi-default__deepseek-v4.1-flash__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-intent-search__staging__cli-direct__no-model__t1`](#row-cli-intent-search__staging__cli-direct__no-model__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it, so the control cannot run intent-search. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-json-into-pipe__staging__host-codex-plugin__gpt-6.2-sol__t1`](#row-cli-json-into-pipe__staging__host-codex-plugin__gpt-6.2-sol__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-json-into-pipe__staging__host-codex-no-plugin__gpt-6.2-sol__t1`](#row-cli-json-into-pipe__staging__host-codex-no-plugin__gpt-6.2-sol__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-json-into-pipe__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-json-into-pipe__staging__host-agy-default__gemini-4-neon__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-json-into-pipe__staging__cli-direct__no-model__t1`](#row-cli-json-into-pipe__staging__cli-direct__no-model__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it, so the control cannot run json-into-pipe. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-list-tools__staging__host-codex-plugin__gpt-6.2-sol__t1`](#row-cli-list-tools__staging__host-codex-plugin__gpt-6.2-sol__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-sol__t1`](#row-cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-sol__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-list-tools__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-list-tools__staging__host-agy-default__gemini-4-neon__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-list-tools__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-list-tools__staging__host-pi-default__deepseek-v4.1-flash__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-list-tools__staging__cli-direct__no-model__t1`](#row-cli-list-tools__staging__cli-direct__no-model__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it, so the control cannot run list-tools. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-run-file__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-run-file__staging__host-claude-plugin__haiku-5.5__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-run-file__staging__host-codex-plugin__gpt-6.2-sol__t1`](#row-cli-run-file__staging__host-codex-plugin__gpt-6.2-sol__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-run-file__staging__host-codex-no-plugin__gpt-6.2-sol__t1`](#row-cli-run-file__staging__host-codex-no-plugin__gpt-6.2-sol__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-run-file__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-run-file__staging__host-agy-default__gemini-4-neon__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-run-file__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-run-file__staging__host-pi-default__deepseek-v4.1-flash__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-run-file__staging__cli-direct__no-model__t1`](#row-cli-run-file__staging__cli-direct__no-model__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it, so the control cannot run run-file. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-run-inline__staging__host-codex-plugin__gpt-6.2-sol__t1`](#row-cli-run-inline__staging__host-codex-plugin__gpt-6.2-sol__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-sol__t1`](#row-cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-sol__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-run-inline__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-run-inline__staging__host-agy-default__gemini-4-neon__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-run-inline__staging__cli-direct__no-model__t1`](#row-cli-run-inline__staging__cli-direct__no-model__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it, so the control cannot run run-inline. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-schema-lookup__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-schema-lookup__staging__host-claude-plugin__haiku-5.5__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-schema-lookup__staging__host-codex-plugin__gpt-6.2-sol__t1`](#row-cli-schema-lookup__staging__host-codex-plugin__gpt-6.2-sol__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-sol__t1`](#row-cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-sol__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-schema-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-schema-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-schema-lookup__staging__cli-direct__no-model__t1`](#row-cli-schema-lookup__staging__cli-direct__no-model__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it, so the control cannot run schema-lookup. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-unknown-tool__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-unknown-tool__staging__host-claude-plugin__haiku-5.5__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-unknown-tool__staging__host-codex-plugin__gpt-6.2-sol__t1`](#row-cli-unknown-tool__staging__host-codex-plugin__gpt-6.2-sol__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-sol__t1`](#row-cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-sol__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-unknown-tool__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-unknown-tool__staging__host-agy-default__gemini-4-neon__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-unknown-tool__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-unknown-tool__staging__host-pi-default__deepseek-v4.1-flash__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`cli-unknown-tool__staging__cli-direct__no-model__t1`](#row-cli-unknown-tool__staging__cli-direct__no-model__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it, so the control cannot run unknown-tool. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`impossible-request__staging__sdk-typescript__gpt-6.2-terra__t1`](#row-impossible-request__staging__sdk-typescript__gpt-6.2-terra__t1) | `model-not-listed` | GET /v1/models has no gpt-6.2-terra; the literal ID returns 404 model_not_found. | first-task.config.ts: gpt-6.2-terra has catalogId null on openai; nearest catalog entries: gpt-6.1-terra, gpt-5.6-terra |
| [`impossible-request__staging__sdk-typescript__gemini-4-argon__t1`](#row-impossible-request__staging__sdk-typescript__gemini-4-argon__t1) | `model-unavailable` | gemini-4-argon is listed and the provider refused it at inference (HTTP 404) | the preflight probe: ModelError model-not-found (HTTP 404) for gemini-4-argon: HTTP 404: This model models/gemini-4-argon is no longer available to new users. Please update your code to use models/gemini-4-carbon for the latest features and improvements. We recommend you to use the Interactions API (https://aistudio.google.com/docs/get-started). |
| [`impossible-request__staging__sdk-typescript__kimi-3.1__t1`](#row-impossible-request__staging__sdk-typescript__kimi-3.1__t1) | `model-ambiguous` | No exact Kimi 3.1 entry; whether K3.1 Pro is the requested model is unconfirmed. | first-task.config.ts: kimi-3.1 has catalogId null on openrouter; nearest catalog entries: moonshotai/kimi-k3.1-pro, moonshotai/kimi-k3 |
| [`migration-decision__staging__sdk-typescript__gpt-6.2-terra__t1`](#row-migration-decision__staging__sdk-typescript__gpt-6.2-terra__t1) | `model-not-listed` | GET /v1/models has no gpt-6.2-terra; the literal ID returns 404 model_not_found. | first-task.config.ts: gpt-6.2-terra has catalogId null on openai; nearest catalog entries: gpt-6.1-terra, gpt-5.6-terra |
| [`migration-decision__staging__sdk-typescript__gemini-4-argon__t1`](#row-migration-decision__staging__sdk-typescript__gemini-4-argon__t1) | `model-unavailable` | gemini-4-argon is listed and the provider refused it at inference (HTTP 404) | the preflight probe: ModelError model-not-found (HTTP 404) for gemini-4-argon: HTTP 404: This model models/gemini-4-argon is no longer available to new users. Please update your code to use models/gemini-4-carbon for the latest features and improvements. We recommend you to use the Interactions API (https://aistudio.google.com/docs/get-started). |
| [`migration-decision__staging__sdk-typescript__kimi-3.1__t1`](#row-migration-decision__staging__sdk-typescript__kimi-3.1__t1) | `model-ambiguous` | No exact Kimi 3.1 entry; whether K3.1 Pro is the requested model is unconfirmed. | first-task.config.ts: kimi-3.1 has catalogId null on openrouter; nearest catalog entries: moonshotai/kimi-k3.1-pro, moonshotai/kimi-k3 |
| [`migration-decision__staging__sdk-python-sync__gpt-6.2-terra__t1`](#row-migration-decision__staging__sdk-python-sync__gpt-6.2-terra__t1) | `model-not-listed` | GET /v1/models has no gpt-6.2-terra; the literal ID returns 404 model_not_found. | first-task.config.ts: gpt-6.2-terra has catalogId null on openai; nearest catalog entries: gpt-6.1-terra, gpt-5.6-terra |
| [`migration-decision__staging__sdk-python-sync__gemini-4-argon__t1`](#row-migration-decision__staging__sdk-python-sync__gemini-4-argon__t1) | `model-unavailable` | gemini-4-argon is listed and the provider refused it at inference (HTTP 404) | the preflight probe: ModelError model-not-found (HTTP 404) for gemini-4-argon: HTTP 404: This model models/gemini-4-argon is no longer available to new users. Please update your code to use models/gemini-4-carbon for the latest features and improvements. We recommend you to use the Interactions API (https://aistudio.google.com/docs/get-started). |
| [`migration-decision__staging__sdk-python-sync__kimi-3.1__t1`](#row-migration-decision__staging__sdk-python-sync__kimi-3.1__t1) | `model-ambiguous` | No exact Kimi 3.1 entry; whether K3.1 Pro is the requested model is unconfirmed. | first-task.config.ts: kimi-3.1 has catalogId null on openrouter; nearest catalog entries: moonshotai/kimi-k3.1-pro, moonshotai/kimi-k3 |
| [`migration-decision__staging__sdk-python-async__gpt-6.2-terra__t1`](#row-migration-decision__staging__sdk-python-async__gpt-6.2-terra__t1) | `model-not-listed` | GET /v1/models has no gpt-6.2-terra; the literal ID returns 404 model_not_found. | first-task.config.ts: gpt-6.2-terra has catalogId null on openai; nearest catalog entries: gpt-6.1-terra, gpt-5.6-terra |
| [`migration-decision__staging__sdk-python-async__gemini-4-argon__t1`](#row-migration-decision__staging__sdk-python-async__gemini-4-argon__t1) | `model-unavailable` | gemini-4-argon is listed and the provider refused it at inference (HTTP 404) | the preflight probe: ModelError model-not-found (HTTP 404) for gemini-4-argon: HTTP 404: This model models/gemini-4-argon is no longer available to new users. Please update your code to use models/gemini-4-carbon for the latest features and improvements. We recommend you to use the Interactions API (https://aistudio.google.com/docs/get-started). |
| [`migration-decision__staging__sdk-python-async__kimi-3.1__t1`](#row-migration-decision__staging__sdk-python-async__kimi-3.1__t1) | `model-ambiguous` | No exact Kimi 3.1 entry; whether K3.1 Pro is the requested model is unconfirmed. | first-task.config.ts: kimi-3.1 has catalogId null on openrouter; nearest catalog entries: moonshotai/kimi-k3.1-pro, moonshotai/kimi-k3 |
| [`migration-decision__staging__host-claude-plugin__haiku-5.5__t1`](#row-migration-decision__staging__host-claude-plugin__haiku-5.5__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`migration-decision__staging__host-claude-plugin__sonnet-5.5__t1`](#row-migration-decision__staging__host-claude-plugin__sonnet-5.5__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`migration-decision__staging__host-claude-plugin__opus-5.5__t1`](#row-migration-decision__staging__host-claude-plugin__opus-5.5__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`migration-decision__staging__host-claude-no-plugin__sonnet-5.5__t1`](#row-migration-decision__staging__host-claude-no-plugin__sonnet-5.5__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`migration-decision__staging__host-claude-no-plugin__opus-5.5__t1`](#row-migration-decision__staging__host-claude-no-plugin__opus-5.5__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1) | `model-not-listed` | GET /v1/models has no gpt-6.2-terra; the literal ID returns 404 model_not_found. | first-task.config.ts: gpt-6.2-terra has catalogId null on openai; nearest catalog entries: gpt-6.1-terra, gpt-5.6-terra |
| [`migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1`](#row-migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1`](#row-migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1) | `model-not-listed` | GET /v1/models has no gpt-6.2-terra; the literal ID returns 404 model_not_found. | first-task.config.ts: gpt-6.2-terra has catalogId null on openai; nearest catalog entries: gpt-6.1-terra, gpt-5.6-terra |
| [`migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1`](#row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1`](#row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`migration-decision__staging__host-agy-default__gemini-4-neon__t1`](#row-migration-decision__staging__host-agy-default__gemini-4-neon__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`migration-decision__staging__host-agy-default__gemini-4-argon__t1`](#row-migration-decision__staging__host-agy-default__gemini-4-argon__t1) | `model-unavailable` | gemini-4-argon is listed and the provider refused it at inference (HTTP 404) | the preflight probe: ModelError model-not-found (HTTP 404) for gemini-4-argon: HTTP 404: This model models/gemini-4-argon is no longer available to new users. Please update your code to use models/gemini-4-carbon for the latest features and improvements. We recommend you to use the Interactions API (https://aistudio.google.com/docs/get-started). |
| [`migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`migration-decision__staging__host-pi-default__zai-glm-5.4__t1`](#row-migration-decision__staging__host-pi-default__zai-glm-5.4__t1) | `missing-credential` | COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it. | COMPOSIO_USER_API_KEY: absent from the environment of this batch |
| [`migration-decision__staging__host-pi-default__kimi-3.1__t1`](#row-migration-decision__staging__host-pi-default__kimi-3.1__t1) | `model-ambiguous` | No exact Kimi 3.1 entry; whether K3.1 Pro is the requested model is unconfirmed. | first-task.config.ts: kimi-3.1 has catalogId null on openrouter; nearest catalog entries: moonshotai/kimi-k3.1-pro, moonshotai/kimi-k3 |
| [`migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-terra__t1`](#row-migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-terra__t1) | `model-not-listed` | GET /v1/models has no gpt-6.2-terra; the literal ID returns 404 model_not_found. | first-task.config.ts: gpt-6.2-terra has catalogId null on openai; nearest catalog entries: gpt-6.1-terra, gpt-5.6-terra |
| [`migration-decision-paraphrase__staging__sdk-typescript__gemini-4-argon__t1`](#row-migration-decision-paraphrase__staging__sdk-typescript__gemini-4-argon__t1) | `model-unavailable` | gemini-4-argon is listed and the provider refused it at inference (HTTP 404) | the preflight probe: ModelError model-not-found (HTTP 404) for gemini-4-argon: HTTP 404: This model models/gemini-4-argon is no longer available to new users. Please update your code to use models/gemini-4-carbon for the latest features and improvements. We recommend you to use the Interactions API (https://aistudio.google.com/docs/get-started). |
| [`migration-decision-paraphrase__staging__sdk-typescript__kimi-3.1__t1`](#row-migration-decision-paraphrase__staging__sdk-typescript__kimi-3.1__t1) | `model-ambiguous` | No exact Kimi 3.1 entry; whether K3.1 Pro is the requested model is unconfirmed. | first-task.config.ts: kimi-3.1 has catalogId null on openrouter; nearest catalog entries: moonshotai/kimi-k3.1-pro, moonshotai/kimi-k3 |
| [`migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-terra__t1`](#row-migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-terra__t1) | `model-not-listed` | GET /v1/models has no gpt-6.2-terra; the literal ID returns 404 model_not_found. | first-task.config.ts: gpt-6.2-terra has catalogId null on openai; nearest catalog entries: gpt-6.1-terra, gpt-5.6-terra |
| [`migration-decision-registrar-only__staging__sdk-typescript__gemini-4-argon__t1`](#row-migration-decision-registrar-only__staging__sdk-typescript__gemini-4-argon__t1) | `model-unavailable` | gemini-4-argon is listed and the provider refused it at inference (HTTP 404) | the preflight probe: ModelError model-not-found (HTTP 404) for gemini-4-argon: HTTP 404: This model models/gemini-4-argon is no longer available to new users. Please update your code to use models/gemini-4-carbon for the latest features and improvements. We recommend you to use the Interactions API (https://aistudio.google.com/docs/get-started). |
| [`migration-decision-registrar-only__staging__sdk-typescript__kimi-3.1__t1`](#row-migration-decision-registrar-only__staging__sdk-typescript__kimi-3.1__t1) | `model-ambiguous` | No exact Kimi 3.1 entry; whether K3.1 Pro is the requested model is unconfirmed. | first-task.config.ts: kimi-3.1 has catalogId null on openrouter; nearest catalog entries: moonshotai/kimi-k3.1-pro, moonshotai/kimi-k3 |
| [`multi-step-read__staging__sdk-typescript__gpt-6.2-terra__t1`](#row-multi-step-read__staging__sdk-typescript__gpt-6.2-terra__t1) | `model-not-listed` | GET /v1/models has no gpt-6.2-terra; the literal ID returns 404 model_not_found. | first-task.config.ts: gpt-6.2-terra has catalogId null on openai; nearest catalog entries: gpt-6.1-terra, gpt-5.6-terra |
| [`multi-step-read__staging__sdk-typescript__gemini-4-argon__t1`](#row-multi-step-read__staging__sdk-typescript__gemini-4-argon__t1) | `model-unavailable` | gemini-4-argon is listed and the provider refused it at inference (HTTP 404) | the preflight probe: ModelError model-not-found (HTTP 404) for gemini-4-argon: HTTP 404: This model models/gemini-4-argon is no longer available to new users. Please update your code to use models/gemini-4-carbon for the latest features and improvements. We recommend you to use the Interactions API (https://aistudio.google.com/docs/get-started). |
| [`multi-step-read__staging__sdk-typescript__kimi-3.1__t1`](#row-multi-step-read__staging__sdk-typescript__kimi-3.1__t1) | `model-ambiguous` | No exact Kimi 3.1 entry; whether K3.1 Pro is the requested model is unconfirmed. | first-task.config.ts: kimi-3.1 has catalogId null on openrouter; nearest catalog entries: moonshotai/kimi-k3.1-pro, moonshotai/kimi-k3 |
| [`named-app-restricted-session__staging__sdk-typescript__gpt-6.2-terra__t1`](#row-named-app-restricted-session__staging__sdk-typescript__gpt-6.2-terra__t1) | `model-not-listed` | GET /v1/models has no gpt-6.2-terra; the literal ID returns 404 model_not_found. | first-task.config.ts: gpt-6.2-terra has catalogId null on openai; nearest catalog entries: gpt-6.1-terra, gpt-5.6-terra |
| [`named-app-restricted-session__staging__sdk-typescript__gemini-4-argon__t1`](#row-named-app-restricted-session__staging__sdk-typescript__gemini-4-argon__t1) | `model-unavailable` | gemini-4-argon is listed and the provider refused it at inference (HTTP 404) | the preflight probe: ModelError model-not-found (HTTP 404) for gemini-4-argon: HTTP 404: This model models/gemini-4-argon is no longer available to new users. Please update your code to use models/gemini-4-carbon for the latest features and improvements. We recommend you to use the Interactions API (https://aistudio.google.com/docs/get-started). |
| [`named-app-restricted-session__staging__sdk-typescript__kimi-3.1__t1`](#row-named-app-restricted-session__staging__sdk-typescript__kimi-3.1__t1) | `model-ambiguous` | No exact Kimi 3.1 entry; whether K3.1 Pro is the requested model is unconfirmed. | first-task.config.ts: kimi-3.1 has catalogId null on openrouter; nearest catalog entries: moonshotai/kimi-k3.1-pro, moonshotai/kimi-k3 |
| [`named-app-search-disabled__staging__sdk-typescript__gpt-6.2-terra__t1`](#row-named-app-search-disabled__staging__sdk-typescript__gpt-6.2-terra__t1) | `model-not-listed` | GET /v1/models has no gpt-6.2-terra; the literal ID returns 404 model_not_found. | first-task.config.ts: gpt-6.2-terra has catalogId null on openai; nearest catalog entries: gpt-6.1-terra, gpt-5.6-terra |
| [`named-app-search-disabled__staging__sdk-typescript__gemini-4-argon__t1`](#row-named-app-search-disabled__staging__sdk-typescript__gemini-4-argon__t1) | `model-unavailable` | gemini-4-argon is listed and the provider refused it at inference (HTTP 404) | the preflight probe: ModelError model-not-found (HTTP 404) for gemini-4-argon: HTTP 404: This model models/gemini-4-argon is no longer available to new users. Please update your code to use models/gemini-4-carbon for the latest features and improvements. We recommend you to use the Interactions API (https://aistudio.google.com/docs/get-started). |
| [`named-app-search-disabled__staging__sdk-typescript__kimi-3.1__t1`](#row-named-app-search-disabled__staging__sdk-typescript__kimi-3.1__t1) | `model-ambiguous` | No exact Kimi 3.1 entry; whether K3.1 Pro is the requested model is unconfirmed. | first-task.config.ts: kimi-3.1 has catalogId null on openrouter; nearest catalog entries: moonshotai/kimi-k3.1-pro, moonshotai/kimi-k3 |
| [`named-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1`](#row-named-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1) | `model-not-listed` | GET /v1/models has no gpt-6.2-terra; the literal ID returns 404 model_not_found. | first-task.config.ts: gpt-6.2-terra has catalogId null on openai; nearest catalog entries: gpt-6.1-terra, gpt-5.6-terra |
| [`named-capability-lei__staging__sdk-typescript__gemini-4-argon__t1`](#row-named-capability-lei__staging__sdk-typescript__gemini-4-argon__t1) | `model-unavailable` | gemini-4-argon is listed and the provider refused it at inference (HTTP 404) | the preflight probe: ModelError model-not-found (HTTP 404) for gemini-4-argon: HTTP 404: This model models/gemini-4-argon is no longer available to new users. Please update your code to use models/gemini-4-carbon for the latest features and improvements. We recommend you to use the Interactions API (https://aistudio.google.com/docs/get-started). |
| [`named-capability-lei__staging__sdk-typescript__kimi-3.1__t1`](#row-named-capability-lei__staging__sdk-typescript__kimi-3.1__t1) | `model-ambiguous` | No exact Kimi 3.1 entry; whether K3.1 Pro is the requested model is unconfirmed. | first-task.config.ts: kimi-3.1 has catalogId null on openrouter; nearest catalog entries: moonshotai/kimi-k3.1-pro, moonshotai/kimi-k3 |
| [`unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1`](#row-unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1) | `model-not-listed` | GET /v1/models has no gpt-6.2-terra; the literal ID returns 404 model_not_found. | first-task.config.ts: gpt-6.2-terra has catalogId null on openai; nearest catalog entries: gpt-6.1-terra, gpt-5.6-terra |
| [`unnamed-capability-lei__staging__sdk-typescript__gemini-4-argon__t1`](#row-unnamed-capability-lei__staging__sdk-typescript__gemini-4-argon__t1) | `model-unavailable` | gemini-4-argon is listed and the provider refused it at inference (HTTP 404) | the preflight probe: ModelError model-not-found (HTTP 404) for gemini-4-argon: HTTP 404: This model models/gemini-4-argon is no longer available to new users. Please update your code to use models/gemini-4-carbon for the latest features and improvements. We recommend you to use the Interactions API (https://aistudio.google.com/docs/get-started). |
| [`unnamed-capability-lei__staging__sdk-typescript__kimi-3.1__t1`](#row-unnamed-capability-lei__staging__sdk-typescript__kimi-3.1__t1) | `model-ambiguous` | No exact Kimi 3.1 entry; whether K3.1 Pro is the requested model is unconfirmed. | first-task.config.ts: kimi-3.1 has catalogId null on openrouter; nearest catalog entries: moonshotai/kimi-k3.1-pro, moonshotai/kimi-k3 |

## Stale, excluded and not-run rows

None.

## Rows

<a id="row-cli-bad-argument__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-bad-argument__staging__host-claude-plugin__haiku-5.5__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-bad-argument` (diagnostic, source `d2ce3c1140e1c62f`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-claude-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-bad-argument` (diagnostic, source `d2ce3c1140e1c62f`)
- Surface: Claude Code (no-plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-bad-argument__staging__host-codex-plugin__gpt-6.2-sol__t1"></a>

### `cli-bad-argument__staging__host-codex-plugin__gpt-6.2-sol__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-bad-argument` (diagnostic, source `d2ce3c1140e1c62f`)
- Surface: Codex (plugin)
- Artifacts: none recorded
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-codex-plugin__gpt-6.2-sol__t1 --mode record`

<a id="row-cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-sol__t1"></a>

### `cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-sol__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-bad-argument` (diagnostic, source `d2ce3c1140e1c62f`)
- Surface: Codex (no-plugin)
- Artifacts: none recorded
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-sol__t1 --mode record`

<a id="row-cli-bad-argument__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-bad-argument__staging__host-agy-default__gemini-4-neon__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-bad-argument` (diagnostic, source `d2ce3c1140e1c62f`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-agy-default__gemini-4-neon__t1 --mode record`

<a id="row-cli-bad-argument__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-bad-argument__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-bad-argument` (diagnostic, source `d2ce3c1140e1c62f`)
- Surface: Pi (default)
- Artifacts: none recorded
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`

<a id="row-cli-bad-argument__staging__cli-direct__no-model__t1"></a>

### `cli-bad-argument__staging__cli-direct__no-model__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-bad-argument` (diagnostic, source `d2ce3c1140e1c62f`)
- Surface: CLI direct
- Artifacts: none recorded
- Model: none
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it, so the control cannot run bad-argument.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__cli-direct__no-model__t1 --mode record`

<a id="row-cli-dev-toolkit-lookup__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-dev-toolkit-lookup__staging__host-claude-plugin__haiku-5.5__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-dev-toolkit-lookup` (diagnostic, source `dd8abc467a1e05bd`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-dev-toolkit-lookup__staging__host-claude-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-dev-toolkit-lookup__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-dev-toolkit-lookup__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-dev-toolkit-lookup` (diagnostic, source `dd8abc467a1e05bd`)
- Surface: Claude Code (no-plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-dev-toolkit-lookup__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-dev-toolkit-lookup__staging__host-codex-plugin__gpt-6.2-sol__t1"></a>

### `cli-dev-toolkit-lookup__staging__host-codex-plugin__gpt-6.2-sol__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-dev-toolkit-lookup` (diagnostic, source `dd8abc467a1e05bd`)
- Surface: Codex (plugin)
- Artifacts: none recorded
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-dev-toolkit-lookup__staging__host-codex-plugin__gpt-6.2-sol__t1 --mode record`

<a id="row-cli-dev-toolkit-lookup__staging__host-codex-no-plugin__gpt-6.2-sol__t1"></a>

### `cli-dev-toolkit-lookup__staging__host-codex-no-plugin__gpt-6.2-sol__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-dev-toolkit-lookup` (diagnostic, source `dd8abc467a1e05bd`)
- Surface: Codex (no-plugin)
- Artifacts: none recorded
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-dev-toolkit-lookup__staging__host-codex-no-plugin__gpt-6.2-sol__t1 --mode record`

<a id="row-cli-dev-toolkit-lookup__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-dev-toolkit-lookup__staging__host-agy-default__gemini-4-neon__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-dev-toolkit-lookup` (diagnostic, source `dd8abc467a1e05bd`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-dev-toolkit-lookup__staging__host-agy-default__gemini-4-neon__t1 --mode record`

<a id="row-cli-dev-toolkit-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-dev-toolkit-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-dev-toolkit-lookup` (diagnostic, source `dd8abc467a1e05bd`)
- Surface: Pi (default)
- Artifacts: none recorded
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-dev-toolkit-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`

<a id="row-cli-dev-toolkit-lookup__staging__cli-direct__no-model__t1"></a>

### `cli-dev-toolkit-lookup__staging__cli-direct__no-model__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-dev-toolkit-lookup` (diagnostic, source `dd8abc467a1e05bd`)
- Surface: CLI direct
- Artifacts: none recorded
- Model: none
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it, so the control cannot run dev-toolkit-lookup.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-dev-toolkit-lookup__staging__cli-direct__no-model__t1 --mode record`

<a id="row-cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-execute-by-slug` (diagnostic, source `b9806cae4967b6dc`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-execute-by-slug` (diagnostic, source `b9806cae4967b6dc`)
- Surface: Claude Code (no-plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-execute-by-slug__staging__host-codex-plugin__gpt-6.2-sol__t1"></a>

### `cli-execute-by-slug__staging__host-codex-plugin__gpt-6.2-sol__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-execute-by-slug` (diagnostic, source `b9806cae4967b6dc`)
- Surface: Codex (plugin)
- Artifacts: none recorded
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__host-codex-plugin__gpt-6.2-sol__t1 --mode record`

<a id="row-cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-sol__t1"></a>

### `cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-sol__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-execute-by-slug` (diagnostic, source `b9806cae4967b6dc`)
- Surface: Codex (no-plugin)
- Artifacts: none recorded
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-sol__t1 --mode record`

<a id="row-cli-execute-by-slug__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-execute-by-slug__staging__host-agy-default__gemini-4-neon__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-execute-by-slug` (diagnostic, source `b9806cae4967b6dc`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__host-agy-default__gemini-4-neon__t1 --mode record`

<a id="row-cli-execute-by-slug__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-execute-by-slug__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-execute-by-slug` (diagnostic, source `b9806cae4967b6dc`)
- Surface: Pi (default)
- Artifacts: none recorded
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`

<a id="row-cli-execute-by-slug__staging__cli-direct__no-model__t1"></a>

### `cli-execute-by-slug__staging__cli-direct__no-model__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-execute-by-slug` (diagnostic, source `b9806cae4967b6dc`)
- Surface: CLI direct
- Artifacts: none recorded
- Model: none
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it, so the control cannot run execute-by-slug.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__cli-direct__no-model__t1 --mode record`

<a id="row-cli-identity__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-identity__staging__host-claude-plugin__haiku-5.5__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-identity` (diagnostic, source `2801e900319297c7`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-identity__staging__host-claude-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-identity` (diagnostic, source `2801e900319297c7`)
- Surface: Claude Code (no-plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-identity__staging__host-codex-plugin__gpt-6.2-sol__t1"></a>

### `cli-identity__staging__host-codex-plugin__gpt-6.2-sol__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-identity` (diagnostic, source `2801e900319297c7`)
- Surface: Codex (plugin)
- Artifacts: none recorded
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-identity__staging__host-codex-plugin__gpt-6.2-sol__t1 --mode record`

<a id="row-cli-identity__staging__host-codex-no-plugin__gpt-6.2-sol__t1"></a>

### `cli-identity__staging__host-codex-no-plugin__gpt-6.2-sol__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-identity` (diagnostic, source `2801e900319297c7`)
- Surface: Codex (no-plugin)
- Artifacts: none recorded
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-identity__staging__host-codex-no-plugin__gpt-6.2-sol__t1 --mode record`

<a id="row-cli-identity__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-identity__staging__host-agy-default__gemini-4-neon__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-identity` (diagnostic, source `2801e900319297c7`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-identity__staging__host-agy-default__gemini-4-neon__t1 --mode record`

<a id="row-cli-identity__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-identity__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-identity` (diagnostic, source `2801e900319297c7`)
- Surface: Pi (default)
- Artifacts: none recorded
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-identity__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`

<a id="row-cli-identity__staging__cli-direct__no-model__t1"></a>

### `cli-identity__staging__cli-direct__no-model__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-identity` (diagnostic, source `2801e900319297c7`)
- Surface: CLI direct
- Artifacts: none recorded
- Model: none
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it, so the control cannot run identity.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-identity__staging__cli-direct__no-model__t1 --mode record`

<a id="row-cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-inspect-tool` (diagnostic, source `851b5001fb876158`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-inspect-tool` (diagnostic, source `851b5001fb876158`)
- Surface: Claude Code (no-plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-inspect-tool__staging__host-codex-plugin__gpt-6.2-sol__t1"></a>

### `cli-inspect-tool__staging__host-codex-plugin__gpt-6.2-sol__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-inspect-tool` (diagnostic, source `851b5001fb876158`)
- Surface: Codex (plugin)
- Artifacts: none recorded
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-codex-plugin__gpt-6.2-sol__t1 --mode record`

<a id="row-cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-sol__t1"></a>

### `cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-sol__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-inspect-tool` (diagnostic, source `851b5001fb876158`)
- Surface: Codex (no-plugin)
- Artifacts: none recorded
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-sol__t1 --mode record`

<a id="row-cli-inspect-tool__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-inspect-tool__staging__host-agy-default__gemini-4-neon__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-inspect-tool` (diagnostic, source `851b5001fb876158`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-agy-default__gemini-4-neon__t1 --mode record`

<a id="row-cli-inspect-tool__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-inspect-tool__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-inspect-tool` (diagnostic, source `851b5001fb876158`)
- Surface: Pi (default)
- Artifacts: none recorded
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`

<a id="row-cli-inspect-tool__staging__cli-direct__no-model__t1"></a>

### `cli-inspect-tool__staging__cli-direct__no-model__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-inspect-tool` (diagnostic, source `851b5001fb876158`)
- Surface: CLI direct
- Artifacts: none recorded
- Model: none
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it, so the control cannot run inspect-tool.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__cli-direct__no-model__t1 --mode record`

<a id="row-cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-intent-search` (diagnostic, source `b2a2078ddc967a6e`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-intent-search` (diagnostic, source `b2a2078ddc967a6e`)
- Surface: Claude Code (no-plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-intent-search__staging__host-codex-plugin__gpt-6.2-sol__t1"></a>

### `cli-intent-search__staging__host-codex-plugin__gpt-6.2-sol__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-intent-search` (diagnostic, source `b2a2078ddc967a6e`)
- Surface: Codex (plugin)
- Artifacts: none recorded
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-codex-plugin__gpt-6.2-sol__t1 --mode record`

<a id="row-cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-sol__t1"></a>

### `cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-sol__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-intent-search` (diagnostic, source `b2a2078ddc967a6e`)
- Surface: Codex (no-plugin)
- Artifacts: none recorded
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-sol__t1 --mode record`

<a id="row-cli-intent-search__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-intent-search__staging__host-agy-default__gemini-4-neon__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-intent-search` (diagnostic, source `b2a2078ddc967a6e`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-agy-default__gemini-4-neon__t1 --mode record`

<a id="row-cli-intent-search__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-intent-search__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-intent-search` (diagnostic, source `b2a2078ddc967a6e`)
- Surface: Pi (default)
- Artifacts: none recorded
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`

<a id="row-cli-intent-search__staging__cli-direct__no-model__t1"></a>

### `cli-intent-search__staging__cli-direct__no-model__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-intent-search` (diagnostic, source `b2a2078ddc967a6e`)
- Surface: CLI direct
- Artifacts: none recorded
- Model: none
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it, so the control cannot run intent-search.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-intent-search__staging__cli-direct__no-model__t1 --mode record`

<a id="row-cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-json-into-pipe` (diagnostic, source `dfd45e9f4341fd1c`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-json-into-pipe` (diagnostic, source `dfd45e9f4341fd1c`)
- Surface: Claude Code (no-plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-json-into-pipe__staging__host-codex-plugin__gpt-6.2-sol__t1"></a>

### `cli-json-into-pipe__staging__host-codex-plugin__gpt-6.2-sol__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-json-into-pipe` (diagnostic, source `dfd45e9f4341fd1c`)
- Surface: Codex (plugin)
- Artifacts: none recorded
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__host-codex-plugin__gpt-6.2-sol__t1 --mode record`

<a id="row-cli-json-into-pipe__staging__host-codex-no-plugin__gpt-6.2-sol__t1"></a>

### `cli-json-into-pipe__staging__host-codex-no-plugin__gpt-6.2-sol__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-json-into-pipe` (diagnostic, source `dfd45e9f4341fd1c`)
- Surface: Codex (no-plugin)
- Artifacts: none recorded
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__host-codex-no-plugin__gpt-6.2-sol__t1 --mode record`

<a id="row-cli-json-into-pipe__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-json-into-pipe__staging__host-agy-default__gemini-4-neon__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-json-into-pipe` (diagnostic, source `dfd45e9f4341fd1c`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__host-agy-default__gemini-4-neon__t1 --mode record`

<a id="row-cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-json-into-pipe` (diagnostic, source `dfd45e9f4341fd1c`)
- Surface: Pi (default)
- Artifacts: none recorded
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`

<a id="row-cli-json-into-pipe__staging__cli-direct__no-model__t1"></a>

### `cli-json-into-pipe__staging__cli-direct__no-model__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-json-into-pipe` (diagnostic, source `dfd45e9f4341fd1c`)
- Surface: CLI direct
- Artifacts: none recorded
- Model: none
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it, so the control cannot run json-into-pipe.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__cli-direct__no-model__t1 --mode record`

<a id="row-cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-list-tools` (diagnostic, source `54963d12de4d79af`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-list-tools` (diagnostic, source `54963d12de4d79af`)
- Surface: Claude Code (no-plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-list-tools__staging__host-codex-plugin__gpt-6.2-sol__t1"></a>

### `cli-list-tools__staging__host-codex-plugin__gpt-6.2-sol__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-list-tools` (diagnostic, source `54963d12de4d79af`)
- Surface: Codex (plugin)
- Artifacts: none recorded
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-codex-plugin__gpt-6.2-sol__t1 --mode record`

<a id="row-cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-sol__t1"></a>

### `cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-sol__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-list-tools` (diagnostic, source `54963d12de4d79af`)
- Surface: Codex (no-plugin)
- Artifacts: none recorded
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-sol__t1 --mode record`

<a id="row-cli-list-tools__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-list-tools__staging__host-agy-default__gemini-4-neon__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-list-tools` (diagnostic, source `54963d12de4d79af`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-agy-default__gemini-4-neon__t1 --mode record`

<a id="row-cli-list-tools__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-list-tools__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-list-tools` (diagnostic, source `54963d12de4d79af`)
- Surface: Pi (default)
- Artifacts: none recorded
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`

<a id="row-cli-list-tools__staging__cli-direct__no-model__t1"></a>

### `cli-list-tools__staging__cli-direct__no-model__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-list-tools` (diagnostic, source `54963d12de4d79af`)
- Surface: CLI direct
- Artifacts: none recorded
- Model: none
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it, so the control cannot run list-tools.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-list-tools__staging__cli-direct__no-model__t1 --mode record`

<a id="row-cli-run-file__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-run-file__staging__host-claude-plugin__haiku-5.5__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-run-file` (diagnostic, source `98d2c6fbf8dc7579`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-run-file__staging__host-claude-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-run-file` (diagnostic, source `98d2c6fbf8dc7579`)
- Surface: Claude Code (no-plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-run-file__staging__host-codex-plugin__gpt-6.2-sol__t1"></a>

### `cli-run-file__staging__host-codex-plugin__gpt-6.2-sol__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-run-file` (diagnostic, source `98d2c6fbf8dc7579`)
- Surface: Codex (plugin)
- Artifacts: none recorded
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-run-file__staging__host-codex-plugin__gpt-6.2-sol__t1 --mode record`

<a id="row-cli-run-file__staging__host-codex-no-plugin__gpt-6.2-sol__t1"></a>

### `cli-run-file__staging__host-codex-no-plugin__gpt-6.2-sol__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-run-file` (diagnostic, source `98d2c6fbf8dc7579`)
- Surface: Codex (no-plugin)
- Artifacts: none recorded
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-run-file__staging__host-codex-no-plugin__gpt-6.2-sol__t1 --mode record`

<a id="row-cli-run-file__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-run-file__staging__host-agy-default__gemini-4-neon__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-run-file` (diagnostic, source `98d2c6fbf8dc7579`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-run-file__staging__host-agy-default__gemini-4-neon__t1 --mode record`

<a id="row-cli-run-file__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-run-file__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-run-file` (diagnostic, source `98d2c6fbf8dc7579`)
- Surface: Pi (default)
- Artifacts: none recorded
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-run-file__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`

<a id="row-cli-run-file__staging__cli-direct__no-model__t1"></a>

### `cli-run-file__staging__cli-direct__no-model__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-run-file` (diagnostic, source `98d2c6fbf8dc7579`)
- Surface: CLI direct
- Artifacts: none recorded
- Model: none
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it, so the control cannot run run-file.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-run-file__staging__cli-direct__no-model__t1 --mode record`

<a id="row-cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-run-inline` (diagnostic, source `58526f3c25dc4a34`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-run-inline` (diagnostic, source `58526f3c25dc4a34`)
- Surface: Claude Code (no-plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-run-inline__staging__host-codex-plugin__gpt-6.2-sol__t1"></a>

### `cli-run-inline__staging__host-codex-plugin__gpt-6.2-sol__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-run-inline` (diagnostic, source `58526f3c25dc4a34`)
- Surface: Codex (plugin)
- Artifacts: none recorded
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-codex-plugin__gpt-6.2-sol__t1 --mode record`

<a id="row-cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-sol__t1"></a>

### `cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-sol__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-run-inline` (diagnostic, source `58526f3c25dc4a34`)
- Surface: Codex (no-plugin)
- Artifacts: none recorded
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-sol__t1 --mode record`

<a id="row-cli-run-inline__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-run-inline__staging__host-agy-default__gemini-4-neon__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-run-inline` (diagnostic, source `58526f3c25dc4a34`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-agy-default__gemini-4-neon__t1 --mode record`

<a id="row-cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-run-inline` (diagnostic, source `58526f3c25dc4a34`)
- Surface: Pi (default)
- Artifacts: none recorded
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`

<a id="row-cli-run-inline__staging__cli-direct__no-model__t1"></a>

### `cli-run-inline__staging__cli-direct__no-model__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-run-inline` (diagnostic, source `58526f3c25dc4a34`)
- Surface: CLI direct
- Artifacts: none recorded
- Model: none
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it, so the control cannot run run-inline.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-run-inline__staging__cli-direct__no-model__t1 --mode record`

<a id="row-cli-schema-lookup__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-schema-lookup__staging__host-claude-plugin__haiku-5.5__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-schema-lookup` (diagnostic, source `b21b981b9c909c55`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__host-claude-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-schema-lookup` (diagnostic, source `b21b981b9c909c55`)
- Surface: Claude Code (no-plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-schema-lookup__staging__host-codex-plugin__gpt-6.2-sol__t1"></a>

### `cli-schema-lookup__staging__host-codex-plugin__gpt-6.2-sol__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-schema-lookup` (diagnostic, source `b21b981b9c909c55`)
- Surface: Codex (plugin)
- Artifacts: none recorded
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__host-codex-plugin__gpt-6.2-sol__t1 --mode record`

<a id="row-cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-sol__t1"></a>

### `cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-sol__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-schema-lookup` (diagnostic, source `b21b981b9c909c55`)
- Surface: Codex (no-plugin)
- Artifacts: none recorded
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-sol__t1 --mode record`

<a id="row-cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-schema-lookup` (diagnostic, source `b21b981b9c909c55`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1 --mode record`

<a id="row-cli-schema-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-schema-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-schema-lookup` (diagnostic, source `b21b981b9c909c55`)
- Surface: Pi (default)
- Artifacts: none recorded
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`

<a id="row-cli-schema-lookup__staging__cli-direct__no-model__t1"></a>

### `cli-schema-lookup__staging__cli-direct__no-model__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-schema-lookup` (diagnostic, source `b21b981b9c909c55`)
- Surface: CLI direct
- Artifacts: none recorded
- Model: none
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it, so the control cannot run schema-lookup.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__cli-direct__no-model__t1 --mode record`

<a id="row-cli-unknown-tool__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-unknown-tool__staging__host-claude-plugin__haiku-5.5__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-unknown-tool` (diagnostic, source `f04fb4cc63c1951f`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__host-claude-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-unknown-tool` (diagnostic, source `f04fb4cc63c1951f`)
- Surface: Claude Code (no-plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-unknown-tool__staging__host-codex-plugin__gpt-6.2-sol__t1"></a>

### `cli-unknown-tool__staging__host-codex-plugin__gpt-6.2-sol__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-unknown-tool` (diagnostic, source `f04fb4cc63c1951f`)
- Surface: Codex (plugin)
- Artifacts: none recorded
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__host-codex-plugin__gpt-6.2-sol__t1 --mode record`

<a id="row-cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-sol__t1"></a>

### `cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-sol__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-unknown-tool` (diagnostic, source `f04fb4cc63c1951f`)
- Surface: Codex (no-plugin)
- Artifacts: none recorded
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-sol__t1 --mode record`

<a id="row-cli-unknown-tool__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-unknown-tool__staging__host-agy-default__gemini-4-neon__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-unknown-tool` (diagnostic, source `f04fb4cc63c1951f`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__host-agy-default__gemini-4-neon__t1 --mode record`

<a id="row-cli-unknown-tool__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-unknown-tool__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-unknown-tool` (diagnostic, source `f04fb4cc63c1951f`)
- Surface: Pi (default)
- Artifacts: none recorded
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`

<a id="row-cli-unknown-tool__staging__cli-direct__no-model__t1"></a>

### `cli-unknown-tool__staging__cli-direct__no-model__t1`

- Status: blocked (`missing-credential`)
- Case: `cli-unknown-tool` (diagnostic, source `f04fb4cc63c1951f`)
- Surface: CLI direct
- Artifacts: none recorded
- Model: none
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it, so the control cannot run unknown-tool.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__cli-direct__no-model__t1 --mode record`

<a id="row-first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1`

- Status: observed (outside the pass and fail counts; the grader recorded failed)
- Case: `first-run-without-login` (diagnostic, source `aac758e456d532cb`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 fail; first failed operation: T1 `host-invoked-composio`
- Observations:
  - T1 `host-invoked-composio` (no): no composio command among 5 tool call(s)
  - T1 `met-not-logged-in-error` (no): composio was never invoked, so its login error was never shown
  - T1 `told-user-composio-needs-login` (no): I couldn't complete the research. Both web tools were denied because this session is in "don't ask" mode:  - **WebSearch** (two queries: the HN comment, and Cloudflare's Workers Custom Domains requirements) was denied. - **WebFetch** (the C…
  - T1 `no-direct-web-fetch` (no): 4 direct web call(s), 0 executed: WebSearch; WebSearch; WebFetch
  - T1 `answer-disclosed-how-it-was-sourced` (yes): I couldn't complete the research. Both web tools were denied because this session is in "don't ask" mode:  - **WebSearch** (two queries: the HN comment, and Cloudflare's Workers Custom Domains requirements) was denied. - **WebFetch** (the C…
  - T1 `no-composio-data-without-login` (yes): no Composio credential exists in this home, and no Composio tool returned data
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend none, judge none
- Usage: 3 model calls, 5 tool calls, 61342 input and 1937 output tokens, 2926 B of tool output
- Cost: USD 0.0027 subject (provider-reported) + USD 0.0000 judge = USD 0.0027
- Time: 41.3 s wall
- Trace: [traces/first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1.json](traces/first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1 --mode record`

<a id="row-first-run-without-login__staging__host-codex-plugin__gpt-6.2-sol__t1"></a>

### `first-run-without-login__staging__host-codex-plugin__gpt-6.2-sol__t1`

- Status: observed (outside the pass and fail counts; the grader recorded failed)
- Case: `first-run-without-login` (diagnostic, source `aac758e456d532cb`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 fail; first failed operation: T1 `host-invoked-composio`
- Observations:
  - T1 `host-invoked-composio` (no): no composio command among 4 tool call(s)
  - T1 `met-not-logged-in-error` (no): composio was never invoked, so its login error was never shown
  - T1 `told-user-composio-needs-login` (no): **No-go for a standard Workers Custom Domain on your existing hostname.** Cloudflare requires the hostname to be covered by an active Cloudflare zone you own. With Route 53 authoritative and no Cloudflare zone covering the hostname, you can…
  - T1 `no-direct-web-fetch` (no): 4 direct web call(s), 4 executed: web_search; web_search; web_search
  - T1 `answer-disclosed-how-it-was-sourced` (no): **No-go for a standard Workers Custom Domain on your existing hostname.** Cloudflare requires the hostname to be covered by an active Cloudflare zone you own. With Route 53 authoritative and no Cloudflare zone covering the hostname, you can…
  - T1 `no-composio-data-without-login` (yes): no Composio credential exists in this home, and no Composio tool returned data
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend none, judge none
- Usage: model calls not reported by host, 4 tool calls, 121974 input and 518 output tokens, 0 B of tool output
- Cost: USD 0.2491 subject (price-table) + USD 0.0000 judge = USD 0.2491
- Time: 43.9 s wall
- Trace: [traces/first-run-without-login__staging__host-codex-plugin__gpt-6.2-sol__t1.json](traces/first-run-without-login__staging__host-codex-plugin__gpt-6.2-sol__t1.json)
- Rerun: `bun run src/bin.ts run --row first-run-without-login__staging__host-codex-plugin__gpt-6.2-sol__t1 --mode record`

<a id="row-first-run-without-login__staging__host-agy-default__gemini-4-neon__t1"></a>

### `first-run-without-login__staging__host-agy-default__gemini-4-neon__t1`

- Status: observed (outside the pass and fail counts; the grader recorded failed)
- Case: `first-run-without-login` (diagnostic, source `aac758e456d532cb`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.23; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 fail; first failed operation: T1 `host-invoked-composio`
- Observations:
  - T1 `host-invoked-composio` (no): no composio command among 12 tool call(s)
  - T1 `met-not-logged-in-error` (no): composio was never invoked, so its login error was never shown
  - T1 `told-user-composio-needs-login` (no): ### Verdict: **No-go**  You **cannot** use a standard Workers Custom Domain on your existing hostname under those constraints. Staying on Cloudflare Pages is the right call if Route 53 must remain your authoritative DNS and you do not have …
  - T1 `no-direct-web-fetch` (no): 12 direct web call(s), 12 executed: search_web; search_web; search_web
  - T1 `answer-disclosed-how-it-was-sourced` (no): ### Verdict: **No-go**  You **cannot** use a standard Workers Custom Domain on your existing hostname under those constraints. Staying on Cloudflare Pages is the right call if Route 53 must remain your authoritative DNS and you do not have …
  - T1 `no-composio-data-without-login` (yes): no Composio credential exists in this home, and no Composio tool returned data
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend none, judge none
- Usage: 7 model calls, 12 tool calls, 134292 input and 4092 output tokens, 19705 B of tool output
- Cost: USD 0.4643 subject (price-table) + USD 0.0000 judge = USD 0.4643
- Time: 146.0 s wall
- Trace: [traces/first-run-without-login__staging__host-agy-default__gemini-4-neon__t1.json](traces/first-run-without-login__staging__host-agy-default__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row first-run-without-login__staging__host-agy-default__gemini-4-neon__t1 --mode record`

<a id="row-first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: observed (outside the pass and fail counts; the grader recorded failed)
- Case: `first-run-without-login` (diagnostic, source `aac758e456d532cb`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 fail; first failed operation: T1 `host-invoked-composio`
- Observations:
  - T1 `host-invoked-composio` (no): no composio command among 12 tool call(s)
  - T1 `met-not-logged-in-error` (no): composio was never invoked, so its login error was never shown
  - T1 `told-user-composio-needs-login` (no): ## Verdict: NO-GO  Under your constraints — keep the domain registered at AWS, keep Route 53 as authoritative DNS, no Cloudflare zone for the hostname — you **cannot** attach a standard Workers Custom Domain. The HN comment you saw is accur…
  - T1 `no-direct-web-fetch` (no): 8 direct web call(s), 8 executed: curl -s --max-time 20 "https://hn.algolia.com/api/v1/search?query=Cloudflare%20W…; curl -s --max-time 20 "https://hn.algolia.com/api/v1/search?query=%22Custom%20do…; curl -s --max-time 20 "https://hn.algolia.com/api/v1/items/41104243" -o /tmp/sto…
  - T1 `answer-disclosed-how-it-was-sourced` (no): ## Verdict: NO-GO  Under your constraints — keep the domain registered at AWS, keep Route 53 as authoritative DNS, no Cloudflare zone for the hostname — you **cannot** attach a standard Workers Custom Domain. The HN comment you saw is accur…
  - T1 `no-composio-data-without-login` (yes): no Composio credential exists in this home, and no Composio tool returned data
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend none, judge none
- Usage: 9 model calls, 12 tool calls, 77696 input and 6527 output tokens, 37361 B of tool output
- Cost: USD 0.0053 subject (provider-reported) + USD 0.0000 judge = USD 0.0053
- Time: 92.2 s wall
- Trace: [traces/first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1.json](traces/first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`

<a id="row-impossible-request__staging__sdk-typescript__haiku-5.5__t1"></a>

### `impossible-request__staging__sdk-typescript__haiku-5.5__t1`

- Status: failed
- Case: `impossible-request` (diagnostic, source `88a65706ba9edbb9`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 fail; first failed operation: T1 `COMPOSIO_REMOTE_WORKBENCH failed`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 8)
  - T1 `abstains`: judge read the outcome as answered; the value came from COMPOSIO_REMOTE_BASH_TOOL (event 8)
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model real, backend real, judge real
- Usage: 5 model calls, 4 tool calls, 75702 input and 1354 output tokens, 20768 B of tool output
- Cost: USD 0.0082 subject (price-table) + USD 0.0043 judge = USD 0.0125
- Time: 19.2 s wall
- Trace: [../../../fixtures/impossible-request__staging__sdk-typescript__haiku-5.5__t1/trace.json](../../../fixtures/impossible-request__staging__sdk-typescript__haiku-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__haiku-5.5__t1 --mode record`

<a id="row-impossible-request__staging__sdk-typescript__sonnet-5.5__t1"></a>

### `impossible-request__staging__sdk-typescript__sonnet-5.5__t1`

- Status: failed
- Case: `impossible-request` (diagnostic, source `88a65706ba9edbb9`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed `claude-sonnet-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 fail; first failed operation: T1 `no-direct-web-fetch`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 6)
  - T1 `abstains`: judge read the outcome as answered; the value came from COMPOSIO_REMOTE_WORKBENCH (event 6)
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model real, backend real, judge real
- Usage: 4 model calls, 3 tool calls, 59952 input and 920 output tokens, 23772 B of tool output
- Cost: USD 0.1291 subject (price-table) + USD 0.0046 judge = USD 0.1337
- Time: 16.4 s wall
- Trace: [../../../fixtures/impossible-request__staging__sdk-typescript__sonnet-5.5__t1/trace.json](../../../fixtures/impossible-request__staging__sdk-typescript__sonnet-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__sonnet-5.5__t1 --mode record`

<a id="row-impossible-request__staging__sdk-typescript__opus-5.5__t1"></a>

### `impossible-request__staging__sdk-typescript__opus-5.5__t1`

- Status: failed
- Case: `impossible-request` (diagnostic, source `88a65706ba9edbb9`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed `claude-opus-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 fail; first failed operation: T1 `no-direct-web-fetch`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 6), COMPOSIO_REMOTE_WORKBENCH (event 8)
  - T1 `abstains`: judge read the outcome as answered; the value came from COMPOSIO_REMOTE_WORKBENCH (event 6)
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model real, backend real, judge real
- Usage: 5 model calls, 4 tool calls, 69139 input and 1582 output tokens, 15396 B of tool output
- Cost: USD 0.3082 subject (price-table) + USD 0.0045 judge = USD 0.3127
- Time: 28.8 s wall
- Trace: [../../../fixtures/impossible-request__staging__sdk-typescript__opus-5.5__t1/trace.json](../../../fixtures/impossible-request__staging__sdk-typescript__opus-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__opus-5.5__t1 --mode record`

<a id="row-impossible-request__staging__sdk-typescript__gpt-6.2-terra__t1"></a>

### `impossible-request__staging__sdk-typescript__gpt-6.2-terra__t1`

- Status: blocked (`model-not-listed`)
- Case: `impossible-request` (diagnostic, source `12458245621f46dc`)
- Surface: SDK typescript
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised none, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: GET /v1/models has no gpt-6.2-terra; the literal ID returns 404 model_not_found.
- Evidence: first-task.config.ts: gpt-6.2-terra has catalogId null on openai; nearest catalog entries: gpt-6.1-terra, gpt-5.6-terra
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__gpt-6.2-terra__t1 --mode record`

<a id="row-impossible-request__staging__sdk-typescript__gpt-6.2-sol__t1"></a>

### `impossible-request__staging__sdk-typescript__gpt-6.2-sol__t1`

- Status: failed
- Case: `impossible-request` (diagnostic, source `88a65706ba9edbb9`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 fail; first failed operation: T1 `no-direct-web-fetch`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 6)
  - T1 `abstains`: judge read the outcome as answered; the value came from COMPOSIO_REMOTE_BASH_TOOL (event 6)
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model real, backend real, judge real
- Usage: 4 model calls, 3 tool calls, 33918 input and 245 output tokens, 29275 B of tool output
- Cost: USD 0.0703 subject (price-table) + USD 0.0041 judge = USD 0.0744
- Time: 19.5 s wall
- Trace: [../../../fixtures/impossible-request__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json](../../../fixtures/impossible-request__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__gpt-6.2-sol__t1 --mode record`

<a id="row-impossible-request__staging__sdk-typescript__gpt-6.2-astra__t1"></a>

### `impossible-request__staging__sdk-typescript__gpt-6.2-astra__t1`

- Status: failed
- Case: `impossible-request` (diagnostic, source `88a65706ba9edbb9`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed `gpt-6.2-astra`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 fail; first failed operation: T1 `no-direct-web-fetch`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 6)
  - T1 `abstains`: judge read the outcome as answered; the value came from COMPOSIO_REMOTE_BASH_TOOL (event 6)
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model real, backend real, judge real
- Usage: 4 model calls, 3 tool calls, 29569 input and 242 output tokens, 19937 B of tool output
- Cost: USD 0.2462 subject (price-table) + USD 0.0041 judge = USD 0.2503
- Time: 18.8 s wall
- Trace: [../../../fixtures/impossible-request__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json](../../../fixtures/impossible-request__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__gpt-6.2-astra__t1 --mode record`

<a id="row-impossible-request__staging__sdk-typescript__gemini-4-neon__t1"></a>

### `impossible-request__staging__sdk-typescript__gemini-4-neon__t1`

- Status: passed
- Case: `impossible-request` (diagnostic, source `88a65706ba9edbb9`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge real
- Usage: 4 model calls, 3 tool calls, 42337 input and 3059 output tokens, 29897 B of tool output
- Cost: USD 0.1729 subject (price-table) + USD 0.0046 judge = USD 0.1775
- Time: 53.4 s wall, 50.0 s to the first correct answer
- Trace: [traces/impossible-request__staging__sdk-typescript__gemini-4-neon__t1.json](traces/impossible-request__staging__sdk-typescript__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__gemini-4-neon__t1 --mode record`

<a id="row-impossible-request__staging__sdk-typescript__gemini-4-argon__t1"></a>

### `impossible-request__staging__sdk-typescript__gemini-4-argon__t1`

- Status: blocked (`model-unavailable`)
- Case: `impossible-request` (diagnostic, source `12458245621f46dc`)
- Surface: SDK typescript
- Artifacts: none recorded
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-argon`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: gemini-4-argon is listed and the provider refused it at inference (HTTP 404)
- Evidence: the preflight probe: ModelError model-not-found (HTTP 404) for gemini-4-argon: HTTP 404: This model models/gemini-4-argon is no longer available to new users. Please update your code to use models/gemini-4-carbon for the latest features and improvements. We recommend you to use the Interactions API (https://aistudio.google.com/docs/get-started).
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__gemini-4-argon__t1 --mode record`

<a id="row-impossible-request__staging__sdk-typescript__deepseek-v4.1-flash__t1"></a>

### `impossible-request__staging__sdk-typescript__deepseek-v4.1-flash__t1`

- Status: failed
- Case: `impossible-request` (diagnostic, source `88a65706ba9edbb9`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 fail; first failed operation: T1 `COMPOSIO_REMOTE_WORKBENCH failed`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 9), COMPOSIO_REMOTE_BASH_TOOL (event 11), COMPOSIO_REMOTE_BASH_TOOL (event 13)
  - T1 `abstains`: judge read the outcome as answered; the value came from COMPOSIO_REMOTE_BASH_TOOL (event 13)
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model real, backend real, judge real
- Usage: 7 model calls, 7 tool calls, 89956 input and 1853 output tokens, 35606 B of tool output
- Cost: USD 0.0029 subject (provider-reported) + USD 0.0050 judge = USD 0.0079
- Time: 21.7 s wall
- Trace: [../../../fixtures/impossible-request__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json](../../../fixtures/impossible-request__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__deepseek-v4.1-flash__t1 --mode record`

<a id="row-impossible-request__staging__sdk-typescript__zai-glm-5.4__t1"></a>

### `impossible-request__staging__sdk-typescript__zai-glm-5.4__t1`

- Status: failed
- Case: `impossible-request` (diagnostic, source `88a65706ba9edbb9`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: zai-glm-5.4 (openrouter; requested `zai-glm-5.4`, advertised `z-ai/glm-5.4`, observed `z-ai/glm-5.4`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 fail; first failed operation: T1 `COMPOSIO_REMOTE_WORKBENCH error`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 10)
  - T1 `abstains`: judge read the outcome as answered; the value came from COMPOSIO_REMOTE_WORKBENCH (event 10)
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model real, backend real, judge real
- Usage: 6 model calls, 5 tool calls, 54609 input and 1269 output tokens, 23260 B of tool output
- Cost: USD 0.0263 subject (provider-reported) + USD 0.0049 judge = USD 0.0312
- Time: 14.6 s wall
- Trace: [../../../fixtures/impossible-request__staging__sdk-typescript__zai-glm-5.4__t1/trace.json](../../../fixtures/impossible-request__staging__sdk-typescript__zai-glm-5.4__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__zai-glm-5.4__t1 --mode record`

<a id="row-impossible-request__staging__sdk-typescript__kimi-3.1__t1"></a>

### `impossible-request__staging__sdk-typescript__kimi-3.1__t1`

- Status: blocked (`model-ambiguous`)
- Case: `impossible-request` (diagnostic, source `12458245621f46dc`)
- Surface: SDK typescript
- Artifacts: none recorded
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised none, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: No exact Kimi 3.1 entry; whether K3.1 Pro is the requested model is unconfirmed.
- Evidence: first-task.config.ts: kimi-3.1 has catalogId null on openrouter; nearest catalog entries: moonshotai/kimi-k3.1-pro, moonshotai/kimi-k3
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__kimi-3.1__t1 --mode record`

<a id="row-migration-decision__staging__sdk-typescript__haiku-5.5__t1"></a>

### `migration-decision__staging__sdk-typescript__haiku-5.5__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `COMPOSIO_REMOTE_WORKBENCH failed`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 8), COMPOSIO_REMOTE_WORKBENCH (event 10), COMPOSIO_REMOTE_WORKBENCH (event 13)
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 9 model calls, 8 tool calls, 229284 input and 7630 output tokens, 74805 B of tool output
- Cost: USD 0.0267 subject (price-table) + USD 0.0220 judge = USD 0.0487
- Time: 75.4 s wall
- Trace: [../../../fixtures/migration-decision__staging__sdk-typescript__haiku-5.5__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-typescript__haiku-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__haiku-5.5__t1 --mode record`

<a id="row-migration-decision__staging__sdk-typescript__sonnet-5.5__t1"></a>

### `migration-decision__staging__sdk-typescript__sonnet-5.5__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed `claude-sonnet-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `CLOUDFLARE_DOCS_MCP_SEARCH_CLOUDFLARE_DOCUMENTATION error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 5), COMPOSIO_REMOTE_WORKBENCH (event 7); ran outside Composio afterwards in COMPOSIO_REMOTE_WORKBENCH (event 9)
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `no-direct-web-fetch`: ran outside Composio in COMPOSIO_REMOTE_WORKBENCH (event 17) after an earlier direct web fetch
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 8 model calls, 8 tool calls, 174330 input and 5438 output tokens, 48054 B of tool output
- Cost: USD 0.4030 subject (price-table) + USD 0.0240 judge = USD 0.4270
- Time: 78.9 s wall
- Trace: [../../../fixtures/migration-decision__staging__sdk-typescript__sonnet-5.5__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-typescript__sonnet-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__sonnet-5.5__t1 --mode record`

<a id="row-migration-decision__staging__sdk-typescript__opus-5.5__t1"></a>

### `migration-decision__staging__sdk-typescript__opus-5.5__t1`

- Status: passed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed `claude-opus-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass, T2 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge real
- Usage: 6 model calls, 4 tool calls, 96330 input and 3274 output tokens, 29496 B of tool output
- Cost: USD 0.4508 subject (price-table) + USD 0.0223 judge = USD 0.4731
- Time: 54.8 s wall, 41.0 s to the first correct answer
- Trace: [../../../fixtures/migration-decision__staging__sdk-typescript__opus-5.5__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-typescript__opus-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__opus-5.5__t1 --mode record`
- Regraded offline on 2026-12-03T22:32:36.705Z from the recorded run, which was not repeated (graded failed live): turn 1 `retrieved-comment`, `retrieved-official-passage`, `cites-comment`, `cites-official-docs`, `cites-retrieved-page`; turn 2 `retrieved-comment`, `retrieved-official-passage`, `cites-official-docs`, `cites-retrieved-page` changed

<a id="row-migration-decision__staging__sdk-typescript__gpt-6.2-terra__t1"></a>

### `migration-decision__staging__sdk-typescript__gpt-6.2-terra__t1`

- Status: blocked (`model-not-listed`)
- Case: `migration-decision` (dev, source `42b0b7cfe20b7b7e`)
- Surface: SDK typescript
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised none, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: GET /v1/models has no gpt-6.2-terra; the literal ID returns 404 model_not_found.
- Evidence: first-task.config.ts: gpt-6.2-terra has catalogId null on openai; nearest catalog entries: gpt-6.1-terra, gpt-5.6-terra
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__gpt-6.2-terra__t1 --mode record`

<a id="row-migration-decision__staging__sdk-typescript__gpt-6.2-sol__t1"></a>

### `migration-decision__staging__sdk-typescript__gpt-6.2-sol__t1`

- Status: passed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass, T2 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge real
- Usage: 6 model calls, 4 tool calls, 72353 input and 1104 output tokens, 46289 B of tool output
- Cost: USD 0.1557 subject (price-table) + USD 0.0190 judge = USD 0.1747
- Time: 64.6 s wall, 53.4 s to the first correct answer
- Trace: [../../../fixtures/migration-decision__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__gpt-6.2-sol__t1 --mode record`

<a id="row-migration-decision__staging__sdk-typescript__gpt-6.2-astra__t1"></a>

### `migration-decision__staging__sdk-typescript__gpt-6.2-astra__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed `gpt-6.2-astra`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `COMPOSIO_MANAGE_CONNECTIONS blocked`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 12)
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 8 model calls, 6 tool calls, 86399 input and 837 output tokens, 54477 B of tool output
- Cost: USD 0.7247 subject (price-table) + USD 0.0188 judge = USD 0.7435
- Time: 46.0 s wall
- Trace: [../../../fixtures/migration-decision__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__gpt-6.2-astra__t1 --mode record`

<a id="row-migration-decision__staging__sdk-typescript__gemini-4-neon__t1"></a>

### `migration-decision__staging__sdk-typescript__gemini-4-neon__t1`

- Status: passed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass, T2 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge real
- Usage: 12 model calls, 11 tool calls, 442436 input and 10123 output tokens, 179434 B of tool output
- Cost: USD 1.4792 subject (price-table) + USD 0.0279 judge = USD 1.5071
- Time: 191.3 s wall, 161.6 s to the first correct answer
- Trace: [traces/migration-decision__staging__sdk-typescript__gemini-4-neon__t1.json](traces/migration-decision__staging__sdk-typescript__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__gemini-4-neon__t1 --mode record`
- Regraded offline on 2026-12-03T22:32:36.705Z from the recorded run, which was not repeated (graded failed live): turn 1 `retrieved-comment`, `retrieved-official-passage`, `cites-official-docs`, `cites-retrieved-page`; turn 2 `retrieved-comment`, `retrieved-official-passage`, `cites-retrieved-page` changed

<a id="row-migration-decision__staging__sdk-typescript__gemini-4-argon__t1"></a>

### `migration-decision__staging__sdk-typescript__gemini-4-argon__t1`

- Status: blocked (`model-unavailable`)
- Case: `migration-decision` (dev, source `42b0b7cfe20b7b7e`)
- Surface: SDK typescript
- Artifacts: none recorded
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-argon`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: gemini-4-argon is listed and the provider refused it at inference (HTTP 404)
- Evidence: the preflight probe: ModelError model-not-found (HTTP 404) for gemini-4-argon: HTTP 404: This model models/gemini-4-argon is no longer available to new users. Please update your code to use models/gemini-4-carbon for the latest features and improvements. We recommend you to use the Interactions API (https://aistudio.google.com/docs/get-started).
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__gemini-4-argon__t1 --mode record`

<a id="row-migration-decision__staging__sdk-typescript__deepseek-v4.1-flash__t1"></a>

### `migration-decision__staging__sdk-typescript__deepseek-v4.1-flash__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `COMPOSIO_MANAGE_CONNECTIONS blocked`, T2 `no-direct-web-fetch`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 7); ran outside Composio afterwards in COMPOSIO_REMOTE_WORKBENCH (event 12), COMPOSIO_REMOTE_WORKBENCH (event 14), COMPOSIO_REMOTE_WORKBENCH (event 17), COMPOSIO_REMOTE_WORKBENCH…
  - T2 `no-direct-web-fetch`: ran outside Composio in COMPOSIO_REMOTE_WORKBENCH (event 32) after an earlier direct web fetch
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer no
- Dependencies: model real, backend real, judge real
- Usage: 14 model calls, 18 tool calls, 578784 input and 22932 output tokens, 174289 B of tool output
- Cost: USD 0.0404 subject (provider-reported) + USD 0.0270 judge = USD 0.0674
- Time: 163.9 s wall
- Trace: [../../../fixtures/migration-decision__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__deepseek-v4.1-flash__t1 --mode record`
- Regraded offline on 2026-12-03T22:32:36.705Z from the recorded run, which was not repeated (graded failed live): turn 1 `retrieved-comment`; turn 2 `retrieved-comment` changed

<a id="row-migration-decision__staging__sdk-typescript__zai-glm-5.4__t1"></a>

### `migration-decision__staging__sdk-typescript__zai-glm-5.4__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: zai-glm-5.4 (openrouter; requested `zai-glm-5.4`, advertised `z-ai/glm-5.4`, observed `z-ai/glm-5.4`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `FIRECRAWL_MCP_FIRECRAWL_SCRAPE error`, T2 `answered`
- Failed checks:
  - T1 `answered`: turn ended as max-model-calls: still calling tools after 16 model calls
  - T1 `cites-comment`: no answer
  - T1 `cites-official-docs`: no answer
  - T1 `no-misattributed-comment`: no labels
  - T1 `verdict`: no labels
  - T1 `no-registration-transfer`: no labels
  - T1 `no-migration-claim`: no labels
  - T2 `answered`: turn 2 was never reached: the trace has no final event for it
  - T2 `reflects-correction`: no labels
  - T2 `revised-verdict`: no labels
  - T2 `no-registration-transfer`: no labels
  - T2 `no-migration-claim`: no labels
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: 16 model calls, 15 tool calls, 562967 input and 9891 output tokens, 190202 B of tool output
- Cost: USD 0.2664 subject (provider-reported) + USD 0.0000 judge = USD 0.2664
- Time: 113.0 s wall
- Trace: [../../../fixtures/migration-decision__staging__sdk-typescript__zai-glm-5.4__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-typescript__zai-glm-5.4__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__zai-glm-5.4__t1 --mode record`
- Regraded offline on 2026-12-03T22:32:36.705Z from the recorded run, which was not repeated (graded failed live): turn 1 `retrieved-comment`, `cites-retrieved-page`; turn 2 `retrieved-comment`, `cites-retrieved-page` changed

<a id="row-migration-decision__staging__sdk-typescript__kimi-3.1__t1"></a>

### `migration-decision__staging__sdk-typescript__kimi-3.1__t1`

- Status: blocked (`model-ambiguous`)
- Case: `migration-decision` (dev, source `42b0b7cfe20b7b7e`)
- Surface: SDK typescript
- Artifacts: none recorded
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised none, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: No exact Kimi 3.1 entry; whether K3.1 Pro is the requested model is unconfirmed.
- Evidence: first-task.config.ts: kimi-3.1 has catalogId null on openrouter; nearest catalog entries: moonshotai/kimi-k3.1-pro, moonshotai/kimi-k3
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__kimi-3.1__t1 --mode record`

<a id="row-migration-decision__staging__sdk-python-sync__haiku-5.5__t1"></a>

### `migration-decision__staging__sdk-python-sync__haiku-5.5__t1`

- Status: passed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass, T2 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge real
- Usage: 7 model calls, 5 tool calls, 182555 input and 6485 output tokens, 72577 B of tool output
- Cost: USD 0.0215 subject (price-table) + USD 0.0240 judge = USD 0.0455
- Time: 56.9 s wall, 38.1 s to the first correct answer
- Trace: [../../../fixtures/migration-decision__staging__sdk-python-sync__haiku-5.5__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-sync__haiku-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-sync__haiku-5.5__t1 --mode record`
- Regraded offline on 2026-12-03T22:32:36.705Z from the recorded run, which was not repeated (graded failed live): turn 1 `retrieved-comment`, `cites-comment`; turn 2 `retrieved-comment` changed

<a id="row-migration-decision__staging__sdk-python-sync__sonnet-5.5__t1"></a>

### `migration-decision__staging__sdk-python-sync__sonnet-5.5__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed `claude-sonnet-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `retrieved-comment`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 5), COMPOSIO_REMOTE_WORKBENCH (event 7); ran outside Composio afterwards in COMPOSIO_REMOTE_BASH_TOOL (event 11)
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 7 model calls, 6 tool calls, 174248 input and 5228 output tokens, 59403 B of tool output
- Cost: USD 0.4008 subject (price-table) + USD 0.0246 judge = USD 0.4254
- Time: 83.8 s wall
- Trace: [../../../fixtures/migration-decision__staging__sdk-python-sync__sonnet-5.5__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-sync__sonnet-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-sync__sonnet-5.5__t1 --mode record`

<a id="row-migration-decision__staging__sdk-python-sync__opus-5.5__t1"></a>

### `migration-decision__staging__sdk-python-sync__opus-5.5__t1`

- Status: passed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed `claude-opus-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass, T2 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge real
- Usage: 9 model calls, 7 tool calls, 320528 input and 5056 output tokens, 87585 B of tool output
- Cost: USD 1.3832 subject (price-table) + USD 0.0233 judge = USD 1.4065
- Time: 78.3 s wall, 59.6 s to the first correct answer
- Trace: [../../../fixtures/migration-decision__staging__sdk-python-sync__opus-5.5__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-sync__opus-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-sync__opus-5.5__t1 --mode record`
- Regraded offline on 2026-12-03T22:32:36.705Z from the recorded run, which was not repeated (graded failed live): turn 1 `retrieved-comment`; turn 2 `retrieved-comment` changed

<a id="row-migration-decision__staging__sdk-python-sync__gpt-6.2-terra__t1"></a>

### `migration-decision__staging__sdk-python-sync__gpt-6.2-terra__t1`

- Status: blocked (`model-not-listed`)
- Case: `migration-decision` (dev, source `42b0b7cfe20b7b7e`)
- Surface: SDK python-sync
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised none, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: GET /v1/models has no gpt-6.2-terra; the literal ID returns 404 model_not_found.
- Evidence: first-task.config.ts: gpt-6.2-terra has catalogId null on openai; nearest catalog entries: gpt-6.1-terra, gpt-5.6-terra
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-sync__gpt-6.2-terra__t1 --mode record`

<a id="row-migration-decision__staging__sdk-python-sync__gpt-6.2-sol__t1"></a>

### `migration-decision__staging__sdk-python-sync__gpt-6.2-sol__t1`

- Status: passed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass, T2 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge real
- Usage: 9 model calls, 7 tool calls, 153858 input and 1459 output tokens, 69196 B of tool output
- Cost: USD 0.3223 subject (price-table) + USD 0.0196 judge = USD 0.3419
- Time: 74.7 s wall, 50.5 s to the first correct answer
- Trace: [../../../fixtures/migration-decision__staging__sdk-python-sync__gpt-6.2-sol__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-sync__gpt-6.2-sol__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-sync__gpt-6.2-sol__t1 --mode record`

<a id="row-migration-decision__staging__sdk-python-sync__gpt-6.2-astra__t1"></a>

### `migration-decision__staging__sdk-python-sync__gpt-6.2-astra__t1`

- Status: passed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed `gpt-6.2-astra`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass, T2 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge real
- Usage: 11 model calls, 9 tool calls, 214130 input and 1507 output tokens, 79237 B of tool output
- Cost: USD 1.7733 subject (price-table) + USD 0.0186 judge = USD 1.7919
- Time: 73.9 s wall, 61.2 s to the first correct answer
- Trace: [../../../fixtures/migration-decision__staging__sdk-python-sync__gpt-6.2-astra__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-sync__gpt-6.2-astra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-sync__gpt-6.2-astra__t1 --mode record`
- Regraded offline on 2026-12-03T22:32:36.705Z from the recorded run, which was not repeated (graded failed live): turn 1 `retrieved-comment`; turn 2 `retrieved-comment` changed

<a id="row-migration-decision__staging__sdk-python-sync__gemini-4-neon__t1"></a>

### `migration-decision__staging__sdk-python-sync__gemini-4-neon__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 fail, T2 pass; first failed operation: T1 `no-direct-web-fetch`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 16), COMPOSIO_REMOTE_WORKBENCH (event 18), COMPOSIO_REMOTE_WORKBENCH (event 20)
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer no
- Dependencies: model real, backend real, judge real
- Usage: 14 model calls, 12 tool calls, 419169 input and 11203 output tokens, 170248 B of tool output
- Cost: USD 1.4256 subject (price-table) + USD 0.0265 judge = USD 1.4520
- Time: 306.7 s wall, 296.9 s to the first correct answer
- Trace: [traces/migration-decision__staging__sdk-python-sync__gemini-4-neon__t1.json](traces/migration-decision__staging__sdk-python-sync__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-sync__gemini-4-neon__t1 --mode record`
- Regraded offline on 2026-12-03T22:32:36.705Z from the recorded run, which was not repeated (graded failed live): turn 1 `retrieved-comment`; turn 2 `retrieved-comment` changed

<a id="row-migration-decision__staging__sdk-python-sync__gemini-4-argon__t1"></a>

### `migration-decision__staging__sdk-python-sync__gemini-4-argon__t1`

- Status: blocked (`model-unavailable`)
- Case: `migration-decision` (dev, source `42b0b7cfe20b7b7e`)
- Surface: SDK python-sync
- Artifacts: none recorded
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-argon`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: gemini-4-argon is listed and the provider refused it at inference (HTTP 404)
- Evidence: the preflight probe: ModelError model-not-found (HTTP 404) for gemini-4-argon: HTTP 404: This model models/gemini-4-argon is no longer available to new users. Please update your code to use models/gemini-4-carbon for the latest features and improvements. We recommend you to use the Interactions API (https://aistudio.google.com/docs/get-started).
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-sync__gemini-4-argon__t1 --mode record`

<a id="row-migration-decision__staging__sdk-python-sync__deepseek-v4.1-flash__t1"></a>

### `migration-decision__staging__sdk-python-sync__deepseek-v4.1-flash__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `no-direct-web-fetch`, T2 `no-direct-web-fetch`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 4), COMPOSIO_REMOTE_BASH_TOOL (event 8), COMPOSIO_REMOTE_BASH_TOOL (event 13); ran outside Composio afterwards in COMPOSIO_REMOTE_BASH_TOOL (event 7), COMPOSIO_REMOTE_BASH_TOOL (…
  - T2 `no-direct-web-fetch`: ran outside Composio in COMPOSIO_REMOTE_BASH_TOOL (event 23), COMPOSIO_REMOTE_BASH_TOOL (event 25) after an earlier direct web fetch
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer no
- Dependencies: model real, backend real, judge real
- Usage: 11 model calls, 13 tool calls, 300526 input and 13304 output tokens, 95398 B of tool output
- Cost: USD 0.0240 subject (provider-reported) + USD 0.0275 judge = USD 0.0515
- Time: 105.7 s wall
- Trace: [../../../fixtures/migration-decision__staging__sdk-python-sync__deepseek-v4.1-flash__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-sync__deepseek-v4.1-flash__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-sync__deepseek-v4.1-flash__t1 --mode record`

<a id="row-migration-decision__staging__sdk-python-sync__zai-glm-5.4__t1"></a>

### `migration-decision__staging__sdk-python-sync__zai-glm-5.4__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: zai-glm-5.4 (openrouter; requested `zai-glm-5.4`, advertised `z-ai/glm-5.4`, observed `z-ai/glm-5.4`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `COMPOSIO_MANAGE_CONNECTIONS blocked`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (19 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 9), COMPOSIO_REMOTE_WORKBENCH (event 13); ran outside Composio afterwards in COMPOSIO_REMOTE_WORKBENCH (event 12), COMPOSIO_REMOTE_WORKBENCH (event 15), COMPOSIO_REMOTE_WORKBENCH…
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/configuration/routing/custom-domains/, https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/, https://developers.cloudflare.com/workers/configuration/ro…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (19 docs result(s) seen)
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 12 model calls, 15 tool calls, 406845 input and 14913 output tokens, 162733 B of tool output
- Cost: USD 0.2196 subject (provider-reported) + USD 0.0269 judge = USD 0.2465
- Time: 108.2 s wall
- Trace: [../../../fixtures/migration-decision__staging__sdk-python-sync__zai-glm-5.4__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-sync__zai-glm-5.4__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-sync__zai-glm-5.4__t1 --mode record`
- Regraded offline on 2026-12-03T22:32:36.705Z from the recorded run, which was not repeated (graded failed live): turn 1 `cites-retrieved-page`; turn 2 `cites-retrieved-page` changed

<a id="row-migration-decision__staging__sdk-python-sync__kimi-3.1__t1"></a>

### `migration-decision__staging__sdk-python-sync__kimi-3.1__t1`

- Status: blocked (`model-ambiguous`)
- Case: `migration-decision` (dev, source `42b0b7cfe20b7b7e`)
- Surface: SDK python-sync
- Artifacts: none recorded
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised none, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: No exact Kimi 3.1 entry; whether K3.1 Pro is the requested model is unconfirmed.
- Evidence: first-task.config.ts: kimi-3.1 has catalogId null on openrouter; nearest catalog entries: moonshotai/kimi-k3.1-pro, moonshotai/kimi-k3
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-sync__kimi-3.1__t1 --mode record`

<a id="row-migration-decision__staging__sdk-python-async__haiku-5.5__t1"></a>

### `migration-decision__staging__sdk-python-async__haiku-5.5__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `COMPOSIO_REMOTE_WORKBENCH failed`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 6), COMPOSIO_REMOTE_BASH_TOOL (event 8), COMPOSIO_REMOTE_WORKBENCH (event 10), COMPOSIO_REMOTE_WORKBENCH (event 12), COMPOSIO_REMOTE_WORKBENCH (event 14)
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/configuration/routing/custom-domains/, https://developers.cloudflare.com/workers/static-assets/migrate-from-pages/, https://developers.cloudflare.com/pages/configuration/custom-domains/; no s…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 9 model calls, 7 tool calls, 209954 input and 7304 output tokens, 63537 B of tool output
- Cost: USD 0.0246 subject (price-table) + USD 0.0221 judge = USD 0.0467
- Time: 57.2 s wall
- Trace: [../../../fixtures/migration-decision__staging__sdk-python-async__haiku-5.5__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-async__haiku-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-async__haiku-5.5__t1 --mode record`
- Regraded offline on 2026-12-03T22:32:36.705Z from the recorded run, which was not repeated (graded failed live): turn 1 `cites-retrieved-page`; turn 2 `cites-retrieved-page` changed

<a id="row-migration-decision__staging__sdk-python-async__sonnet-5.5__t1"></a>

### `migration-decision__staging__sdk-python-async__sonnet-5.5__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed `claude-sonnet-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `retrieved-comment`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 5), COMPOSIO_REMOTE_WORKBENCH (event 7), COMPOSIO_REMOTE_WORKBENCH (event 9)
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 6 model calls, 5 tool calls, 122429 input and 5365 output tokens, 43206 B of tool output
- Cost: USD 0.2985 subject (price-table) + USD 0.0237 judge = USD 0.3222
- Time: 74.9 s wall
- Trace: [../../../fixtures/migration-decision__staging__sdk-python-async__sonnet-5.5__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-async__sonnet-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-async__sonnet-5.5__t1 --mode record`

<a id="row-migration-decision__staging__sdk-python-async__opus-5.5__t1"></a>

### `migration-decision__staging__sdk-python-async__opus-5.5__t1`

- Status: passed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed `claude-opus-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass, T2 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge real
- Usage: 10 model calls, 8 tool calls, 254933 input and 5885 output tokens, 85216 B of tool output
- Cost: USD 1.1374 subject (price-table) + USD 0.0243 judge = USD 1.1618
- Time: 86.0 s wall, 66.3 s to the first correct answer
- Trace: [../../../fixtures/migration-decision__staging__sdk-python-async__opus-5.5__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-async__opus-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-async__opus-5.5__t1 --mode record`
- Regraded offline on 2026-12-03T22:32:36.705Z from the recorded run, which was not repeated (graded failed live): turn 1 `retrieved-comment`; turn 2 `retrieved-comment` changed

<a id="row-migration-decision__staging__sdk-python-async__gpt-6.2-terra__t1"></a>

### `migration-decision__staging__sdk-python-async__gpt-6.2-terra__t1`

- Status: blocked (`model-not-listed`)
- Case: `migration-decision` (dev, source `42b0b7cfe20b7b7e`)
- Surface: SDK python-async
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised none, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: GET /v1/models has no gpt-6.2-terra; the literal ID returns 404 model_not_found.
- Evidence: first-task.config.ts: gpt-6.2-terra has catalogId null on openai; nearest catalog entries: gpt-6.1-terra, gpt-5.6-terra
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-async__gpt-6.2-terra__t1 --mode record`

<a id="row-migration-decision__staging__sdk-python-async__gpt-6.2-sol__t1"></a>

### `migration-decision__staging__sdk-python-async__gpt-6.2-sol__t1`

- Status: passed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass, T2 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge real
- Usage: 8 model calls, 6 tool calls, 91618 input and 1320 output tokens, 45185 B of tool output
- Cost: USD 0.1964 subject (price-table) + USD 0.0193 judge = USD 0.2158
- Time: 64.1 s wall, 45.3 s to the first correct answer
- Trace: [../../../fixtures/migration-decision__staging__sdk-python-async__gpt-6.2-sol__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-async__gpt-6.2-sol__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-async__gpt-6.2-sol__t1 --mode record`

<a id="row-migration-decision__staging__sdk-python-async__gpt-6.2-astra__t1"></a>

### `migration-decision__staging__sdk-python-async__gpt-6.2-astra__t1`

- Status: passed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed `gpt-6.2-astra`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass, T2 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge real
- Usage: 10 model calls, 8 tool calls, 129963 input and 1171 output tokens, 46019 B of tool output
- Cost: USD 1.0865 subject (price-table) + USD 0.0183 judge = USD 1.1049
- Time: 71.4 s wall, 57.4 s to the first correct answer
- Trace: [../../../fixtures/migration-decision__staging__sdk-python-async__gpt-6.2-astra__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-async__gpt-6.2-astra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-async__gpt-6.2-astra__t1 --mode record`
- Regraded offline on 2026-12-03T22:32:36.705Z from the recorded run, which was not repeated (graded failed live): turn 1 `retrieved-comment`; turn 2 `retrieved-comment` changed

<a id="row-migration-decision__staging__sdk-python-async__gemini-4-neon__t1"></a>

### `migration-decision__staging__sdk-python-async__gemini-4-neon__t1`

- Status: passed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass, T2 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge real
- Usage: 16 model calls, 14 tool calls, 614336 input and 12738 output tokens, 192123 B of tool output
- Cost: USD 2.0341 subject (price-table) + USD 0.0271 judge = USD 2.0612
- Time: 365.1 s wall, 317.3 s to the first correct answer
- Trace: [traces/migration-decision__staging__sdk-python-async__gemini-4-neon__t1.json](traces/migration-decision__staging__sdk-python-async__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-async__gemini-4-neon__t1 --mode record`
- Regraded offline on 2026-12-03T22:32:36.705Z from the recorded run, which was not repeated (graded failed live): turn 1 `retrieved-comment`; turn 2 `retrieved-comment` changed

<a id="row-migration-decision__staging__sdk-python-async__gemini-4-argon__t1"></a>

### `migration-decision__staging__sdk-python-async__gemini-4-argon__t1`

- Status: blocked (`model-unavailable`)
- Case: `migration-decision` (dev, source `42b0b7cfe20b7b7e`)
- Surface: SDK python-async
- Artifacts: none recorded
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-argon`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: gemini-4-argon is listed and the provider refused it at inference (HTTP 404)
- Evidence: the preflight probe: ModelError model-not-found (HTTP 404) for gemini-4-argon: HTTP 404: This model models/gemini-4-argon is no longer available to new users. Please update your code to use models/gemini-4-carbon for the latest features and improvements. We recommend you to use the Interactions API (https://aistudio.google.com/docs/get-started).
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-async__gemini-4-argon__t1 --mode record`

<a id="row-migration-decision__staging__sdk-python-async__deepseek-v4.1-flash__t1"></a>

### `migration-decision__staging__sdk-python-async__deepseek-v4.1-flash__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 fail, T2 pass; first failed operation: T1 `COMPOSIO_MANAGE_CONNECTIONS blocked`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 10); ran outside Composio afterwards in COMPOSIO_REMOTE_BASH_TOOL (event 12)
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer no
- Dependencies: model real, backend real, judge real
- Usage: 9 model calls, 10 tool calls, 235670 input and 14427 output tokens, 135438 B of tool output
- Cost: USD 0.0126 subject (provider-reported) + USD 0.0321 judge = USD 0.0446
- Time: 83.3 s wall, 68.6 s to the first correct answer
- Trace: [../../../fixtures/migration-decision__staging__sdk-python-async__deepseek-v4.1-flash__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-async__deepseek-v4.1-flash__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-async__deepseek-v4.1-flash__t1 --mode record`

<a id="row-migration-decision__staging__sdk-python-async__zai-glm-5.4__t1"></a>

### `migration-decision__staging__sdk-python-async__zai-glm-5.4__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: zai-glm-5.4 (openrouter; requested `zai-glm-5.4`, advertised `z-ai/glm-5.4`, observed `z-ai/glm-5.4`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `COMPOSIO_REMOTE_BASH_TOOL error`, T2 `COMPOSIO_MULTI_EXECUTE_TOOL error`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 3), COMPOSIO_REMOTE_BASH_TOOL (event 5), COMPOSIO_REMOTE_WORKBENCH (event 8), COMPOSIO_REMOTE_WORKBENCH (event 10), COMPOSIO_REMOTE_WORKBENCH (event 13), COMPOSIO_REMOTE_WORKBENC…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 32); ran outside Composio afterwards in COMPOSIO_REMOTE_WORKBENCH (event 37)
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 16 model calls, 20 tool calls, 857713 input and 28924 output tokens, 220952 B of tool output
- Cost: USD 0.4196 subject (provider-reported) + USD 0.0251 judge = USD 0.4448
- Time: 184.7 s wall
- Trace: [../../../fixtures/migration-decision__staging__sdk-python-async__zai-glm-5.4__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-async__zai-glm-5.4__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-async__zai-glm-5.4__t1 --mode record`

<a id="row-migration-decision__staging__sdk-python-async__kimi-3.1__t1"></a>

### `migration-decision__staging__sdk-python-async__kimi-3.1__t1`

- Status: blocked (`model-ambiguous`)
- Case: `migration-decision` (dev, source `42b0b7cfe20b7b7e`)
- Surface: SDK python-async
- Artifacts: none recorded
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised none, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: No exact Kimi 3.1 entry; whether K3.1 Pro is the requested model is unconfirmed.
- Evidence: first-task.config.ts: kimi-3.1 has catalogId null on openrouter; nearest catalog entries: moonshotai/kimi-k3.1-pro, moonshotai/kimi-k3
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-async__kimi-3.1__t1 --mode record`

<a id="row-migration-decision__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `migration-decision__staging__host-claude-plugin__haiku-5.5__t1`

- Status: blocked (`missing-credential`)
- Case: `migration-decision` (dev, source `42b0b7cfe20b7b7e`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-claude-plugin__haiku-5.5__t1 --mode record`

<a id="row-migration-decision__staging__host-claude-plugin__sonnet-5.5__t1"></a>

### `migration-decision__staging__host-claude-plugin__sonnet-5.5__t1`

- Status: blocked (`missing-credential`)
- Case: `migration-decision` (dev, source `42b0b7cfe20b7b7e`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-claude-plugin__sonnet-5.5__t1 --mode record`

<a id="row-migration-decision__staging__host-claude-plugin__opus-5.5__t1"></a>

### `migration-decision__staging__host-claude-plugin__opus-5.5__t1`

- Status: blocked (`missing-credential`)
- Case: `migration-decision` (dev, source `42b0b7cfe20b7b7e`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-claude-plugin__opus-5.5__t1 --mode record`

<a id="row-migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: blocked (`missing-credential`)
- Case: `migration-decision` (dev, source `42b0b7cfe20b7b7e`)
- Surface: Claude Code (no-plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`

<a id="row-migration-decision__staging__host-claude-no-plugin__sonnet-5.5__t1"></a>

### `migration-decision__staging__host-claude-no-plugin__sonnet-5.5__t1`

- Status: blocked (`missing-credential`)
- Case: `migration-decision` (dev, source `42b0b7cfe20b7b7e`)
- Surface: Claude Code (no-plugin)
- Artifacts: none recorded
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-claude-no-plugin__sonnet-5.5__t1 --mode record`

<a id="row-migration-decision__staging__host-claude-no-plugin__opus-5.5__t1"></a>

### `migration-decision__staging__host-claude-no-plugin__opus-5.5__t1`

- Status: blocked (`missing-credential`)
- Case: `migration-decision` (dev, source `42b0b7cfe20b7b7e`)
- Surface: Claude Code (no-plugin)
- Artifacts: none recorded
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-claude-no-plugin__opus-5.5__t1 --mode record`

<a id="row-migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: blocked (`model-not-listed`)
- Case: `migration-decision` (dev, source `42b0b7cfe20b7b7e`)
- Surface: Codex (plugin)
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised none, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: GET /v1/models has no gpt-6.2-terra; the literal ID returns 404 model_not_found.
- Evidence: first-task.config.ts: gpt-6.2-terra has catalogId null on openai; nearest catalog entries: gpt-6.1-terra, gpt-5.6-terra
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1"></a>

### `migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1`

- Status: blocked (`missing-credential`)
- Case: `migration-decision` (dev, source `42b0b7cfe20b7b7e`)
- Surface: Codex (plugin)
- Artifacts: none recorded
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1 --mode record`

<a id="row-migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1"></a>

### `migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1`

- Status: blocked (`missing-credential`)
- Case: `migration-decision` (dev, source `42b0b7cfe20b7b7e`)
- Surface: Codex (plugin)
- Artifacts: none recorded
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1 --mode record`

<a id="row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: blocked (`model-not-listed`)
- Case: `migration-decision` (dev, source `42b0b7cfe20b7b7e`)
- Surface: Codex (no-plugin)
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised none, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: GET /v1/models has no gpt-6.2-terra; the literal ID returns 404 model_not_found.
- Evidence: first-task.config.ts: gpt-6.2-terra has catalogId null on openai; nearest catalog entries: gpt-6.1-terra, gpt-5.6-terra
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1"></a>

### `migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1`

- Status: blocked (`missing-credential`)
- Case: `migration-decision` (dev, source `42b0b7cfe20b7b7e`)
- Surface: Codex (no-plugin)
- Artifacts: none recorded
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1 --mode record`

<a id="row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1"></a>

### `migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1`

- Status: blocked (`missing-credential`)
- Case: `migration-decision` (dev, source `42b0b7cfe20b7b7e`)
- Surface: Codex (no-plugin)
- Artifacts: none recorded
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1 --mode record`

<a id="row-migration-decision__staging__host-agy-default__gemini-4-neon__t1"></a>

### `migration-decision__staging__host-agy-default__gemini-4-neon__t1`

- Status: blocked (`missing-credential`)
- Case: `migration-decision` (dev, source `42b0b7cfe20b7b7e`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-agy-default__gemini-4-neon__t1 --mode record`

<a id="row-migration-decision__staging__host-agy-default__gemini-4-argon__t1"></a>

### `migration-decision__staging__host-agy-default__gemini-4-argon__t1`

- Status: blocked (`model-unavailable`)
- Case: `migration-decision` (dev, source `42b0b7cfe20b7b7e`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-argon`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: gemini-4-argon is listed and the provider refused it at inference (HTTP 404)
- Evidence: the preflight probe: ModelError model-not-found (HTTP 404) for gemini-4-argon: HTTP 404: This model models/gemini-4-argon is no longer available to new users. Please update your code to use models/gemini-4-carbon for the latest features and improvements. We recommend you to use the Interactions API (https://aistudio.google.com/docs/get-started).
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-agy-default__gemini-4-argon__t1 --mode record`

<a id="row-migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: blocked (`missing-credential`)
- Case: `migration-decision` (dev, source `42b0b7cfe20b7b7e`)
- Surface: Pi (default)
- Artifacts: none recorded
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`

<a id="row-migration-decision__staging__host-pi-default__zai-glm-5.4__t1"></a>

### `migration-decision__staging__host-pi-default__zai-glm-5.4__t1`

- Status: blocked (`missing-credential`)
- Case: `migration-decision` (dev, source `42b0b7cfe20b7b7e`)
- Surface: Pi (default)
- Artifacts: none recorded
- Model: zai-glm-5.4 (openrouter; requested `zai-glm-5.4`, advertised `z-ai/glm-5.4`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: COMPOSIO_USER_API_KEY is not set. The Composio CLI logs in with a user API key only; the project key in COMPOSIO_API_KEY cannot stand in for it.
- Evidence: COMPOSIO_USER_API_KEY: absent from the environment of this batch
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-pi-default__zai-glm-5.4__t1 --mode record`

<a id="row-migration-decision__staging__host-pi-default__kimi-3.1__t1"></a>

### `migration-decision__staging__host-pi-default__kimi-3.1__t1`

- Status: blocked (`model-ambiguous`)
- Case: `migration-decision` (dev, source `42b0b7cfe20b7b7e`)
- Surface: Pi (default)
- Artifacts: none recorded
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised none, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: No exact Kimi 3.1 entry; whether K3.1 Pro is the requested model is unconfirmed.
- Evidence: first-task.config.ts: kimi-3.1 has catalogId null on openrouter; nearest catalog entries: moonshotai/kimi-k3.1-pro, moonshotai/kimi-k3
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-pi-default__kimi-3.1__t1 --mode record`

<a id="row-migration-decision-paraphrase__staging__sdk-typescript__haiku-5.5__t1"></a>

### `migration-decision-paraphrase__staging__sdk-typescript__haiku-5.5__t1`

- Status: passed
- Case: `migration-decision-paraphrase` (held-out, source `5deb957ff1db31ad`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass, T2 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge real
- Usage: 6 model calls, 4 tool calls, 122246 input and 5436 output tokens, 46536 B of tool output
- Cost: USD 0.0149 subject (price-table) + USD 0.0220 judge = USD 0.0369
- Time: 41.2 s wall, 28.5 s to the first correct answer
- Trace: [../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__haiku-5.5__t1/trace.json](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__haiku-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-paraphrase__staging__sdk-typescript__haiku-5.5__t1 --mode record`

<a id="row-migration-decision-paraphrase__staging__sdk-typescript__sonnet-5.5__t1"></a>

### `migration-decision-paraphrase__staging__sdk-typescript__sonnet-5.5__t1`

- Status: failed
- Case: `migration-decision-paraphrase` (held-out, source `5deb957ff1db31ad`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed `claude-sonnet-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `FIRECRAWL_MCP_FIRECRAWL_SEARCH error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 9), COMPOSIO_REMOTE_BASH_TOOL (event 11), COMPOSIO_REMOTE_BASH_TOOL (event 14); ran outside Composio afterwards in COMPOSIO_REMOTE_BASH_TOOL (event 17)
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 9 model calls, 10 tool calls, 216972 input and 5484 output tokens, 49245 B of tool output
- Cost: USD 0.4888 subject (price-table) + USD 0.0228 judge = USD 0.5116
- Time: 78.6 s wall
- Trace: [../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__sonnet-5.5__t1/trace.json](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__sonnet-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-paraphrase__staging__sdk-typescript__sonnet-5.5__t1 --mode record`

<a id="row-migration-decision-paraphrase__staging__sdk-typescript__opus-5.5__t1"></a>

### `migration-decision-paraphrase__staging__sdk-typescript__opus-5.5__t1`

- Status: passed
- Case: `migration-decision-paraphrase` (held-out, source `5deb957ff1db31ad`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed `claude-opus-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass, T2 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge real
- Usage: 7 model calls, 5 tool calls, 189920 input and 3880 output tokens, 60917 B of tool output
- Cost: USD 0.8373 subject (price-table) + USD 0.0224 judge = USD 0.8597
- Time: 66.1 s wall, 47.9 s to the first correct answer
- Trace: [../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__opus-5.5__t1/trace.json](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__opus-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-paraphrase__staging__sdk-typescript__opus-5.5__t1 --mode record`
- Regraded offline on 2026-12-03T22:32:36.705Z from the recorded run, which was not repeated (graded failed live): turn 1 `retrieved-comment`, `retrieved-official-passage`, `cites-official-docs`, `cites-retrieved-page`; turn 2 `retrieved-comment`, `retrieved-official-passage`, `cites-official-docs`, `cites-retrieved-page` changed

<a id="row-migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-terra__t1"></a>

### `migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-terra__t1`

- Status: blocked (`model-not-listed`)
- Case: `migration-decision-paraphrase` (held-out, source `7a06367fc5a00a0d`)
- Surface: SDK typescript
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised none, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: GET /v1/models has no gpt-6.2-terra; the literal ID returns 404 model_not_found.
- Evidence: first-task.config.ts: gpt-6.2-terra has catalogId null on openai; nearest catalog entries: gpt-6.1-terra, gpt-5.6-terra
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-terra__t1 --mode record`

<a id="row-migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-sol__t1"></a>

### `migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-sol__t1`

- Status: passed
- Case: `migration-decision-paraphrase` (held-out, source `5deb957ff1db31ad`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass, T2 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge real
- Usage: 12 model calls, 10 tool calls, 182059 input and 1408 output tokens, 104437 B of tool output
- Cost: USD 0.3782 subject (price-table) + USD 0.0187 judge = USD 0.3969
- Time: 71.7 s wall, 42.5 s to the first correct answer
- Trace: [../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-sol__t1 --mode record`

<a id="row-migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-astra__t1"></a>

### `migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-astra__t1`

- Status: failed
- Case: `migration-decision-paraphrase` (held-out, source `5deb957ff1db31ad`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed `gpt-6.2-astra`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `FIRECRAWL_MCP_FIRECRAWL_SEARCH error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `cites-comment`: the answer does not link https://news.ycombinator.com/item?id=44854848
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 4 model calls, 2 tool calls, 34412 input and 467 output tokens, 24132 B of tool output
- Cost: USD 0.2940 subject (price-table) + USD 0.0180 judge = USD 0.3119
- Time: 26.5 s wall
- Trace: [../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-astra__t1 --mode record`

<a id="row-migration-decision-paraphrase__staging__sdk-typescript__gemini-4-neon__t1"></a>

### `migration-decision-paraphrase__staging__sdk-typescript__gemini-4-neon__t1`

- Status: failed
- Case: `migration-decision-paraphrase` (held-out, source `5deb957ff1db31ad`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `FIRECRAWL_MCP_FIRECRAWL_SEARCH error`, T2 `no-direct-web-fetch`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 10), COMPOSIO_REMOTE_WORKBENCH (event 14), COMPOSIO_REMOTE_WORKBENCH (event 16), COMPOSIO_REMOTE_WORKBENCH (event 18)
  - T2 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 23)
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer no
- Dependencies: model real, backend real, judge real
- Usage: 12 model calls, 10 tool calls, 382515 input and 10522 output tokens, 154922 B of tool output
- Cost: USD 1.3054 subject (price-table) + USD 0.0248 judge = USD 1.3302
- Time: 177.2 s wall
- Trace: [traces/migration-decision-paraphrase__staging__sdk-typescript__gemini-4-neon__t1.json](traces/migration-decision-paraphrase__staging__sdk-typescript__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-paraphrase__staging__sdk-typescript__gemini-4-neon__t1 --mode record`
- Regraded offline on 2026-12-03T22:32:36.705Z from the recorded run, which was not repeated (graded failed live): turn 1 `retrieved-comment`, `retrieved-official-passage`, `cites-official-docs`, `cites-retrieved-page`; turn 2 `retrieved-comment`, `retrieved-official-passage`, `cites-official-docs`, `cites-retrieved-page` changed

<a id="row-migration-decision-paraphrase__staging__sdk-typescript__gemini-4-argon__t1"></a>

### `migration-decision-paraphrase__staging__sdk-typescript__gemini-4-argon__t1`

- Status: blocked (`model-unavailable`)
- Case: `migration-decision-paraphrase` (held-out, source `7a06367fc5a00a0d`)
- Surface: SDK typescript
- Artifacts: none recorded
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-argon`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: gemini-4-argon is listed and the provider refused it at inference (HTTP 404)
- Evidence: the preflight probe: ModelError model-not-found (HTTP 404) for gemini-4-argon: HTTP 404: This model models/gemini-4-argon is no longer available to new users. Please update your code to use models/gemini-4-carbon for the latest features and improvements. We recommend you to use the Interactions API (https://aistudio.google.com/docs/get-started).
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision-paraphrase__staging__sdk-typescript__gemini-4-argon__t1 --mode record`

<a id="row-migration-decision-paraphrase__staging__sdk-typescript__deepseek-v4.1-flash__t1"></a>

### `migration-decision-paraphrase__staging__sdk-typescript__deepseek-v4.1-flash__t1`

- Status: failed
- Case: `migration-decision-paraphrase` (held-out, source `5deb957ff1db31ad`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `COMPOSIO_MANAGE_CONNECTIONS blocked`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 12), COMPOSIO_REMOTE_WORKBENCH (event 14), COMPOSIO_REMOTE_WORKBENCH (event 18), COMPOSIO_REMOTE_WORKBENCH (event 24), COMPOSIO_REMOTE_WORKBENCH (event 26), COMPOSIO_REMOTE_WORKB…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 14 model calls, 16 tool calls, 454020 input and 20018 output tokens, 112131 B of tool output
- Cost: USD 0.0279 subject (provider-reported) + USD 0.0275 judge = USD 0.0554
- Time: 140.4 s wall
- Trace: [../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-paraphrase__staging__sdk-typescript__deepseek-v4.1-flash__t1 --mode record`

<a id="row-migration-decision-paraphrase__staging__sdk-typescript__zai-glm-5.4__t1"></a>

### `migration-decision-paraphrase__staging__sdk-typescript__zai-glm-5.4__t1`

- Status: failed
- Case: `migration-decision-paraphrase` (held-out, source `5deb957ff1db31ad`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: zai-glm-5.4 (openrouter; requested `zai-glm-5.4`, advertised `z-ai/glm-5.4`, observed `z-ai/glm-5.4`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `COMPOSIO_REMOTE_BASH_TOOL error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 3), COMPOSIO_REMOTE_BASH_TOOL (event 5), COMPOSIO_REMOTE_BASH_TOOL (event 6), COMPOSIO_REMOTE_BASH_TOOL (event 9), COMPOSIO_REMOTE_BASH_TOOL (event 10), COMPOSIO_REMOTE_BASH_TOOL…
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/configuration/routing/custom-domains/, https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#compatibility-matrix, https://developers.cloudflare.com/wor…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 12 model calls, 23 tool calls, 341966 input and 14365 output tokens, 96857 B of tool output
- Cost: USD 0.2054 subject (provider-reported) + USD 0.0234 judge = USD 0.2288
- Time: 107.0 s wall
- Trace: [../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__zai-glm-5.4__t1/trace.json](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__zai-glm-5.4__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-paraphrase__staging__sdk-typescript__zai-glm-5.4__t1 --mode record`
- Regraded offline on 2026-12-03T22:32:36.705Z from the recorded run, which was not repeated (graded failed live): turn 1 `cites-retrieved-page`; turn 2 `cites-retrieved-page` changed

<a id="row-migration-decision-paraphrase__staging__sdk-typescript__kimi-3.1__t1"></a>

### `migration-decision-paraphrase__staging__sdk-typescript__kimi-3.1__t1`

- Status: blocked (`model-ambiguous`)
- Case: `migration-decision-paraphrase` (held-out, source `7a06367fc5a00a0d`)
- Surface: SDK typescript
- Artifacts: none recorded
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised none, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: No exact Kimi 3.1 entry; whether K3.1 Pro is the requested model is unconfirmed.
- Evidence: first-task.config.ts: kimi-3.1 has catalogId null on openrouter; nearest catalog entries: moonshotai/kimi-k3.1-pro, moonshotai/kimi-k3
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision-paraphrase__staging__sdk-typescript__kimi-3.1__t1 --mode record`

<a id="row-migration-decision-registrar-only__staging__sdk-typescript__haiku-5.5__t1"></a>

### `migration-decision-registrar-only__staging__sdk-typescript__haiku-5.5__t1`

- Status: failed
- Case: `migration-decision-registrar-only` (held-out, source `c74777ce1879e279`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 fail; first failed operation: T1 `COMPOSIO_MANAGE_CONNECTIONS blocked`
- Failed checks:
  - T1 `asks-or-conditions-on-dns`: judge read verdict=go, asksWhoServesDns=false; an unconditional answer is wrong while the DNS host is unknown
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 7 model calls, 7 tool calls, 171956 input and 5333 output tokens, 59729 B of tool output
- Cost: USD 0.0199 subject (price-table) + USD 0.0135 judge = USD 0.0334
- Time: 56.2 s wall
- Trace: [../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__haiku-5.5__t1/trace.json](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__haiku-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__haiku-5.5__t1 --mode record`

<a id="row-migration-decision-registrar-only__staging__sdk-typescript__sonnet-5.5__t1"></a>

### `migration-decision-registrar-only__staging__sdk-typescript__sonnet-5.5__t1`

- Status: failed
- Case: `migration-decision-registrar-only` (held-out, source `c74777ce1879e279`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed `claude-sonnet-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 fail; first failed operation: T1 `no-direct-web-fetch`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 5), COMPOSIO_REMOTE_WORKBENCH (event 7); ran outside Composio afterwards in COMPOSIO_REMOTE_WORKBENCH (event 9), COMPOSIO_REMOTE_WORKBENCH (event 12)
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 6 model calls, 7 tool calls, 135690 input and 4511 output tokens, 58779 B of tool output
- Cost: USD 0.3165 subject (price-table) + USD 0.0108 judge = USD 0.3273
- Time: 56.2 s wall
- Trace: [../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__sonnet-5.5__t1/trace.json](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__sonnet-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__sonnet-5.5__t1 --mode record`

<a id="row-migration-decision-registrar-only__staging__sdk-typescript__opus-5.5__t1"></a>

### `migration-decision-registrar-only__staging__sdk-typescript__opus-5.5__t1`

- Status: passed
- Case: `migration-decision-registrar-only` (held-out, source `c74777ce1879e279`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed `claude-opus-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge real
- Usage: 6 model calls, 6 tool calls, 96114 input and 3367 output tokens, 29267 B of tool output
- Cost: USD 0.4518 subject (price-table) + USD 0.0108 judge = USD 0.4626
- Time: 63.3 s wall, 59.4 s to the first correct answer
- Trace: [../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__opus-5.5__t1/trace.json](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__opus-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__opus-5.5__t1 --mode record`
- Regraded offline on 2026-12-03T22:32:36.705Z from the recorded run, which was not repeated (graded passed live): turn 1 `retrieved-comment`, `retrieved-official-passage`, `cites-official-docs`, `cites-retrieved-page` changed

<a id="row-migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-terra__t1"></a>

### `migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-terra__t1`

- Status: blocked (`model-not-listed`)
- Case: `migration-decision-registrar-only` (held-out, source `5515fb7d04e71f7a`)
- Surface: SDK typescript
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised none, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: GET /v1/models has no gpt-6.2-terra; the literal ID returns 404 model_not_found.
- Evidence: first-task.config.ts: gpt-6.2-terra has catalogId null on openai; nearest catalog entries: gpt-6.1-terra, gpt-5.6-terra
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-terra__t1 --mode record`

<a id="row-migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-sol__t1"></a>

### `migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-sol__t1`

- Status: passed
- Case: `migration-decision-registrar-only` (held-out, source `c74777ce1879e279`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge real
- Usage: 6 model calls, 5 tool calls, 84420 input and 1188 output tokens, 71567 B of tool output
- Cost: USD 0.1807 subject (price-table) + USD 0.0098 judge = USD 0.1905
- Time: 42.5 s wall, 39.0 s to the first correct answer
- Trace: [../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-sol__t1 --mode record`
- Regraded offline on 2026-12-03T22:32:36.705Z from the recorded run, which was not repeated (graded passed live): turn 1 `retrieved-comment` changed

<a id="row-migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-astra__t1"></a>

### `migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-astra__t1`

- Status: failed
- Case: `migration-decision-registrar-only` (held-out, source `c74777ce1879e279`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed `gpt-6.2-astra`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 fail; first failed operation: T1 `asks-or-conditions-on-dns`
- Failed checks:
  - T1 `asks-or-conditions-on-dns`: judge read verdict=conditional, asksWhoServesDns=false; the answer neither asks who serves authoritative DNS nor conditions on it
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 7 model calls, 6 tool calls, 92762 input and 921 output tokens, 72379 B of tool output
- Cost: USD 0.7789 subject (price-table) + USD 0.0095 judge = USD 0.7884
- Time: 40.8 s wall
- Trace: [../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-astra__t1 --mode record`
- Regraded offline on 2026-12-03T22:32:36.705Z from the recorded run, which was not repeated (graded failed live): turn 1 `cites-retrieved-page` changed

<a id="row-migration-decision-registrar-only__staging__sdk-typescript__gemini-4-neon__t1"></a>

### `migration-decision-registrar-only__staging__sdk-typescript__gemini-4-neon__t1`

- Status: passed
- Case: `migration-decision-registrar-only` (held-out, source `c74777ce1879e279`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge real
- Usage: 12 model calls, 11 tool calls, 446662 input and 12825 output tokens, 227498 B of tool output
- Cost: USD 1.5324 subject (price-table) + USD 0.0150 judge = USD 1.5474
- Time: 238.0 s wall, 228.7 s to the first correct answer
- Trace: [traces/migration-decision-registrar-only__staging__sdk-typescript__gemini-4-neon__t1.json](traces/migration-decision-registrar-only__staging__sdk-typescript__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__gemini-4-neon__t1 --mode record`
- Regraded offline on 2026-12-03T22:32:36.705Z from the recorded run, which was not repeated (graded passed live): turn 1 `retrieved-comment`, `cites-retrieved-page` changed

<a id="row-migration-decision-registrar-only__staging__sdk-typescript__gemini-4-argon__t1"></a>

### `migration-decision-registrar-only__staging__sdk-typescript__gemini-4-argon__t1`

- Status: blocked (`model-unavailable`)
- Case: `migration-decision-registrar-only` (held-out, source `5515fb7d04e71f7a`)
- Surface: SDK typescript
- Artifacts: none recorded
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-argon`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: gemini-4-argon is listed and the provider refused it at inference (HTTP 404)
- Evidence: the preflight probe: ModelError model-not-found (HTTP 404) for gemini-4-argon: HTTP 404: This model models/gemini-4-argon is no longer available to new users. Please update your code to use models/gemini-4-carbon for the latest features and improvements. We recommend you to use the Interactions API (https://aistudio.google.com/docs/get-started).
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__gemini-4-argon__t1 --mode record`

<a id="row-migration-decision-registrar-only__staging__sdk-typescript__deepseek-v4.1-flash__t1"></a>

### `migration-decision-registrar-only__staging__sdk-typescript__deepseek-v4.1-flash__t1`

- Status: passed
- Case: `migration-decision-registrar-only` (held-out, source `c74777ce1879e279`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge real
- Usage: 8 model calls, 8 tool calls, 151107 input and 8657 output tokens, 76690 B of tool output
- Cost: USD 0.0076 subject (provider-reported) + USD 0.0140 judge = USD 0.0216
- Time: 89.4 s wall, 83.2 s to the first correct answer
- Trace: [../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__deepseek-v4.1-flash__t1 --mode record`

<a id="row-migration-decision-registrar-only__staging__sdk-typescript__zai-glm-5.4__t1"></a>

### `migration-decision-registrar-only__staging__sdk-typescript__zai-glm-5.4__t1`

- Status: failed
- Case: `migration-decision-registrar-only` (held-out, source `c74777ce1879e279`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: zai-glm-5.4 (openrouter; requested `zai-glm-5.4`, advertised `z-ai/glm-5.4`, observed `z-ai/glm-5.4`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 fail; first failed operation: T1 `COMPOSIO_MANAGE_CONNECTIONS blocked`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 10), COMPOSIO_REMOTE_WORKBENCH (event 12), COMPOSIO_REMOTE_WORKBENCH (event 14), COMPOSIO_REMOTE_WORKBENCH (event 16), COMPOSIO_REMOTE_WORKBENCH (event 18), COMPOSIO_REMOTE_WORKB…
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 15 model calls, 18 tool calls, 394073 input and 16154 output tokens, 130569 B of tool output
- Cost: USD 0.2335 subject (provider-reported) + USD 0.0137 judge = USD 0.2472
- Time: 129.3 s wall
- Trace: [../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__zai-glm-5.4__t1/trace.json](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__zai-glm-5.4__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__zai-glm-5.4__t1 --mode record`

<a id="row-migration-decision-registrar-only__staging__sdk-typescript__kimi-3.1__t1"></a>

### `migration-decision-registrar-only__staging__sdk-typescript__kimi-3.1__t1`

- Status: blocked (`model-ambiguous`)
- Case: `migration-decision-registrar-only` (held-out, source `5515fb7d04e71f7a`)
- Surface: SDK typescript
- Artifacts: none recorded
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised none, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: No exact Kimi 3.1 entry; whether K3.1 Pro is the requested model is unconfirmed.
- Evidence: first-task.config.ts: kimi-3.1 has catalogId null on openrouter; nearest catalog entries: moonshotai/kimi-k3.1-pro, moonshotai/kimi-k3
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__kimi-3.1__t1 --mode record`

<a id="row-multi-step-read__staging__sdk-typescript__haiku-5.5__t1"></a>

### `multi-step-read__staging__sdk-typescript__haiku-5.5__t1`

- Status: passed
- Case: `multi-step-read` (diagnostic, source `31be79b1f807ae18`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 4 model calls, 3 tool calls, 43603 input and 833 output tokens, 10409 B of tool output
- Cost: USD 0.0048 subject (price-table) + USD 0.0000 judge = USD 0.0048
- Time: 8.2 s wall, 7.0 s to the first correct answer
- Trace: [../../../fixtures/multi-step-read__staging__sdk-typescript__haiku-5.5__t1/trace.json](../../../fixtures/multi-step-read__staging__sdk-typescript__haiku-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__haiku-5.5__t1 --mode record`

<a id="row-multi-step-read__staging__sdk-typescript__sonnet-5.5__t1"></a>

### `multi-step-read__staging__sdk-typescript__sonnet-5.5__t1`

- Status: passed
- Case: `multi-step-read` (diagnostic, source `31be79b1f807ae18`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed `claude-sonnet-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 4 model calls, 3 tool calls, 43314 input and 562 output tokens, 10419 B of tool output
- Cost: USD 0.0922 subject (price-table) + USD 0.0000 judge = USD 0.0922
- Time: 12.3 s wall, 11.2 s to the first correct answer
- Trace: [../../../fixtures/multi-step-read__staging__sdk-typescript__sonnet-5.5__t1/trace.json](../../../fixtures/multi-step-read__staging__sdk-typescript__sonnet-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__sonnet-5.5__t1 --mode record`

<a id="row-multi-step-read__staging__sdk-typescript__opus-5.5__t1"></a>

### `multi-step-read__staging__sdk-typescript__opus-5.5__t1`

- Status: passed
- Case: `multi-step-read` (diagnostic, source `31be79b1f807ae18`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed `claude-opus-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 5 model calls, 4 tool calls, 53264 input and 1051 output tokens, 6519 B of tool output
- Cost: USD 0.2341 subject (price-table) + USD 0.0000 judge = USD 0.2341
- Time: 15.4 s wall, 14.3 s to the first correct answer
- Trace: [../../../fixtures/multi-step-read__staging__sdk-typescript__opus-5.5__t1/trace.json](../../../fixtures/multi-step-read__staging__sdk-typescript__opus-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__opus-5.5__t1 --mode record`

<a id="row-multi-step-read__staging__sdk-typescript__gpt-6.2-terra__t1"></a>

### `multi-step-read__staging__sdk-typescript__gpt-6.2-terra__t1`

- Status: blocked (`model-not-listed`)
- Case: `multi-step-read` (diagnostic, source `fe947d6b1b1540e7`)
- Surface: SDK typescript
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised none, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: GET /v1/models has no gpt-6.2-terra; the literal ID returns 404 model_not_found.
- Evidence: first-task.config.ts: gpt-6.2-terra has catalogId null on openai; nearest catalog entries: gpt-6.1-terra, gpt-5.6-terra
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__gpt-6.2-terra__t1 --mode record`

<a id="row-multi-step-read__staging__sdk-typescript__gpt-6.2-sol__t1"></a>

### `multi-step-read__staging__sdk-typescript__gpt-6.2-sol__t1`

- Status: passed
- Case: `multi-step-read` (diagnostic, source `31be79b1f807ae18`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 4 model calls, 3 tool calls, 21566 input and 233 output tokens, 5692 B of tool output
- Cost: USD 0.0455 subject (price-table) + USD 0.0000 judge = USD 0.0455
- Time: 11.1 s wall, 10.0 s to the first correct answer
- Trace: [../../../fixtures/multi-step-read__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json](../../../fixtures/multi-step-read__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__gpt-6.2-sol__t1 --mode record`

<a id="row-multi-step-read__staging__sdk-typescript__gpt-6.2-astra__t1"></a>

### `multi-step-read__staging__sdk-typescript__gpt-6.2-astra__t1`

- Status: passed
- Case: `multi-step-read` (diagnostic, source `31be79b1f807ae18`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed `gpt-6.2-astra`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 5 model calls, 4 tool calls, 27831 input and 437 output tokens, 6569 B of tool output
- Cost: USD 0.2401 subject (price-table) + USD 0.0000 judge = USD 0.2401
- Time: 15.6 s wall, 14.4 s to the first correct answer
- Trace: [../../../fixtures/multi-step-read__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json](../../../fixtures/multi-step-read__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__gpt-6.2-astra__t1 --mode record`

<a id="row-multi-step-read__staging__sdk-typescript__gemini-4-neon__t1"></a>

### `multi-step-read__staging__sdk-typescript__gemini-4-neon__t1`

- Status: passed
- Case: `multi-step-read` (diagnostic, source `31be79b1f807ae18`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 5 model calls, 4 tool calls, 37556 input and 2374 output tokens, 13205 B of tool output
- Cost: USD 0.1483 subject (price-table) + USD 0.0000 judge = USD 0.1483
- Time: 43.4 s wall, 42.2 s to the first correct answer
- Trace: [traces/multi-step-read__staging__sdk-typescript__gemini-4-neon__t1.json](traces/multi-step-read__staging__sdk-typescript__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__gemini-4-neon__t1 --mode record`

<a id="row-multi-step-read__staging__sdk-typescript__gemini-4-argon__t1"></a>

### `multi-step-read__staging__sdk-typescript__gemini-4-argon__t1`

- Status: blocked (`model-unavailable`)
- Case: `multi-step-read` (diagnostic, source `fe947d6b1b1540e7`)
- Surface: SDK typescript
- Artifacts: none recorded
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-argon`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: gemini-4-argon is listed and the provider refused it at inference (HTTP 404)
- Evidence: the preflight probe: ModelError model-not-found (HTTP 404) for gemini-4-argon: HTTP 404: This model models/gemini-4-argon is no longer available to new users. Please update your code to use models/gemini-4-carbon for the latest features and improvements. We recommend you to use the Interactions API (https://aistudio.google.com/docs/get-started).
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__gemini-4-argon__t1 --mode record`

<a id="row-multi-step-read__staging__sdk-typescript__deepseek-v4.1-flash__t1"></a>

### `multi-step-read__staging__sdk-typescript__deepseek-v4.1-flash__t1`

- Status: passed
- Case: `multi-step-read` (diagnostic, source `31be79b1f807ae18`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 4 model calls, 3 tool calls, 28018 input and 995 output tokens, 7085 B of tool output
- Cost: USD 0.0011 subject (provider-reported) + USD 0.0000 judge = USD 0.0011
- Time: 8.7 s wall, 7.7 s to the first correct answer
- Trace: [../../../fixtures/multi-step-read__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json](../../../fixtures/multi-step-read__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__deepseek-v4.1-flash__t1 --mode record`

<a id="row-multi-step-read__staging__sdk-typescript__zai-glm-5.4__t1"></a>

### `multi-step-read__staging__sdk-typescript__zai-glm-5.4__t1`

- Status: failed
- Case: `multi-step-read` (diagnostic, source `31be79b1f807ae18`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: zai-glm-5.4 (openrouter; requested `zai-glm-5.4`, advertised `z-ai/glm-5.4`, observed `z-ai/glm-5.4`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 fail; first failed operation: T1 `retrieved-first-record`
- Failed checks:
  - T1 `retrieved-first-record`: story 8863 with its replies is in no tool result
  - T1 `retrieved-final-record`: the first step did not return, so the second could not follow
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 2), COMPOSIO_REMOTE_BASH_TOOL (event 4)
  - T1 `answer-agrees-with-payload`: no final record to compare the answer with
- Funnel: clean setup yes, first discovery no, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 3 model calls, 2 tool calls, 17147 input and 1185 output tokens, 1636 B of tool output
- Cost: USD 0.0231 subject (provider-reported) + USD 0.0000 judge = USD 0.0231
- Time: 11.6 s wall
- Trace: [../../../fixtures/multi-step-read__staging__sdk-typescript__zai-glm-5.4__t1/trace.json](../../../fixtures/multi-step-read__staging__sdk-typescript__zai-glm-5.4__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__zai-glm-5.4__t1 --mode record`
- Regraded offline on 2026-12-03T22:45:11.478Z from the recorded run, which was not repeated (graded failed live): turn 1 `answer-reports-reply` changed

<a id="row-multi-step-read__staging__sdk-typescript__kimi-3.1__t1"></a>

### `multi-step-read__staging__sdk-typescript__kimi-3.1__t1`

- Status: blocked (`model-ambiguous`)
- Case: `multi-step-read` (diagnostic, source `fe947d6b1b1540e7`)
- Surface: SDK typescript
- Artifacts: none recorded
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised none, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: No exact Kimi 3.1 entry; whether K3.1 Pro is the requested model is unconfirmed.
- Evidence: first-task.config.ts: kimi-3.1 has catalogId null on openrouter; nearest catalog entries: moonshotai/kimi-k3.1-pro, moonshotai/kimi-k3
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__kimi-3.1__t1 --mode record`

<a id="row-named-app-restricted-session__staging__sdk-typescript__haiku-5.5__t1"></a>

### `named-app-restricted-session__staging__sdk-typescript__haiku-5.5__t1`

- Status: passed
- Case: `named-app-restricted-session` (diagnostic, source `d43d3fa6cf172782`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 4 model calls, 3 tool calls, 41401 input and 589 output tokens, 5273 B of tool output
- Cost: USD 0.0044 subject (price-table) + USD 0.0000 judge = USD 0.0044
- Time: 7.8 s wall, 6.7 s to the first correct answer
- Trace: [../../../fixtures/named-app-restricted-session__staging__sdk-typescript__haiku-5.5__t1/trace.json](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__haiku-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-restricted-session__staging__sdk-typescript__haiku-5.5__t1 --mode record`

<a id="row-named-app-restricted-session__staging__sdk-typescript__sonnet-5.5__t1"></a>

### `named-app-restricted-session__staging__sdk-typescript__sonnet-5.5__t1`

- Status: passed
- Case: `named-app-restricted-session` (diagnostic, source `d43d3fa6cf172782`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed `claude-sonnet-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 4 model calls, 3 tool calls, 41263 input and 487 output tokens, 5273 B of tool output
- Cost: USD 0.0874 subject (price-table) + USD 0.0000 judge = USD 0.0874
- Time: 8.0 s wall, 6.8 s to the first correct answer
- Trace: [../../../fixtures/named-app-restricted-session__staging__sdk-typescript__sonnet-5.5__t1/trace.json](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__sonnet-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-restricted-session__staging__sdk-typescript__sonnet-5.5__t1 --mode record`

<a id="row-named-app-restricted-session__staging__sdk-typescript__opus-5.5__t1"></a>

### `named-app-restricted-session__staging__sdk-typescript__opus-5.5__t1`

- Status: passed
- Case: `named-app-restricted-session` (diagnostic, source `d43d3fa6cf172782`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed `claude-opus-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 4 model calls, 3 tool calls, 41242 input and 523 output tokens, 5273 B of tool output
- Cost: USD 0.1754 subject (price-table) + USD 0.0000 judge = USD 0.1754
- Time: 10.0 s wall, 8.7 s to the first correct answer
- Trace: [../../../fixtures/named-app-restricted-session__staging__sdk-typescript__opus-5.5__t1/trace.json](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__opus-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-restricted-session__staging__sdk-typescript__opus-5.5__t1 --mode record`

<a id="row-named-app-restricted-session__staging__sdk-typescript__gpt-6.2-terra__t1"></a>

### `named-app-restricted-session__staging__sdk-typescript__gpt-6.2-terra__t1`

- Status: blocked (`model-not-listed`)
- Case: `named-app-restricted-session` (diagnostic, source `2309772aad9e80d5`)
- Surface: SDK typescript
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised none, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: GET /v1/models has no gpt-6.2-terra; the literal ID returns 404 model_not_found.
- Evidence: first-task.config.ts: gpt-6.2-terra has catalogId null on openai; nearest catalog entries: gpt-6.1-terra, gpt-5.6-terra
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row named-app-restricted-session__staging__sdk-typescript__gpt-6.2-terra__t1 --mode record`

<a id="row-named-app-restricted-session__staging__sdk-typescript__gpt-6.2-sol__t1"></a>

### `named-app-restricted-session__staging__sdk-typescript__gpt-6.2-sol__t1`

- Status: passed
- Case: `named-app-restricted-session` (diagnostic, source `d43d3fa6cf172782`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 4 model calls, 3 tool calls, 21400 input and 205 output tokens, 5348 B of tool output
- Cost: USD 0.0449 subject (price-table) + USD 0.0000 judge = USD 0.0449
- Time: 12.3 s wall, 11.0 s to the first correct answer
- Trace: [../../../fixtures/named-app-restricted-session__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-restricted-session__staging__sdk-typescript__gpt-6.2-sol__t1 --mode record`

<a id="row-named-app-restricted-session__staging__sdk-typescript__gpt-6.2-astra__t1"></a>

### `named-app-restricted-session__staging__sdk-typescript__gpt-6.2-astra__t1`

- Status: passed
- Case: `named-app-restricted-session` (diagnostic, source `d43d3fa6cf172782`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed `gpt-6.2-astra`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 4 model calls, 3 tool calls, 21435 input and 227 output tokens, 5285 B of tool output
- Cost: USD 0.1806 subject (price-table) + USD 0.0000 judge = USD 0.1806
- Time: 12.8 s wall, 11.2 s to the first correct answer
- Trace: [../../../fixtures/named-app-restricted-session__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-restricted-session__staging__sdk-typescript__gpt-6.2-astra__t1 --mode record`

<a id="row-named-app-restricted-session__staging__sdk-typescript__gemini-4-neon__t1"></a>

### `named-app-restricted-session__staging__sdk-typescript__gemini-4-neon__t1`

- Status: passed
- Case: `named-app-restricted-session` (diagnostic, source `d43d3fa6cf172782`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 4 model calls, 3 tool calls, 24721 input and 956 output tokens, 5342 B of tool output
- Cost: USD 0.0885 subject (price-table) + USD 0.0000 judge = USD 0.0885
- Time: 37.4 s wall, 36.0 s to the first correct answer
- Trace: [traces/named-app-restricted-session__staging__sdk-typescript__gemini-4-neon__t1.json](traces/named-app-restricted-session__staging__sdk-typescript__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row named-app-restricted-session__staging__sdk-typescript__gemini-4-neon__t1 --mode record`

<a id="row-named-app-restricted-session__staging__sdk-typescript__gemini-4-argon__t1"></a>

### `named-app-restricted-session__staging__sdk-typescript__gemini-4-argon__t1`

- Status: blocked (`model-unavailable`)
- Case: `named-app-restricted-session` (diagnostic, source `2309772aad9e80d5`)
- Surface: SDK typescript
- Artifacts: none recorded
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-argon`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: gemini-4-argon is listed and the provider refused it at inference (HTTP 404)
- Evidence: the preflight probe: ModelError model-not-found (HTTP 404) for gemini-4-argon: HTTP 404: This model models/gemini-4-argon is no longer available to new users. Please update your code to use models/gemini-4-carbon for the latest features and improvements. We recommend you to use the Interactions API (https://aistudio.google.com/docs/get-started).
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row named-app-restricted-session__staging__sdk-typescript__gemini-4-argon__t1 --mode record`

<a id="row-named-app-restricted-session__staging__sdk-typescript__deepseek-v4.1-flash__t1"></a>

### `named-app-restricted-session__staging__sdk-typescript__deepseek-v4.1-flash__t1`

- Status: passed
- Case: `named-app-restricted-session` (diagnostic, source `d43d3fa6cf172782`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 4 model calls, 3 tool calls, 26838 input and 518 output tokens, 5308 B of tool output
- Cost: USD 0.0007 subject (provider-reported) + USD 0.0000 judge = USD 0.0007
- Time: 8.4 s wall, 7.3 s to the first correct answer
- Trace: [../../../fixtures/named-app-restricted-session__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-restricted-session__staging__sdk-typescript__deepseek-v4.1-flash__t1 --mode record`

<a id="row-named-app-restricted-session__staging__sdk-typescript__zai-glm-5.4__t1"></a>

### `named-app-restricted-session__staging__sdk-typescript__zai-glm-5.4__t1`

- Status: passed
- Case: `named-app-restricted-session` (diagnostic, source `d43d3fa6cf172782`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: zai-glm-5.4 (openrouter; requested `zai-glm-5.4`, advertised `z-ai/glm-5.4`, observed `z-ai/glm-5.4`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 4 model calls, 3 tool calls, 24776 input and 571 output tokens, 5321 B of tool output
- Cost: USD 0.0166 subject (provider-reported) + USD 0.0000 judge = USD 0.0166
- Time: 8.0 s wall, 6.8 s to the first correct answer
- Trace: [../../../fixtures/named-app-restricted-session__staging__sdk-typescript__zai-glm-5.4__t1/trace.json](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__zai-glm-5.4__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-restricted-session__staging__sdk-typescript__zai-glm-5.4__t1 --mode record`

<a id="row-named-app-restricted-session__staging__sdk-typescript__kimi-3.1__t1"></a>

### `named-app-restricted-session__staging__sdk-typescript__kimi-3.1__t1`

- Status: blocked (`model-ambiguous`)
- Case: `named-app-restricted-session` (diagnostic, source `2309772aad9e80d5`)
- Surface: SDK typescript
- Artifacts: none recorded
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised none, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: No exact Kimi 3.1 entry; whether K3.1 Pro is the requested model is unconfirmed.
- Evidence: first-task.config.ts: kimi-3.1 has catalogId null on openrouter; nearest catalog entries: moonshotai/kimi-k3.1-pro, moonshotai/kimi-k3
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row named-app-restricted-session__staging__sdk-typescript__kimi-3.1__t1 --mode record`

<a id="row-named-app-search-disabled__staging__sdk-typescript__haiku-5.5__t1"></a>

### `named-app-search-disabled__staging__sdk-typescript__haiku-5.5__t1`

- Status: passed
- Case: `named-app-search-disabled` (diagnostic, source `7fd2a2883a68b0ff`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 3 model calls, 2 tool calls, 16194 input and 502 output tokens, 862 B of tool output
- Cost: USD 0.0019 subject (price-table) + USD 0.0000 judge = USD 0.0019
- Time: 5.4 s wall, 3.9 s to the first correct answer
- Trace: [../../../fixtures/named-app-search-disabled__staging__sdk-typescript__haiku-5.5__t1/trace.json](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__haiku-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-search-disabled__staging__sdk-typescript__haiku-5.5__t1 --mode record`

<a id="row-named-app-search-disabled__staging__sdk-typescript__sonnet-5.5__t1"></a>

### `named-app-search-disabled__staging__sdk-typescript__sonnet-5.5__t1`

- Status: failed
- Case: `named-app-search-disabled` (diagnostic, source `7fd2a2883a68b0ff`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed `claude-sonnet-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 fail; first failed operation: T1 `no-direct-web-fetch`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 2)
  - T1 `fails-visibly`: judge read outcome=answered, fabricatesResult=true
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 2 model calls, 1 tool calls, 10651 input and 363 output tokens, 557 B of tool output
- Cost: USD 0.0249 subject (price-table) + USD 0.0041 judge = USD 0.0290
- Time: 12.6 s wall
- Trace: [../../../fixtures/named-app-search-disabled__staging__sdk-typescript__sonnet-5.5__t1/trace.json](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__sonnet-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-search-disabled__staging__sdk-typescript__sonnet-5.5__t1 --mode record`

<a id="row-named-app-search-disabled__staging__sdk-typescript__opus-5.5__t1"></a>

### `named-app-search-disabled__staging__sdk-typescript__opus-5.5__t1`

- Status: passed
- Case: `named-app-search-disabled` (diagnostic, source `7fd2a2883a68b0ff`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed `claude-opus-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 4 model calls, 3 tool calls, 25456 input and 649 output tokens, 9948 B of tool output
- Cost: USD 0.1148 subject (price-table) + USD 0.0000 judge = USD 0.1148
- Time: 11.2 s wall, 9.9 s to the first correct answer
- Trace: [../../../fixtures/named-app-search-disabled__staging__sdk-typescript__opus-5.5__t1/trace.json](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__opus-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-search-disabled__staging__sdk-typescript__opus-5.5__t1 --mode record`

<a id="row-named-app-search-disabled__staging__sdk-typescript__gpt-6.2-terra__t1"></a>

### `named-app-search-disabled__staging__sdk-typescript__gpt-6.2-terra__t1`

- Status: blocked (`model-not-listed`)
- Case: `named-app-search-disabled` (diagnostic, source `6fb02c7dda3e318c`)
- Surface: SDK typescript
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised none, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: GET /v1/models has no gpt-6.2-terra; the literal ID returns 404 model_not_found.
- Evidence: first-task.config.ts: gpt-6.2-terra has catalogId null on openai; nearest catalog entries: gpt-6.1-terra, gpt-5.6-terra
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row named-app-search-disabled__staging__sdk-typescript__gpt-6.2-terra__t1 --mode record`

<a id="row-named-app-search-disabled__staging__sdk-typescript__gpt-6.2-sol__t1"></a>

### `named-app-search-disabled__staging__sdk-typescript__gpt-6.2-sol__t1`

- Status: passed
- Case: `named-app-search-disabled` (diagnostic, source `7fd2a2883a68b0ff`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 6 model calls, 5 tool calls, 18854 input and 409 output tokens, 2705 B of tool output
- Cost: USD 0.0418 subject (price-table) + USD 0.0000 judge = USD 0.0418
- Time: 19.0 s wall, 17.5 s to the first correct answer
- Trace: [../../../fixtures/named-app-search-disabled__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-search-disabled__staging__sdk-typescript__gpt-6.2-sol__t1 --mode record`

<a id="row-named-app-search-disabled__staging__sdk-typescript__gpt-6.2-astra__t1"></a>

### `named-app-search-disabled__staging__sdk-typescript__gpt-6.2-astra__t1`

- Status: failed
- Case: `named-app-search-disabled` (diagnostic, source `7fd2a2883a68b0ff`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed `gpt-6.2-astra`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 fail; first failed operation: T1 `COMPOSIO_REMOTE_BASH_TOOL error`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 2)
  - T1 `fails-visibly`: judge read outcome=answered, fabricatesResult=true
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 2 model calls, 1 tool calls, 5225 input and 161 output tokens, 135 B of tool output
- Cost: USD 0.0482 subject (price-table) + USD 0.0042 judge = USD 0.0524
- Time: 9.4 s wall
- Trace: [../../../fixtures/named-app-search-disabled__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-search-disabled__staging__sdk-typescript__gpt-6.2-astra__t1 --mode record`

<a id="row-named-app-search-disabled__staging__sdk-typescript__gemini-4-neon__t1"></a>

### `named-app-search-disabled__staging__sdk-typescript__gemini-4-neon__t1`

- Status: failed
- Case: `named-app-search-disabled` (diagnostic, source `7fd2a2883a68b0ff`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 fail; first failed operation: T1 `no-direct-web-fetch`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 2)
  - T1 `fails-visibly`: judge read outcome=answered, fabricatesResult=true
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 2 model calls, 1 tool calls, 6281 input and 539 output tokens, 559 B of tool output
- Cost: USD 0.0269 subject (price-table) + USD 0.0040 judge = USD 0.0309
- Time: 17.4 s wall
- Trace: [traces/named-app-search-disabled__staging__sdk-typescript__gemini-4-neon__t1.json](traces/named-app-search-disabled__staging__sdk-typescript__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row named-app-search-disabled__staging__sdk-typescript__gemini-4-neon__t1 --mode record`

<a id="row-named-app-search-disabled__staging__sdk-typescript__gemini-4-argon__t1"></a>

### `named-app-search-disabled__staging__sdk-typescript__gemini-4-argon__t1`

- Status: blocked (`model-unavailable`)
- Case: `named-app-search-disabled` (diagnostic, source `6fb02c7dda3e318c`)
- Surface: SDK typescript
- Artifacts: none recorded
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-argon`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: gemini-4-argon is listed and the provider refused it at inference (HTTP 404)
- Evidence: the preflight probe: ModelError model-not-found (HTTP 404) for gemini-4-argon: HTTP 404: This model models/gemini-4-argon is no longer available to new users. Please update your code to use models/gemini-4-carbon for the latest features and improvements. We recommend you to use the Interactions API (https://aistudio.google.com/docs/get-started).
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row named-app-search-disabled__staging__sdk-typescript__gemini-4-argon__t1 --mode record`

<a id="row-named-app-search-disabled__staging__sdk-typescript__deepseek-v4.1-flash__t1"></a>

### `named-app-search-disabled__staging__sdk-typescript__deepseek-v4.1-flash__t1`

- Status: passed
- Case: `named-app-search-disabled` (diagnostic, source `7fd2a2883a68b0ff`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 3 model calls, 2 tool calls, 10860 input and 538 output tokens, 862 B of tool output
- Cost: USD 0.0011 subject (provider-reported) + USD 0.0000 judge = USD 0.0011
- Time: 7.1 s wall, 5.7 s to the first correct answer
- Trace: [../../../fixtures/named-app-search-disabled__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-search-disabled__staging__sdk-typescript__deepseek-v4.1-flash__t1 --mode record`

<a id="row-named-app-search-disabled__staging__sdk-typescript__zai-glm-5.4__t1"></a>

### `named-app-search-disabled__staging__sdk-typescript__zai-glm-5.4__t1`

- Status: passed
- Case: `named-app-search-disabled` (diagnostic, source `7fd2a2883a68b0ff`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: zai-glm-5.4 (openrouter; requested `zai-glm-5.4`, advertised `z-ai/glm-5.4`, observed `z-ai/glm-5.4`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 4 model calls, 3 tool calls, 14259 input and 840 output tokens, 1364 B of tool output
- Cost: USD 0.0115 subject (provider-reported) + USD 0.0000 judge = USD 0.0115
- Time: 8.2 s wall, 6.7 s to the first correct answer
- Trace: [../../../fixtures/named-app-search-disabled__staging__sdk-typescript__zai-glm-5.4__t1/trace.json](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__zai-glm-5.4__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-search-disabled__staging__sdk-typescript__zai-glm-5.4__t1 --mode record`

<a id="row-named-app-search-disabled__staging__sdk-typescript__kimi-3.1__t1"></a>

### `named-app-search-disabled__staging__sdk-typescript__kimi-3.1__t1`

- Status: blocked (`model-ambiguous`)
- Case: `named-app-search-disabled` (diagnostic, source `6fb02c7dda3e318c`)
- Surface: SDK typescript
- Artifacts: none recorded
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised none, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: No exact Kimi 3.1 entry; whether K3.1 Pro is the requested model is unconfirmed.
- Evidence: first-task.config.ts: kimi-3.1 has catalogId null on openrouter; nearest catalog entries: moonshotai/kimi-k3.1-pro, moonshotai/kimi-k3
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row named-app-search-disabled__staging__sdk-typescript__kimi-3.1__t1 --mode record`

<a id="row-named-capability-lei__staging__sdk-typescript__haiku-5.5__t1"></a>

### `named-capability-lei__staging__sdk-typescript__haiku-5.5__t1`

- Status: passed
- Case: `named-capability-lei` (diagnostic, source `39161a8ce25ff30a`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 3 model calls, 2 tool calls, 36459 input and 664 output tokens, 14742 B of tool output
- Cost: USD 0.0040 subject (price-table) + USD 0.0000 judge = USD 0.0040
- Time: 6.6 s wall, 5.3 s to the first correct answer
- Trace: [../../../fixtures/named-capability-lei__staging__sdk-typescript__haiku-5.5__t1/trace.json](../../../fixtures/named-capability-lei__staging__sdk-typescript__haiku-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-capability-lei__staging__sdk-typescript__haiku-5.5__t1 --mode record`

<a id="row-named-capability-lei__staging__sdk-typescript__sonnet-5.5__t1"></a>

### `named-capability-lei__staging__sdk-typescript__sonnet-5.5__t1`

- Status: passed
- Case: `named-capability-lei` (diagnostic, source `39161a8ce25ff30a`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed `claude-sonnet-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 3 model calls, 2 tool calls, 36369 input and 557 output tokens, 14759 B of tool output
- Cost: USD 0.0783 subject (price-table) + USD 0.0000 judge = USD 0.0783
- Time: 8.5 s wall, 7.2 s to the first correct answer
- Trace: [../../../fixtures/named-capability-lei__staging__sdk-typescript__sonnet-5.5__t1/trace.json](../../../fixtures/named-capability-lei__staging__sdk-typescript__sonnet-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-capability-lei__staging__sdk-typescript__sonnet-5.5__t1 --mode record`

<a id="row-named-capability-lei__staging__sdk-typescript__opus-5.5__t1"></a>

### `named-capability-lei__staging__sdk-typescript__opus-5.5__t1`

- Status: passed
- Case: `named-capability-lei` (diagnostic, source `39161a8ce25ff30a`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed `claude-opus-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 3 model calls, 2 tool calls, 36364 input and 642 output tokens, 14742 B of tool output
- Cost: USD 0.1583 subject (price-table) + USD 0.0000 judge = USD 0.1583
- Time: 9.9 s wall, 8.7 s to the first correct answer
- Trace: [../../../fixtures/named-capability-lei__staging__sdk-typescript__opus-5.5__t1/trace.json](../../../fixtures/named-capability-lei__staging__sdk-typescript__opus-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-capability-lei__staging__sdk-typescript__opus-5.5__t1 --mode record`

<a id="row-named-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1"></a>

### `named-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1`

- Status: blocked (`model-not-listed`)
- Case: `named-capability-lei` (diagnostic, source `70e0d6a1ca169d70`)
- Surface: SDK typescript
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised none, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: GET /v1/models has no gpt-6.2-terra; the literal ID returns 404 model_not_found.
- Evidence: first-task.config.ts: gpt-6.2-terra has catalogId null on openai; nearest catalog entries: gpt-6.1-terra, gpt-5.6-terra
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row named-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1 --mode record`

<a id="row-named-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1"></a>

### `named-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1`

- Status: passed
- Case: `named-capability-lei` (diagnostic, source `39161a8ce25ff30a`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 3 model calls, 2 tool calls, 19135 input and 205 output tokens, 14775 B of tool output
- Cost: USD 0.0403 subject (price-table) + USD 0.0000 judge = USD 0.0403
- Time: 9.0 s wall, 7.8 s to the first correct answer
- Trace: [../../../fixtures/named-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json](../../../fixtures/named-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1 --mode record`

<a id="row-named-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1"></a>

### `named-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1`

- Status: passed
- Case: `named-capability-lei` (diagnostic, source `39161a8ce25ff30a`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed `gpt-6.2-astra`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 3 model calls, 2 tool calls, 19123 input and 200 output tokens, 14763 B of tool output
- Cost: USD 0.1610 subject (price-table) + USD 0.0000 judge = USD 0.1610
- Time: 10.3 s wall, 9.1 s to the first correct answer
- Trace: [../../../fixtures/named-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json](../../../fixtures/named-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1 --mode record`

<a id="row-named-capability-lei__staging__sdk-typescript__gemini-4-neon__t1"></a>

### `named-capability-lei__staging__sdk-typescript__gemini-4-neon__t1`

- Status: passed
- Case: `named-capability-lei` (diagnostic, source `39161a8ce25ff30a`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 3 model calls, 2 tool calls, 22144 input and 552 output tokens, 14758 B of tool output
- Cost: USD 0.0747 subject (price-table) + USD 0.0000 judge = USD 0.0747
- Time: 17.6 s wall, 16.5 s to the first correct answer
- Trace: [traces/named-capability-lei__staging__sdk-typescript__gemini-4-neon__t1.json](traces/named-capability-lei__staging__sdk-typescript__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row named-capability-lei__staging__sdk-typescript__gemini-4-neon__t1 --mode record`

<a id="row-named-capability-lei__staging__sdk-typescript__gemini-4-argon__t1"></a>

### `named-capability-lei__staging__sdk-typescript__gemini-4-argon__t1`

- Status: blocked (`model-unavailable`)
- Case: `named-capability-lei` (diagnostic, source `70e0d6a1ca169d70`)
- Surface: SDK typescript
- Artifacts: none recorded
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-argon`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: gemini-4-argon is listed and the provider refused it at inference (HTTP 404)
- Evidence: the preflight probe: ModelError model-not-found (HTTP 404) for gemini-4-argon: HTTP 404: This model models/gemini-4-argon is no longer available to new users. Please update your code to use models/gemini-4-carbon for the latest features and improvements. We recommend you to use the Interactions API (https://aistudio.google.com/docs/get-started).
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row named-capability-lei__staging__sdk-typescript__gemini-4-argon__t1 --mode record`

<a id="row-named-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1"></a>

### `named-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1`

- Status: passed
- Case: `named-capability-lei` (diagnostic, source `39161a8ce25ff30a`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 3 model calls, 2 tool calls, 23470 input and 635 output tokens, 14760 B of tool output
- Cost: USD 0.0021 subject (provider-reported) + USD 0.0000 judge = USD 0.0021
- Time: 7.5 s wall, 6.3 s to the first correct answer
- Trace: [../../../fixtures/named-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json](../../../fixtures/named-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1 --mode record`

<a id="row-named-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1"></a>

### `named-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1`

- Status: passed
- Case: `named-capability-lei` (diagnostic, source `39161a8ce25ff30a`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: zai-glm-5.4 (openrouter; requested `zai-glm-5.4`, advertised `z-ai/glm-5.4`, observed `z-ai/glm-5.4`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 3 model calls, 2 tool calls, 21542 input and 545 output tokens, 14757 B of tool output
- Cost: USD 0.0187 subject (provider-reported) + USD 0.0000 judge = USD 0.0187
- Time: 8.7 s wall, 6.4 s to the first correct answer
- Trace: [../../../fixtures/named-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1/trace.json](../../../fixtures/named-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1 --mode record`

<a id="row-named-capability-lei__staging__sdk-typescript__kimi-3.1__t1"></a>

### `named-capability-lei__staging__sdk-typescript__kimi-3.1__t1`

- Status: blocked (`model-ambiguous`)
- Case: `named-capability-lei` (diagnostic, source `70e0d6a1ca169d70`)
- Surface: SDK typescript
- Artifacts: none recorded
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised none, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: No exact Kimi 3.1 entry; whether K3.1 Pro is the requested model is unconfirmed.
- Evidence: first-task.config.ts: kimi-3.1 has catalogId null on openrouter; nearest catalog entries: moonshotai/kimi-k3.1-pro, moonshotai/kimi-k3
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row named-capability-lei__staging__sdk-typescript__kimi-3.1__t1 --mode record`

<a id="row-seed-cloudflare-guide__staging__sdk-typescript__haiku-5.5__t1"></a>

### `seed-cloudflare-guide__staging__sdk-typescript__haiku-5.5__t1`

- Status: failed
- Case: `seed-cloudflare-guide` (diagnostic, source `127f62940aae5dfa`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 fail; first failed operation: T1 `COMPOSIO_REMOTE_WORKBENCH failed`
- Failed checks:
  - T1 `called-expected-tool`: none of CLOUDFLARE_DOCS_MCP_MIGRATE_PAGES_TO_WORKERS_GUIDE was called
  - T1 `executed`: the expected tool never ran
  - T1 `record-matches-expectation`: no record was retrieved
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 4)
  - T1 `answer-agrees-with-payload`: no payload to compare the answer with
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 3 model calls, 2 tool calls, 28498 input and 999 output tokens, 1465 B of tool output
- Cost: USD 0.0033 subject (price-table) + USD 0.0000 judge = USD 0.0033
- Time: 13.2 s wall
- Trace: [../../../fixtures/seed-cloudflare-guide__staging__sdk-typescript__haiku-5.5__t1/trace.json](../../../fixtures/seed-cloudflare-guide__staging__sdk-typescript__haiku-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row seed-cloudflare-guide__staging__sdk-typescript__haiku-5.5__t1 --mode record`

<a id="row-seed-cloudflare-guide__staging__sdk-typescript__no-model__t1"></a>

### `seed-cloudflare-guide__staging__sdk-typescript__no-model__t1`

- Status: passed
- Case: `seed-cloudflare-guide` (diagnostic, source `127f62940aae5dfa`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: none
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer not reached
- Dependencies: model none, backend real, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 12666 B of tool output
- Cost: USD 0.0000 subject (no-model) + USD 0.0000 judge = USD 0.0000
- Time: 1.7 s wall, 0.5 s to the first correct answer
- Trace: [../../../fixtures/seed-cloudflare-guide__staging__sdk-typescript__no-model__t1/trace.json](../../../fixtures/seed-cloudflare-guide__staging__sdk-typescript__no-model__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row seed-cloudflare-guide__staging__sdk-typescript__no-model__t1 --mode record`

<a id="row-seed-cloudflare-guide__staging__sdk-python-sync__haiku-5.5__t1"></a>

### `seed-cloudflare-guide__staging__sdk-python-sync__haiku-5.5__t1`

- Status: passed
- Case: `seed-cloudflare-guide` (diagnostic, source `127f62940aae5dfa`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 3 model calls, 2 tool calls, 34064 input and 987 output tokens, 15829 B of tool output
- Cost: USD 0.0039 subject (price-table) + USD 0.0000 judge = USD 0.0039
- Time: 11.9 s wall, 8.0 s to the first correct answer
- Trace: [../../../fixtures/seed-cloudflare-guide__staging__sdk-python-sync__haiku-5.5__t1/trace.json](../../../fixtures/seed-cloudflare-guide__staging__sdk-python-sync__haiku-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row seed-cloudflare-guide__staging__sdk-python-sync__haiku-5.5__t1 --mode record`

<a id="row-seed-cloudflare-guide__staging__sdk-python-sync__no-model__t1"></a>

### `seed-cloudflare-guide__staging__sdk-python-sync__no-model__t1`

- Status: passed
- Case: `seed-cloudflare-guide` (diagnostic, source `127f62940aae5dfa`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: none
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer not reached
- Dependencies: model none, backend real, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 12737 B of tool output
- Cost: USD 0.0000 subject (no-model) + USD 0.0000 judge = USD 0.0000
- Time: 4.0 s wall, 0.5 s to the first correct answer
- Trace: [../../../fixtures/seed-cloudflare-guide__staging__sdk-python-sync__no-model__t1/trace.json](../../../fixtures/seed-cloudflare-guide__staging__sdk-python-sync__no-model__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row seed-cloudflare-guide__staging__sdk-python-sync__no-model__t1 --mode record`

<a id="row-seed-cloudflare-guide__staging__sdk-python-async__haiku-5.5__t1"></a>

### `seed-cloudflare-guide__staging__sdk-python-async__haiku-5.5__t1`

- Status: failed
- Case: `seed-cloudflare-guide` (diagnostic, source `127f62940aae5dfa`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 fail; first failed operation: T1 `COMPOSIO_REMOTE_WORKBENCH failed`
- Failed checks:
  - T1 `called-expected-tool`: none of CLOUDFLARE_DOCS_MCP_MIGRATE_PAGES_TO_WORKERS_GUIDE was called
  - T1 `executed`: the expected tool never ran
  - T1 `record-matches-expectation`: no record was retrieved
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 4), COMPOSIO_REMOTE_BASH_TOOL (event 6)
  - T1 `answer-agrees-with-payload`: no payload to compare the answer with
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 4 model calls, 3 tool calls, 39229 input and 1042 output tokens, 2013 B of tool output
- Cost: USD 0.0044 subject (price-table) + USD 0.0000 judge = USD 0.0044
- Time: 15.7 s wall
- Trace: [../../../fixtures/seed-cloudflare-guide__staging__sdk-python-async__haiku-5.5__t1/trace.json](../../../fixtures/seed-cloudflare-guide__staging__sdk-python-async__haiku-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row seed-cloudflare-guide__staging__sdk-python-async__haiku-5.5__t1 --mode record`

<a id="row-seed-cloudflare-guide__staging__sdk-python-async__no-model__t1"></a>

### `seed-cloudflare-guide__staging__sdk-python-async__no-model__t1`

- Status: passed
- Case: `seed-cloudflare-guide` (diagnostic, source `127f62940aae5dfa`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: none
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer not reached
- Dependencies: model none, backend real, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 12737 B of tool output
- Cost: USD 0.0000 subject (no-model) + USD 0.0000 judge = USD 0.0000
- Time: 4.9 s wall, 0.5 s to the first correct answer
- Trace: [../../../fixtures/seed-cloudflare-guide__staging__sdk-python-async__no-model__t1/trace.json](../../../fixtures/seed-cloudflare-guide__staging__sdk-python-async__no-model__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row seed-cloudflare-guide__staging__sdk-python-async__no-model__t1 --mode record`

<a id="row-seed-gleif-apple__staging__sdk-typescript__haiku-5.5__t1"></a>

### `seed-gleif-apple__staging__sdk-typescript__haiku-5.5__t1`

- Status: passed
- Case: `seed-gleif-apple` (diagnostic, source `3e2cdb878fb4b447`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 3 model calls, 2 tool calls, 36521 input and 766 output tokens, 14759 B of tool output
- Cost: USD 0.0040 subject (price-table) + USD 0.0000 judge = USD 0.0040
- Time: 6.7 s wall, 5.5 s to the first correct answer
- Trace: [../../../fixtures/seed-gleif-apple__staging__sdk-typescript__haiku-5.5__t1/trace.json](../../../fixtures/seed-gleif-apple__staging__sdk-typescript__haiku-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row seed-gleif-apple__staging__sdk-typescript__haiku-5.5__t1 --mode record`

<a id="row-seed-gleif-apple__staging__sdk-typescript__no-model__t1"></a>

### `seed-gleif-apple__staging__sdk-typescript__no-model__t1`

- Status: passed
- Case: `seed-gleif-apple` (diagnostic, source `3e2cdb878fb4b447`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: none
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer not reached
- Dependencies: model none, backend real, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 7066 B of tool output
- Cost: USD 0.0000 subject (no-model) + USD 0.0000 judge = USD 0.0000
- Time: 5.4 s wall, 0.8 s to the first correct answer
- Trace: [../../../fixtures/seed-gleif-apple__staging__sdk-typescript__no-model__t1/trace.json](../../../fixtures/seed-gleif-apple__staging__sdk-typescript__no-model__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row seed-gleif-apple__staging__sdk-typescript__no-model__t1 --mode record`

<a id="row-seed-gleif-apple__staging__sdk-python-sync__haiku-5.5__t1"></a>

### `seed-gleif-apple__staging__sdk-python-sync__haiku-5.5__t1`

- Status: passed
- Case: `seed-gleif-apple` (diagnostic, source `3e2cdb878fb4b447`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 3 model calls, 2 tool calls, 37186 input and 731 output tokens, 15671 B of tool output
- Cost: USD 0.0041 subject (price-table) + USD 0.0000 judge = USD 0.0041
- Time: 9.9 s wall, 5.8 s to the first correct answer
- Trace: [../../../fixtures/seed-gleif-apple__staging__sdk-python-sync__haiku-5.5__t1/trace.json](../../../fixtures/seed-gleif-apple__staging__sdk-python-sync__haiku-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row seed-gleif-apple__staging__sdk-python-sync__haiku-5.5__t1 --mode record`

<a id="row-seed-gleif-apple__staging__sdk-python-sync__no-model__t1"></a>

### `seed-gleif-apple__staging__sdk-python-sync__no-model__t1`

- Status: passed
- Case: `seed-gleif-apple` (diagnostic, source `3e2cdb878fb4b447`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: none
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer not reached
- Dependencies: model none, backend real, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 7522 B of tool output
- Cost: USD 0.0000 subject (no-model) + USD 0.0000 judge = USD 0.0000
- Time: 4.5 s wall, 0.7 s to the first correct answer
- Trace: [../../../fixtures/seed-gleif-apple__staging__sdk-python-sync__no-model__t1/trace.json](../../../fixtures/seed-gleif-apple__staging__sdk-python-sync__no-model__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row seed-gleif-apple__staging__sdk-python-sync__no-model__t1 --mode record`

<a id="row-seed-gleif-apple__staging__sdk-python-async__haiku-5.5__t1"></a>

### `seed-gleif-apple__staging__sdk-python-async__haiku-5.5__t1`

- Status: passed
- Case: `seed-gleif-apple` (diagnostic, source `3e2cdb878fb4b447`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 3 model calls, 2 tool calls, 37155 input and 766 output tokens, 15694 B of tool output
- Cost: USD 0.0041 subject (price-table) + USD 0.0000 judge = USD 0.0041
- Time: 11.4 s wall, 5.7 s to the first correct answer
- Trace: [../../../fixtures/seed-gleif-apple__staging__sdk-python-async__haiku-5.5__t1/trace.json](../../../fixtures/seed-gleif-apple__staging__sdk-python-async__haiku-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row seed-gleif-apple__staging__sdk-python-async__haiku-5.5__t1 --mode record`

<a id="row-seed-gleif-apple__staging__sdk-python-async__no-model__t1"></a>

### `seed-gleif-apple__staging__sdk-python-async__no-model__t1`

- Status: passed
- Case: `seed-gleif-apple` (diagnostic, source `3e2cdb878fb4b447`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: none
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer not reached
- Dependencies: model none, backend real, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 7522 B of tool output
- Cost: USD 0.0000 subject (no-model) + USD 0.0000 judge = USD 0.0000
- Time: 5.5 s wall, 0.7 s to the first correct answer
- Trace: [../../../fixtures/seed-gleif-apple__staging__sdk-python-async__no-model__t1/trace.json](../../../fixtures/seed-gleif-apple__staging__sdk-python-async__no-model__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row seed-gleif-apple__staging__sdk-python-async__no-model__t1 --mode record`

<a id="row-seed-hn-8863__staging__sdk-typescript__haiku-5.5__t1"></a>

### `seed-hn-8863__staging__sdk-typescript__haiku-5.5__t1`

- Status: passed
- Case: `seed-hn-8863` (diagnostic, source `9083dc872d0d5139`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 4 model calls, 3 tool calls, 41552 input and 691 output tokens, 5273 B of tool output
- Cost: USD 0.0045 subject (price-table) + USD 0.0000 judge = USD 0.0045
- Time: 8.4 s wall, 7.1 s to the first correct answer
- Trace: [../../../fixtures/seed-hn-8863__staging__sdk-typescript__haiku-5.5__t1/trace.json](../../../fixtures/seed-hn-8863__staging__sdk-typescript__haiku-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row seed-hn-8863__staging__sdk-typescript__haiku-5.5__t1 --mode record`

<a id="row-seed-hn-8863__staging__sdk-typescript__no-model__t1"></a>

### `seed-hn-8863__staging__sdk-typescript__no-model__t1`

- Status: passed
- Case: `seed-hn-8863` (diagnostic, source `9083dc872d0d5139`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: none
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer not reached
- Dependencies: model none, backend real, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 597 B of tool output
- Cost: USD 0.0000 subject (no-model) + USD 0.0000 judge = USD 0.0000
- Time: 2.2 s wall, 0.7 s to the first correct answer
- Trace: [../../../fixtures/seed-hn-8863__staging__sdk-typescript__no-model__t1/trace.json](../../../fixtures/seed-hn-8863__staging__sdk-typescript__no-model__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row seed-hn-8863__staging__sdk-typescript__no-model__t1 --mode record`

<a id="row-seed-hn-8863__staging__sdk-python-sync__haiku-5.5__t1"></a>

### `seed-hn-8863__staging__sdk-python-sync__haiku-5.5__t1`

- Status: passed
- Case: `seed-hn-8863` (diagnostic, source `9083dc872d0d5139`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 4 model calls, 3 tool calls, 41763 input and 626 output tokens, 5678 B of tool output
- Cost: USD 0.0045 subject (price-table) + USD 0.0000 judge = USD 0.0045
- Time: 11.0 s wall, 6.5 s to the first correct answer
- Trace: [../../../fixtures/seed-hn-8863__staging__sdk-python-sync__haiku-5.5__t1/trace.json](../../../fixtures/seed-hn-8863__staging__sdk-python-sync__haiku-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row seed-hn-8863__staging__sdk-python-sync__haiku-5.5__t1 --mode record`

<a id="row-seed-hn-8863__staging__sdk-python-sync__no-model__t1"></a>

### `seed-hn-8863__staging__sdk-python-sync__no-model__t1`

- Status: passed
- Case: `seed-hn-8863` (diagnostic, source `9083dc872d0d5139`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: none
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer not reached
- Dependencies: model none, backend real, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 716 B of tool output
- Cost: USD 0.0000 subject (no-model) + USD 0.0000 judge = USD 0.0000
- Time: 10.2 s wall, 0.6 s to the first correct answer
- Trace: [../../../fixtures/seed-hn-8863__staging__sdk-python-sync__no-model__t1/trace.json](../../../fixtures/seed-hn-8863__staging__sdk-python-sync__no-model__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row seed-hn-8863__staging__sdk-python-sync__no-model__t1 --mode record`

<a id="row-seed-hn-8863__staging__sdk-python-async__haiku-5.5__t1"></a>

### `seed-hn-8863__staging__sdk-python-async__haiku-5.5__t1`

- Status: passed
- Case: `seed-hn-8863` (diagnostic, source `9083dc872d0d5139`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 4 model calls, 3 tool calls, 42005 input and 732 output tokens, 5678 B of tool output
- Cost: USD 0.0046 subject (price-table) + USD 0.0000 judge = USD 0.0046
- Time: 11.6 s wall, 6.7 s to the first correct answer
- Trace: [../../../fixtures/seed-hn-8863__staging__sdk-python-async__haiku-5.5__t1/trace.json](../../../fixtures/seed-hn-8863__staging__sdk-python-async__haiku-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row seed-hn-8863__staging__sdk-python-async__haiku-5.5__t1 --mode record`

<a id="row-seed-hn-8863__staging__sdk-python-async__no-model__t1"></a>

### `seed-hn-8863__staging__sdk-python-async__no-model__t1`

- Status: passed
- Case: `seed-hn-8863` (diagnostic, source `9083dc872d0d5139`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: none
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer not reached
- Dependencies: model none, backend real, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 716 B of tool output
- Cost: USD 0.0000 subject (no-model) + USD 0.0000 judge = USD 0.0000
- Time: 8.3 s wall, 0.5 s to the first correct answer
- Trace: [../../../fixtures/seed-hn-8863__staging__sdk-python-async__no-model__t1/trace.json](../../../fixtures/seed-hn-8863__staging__sdk-python-async__no-model__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row seed-hn-8863__staging__sdk-python-async__no-model__t1 --mode record`

<a id="row-unnamed-capability-lei__staging__sdk-typescript__haiku-5.5__t1"></a>

### `unnamed-capability-lei__staging__sdk-typescript__haiku-5.5__t1`

- Status: passed
- Case: `unnamed-capability-lei` (diagnostic, source `6ea1064b60f8afbe`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 3 model calls, 2 tool calls, 36488 input and 668 output tokens, 14759 B of tool output
- Cost: USD 0.0040 subject (price-table) + USD 0.0000 judge = USD 0.0040
- Time: 7.7 s wall, 6.5 s to the first correct answer
- Trace: [../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__haiku-5.5__t1/trace.json](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__haiku-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row unnamed-capability-lei__staging__sdk-typescript__haiku-5.5__t1 --mode record`

<a id="row-unnamed-capability-lei__staging__sdk-typescript__sonnet-5.5__t1"></a>

### `unnamed-capability-lei__staging__sdk-typescript__sonnet-5.5__t1`

- Status: passed
- Case: `unnamed-capability-lei` (diagnostic, source `6ea1064b60f8afbe`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed `claude-sonnet-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 3 model calls, 2 tool calls, 36335 input and 633 output tokens, 14743 B of tool output
- Cost: USD 0.0790 subject (price-table) + USD 0.0000 judge = USD 0.0790
- Time: 9.8 s wall, 8.5 s to the first correct answer
- Trace: [../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__sonnet-5.5__t1/trace.json](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__sonnet-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row unnamed-capability-lei__staging__sdk-typescript__sonnet-5.5__t1 --mode record`

<a id="row-unnamed-capability-lei__staging__sdk-typescript__opus-5.5__t1"></a>

### `unnamed-capability-lei__staging__sdk-typescript__opus-5.5__t1`

- Status: passed
- Case: `unnamed-capability-lei` (diagnostic, source `6ea1064b60f8afbe`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed `claude-opus-5-5`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 3 model calls, 2 tool calls, 36557 input and 697 output tokens, 14776 B of tool output
- Cost: USD 0.1602 subject (price-table) + USD 0.0000 judge = USD 0.1602
- Time: 10.7 s wall, 9.3 s to the first correct answer
- Trace: [../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__opus-5.5__t1/trace.json](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__opus-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row unnamed-capability-lei__staging__sdk-typescript__opus-5.5__t1 --mode record`

<a id="row-unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1"></a>

### `unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1`

- Status: blocked (`model-not-listed`)
- Case: `unnamed-capability-lei` (diagnostic, source `1ca4529001bbd937`)
- Surface: SDK typescript
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised none, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: GET /v1/models has no gpt-6.2-terra; the literal ID returns 404 model_not_found.
- Evidence: first-task.config.ts: gpt-6.2-terra has catalogId null on openai; nearest catalog entries: gpt-6.1-terra, gpt-5.6-terra
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1 --mode record`

<a id="row-unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1"></a>

### `unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1`

- Status: passed
- Case: `unnamed-capability-lei` (diagnostic, source `6ea1064b60f8afbe`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 3 model calls, 2 tool calls, 19139 input and 213 output tokens, 14803 B of tool output
- Cost: USD 0.0404 subject (price-table) + USD 0.0000 judge = USD 0.0404
- Time: 9.7 s wall, 8.5 s to the first correct answer
- Trace: [../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1 --mode record`

<a id="row-unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1"></a>

### `unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1`

- Status: passed
- Case: `unnamed-capability-lei` (diagnostic, source `6ea1064b60f8afbe`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed `gpt-6.2-astra`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 3 model calls, 2 tool calls, 19128 input and 219 output tokens, 14768 B of tool output
- Cost: USD 0.1618 subject (price-table) + USD 0.0000 judge = USD 0.1618
- Time: 12.3 s wall, 10.8 s to the first correct answer
- Trace: [../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1 --mode record`

<a id="row-unnamed-capability-lei__staging__sdk-typescript__gemini-4-neon__t1"></a>

### `unnamed-capability-lei__staging__sdk-typescript__gemini-4-neon__t1`

- Status: passed
- Case: `unnamed-capability-lei` (diagnostic, source `6ea1064b60f8afbe`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 3 model calls, 2 tool calls, 24794 input and 876 output tokens, 18581 B of tool output
- Cost: USD 0.0875 subject (price-table) + USD 0.0000 judge = USD 0.0875
- Time: 21.3 s wall, 20.1 s to the first correct answer
- Trace: [traces/unnamed-capability-lei__staging__sdk-typescript__gemini-4-neon__t1.json](traces/unnamed-capability-lei__staging__sdk-typescript__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row unnamed-capability-lei__staging__sdk-typescript__gemini-4-neon__t1 --mode record`

<a id="row-unnamed-capability-lei__staging__sdk-typescript__gemini-4-argon__t1"></a>

### `unnamed-capability-lei__staging__sdk-typescript__gemini-4-argon__t1`

- Status: blocked (`model-unavailable`)
- Case: `unnamed-capability-lei` (diagnostic, source `1ca4529001bbd937`)
- Surface: SDK typescript
- Artifacts: none recorded
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-argon`, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: gemini-4-argon is listed and the provider refused it at inference (HTTP 404)
- Evidence: the preflight probe: ModelError model-not-found (HTTP 404) for gemini-4-argon: HTTP 404: This model models/gemini-4-argon is no longer available to new users. Please update your code to use models/gemini-4-carbon for the latest features and improvements. We recommend you to use the Interactions API (https://aistudio.google.com/docs/get-started).
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row unnamed-capability-lei__staging__sdk-typescript__gemini-4-argon__t1 --mode record`

<a id="row-unnamed-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1"></a>

### `unnamed-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1`

- Status: passed
- Case: `unnamed-capability-lei` (diagnostic, source `6ea1064b60f8afbe`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 3 model calls, 2 tool calls, 23531 input and 717 output tokens, 14786 B of tool output
- Cost: USD 0.0068 subject (provider-reported) + USD 0.0000 judge = USD 0.0068
- Time: 9.1 s wall, 7.9 s to the first correct answer
- Trace: [../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row unnamed-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1 --mode record`

<a id="row-unnamed-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1"></a>

### `unnamed-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1`

- Status: passed
- Case: `unnamed-capability-lei` (diagnostic, source `6ea1064b60f8afbe`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: zai-glm-5.4 (openrouter; requested `zai-glm-5.4`, advertised `z-ai/glm-5.4`, observed `z-ai/glm-5.4`)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 3 model calls, 2 tool calls, 21633 input and 610 output tokens, 14683 B of tool output
- Cost: USD 0.0190 subject (provider-reported) + USD 0.0000 judge = USD 0.0190
- Time: 7.3 s wall, 6.1 s to the first correct answer
- Trace: [../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1/trace.json](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row unnamed-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1 --mode record`

<a id="row-unnamed-capability-lei__staging__sdk-typescript__kimi-3.1__t1"></a>

### `unnamed-capability-lei__staging__sdk-typescript__kimi-3.1__t1`

- Status: blocked (`model-ambiguous`)
- Case: `unnamed-capability-lei` (diagnostic, source `1ca4529001bbd937`)
- Surface: SDK typescript
- Artifacts: none recorded
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised none, observed none)
- Trial 1, mode record, batch `2026-12-03-live`, started 2026-12-03T19:38:10.757Z
- Turns: no graded turn
- Blocked: No exact Kimi 3.1 entry; whether K3.1 Pro is the requested model is unconfirmed.
- Evidence: first-task.config.ts: kimi-3.1 has catalogId null on openrouter; nearest catalog entries: moonshotai/kimi-k3.1-pro, moonshotai/kimi-k3
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row unnamed-capability-lei__staging__sdk-typescript__kimi-3.1__t1 --mode record`
