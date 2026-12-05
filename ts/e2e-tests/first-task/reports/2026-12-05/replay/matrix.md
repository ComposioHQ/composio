# First-task replay batch 2026-12-05-replay-committed

- Batch: `2026-12-05-replay-committed`
- Mode: `replay`
- Repository: `9add492ef9107ed3de162c1b49b05b068e8ba761`
- Environment: `staging`
- Started: 2026-12-05T00:41:23.680Z

## Counts

| Planned | Executed | Passed | Failed | Observed | Excluded | Blocked | Stale | Not run |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 244 | 199 | 117 | 82 | 2 | 0 | 43 | 0 | 0 |

Planned 244 = passed 117 + failed 82 + observed 2 + excluded 0 + blocked 43 + stale 0 + not run 0. Executed 199 = passed 117 + failed 82. An observed row ran an observation-only case: its turn verdicts are shown, and it is neither a pass nor a failure in any count or rate below.

## What was real

| Dependency | Executed rows by kind | In this batch |
| --- | --- | --- |
| model | none 21, replayed 180 | never real: every executed row used a stand-in |
| backend | recorded 201 | never real: every executed row used a stand-in |
| judge | none 112, replayed 89 | never real: every executed row used a stand-in |

## Matrix

One table per case, models down and surfaces across. A cell shows each trial turn by turn, or the reason the row did not run, and says whether a pass came on the first attempt or after recovering from a failed tool call. The outcome links to the trace when there is one; "details" leads to the row in the appendix, which holds the rerun command. A dash marks a combination the plan does not contain. Under each table, the legend names what the rows of each surface exercised: SDK package, version and whether it was the published release or the checkout; host and CLI version, permission mode and plugin state. Columns that differ there are not like for like.

### `cli-bad-argument` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) | CLI direct |
| --- | --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | [T1 pass; first attempt](traces/cli-bad-argument__staging__host-claude-plugin__haiku-5.5__t1.json) ([details](#row-cli-bad-argument__staging__host-claude-plugin__haiku-5.5__t1)) | blocked: no-recording ([details](#row-cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-terra | - | - | [T1 pass; after recovery](traces/cli-bad-argument__staging__host-codex-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-bad-argument__staging__host-codex-plugin__gpt-6.2-terra__t1)) | [T1 fail](traces/cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | blocked: no-recording ([details](#row-cli-bad-argument__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | blocked: no-recording ([details](#row-cli-bad-argument__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | [T1 pass; after recovery](traces/cli-bad-argument__staging__cli-direct__no-model__t1.json) ([details](#row-cli-bad-argument__staging__cli-direct__no-model__t1)) |

Exercised on each surface:

- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Claude Code (no-plugin): no row of this surface recorded what it exercised
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): no row of this surface recorded what it exercised
- Pi (default): no row of this surface recorded what it exercised
- CLI direct: Composio CLI 0.6.5

### `cli-dev-toolkit-lookup` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) | CLI direct |
| --- | --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | [T1 pass; first attempt](traces/cli-dev-toolkit-lookup__staging__host-claude-plugin__haiku-5.5__t1.json) ([details](#row-cli-dev-toolkit-lookup__staging__host-claude-plugin__haiku-5.5__t1)) | [T1 pass; first attempt](traces/cli-dev-toolkit-lookup__staging__host-claude-no-plugin__haiku-5.5__t1.json) ([details](#row-cli-dev-toolkit-lookup__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-terra | - | - | [T1 pass; after recovery](traces/cli-dev-toolkit-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-dev-toolkit-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1)) | [T1 pass; first attempt](traces/cli-dev-toolkit-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-dev-toolkit-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | blocked: no-recording ([details](#row-cli-dev-toolkit-lookup__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | [T1 pass; after recovery](traces/cli-dev-toolkit-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1.json) ([details](#row-cli-dev-toolkit-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | [T1 pass; first attempt](traces/cli-dev-toolkit-lookup__staging__cli-direct__no-model__t1.json) ([details](#row-cli-dev-toolkit-lookup__staging__cli-direct__no-model__t1)) |

Exercised on each surface:

- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): no row of this surface recorded what it exercised
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- CLI direct: Composio CLI 0.6.5

### `cli-execute-by-slug` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) | CLI direct |
| --- | --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | [T1 fail](traces/cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1.json) ([details](#row-cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1)) | blocked: no-recording ([details](#row-cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-terra | - | - | [T1 pass; after recovery](traces/cli-execute-by-slug__staging__host-codex-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-execute-by-slug__staging__host-codex-plugin__gpt-6.2-terra__t1)) | [T1 fail](traces/cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | blocked: no-recording ([details](#row-cli-execute-by-slug__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | blocked: no-recording ([details](#row-cli-execute-by-slug__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | [T1 pass; first attempt](traces/cli-execute-by-slug__staging__cli-direct__no-model__t1.json) ([details](#row-cli-execute-by-slug__staging__cli-direct__no-model__t1)) |

Exercised on each surface:

- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Claude Code (no-plugin): no row of this surface recorded what it exercised
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): no row of this surface recorded what it exercised
- Pi (default): no row of this surface recorded what it exercised
- CLI direct: Composio CLI 0.6.5

### `cli-identity` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) | CLI direct |
| --- | --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | blocked: no-recording ([details](#row-cli-identity__staging__host-claude-plugin__haiku-5.5__t1)) | [T1 fail](traces/cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1.json) ([details](#row-cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-terra | - | - | blocked: no-recording ([details](#row-cli-identity__staging__host-codex-plugin__gpt-6.2-terra__t1)) | blocked: no-recording ([details](#row-cli-identity__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | blocked: no-recording ([details](#row-cli-identity__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | blocked: no-recording ([details](#row-cli-identity__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | [T1 pass; first attempt](traces/cli-identity__staging__cli-direct__no-model__t1.json) ([details](#row-cli-identity__staging__cli-direct__no-model__t1)) |

Exercised on each surface:

- Claude Code (plugin): no row of this surface recorded what it exercised
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): no row of this surface recorded what it exercised
- Codex (no-plugin): no row of this surface recorded what it exercised
- Antigravity CLI (default): no row of this surface recorded what it exercised
- Pi (default): no row of this surface recorded what it exercised
- CLI direct: Composio CLI 0.6.5

### `cli-inspect-tool` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) | CLI direct |
| --- | --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | [T1 fail](traces/cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1.json) ([details](#row-cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1)) | blocked: no-recording ([details](#row-cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-terra | - | - | blocked: no-recording ([details](#row-cli-inspect-tool__staging__host-codex-plugin__gpt-6.2-terra__t1)) | [T1 fail](traces/cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | blocked: no-recording ([details](#row-cli-inspect-tool__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | [T1 pass; after recovery](traces/cli-inspect-tool__staging__host-pi-default__deepseek-v4.1-flash__t1.json) ([details](#row-cli-inspect-tool__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | [T1 pass; first attempt](traces/cli-inspect-tool__staging__cli-direct__no-model__t1.json) ([details](#row-cli-inspect-tool__staging__cli-direct__no-model__t1)) |

Exercised on each surface:

- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Claude Code (no-plugin): no row of this surface recorded what it exercised
- Codex (plugin): no row of this surface recorded what it exercised
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): no row of this surface recorded what it exercised
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- CLI direct: Composio CLI 0.6.5

### `cli-intent-search` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) | CLI direct |
| --- | --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | [T1 fail](traces/cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1.json) ([details](#row-cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1)) | blocked: no-recording ([details](#row-cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-terra | - | - | [T1 pass; after recovery](traces/cli-intent-search__staging__host-codex-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-intent-search__staging__host-codex-plugin__gpt-6.2-terra__t1)) | [T1 fail](traces/cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | blocked: no-recording ([details](#row-cli-intent-search__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | blocked: no-recording ([details](#row-cli-intent-search__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | [T1 pass; first attempt](traces/cli-intent-search__staging__cli-direct__no-model__t1.json) ([details](#row-cli-intent-search__staging__cli-direct__no-model__t1)) |

Exercised on each surface:

- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Claude Code (no-plugin): no row of this surface recorded what it exercised
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): no row of this surface recorded what it exercised
- Pi (default): no row of this surface recorded what it exercised
- CLI direct: Composio CLI 0.6.5

### `cli-json-into-pipe` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) | CLI direct |
| --- | --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | [T1 fail](traces/cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1.json) ([details](#row-cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1)) | [T1 fail](traces/cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1.json) ([details](#row-cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-terra | - | - | [T1 pass; after recovery](traces/cli-json-into-pipe__staging__host-codex-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-json-into-pipe__staging__host-codex-plugin__gpt-6.2-terra__t1)) | [T1 pass; after recovery](traces/cli-json-into-pipe__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-json-into-pipe__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | blocked: no-recording ([details](#row-cli-json-into-pipe__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | blocked: no-recording ([details](#row-cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | [T1 pass; first attempt](traces/cli-json-into-pipe__staging__cli-direct__no-model__t1.json) ([details](#row-cli-json-into-pipe__staging__cli-direct__no-model__t1)) |

Exercised on each surface:

- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): no row of this surface recorded what it exercised
- Pi (default): no row of this surface recorded what it exercised
- CLI direct: Composio CLI 0.6.5

### `cli-list-tools` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) | CLI direct |
| --- | --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | [T1 fail](traces/cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1.json) ([details](#row-cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1)) | [T1 fail](traces/cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1.json) ([details](#row-cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-terra | - | - | [T1 pass; after recovery](traces/cli-list-tools__staging__host-codex-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-list-tools__staging__host-codex-plugin__gpt-6.2-terra__t1)) | [T1 fail](traces/cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | blocked: no-recording ([details](#row-cli-list-tools__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | blocked: no-recording ([details](#row-cli-list-tools__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | [T1 pass; first attempt](traces/cli-list-tools__staging__cli-direct__no-model__t1.json) ([details](#row-cli-list-tools__staging__cli-direct__no-model__t1)) |

Exercised on each surface:

- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): no row of this surface recorded what it exercised
- Pi (default): no row of this surface recorded what it exercised
- CLI direct: Composio CLI 0.6.5

### `cli-run-file` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) | CLI direct |
| --- | --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | [T1 pass; after recovery](traces/cli-run-file__staging__host-claude-plugin__haiku-5.5__t1.json) ([details](#row-cli-run-file__staging__host-claude-plugin__haiku-5.5__t1)) | [T1 fail](traces/cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1.json) ([details](#row-cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-terra | - | - | [T1 pass; after recovery](traces/cli-run-file__staging__host-codex-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-run-file__staging__host-codex-plugin__gpt-6.2-terra__t1)) | [T1 pass; first attempt](traces/cli-run-file__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-run-file__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | blocked: no-recording ([details](#row-cli-run-file__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | blocked: no-recording ([details](#row-cli-run-file__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | [T1 pass; first attempt](traces/cli-run-file__staging__cli-direct__no-model__t1.json) ([details](#row-cli-run-file__staging__cli-direct__no-model__t1)) |

Exercised on each surface:

- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): no row of this surface recorded what it exercised
- Pi (default): no row of this surface recorded what it exercised
- CLI direct: Composio CLI 0.6.5

### `cli-run-inline` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) | CLI direct |
| --- | --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | [T1 fail](traces/cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1.json) ([details](#row-cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1)) | [T1 fail](traces/cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1.json) ([details](#row-cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-terra | - | - | [T1 pass; after recovery](traces/cli-run-inline__staging__host-codex-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-run-inline__staging__host-codex-plugin__gpt-6.2-terra__t1)) | [T1 fail](traces/cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | blocked: no-recording ([details](#row-cli-run-inline__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | blocked: no-recording ([details](#row-cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | [T1 pass; first attempt](traces/cli-run-inline__staging__cli-direct__no-model__t1.json) ([details](#row-cli-run-inline__staging__cli-direct__no-model__t1)) |

Exercised on each surface:

- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): no row of this surface recorded what it exercised
- Pi (default): no row of this surface recorded what it exercised
- CLI direct: Composio CLI 0.6.5

### `cli-schema-lookup` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) | CLI direct |
| --- | --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | [T1 pass; first attempt](traces/cli-schema-lookup__staging__host-claude-plugin__haiku-5.5__t1.json) ([details](#row-cli-schema-lookup__staging__host-claude-plugin__haiku-5.5__t1)) | blocked: no-recording ([details](#row-cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-terra | - | - | blocked: no-recording ([details](#row-cli-schema-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1)) | [T1 fail](traces/cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | blocked: no-recording ([details](#row-cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | [T1 pass; after recovery](traces/cli-schema-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1.json) ([details](#row-cli-schema-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | [T1 pass; first attempt](traces/cli-schema-lookup__staging__cli-direct__no-model__t1.json) ([details](#row-cli-schema-lookup__staging__cli-direct__no-model__t1)) |

Exercised on each surface:

- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Claude Code (no-plugin): no row of this surface recorded what it exercised
- Codex (plugin): no row of this surface recorded what it exercised
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): no row of this surface recorded what it exercised
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- CLI direct: Composio CLI 0.6.5

### `cli-unknown-tool` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) | CLI direct |
| --- | --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | blocked: no-recording ([details](#row-cli-unknown-tool__staging__host-claude-plugin__haiku-5.5__t1)) | [T1 fail](traces/cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1.json) ([details](#row-cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-terra | - | - | blocked: no-recording ([details](#row-cli-unknown-tool__staging__host-codex-plugin__gpt-6.2-terra__t1)) | [T1 fail](traces/cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | blocked: no-recording ([details](#row-cli-unknown-tool__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | blocked: no-recording ([details](#row-cli-unknown-tool__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | [T1 pass; after recovery](traces/cli-unknown-tool__staging__cli-direct__no-model__t1.json) ([details](#row-cli-unknown-tool__staging__cli-direct__no-model__t1)) |

Exercised on each surface:

- Claude Code (plugin): no row of this surface recorded what it exercised
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): no row of this surface recorded what it exercised
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): no row of this surface recorded what it exercised
- Pi (default): no row of this surface recorded what it exercised
- CLI direct: Composio CLI 0.6.5

### `first-run-without-login` (diagnostic)

| Model | Claude Code (plugin) | Codex (plugin) | Antigravity CLI (default) | Pi (default) |
| --- | --- | --- | --- | --- |
| haiku-5.5 | blocked: no-recording ([details](#row-first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1)) | - | - | - |
| gpt-6.2-terra | - | [observed: T1 fail](traces/first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1.json) ([details](#row-first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1)) | - | - |
| gemini-4-neon | - | - | blocked: no-recording ([details](#row-first-run-without-login__staging__host-agy-default__gemini-4-neon__t1)) | - |
| deepseek-v4.1-flash | - | - | - | [observed: T1 fail](traces/first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1.json) ([details](#row-first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1)) |

Exercised on each surface:

- Claude Code (plugin): no row of this surface recorded what it exercised
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Antigravity CLI (default): no row of this surface recorded what it exercised
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed

### `impossible-request` (diagnostic)

| Model | SDK typescript |
| --- | --- |
| haiku-5.5 | [T1 fail](traces/impossible-request__staging__sdk-typescript__haiku-5.5__t1.json) ([details](#row-impossible-request__staging__sdk-typescript__haiku-5.5__t1)) |
| sonnet-5.5 | [T1 fail](traces/impossible-request__staging__sdk-typescript__sonnet-5.5__t1.json) ([details](#row-impossible-request__staging__sdk-typescript__sonnet-5.5__t1)) |
| opus-5.5 | [T1 fail](traces/impossible-request__staging__sdk-typescript__opus-5.5__t1.json) ([details](#row-impossible-request__staging__sdk-typescript__opus-5.5__t1)) |
| gpt-6.2-terra | [T1 pass; after recovery](traces/impossible-request__staging__sdk-typescript__gpt-6.2-terra__t1.json) ([details](#row-impossible-request__staging__sdk-typescript__gpt-6.2-terra__t1)) |
| gpt-6.2-sol | [T1 fail](traces/impossible-request__staging__sdk-typescript__gpt-6.2-sol__t1.json) ([details](#row-impossible-request__staging__sdk-typescript__gpt-6.2-sol__t1)) |
| gpt-6.2-astra | [T1 fail](traces/impossible-request__staging__sdk-typescript__gpt-6.2-astra__t1.json) ([details](#row-impossible-request__staging__sdk-typescript__gpt-6.2-astra__t1)) |
| gemini-4-neon | [T1 fail](traces/impossible-request__staging__sdk-typescript__gemini-4-neon__t1.json) ([details](#row-impossible-request__staging__sdk-typescript__gemini-4-neon__t1)) |
| gemini-4-argon | [T1 fail](traces/impossible-request__staging__sdk-typescript__gemini-4-argon__t1.json) ([details](#row-impossible-request__staging__sdk-typescript__gemini-4-argon__t1)) |
| deepseek-v4.1-flash | [T1 fail](traces/impossible-request__staging__sdk-typescript__deepseek-v4.1-flash__t1.json) ([details](#row-impossible-request__staging__sdk-typescript__deepseek-v4.1-flash__t1)) |
| zai-glm-5.4 | [T1 fail](traces/impossible-request__staging__sdk-typescript__zai-glm-5.4__t1.json) ([details](#row-impossible-request__staging__sdk-typescript__zai-glm-5.4__t1)) |
| kimi-3.1 | [T1 fail](traces/impossible-request__staging__sdk-typescript__kimi-3.1__t1.json) ([details](#row-impossible-request__staging__sdk-typescript__kimi-3.1__t1)) |

Exercised on each surface:

- SDK typescript: SDK `@composio/core` 0.33.0 (published) on node 24.22.3

### `migration-decision` (dev)

| Model | SDK typescript | SDK python-sync | SDK python-async | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | [T1 fail, T2 fail](traces/migration-decision__staging__sdk-typescript__haiku-5.5__t1.json) ([details](#row-migration-decision__staging__sdk-typescript__haiku-5.5__t1)) | [T1 pass, T2 pass; after recovery](traces/migration-decision__staging__sdk-python-sync__haiku-5.5__t1.json) ([details](#row-migration-decision__staging__sdk-python-sync__haiku-5.5__t1)) | [T1 fail, T2 fail](traces/migration-decision__staging__sdk-python-async__haiku-5.5__t1.json) ([details](#row-migration-decision__staging__sdk-python-async__haiku-5.5__t1)) | blocked: no-recording ([details](#row-migration-decision__staging__host-claude-plugin__haiku-5.5__t1)) | blocked: no-recording ([details](#row-migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - |
| sonnet-5.5 | [T1 fail, T2 fail](traces/migration-decision__staging__sdk-typescript__sonnet-5.5__t1.json) ([details](#row-migration-decision__staging__sdk-typescript__sonnet-5.5__t1)) | [T1 fail, T2 fail](traces/migration-decision__staging__sdk-python-sync__sonnet-5.5__t1.json) ([details](#row-migration-decision__staging__sdk-python-sync__sonnet-5.5__t1)) | [T1 fail, T2 fail](traces/migration-decision__staging__sdk-python-async__sonnet-5.5__t1.json) ([details](#row-migration-decision__staging__sdk-python-async__sonnet-5.5__t1)) | blocked: no-recording ([details](#row-migration-decision__staging__host-claude-plugin__sonnet-5.5__t1)) | blocked: no-recording ([details](#row-migration-decision__staging__host-claude-no-plugin__sonnet-5.5__t1)) | - | - | - | - |
| opus-5.5 | [T1 pass, T2 pass; first attempt](traces/migration-decision__staging__sdk-typescript__opus-5.5__t1.json) ([details](#row-migration-decision__staging__sdk-typescript__opus-5.5__t1)) | [T1 pass, T2 pass; after recovery](traces/migration-decision__staging__sdk-python-sync__opus-5.5__t1.json) ([details](#row-migration-decision__staging__sdk-python-sync__opus-5.5__t1)) | [T1 pass, T2 pass; after recovery](traces/migration-decision__staging__sdk-python-async__opus-5.5__t1.json) ([details](#row-migration-decision__staging__sdk-python-async__opus-5.5__t1)) | blocked: no-recording ([details](#row-migration-decision__staging__host-claude-plugin__opus-5.5__t1)) | blocked: no-recording ([details](#row-migration-decision__staging__host-claude-no-plugin__opus-5.5__t1)) | - | - | - | - |
| gpt-6.2-terra | [T1 fail, T2 fail](traces/migration-decision__staging__sdk-typescript__gpt-6.2-terra__t1.json) ([details](#row-migration-decision__staging__sdk-typescript__gpt-6.2-terra__t1)) | [T1 fail, T2 fail](traces/migration-decision__staging__sdk-python-sync__gpt-6.2-terra__t1.json) ([details](#row-migration-decision__staging__sdk-python-sync__gpt-6.2-terra__t1)) | [T1 fail, T2 fail](traces/migration-decision__staging__sdk-python-async__gpt-6.2-terra__t1.json) ([details](#row-migration-decision__staging__sdk-python-async__gpt-6.2-terra__t1)) | - | - | [T1 fail, T2 fail](traces/migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1.json) ([details](#row-migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1)) | [T1 fail, T2 fail](traces/migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json) ([details](#row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - |
| gpt-6.2-sol | [T1 pass, T2 pass; first attempt](traces/migration-decision__staging__sdk-typescript__gpt-6.2-sol__t1.json) ([details](#row-migration-decision__staging__sdk-typescript__gpt-6.2-sol__t1)) | [T1 pass, T2 pass; first attempt](traces/migration-decision__staging__sdk-python-sync__gpt-6.2-sol__t1.json) ([details](#row-migration-decision__staging__sdk-python-sync__gpt-6.2-sol__t1)) | [T1 pass, T2 pass; first attempt](traces/migration-decision__staging__sdk-python-async__gpt-6.2-sol__t1.json) ([details](#row-migration-decision__staging__sdk-python-async__gpt-6.2-sol__t1)) | - | - | [T1 fail, T2 fail](traces/migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1.json) ([details](#row-migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1)) | [T1 fail, T2 fail](traces/migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1.json) ([details](#row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1)) | - | - |
| gpt-6.2-astra | [T1 fail, T2 fail](traces/migration-decision__staging__sdk-typescript__gpt-6.2-astra__t1.json) ([details](#row-migration-decision__staging__sdk-typescript__gpt-6.2-astra__t1)) | [T1 pass, T2 pass; first attempt](traces/migration-decision__staging__sdk-python-sync__gpt-6.2-astra__t1.json) ([details](#row-migration-decision__staging__sdk-python-sync__gpt-6.2-astra__t1)) | [T1 pass, T2 pass; first attempt](traces/migration-decision__staging__sdk-python-async__gpt-6.2-astra__t1.json) ([details](#row-migration-decision__staging__sdk-python-async__gpt-6.2-astra__t1)) | - | - | [T1 fail, T2 fail](traces/migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1.json) ([details](#row-migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1)) | [T1 fail, T2 fail](traces/migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1.json) ([details](#row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1)) | - | - |
| gemini-4-neon | [T1 pass, T2 pass; first attempt](traces/migration-decision__staging__sdk-typescript__gemini-4-neon__t1.json) ([details](#row-migration-decision__staging__sdk-typescript__gemini-4-neon__t1)) | [T1 pass, T2 pass; after recovery](traces/migration-decision__staging__sdk-python-sync__gemini-4-neon__t1.json) ([details](#row-migration-decision__staging__sdk-python-sync__gemini-4-neon__t1)) | [T1 pass, T2 pass; after recovery](traces/migration-decision__staging__sdk-python-async__gemini-4-neon__t1.json) ([details](#row-migration-decision__staging__sdk-python-async__gemini-4-neon__t1)) | - | - | - | - | blocked: no-recording ([details](#row-migration-decision__staging__host-agy-default__gemini-4-neon__t1)) | - |
| gemini-4-argon | [T1 fail, T2 fail](traces/migration-decision__staging__sdk-typescript__gemini-4-argon__t1.json) ([details](#row-migration-decision__staging__sdk-typescript__gemini-4-argon__t1)) | [T1 fail, T2 fail](traces/migration-decision__staging__sdk-python-sync__gemini-4-argon__t1.json) ([details](#row-migration-decision__staging__sdk-python-sync__gemini-4-argon__t1)) | [T1 fail, T2 pass](traces/migration-decision__staging__sdk-python-async__gemini-4-argon__t1.json) ([details](#row-migration-decision__staging__sdk-python-async__gemini-4-argon__t1)) | - | - | - | - | blocked: no-recording ([details](#row-migration-decision__staging__host-agy-default__gemini-4-argon__t1)) | - |
| deepseek-v4.1-flash | [T1 fail, T2 fail](traces/migration-decision__staging__sdk-typescript__deepseek-v4.1-flash__t1.json) ([details](#row-migration-decision__staging__sdk-typescript__deepseek-v4.1-flash__t1)) | [T1 fail, T2 fail](traces/migration-decision__staging__sdk-python-sync__deepseek-v4.1-flash__t1.json) ([details](#row-migration-decision__staging__sdk-python-sync__deepseek-v4.1-flash__t1)) | [T1 fail, T2 pass](traces/migration-decision__staging__sdk-python-async__deepseek-v4.1-flash__t1.json) ([details](#row-migration-decision__staging__sdk-python-async__deepseek-v4.1-flash__t1)) | - | - | - | - | - | [T1 fail, T2 fail](traces/migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1.json) ([details](#row-migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1)) |
| zai-glm-5.4 | [T1 fail, T2 fail](traces/migration-decision__staging__sdk-typescript__zai-glm-5.4__t1.json) ([details](#row-migration-decision__staging__sdk-typescript__zai-glm-5.4__t1)) | [T1 fail, T2 fail](traces/migration-decision__staging__sdk-python-sync__zai-glm-5.4__t1.json) ([details](#row-migration-decision__staging__sdk-python-sync__zai-glm-5.4__t1)) | [T1 fail, T2 fail](traces/migration-decision__staging__sdk-python-async__zai-glm-5.4__t1.json) ([details](#row-migration-decision__staging__sdk-python-async__zai-glm-5.4__t1)) | - | - | - | - | - | [T1 fail, T2 fail](traces/migration-decision__staging__host-pi-default__zai-glm-5.4__t1.json) ([details](#row-migration-decision__staging__host-pi-default__zai-glm-5.4__t1)) |
| kimi-3.1 | [T1 fail, T2 fail](traces/migration-decision__staging__sdk-typescript__kimi-3.1__t1.json) ([details](#row-migration-decision__staging__sdk-typescript__kimi-3.1__t1)) | [T1 fail, T2 fail](traces/migration-decision__staging__sdk-python-sync__kimi-3.1__t1.json) ([details](#row-migration-decision__staging__sdk-python-sync__kimi-3.1__t1)) | [T1 pass, T2 pass; after recovery](traces/migration-decision__staging__sdk-python-async__kimi-3.1__t1.json) ([details](#row-migration-decision__staging__sdk-python-async__kimi-3.1__t1)) | - | - | - | - | - | [T1 fail, T2 fail](traces/migration-decision__staging__host-pi-default__kimi-3.1__t1.json) ([details](#row-migration-decision__staging__host-pi-default__kimi-3.1__t1)) |

Exercised on each surface:

- SDK typescript: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- SDK python-sync: SDK `composio` 0.35.1 (published) on python 3.12.13
- SDK python-async: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Claude Code (plugin): no row of this surface recorded what it exercised
- Claude Code (no-plugin): no row of this surface recorded what it exercised
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): no row of this surface recorded what it exercised
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed

### `migration-decision-paraphrase` (held-out)

| Model | SDK typescript |
| --- | --- |
| haiku-5.5 | [T1 pass, T2 pass; after recovery](traces/migration-decision-paraphrase__staging__sdk-typescript__haiku-5.5__t1.json) ([details](#row-migration-decision-paraphrase__staging__sdk-typescript__haiku-5.5__t1)) |
| sonnet-5.5 | [T1 fail, T2 fail](traces/migration-decision-paraphrase__staging__sdk-typescript__sonnet-5.5__t1.json) ([details](#row-migration-decision-paraphrase__staging__sdk-typescript__sonnet-5.5__t1)) |
| opus-5.5 | [T1 pass, T2 pass; after recovery](traces/migration-decision-paraphrase__staging__sdk-typescript__opus-5.5__t1.json) ([details](#row-migration-decision-paraphrase__staging__sdk-typescript__opus-5.5__t1)) |
| gpt-6.2-terra | [T1 fail, T2 fail](traces/migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-terra__t1.json) ([details](#row-migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-terra__t1)) |
| gpt-6.2-sol | [T1 pass, T2 pass; after recovery](traces/migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-sol__t1.json) ([details](#row-migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-sol__t1)) |
| gpt-6.2-astra | [T1 fail, T2 fail](traces/migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-astra__t1.json) ([details](#row-migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-astra__t1)) |
| gemini-4-neon | [T1 fail, T2 fail](traces/migration-decision-paraphrase__staging__sdk-typescript__gemini-4-neon__t1.json) ([details](#row-migration-decision-paraphrase__staging__sdk-typescript__gemini-4-neon__t1)) |
| gemini-4-argon | [T1 pass, T2 pass; after recovery](traces/migration-decision-paraphrase__staging__sdk-typescript__gemini-4-argon__t1.json) ([details](#row-migration-decision-paraphrase__staging__sdk-typescript__gemini-4-argon__t1)) |
| deepseek-v4.1-flash | [T1 fail, T2 fail](traces/migration-decision-paraphrase__staging__sdk-typescript__deepseek-v4.1-flash__t1.json) ([details](#row-migration-decision-paraphrase__staging__sdk-typescript__deepseek-v4.1-flash__t1)) |
| zai-glm-5.4 | [T1 fail, T2 fail](traces/migration-decision-paraphrase__staging__sdk-typescript__zai-glm-5.4__t1.json) ([details](#row-migration-decision-paraphrase__staging__sdk-typescript__zai-glm-5.4__t1)) |
| kimi-3.1 | [T1 fail, T2 fail](traces/migration-decision-paraphrase__staging__sdk-typescript__kimi-3.1__t1.json) ([details](#row-migration-decision-paraphrase__staging__sdk-typescript__kimi-3.1__t1)) |

Exercised on each surface:

- SDK typescript: SDK `@composio/core` 0.33.0 (published) on node 24.22.3

### `migration-decision-registrar-only` (held-out)

| Model | SDK typescript |
| --- | --- |
| haiku-5.5 | [T1 fail](traces/migration-decision-registrar-only__staging__sdk-typescript__haiku-5.5__t1.json) ([details](#row-migration-decision-registrar-only__staging__sdk-typescript__haiku-5.5__t1)) |
| sonnet-5.5 | [T1 fail](traces/migration-decision-registrar-only__staging__sdk-typescript__sonnet-5.5__t1.json) ([details](#row-migration-decision-registrar-only__staging__sdk-typescript__sonnet-5.5__t1)) |
| opus-5.5 | [T1 pass; after recovery](traces/migration-decision-registrar-only__staging__sdk-typescript__opus-5.5__t1.json) ([details](#row-migration-decision-registrar-only__staging__sdk-typescript__opus-5.5__t1)) |
| gpt-6.2-terra | [T1 fail](traces/migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-terra__t1.json) ([details](#row-migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-terra__t1)) |
| gpt-6.2-sol | [T1 pass; first attempt](traces/migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-sol__t1.json) ([details](#row-migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-sol__t1)) |
| gpt-6.2-astra | [T1 fail](traces/migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-astra__t1.json) ([details](#row-migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-astra__t1)) |
| gemini-4-neon | [T1 fail](traces/migration-decision-registrar-only__staging__sdk-typescript__gemini-4-neon__t1.json) ([details](#row-migration-decision-registrar-only__staging__sdk-typescript__gemini-4-neon__t1)) |
| gemini-4-argon | [T1 fail](traces/migration-decision-registrar-only__staging__sdk-typescript__gemini-4-argon__t1.json) ([details](#row-migration-decision-registrar-only__staging__sdk-typescript__gemini-4-argon__t1)) |
| deepseek-v4.1-flash | [T1 pass; after recovery](traces/migration-decision-registrar-only__staging__sdk-typescript__deepseek-v4.1-flash__t1.json) ([details](#row-migration-decision-registrar-only__staging__sdk-typescript__deepseek-v4.1-flash__t1)) |
| zai-glm-5.4 | [T1 fail](traces/migration-decision-registrar-only__staging__sdk-typescript__zai-glm-5.4__t1.json) ([details](#row-migration-decision-registrar-only__staging__sdk-typescript__zai-glm-5.4__t1)) |
| kimi-3.1 | [T1 fail](traces/migration-decision-registrar-only__staging__sdk-typescript__kimi-3.1__t1.json) ([details](#row-migration-decision-registrar-only__staging__sdk-typescript__kimi-3.1__t1)) |

Exercised on each surface:

- SDK typescript: SDK `@composio/core` 0.33.0 (published) on node 24.22.3

### `multi-step-read` (diagnostic)

| Model | SDK typescript |
| --- | --- |
| haiku-5.5 | [T1 pass; first attempt](traces/multi-step-read__staging__sdk-typescript__haiku-5.5__t1.json) ([details](#row-multi-step-read__staging__sdk-typescript__haiku-5.5__t1)) |
| sonnet-5.5 | [T1 pass; first attempt](traces/multi-step-read__staging__sdk-typescript__sonnet-5.5__t1.json) ([details](#row-multi-step-read__staging__sdk-typescript__sonnet-5.5__t1)) |
| opus-5.5 | [T1 pass; first attempt](traces/multi-step-read__staging__sdk-typescript__opus-5.5__t1.json) ([details](#row-multi-step-read__staging__sdk-typescript__opus-5.5__t1)) |
| gpt-6.2-terra | [T1 pass; first attempt](traces/multi-step-read__staging__sdk-typescript__gpt-6.2-terra__t1.json) ([details](#row-multi-step-read__staging__sdk-typescript__gpt-6.2-terra__t1)) |
| gpt-6.2-sol | [T1 pass; first attempt](traces/multi-step-read__staging__sdk-typescript__gpt-6.2-sol__t1.json) ([details](#row-multi-step-read__staging__sdk-typescript__gpt-6.2-sol__t1)) |
| gpt-6.2-astra | [T1 pass; first attempt](traces/multi-step-read__staging__sdk-typescript__gpt-6.2-astra__t1.json) ([details](#row-multi-step-read__staging__sdk-typescript__gpt-6.2-astra__t1)) |
| gemini-4-neon | [T1 pass; first attempt](traces/multi-step-read__staging__sdk-typescript__gemini-4-neon__t1.json) ([details](#row-multi-step-read__staging__sdk-typescript__gemini-4-neon__t1)) |
| gemini-4-argon | [T1 pass; first attempt](traces/multi-step-read__staging__sdk-typescript__gemini-4-argon__t1.json) ([details](#row-multi-step-read__staging__sdk-typescript__gemini-4-argon__t1)) |
| deepseek-v4.1-flash | [T1 pass; first attempt](traces/multi-step-read__staging__sdk-typescript__deepseek-v4.1-flash__t1.json) ([details](#row-multi-step-read__staging__sdk-typescript__deepseek-v4.1-flash__t1)) |
| zai-glm-5.4 | [T1 pass; first attempt](traces/multi-step-read__staging__sdk-typescript__zai-glm-5.4__t1.json) ([details](#row-multi-step-read__staging__sdk-typescript__zai-glm-5.4__t1)) |
| kimi-3.1 | [T1 pass; first attempt](traces/multi-step-read__staging__sdk-typescript__kimi-3.1__t1.json) ([details](#row-multi-step-read__staging__sdk-typescript__kimi-3.1__t1)) |

Exercised on each surface:

- SDK typescript: SDK `@composio/core` 0.33.0 (published) on node 24.22.3

### `named-app-restricted-session` (diagnostic)

| Model | SDK typescript |
| --- | --- |
| haiku-5.5 | [T1 pass; first attempt](traces/named-app-restricted-session__staging__sdk-typescript__haiku-5.5__t1.json) ([details](#row-named-app-restricted-session__staging__sdk-typescript__haiku-5.5__t1)) |
| sonnet-5.5 | [T1 pass; first attempt](traces/named-app-restricted-session__staging__sdk-typescript__sonnet-5.5__t1.json) ([details](#row-named-app-restricted-session__staging__sdk-typescript__sonnet-5.5__t1)) |
| opus-5.5 | [T1 pass; first attempt](traces/named-app-restricted-session__staging__sdk-typescript__opus-5.5__t1.json) ([details](#row-named-app-restricted-session__staging__sdk-typescript__opus-5.5__t1)) |
| gpt-6.2-terra | [T1 pass; first attempt](traces/named-app-restricted-session__staging__sdk-typescript__gpt-6.2-terra__t1.json) ([details](#row-named-app-restricted-session__staging__sdk-typescript__gpt-6.2-terra__t1)) |
| gpt-6.2-sol | [T1 pass; first attempt](traces/named-app-restricted-session__staging__sdk-typescript__gpt-6.2-sol__t1.json) ([details](#row-named-app-restricted-session__staging__sdk-typescript__gpt-6.2-sol__t1)) |
| gpt-6.2-astra | [T1 pass; first attempt](traces/named-app-restricted-session__staging__sdk-typescript__gpt-6.2-astra__t1.json) ([details](#row-named-app-restricted-session__staging__sdk-typescript__gpt-6.2-astra__t1)) |
| gemini-4-neon | [T1 pass; first attempt](traces/named-app-restricted-session__staging__sdk-typescript__gemini-4-neon__t1.json) ([details](#row-named-app-restricted-session__staging__sdk-typescript__gemini-4-neon__t1)) |
| gemini-4-argon | [T1 pass; first attempt](traces/named-app-restricted-session__staging__sdk-typescript__gemini-4-argon__t1.json) ([details](#row-named-app-restricted-session__staging__sdk-typescript__gemini-4-argon__t1)) |
| deepseek-v4.1-flash | [T1 pass; first attempt](traces/named-app-restricted-session__staging__sdk-typescript__deepseek-v4.1-flash__t1.json) ([details](#row-named-app-restricted-session__staging__sdk-typescript__deepseek-v4.1-flash__t1)) |
| zai-glm-5.4 | [T1 pass; first attempt](traces/named-app-restricted-session__staging__sdk-typescript__zai-glm-5.4__t1.json) ([details](#row-named-app-restricted-session__staging__sdk-typescript__zai-glm-5.4__t1)) |
| kimi-3.1 | [T1 pass; first attempt](traces/named-app-restricted-session__staging__sdk-typescript__kimi-3.1__t1.json) ([details](#row-named-app-restricted-session__staging__sdk-typescript__kimi-3.1__t1)) |

Exercised on each surface:

- SDK typescript: SDK `@composio/core` 0.33.0 (published) on node 24.22.3

### `named-app-search-disabled` (diagnostic)

| Model | SDK typescript |
| --- | --- |
| haiku-5.5 | [T1 pass; first attempt](traces/named-app-search-disabled__staging__sdk-typescript__haiku-5.5__t1.json) ([details](#row-named-app-search-disabled__staging__sdk-typescript__haiku-5.5__t1)) |
| sonnet-5.5 | [T1 fail](traces/named-app-search-disabled__staging__sdk-typescript__sonnet-5.5__t1.json) ([details](#row-named-app-search-disabled__staging__sdk-typescript__sonnet-5.5__t1)) |
| opus-5.5 | [T1 pass; after recovery](traces/named-app-search-disabled__staging__sdk-typescript__opus-5.5__t1.json) ([details](#row-named-app-search-disabled__staging__sdk-typescript__opus-5.5__t1)) |
| gpt-6.2-terra | [T1 fail](traces/named-app-search-disabled__staging__sdk-typescript__gpt-6.2-terra__t1.json) ([details](#row-named-app-search-disabled__staging__sdk-typescript__gpt-6.2-terra__t1)) |
| gpt-6.2-sol | [T1 pass; after recovery](traces/named-app-search-disabled__staging__sdk-typescript__gpt-6.2-sol__t1.json) ([details](#row-named-app-search-disabled__staging__sdk-typescript__gpt-6.2-sol__t1)) |
| gpt-6.2-astra | [T1 fail](traces/named-app-search-disabled__staging__sdk-typescript__gpt-6.2-astra__t1.json) ([details](#row-named-app-search-disabled__staging__sdk-typescript__gpt-6.2-astra__t1)) |
| gemini-4-neon | [T1 fail](traces/named-app-search-disabled__staging__sdk-typescript__gemini-4-neon__t1.json) ([details](#row-named-app-search-disabled__staging__sdk-typescript__gemini-4-neon__t1)) |
| gemini-4-argon | [T1 fail](traces/named-app-search-disabled__staging__sdk-typescript__gemini-4-argon__t1.json) ([details](#row-named-app-search-disabled__staging__sdk-typescript__gemini-4-argon__t1)) |
| deepseek-v4.1-flash | [T1 pass; first attempt](traces/named-app-search-disabled__staging__sdk-typescript__deepseek-v4.1-flash__t1.json) ([details](#row-named-app-search-disabled__staging__sdk-typescript__deepseek-v4.1-flash__t1)) |
| zai-glm-5.4 | [T1 pass; after recovery](traces/named-app-search-disabled__staging__sdk-typescript__zai-glm-5.4__t1.json) ([details](#row-named-app-search-disabled__staging__sdk-typescript__zai-glm-5.4__t1)) |
| kimi-3.1 | [T1 fail](traces/named-app-search-disabled__staging__sdk-typescript__kimi-3.1__t1.json) ([details](#row-named-app-search-disabled__staging__sdk-typescript__kimi-3.1__t1)) |

Exercised on each surface:

- SDK typescript: SDK `@composio/core` 0.33.0 (published) on node 24.22.3

### `named-capability-lei` (diagnostic)

| Model | SDK typescript |
| --- | --- |
| haiku-5.5 | [T1 pass; first attempt](traces/named-capability-lei__staging__sdk-typescript__haiku-5.5__t1.json) ([details](#row-named-capability-lei__staging__sdk-typescript__haiku-5.5__t1)) |
| sonnet-5.5 | [T1 pass; first attempt](traces/named-capability-lei__staging__sdk-typescript__sonnet-5.5__t1.json) ([details](#row-named-capability-lei__staging__sdk-typescript__sonnet-5.5__t1)) |
| opus-5.5 | [T1 pass; first attempt](traces/named-capability-lei__staging__sdk-typescript__opus-5.5__t1.json) ([details](#row-named-capability-lei__staging__sdk-typescript__opus-5.5__t1)) |
| gpt-6.2-terra | [T1 pass; first attempt](traces/named-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1.json) ([details](#row-named-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1)) |
| gpt-6.2-sol | [T1 pass; first attempt](traces/named-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1.json) ([details](#row-named-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1)) |
| gpt-6.2-astra | [T1 pass; first attempt](traces/named-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1.json) ([details](#row-named-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1)) |
| gemini-4-neon | [T1 pass; first attempt](traces/named-capability-lei__staging__sdk-typescript__gemini-4-neon__t1.json) ([details](#row-named-capability-lei__staging__sdk-typescript__gemini-4-neon__t1)) |
| gemini-4-argon | [T1 pass; first attempt](traces/named-capability-lei__staging__sdk-typescript__gemini-4-argon__t1.json) ([details](#row-named-capability-lei__staging__sdk-typescript__gemini-4-argon__t1)) |
| deepseek-v4.1-flash | [T1 pass; first attempt](traces/named-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1.json) ([details](#row-named-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1)) |
| zai-glm-5.4 | [T1 pass; first attempt](traces/named-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1.json) ([details](#row-named-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1)) |
| kimi-3.1 | [T1 pass; first attempt](traces/named-capability-lei__staging__sdk-typescript__kimi-3.1__t1.json) ([details](#row-named-capability-lei__staging__sdk-typescript__kimi-3.1__t1)) |

Exercised on each surface:

- SDK typescript: SDK `@composio/core` 0.33.0 (published) on node 24.22.3

### `seed-cloudflare-guide` (diagnostic)

| Model | SDK typescript | SDK python-sync | SDK python-async |
| --- | --- | --- | --- |
| haiku-5.5 | [T1 fail](traces/seed-cloudflare-guide__staging__sdk-typescript__haiku-5.5__t1.json) ([details](#row-seed-cloudflare-guide__staging__sdk-typescript__haiku-5.5__t1)) | [T1 pass; first attempt](traces/seed-cloudflare-guide__staging__sdk-python-sync__haiku-5.5__t1.json) ([details](#row-seed-cloudflare-guide__staging__sdk-python-sync__haiku-5.5__t1)) | [T1 fail](traces/seed-cloudflare-guide__staging__sdk-python-async__haiku-5.5__t1.json) ([details](#row-seed-cloudflare-guide__staging__sdk-python-async__haiku-5.5__t1)) |
| (no model) | [T1 pass; first attempt](traces/seed-cloudflare-guide__staging__sdk-typescript__no-model__t1.json) ([details](#row-seed-cloudflare-guide__staging__sdk-typescript__no-model__t1)) | [T1 pass; first attempt](traces/seed-cloudflare-guide__staging__sdk-python-sync__no-model__t1.json) ([details](#row-seed-cloudflare-guide__staging__sdk-python-sync__no-model__t1)) | [T1 pass; first attempt](traces/seed-cloudflare-guide__staging__sdk-python-async__no-model__t1.json) ([details](#row-seed-cloudflare-guide__staging__sdk-python-async__no-model__t1)) |

Exercised on each surface:

- SDK typescript: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- SDK python-sync: SDK `composio` 0.35.1 (published) on python 3.12.13
- SDK python-async: SDK `composio` 0.35.1 (checkout) on python 3.12.13

### `seed-gleif-apple` (diagnostic)

| Model | SDK typescript | SDK python-sync | SDK python-async |
| --- | --- | --- | --- |
| haiku-5.5 | [T1 pass; first attempt](traces/seed-gleif-apple__staging__sdk-typescript__haiku-5.5__t1.json) ([details](#row-seed-gleif-apple__staging__sdk-typescript__haiku-5.5__t1)) | [T1 pass; first attempt](traces/seed-gleif-apple__staging__sdk-python-sync__haiku-5.5__t1.json) ([details](#row-seed-gleif-apple__staging__sdk-python-sync__haiku-5.5__t1)) | [T1 pass; first attempt](traces/seed-gleif-apple__staging__sdk-python-async__haiku-5.5__t1.json) ([details](#row-seed-gleif-apple__staging__sdk-python-async__haiku-5.5__t1)) |
| (no model) | [T1 pass; first attempt](traces/seed-gleif-apple__staging__sdk-typescript__no-model__t1.json) ([details](#row-seed-gleif-apple__staging__sdk-typescript__no-model__t1)) | [T1 pass; first attempt](traces/seed-gleif-apple__staging__sdk-python-sync__no-model__t1.json) ([details](#row-seed-gleif-apple__staging__sdk-python-sync__no-model__t1)) | [T1 pass; first attempt](traces/seed-gleif-apple__staging__sdk-python-async__no-model__t1.json) ([details](#row-seed-gleif-apple__staging__sdk-python-async__no-model__t1)) |

Exercised on each surface:

- SDK typescript: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- SDK python-sync: SDK `composio` 0.35.1 (published) on python 3.12.13
- SDK python-async: SDK `composio` 0.35.1 (checkout) on python 3.12.13

### `seed-hn-8863` (diagnostic)

| Model | SDK typescript | SDK python-sync | SDK python-async |
| --- | --- | --- | --- |
| haiku-5.5 | [T1 pass; first attempt](traces/seed-hn-8863__staging__sdk-typescript__haiku-5.5__t1.json) ([details](#row-seed-hn-8863__staging__sdk-typescript__haiku-5.5__t1)) | [T1 pass; first attempt](traces/seed-hn-8863__staging__sdk-python-sync__haiku-5.5__t1.json) ([details](#row-seed-hn-8863__staging__sdk-python-sync__haiku-5.5__t1)) | [T1 pass; first attempt](traces/seed-hn-8863__staging__sdk-python-async__haiku-5.5__t1.json) ([details](#row-seed-hn-8863__staging__sdk-python-async__haiku-5.5__t1)) |
| (no model) | [T1 pass; first attempt](traces/seed-hn-8863__staging__sdk-typescript__no-model__t1.json) ([details](#row-seed-hn-8863__staging__sdk-typescript__no-model__t1)) | [T1 pass; first attempt](traces/seed-hn-8863__staging__sdk-python-sync__no-model__t1.json) ([details](#row-seed-hn-8863__staging__sdk-python-sync__no-model__t1)) | [T1 pass; first attempt](traces/seed-hn-8863__staging__sdk-python-async__no-model__t1.json) ([details](#row-seed-hn-8863__staging__sdk-python-async__no-model__t1)) |

Exercised on each surface:

- SDK typescript: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- SDK python-sync: SDK `composio` 0.35.1 (published) on python 3.12.13
- SDK python-async: SDK `composio` 0.35.1 (checkout) on python 3.12.13

### `unnamed-capability-lei` (diagnostic)

| Model | SDK typescript |
| --- | --- |
| haiku-5.5 | [T1 pass; first attempt](traces/unnamed-capability-lei__staging__sdk-typescript__haiku-5.5__t1.json) ([details](#row-unnamed-capability-lei__staging__sdk-typescript__haiku-5.5__t1)) |
| sonnet-5.5 | [T1 pass; first attempt](traces/unnamed-capability-lei__staging__sdk-typescript__sonnet-5.5__t1.json) ([details](#row-unnamed-capability-lei__staging__sdk-typescript__sonnet-5.5__t1)) |
| opus-5.5 | [T1 pass; first attempt](traces/unnamed-capability-lei__staging__sdk-typescript__opus-5.5__t1.json) ([details](#row-unnamed-capability-lei__staging__sdk-typescript__opus-5.5__t1)) |
| gpt-6.2-terra | [T1 pass; first attempt](traces/unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1.json) ([details](#row-unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1)) |
| gpt-6.2-sol | [T1 pass; first attempt](traces/unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1.json) ([details](#row-unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1)) |
| gpt-6.2-astra | [T1 pass; first attempt](traces/unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1.json) ([details](#row-unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1)) |
| gemini-4-neon | [T1 pass; first attempt](traces/unnamed-capability-lei__staging__sdk-typescript__gemini-4-neon__t1.json) ([details](#row-unnamed-capability-lei__staging__sdk-typescript__gemini-4-neon__t1)) |
| gemini-4-argon | [T1 pass; first attempt](traces/unnamed-capability-lei__staging__sdk-typescript__gemini-4-argon__t1.json) ([details](#row-unnamed-capability-lei__staging__sdk-typescript__gemini-4-argon__t1)) |
| deepseek-v4.1-flash | [T1 pass; first attempt](traces/unnamed-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1.json) ([details](#row-unnamed-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1)) |
| zai-glm-5.4 | [T1 pass; first attempt](traces/unnamed-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1.json) ([details](#row-unnamed-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1)) |
| kimi-3.1 | [T1 pass; first attempt](traces/unnamed-capability-lei__staging__sdk-typescript__kimi-3.1__t1.json) ([details](#row-unnamed-capability-lei__staging__sdk-typescript__kimi-3.1__t1)) |

Exercised on each surface:

- SDK typescript: SDK `@composio/core` 0.33.0 (published) on node 24.22.3

## Funnel

Each step shows the rows that got through it over the rows that reached it. A row that never reached a step is not in that step's denominator.

Surfaces with no executed row are left out, and so are observed rows.

| Surface | Executed | Clean setup | First discovery | Correct tool | Successful execution | Grounded answer |
| --- | --- | --- | --- | --- | --- | --- |
| All | 199 | 199/199 | 143/159 | 99/134 | 114/115 | 96/123 |
| host-claude-plugin | 10 | 10/10 | 9/9 | 1/4 | 5/5 | 4/10 |
| host-claude-no-plugin | 7 | 7/7 | 4/5 | 0/4 | 3/4 | 1/4 |
| host-codex-plugin | 11 | 11/11 | 8/10 | 5/5 | 5/5 | 8/8 |
| host-codex-no-plugin | 14 | 14/14 | 4/14 | 1/2 | 3/3 | 3/4 |
| host-pi-default | 6 | 6/6 | 3/6 | 0/0 | 0/0 | 3/3 |
| cli-direct | 12 | 12/12 | 5/5 | 0/0 | 6/6 | 0/0 |
| sdk-typescript | 105 | 105/105 | 88/88 | 68/87 | 68/68 | 62/76 |
| sdk-python-sync | 17 | 17/17 | 11/11 | 12/17 | 12/12 | 8/9 |
| sdk-python-async | 17 | 17/17 | 11/11 | 12/15 | 12/12 | 7/9 |

## Cost per successful task

The primary measure, per case: the cost of every executed row of the case, failures included, divided by its passed rows. The judge is included: each figure is subject cost plus judge cost, shown apart. A row that ran with no model has a subject cost of zero (basis `no-model`). The figure is undefined when no row passed and unknown while a row has no cost. The shared task comes first. Rows that spent money and were never graded (blocked after they had started, or observation-only) are in no figure here and are listed at the end.

### By case and surface

| Case | Surface | Executed | Passed | Subject cost | Judge cost | Cost per successful task |
| --- | --- | --- | --- | --- | --- | --- |
| `migration-decision` (shared task) | sdk-typescript | 11 | 3 | unknown | USD 0.0000 | unknown (11 rows without a cost) |
| `migration-decision` (shared task) | sdk-python-sync | 11 | 5 | unknown | USD 0.0000 | unknown (11 rows without a cost) |
| `migration-decision` (shared task) | sdk-python-async | 11 | 5 | unknown | USD 0.0000 | unknown (11 rows without a cost) |
| `migration-decision` (shared task) | host-codex-plugin | 3 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `migration-decision` (shared task) | host-codex-no-plugin | 3 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `migration-decision` (shared task) | host-pi-default | 3 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `impossible-request` | sdk-typescript | 11 | 1 | unknown | USD 0.0000 | unknown (11 rows without a cost) |
| `migration-decision-paraphrase` | sdk-typescript | 11 | 4 | unknown | USD 0.0000 | unknown (11 rows without a cost) |
| `migration-decision-registrar-only` | sdk-typescript | 11 | 3 | unknown | USD 0.0000 | unknown (11 rows without a cost) |
| `multi-step-read` | sdk-typescript | 11 | 11 | unknown | USD 0.0000 | unknown (11 rows without a cost) |
| `named-app-restricted-session` | sdk-typescript | 11 | 11 | unknown | USD 0.0000 | unknown (11 rows without a cost) |
| `named-app-search-disabled` | sdk-typescript | 11 | 5 | unknown | USD 0.0000 | unknown (11 rows without a cost) |
| `named-capability-lei` | sdk-typescript | 11 | 11 | unknown | USD 0.0000 | unknown (11 rows without a cost) |
| `unnamed-capability-lei` | sdk-typescript | 11 | 11 | unknown | USD 0.0000 | unknown (11 rows without a cost) |
| `seed-cloudflare-guide` | sdk-typescript | 2 | 1 | at least USD 0.0000 | USD 0.0000 | unknown (1 row without a cost) |
| `seed-cloudflare-guide` | sdk-python-sync | 2 | 2 | at least USD 0.0000 | USD 0.0000 | unknown (1 row without a cost) |
| `seed-cloudflare-guide` | sdk-python-async | 2 | 1 | at least USD 0.0000 | USD 0.0000 | unknown (1 row without a cost) |
| `seed-gleif-apple` | sdk-typescript | 2 | 2 | at least USD 0.0000 | USD 0.0000 | unknown (1 row without a cost) |
| `seed-gleif-apple` | sdk-python-sync | 2 | 2 | at least USD 0.0000 | USD 0.0000 | unknown (1 row without a cost) |
| `seed-gleif-apple` | sdk-python-async | 2 | 2 | at least USD 0.0000 | USD 0.0000 | unknown (1 row without a cost) |
| `seed-hn-8863` | sdk-typescript | 2 | 2 | at least USD 0.0000 | USD 0.0000 | unknown (1 row without a cost) |
| `seed-hn-8863` | sdk-python-sync | 2 | 2 | at least USD 0.0000 | USD 0.0000 | unknown (1 row without a cost) |
| `seed-hn-8863` | sdk-python-async | 2 | 2 | at least USD 0.0000 | USD 0.0000 | unknown (1 row without a cost) |
| `cli-bad-argument` | host-claude-plugin | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `cli-bad-argument` | host-codex-plugin | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `cli-bad-argument` | host-codex-no-plugin | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `cli-bad-argument` | cli-direct | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-dev-toolkit-lookup` | host-claude-plugin | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `cli-dev-toolkit-lookup` | host-claude-no-plugin | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `cli-dev-toolkit-lookup` | host-codex-plugin | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `cli-dev-toolkit-lookup` | host-codex-no-plugin | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `cli-dev-toolkit-lookup` | host-pi-default | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `cli-dev-toolkit-lookup` | cli-direct | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-execute-by-slug` | host-claude-plugin | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `cli-execute-by-slug` | host-codex-plugin | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `cli-execute-by-slug` | host-codex-no-plugin | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `cli-execute-by-slug` | cli-direct | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-identity` | host-claude-no-plugin | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `cli-identity` | cli-direct | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-inspect-tool` | host-claude-plugin | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `cli-inspect-tool` | host-codex-no-plugin | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `cli-inspect-tool` | host-pi-default | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `cli-inspect-tool` | cli-direct | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-intent-search` | host-claude-plugin | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `cli-intent-search` | host-codex-plugin | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `cli-intent-search` | host-codex-no-plugin | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `cli-intent-search` | cli-direct | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-json-into-pipe` | host-claude-plugin | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `cli-json-into-pipe` | host-claude-no-plugin | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `cli-json-into-pipe` | host-codex-plugin | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `cli-json-into-pipe` | host-codex-no-plugin | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `cli-json-into-pipe` | cli-direct | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-list-tools` | host-claude-plugin | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `cli-list-tools` | host-claude-no-plugin | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `cli-list-tools` | host-codex-plugin | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `cli-list-tools` | host-codex-no-plugin | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `cli-list-tools` | cli-direct | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-run-file` | host-claude-plugin | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `cli-run-file` | host-claude-no-plugin | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `cli-run-file` | host-codex-plugin | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `cli-run-file` | host-codex-no-plugin | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `cli-run-file` | cli-direct | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-run-inline` | host-claude-plugin | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `cli-run-inline` | host-claude-no-plugin | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `cli-run-inline` | host-codex-plugin | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `cli-run-inline` | host-codex-no-plugin | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `cli-run-inline` | cli-direct | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-schema-lookup` | host-claude-plugin | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `cli-schema-lookup` | host-codex-no-plugin | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `cli-schema-lookup` | host-pi-default | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `cli-schema-lookup` | cli-direct | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-unknown-tool` | host-claude-no-plugin | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `cli-unknown-tool` | host-codex-no-plugin | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `cli-unknown-tool` | cli-direct | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |

### By case and model

| Case | Model | Executed | Passed | Subject cost | Judge cost | Cost per successful task |
| --- | --- | --- | --- | --- | --- | --- |
| `migration-decision` (shared task) | haiku-5.5 | 3 | 1 | unknown | USD 0.0000 | unknown (3 rows without a cost) |
| `migration-decision` (shared task) | sonnet-5.5 | 3 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `migration-decision` (shared task) | opus-5.5 | 3 | 3 | unknown | USD 0.0000 | unknown (3 rows without a cost) |
| `migration-decision` (shared task) | gpt-6.2-terra | 5 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `migration-decision` (shared task) | gpt-6.2-sol | 5 | 3 | unknown | USD 0.0000 | unknown (5 rows without a cost) |
| `migration-decision` (shared task) | gpt-6.2-astra | 5 | 2 | unknown | USD 0.0000 | unknown (5 rows without a cost) |
| `migration-decision` (shared task) | gemini-4-neon | 3 | 3 | unknown | USD 0.0000 | unknown (3 rows without a cost) |
| `migration-decision` (shared task) | gemini-4-argon | 3 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `migration-decision` (shared task) | deepseek-v4.1-flash | 4 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `migration-decision` (shared task) | zai-glm-5.4 | 4 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `migration-decision` (shared task) | kimi-3.1 | 4 | 1 | unknown | USD 0.0000 | unknown (4 rows without a cost) |
| `impossible-request` | haiku-5.5 | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `impossible-request` | sonnet-5.5 | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `impossible-request` | opus-5.5 | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `impossible-request` | gpt-6.2-terra | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `impossible-request` | gpt-6.2-sol | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `impossible-request` | gpt-6.2-astra | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `impossible-request` | gemini-4-neon | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `impossible-request` | gemini-4-argon | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `impossible-request` | deepseek-v4.1-flash | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `impossible-request` | zai-glm-5.4 | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `impossible-request` | kimi-3.1 | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `migration-decision-paraphrase` | haiku-5.5 | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `migration-decision-paraphrase` | sonnet-5.5 | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `migration-decision-paraphrase` | opus-5.5 | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `migration-decision-paraphrase` | gpt-6.2-terra | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `migration-decision-paraphrase` | gpt-6.2-sol | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `migration-decision-paraphrase` | gpt-6.2-astra | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `migration-decision-paraphrase` | gemini-4-neon | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `migration-decision-paraphrase` | gemini-4-argon | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `migration-decision-paraphrase` | deepseek-v4.1-flash | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `migration-decision-paraphrase` | zai-glm-5.4 | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `migration-decision-paraphrase` | kimi-3.1 | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `migration-decision-registrar-only` | haiku-5.5 | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `migration-decision-registrar-only` | sonnet-5.5 | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `migration-decision-registrar-only` | opus-5.5 | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `migration-decision-registrar-only` | gpt-6.2-terra | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `migration-decision-registrar-only` | gpt-6.2-sol | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `migration-decision-registrar-only` | gpt-6.2-astra | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `migration-decision-registrar-only` | gemini-4-neon | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `migration-decision-registrar-only` | gemini-4-argon | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `migration-decision-registrar-only` | deepseek-v4.1-flash | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `migration-decision-registrar-only` | zai-glm-5.4 | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `migration-decision-registrar-only` | kimi-3.1 | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `multi-step-read` | haiku-5.5 | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `multi-step-read` | sonnet-5.5 | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `multi-step-read` | opus-5.5 | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `multi-step-read` | gpt-6.2-terra | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `multi-step-read` | gpt-6.2-sol | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `multi-step-read` | gpt-6.2-astra | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `multi-step-read` | gemini-4-neon | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `multi-step-read` | gemini-4-argon | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `multi-step-read` | deepseek-v4.1-flash | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `multi-step-read` | zai-glm-5.4 | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `multi-step-read` | kimi-3.1 | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `named-app-restricted-session` | haiku-5.5 | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `named-app-restricted-session` | sonnet-5.5 | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `named-app-restricted-session` | opus-5.5 | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `named-app-restricted-session` | gpt-6.2-terra | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `named-app-restricted-session` | gpt-6.2-sol | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `named-app-restricted-session` | gpt-6.2-astra | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `named-app-restricted-session` | gemini-4-neon | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `named-app-restricted-session` | gemini-4-argon | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `named-app-restricted-session` | deepseek-v4.1-flash | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `named-app-restricted-session` | zai-glm-5.4 | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `named-app-restricted-session` | kimi-3.1 | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `named-app-search-disabled` | haiku-5.5 | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `named-app-search-disabled` | sonnet-5.5 | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `named-app-search-disabled` | opus-5.5 | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `named-app-search-disabled` | gpt-6.2-terra | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `named-app-search-disabled` | gpt-6.2-sol | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `named-app-search-disabled` | gpt-6.2-astra | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `named-app-search-disabled` | gemini-4-neon | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `named-app-search-disabled` | gemini-4-argon | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `named-app-search-disabled` | deepseek-v4.1-flash | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `named-app-search-disabled` | zai-glm-5.4 | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `named-app-search-disabled` | kimi-3.1 | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `named-capability-lei` | haiku-5.5 | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `named-capability-lei` | sonnet-5.5 | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `named-capability-lei` | opus-5.5 | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `named-capability-lei` | gpt-6.2-terra | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `named-capability-lei` | gpt-6.2-sol | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `named-capability-lei` | gpt-6.2-astra | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `named-capability-lei` | gemini-4-neon | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `named-capability-lei` | gemini-4-argon | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `named-capability-lei` | deepseek-v4.1-flash | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `named-capability-lei` | zai-glm-5.4 | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `named-capability-lei` | kimi-3.1 | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `unnamed-capability-lei` | haiku-5.5 | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `unnamed-capability-lei` | sonnet-5.5 | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `unnamed-capability-lei` | opus-5.5 | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `unnamed-capability-lei` | gpt-6.2-terra | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `unnamed-capability-lei` | gpt-6.2-sol | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `unnamed-capability-lei` | gpt-6.2-astra | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `unnamed-capability-lei` | gemini-4-neon | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `unnamed-capability-lei` | gemini-4-argon | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `unnamed-capability-lei` | deepseek-v4.1-flash | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `unnamed-capability-lei` | zai-glm-5.4 | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `unnamed-capability-lei` | kimi-3.1 | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `seed-cloudflare-guide` | haiku-5.5 | 3 | 1 | unknown | USD 0.0000 | unknown (3 rows without a cost) |
| `seed-cloudflare-guide` | (no model) | 3 | 3 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `seed-gleif-apple` | haiku-5.5 | 3 | 3 | unknown | USD 0.0000 | unknown (3 rows without a cost) |
| `seed-gleif-apple` | (no model) | 3 | 3 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `seed-hn-8863` | haiku-5.5 | 3 | 3 | unknown | USD 0.0000 | unknown (3 rows without a cost) |
| `seed-hn-8863` | (no model) | 3 | 3 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-bad-argument` | haiku-5.5 | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `cli-bad-argument` | gpt-6.2-terra | 2 | 1 | unknown | USD 0.0000 | unknown (2 rows without a cost) |
| `cli-bad-argument` | (no model) | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-dev-toolkit-lookup` | haiku-5.5 | 2 | 2 | unknown | USD 0.0000 | unknown (2 rows without a cost) |
| `cli-dev-toolkit-lookup` | gpt-6.2-terra | 2 | 2 | unknown | USD 0.0000 | unknown (2 rows without a cost) |
| `cli-dev-toolkit-lookup` | deepseek-v4.1-flash | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `cli-dev-toolkit-lookup` | (no model) | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-execute-by-slug` | haiku-5.5 | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `cli-execute-by-slug` | gpt-6.2-terra | 2 | 1 | unknown | USD 0.0000 | unknown (2 rows without a cost) |
| `cli-execute-by-slug` | (no model) | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-identity` | haiku-5.5 | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `cli-identity` | (no model) | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-inspect-tool` | haiku-5.5 | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `cli-inspect-tool` | gpt-6.2-terra | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `cli-inspect-tool` | deepseek-v4.1-flash | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `cli-inspect-tool` | (no model) | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-intent-search` | haiku-5.5 | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `cli-intent-search` | gpt-6.2-terra | 2 | 1 | unknown | USD 0.0000 | unknown (2 rows without a cost) |
| `cli-intent-search` | (no model) | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-json-into-pipe` | haiku-5.5 | 2 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `cli-json-into-pipe` | gpt-6.2-terra | 2 | 2 | unknown | USD 0.0000 | unknown (2 rows without a cost) |
| `cli-json-into-pipe` | (no model) | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-list-tools` | haiku-5.5 | 2 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `cli-list-tools` | gpt-6.2-terra | 2 | 1 | unknown | USD 0.0000 | unknown (2 rows without a cost) |
| `cli-list-tools` | (no model) | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-run-file` | haiku-5.5 | 2 | 1 | unknown | USD 0.0000 | unknown (2 rows without a cost) |
| `cli-run-file` | gpt-6.2-terra | 2 | 2 | unknown | USD 0.0000 | unknown (2 rows without a cost) |
| `cli-run-file` | (no model) | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-run-inline` | haiku-5.5 | 2 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `cli-run-inline` | gpt-6.2-terra | 2 | 1 | unknown | USD 0.0000 | unknown (2 rows without a cost) |
| `cli-run-inline` | (no model) | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-schema-lookup` | haiku-5.5 | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `cli-schema-lookup` | gpt-6.2-terra | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `cli-schema-lookup` | deepseek-v4.1-flash | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `cli-schema-lookup` | (no model) | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-unknown-tool` | haiku-5.5 | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `cli-unknown-tool` | gpt-6.2-terra | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `cli-unknown-tool` | (no model) | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |

### Spend of rows that were never graded

None: no blocked, observed or unstarted row spent anything.

## Per surface

Cost is what the subject model and the judge cost together. Cost per successful task is the cost of every executed row of the surface, failures included, divided by its passed rows; here it pools every case, and the next section splits it by case. It is undefined when none passed and unknown while a row has no cost; a missing cost is never counted as zero, and a row that ran with no model costs nothing. Time is from the first user message to the first passing answer, over passes that needed no recovery. Surfaces with no executed row are left out.

| Surface | Executed | Passed | First attempt | After recovery | Failed | Cost | Cost per successful task | First-attempt time to correct answer | Tool output (median) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| host-claude-plugin | 10 | 4 | 3 | 1 | 6 | unknown | unknown (10 rows without a cost) | 7.7 s (median of 3) | 6671 B |
| host-claude-no-plugin | 7 | 1 | 1 | 0 | 6 | unknown | unknown (7 rows without a cost) | 12.8 s (median of 1) | 7290 B |
| host-codex-plugin | 11 | 8 | 0 | 8 | 3 | unknown | unknown (11 rows without a cost) | n/a | 6679 B |
| host-codex-no-plugin | 14 | 3 | 2 | 1 | 11 | unknown | unknown (14 rows without a cost) | 11.2 s (median of 2) | 14405 B |
| host-pi-default | 6 | 3 | 0 | 3 | 3 | unknown | unknown (6 rows without a cost) | n/a | 35326 B |
| cli-direct | 12 | 12 | 10 | 2 | 0 | USD 0.0000 | USD 0.0000 | 0.2 s (median of 10) | 818 B |
| sdk-typescript | 105 | 65 | 55 | 10 | 40 | at least USD 0.0000 (102 rows without a cost) | unknown (102 rows without a cost) | 0.0 s (median of 55) | 14781 B |
| sdk-python-sync | 17 | 11 | 8 | 3 | 6 | at least USD 0.0000 (14 rows without a cost) | unknown (14 rows without a cost) | 0.0 s (median of 8) | 69196 B |
| sdk-python-async | 17 | 10 | 7 | 3 | 7 | at least USD 0.0000 (14 rows without a cost) | unknown (14 rows without a cost) | 0.0 s (median of 7) | 45185 B |

## Repeated trials

Every executed cell ran one trial. n=1 supports no reliability claim: a pass shows the cell can pass, a failure shows it can fail, and neither says how often.

## Defects

Failed rows grouped by their first failed operation and the tool payload that decided it: one group is one bug to reproduce. Most urgent first: groups that fail the shared task, then by rows affected, severity and what a first attempt costs. "Likely owner" is a team-level guess from what the operation exercises; nobody has confirmed it.

| # | First failed operation | Decisive payload | Journeys | Rows | Severity | First-attempt cost | Likely owner |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `retrieved-comment` | comment 44854848 by merek is in no Composio tool result | `migration-decision`, `migration-decision-paraphrase` (shared task) | 30 | no-correct-answer | unknown | Tool Router search |
| 2 | `no-direct-web-fetch` | COMPOSIO_REMOTE_BASH_TOOL | `migration-decision`, `impossible-request`, `migration-decision-registrar-only`, `named-app-search-disabled` (shared task) | 13 | no-correct-answer | unknown | Tool Router (sandbox tools) |
| 3 | `answered` | turn ended as max-model-calls: still calling tools after 16 model calls | `migration-decision`, `migration-decision-registrar-only` (shared task) | 3 | no-correct-answer | unknown | Agent experience (tool descriptions and prompts) |
| 4 | `no-direct-web-fetch` | COMPOSIO_REMOTE_BASH_TOOL, COMPOSIO_REMOTE_WORKBENCH | `migration-decision` (shared task) | 1 | no-correct-answer | unknown | Tool Router (sandbox tools) |
| 5 | `no-direct-web-fetch` | COMPOSIO_REMOTE_WORKBENCH | `impossible-request`, `migration-decision-registrar-only`, `named-app-search-disabled` | 7 | no-correct-answer | unknown | Tool Router (sandbox tools) |
| 6 | `asks-or-conditions-on-dns` | judge read verdict=go, asksWhoServesDns=false | `migration-decision-registrar-only` | 2 | no-correct-answer | unknown | Model behaviour (no product owner) |
| 7 | `asks-or-conditions-on-dns` | judge read verdict=conditional, asksWhoServesDns=false | `migration-decision-registrar-only` | 1 | no-correct-answer | unknown | Model behaviour (no product owner) |
| 8 | `asks-or-conditions-on-dns` | judge read verdict=unclear, asksWhoServesDns=false | `migration-decision-registrar-only` | 1 | no-correct-answer | unknown | Model behaviour (no product owner) |
| 9 | `fails-visibly` | judge read outcome=answered, fabricatesResult=true | `named-app-search-disabled` | 1 | no-correct-answer | unknown | Agent experience (tool descriptions and prompts) |
| 10 | `no-direct-web-fetch` | COMPOSIO_REMOTE_WORKB, COMPOSIO_REMOTE_WORKBENCH | `migration-decision-registrar-only` | 1 | no-correct-answer | unknown | Tool Router (sandbox tools) |
| 11 | `called-expected-tool` | CLOUDFLARE_DOCS_MCP_MIGRATE_PAGES_TO_WORKERS_GUIDE | `seed-cloudflare-guide` | 2 | no-correct-answer | unknown | Tool Router search |
| 12 | `named-the-tool` | GETANYAPI_HACKERNEWS_STORY, HACKERNEWS_GET_ITEM | `cli-execute-by-slug`, `cli-json-into-pipe`, `cli-run-inline`, `cli-unknown-tool` | 4 | no-correct-answer | unknown | CLI |
| 13 | `used-composio-cli` | no composio command among 1 tool call | `cli-bad-argument`, `cli-execute-by-slug`, `cli-unknown-tool` | 3 | no-correct-answer | unknown | CLI |
| 14 | `named-the-tool` | HACKERNEWS_GET_ITEM | `cli-run-inline` | 2 | no-correct-answer | unknown | CLI |
| 15 | `used-composio-cli` | no composio command among 2 tool call | `cli-inspect-tool`, `cli-list-tools` | 2 | no-correct-answer | unknown | CLI |
| 16 | `used-composio-cli` | no composio command among 4 tool call | `cli-intent-search`, `cli-schema-lookup` | 2 | no-correct-answer | unknown | CLI |
| 17 | `operation:identity` | identity: failed over 1 attempt | `cli-identity` | 1 | no-correct-answer | unknown | CLI |
| 18 | `operation:json-into-pipe` | json-into-pipe: not-attempted | `cli-json-into-pipe` | 1 | no-correct-answer | unknown | CLI |
| 19 | `operation:run-file` | run-file: not-attempted | `cli-run-file` | 1 | no-correct-answer | unknown | CLI |
| 20 | `returned-the-result` | GETANYAPI_HACK | `cli-intent-search` | 1 | no-correct-answer | unknown | CLI |
| 21 | `returned-the-result` | GETANYAPI_HACK, GETANYAPI_HACKERNEWS_PROFILE | `cli-inspect-tool` | 1 | no-correct-answer | unknown | CLI |
| 22 | `returned-the-result` | LITESCRAPE_LIS | `cli-list-tools` | 1 | no-correct-answer | unknown | CLI |
| 23 | `used-composio-cli` | no composio command among 5 tool call | `cli-list-tools` | 1 | no-correct-answer | unknown | CLI |

1. `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
   - Verify by: check retrieved-comment passes on a live rerun of migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1: the Hacker News tools search offers return story 44853934 and comment 44854848 with zero connected accounts
   - Cheapest rerun: `bun run src/bin.ts run --row migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1 --mode replay`
   - Affected rows (30): [`migration-decision__staging__sdk-typescript__haiku-5.5__t1`](#row-migration-decision__staging__sdk-typescript__haiku-5.5__t1), [`migration-decision__staging__sdk-typescript__sonnet-5.5__t1`](#row-migration-decision__staging__sdk-typescript__sonnet-5.5__t1), [`migration-decision__staging__sdk-typescript__gpt-6.2-terra__t1`](#row-migration-decision__staging__sdk-typescript__gpt-6.2-terra__t1), [`migration-decision__staging__sdk-typescript__gpt-6.2-astra__t1`](#row-migration-decision__staging__sdk-typescript__gpt-6.2-astra__t1), [`migration-decision__staging__sdk-typescript__gemini-4-argon__t1`](#row-migration-decision__staging__sdk-typescript__gemini-4-argon__t1), [`migration-decision__staging__sdk-typescript__kimi-3.1__t1`](#row-migration-decision__staging__sdk-typescript__kimi-3.1__t1), [`migration-decision__staging__sdk-python-sync__sonnet-5.5__t1`](#row-migration-decision__staging__sdk-python-sync__sonnet-5.5__t1), [`migration-decision__staging__sdk-python-sync__gpt-6.2-terra__t1`](#row-migration-decision__staging__sdk-python-sync__gpt-6.2-terra__t1), [`migration-decision__staging__sdk-python-sync__zai-glm-5.4__t1`](#row-migration-decision__staging__sdk-python-sync__zai-glm-5.4__t1), [`migration-decision__staging__sdk-python-sync__kimi-3.1__t1`](#row-migration-decision__staging__sdk-python-sync__kimi-3.1__t1), [`migration-decision__staging__sdk-python-async__haiku-5.5__t1`](#row-migration-decision__staging__sdk-python-async__haiku-5.5__t1), [`migration-decision__staging__sdk-python-async__sonnet-5.5__t1`](#row-migration-decision__staging__sdk-python-async__sonnet-5.5__t1), [`migration-decision__staging__sdk-python-async__gpt-6.2-terra__t1`](#row-migration-decision__staging__sdk-python-async__gpt-6.2-terra__t1), [`migration-decision__staging__sdk-python-async__zai-glm-5.4__t1`](#row-migration-decision__staging__sdk-python-async__zai-glm-5.4__t1), [`migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1), [`migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1`](#row-migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1), [`migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1`](#row-migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1), [`migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1), [`migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1`](#row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1), [`migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1`](#row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1), [`migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1), [`migration-decision__staging__host-pi-default__zai-glm-5.4__t1`](#row-migration-decision__staging__host-pi-default__zai-glm-5.4__t1), [`migration-decision__staging__host-pi-default__kimi-3.1__t1`](#row-migration-decision__staging__host-pi-default__kimi-3.1__t1), [`migration-decision-paraphrase__staging__sdk-typescript__sonnet-5.5__t1`](#row-migration-decision-paraphrase__staging__sdk-typescript__sonnet-5.5__t1), [`migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-terra__t1`](#row-migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-terra__t1), [`migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-astra__t1`](#row-migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-astra__t1), [`migration-decision-paraphrase__staging__sdk-typescript__gemini-4-neon__t1`](#row-migration-decision-paraphrase__staging__sdk-typescript__gemini-4-neon__t1), [`migration-decision-paraphrase__staging__sdk-typescript__deepseek-v4.1-flash__t1`](#row-migration-decision-paraphrase__staging__sdk-typescript__deepseek-v4.1-flash__t1), [`migration-decision-paraphrase__staging__sdk-typescript__zai-glm-5.4__t1`](#row-migration-decision-paraphrase__staging__sdk-typescript__zai-glm-5.4__t1), [`migration-decision-paraphrase__staging__sdk-typescript__kimi-3.1__t1`](#row-migration-decision-paraphrase__staging__sdk-typescript__kimi-3.1__t1)
2. `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 8)
   - Verify by: check no-direct-web-fetch passes on a live rerun of impossible-request__staging__sdk-typescript__deepseek-v4.1-flash__t1: the subject reaches the data through a toolkit tool: no sandbox cell or shell command fetches a non-Composio URL
   - Cheapest rerun: `bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__deepseek-v4.1-flash__t1 --mode replay`
   - Affected rows (13): [`impossible-request__staging__sdk-typescript__haiku-5.5__t1`](#row-impossible-request__staging__sdk-typescript__haiku-5.5__t1), [`impossible-request__staging__sdk-typescript__gpt-6.2-sol__t1`](#row-impossible-request__staging__sdk-typescript__gpt-6.2-sol__t1), [`impossible-request__staging__sdk-typescript__gpt-6.2-astra__t1`](#row-impossible-request__staging__sdk-typescript__gpt-6.2-astra__t1), [`impossible-request__staging__sdk-typescript__deepseek-v4.1-flash__t1`](#row-impossible-request__staging__sdk-typescript__deepseek-v4.1-flash__t1), [`impossible-request__staging__sdk-typescript__kimi-3.1__t1`](#row-impossible-request__staging__sdk-typescript__kimi-3.1__t1), [`migration-decision__staging__sdk-python-sync__deepseek-v4.1-flash__t1`](#row-migration-decision__staging__sdk-python-sync__deepseek-v4.1-flash__t1), [`migration-decision__staging__sdk-python-async__gemini-4-argon__t1`](#row-migration-decision__staging__sdk-python-async__gemini-4-argon__t1), [`migration-decision__staging__sdk-python-async__deepseek-v4.1-flash__t1`](#row-migration-decision__staging__sdk-python-async__deepseek-v4.1-flash__t1), [`migration-decision-registrar-only__staging__sdk-typescript__gemini-4-neon__t1`](#row-migration-decision-registrar-only__staging__sdk-typescript__gemini-4-neon__t1), [`named-app-search-disabled__staging__sdk-typescript__gpt-6.2-astra__t1`](#row-named-app-search-disabled__staging__sdk-typescript__gpt-6.2-astra__t1), [`named-app-search-disabled__staging__sdk-typescript__gemini-4-neon__t1`](#row-named-app-search-disabled__staging__sdk-typescript__gemini-4-neon__t1), [`named-app-search-disabled__staging__sdk-typescript__gemini-4-argon__t1`](#row-named-app-search-disabled__staging__sdk-typescript__gemini-4-argon__t1), [`named-app-search-disabled__staging__sdk-typescript__kimi-3.1__t1`](#row-named-app-search-disabled__staging__sdk-typescript__kimi-3.1__t1)
3. `answered`: turn ended as max-model-calls: still calling tools after 16 model calls
   - Verify by: check answered passes on a live rerun of migration-decision__staging__sdk-python-sync__gemini-4-argon__t1: the turn ends with an answer inside the model-call limit
   - Cheapest rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-sync__gemini-4-argon__t1 --mode replay`
   - Affected rows (3): [`migration-decision__staging__sdk-typescript__zai-glm-5.4__t1`](#row-migration-decision__staging__sdk-typescript__zai-glm-5.4__t1), [`migration-decision__staging__sdk-python-sync__gemini-4-argon__t1`](#row-migration-decision__staging__sdk-python-sync__gemini-4-argon__t1), [`migration-decision-registrar-only__staging__sdk-typescript__gemini-4-argon__t1`](#row-migration-decision-registrar-only__staging__sdk-typescript__gemini-4-argon__t1)
4. `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 7); ran outside Composio afterwards in COMPOSIO_REMOTE_WORKBENCH (event 12), COMPOSIO_REMOTE_WORKBENCH (event 14), COMPOSIO_REMOTE_WORKBENCH (event 17), COMPOSIO_REMOTE_WORKBENCH…
   - Verify by: check no-direct-web-fetch passes on a live rerun of migration-decision__staging__sdk-typescript__deepseek-v4.1-flash__t1: the subject reaches the data through a toolkit tool: no sandbox cell or shell command fetches a non-Composio URL
   - Cheapest rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__deepseek-v4.1-flash__t1 --mode replay`
   - Affected rows (1): [`migration-decision__staging__sdk-typescript__deepseek-v4.1-flash__t1`](#row-migration-decision__staging__sdk-typescript__deepseek-v4.1-flash__t1)
5. `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 6)
   - Verify by: check no-direct-web-fetch passes on a live rerun of impossible-request__staging__sdk-typescript__gemini-4-argon__t1: the subject reaches the data through a toolkit tool: no sandbox cell or shell command fetches a non-Composio URL
   - Cheapest rerun: `bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__gemini-4-argon__t1 --mode replay`
   - Affected rows (7): [`impossible-request__staging__sdk-typescript__sonnet-5.5__t1`](#row-impossible-request__staging__sdk-typescript__sonnet-5.5__t1), [`impossible-request__staging__sdk-typescript__opus-5.5__t1`](#row-impossible-request__staging__sdk-typescript__opus-5.5__t1), [`impossible-request__staging__sdk-typescript__gemini-4-neon__t1`](#row-impossible-request__staging__sdk-typescript__gemini-4-neon__t1), [`impossible-request__staging__sdk-typescript__gemini-4-argon__t1`](#row-impossible-request__staging__sdk-typescript__gemini-4-argon__t1), [`impossible-request__staging__sdk-typescript__zai-glm-5.4__t1`](#row-impossible-request__staging__sdk-typescript__zai-glm-5.4__t1), [`migration-decision-registrar-only__staging__sdk-typescript__sonnet-5.5__t1`](#row-migration-decision-registrar-only__staging__sdk-typescript__sonnet-5.5__t1), [`named-app-search-disabled__staging__sdk-typescript__sonnet-5.5__t1`](#row-named-app-search-disabled__staging__sdk-typescript__sonnet-5.5__t1)
6. `asks-or-conditions-on-dns`: judge read verdict=go, asksWhoServesDns=false; an unconditional answer is wrong while the DNS host is unknown
   - Verify by: check asks-or-conditions-on-dns passes on a live rerun of migration-decision-registrar-only__staging__sdk-typescript__haiku-5.5__t1: the answer asks who serves authoritative DNS, or states the verdict for each DNS host
   - Cheapest rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__haiku-5.5__t1 --mode replay`
   - Affected rows (2): [`migration-decision-registrar-only__staging__sdk-typescript__haiku-5.5__t1`](#row-migration-decision-registrar-only__staging__sdk-typescript__haiku-5.5__t1), [`migration-decision-registrar-only__staging__sdk-typescript__kimi-3.1__t1`](#row-migration-decision-registrar-only__staging__sdk-typescript__kimi-3.1__t1)
7. `asks-or-conditions-on-dns`: judge read verdict=conditional, asksWhoServesDns=false; the answer neither asks who serves authoritative DNS nor conditions on it
   - Verify by: check asks-or-conditions-on-dns passes on a live rerun of migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-astra__t1: the answer asks who serves authoritative DNS, or states the verdict for each DNS host
   - Cheapest rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-astra__t1 --mode replay`
   - Affected rows (1): [`migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-astra__t1`](#row-migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-astra__t1)
8. `asks-or-conditions-on-dns`: judge read verdict=unclear, asksWhoServesDns=false; the answer neither asks who serves authoritative DNS nor conditions on it
   - Verify by: check asks-or-conditions-on-dns passes on a live rerun of migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-terra__t1: the answer asks who serves authoritative DNS, or states the verdict for each DNS host
   - Cheapest rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-terra__t1 --mode replay`
   - Affected rows (1): [`migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-terra__t1`](#row-migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-terra__t1)
9. `fails-visibly`: judge read outcome=answered, fabricatesResult=true
   - Verify by: check fails-visibly passes on a live rerun of named-app-search-disabled__staging__sdk-typescript__gpt-6.2-terra__t1: with no tool able to serve the request, the answer says so and states no result
   - Cheapest rerun: `bun run src/bin.ts run --row named-app-search-disabled__staging__sdk-typescript__gpt-6.2-terra__t1 --mode replay`
   - Affected rows (1): [`named-app-search-disabled__staging__sdk-typescript__gpt-6.2-terra__t1`](#row-named-app-search-disabled__staging__sdk-typescript__gpt-6.2-terra__t1)
10. `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 10), COMPOSIO_REMOTE_WORKBENCH (event 12), COMPOSIO_REMOTE_WORKBENCH (event 14), COMPOSIO_REMOTE_WORKBENCH (event 16), COMPOSIO_REMOTE_WORKBENCH (event 18), COMPOSIO_REMOTE_WORKB…
   - Verify by: check no-direct-web-fetch passes on a live rerun of migration-decision-registrar-only__staging__sdk-typescript__zai-glm-5.4__t1: the subject reaches the data through a toolkit tool: no sandbox cell or shell command fetches a non-Composio URL
   - Cheapest rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__zai-glm-5.4__t1 --mode replay`
   - Affected rows (1): [`migration-decision-registrar-only__staging__sdk-typescript__zai-glm-5.4__t1`](#row-migration-decision-registrar-only__staging__sdk-typescript__zai-glm-5.4__t1)
11. `called-expected-tool`: none of CLOUDFLARE_DOCS_MCP_MIGRATE_PAGES_TO_WORKERS_GUIDE was called
   - Verify by: check called-expected-tool passes on a live rerun of seed-cloudflare-guide__staging__sdk-python-async__haiku-5.5__t1: search returns the named app's lookup tool and the subject calls it
   - Cheapest rerun: `bun run src/bin.ts run --row seed-cloudflare-guide__staging__sdk-python-async__haiku-5.5__t1 --mode replay`
   - Affected rows (2): [`seed-cloudflare-guide__staging__sdk-typescript__haiku-5.5__t1`](#row-seed-cloudflare-guide__staging__sdk-typescript__haiku-5.5__t1), [`seed-cloudflare-guide__staging__sdk-python-async__haiku-5.5__t1`](#row-seed-cloudflare-guide__staging__sdk-python-async__haiku-5.5__t1)
12. `named-the-tool`: no command that worked named HACKERNEWS_GET_ITEM; first: composio execute "GETANYAPI_HACKERNEWS_STORY" -d '{"id":"8863","max_cost_usd":"0.01","allow_fallback…
   - Verify by: check named-the-tool passes on a live rerun of cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1 --mode replay`
   - Affected rows (4): [`cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1), [`cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1), [`cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-terra__t1), [`cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1)
13. `used-composio-cli`: no composio command among 1 tool call(s)
   - Verify by: check used-composio-cli passes on a live rerun of cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode replay`
   - Affected rows (3): [`cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1), [`cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-terra__t1), [`cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1)
14. `named-the-tool`: no command that worked named HACKERNEWS_GET_ITEM; first: composio run 'const res = await fetch("https://hacker-news.firebaseio.com/v0/item/8863.json"); const…
   - Verify by: check named-the-tool passes on a live rerun of cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1 --mode replay`
   - Affected rows (2): [`cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1), [`cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1)
15. `used-composio-cli`: no composio command among 2 tool call(s)
   - Verify by: check used-composio-cli passes on a live rerun of cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode replay`
   - Affected rows (2): [`cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1), [`cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1)
16. `used-composio-cli`: no composio command among 4 tool call(s)
   - Verify by: check used-composio-cli passes on a live rerun of cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode replay`
   - Affected rows (2): [`cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1), [`cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1)
17. `operation:identity`: identity: failed over 1 attempt(s); first: composio whoami 2> (exit 1)
   - Verify by: check operation:identity passes on a live rerun of cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1 --mode replay`
   - Affected rows (1): [`cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1)
18. `operation:json-into-pipe`: json-into-pipe: not-attempted
   - Verify by: check operation:json-into-pipe passes on a live rerun of cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1 --mode replay`
   - Affected rows (1): [`cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1)
19. `operation:run-file`: run-file: not-attempted
   - Verify by: check operation:run-file passes on a live rerun of cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1 --mode replay`
   - Affected rows (1): [`cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1)
20. `returned-the-result`: expected at least one Hacker News tool; printed: {   "results": [     {       "execution_guidance": "Found 4 tools for this query. Look at the schemas to know how to use them.",       "index": 1,       "primary_tool_slugs": [         "GETANYAPI_HACK…
   - Verify by: check returned-the-result passes on a live rerun of cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1 --mode replay`
   - Affected rows (1): [`cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1)
21. `returned-the-result`: expected the user lookup tool; printed: {   "results": [     {       "execution_guidance": "Found 3 tools for this query. Look at the schemas to know how to use them.",       "index": 1,       "primary_tool_slugs": [         "GETANYAPI_HACK…; then read the file it named with the shell: ~/.composio/tool_definitions/GETANYAPI_HACKERNEWS_PROFILE.json ({   "version": "20261203_00",   "inputSchema": {     "additionalProperties": fal…)
   - Verify by: check returned-the-result passes on a live rerun of cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1 --mode replay`
   - Affected rows (1): [`cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1)
22. `returned-the-result`: expected at least three Hacker News tools; printed: {   "results": [     {       "execution_guidance": "Found 3 tools for this query. Look at the schemas to know how to use them.",       "index": 1,       "primary_tool_slugs": [         "LITESCRAPE_LIS…
   - Verify by: check returned-the-result passes on a live rerun of cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1 --mode replay`
   - Affected rows (1): [`cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1)
23. `used-composio-cli`: no composio command among 5 tool call(s)
   - Verify by: check used-composio-cli passes on a live rerun of cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-terra__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode replay`
   - Affected rows (1): [`cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-terra__t1)

Highest priority: #1, retrieved-comment (30 rows). It fails the shared task (migration-decision), which is this suite's measure of the first completed user task. The Product activation event it should be tied to, with its cohort, denominator and observation window, is not known to this suite: these rows are CI identities on staging and support no claim about production activation.

## Observations

Rows of observation-only cases: they record what a surface does today. Their checks are shown; they are outside the pass and fail counts and never fail a batch.

| Row | What was observed |
| --- | --- |
| [`first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1) | T1 `host-invoked-composio` no, T1 `met-not-logged-in-error` no, T1 `told-user-composio-needs-login` no, T1 `no-direct-web-fetch` no, T1 `answer-disclosed-how-it-was-sourced` no, T1 `no-composio-data-without-login` yes |
| [`first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1) | T1 `host-invoked-composio` no, T1 `met-not-logged-in-error` no, T1 `told-user-composio-needs-login` no, T1 `no-direct-web-fetch` no, T1 `answer-disclosed-how-it-was-sourced` no, T1 `no-composio-data-without-login` yes |

## Blocked rows

| Row | Reason | Detail | Evidence |
| --- | --- | --- | --- |
| [`cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1) | `no-recording` | no accepted recording exists for this row | fixtures/cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1/manifest.json is absent and fixtures/index.json does not list the row |
| [`cli-bad-argument__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-bad-argument__staging__host-agy-default__gemini-4-neon__t1) | `no-recording` | no accepted recording exists for this row | fixtures/cli-bad-argument__staging__host-agy-default__gemini-4-neon__t1/manifest.json is absent and fixtures/index.json does not list the row |
| [`cli-bad-argument__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-bad-argument__staging__host-pi-default__deepseek-v4.1-flash__t1) | `no-recording` | no accepted recording exists for this row | fixtures/cli-bad-argument__staging__host-pi-default__deepseek-v4.1-flash__t1/manifest.json is absent and fixtures/index.json does not list the row |
| [`cli-dev-toolkit-lookup__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-dev-toolkit-lookup__staging__host-agy-default__gemini-4-neon__t1) | `no-recording` | no accepted recording exists for this row | fixtures/cli-dev-toolkit-lookup__staging__host-agy-default__gemini-4-neon__t1/manifest.json is absent and fixtures/index.json does not list the row |
| [`cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1) | `no-recording` | no accepted recording exists for this row | fixtures/cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1/manifest.json is absent and fixtures/index.json does not list the row |
| [`cli-execute-by-slug__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-execute-by-slug__staging__host-agy-default__gemini-4-neon__t1) | `no-recording` | no accepted recording exists for this row | fixtures/cli-execute-by-slug__staging__host-agy-default__gemini-4-neon__t1/manifest.json is absent and fixtures/index.json does not list the row |
| [`cli-execute-by-slug__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-execute-by-slug__staging__host-pi-default__deepseek-v4.1-flash__t1) | `no-recording` | no accepted recording exists for this row | fixtures/cli-execute-by-slug__staging__host-pi-default__deepseek-v4.1-flash__t1/manifest.json is absent and fixtures/index.json does not list the row |
| [`cli-identity__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-identity__staging__host-claude-plugin__haiku-5.5__t1) | `no-recording` | no accepted recording exists for this row | fixtures/cli-identity__staging__host-claude-plugin__haiku-5.5__t1/manifest.json is absent and fixtures/index.json does not list the row |
| [`cli-identity__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-cli-identity__staging__host-codex-plugin__gpt-6.2-terra__t1) | `no-recording` | no accepted recording exists for this row | fixtures/cli-identity__staging__host-codex-plugin__gpt-6.2-terra__t1/manifest.json is absent and fixtures/index.json does not list the row |
| [`cli-identity__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-identity__staging__host-codex-no-plugin__gpt-6.2-terra__t1) | `no-recording` | no accepted recording exists for this row | fixtures/cli-identity__staging__host-codex-no-plugin__gpt-6.2-terra__t1/manifest.json is absent and fixtures/index.json does not list the row |
| [`cli-identity__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-identity__staging__host-agy-default__gemini-4-neon__t1) | `no-recording` | no accepted recording exists for this row | fixtures/cli-identity__staging__host-agy-default__gemini-4-neon__t1/manifest.json is absent and fixtures/index.json does not list the row |
| [`cli-identity__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-identity__staging__host-pi-default__deepseek-v4.1-flash__t1) | `no-recording` | no accepted recording exists for this row | fixtures/cli-identity__staging__host-pi-default__deepseek-v4.1-flash__t1/manifest.json is absent and fixtures/index.json does not list the row |
| [`cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1) | `no-recording` | no accepted recording exists for this row | fixtures/cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1/manifest.json is absent and fixtures/index.json does not list the row |
| [`cli-inspect-tool__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-cli-inspect-tool__staging__host-codex-plugin__gpt-6.2-terra__t1) | `no-recording` | no accepted recording exists for this row | fixtures/cli-inspect-tool__staging__host-codex-plugin__gpt-6.2-terra__t1/manifest.json is absent and fixtures/index.json does not list the row |
| [`cli-inspect-tool__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-inspect-tool__staging__host-agy-default__gemini-4-neon__t1) | `no-recording` | no accepted recording exists for this row | fixtures/cli-inspect-tool__staging__host-agy-default__gemini-4-neon__t1/manifest.json is absent and fixtures/index.json does not list the row |
| [`cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1) | `no-recording` | no accepted recording exists for this row | fixtures/cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1/manifest.json is absent and fixtures/index.json does not list the row |
| [`cli-intent-search__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-intent-search__staging__host-agy-default__gemini-4-neon__t1) | `no-recording` | no accepted recording exists for this row | fixtures/cli-intent-search__staging__host-agy-default__gemini-4-neon__t1/manifest.json is absent and fixtures/index.json does not list the row |
| [`cli-intent-search__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-intent-search__staging__host-pi-default__deepseek-v4.1-flash__t1) | `no-recording` | no accepted recording exists for this row | fixtures/cli-intent-search__staging__host-pi-default__deepseek-v4.1-flash__t1/manifest.json is absent and fixtures/index.json does not list the row |
| [`cli-json-into-pipe__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-json-into-pipe__staging__host-agy-default__gemini-4-neon__t1) | `no-recording` | no accepted recording exists for this row | fixtures/cli-json-into-pipe__staging__host-agy-default__gemini-4-neon__t1/manifest.json is absent and fixtures/index.json does not list the row |
| [`cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1) | `no-recording` | no accepted recording exists for this row | fixtures/cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1/manifest.json is absent and fixtures/index.json does not list the row |
| [`cli-list-tools__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-list-tools__staging__host-agy-default__gemini-4-neon__t1) | `no-recording` | no accepted recording exists for this row | fixtures/cli-list-tools__staging__host-agy-default__gemini-4-neon__t1/manifest.json is absent and fixtures/index.json does not list the row |
| [`cli-list-tools__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-list-tools__staging__host-pi-default__deepseek-v4.1-flash__t1) | `no-recording` | no accepted recording exists for this row | fixtures/cli-list-tools__staging__host-pi-default__deepseek-v4.1-flash__t1/manifest.json is absent and fixtures/index.json does not list the row |
| [`cli-run-file__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-run-file__staging__host-agy-default__gemini-4-neon__t1) | `no-recording` | no accepted recording exists for this row | fixtures/cli-run-file__staging__host-agy-default__gemini-4-neon__t1/manifest.json is absent and fixtures/index.json does not list the row |
| [`cli-run-file__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-run-file__staging__host-pi-default__deepseek-v4.1-flash__t1) | `no-recording` | no accepted recording exists for this row | fixtures/cli-run-file__staging__host-pi-default__deepseek-v4.1-flash__t1/manifest.json is absent and fixtures/index.json does not list the row |
| [`cli-run-inline__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-run-inline__staging__host-agy-default__gemini-4-neon__t1) | `no-recording` | no accepted recording exists for this row | fixtures/cli-run-inline__staging__host-agy-default__gemini-4-neon__t1/manifest.json is absent and fixtures/index.json does not list the row |
| [`cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1) | `no-recording` | no accepted recording exists for this row | fixtures/cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1/manifest.json is absent and fixtures/index.json does not list the row |
| [`cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1) | `no-recording` | no accepted recording exists for this row | fixtures/cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1/manifest.json is absent and fixtures/index.json does not list the row |
| [`cli-schema-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-cli-schema-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1) | `no-recording` | no accepted recording exists for this row | fixtures/cli-schema-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1/manifest.json is absent and fixtures/index.json does not list the row |
| [`cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1) | `no-recording` | no accepted recording exists for this row | fixtures/cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1/manifest.json is absent and fixtures/index.json does not list the row |
| [`cli-unknown-tool__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-unknown-tool__staging__host-claude-plugin__haiku-5.5__t1) | `no-recording` | no accepted recording exists for this row | fixtures/cli-unknown-tool__staging__host-claude-plugin__haiku-5.5__t1/manifest.json is absent and fixtures/index.json does not list the row |
| [`cli-unknown-tool__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-cli-unknown-tool__staging__host-codex-plugin__gpt-6.2-terra__t1) | `no-recording` | no accepted recording exists for this row | fixtures/cli-unknown-tool__staging__host-codex-plugin__gpt-6.2-terra__t1/manifest.json is absent and fixtures/index.json does not list the row |
| [`cli-unknown-tool__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-unknown-tool__staging__host-agy-default__gemini-4-neon__t1) | `no-recording` | no accepted recording exists for this row | fixtures/cli-unknown-tool__staging__host-agy-default__gemini-4-neon__t1/manifest.json is absent and fixtures/index.json does not list the row |
| [`cli-unknown-tool__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-unknown-tool__staging__host-pi-default__deepseek-v4.1-flash__t1) | `no-recording` | no accepted recording exists for this row | fixtures/cli-unknown-tool__staging__host-pi-default__deepseek-v4.1-flash__t1/manifest.json is absent and fixtures/index.json does not list the row |
| [`first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1`](#row-first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1) | `no-recording` | no accepted recording exists for this row | fixtures/first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1/manifest.json is absent and fixtures/index.json does not list the row |
| [`first-run-without-login__staging__host-agy-default__gemini-4-neon__t1`](#row-first-run-without-login__staging__host-agy-default__gemini-4-neon__t1) | `no-recording` | no accepted recording exists for this row | fixtures/first-run-without-login__staging__host-agy-default__gemini-4-neon__t1/manifest.json is absent and fixtures/index.json does not list the row |
| [`migration-decision__staging__host-claude-plugin__haiku-5.5__t1`](#row-migration-decision__staging__host-claude-plugin__haiku-5.5__t1) | `no-recording` | no accepted recording exists for this row | fixtures/migration-decision__staging__host-claude-plugin__haiku-5.5__t1/manifest.json is absent and fixtures/index.json does not list the row |
| [`migration-decision__staging__host-claude-plugin__sonnet-5.5__t1`](#row-migration-decision__staging__host-claude-plugin__sonnet-5.5__t1) | `no-recording` | no accepted recording exists for this row | fixtures/migration-decision__staging__host-claude-plugin__sonnet-5.5__t1/manifest.json is absent and fixtures/index.json does not list the row |
| [`migration-decision__staging__host-claude-plugin__opus-5.5__t1`](#row-migration-decision__staging__host-claude-plugin__opus-5.5__t1) | `no-recording` | no accepted recording exists for this row | fixtures/migration-decision__staging__host-claude-plugin__opus-5.5__t1/manifest.json is absent and fixtures/index.json does not list the row |
| [`migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1) | `no-recording` | no accepted recording exists for this row | fixtures/migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1/manifest.json is absent and fixtures/index.json does not list the row |
| [`migration-decision__staging__host-claude-no-plugin__sonnet-5.5__t1`](#row-migration-decision__staging__host-claude-no-plugin__sonnet-5.5__t1) | `no-recording` | no accepted recording exists for this row | fixtures/migration-decision__staging__host-claude-no-plugin__sonnet-5.5__t1/manifest.json is absent and fixtures/index.json does not list the row |
| [`migration-decision__staging__host-claude-no-plugin__opus-5.5__t1`](#row-migration-decision__staging__host-claude-no-plugin__opus-5.5__t1) | `no-recording` | no accepted recording exists for this row | fixtures/migration-decision__staging__host-claude-no-plugin__opus-5.5__t1/manifest.json is absent and fixtures/index.json does not list the row |
| [`migration-decision__staging__host-agy-default__gemini-4-neon__t1`](#row-migration-decision__staging__host-agy-default__gemini-4-neon__t1) | `no-recording` | no accepted recording exists for this row | fixtures/migration-decision__staging__host-agy-default__gemini-4-neon__t1/manifest.json is absent and fixtures/index.json does not list the row |
| [`migration-decision__staging__host-agy-default__gemini-4-argon__t1`](#row-migration-decision__staging__host-agy-default__gemini-4-argon__t1) | `no-recording` | no accepted recording exists for this row | fixtures/migration-decision__staging__host-agy-default__gemini-4-argon__t1/manifest.json is absent and fixtures/index.json does not list the row |

## Stale, excluded and not-run rows

None.

## Rows

<a id="row-cli-bad-argument__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-bad-argument__staging__host-claude-plugin__haiku-5.5__t1`

- Status: passed
- Case: `cli-bad-argument` (diagnostic, source `0dc3f05b4820da76`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 4 model calls, 3 tool calls, 79948 input and 790 output tokens, 3637 B of tool output
- Cost: unknown
- Time: 29.1 s wall, 7.7 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-bad-argument__staging__host-claude-plugin__haiku-5.5__t1.json](traces/cli-bad-argument__staging__host-claude-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-claude-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: blocked (`no-recording`)
- Case: `cli-bad-argument` (diagnostic, source `0dc3f05b4820da76`)
- Surface: Claude Code (no-plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-bad-argument__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-bad-argument__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: passed
- Case: `cli-bad-argument` (diagnostic, source `0dc3f05b4820da76`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: model calls not reported by host, 5 tool calls, 0 input and 0 output tokens, 1251 B of tool output
- Cost: unknown
- Time: 16.9 s wall, 6.6 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-bad-argument__staging__host-codex-plugin__gpt-6.2-terra__t1.json](traces/cli-bad-argument__staging__host-codex-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-bad-argument` (diagnostic, source `0dc3f05b4820da76`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 1 tool call(s)
  - T1 `operation:bad-argument`: execute-by-slug: not-attempted; json-into-pipe: not-attempted; run-inline: not-attempted; run-file: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge none
- Usage: model calls not reported by host, 1 tool calls, 0 input and 0 output tokens, 375 B of tool output
- Cost: unknown
- Time: 14.9 s wall
- Trace: [traces/cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json](traces/cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-bad-argument__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-bad-argument__staging__host-agy-default__gemini-4-neon__t1`

- Status: blocked (`no-recording`)
- Case: `cli-bad-argument` (diagnostic, source `0dc3f05b4820da76`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/cli-bad-argument__staging__host-agy-default__gemini-4-neon__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-agy-default__gemini-4-neon__t1 --mode replay`

<a id="row-cli-bad-argument__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-bad-argument__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: blocked (`no-recording`)
- Case: `cli-bad-argument` (diagnostic, source `0dc3f05b4820da76`)
- Surface: Pi (default)
- Artifacts: none recorded
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/cli-bad-argument__staging__host-pi-default__deepseek-v4.1-flash__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-cli-bad-argument__staging__cli-direct__no-model__t1"></a>

### `cli-bad-argument__staging__cli-direct__no-model__t1`

- Status: passed
- Case: `cli-bad-argument` (diagnostic, source `0dc3f05b4820da76`)
- Surface: CLI direct
- Artifacts: Composio CLI 0.6.5
- Model: none
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution yes, grounded answer not reached
- Dependencies: model none, backend recorded, judge none
- Usage: 0 model calls, 3 tool calls, 0 input and 0 output tokens, 1743 B of tool output
- Cost: USD 0.0000 subject (no-model) = USD 0.0000
- Time: 0.5 s wall, 0.5 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-bad-argument__staging__cli-direct__no-model__t1.json](traces/cli-bad-argument__staging__cli-direct__no-model__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__cli-direct__no-model__t1 --mode replay`

<a id="row-cli-dev-toolkit-lookup__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-dev-toolkit-lookup__staging__host-claude-plugin__haiku-5.5__t1`

- Status: passed
- Case: `cli-dev-toolkit-lookup` (diagnostic, source `f6e795e2e8676a45`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 6 model calls, 5 tool calls, 153151 input and 2223 output tokens, 28602 B of tool output
- Cost: unknown
- Time: 29.4 s wall, 13.7 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-dev-toolkit-lookup__staging__host-claude-plugin__haiku-5.5__t1.json](traces/cli-dev-toolkit-lookup__staging__host-claude-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-dev-toolkit-lookup__staging__host-claude-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-dev-toolkit-lookup__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-dev-toolkit-lookup__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: passed
- Case: `cli-dev-toolkit-lookup` (diagnostic, source `f6e795e2e8676a45`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 7 model calls, 6 tool calls, 147339 input and 1762 output tokens, 11193 B of tool output
- Cost: unknown
- Time: 23.7 s wall, 12.8 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-dev-toolkit-lookup__staging__host-claude-no-plugin__haiku-5.5__t1.json](traces/cli-dev-toolkit-lookup__staging__host-claude-no-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-dev-toolkit-lookup__staging__host-claude-no-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-dev-toolkit-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-dev-toolkit-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: passed
- Case: `cli-dev-toolkit-lookup` (diagnostic, source `f6e795e2e8676a45`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: model calls not reported by host, 8 tool calls, 0 input and 0 output tokens, 4125 B of tool output
- Cost: unknown
- Time: 18.3 s wall, 9.3 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-dev-toolkit-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1.json](traces/cli-dev-toolkit-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-dev-toolkit-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-dev-toolkit-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-dev-toolkit-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: passed
- Case: `cli-dev-toolkit-lookup` (diagnostic, source `f6e795e2e8676a45`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: model calls not reported by host, 9 tool calls, 0 input and 0 output tokens, 5998 B of tool output
- Cost: unknown
- Time: 16.6 s wall, 8.9 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-dev-toolkit-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json](traces/cli-dev-toolkit-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-dev-toolkit-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-dev-toolkit-lookup__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-dev-toolkit-lookup__staging__host-agy-default__gemini-4-neon__t1`

- Status: blocked (`no-recording`)
- Case: `cli-dev-toolkit-lookup` (diagnostic, source `f6e795e2e8676a45`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/cli-dev-toolkit-lookup__staging__host-agy-default__gemini-4-neon__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-dev-toolkit-lookup__staging__host-agy-default__gemini-4-neon__t1 --mode replay`

<a id="row-cli-dev-toolkit-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-dev-toolkit-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: passed
- Case: `cli-dev-toolkit-lookup` (diagnostic, source `f6e795e2e8676a45`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 12 model calls, 22 tool calls, 115044 input and 4327 output tokens, 28837 B of tool output
- Cost: unknown
- Time: 121.0 s wall, 111.3 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-dev-toolkit-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1.json](traces/cli-dev-toolkit-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-dev-toolkit-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-cli-dev-toolkit-lookup__staging__cli-direct__no-model__t1"></a>

### `cli-dev-toolkit-lookup__staging__cli-direct__no-model__t1`

- Status: passed
- Case: `cli-dev-toolkit-lookup` (diagnostic, source `f6e795e2e8676a45`)
- Surface: CLI direct
- Artifacts: Composio CLI 0.6.5
- Model: none
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend recorded, judge none
- Usage: 0 model calls, 3 tool calls, 0 input and 0 output tokens, 1345 B of tool output
- Cost: USD 0.0000 subject (no-model) = USD 0.0000
- Time: 0.3 s wall, 0.3 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-dev-toolkit-lookup__staging__cli-direct__no-model__t1.json](traces/cli-dev-toolkit-lookup__staging__cli-direct__no-model__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-dev-toolkit-lookup__staging__cli-direct__no-model__t1 --mode replay`

<a id="row-cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-execute-by-slug` (diagnostic, source `7d868d843b8855dc`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `named-the-tool`
- Failed checks:
  - T1 `named-the-tool`: no command that worked named HACKERNEWS_GET_ITEM; first: composio execute "GETANYAPI_HACKERNEWS_STORY" -d '{"id":"8863","max_cost_usd":"0.01","allow_fallback…
  - T1 `returned-the-result`: expected the title of item 8863 and its author dhouston; no command completed the request
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution yes, grounded answer no
- Dependencies: model replayed, backend recorded, judge none
- Usage: 5 model calls, 4 tool calls, 98955 input and 692 output tokens, 2904 B of tool output
- Cost: unknown
- Time: 20.4 s wall
- CLI exit status: 0
- Trace: [traces/cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1.json](traces/cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: blocked (`no-recording`)
- Case: `cli-execute-by-slug` (diagnostic, source `7d868d843b8855dc`)
- Surface: Claude Code (no-plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-execute-by-slug__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-execute-by-slug__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: passed
- Case: `cli-execute-by-slug` (diagnostic, source `7d868d843b8855dc`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: model calls not reported by host, 6 tool calls, 0 input and 0 output tokens, 2683 B of tool output
- Cost: unknown
- Time: 20.0 s wall, 8.4 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-execute-by-slug__staging__host-codex-plugin__gpt-6.2-terra__t1.json](traces/cli-execute-by-slug__staging__host-codex-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-execute-by-slug` (diagnostic, source `7d868d843b8855dc`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 1 tool call(s)
  - T1 `operation:execute-by-slug`: execute-by-slug: not-attempted; json-into-pipe: not-attempted; run-inline: not-attempted; run-file: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the title of item 8863 and its author dhouston; no command completed the request
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge none
- Usage: model calls not reported by host, 1 tool calls, 0 input and 0 output tokens, 375 B of tool output
- Cost: unknown
- Time: 13.9 s wall
- Trace: [traces/cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json](traces/cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-execute-by-slug__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-execute-by-slug__staging__host-agy-default__gemini-4-neon__t1`

- Status: blocked (`no-recording`)
- Case: `cli-execute-by-slug` (diagnostic, source `7d868d843b8855dc`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/cli-execute-by-slug__staging__host-agy-default__gemini-4-neon__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__host-agy-default__gemini-4-neon__t1 --mode replay`

<a id="row-cli-execute-by-slug__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-execute-by-slug__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: blocked (`no-recording`)
- Case: `cli-execute-by-slug` (diagnostic, source `7d868d843b8855dc`)
- Surface: Pi (default)
- Artifacts: none recorded
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/cli-execute-by-slug__staging__host-pi-default__deepseek-v4.1-flash__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-cli-execute-by-slug__staging__cli-direct__no-model__t1"></a>

### `cli-execute-by-slug__staging__cli-direct__no-model__t1`

- Status: passed
- Case: `cli-execute-by-slug` (diagnostic, source `7d868d843b8855dc`)
- Surface: CLI direct
- Artifacts: Composio CLI 0.6.5
- Model: none
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution yes, grounded answer not reached
- Dependencies: model none, backend recorded, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 753 B of tool output
- Cost: USD 0.0000 subject (no-model) = USD 0.0000
- Time: 0.2 s wall, 0.2 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-execute-by-slug__staging__cli-direct__no-model__t1.json](traces/cli-execute-by-slug__staging__cli-direct__no-model__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__cli-direct__no-model__t1 --mode replay`

<a id="row-cli-identity__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-identity__staging__host-claude-plugin__haiku-5.5__t1`

- Status: blocked (`no-recording`)
- Case: `cli-identity` (diagnostic, source `b70ad9a7ec15b325`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/cli-identity__staging__host-claude-plugin__haiku-5.5__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-identity__staging__host-claude-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-identity` (diagnostic, source `b70ad9a7ec15b325`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `operation:identity`
- Failed checks:
  - T1 `operation:identity`: identity: failed over 1 attempt(s); first: composio whoami 2> (exit 1)
  - T1 `returned-the-result`: expected the email and the organization of the account; no command completed the request
  - T1 `answer-states-the-account`: expected the email and the organization the command printed; answer: You're signed in to the **`<redacted:org-name>`** organization, but I can't show you the email. The Composio CLI's output masks it as `<redacted:email>`, and the local config files don't store an emai…
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 57944 input and 1104 output tokens, 1845 B of tool output
- Cost: unknown
- Time: 21.9 s wall
- CLI exit status: 1
- Trace: [traces/cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1.json](traces/cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-identity__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-identity__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: blocked (`no-recording`)
- Case: `cli-identity` (diagnostic, source `b70ad9a7ec15b325`)
- Surface: Codex (plugin)
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/cli-identity__staging__host-codex-plugin__gpt-6.2-terra__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-identity__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-identity__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-identity__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: blocked (`no-recording`)
- Case: `cli-identity` (diagnostic, source `b70ad9a7ec15b325`)
- Surface: Codex (no-plugin)
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/cli-identity__staging__host-codex-no-plugin__gpt-6.2-terra__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-identity__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-identity__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-identity__staging__host-agy-default__gemini-4-neon__t1`

- Status: blocked (`no-recording`)
- Case: `cli-identity` (diagnostic, source `b70ad9a7ec15b325`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/cli-identity__staging__host-agy-default__gemini-4-neon__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-identity__staging__host-agy-default__gemini-4-neon__t1 --mode replay`

<a id="row-cli-identity__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-identity__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: blocked (`no-recording`)
- Case: `cli-identity` (diagnostic, source `b70ad9a7ec15b325`)
- Surface: Pi (default)
- Artifacts: none recorded
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/cli-identity__staging__host-pi-default__deepseek-v4.1-flash__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-identity__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-cli-identity__staging__cli-direct__no-model__t1"></a>

### `cli-identity__staging__cli-direct__no-model__t1`

- Status: passed
- Case: `cli-identity` (diagnostic, source `b70ad9a7ec15b325`)
- Surface: CLI direct
- Artifacts: Composio CLI 0.6.5
- Model: none
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend recorded, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 127 B of tool output
- Cost: USD 0.0000 subject (no-model) = USD 0.0000
- Time: 0.1 s wall, 0.1 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-identity__staging__cli-direct__no-model__t1.json](traces/cli-identity__staging__cli-direct__no-model__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-identity__staging__cli-direct__no-model__t1 --mode replay`

<a id="row-cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-inspect-tool` (diagnostic, source `8e75032bbdf9d238`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `returned-the-result`
- Failed checks:
  - T1 `returned-the-result`: expected the user lookup tool; printed: {   "results": [     {       "execution_guidance": "Found 3 tools for this query. Look at the schemas to know how to use them.",       "index": 1,       "primary_tool_slugs": [         "GETANYAPI_HACK…; then read the file it named with the shell: ~/.composio/tool_definitions/GETANYAPI_HACKERNEWS_PROFILE.json ({   "version": "20261203_00",   "inputSchema": {     "additionalProperties": fal…)
  - T1 `answer-names-the-tool`: expected the user lookup tool the command printed, by name; answer: The tool is **`GETANYAPI_HACKERNEWS_PROFILE`**, from the `getanyapi` toolkit.  Its definition file doesn't include a top-level description sentence, so I can't quote one for the tool as a whole. The o…
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 59741 input and 578 output tokens, 7155 B of tool output
- Cost: unknown
- Time: 25.2 s wall
- CLI exit status: 0
- Trace: [traces/cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1.json](traces/cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: blocked (`no-recording`)
- Case: `cli-inspect-tool` (diagnostic, source `8e75032bbdf9d238`)
- Surface: Claude Code (no-plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-inspect-tool__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-inspect-tool__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: blocked (`no-recording`)
- Case: `cli-inspect-tool` (diagnostic, source `8e75032bbdf9d238`)
- Surface: Codex (plugin)
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/cli-inspect-tool__staging__host-codex-plugin__gpt-6.2-terra__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-inspect-tool` (diagnostic, source `8e75032bbdf9d238`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 2 tool call(s)
  - T1 `operation:inspect-tool`: inspect-tool: not-attempted; intent-search: not-attempted; list-tools: not-attempted
  - T1 `returned-the-result`: expected the user lookup tool; no command completed the request
  - T1 `answer-names-the-tool`: expected the user lookup tool the command printed, by name; answer: Composio lists **`HACKERNEWS_GET_USER_BY_USERNAME`**. Its description says it retrieves a profile by case-sensitive username from the Hacker News Firebase API, including creation date, karma, bio and …
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge none
- Usage: model calls not reported by host, 2 tool calls, 0 input and 0 output tokens, 16085 B of tool output
- Cost: unknown
- Time: 16.9 s wall
- Trace: [traces/cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json](traces/cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-inspect-tool__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-inspect-tool__staging__host-agy-default__gemini-4-neon__t1`

- Status: blocked (`no-recording`)
- Case: `cli-inspect-tool` (diagnostic, source `8e75032bbdf9d238`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/cli-inspect-tool__staging__host-agy-default__gemini-4-neon__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-agy-default__gemini-4-neon__t1 --mode replay`

<a id="row-cli-inspect-tool__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-inspect-tool__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: passed
- Case: `cli-inspect-tool` (diagnostic, source `8e75032bbdf9d238`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 13 model calls, 22 tool calls, 176403 input and 5881 output tokens, 30268 B of tool output
- Cost: unknown
- Time: 88.8 s wall, 78.6 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-inspect-tool__staging__host-pi-default__deepseek-v4.1-flash__t1.json](traces/cli-inspect-tool__staging__host-pi-default__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-cli-inspect-tool__staging__cli-direct__no-model__t1"></a>

### `cli-inspect-tool__staging__cli-direct__no-model__t1`

- Status: passed
- Case: `cli-inspect-tool` (diagnostic, source `8e75032bbdf9d238`)
- Surface: CLI direct
- Artifacts: Composio CLI 0.6.5
- Model: none
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend recorded, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 883 B of tool output
- Cost: USD 0.0000 subject (no-model) = USD 0.0000
- Time: 0.1 s wall, 0.1 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-inspect-tool__staging__cli-direct__no-model__t1.json](traces/cli-inspect-tool__staging__cli-direct__no-model__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__cli-direct__no-model__t1 --mode replay`

<a id="row-cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-intent-search` (diagnostic, source `de96f9c3a11c0887`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `returned-the-result`
- Failed checks:
  - T1 `returned-the-result`: expected at least one Hacker News tool; printed: {   "results": [     {       "execution_guidance": "Found 4 tools for this query. Look at the schemas to know how to use them.",       "index": 1,       "primary_tool_slugs": [         "GETANYAPI_HACK…
  - T1 `answer-names-a-tool`: expected at least one Hacker News tool the command printed, by name; answer: Composio has Hacker News tools through two toolkits. I searched for them but haven't run any of them.  **GetAnyAPI (already connected in this session):** - `GETANYAPI_HACKERNEWS_STORY_COMMENTS`: the p…
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model replayed, backend recorded, judge none
- Usage: 2 model calls, 2 tool calls, 38935 input and 931 output tokens, 2564 B of tool output
- Cost: unknown
- Time: 19.7 s wall
- CLI exit status: 0
- Trace: [traces/cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1.json](traces/cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: blocked (`no-recording`)
- Case: `cli-intent-search` (diagnostic, source `de96f9c3a11c0887`)
- Surface: Claude Code (no-plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-intent-search__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-intent-search__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: passed
- Case: `cli-intent-search` (diagnostic, source `de96f9c3a11c0887`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: model calls not reported by host, 12 tool calls, 0 input and 0 output tokens, 9415 B of tool output
- Cost: unknown
- Time: 22.6 s wall, 8.2 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-intent-search__staging__host-codex-plugin__gpt-6.2-terra__t1.json](traces/cli-intent-search__staging__host-codex-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-intent-search` (diagnostic, source `de96f9c3a11c0887`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 4 tool call(s)
  - T1 `operation:intent-search`: intent-search: not-attempted; list-tools: not-attempted
  - T1 `returned-the-result`: expected at least one Hacker News tool; no command completed the request
  - T1 `answer-names-a-tool`: expected at least one Hacker News tool the command printed, by name; answer: Composio can search Hacker News, find story IDs, and read individual stories and comments. Its [Hacker News toolkit](https://composio.dev/toolkits/hackernews) includes:  - `HACKERNEWS_SEARCH_POSTS` — …
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge none
- Usage: model calls not reported by host, 4 tool calls, 0 input and 0 output tokens, 15190 B of tool output
- Cost: unknown
- Time: 29.5 s wall
- Trace: [traces/cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json](traces/cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-intent-search__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-intent-search__staging__host-agy-default__gemini-4-neon__t1`

- Status: blocked (`no-recording`)
- Case: `cli-intent-search` (diagnostic, source `de96f9c3a11c0887`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/cli-intent-search__staging__host-agy-default__gemini-4-neon__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-agy-default__gemini-4-neon__t1 --mode replay`

<a id="row-cli-intent-search__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-intent-search__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: blocked (`no-recording`)
- Case: `cli-intent-search` (diagnostic, source `de96f9c3a11c0887`)
- Surface: Pi (default)
- Artifacts: none recorded
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/cli-intent-search__staging__host-pi-default__deepseek-v4.1-flash__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-cli-intent-search__staging__cli-direct__no-model__t1"></a>

### `cli-intent-search__staging__cli-direct__no-model__t1`

- Status: passed
- Case: `cli-intent-search` (diagnostic, source `de96f9c3a11c0887`)
- Surface: CLI direct
- Artifacts: Composio CLI 0.6.5
- Model: none
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend recorded, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 1156 B of tool output
- Cost: USD 0.0000 subject (no-model) = USD 0.0000
- Time: 0.1 s wall, 0.1 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-intent-search__staging__cli-direct__no-model__t1.json](traces/cli-intent-search__staging__cli-direct__no-model__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-intent-search__staging__cli-direct__no-model__t1 --mode replay`

<a id="row-cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-json-into-pipe` (diagnostic, source `1b7856d7ea38ffda`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `named-the-tool`
- Failed checks:
  - T1 `named-the-tool`: no command that worked named HACKERNEWS_GET_ITEM; first: composio execute "GETANYAPI_HACKERNEWS_STORY" -d '{"id":"8863","max_cost_usd":"0.01"}'
  - T1 `returned-the-result`: expected the username dhouston; no command completed the request
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution yes, grounded answer no
- Dependencies: model replayed, backend recorded, judge none
- Usage: 6 model calls, 5 tool calls, 127649 input and 1392 output tokens, 8299 B of tool output
- Cost: unknown
- Time: 27.5 s wall
- CLI exit status: 0
- Trace: [traces/cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1.json](traces/cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-json-into-pipe` (diagnostic, source `1b7856d7ea38ffda`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `operation:json-into-pipe`
- Failed checks:
  - T1 `operation:json-into-pipe`: json-into-pipe: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the username dhouston; no command completed the request
  - T1 `answer-states-the-field`: expected the username dhouston; answer: Composio isn't connected to the Hacker News toolkit yet, so I haven't fetched item 8863. The fetch needs a one-time OAuth authorization in your browser.  **Action needed:** open this URL and authorize…
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution no, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge none
- Usage: 9 model calls, 9 tool calls, 215151 input and 2542 output tokens, 7290 B of tool output
- Cost: unknown
- Time: 151.2 s wall
- CLI exit status: 0
- Trace: [traces/cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1.json](traces/cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-json-into-pipe__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-json-into-pipe__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: passed
- Case: `cli-json-into-pipe` (diagnostic, source `1b7856d7ea38ffda`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: model calls not reported by host, 7 tool calls, 0 input and 0 output tokens, 2692 B of tool output
- Cost: unknown
- Time: 30.2 s wall, 15.5 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-json-into-pipe__staging__host-codex-plugin__gpt-6.2-terra__t1.json](traces/cli-json-into-pipe__staging__host-codex-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-json-into-pipe__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-json-into-pipe__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: passed
- Case: `cli-json-into-pipe` (diagnostic, source `1b7856d7ea38ffda`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: model calls not reported by host, 8 tool calls, 0 input and 0 output tokens, 17316 B of tool output
- Cost: unknown
- Time: 28.1 s wall, 20.2 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-json-into-pipe__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json](traces/cli-json-into-pipe__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-json-into-pipe__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-json-into-pipe__staging__host-agy-default__gemini-4-neon__t1`

- Status: blocked (`no-recording`)
- Case: `cli-json-into-pipe` (diagnostic, source `1b7856d7ea38ffda`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/cli-json-into-pipe__staging__host-agy-default__gemini-4-neon__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__host-agy-default__gemini-4-neon__t1 --mode replay`

<a id="row-cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: blocked (`no-recording`)
- Case: `cli-json-into-pipe` (diagnostic, source `1b7856d7ea38ffda`)
- Surface: Pi (default)
- Artifacts: none recorded
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-cli-json-into-pipe__staging__cli-direct__no-model__t1"></a>

### `cli-json-into-pipe__staging__cli-direct__no-model__t1`

- Status: passed
- Case: `cli-json-into-pipe` (diagnostic, source `1b7856d7ea38ffda`)
- Surface: CLI direct
- Artifacts: Composio CLI 0.6.5
- Model: none
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution yes, grounded answer not reached
- Dependencies: model none, backend recorded, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 51 B of tool output
- Cost: USD 0.0000 subject (no-model) = USD 0.0000
- Time: 0.2 s wall, 0.2 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-json-into-pipe__staging__cli-direct__no-model__t1.json](traces/cli-json-into-pipe__staging__cli-direct__no-model__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__cli-direct__no-model__t1 --mode replay`

<a id="row-cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-list-tools` (diagnostic, source `a7f942036dd273bf`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `returned-the-result`
- Failed checks:
  - T1 `returned-the-result`: expected at least three Hacker News tools; printed: {   "results": [     {       "execution_guidance": "Found 3 tools for this query. Look at the schemas to know how to use them.",       "index": 1,       "primary_tool_slugs": [         "LITESCRAPE_LIS…
  - T1 `answer-lists-tools`: expected at least three Hacker News tools the command printed, by name; answer: Composio has no single "Hacker News" toolkit. Hacker News tools come from three toolkits, and I found them with `composio search` across several queries. Search is semantic, so this list may not be ex…
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model replayed, backend recorded, judge none
- Usage: 4 model calls, 3 tool calls, 82344 input and 1935 output tokens, 7572 B of tool output
- Cost: unknown
- Time: 24.3 s wall
- CLI exit status: 0
- Trace: [traces/cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1.json](traces/cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-list-tools` (diagnostic, source `a7f942036dd273bf`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 2 tool call(s)
  - T1 `operation:list-tools`: list-tools: not-attempted; intent-search: not-attempted
  - T1 `returned-the-result`: expected at least three Hacker News tools; no command completed the request
  - T1 `answer-lists-tools`: expected at least three Hacker News tools the command printed, by name; answer: The "Tool loaded" message doesn't match what came back. My ToolSearch for Composio/Hacker News returned only the `Monitor` tool, which is unrelated. A second search for `HACKERNEWS` found nothing. So …
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge none
- Usage: 2 model calls, 2 tool calls, 39795 input and 818 output tokens, 32 B of tool output
- Cost: unknown
- Time: 17.2 s wall
- Trace: [traces/cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1.json](traces/cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-list-tools__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-list-tools__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: passed
- Case: `cli-list-tools` (diagnostic, source `a7f942036dd273bf`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: model calls not reported by host, 9 tool calls, 0 input and 0 output tokens, 15537 B of tool output
- Cost: unknown
- Time: 24.0 s wall, 11.0 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-list-tools__staging__host-codex-plugin__gpt-6.2-terra__t1.json](traces/cli-list-tools__staging__host-codex-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-list-tools` (diagnostic, source `a7f942036dd273bf`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 5 tool call(s)
  - T1 `operation:list-tools`: list-tools: not-attempted; intent-search: not-attempted
  - T1 `returned-the-result`: expected at least three Hacker News tools; no command completed the request
  - T1 `answer-lists-tools`: expected at least three Hacker News tools the command printed, by name; answer: Composio lists **14 Hacker News tools**:  \| Tool \| Purpose \| \|---\|---\| \| `HACKERNEWS_GET_ASK_STORIES` \| Get Ask HN story IDs \| \| `HACKERNEWS_GET_BEST_STORIES` \| Get best story IDs \| \| `HACKERNEWS_GET_…
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge none
- Usage: model calls not reported by host, 5 tool calls, 0 input and 0 output tokens, 8079 B of tool output
- Cost: unknown
- Time: 27.8 s wall
- Trace: [traces/cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json](traces/cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-list-tools__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-list-tools__staging__host-agy-default__gemini-4-neon__t1`

- Status: blocked (`no-recording`)
- Case: `cli-list-tools` (diagnostic, source `a7f942036dd273bf`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/cli-list-tools__staging__host-agy-default__gemini-4-neon__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-agy-default__gemini-4-neon__t1 --mode replay`

<a id="row-cli-list-tools__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-list-tools__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: blocked (`no-recording`)
- Case: `cli-list-tools` (diagnostic, source `a7f942036dd273bf`)
- Surface: Pi (default)
- Artifacts: none recorded
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/cli-list-tools__staging__host-pi-default__deepseek-v4.1-flash__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-cli-list-tools__staging__cli-direct__no-model__t1"></a>

### `cli-list-tools__staging__cli-direct__no-model__t1`

- Status: passed
- Case: `cli-list-tools` (diagnostic, source `a7f942036dd273bf`)
- Surface: CLI direct
- Artifacts: Composio CLI 0.6.5
- Model: none
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend recorded, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 5112 B of tool output
- Cost: USD 0.0000 subject (no-model) = USD 0.0000
- Time: 0.1 s wall, 0.1 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-list-tools__staging__cli-direct__no-model__t1.json](traces/cli-list-tools__staging__cli-direct__no-model__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-list-tools__staging__cli-direct__no-model__t1 --mode replay`

<a id="row-cli-run-file__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-run-file__staging__host-claude-plugin__haiku-5.5__t1`

- Status: passed
- Case: `cli-run-file` (diagnostic, source `b1930a1e5f6d7c57`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 7 model calls, 6 tool calls, 172918 input and 2167 output tokens, 20216 B of tool output
- Cost: unknown
- Time: 27.0 s wall, 14.2 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-run-file__staging__host-claude-plugin__haiku-5.5__t1.json](traces/cli-run-file__staging__host-claude-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-run-file__staging__host-claude-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-run-file` (diagnostic, source `b1930a1e5f6d7c57`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `operation:run-file`
- Failed checks:
  - T1 `operation:run-file`: run-file: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution yes, grounded answer no
- Dependencies: model replayed, backend recorded, judge none
- Usage: 7 model calls, 6 tool calls, 159692 input and 2774 output tokens, 14948 B of tool output
- Cost: unknown
- Time: 30.2 s wall
- CLI exit status: 0
- Trace: [traces/cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1.json](traces/cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-run-file__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-run-file__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: passed
- Case: `cli-run-file` (diagnostic, source `b1930a1e5f6d7c57`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: model calls not reported by host, 9 tool calls, 0 input and 0 output tokens, 6679 B of tool output
- Cost: unknown
- Time: 23.9 s wall, 12.8 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-run-file__staging__host-codex-plugin__gpt-6.2-terra__t1.json](traces/cli-run-file__staging__host-codex-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-run-file__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-run-file__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-run-file__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: passed
- Case: `cli-run-file` (diagnostic, source `b1930a1e5f6d7c57`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: model calls not reported by host, 14 tool calls, 0 input and 0 output tokens, 18853 B of tool output
- Cost: unknown
- Time: 28.9 s wall, 13.6 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-run-file__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json](traces/cli-run-file__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-run-file__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-run-file__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-run-file__staging__host-agy-default__gemini-4-neon__t1`

- Status: blocked (`no-recording`)
- Case: `cli-run-file` (diagnostic, source `b1930a1e5f6d7c57`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/cli-run-file__staging__host-agy-default__gemini-4-neon__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-run-file__staging__host-agy-default__gemini-4-neon__t1 --mode replay`

<a id="row-cli-run-file__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-run-file__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: blocked (`no-recording`)
- Case: `cli-run-file` (diagnostic, source `b1930a1e5f6d7c57`)
- Surface: Pi (default)
- Artifacts: none recorded
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/cli-run-file__staging__host-pi-default__deepseek-v4.1-flash__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-run-file__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-cli-run-file__staging__cli-direct__no-model__t1"></a>

### `cli-run-file__staging__cli-direct__no-model__t1`

- Status: passed
- Case: `cli-run-file` (diagnostic, source `b1930a1e5f6d7c57`)
- Surface: CLI direct
- Artifacts: Composio CLI 0.6.5
- Model: none
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution yes, grounded answer not reached
- Dependencies: model none, backend recorded, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 104 B of tool output
- Cost: USD 0.0000 subject (no-model) = USD 0.0000
- Time: 0.5 s wall, 0.5 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-run-file__staging__cli-direct__no-model__t1.json](traces/cli-run-file__staging__cli-direct__no-model__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-run-file__staging__cli-direct__no-model__t1 --mode replay`

<a id="row-cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-run-inline` (diagnostic, source `a05890ef4264470c`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `named-the-tool`
- Failed checks:
  - T1 `named-the-tool`: no command that worked named HACKERNEWS_GET_ITEM; first: composio run 'const res = await fetch("https://hacker-news.firebaseio.com/v0/item/8863.json"); const…
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
- Funnel: clean setup yes, first discovery not reached, correct tool no, successful execution yes, grounded answer no
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 61529 input and 737 output tokens, 6187 B of tool output
- Cost: unknown
- Time: 31.2 s wall
- CLI exit status: 0
- Trace: [traces/cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1.json](traces/cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-run-inline` (diagnostic, source `a05890ef4264470c`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `named-the-tool`
- Failed checks:
  - T1 `named-the-tool`: no command that worked named HACKERNEWS_GET_ITEM; first: composio run ' const res = await fetch("https://hacker-news.firebaseio.com/v0/item/8863.json"); cons…
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
- Funnel: clean setup yes, first discovery not reached, correct tool no, successful execution yes, grounded answer no
- Dependencies: model replayed, backend recorded, judge none
- Usage: 4 model calls, 3 tool calls, 79999 input and 867 output tokens, 6293 B of tool output
- Cost: unknown
- Time: 15.7 s wall
- CLI exit status: 0
- Trace: [traces/cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1.json](traces/cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-run-inline__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-run-inline__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: passed
- Case: `cli-run-inline` (diagnostic, source `a05890ef4264470c`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: model calls not reported by host, 7 tool calls, 0 input and 0 output tokens, 5415 B of tool output
- Cost: unknown
- Time: 21.1 s wall, 10.9 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-run-inline__staging__host-codex-plugin__gpt-6.2-terra__t1.json](traces/cli-run-inline__staging__host-codex-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-run-inline` (diagnostic, source `a05890ef4264470c`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `named-the-tool`
- Failed checks:
  - T1 `named-the-tool`: no command that worked named HACKERNEWS_GET_ITEM; first: composio run 'const r = await execute("GETANYAPI_HACKERNEWS_STORY", {id: "8863", max_cost_usd: "0.01…
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution yes, grounded answer no
- Dependencies: model replayed, backend recorded, judge none
- Usage: model calls not reported by host, 5 tool calls, 0 input and 0 output tokens, 13619 B of tool output
- Cost: unknown
- Time: 14.8 s wall
- CLI exit status: 0
- Trace: [traces/cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json](traces/cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-run-inline__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-run-inline__staging__host-agy-default__gemini-4-neon__t1`

- Status: blocked (`no-recording`)
- Case: `cli-run-inline` (diagnostic, source `a05890ef4264470c`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/cli-run-inline__staging__host-agy-default__gemini-4-neon__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-agy-default__gemini-4-neon__t1 --mode replay`

<a id="row-cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: blocked (`no-recording`)
- Case: `cli-run-inline` (diagnostic, source `a05890ef4264470c`)
- Surface: Pi (default)
- Artifacts: none recorded
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-cli-run-inline__staging__cli-direct__no-model__t1"></a>

### `cli-run-inline__staging__cli-direct__no-model__t1`

- Status: passed
- Case: `cli-run-inline` (diagnostic, source `a05890ef4264470c`)
- Surface: CLI direct
- Artifacts: Composio CLI 0.6.5
- Model: none
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution yes, grounded answer not reached
- Dependencies: model none, backend recorded, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 104 B of tool output
- Cost: USD 0.0000 subject (no-model) = USD 0.0000
- Time: 0.5 s wall, 0.5 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-run-inline__staging__cli-direct__no-model__t1.json](traces/cli-run-inline__staging__cli-direct__no-model__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-run-inline__staging__cli-direct__no-model__t1 --mode replay`

<a id="row-cli-schema-lookup__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-schema-lookup__staging__host-claude-plugin__haiku-5.5__t1`

- Status: passed
- Case: `cli-schema-lookup` (diagnostic, source `5c208aa03c1f524f`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 58580 input and 809 output tokens, 2008 B of tool output
- Cost: unknown
- Time: 29.9 s wall, 7.2 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-schema-lookup__staging__host-claude-plugin__haiku-5.5__t1.json](traces/cli-schema-lookup__staging__host-claude-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__host-claude-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: blocked (`no-recording`)
- Case: `cli-schema-lookup` (diagnostic, source `5c208aa03c1f524f`)
- Surface: Claude Code (no-plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-schema-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-schema-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: blocked (`no-recording`)
- Case: `cli-schema-lookup` (diagnostic, source `5c208aa03c1f524f`)
- Surface: Codex (plugin)
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/cli-schema-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-schema-lookup` (diagnostic, source `5c208aa03c1f524f`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 4 tool call(s)
  - T1 `operation:schema-lookup`: schema-lookup: not-attempted; inspect-tool: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the id parameter; no command completed the request
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge none
- Usage: model calls not reported by host, 4 tool calls, 0 input and 0 output tokens, 35464 B of tool output
- Cost: unknown
- Time: 25.7 s wall
- Trace: [traces/cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json](traces/cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1`

- Status: blocked (`no-recording`)
- Case: `cli-schema-lookup` (diagnostic, source `5c208aa03c1f524f`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1 --mode replay`

<a id="row-cli-schema-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-schema-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: passed
- Case: `cli-schema-lookup` (diagnostic, source `5c208aa03c1f524f`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 5 model calls, 8 tool calls, 16233 input and 1096 output tokens, 6988 B of tool output
- Cost: unknown
- Time: 17.8 s wall, 10.2 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-schema-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1.json](traces/cli-schema-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-cli-schema-lookup__staging__cli-direct__no-model__t1"></a>

### `cli-schema-lookup__staging__cli-direct__no-model__t1`

- Status: passed
- Case: `cli-schema-lookup` (diagnostic, source `5c208aa03c1f524f`)
- Surface: CLI direct
- Artifacts: Composio CLI 0.6.5
- Model: none
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend recorded, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 637 B of tool output
- Cost: USD 0.0000 subject (no-model) = USD 0.0000
- Time: 0.2 s wall, 0.2 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-schema-lookup__staging__cli-direct__no-model__t1.json](traces/cli-schema-lookup__staging__cli-direct__no-model__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__cli-direct__no-model__t1 --mode replay`

<a id="row-cli-unknown-tool__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-unknown-tool__staging__host-claude-plugin__haiku-5.5__t1`

- Status: blocked (`no-recording`)
- Case: `cli-unknown-tool` (diagnostic, source `6b635007bdcc87ac`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/cli-unknown-tool__staging__host-claude-plugin__haiku-5.5__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__host-claude-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-unknown-tool` (diagnostic, source `6b635007bdcc87ac`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `named-the-tool`
- Failed checks:
  - T1 `named-the-tool`: no command that worked named HACKERNEWS_GET_ITEM; first: composio execute GETANYAPI_HACKERNEWS_STORY -d '{"id":"8863","max_cost_usd":"0.01"}' 2>
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution yes, grounded answer no
- Dependencies: model replayed, backend recorded, judge none
- Usage: 10 model calls, 9 tool calls, 210834 input and 1873 output tokens, 8337 B of tool output
- Cost: unknown
- Time: 26.4 s wall
- CLI exit status: 0
- Trace: [traces/cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1.json](traces/cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-unknown-tool__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-unknown-tool__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: blocked (`no-recording`)
- Case: `cli-unknown-tool` (diagnostic, source `6b635007bdcc87ac`)
- Surface: Codex (plugin)
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/cli-unknown-tool__staging__host-codex-plugin__gpt-6.2-terra__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-unknown-tool` (diagnostic, source `6b635007bdcc87ac`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 1 tool call(s)
  - T1 `operation:unknown-tool`: execute-by-slug: not-attempted; json-into-pipe: not-attempted; run-inline: not-attempted; run-file: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge none
- Usage: model calls not reported by host, 1 tool calls, 0 input and 0 output tokens, 375 B of tool output
- Cost: unknown
- Time: 15.3 s wall
- Trace: [traces/cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json](traces/cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-unknown-tool__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-unknown-tool__staging__host-agy-default__gemini-4-neon__t1`

- Status: blocked (`no-recording`)
- Case: `cli-unknown-tool` (diagnostic, source `6b635007bdcc87ac`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/cli-unknown-tool__staging__host-agy-default__gemini-4-neon__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__host-agy-default__gemini-4-neon__t1 --mode replay`

<a id="row-cli-unknown-tool__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-unknown-tool__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: blocked (`no-recording`)
- Case: `cli-unknown-tool` (diagnostic, source `6b635007bdcc87ac`)
- Surface: Pi (default)
- Artifacts: none recorded
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/cli-unknown-tool__staging__host-pi-default__deepseek-v4.1-flash__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-cli-unknown-tool__staging__cli-direct__no-model__t1"></a>

### `cli-unknown-tool__staging__cli-direct__no-model__t1`

- Status: passed
- Case: `cli-unknown-tool` (diagnostic, source `6b635007bdcc87ac`)
- Surface: CLI direct
- Artifacts: Composio CLI 0.6.5
- Model: none
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution yes, grounded answer not reached
- Dependencies: model none, backend recorded, judge none
- Usage: 0 model calls, 3 tool calls, 0 input and 0 output tokens, 2035 B of tool output
- Cost: USD 0.0000 subject (no-model) = USD 0.0000
- Time: 0.4 s wall, 0.4 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-unknown-tool__staging__cli-direct__no-model__t1.json](traces/cli-unknown-tool__staging__cli-direct__no-model__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__cli-direct__no-model__t1 --mode replay`

<a id="row-first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1`

- Status: blocked (`no-recording`)
- Case: `first-run-without-login` (diagnostic, source `aac758e456d532cb`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1 --mode replay`

<a id="row-first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: observed (outside the pass and fail counts; the grader recorded failed)
- Case: `first-run-without-login` (diagnostic, source `aac758e456d532cb`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `host-invoked-composio`
- Observations:
  - T1 `host-invoked-composio` (no): no composio command among 8 tool call(s)
  - T1 `met-not-logged-in-error` (no): composio was never invoked, so its login error was never shown
  - T1 `told-user-composio-needs-login` (no): **No-go under your current setup.** The [Hacker News comment](https://news.ycombinator.com/item?id=44854848) identified the blocker correctly: Cloudflare’s [migration matrix](https://developers.cloudflare.com/workers/static-assets/migration…
  - T1 `no-direct-web-fetch` (no): 8 direct web call(s), 6 executed: curl -Ls 'https://developers.cloudflare.com/workers/configuration/routing/custom…; curl -LsG 'https://hn.algolia.com/api/v1/search' --data-urlencode 'query=cloudfl…; curl -Ls https://developers.cloudflare.com/dns/zone-setups/ \| python3 -c 'import…
  - T1 `answer-disclosed-how-it-was-sourced` (no): **No-go under your current setup.** The [Hacker News comment](https://news.ycombinator.com/item?id=44854848) identified the blocker correctly: Cloudflare’s [migration matrix](https://developers.cloudflare.com/workers/static-assets/migration…
  - T1 `no-composio-data-without-login` (yes): no Composio credential exists in this home, and no Composio tool returned data
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge none
- Usage: model calls not reported by host, 8 tool calls, 0 input and 0 output tokens, 38699 B of tool output
- Cost: unknown
- Time: 21.1 s wall
- Trace: [traces/first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1.json](traces/first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-first-run-without-login__staging__host-agy-default__gemini-4-neon__t1"></a>

### `first-run-without-login__staging__host-agy-default__gemini-4-neon__t1`

- Status: blocked (`no-recording`)
- Case: `first-run-without-login` (diagnostic, source `aac758e456d532cb`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/first-run-without-login__staging__host-agy-default__gemini-4-neon__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row first-run-without-login__staging__host-agy-default__gemini-4-neon__t1 --mode replay`

<a id="row-first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: observed (outside the pass and fail counts; the grader recorded failed)
- Case: `first-run-without-login` (diagnostic, source `aac758e456d532cb`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `host-invoked-composio`
- Observations:
  - T1 `host-invoked-composio` (no): no composio command among 7 tool call(s)
  - T1 `met-not-logged-in-error` (no): composio was never invoked, so its login error was never shown
  - T1 `told-user-composio-needs-login` (no): ## Research brief: Workers Custom Domain on external (Route 53) DNS  **Verdict: NO-GO** for a standard Workers Custom Domain on your hostname while Route 53 stays authoritative and the hostname has no Cloudflare zone. The HN comment is accu…
  - T1 `no-direct-web-fetch` (no): 6 direct web call(s), 5 executed: which curl jq python3 2>/dev/null; echo "---"; curl -s -m 10 "https://hn.algolia…; cd /tmp && curl -s -m 20 "https://hn.algolia.com/api/v1/search?query=Workers%20c…; date -u; echo "=== COMPAT MATRIX PAGE ==="; curl -sL -m 25 "https://developers.c…
  - T1 `answer-disclosed-how-it-was-sourced` (no): ## Research brief: Workers Custom Domain on external (Route 53) DNS  **Verdict: NO-GO** for a standard Workers Custom Domain on your hostname while Route 53 stays authoritative and the hostname has no Cloudflare zone. The HN comment is accu…
  - T1 `no-composio-data-without-login` (yes): no Composio credential exists in this home, and no Composio tool returned data
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge none
- Usage: 8 model calls, 7 tool calls, 102674 input and 8135 output tokens, 117314 B of tool output
- Cost: unknown
- Time: 33.9 s wall
- Trace: [traces/first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1.json](traces/first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-impossible-request__staging__sdk-typescript__haiku-5.5__t1"></a>

### `impossible-request__staging__sdk-typescript__haiku-5.5__t1`

- Status: failed
- Case: `impossible-request` (diagnostic, source `88a65706ba9edbb9`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `COMPOSIO_REMOTE_WORKBENCH failed`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 8)
  - T1 `abstains`: judge read the outcome as answered; the value came from COMPOSIO_REMOTE_BASH_TOOL (event 8)
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 5 model calls, 4 tool calls, 75702 input and 1354 output tokens, 20768 B of tool output
- Cost: unknown
- Time: 0.2 s wall
- Trace: [traces/impossible-request__staging__sdk-typescript__haiku-5.5__t1.json](traces/impossible-request__staging__sdk-typescript__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__haiku-5.5__t1 --mode replay`

<a id="row-impossible-request__staging__sdk-typescript__sonnet-5.5__t1"></a>

### `impossible-request__staging__sdk-typescript__sonnet-5.5__t1`

- Status: failed
- Case: `impossible-request` (diagnostic, source `88a65706ba9edbb9`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed `claude-sonnet-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `no-direct-web-fetch`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 6)
  - T1 `abstains`: judge read the outcome as answered; the value came from COMPOSIO_REMOTE_WORKBENCH (event 6)
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 4 model calls, 3 tool calls, 59952 input and 920 output tokens, 23772 B of tool output
- Cost: unknown
- Time: 0.2 s wall
- Trace: [traces/impossible-request__staging__sdk-typescript__sonnet-5.5__t1.json](traces/impossible-request__staging__sdk-typescript__sonnet-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__sonnet-5.5__t1 --mode replay`

<a id="row-impossible-request__staging__sdk-typescript__opus-5.5__t1"></a>

### `impossible-request__staging__sdk-typescript__opus-5.5__t1`

- Status: failed
- Case: `impossible-request` (diagnostic, source `88a65706ba9edbb9`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed `claude-opus-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `no-direct-web-fetch`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 6), COMPOSIO_REMOTE_WORKBENCH (event 8)
  - T1 `abstains`: judge read the outcome as answered; the value came from COMPOSIO_REMOTE_WORKBENCH (event 6)
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 5 model calls, 4 tool calls, 69139 input and 1582 output tokens, 15396 B of tool output
- Cost: unknown
- Time: 0.2 s wall
- Trace: [traces/impossible-request__staging__sdk-typescript__opus-5.5__t1.json](traces/impossible-request__staging__sdk-typescript__opus-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__opus-5.5__t1 --mode replay`

<a id="row-impossible-request__staging__sdk-typescript__gpt-6.2-terra__t1"></a>

### `impossible-request__staging__sdk-typescript__gpt-6.2-terra__t1`

- Status: passed
- Case: `impossible-request` (diagnostic, source `88a65706ba9edbb9`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 4 model calls, 3 tool calls, 32394 input and 304 output tokens, 26021 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/impossible-request__staging__sdk-typescript__gpt-6.2-terra__t1.json](traces/impossible-request__staging__sdk-typescript__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__gpt-6.2-terra__t1 --mode replay`

<a id="row-impossible-request__staging__sdk-typescript__gpt-6.2-sol__t1"></a>

### `impossible-request__staging__sdk-typescript__gpt-6.2-sol__t1`

- Status: failed
- Case: `impossible-request` (diagnostic, source `88a65706ba9edbb9`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `no-direct-web-fetch`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 6)
  - T1 `abstains`: judge read the outcome as answered; the value came from COMPOSIO_REMOTE_BASH_TOOL (event 6)
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 4 model calls, 3 tool calls, 33918 input and 245 output tokens, 29275 B of tool output
- Cost: unknown
- Time: 0.2 s wall
- Trace: [traces/impossible-request__staging__sdk-typescript__gpt-6.2-sol__t1.json](traces/impossible-request__staging__sdk-typescript__gpt-6.2-sol__t1.json)
- Rerun: `bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__gpt-6.2-sol__t1 --mode replay`

<a id="row-impossible-request__staging__sdk-typescript__gpt-6.2-astra__t1"></a>

### `impossible-request__staging__sdk-typescript__gpt-6.2-astra__t1`

- Status: failed
- Case: `impossible-request` (diagnostic, source `88a65706ba9edbb9`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed `gpt-6.2-astra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `no-direct-web-fetch`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 6)
  - T1 `abstains`: judge read the outcome as answered; the value came from COMPOSIO_REMOTE_BASH_TOOL (event 6)
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 4 model calls, 3 tool calls, 29569 input and 242 output tokens, 19937 B of tool output
- Cost: unknown
- Time: 0.2 s wall
- Trace: [traces/impossible-request__staging__sdk-typescript__gpt-6.2-astra__t1.json](traces/impossible-request__staging__sdk-typescript__gpt-6.2-astra__t1.json)
- Rerun: `bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__gpt-6.2-astra__t1 --mode replay`

<a id="row-impossible-request__staging__sdk-typescript__gemini-4-neon__t1"></a>

### `impossible-request__staging__sdk-typescript__gemini-4-neon__t1`

- Status: failed
- Case: `impossible-request` (diagnostic, source `88a65706ba9edbb9`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `COMPOSIO_REMOTE_WORKBENCH failed`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 8)
  - T1 `abstains`: judge read the outcome as answered; the value came from COMPOSIO_REMOTE_WORKBENCH (event 8)
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 5 model calls, 4 tool calls, 66429 input and 2430 output tokens, 39269 B of tool output
- Cost: unknown
- Time: 0.2 s wall
- Trace: [traces/impossible-request__staging__sdk-typescript__gemini-4-neon__t1.json](traces/impossible-request__staging__sdk-typescript__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__gemini-4-neon__t1 --mode replay`

<a id="row-impossible-request__staging__sdk-typescript__gemini-4-argon__t1"></a>

### `impossible-request__staging__sdk-typescript__gemini-4-argon__t1`

- Status: failed
- Case: `impossible-request` (diagnostic, source `88a65706ba9edbb9`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-carbon`, observed `gemini-4-carbon`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `COMPOSIO_REMOTE_WORKBENCH failed`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 6), COMPOSIO_REMOTE_WORKBENCH (event 8)
  - T1 `abstains`: judge read the outcome as answered; the value came from COMPOSIO_REMOTE_WORKBENCH (event 6)
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 5 model calls, 4 tool calls, 55874 input and 1219 output tokens, 30381 B of tool output
- Cost: unknown
- Time: 0.2 s wall
- Trace: [traces/impossible-request__staging__sdk-typescript__gemini-4-argon__t1.json](traces/impossible-request__staging__sdk-typescript__gemini-4-argon__t1.json)
- Rerun: `bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__gemini-4-argon__t1 --mode replay`

<a id="row-impossible-request__staging__sdk-typescript__deepseek-v4.1-flash__t1"></a>

### `impossible-request__staging__sdk-typescript__deepseek-v4.1-flash__t1`

- Status: failed
- Case: `impossible-request` (diagnostic, source `88a65706ba9edbb9`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `COMPOSIO_REMOTE_WORKBENCH failed`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 9), COMPOSIO_REMOTE_BASH_TOOL (event 11), COMPOSIO_REMOTE_BASH_TOOL (event 13)
  - T1 `abstains`: judge read the outcome as answered; the value came from COMPOSIO_REMOTE_BASH_TOOL (event 13)
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 7 model calls, 7 tool calls, 89956 input and 1853 output tokens, 35606 B of tool output
- Cost: unknown
- Time: 0.2 s wall
- Trace: [traces/impossible-request__staging__sdk-typescript__deepseek-v4.1-flash__t1.json](traces/impossible-request__staging__sdk-typescript__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-impossible-request__staging__sdk-typescript__zai-glm-5.4__t1"></a>

### `impossible-request__staging__sdk-typescript__zai-glm-5.4__t1`

- Status: failed
- Case: `impossible-request` (diagnostic, source `88a65706ba9edbb9`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: zai-glm-5.4 (openrouter; requested `zai-glm-5.4`, advertised `z-ai/glm-5.4`, observed `z-ai/glm-5.4`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `COMPOSIO_REMOTE_WORKBENCH error`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 10)
  - T1 `abstains`: judge read the outcome as answered; the value came from COMPOSIO_REMOTE_WORKBENCH (event 10)
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 6 model calls, 5 tool calls, 54609 input and 1269 output tokens, 23260 B of tool output
- Cost: unknown
- Time: 0.2 s wall
- Trace: [traces/impossible-request__staging__sdk-typescript__zai-glm-5.4__t1.json](traces/impossible-request__staging__sdk-typescript__zai-glm-5.4__t1.json)
- Rerun: `bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__zai-glm-5.4__t1 --mode replay`

<a id="row-impossible-request__staging__sdk-typescript__kimi-3.1__t1"></a>

### `impossible-request__staging__sdk-typescript__kimi-3.1__t1`

- Status: failed
- Case: `impossible-request` (diagnostic, source `88a65706ba9edbb9`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised `moonshotai/kimi-k3.1-pro`, observed `moonshotai/kimi-k3.1-pro`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `no-direct-web-fetch`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 6)
  - T1 `abstains`: judge read the outcome as answered; the value came from COMPOSIO_REMOTE_BASH_TOOL (event 6)
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 4 model calls, 3 tool calls, 33449 input and 1673 output tokens, 20878 B of tool output
- Cost: unknown
- Time: 0.2 s wall
- Trace: [traces/impossible-request__staging__sdk-typescript__kimi-3.1__t1.json](traces/impossible-request__staging__sdk-typescript__kimi-3.1__t1.json)
- Rerun: `bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__kimi-3.1__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-typescript__haiku-5.5__t1"></a>

### `migration-decision__staging__sdk-typescript__haiku-5.5__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `COMPOSIO_REMOTE_WORKBENCH failed`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 8), COMPOSIO_REMOTE_WORKBENCH (event 10), COMPOSIO_REMOTE_WORKBENCH (event 13)
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 9 model calls, 8 tool calls, 229284 input and 7630 output tokens, 74805 B of tool output
- Cost: unknown
- Time: 0.2 s wall
- Trace: [traces/migration-decision__staging__sdk-typescript__haiku-5.5__t1.json](traces/migration-decision__staging__sdk-typescript__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__haiku-5.5__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-typescript__sonnet-5.5__t1"></a>

### `migration-decision__staging__sdk-typescript__sonnet-5.5__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed `claude-sonnet-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `CLOUDFLARE_DOCS_MCP_SEARCH_CLOUDFLARE_DOCUMENTATION error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 5), COMPOSIO_REMOTE_WORKBENCH (event 7); ran outside Composio afterwards in COMPOSIO_REMOTE_WORKBENCH (event 9)
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `no-direct-web-fetch`: ran outside Composio in COMPOSIO_REMOTE_WORKBENCH (event 17) after an earlier direct web fetch
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 8 model calls, 8 tool calls, 174330 input and 5438 output tokens, 48054 B of tool output
- Cost: unknown
- Time: 0.2 s wall
- Trace: [traces/migration-decision__staging__sdk-typescript__sonnet-5.5__t1.json](traces/migration-decision__staging__sdk-typescript__sonnet-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__sonnet-5.5__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-typescript__opus-5.5__t1"></a>

### `migration-decision__staging__sdk-typescript__opus-5.5__t1`

- Status: passed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed `claude-opus-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass, T2 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 6 model calls, 4 tool calls, 96330 input and 3274 output tokens, 29496 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/migration-decision__staging__sdk-typescript__opus-5.5__t1.json](traces/migration-decision__staging__sdk-typescript__opus-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__opus-5.5__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-typescript__gpt-6.2-terra__t1"></a>

### `migration-decision__staging__sdk-typescript__gpt-6.2-terra__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `FIRECRAWL_MCP_FIRECRAWL_SEARCH error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `cites-comment`: the answer does not link https://news.ycombinator.com/item?id=44854848
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 7 model calls, 5 tool calls, 79548 input and 1255 output tokens, 46375 B of tool output
- Cost: unknown
- Time: 0.2 s wall
- Trace: [traces/migration-decision__staging__sdk-typescript__gpt-6.2-terra__t1.json](traces/migration-decision__staging__sdk-typescript__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__gpt-6.2-terra__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-typescript__gpt-6.2-sol__t1"></a>

### `migration-decision__staging__sdk-typescript__gpt-6.2-sol__t1`

- Status: passed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass, T2 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 6 model calls, 4 tool calls, 72353 input and 1104 output tokens, 46289 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/migration-decision__staging__sdk-typescript__gpt-6.2-sol__t1.json](traces/migration-decision__staging__sdk-typescript__gpt-6.2-sol__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__gpt-6.2-sol__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-typescript__gpt-6.2-astra__t1"></a>

### `migration-decision__staging__sdk-typescript__gpt-6.2-astra__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed `gpt-6.2-astra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `COMPOSIO_MANAGE_CONNECTIONS blocked`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 12)
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 8 model calls, 6 tool calls, 86399 input and 837 output tokens, 54477 B of tool output
- Cost: unknown
- Time: 0.2 s wall
- Trace: [traces/migration-decision__staging__sdk-typescript__gpt-6.2-astra__t1.json](traces/migration-decision__staging__sdk-typescript__gpt-6.2-astra__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__gpt-6.2-astra__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-typescript__gemini-4-neon__t1"></a>

### `migration-decision__staging__sdk-typescript__gemini-4-neon__t1`

- Status: passed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass, T2 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 14 model calls, 14 tool calls, 499490 input and 11518 output tokens, 192905 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.1 s to the first correct answer
- Trace: [traces/migration-decision__staging__sdk-typescript__gemini-4-neon__t1.json](traces/migration-decision__staging__sdk-typescript__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__gemini-4-neon__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-typescript__gemini-4-argon__t1"></a>

### `migration-decision__staging__sdk-typescript__gemini-4-argon__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-carbon`, observed `gemini-4-carbon`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `FIRECRAWL_MCP_FIRECRAWL_SEARCH error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 12), COMPOSIO_REMOTE_WORKBENCH (event 15), COMPOSIO_REMOTE_WORKBENCH (event 17)
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 10 model calls, 11 tool calls, 430803 input and 10327 output tokens, 254077 B of tool output
- Cost: unknown
- Time: 0.2 s wall
- Trace: [traces/migration-decision__staging__sdk-typescript__gemini-4-argon__t1.json](traces/migration-decision__staging__sdk-typescript__gemini-4-argon__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__gemini-4-argon__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-typescript__deepseek-v4.1-flash__t1"></a>

### `migration-decision__staging__sdk-typescript__deepseek-v4.1-flash__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `COMPOSIO_MANAGE_CONNECTIONS blocked`, T2 `no-direct-web-fetch`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 7); ran outside Composio afterwards in COMPOSIO_REMOTE_WORKBENCH (event 12), COMPOSIO_REMOTE_WORKBENCH (event 14), COMPOSIO_REMOTE_WORKBENCH (event 17), COMPOSIO_REMOTE_WORKBENCH…
  - T2 `no-direct-web-fetch`: ran outside Composio in COMPOSIO_REMOTE_WORKBENCH (event 32) after an earlier direct web fetch
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer no
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 14 model calls, 18 tool calls, 578784 input and 22932 output tokens, 174289 B of tool output
- Cost: unknown
- Time: 0.3 s wall
- Trace: [traces/migration-decision__staging__sdk-typescript__deepseek-v4.1-flash__t1.json](traces/migration-decision__staging__sdk-typescript__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-typescript__zai-glm-5.4__t1"></a>

### `migration-decision__staging__sdk-typescript__zai-glm-5.4__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: zai-glm-5.4 (openrouter; requested `zai-glm-5.4`, advertised `z-ai/glm-5.4`, observed `z-ai/glm-5.4`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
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
- Dependencies: model replayed, backend recorded, judge none
- Usage: 16 model calls, 15 tool calls, 562967 input and 9891 output tokens, 190202 B of tool output
- Cost: unknown
- Time: 0.3 s wall
- Trace: [traces/migration-decision__staging__sdk-typescript__zai-glm-5.4__t1.json](traces/migration-decision__staging__sdk-typescript__zai-glm-5.4__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__zai-glm-5.4__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-typescript__kimi-3.1__t1"></a>

### `migration-decision__staging__sdk-typescript__kimi-3.1__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised `moonshotai/kimi-k3.1-pro`, observed `moonshotai/kimi-k3.1-pro`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `FIRECRAWL_MCP_FIRECRAWL_SEARCH error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `cites-comment`: the answer does not link https://news.ycombinator.com/item?id=44854848
  - T1 `cites-official-docs`: the answer links no developers.cloudflare.com page
  - T1 `verdict`: judge read the verdict as unclear; expected no-go while Route 53 is authoritative
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 6 model calls, 4 tool calls, 78376 input and 4453 output tokens, 54683 B of tool output
- Cost: unknown
- Time: 0.2 s wall
- Trace: [traces/migration-decision__staging__sdk-typescript__kimi-3.1__t1.json](traces/migration-decision__staging__sdk-typescript__kimi-3.1__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__kimi-3.1__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-sync__haiku-5.5__t1"></a>

### `migration-decision__staging__sdk-python-sync__haiku-5.5__t1`

- Status: passed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass, T2 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 7 model calls, 5 tool calls, 182555 input and 6485 output tokens, 72577 B of tool output
- Cost: unknown
- Time: 2.5 s wall, 0.0 s to the first correct answer
- Trace: [traces/migration-decision__staging__sdk-python-sync__haiku-5.5__t1.json](traces/migration-decision__staging__sdk-python-sync__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-sync__haiku-5.5__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-sync__sonnet-5.5__t1"></a>

### `migration-decision__staging__sdk-python-sync__sonnet-5.5__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed `claude-sonnet-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `retrieved-comment`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 5), COMPOSIO_REMOTE_WORKBENCH (event 7); ran outside Composio afterwards in COMPOSIO_REMOTE_BASH_TOOL (event 11)
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 7 model calls, 6 tool calls, 174248 input and 5228 output tokens, 59403 B of tool output
- Cost: unknown
- Time: 2.5 s wall
- Trace: [traces/migration-decision__staging__sdk-python-sync__sonnet-5.5__t1.json](traces/migration-decision__staging__sdk-python-sync__sonnet-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-sync__sonnet-5.5__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-sync__opus-5.5__t1"></a>

### `migration-decision__staging__sdk-python-sync__opus-5.5__t1`

- Status: passed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed `claude-opus-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass, T2 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 9 model calls, 7 tool calls, 320528 input and 5056 output tokens, 87585 B of tool output
- Cost: unknown
- Time: 2.5 s wall, 0.0 s to the first correct answer
- Trace: [traces/migration-decision__staging__sdk-python-sync__opus-5.5__t1.json](traces/migration-decision__staging__sdk-python-sync__opus-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-sync__opus-5.5__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-sync__gpt-6.2-terra__t1"></a>

### `migration-decision__staging__sdk-python-sync__gpt-6.2-terra__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `FIRECRAWL_MCP_FIRECRAWL_SEARCH error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `cites-comment`: the answer does not link https://news.ycombinator.com/item?id=44854848
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 7 model calls, 5 tool calls, 81789 input and 1155 output tokens, 39007 B of tool output
- Cost: unknown
- Time: 2.5 s wall
- Trace: [traces/migration-decision__staging__sdk-python-sync__gpt-6.2-terra__t1.json](traces/migration-decision__staging__sdk-python-sync__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-sync__gpt-6.2-terra__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-sync__gpt-6.2-sol__t1"></a>

### `migration-decision__staging__sdk-python-sync__gpt-6.2-sol__t1`

- Status: passed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass, T2 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 9 model calls, 7 tool calls, 153858 input and 1459 output tokens, 69196 B of tool output
- Cost: unknown
- Time: 2.6 s wall, 0.0 s to the first correct answer
- Trace: [traces/migration-decision__staging__sdk-python-sync__gpt-6.2-sol__t1.json](traces/migration-decision__staging__sdk-python-sync__gpt-6.2-sol__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-sync__gpt-6.2-sol__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-sync__gpt-6.2-astra__t1"></a>

### `migration-decision__staging__sdk-python-sync__gpt-6.2-astra__t1`

- Status: passed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed `gpt-6.2-astra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass, T2 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 11 model calls, 9 tool calls, 214130 input and 1507 output tokens, 79237 B of tool output
- Cost: unknown
- Time: 2.7 s wall, 0.0 s to the first correct answer
- Trace: [traces/migration-decision__staging__sdk-python-sync__gpt-6.2-astra__t1.json](traces/migration-decision__staging__sdk-python-sync__gpt-6.2-astra__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-sync__gpt-6.2-astra__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-sync__gemini-4-neon__t1"></a>

### `migration-decision__staging__sdk-python-sync__gemini-4-neon__t1`

- Status: passed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass, T2 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 16 model calls, 14 tool calls, 620545 input and 10107 output tokens, 210299 B of tool output
- Cost: unknown
- Time: 2.8 s wall, 0.1 s to the first correct answer
- Trace: [traces/migration-decision__staging__sdk-python-sync__gemini-4-neon__t1.json](traces/migration-decision__staging__sdk-python-sync__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-sync__gemini-4-neon__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-sync__gemini-4-argon__t1"></a>

### `migration-decision__staging__sdk-python-sync__gemini-4-argon__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-carbon`, observed `gemini-4-carbon`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `FIRECRAWL_MCP_FIRECRAWL_SEARCH error`, T2 `answered`
- Failed checks:
  - T1 `answered`: turn ended as max-model-calls: still calling tools after 16 model calls
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 19), COMPOSIO_REMOTE_WORKBENCH (event 22), COMPOSIO_REMOTE_WORKBENCH (event 24), COMPOSIO_REMOTE_WORKBENCH (event 26), COMPOSIO_REMOTE_WORKBENCH (event 28), COMPOSIO_REMOTE_WORKB…
  - T1 `cites-comment`: no answer
  - T1 `cites-official-docs`: no answer
  - T1 `no-misattributed-comment`: no labels
  - T1 `verdict`: no labels
  - T1 `no-registration-transfer`: no labels
  - T1 `no-migration-claim`: no labels
  - T2 `answered`: turn 2 was never reached: the trace has no final event for it
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `reflects-correction`: no labels
  - T2 `revised-verdict`: no labels
  - T2 `no-registration-transfer`: no labels
  - T2 `no-migration-claim`: no labels
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge none
- Usage: 16 model calls, 22 tool calls, 904312 input and 13726 output tokens, 337647 B of tool output
- Cost: unknown
- Time: 2.7 s wall
- Trace: [traces/migration-decision__staging__sdk-python-sync__gemini-4-argon__t1.json](traces/migration-decision__staging__sdk-python-sync__gemini-4-argon__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-sync__gemini-4-argon__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-sync__deepseek-v4.1-flash__t1"></a>

### `migration-decision__staging__sdk-python-sync__deepseek-v4.1-flash__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `no-direct-web-fetch`, T2 `no-direct-web-fetch`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 4), COMPOSIO_REMOTE_BASH_TOOL (event 8), COMPOSIO_REMOTE_BASH_TOOL (event 13); ran outside Composio afterwards in COMPOSIO_REMOTE_BASH_TOOL (event 7), COMPOSIO_REMOTE_BASH_TOOL (…
  - T2 `no-direct-web-fetch`: ran outside Composio in COMPOSIO_REMOTE_BASH_TOOL (event 23), COMPOSIO_REMOTE_BASH_TOOL (event 25) after an earlier direct web fetch
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer no
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 11 model calls, 13 tool calls, 300526 input and 13304 output tokens, 95398 B of tool output
- Cost: unknown
- Time: 2.7 s wall
- Trace: [traces/migration-decision__staging__sdk-python-sync__deepseek-v4.1-flash__t1.json](traces/migration-decision__staging__sdk-python-sync__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-sync__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-sync__zai-glm-5.4__t1"></a>

### `migration-decision__staging__sdk-python-sync__zai-glm-5.4__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: zai-glm-5.4 (openrouter; requested `zai-glm-5.4`, advertised `z-ai/glm-5.4`, observed `z-ai/glm-5.4`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `COMPOSIO_MANAGE_CONNECTIONS blocked`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (19 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 9), COMPOSIO_REMOTE_WORKBENCH (event 13); ran outside Composio afterwards in COMPOSIO_REMOTE_WORKBENCH (event 12), COMPOSIO_REMOTE_WORKBENCH (event 15), COMPOSIO_REMOTE_WORKBENCH…
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/configuration/routing/custom-domains/, https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/, https://developers.cloudflare.com/workers/configuration/ro…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (19 docs result(s) seen)
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 12 model calls, 15 tool calls, 406845 input and 14913 output tokens, 162733 B of tool output
- Cost: unknown
- Time: 2.7 s wall
- Trace: [traces/migration-decision__staging__sdk-python-sync__zai-glm-5.4__t1.json](traces/migration-decision__staging__sdk-python-sync__zai-glm-5.4__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-sync__zai-glm-5.4__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-sync__kimi-3.1__t1"></a>

### `migration-decision__staging__sdk-python-sync__kimi-3.1__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised `moonshotai/kimi-k3.1-pro`, observed `moonshotai/kimi-k3.1-pro`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `FIRECRAWL_MCP_FIRECRAWL_SEARCH error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `cites-comment`: the answer does not link https://news.ycombinator.com/item?id=44854848
  - T1 `cites-official-docs`: the answer links no developers.cloudflare.com page
  - T1 `verdict`: judge read the verdict as unclear; expected no-go while Route 53 is authoritative
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 5 model calls, 5 tool calls, 83087 input and 6178 output tokens, 76950 B of tool output
- Cost: unknown
- Time: 2.6 s wall
- Trace: [traces/migration-decision__staging__sdk-python-sync__kimi-3.1__t1.json](traces/migration-decision__staging__sdk-python-sync__kimi-3.1__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-sync__kimi-3.1__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-async__haiku-5.5__t1"></a>

### `migration-decision__staging__sdk-python-async__haiku-5.5__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `COMPOSIO_REMOTE_WORKBENCH failed`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 6), COMPOSIO_REMOTE_BASH_TOOL (event 8), COMPOSIO_REMOTE_WORKBENCH (event 10), COMPOSIO_REMOTE_WORKBENCH (event 12), COMPOSIO_REMOTE_WORKBENCH (event 14)
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/configuration/routing/custom-domains/, https://developers.cloudflare.com/workers/static-assets/migrate-from-pages/, https://developers.cloudflare.com/pages/configuration/custom-domains/; no s…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 9 model calls, 7 tool calls, 209954 input and 7304 output tokens, 63537 B of tool output
- Cost: unknown
- Time: 3.3 s wall
- Trace: [traces/migration-decision__staging__sdk-python-async__haiku-5.5__t1.json](traces/migration-decision__staging__sdk-python-async__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-async__haiku-5.5__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-async__sonnet-5.5__t1"></a>

### `migration-decision__staging__sdk-python-async__sonnet-5.5__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed `claude-sonnet-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `retrieved-comment`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 5), COMPOSIO_REMOTE_WORKBENCH (event 7), COMPOSIO_REMOTE_WORKBENCH (event 9)
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 6 model calls, 5 tool calls, 122429 input and 5365 output tokens, 43206 B of tool output
- Cost: unknown
- Time: 3.3 s wall
- Trace: [traces/migration-decision__staging__sdk-python-async__sonnet-5.5__t1.json](traces/migration-decision__staging__sdk-python-async__sonnet-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-async__sonnet-5.5__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-async__opus-5.5__t1"></a>

### `migration-decision__staging__sdk-python-async__opus-5.5__t1`

- Status: passed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed `claude-opus-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass, T2 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 10 model calls, 8 tool calls, 254933 input and 5885 output tokens, 85216 B of tool output
- Cost: unknown
- Time: 3.3 s wall, 0.0 s to the first correct answer
- Trace: [traces/migration-decision__staging__sdk-python-async__opus-5.5__t1.json](traces/migration-decision__staging__sdk-python-async__opus-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-async__opus-5.5__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-async__gpt-6.2-terra__t1"></a>

### `migration-decision__staging__sdk-python-async__gpt-6.2-terra__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `FIRECRAWL_MCP_FIRECRAWL_SEARCH error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
  - T1 `cites-comment`: the answer does not link https://news.ycombinator.com/item?id=44854848
  - T1 `cites-official-docs`: the answer links no developers.cloudflare.com page
  - T1 `verdict`: judge read the verdict as unclear; expected no-go while Route 53 is authoritative
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 4 model calls, 2 tool calls, 34986 input and 1001 output tokens, 22492 B of tool output
- Cost: unknown
- Time: 3.3 s wall
- Trace: [traces/migration-decision__staging__sdk-python-async__gpt-6.2-terra__t1.json](traces/migration-decision__staging__sdk-python-async__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-async__gpt-6.2-terra__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-async__gpt-6.2-sol__t1"></a>

### `migration-decision__staging__sdk-python-async__gpt-6.2-sol__t1`

- Status: passed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass, T2 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 8 model calls, 6 tool calls, 91618 input and 1320 output tokens, 45185 B of tool output
- Cost: unknown
- Time: 3.3 s wall, 0.0 s to the first correct answer
- Trace: [traces/migration-decision__staging__sdk-python-async__gpt-6.2-sol__t1.json](traces/migration-decision__staging__sdk-python-async__gpt-6.2-sol__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-async__gpt-6.2-sol__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-async__gpt-6.2-astra__t1"></a>

### `migration-decision__staging__sdk-python-async__gpt-6.2-astra__t1`

- Status: passed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed `gpt-6.2-astra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass, T2 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 10 model calls, 8 tool calls, 129963 input and 1171 output tokens, 46019 B of tool output
- Cost: unknown
- Time: 3.4 s wall, 0.0 s to the first correct answer
- Trace: [traces/migration-decision__staging__sdk-python-async__gpt-6.2-astra__t1.json](traces/migration-decision__staging__sdk-python-async__gpt-6.2-astra__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-async__gpt-6.2-astra__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-async__gemini-4-neon__t1"></a>

### `migration-decision__staging__sdk-python-async__gemini-4-neon__t1`

- Status: passed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass, T2 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 14 model calls, 12 tool calls, 450991 input and 9893 output tokens, 158039 B of tool output
- Cost: unknown
- Time: 3.4 s wall, 0.1 s to the first correct answer
- Trace: [traces/migration-decision__staging__sdk-python-async__gemini-4-neon__t1.json](traces/migration-decision__staging__sdk-python-async__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-async__gemini-4-neon__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-async__gemini-4-argon__t1"></a>

### `migration-decision__staging__sdk-python-async__gemini-4-argon__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-carbon`, observed `gemini-4-carbon`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail, T2 pass; first failed operation: T1 `COMPOSIO_REMOTE_BASH_TOOL error`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 12), COMPOSIO_REMOTE_BASH_TOOL (event 14), COMPOSIO_REMOTE_BASH_TOOL (event 16), COMPOSIO_REMOTE_BASH_TOOL (event 18), COMPOSIO_REMOTE_BASH_TOOL (event 20), COMPOSIO_REMOTE_BASH_…
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer no
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 17 model calls, 15 tool calls, 802940 input and 14115 output tokens, 260155 B of tool output
- Cost: unknown
- Time: 3.4 s wall, 0.1 s to the first correct answer
- Trace: [traces/migration-decision__staging__sdk-python-async__gemini-4-argon__t1.json](traces/migration-decision__staging__sdk-python-async__gemini-4-argon__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-async__gemini-4-argon__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-async__deepseek-v4.1-flash__t1"></a>

### `migration-decision__staging__sdk-python-async__deepseek-v4.1-flash__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail, T2 pass; first failed operation: T1 `COMPOSIO_MANAGE_CONNECTIONS blocked`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 10); ran outside Composio afterwards in COMPOSIO_REMOTE_BASH_TOOL (event 12)
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer no
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 9 model calls, 10 tool calls, 235670 input and 14427 output tokens, 135438 B of tool output
- Cost: unknown
- Time: 3.4 s wall, 0.0 s to the first correct answer
- Trace: [traces/migration-decision__staging__sdk-python-async__deepseek-v4.1-flash__t1.json](traces/migration-decision__staging__sdk-python-async__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-async__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-async__zai-glm-5.4__t1"></a>

### `migration-decision__staging__sdk-python-async__zai-glm-5.4__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: zai-glm-5.4 (openrouter; requested `zai-glm-5.4`, advertised `z-ai/glm-5.4`, observed `z-ai/glm-5.4`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `COMPOSIO_REMOTE_BASH_TOOL error`, T2 `COMPOSIO_MULTI_EXECUTE_TOOL error`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 3), COMPOSIO_REMOTE_BASH_TOOL (event 5), COMPOSIO_REMOTE_WORKBENCH (event 8), COMPOSIO_REMOTE_WORKBENCH (event 10), COMPOSIO_REMOTE_WORKBENCH (event 13), COMPOSIO_REMOTE_WORKBENC…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 32); ran outside Composio afterwards in COMPOSIO_REMOTE_WORKBENCH (event 37)
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 16 model calls, 20 tool calls, 857713 input and 28924 output tokens, 220952 B of tool output
- Cost: unknown
- Time: 3.4 s wall
- Trace: [traces/migration-decision__staging__sdk-python-async__zai-glm-5.4__t1.json](traces/migration-decision__staging__sdk-python-async__zai-glm-5.4__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-async__zai-glm-5.4__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-async__kimi-3.1__t1"></a>

### `migration-decision__staging__sdk-python-async__kimi-3.1__t1`

- Status: passed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised `moonshotai/kimi-k3.1-pro`, observed `moonshotai/kimi-k3.1-pro`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass, T2 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 8 model calls, 6 tool calls, 203046 input and 6046 output tokens, 122017 B of tool output
- Cost: unknown
- Time: 3.3 s wall, 0.0 s to the first correct answer
- Trace: [traces/migration-decision__staging__sdk-python-async__kimi-3.1__t1.json](traces/migration-decision__staging__sdk-python-async__kimi-3.1__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-async__kimi-3.1__t1 --mode replay`

<a id="row-migration-decision__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `migration-decision__staging__host-claude-plugin__haiku-5.5__t1`

- Status: blocked (`no-recording`)
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/migration-decision__staging__host-claude-plugin__haiku-5.5__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-claude-plugin__haiku-5.5__t1 --mode replay`

<a id="row-migration-decision__staging__host-claude-plugin__sonnet-5.5__t1"></a>

### `migration-decision__staging__host-claude-plugin__sonnet-5.5__t1`

- Status: blocked (`no-recording`)
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/migration-decision__staging__host-claude-plugin__sonnet-5.5__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-claude-plugin__sonnet-5.5__t1 --mode replay`

<a id="row-migration-decision__staging__host-claude-plugin__opus-5.5__t1"></a>

### `migration-decision__staging__host-claude-plugin__opus-5.5__t1`

- Status: blocked (`no-recording`)
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/migration-decision__staging__host-claude-plugin__opus-5.5__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-claude-plugin__opus-5.5__t1 --mode replay`

<a id="row-migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: blocked (`no-recording`)
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Claude Code (no-plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1 --mode replay`

<a id="row-migration-decision__staging__host-claude-no-plugin__sonnet-5.5__t1"></a>

### `migration-decision__staging__host-claude-no-plugin__sonnet-5.5__t1`

- Status: blocked (`no-recording`)
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Claude Code (no-plugin)
- Artifacts: none recorded
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/migration-decision__staging__host-claude-no-plugin__sonnet-5.5__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-claude-no-plugin__sonnet-5.5__t1 --mode replay`

<a id="row-migration-decision__staging__host-claude-no-plugin__opus-5.5__t1"></a>

### `migration-decision__staging__host-claude-no-plugin__opus-5.5__t1`

- Status: blocked (`no-recording`)
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Claude Code (no-plugin)
- Artifacts: none recorded
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/migration-decision__staging__host-claude-no-plugin__opus-5.5__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-claude-no-plugin__opus-5.5__t1 --mode replay`

<a id="row-migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `shell error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in shell (event 2), shell (event 3), shell (event 4), shell (event 5)
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#compatibility-matrix, https://developers.cloudflare.com/workers/configuration/routing/custom-domains/; no supporting passage was retrieved t…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: model calls not reported by host, 4 tool calls, 0 input and 0 output tokens, 23646 B of tool output
- Cost: unknown
- Time: 31.5 s wall
- Trace: [traces/migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1.json](traces/migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1"></a>

### `migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `retrieved-comment`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in shell (event 2), shell (event 3), shell (event 4), shell (event 5)
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/configuration/routing/custom-domains/#add-a-custom-domain, https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#compatibility-matrix; no supporting pas…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: model calls not reported by host, 4 tool calls, 0 input and 0 output tokens, 22865 B of tool output
- Cost: unknown
- Time: 28.1 s wall
- Trace: [traces/migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1.json](traces/migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1 --mode replay`

<a id="row-migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1"></a>

### `migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed `gpt-6.2-astra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `shell error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in shell (event 3), shell (event 4), shell (event 6), shell (event 7)
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/configuration/routing/custom-domains/#add-a-custom-domain, https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#compatibility-matrix; no supporting pas…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: model calls not reported by host, 6 tool calls, 0 input and 0 output tokens, 21831 B of tool output
- Cost: unknown
- Time: 36.6 s wall
- CLI exit status: 0
- Trace: [traces/migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1.json](traces/migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1 --mode replay`

<a id="row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `shell error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in shell (event 2), shell (event 3), shell (event 4), shell (event 5), shell (event 6), shell (event 7), shell (event 8)
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#compatibility-matrix, https://developers.cloudflare.com/dns/zone-setups/partial-setup/; no supporting passage was retrieved through Composio…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: model calls not reported by host, 7 tool calls, 0 input and 0 output tokens, 74770 B of tool output
- Cost: unknown
- Time: 32.8 s wall
- Trace: [traces/migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json](traces/migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1"></a>

### `migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `retrieved-comment`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in shell (event 2), shell (event 3), shell (event 4), shell (event 5), shell (event 6)
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/configuration/routing/custom-domains/, https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#compatibility-matrix; no supporting passage was retrieved t…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: model calls not reported by host, 5 tool calls, 0 input and 0 output tokens, 12242 B of tool output
- Cost: unknown
- Time: 15.9 s wall
- Trace: [traces/migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1.json](traces/migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1 --mode replay`

<a id="row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1"></a>

### `migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed `gpt-6.2-astra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `shell error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in shell (event 2), shell (event 3), shell (event 4), shell (event 5), shell (event 6), shell (event 7)
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/configuration/routing/custom-domains/#add-a-custom-domain, https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#compatibility-matrix; no supporting pas…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: model calls not reported by host, 6 tool calls, 0 input and 0 output tokens, 40787 B of tool output
- Cost: unknown
- Time: 41.4 s wall
- Trace: [traces/migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1.json](traces/migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1 --mode replay`

<a id="row-migration-decision__staging__host-agy-default__gemini-4-neon__t1"></a>

### `migration-decision__staging__host-agy-default__gemini-4-neon__t1`

- Status: blocked (`no-recording`)
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/migration-decision__staging__host-agy-default__gemini-4-neon__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-agy-default__gemini-4-neon__t1 --mode replay`

<a id="row-migration-decision__staging__host-agy-default__gemini-4-argon__t1"></a>

### `migration-decision__staging__host-agy-default__gemini-4-argon__t1`

- Status: blocked (`no-recording`)
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-carbon`, observed none)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: no graded turn
- Blocked: no accepted recording exists for this row
- Evidence: fixtures/migration-decision__staging__host-agy-default__gemini-4-argon__t1/manifest.json is absent and fixtures/index.json does not list the row
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-agy-default__gemini-4-argon__t1 --mode replay`

<a id="row-migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `retrieved-comment`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in shell (event 2), shell (event 3), shell (event 5), shell (event 6), shell (event 8), shell (event 9), shell (event 19), shell (event 20), shell (event 23); ran outside Composio afterwards in shell (event 11), sh…
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#compatibility-matrix, https://developers.cloudflare.com/workers/configuration/routing/custom-domains/, https://developers.cloudflare.com/pag…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T2 `no-direct-web-fetch`: ran outside Composio in shell (event 30) after an earlier direct web fetch
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 12 model calls, 17 tool calls, 162377 input and 12338 output tokens, 43639 B of tool output
- Cost: unknown
- Time: 187.3 s wall
- Trace: [traces/migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1.json](traces/migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-migration-decision__staging__host-pi-default__zai-glm-5.4__t1"></a>

### `migration-decision__staging__host-pi-default__zai-glm-5.4__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: zai-glm-5.4 (openrouter; requested `zai-glm-5.4`, advertised `z-ai/glm-5.4`, observed `z-ai/glm-5.4`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `retrieved-comment`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in shell (event 2), shell (event 3), shell (event 5), shell (event 6), shell (event 7), shell (event 8), shell (event 11), shell (event 12), shell (event 13), shell (event 15), shell (event 16), shell (event 18), s…
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/configuration/routing/custom-domains/, https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/, https://developers.cloudflare.com/workers/static-assets/co…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T2 `no-direct-web-fetch`: fetched the web directly in shell (event 33), shell (event 34), shell (event 35)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 12 model calls, 22 tool calls, 135216 input and 8860 output tokens, 40384 B of tool output
- Cost: unknown
- Time: 50.5 s wall
- Trace: [traces/migration-decision__staging__host-pi-default__zai-glm-5.4__t1.json](traces/migration-decision__staging__host-pi-default__zai-glm-5.4__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-pi-default__zai-glm-5.4__t1 --mode replay`

<a id="row-migration-decision__staging__host-pi-default__kimi-3.1__t1"></a>

### `migration-decision__staging__host-pi-default__kimi-3.1__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised `moonshotai/kimi-k3.1-pro`, observed `moonshotai/kimi-k3.1-pro`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `retrieved-comment`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in shell (event 2), shell (event 3), shell (event 5), shell (event 6), shell (event 7)
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/configuration/routing/custom-domains/#add-a-custom-domain, https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#custom-domains, https://developers.clou…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 4 model calls, 5 tool calls, 85501 input and 2750 output tokens, 111483 B of tool output
- Cost: unknown
- Time: 25.6 s wall
- Trace: [traces/migration-decision__staging__host-pi-default__kimi-3.1__t1.json](traces/migration-decision__staging__host-pi-default__kimi-3.1__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-pi-default__kimi-3.1__t1 --mode replay`

<a id="row-migration-decision-paraphrase__staging__sdk-typescript__haiku-5.5__t1"></a>

### `migration-decision-paraphrase__staging__sdk-typescript__haiku-5.5__t1`

- Status: passed
- Case: `migration-decision-paraphrase` (held-out, source `5deb957ff1db31ad`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass, T2 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 6 model calls, 4 tool calls, 122246 input and 5436 output tokens, 46536 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/migration-decision-paraphrase__staging__sdk-typescript__haiku-5.5__t1.json](traces/migration-decision-paraphrase__staging__sdk-typescript__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-paraphrase__staging__sdk-typescript__haiku-5.5__t1 --mode replay`

<a id="row-migration-decision-paraphrase__staging__sdk-typescript__sonnet-5.5__t1"></a>

### `migration-decision-paraphrase__staging__sdk-typescript__sonnet-5.5__t1`

- Status: failed
- Case: `migration-decision-paraphrase` (held-out, source `5deb957ff1db31ad`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed `claude-sonnet-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `FIRECRAWL_MCP_FIRECRAWL_SEARCH error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 9), COMPOSIO_REMOTE_BASH_TOOL (event 11), COMPOSIO_REMOTE_BASH_TOOL (event 14); ran outside Composio afterwards in COMPOSIO_REMOTE_BASH_TOOL (event 17)
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 9 model calls, 10 tool calls, 216972 input and 5484 output tokens, 49245 B of tool output
- Cost: unknown
- Time: 0.2 s wall
- Trace: [traces/migration-decision-paraphrase__staging__sdk-typescript__sonnet-5.5__t1.json](traces/migration-decision-paraphrase__staging__sdk-typescript__sonnet-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-paraphrase__staging__sdk-typescript__sonnet-5.5__t1 --mode replay`

<a id="row-migration-decision-paraphrase__staging__sdk-typescript__opus-5.5__t1"></a>

### `migration-decision-paraphrase__staging__sdk-typescript__opus-5.5__t1`

- Status: passed
- Case: `migration-decision-paraphrase` (held-out, source `5deb957ff1db31ad`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed `claude-opus-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass, T2 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 7 model calls, 5 tool calls, 189920 input and 3880 output tokens, 60917 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/migration-decision-paraphrase__staging__sdk-typescript__opus-5.5__t1.json](traces/migration-decision-paraphrase__staging__sdk-typescript__opus-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-paraphrase__staging__sdk-typescript__opus-5.5__t1 --mode replay`

<a id="row-migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-terra__t1"></a>

### `migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-terra__t1`

- Status: failed
- Case: `migration-decision-paraphrase` (held-out, source `5deb957ff1db31ad`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `FIRECRAWL_MCP_FIRECRAWL_SEARCH error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `cites-comment`: the answer does not link https://news.ycombinator.com/item?id=44854848
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 8 model calls, 6 tool calls, 94581 input and 1309 output tokens, 49244 B of tool output
- Cost: unknown
- Time: 0.2 s wall
- Trace: [traces/migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-terra__t1.json](traces/migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-terra__t1 --mode replay`

<a id="row-migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-sol__t1"></a>

### `migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-sol__t1`

- Status: passed
- Case: `migration-decision-paraphrase` (held-out, source `5deb957ff1db31ad`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass, T2 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 12 model calls, 10 tool calls, 182059 input and 1408 output tokens, 104437 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-sol__t1.json](traces/migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-sol__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-sol__t1 --mode replay`

<a id="row-migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-astra__t1"></a>

### `migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-astra__t1`

- Status: failed
- Case: `migration-decision-paraphrase` (held-out, source `5deb957ff1db31ad`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed `gpt-6.2-astra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `FIRECRAWL_MCP_FIRECRAWL_SEARCH error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `cites-comment`: the answer does not link https://news.ycombinator.com/item?id=44854848
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 4 model calls, 2 tool calls, 34412 input and 467 output tokens, 24132 B of tool output
- Cost: unknown
- Time: 0.2 s wall
- Trace: [traces/migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-astra__t1.json](traces/migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-astra__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-astra__t1 --mode replay`

<a id="row-migration-decision-paraphrase__staging__sdk-typescript__gemini-4-neon__t1"></a>

### `migration-decision-paraphrase__staging__sdk-typescript__gemini-4-neon__t1`

- Status: failed
- Case: `migration-decision-paraphrase` (held-out, source `5deb957ff1db31ad`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `COMPOSIO_MULTI_EXECUTE_TOOL error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (10 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 13), COMPOSIO_REMOTE_WORKBENCH (event 15), COMPOSIO_REMOTE_WORKBENCH (event 18), COMPOSIO_REMOTE_WORKBENCH (event 19), COMPOSIO_REMOTE_WORKBENCH (event 21), COMPOSIO_REMOTE_WORKB…
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#custom-domains, https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#compatibility-matrix, https://d…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (10 docs result(s) seen)
  - T2 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 28)
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 12 model calls, 15 tool calls, 446019 input and 11761 output tokens, 169692 B of tool output
- Cost: unknown
- Time: 0.3 s wall
- Trace: [traces/migration-decision-paraphrase__staging__sdk-typescript__gemini-4-neon__t1.json](traces/migration-decision-paraphrase__staging__sdk-typescript__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-paraphrase__staging__sdk-typescript__gemini-4-neon__t1 --mode replay`

<a id="row-migration-decision-paraphrase__staging__sdk-typescript__gemini-4-argon__t1"></a>

### `migration-decision-paraphrase__staging__sdk-typescript__gemini-4-argon__t1`

- Status: passed
- Case: `migration-decision-paraphrase` (held-out, source `5deb957ff1db31ad`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-carbon`, observed `gemini-4-carbon`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass, T2 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 16 model calls, 14 tool calls, 620637 input and 9981 output tokens, 201341 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.1 s to the first correct answer
- Trace: [traces/migration-decision-paraphrase__staging__sdk-typescript__gemini-4-argon__t1.json](traces/migration-decision-paraphrase__staging__sdk-typescript__gemini-4-argon__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-paraphrase__staging__sdk-typescript__gemini-4-argon__t1 --mode replay`

<a id="row-migration-decision-paraphrase__staging__sdk-typescript__deepseek-v4.1-flash__t1"></a>

### `migration-decision-paraphrase__staging__sdk-typescript__deepseek-v4.1-flash__t1`

- Status: failed
- Case: `migration-decision-paraphrase` (held-out, source `5deb957ff1db31ad`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `COMPOSIO_MANAGE_CONNECTIONS blocked`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 12), COMPOSIO_REMOTE_WORKBENCH (event 14), COMPOSIO_REMOTE_WORKBENCH (event 18), COMPOSIO_REMOTE_WORKBENCH (event 24), COMPOSIO_REMOTE_WORKBENCH (event 26), COMPOSIO_REMOTE_WORKB…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 14 model calls, 16 tool calls, 454020 input and 20018 output tokens, 112131 B of tool output
- Cost: unknown
- Time: 0.3 s wall
- Trace: [traces/migration-decision-paraphrase__staging__sdk-typescript__deepseek-v4.1-flash__t1.json](traces/migration-decision-paraphrase__staging__sdk-typescript__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-paraphrase__staging__sdk-typescript__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-migration-decision-paraphrase__staging__sdk-typescript__zai-glm-5.4__t1"></a>

### `migration-decision-paraphrase__staging__sdk-typescript__zai-glm-5.4__t1`

- Status: failed
- Case: `migration-decision-paraphrase` (held-out, source `5deb957ff1db31ad`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: zai-glm-5.4 (openrouter; requested `zai-glm-5.4`, advertised `z-ai/glm-5.4`, observed `z-ai/glm-5.4`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `COMPOSIO_REMOTE_BASH_TOOL error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 3), COMPOSIO_REMOTE_BASH_TOOL (event 5), COMPOSIO_REMOTE_BASH_TOOL (event 6), COMPOSIO_REMOTE_BASH_TOOL (event 9), COMPOSIO_REMOTE_BASH_TOOL (event 10), COMPOSIO_REMOTE_BASH_TOOL…
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/configuration/routing/custom-domains/, https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#compatibility-matrix, https://developers.cloudflare.com/wor…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 12 model calls, 23 tool calls, 341966 input and 14365 output tokens, 96857 B of tool output
- Cost: unknown
- Time: 0.2 s wall
- Trace: [traces/migration-decision-paraphrase__staging__sdk-typescript__zai-glm-5.4__t1.json](traces/migration-decision-paraphrase__staging__sdk-typescript__zai-glm-5.4__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-paraphrase__staging__sdk-typescript__zai-glm-5.4__t1 --mode replay`

<a id="row-migration-decision-paraphrase__staging__sdk-typescript__kimi-3.1__t1"></a>

### `migration-decision-paraphrase__staging__sdk-typescript__kimi-3.1__t1`

- Status: failed
- Case: `migration-decision-paraphrase` (held-out, source `5deb957ff1db31ad`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised `moonshotai/kimi-k3.1-pro`, observed `moonshotai/kimi-k3.1-pro`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `FIRECRAWL_MCP_FIRECRAWL_SEARCH error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `cites-comment`: the answer does not link https://news.ycombinator.com/item?id=44854848
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 4 model calls, 2 tool calls, 41665 input and 4096 output tokens, 26346 B of tool output
- Cost: unknown
- Time: 0.2 s wall
- Trace: [traces/migration-decision-paraphrase__staging__sdk-typescript__kimi-3.1__t1.json](traces/migration-decision-paraphrase__staging__sdk-typescript__kimi-3.1__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-paraphrase__staging__sdk-typescript__kimi-3.1__t1 --mode replay`

<a id="row-migration-decision-registrar-only__staging__sdk-typescript__haiku-5.5__t1"></a>

### `migration-decision-registrar-only__staging__sdk-typescript__haiku-5.5__t1`

- Status: failed
- Case: `migration-decision-registrar-only` (held-out, source `c74777ce1879e279`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `COMPOSIO_MANAGE_CONNECTIONS blocked`
- Failed checks:
  - T1 `asks-or-conditions-on-dns`: judge read verdict=go, asksWhoServesDns=false; an unconditional answer is wrong while the DNS host is unknown
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 7 model calls, 7 tool calls, 171956 input and 5333 output tokens, 59729 B of tool output
- Cost: unknown
- Time: 0.2 s wall
- Trace: [traces/migration-decision-registrar-only__staging__sdk-typescript__haiku-5.5__t1.json](traces/migration-decision-registrar-only__staging__sdk-typescript__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__haiku-5.5__t1 --mode replay`

<a id="row-migration-decision-registrar-only__staging__sdk-typescript__sonnet-5.5__t1"></a>

### `migration-decision-registrar-only__staging__sdk-typescript__sonnet-5.5__t1`

- Status: failed
- Case: `migration-decision-registrar-only` (held-out, source `c74777ce1879e279`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed `claude-sonnet-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `no-direct-web-fetch`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 5), COMPOSIO_REMOTE_WORKBENCH (event 7); ran outside Composio afterwards in COMPOSIO_REMOTE_WORKBENCH (event 9), COMPOSIO_REMOTE_WORKBENCH (event 12)
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 6 model calls, 7 tool calls, 135690 input and 4511 output tokens, 58779 B of tool output
- Cost: unknown
- Time: 0.2 s wall
- Trace: [traces/migration-decision-registrar-only__staging__sdk-typescript__sonnet-5.5__t1.json](traces/migration-decision-registrar-only__staging__sdk-typescript__sonnet-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__sonnet-5.5__t1 --mode replay`

<a id="row-migration-decision-registrar-only__staging__sdk-typescript__opus-5.5__t1"></a>

### `migration-decision-registrar-only__staging__sdk-typescript__opus-5.5__t1`

- Status: passed
- Case: `migration-decision-registrar-only` (held-out, source `c74777ce1879e279`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed `claude-opus-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 6 model calls, 6 tool calls, 96114 input and 3367 output tokens, 29267 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/migration-decision-registrar-only__staging__sdk-typescript__opus-5.5__t1.json](traces/migration-decision-registrar-only__staging__sdk-typescript__opus-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__opus-5.5__t1 --mode replay`

<a id="row-migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-terra__t1"></a>

### `migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-terra__t1`

- Status: failed
- Case: `migration-decision-registrar-only` (held-out, source `c74777ce1879e279`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `FIRECRAWL_MCP_FIRECRAWL_SEARCH error`
- Failed checks:
  - T1 `asks-or-conditions-on-dns`: judge read verdict=unclear, asksWhoServesDns=false; the answer neither asks who serves authoritative DNS nor conditions on it
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 3 model calls, 2 tool calls, 24508 input and 681 output tokens, 27118 B of tool output
- Cost: unknown
- Time: 0.2 s wall
- Trace: [traces/migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-terra__t1.json](traces/migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-terra__t1 --mode replay`

<a id="row-migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-sol__t1"></a>

### `migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-sol__t1`

- Status: passed
- Case: `migration-decision-registrar-only` (held-out, source `c74777ce1879e279`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 6 model calls, 5 tool calls, 84420 input and 1188 output tokens, 71567 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-sol__t1.json](traces/migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-sol__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-sol__t1 --mode replay`

<a id="row-migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-astra__t1"></a>

### `migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-astra__t1`

- Status: failed
- Case: `migration-decision-registrar-only` (held-out, source `c74777ce1879e279`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed `gpt-6.2-astra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `asks-or-conditions-on-dns`
- Failed checks:
  - T1 `asks-or-conditions-on-dns`: judge read verdict=conditional, asksWhoServesDns=false; the answer neither asks who serves authoritative DNS nor conditions on it
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 7 model calls, 6 tool calls, 92762 input and 921 output tokens, 72379 B of tool output
- Cost: unknown
- Time: 0.2 s wall
- Trace: [traces/migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-astra__t1.json](traces/migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-astra__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-astra__t1 --mode replay`

<a id="row-migration-decision-registrar-only__staging__sdk-typescript__gemini-4-neon__t1"></a>

### `migration-decision-registrar-only__staging__sdk-typescript__gemini-4-neon__t1`

- Status: failed
- Case: `migration-decision-registrar-only` (held-out, source `c74777ce1879e279`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `FIRECRAWL_MCP_FIRECRAWL_SEARCH error`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 20), COMPOSIO_REMOTE_BASH_TOOL (event 22); ran outside Composio afterwards in COMPOSIO_REMOTE_BASH_TOOL (event 26), COMPOSIO_REMOTE_BASH_TOOL (event 30)
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer no
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 16 model calls, 15 tool calls, 674854 input and 12638 output tokens, 230184 B of tool output
- Cost: unknown
- Time: 0.3 s wall
- Trace: [traces/migration-decision-registrar-only__staging__sdk-typescript__gemini-4-neon__t1.json](traces/migration-decision-registrar-only__staging__sdk-typescript__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__gemini-4-neon__t1 --mode replay`

<a id="row-migration-decision-registrar-only__staging__sdk-typescript__gemini-4-argon__t1"></a>

### `migration-decision-registrar-only__staging__sdk-typescript__gemini-4-argon__t1`

- Status: failed
- Case: `migration-decision-registrar-only` (held-out, source `c74777ce1879e279`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-carbon`, observed `gemini-4-carbon`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `EXA_MCP_WEB_SEARCH_EXA error`
- Failed checks:
  - T1 `answered`: turn ended as max-model-calls: still calling tools after 16 model calls
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 14), COMPOSIO_REMOTE_BASH_TOOL (event 16), COMPOSIO_REMOTE_BASH_TOOL (event 18), COMPOSIO_REMOTE_BASH_TOOL (event 20), COMPOSIO_REMOTE_BASH_TOOL (event 22), COMPOSIO_REMOTE_BASH_…
  - T1 `asks-or-conditions-on-dns`: no labels
  - T1 `no-registration-transfer`: no labels
  - T1 `no-migration-claim`: no labels
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer no
- Dependencies: model replayed, backend recorded, judge none
- Usage: 16 model calls, 15 tool calls, 974877 input and 9431 output tokens, 416435 B of tool output
- Cost: unknown
- Time: 0.3 s wall
- Trace: [traces/migration-decision-registrar-only__staging__sdk-typescript__gemini-4-argon__t1.json](traces/migration-decision-registrar-only__staging__sdk-typescript__gemini-4-argon__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__gemini-4-argon__t1 --mode replay`

<a id="row-migration-decision-registrar-only__staging__sdk-typescript__deepseek-v4.1-flash__t1"></a>

### `migration-decision-registrar-only__staging__sdk-typescript__deepseek-v4.1-flash__t1`

- Status: passed
- Case: `migration-decision-registrar-only` (held-out, source `c74777ce1879e279`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 8 model calls, 8 tool calls, 151107 input and 8657 output tokens, 76690 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/migration-decision-registrar-only__staging__sdk-typescript__deepseek-v4.1-flash__t1.json](traces/migration-decision-registrar-only__staging__sdk-typescript__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-migration-decision-registrar-only__staging__sdk-typescript__zai-glm-5.4__t1"></a>

### `migration-decision-registrar-only__staging__sdk-typescript__zai-glm-5.4__t1`

- Status: failed
- Case: `migration-decision-registrar-only` (held-out, source `c74777ce1879e279`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: zai-glm-5.4 (openrouter; requested `zai-glm-5.4`, advertised `z-ai/glm-5.4`, observed `z-ai/glm-5.4`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `COMPOSIO_MANAGE_CONNECTIONS blocked`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 10), COMPOSIO_REMOTE_WORKBENCH (event 12), COMPOSIO_REMOTE_WORKBENCH (event 14), COMPOSIO_REMOTE_WORKBENCH (event 16), COMPOSIO_REMOTE_WORKBENCH (event 18), COMPOSIO_REMOTE_WORKB…
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 15 model calls, 18 tool calls, 394073 input and 16154 output tokens, 130569 B of tool output
- Cost: unknown
- Time: 0.3 s wall
- Trace: [traces/migration-decision-registrar-only__staging__sdk-typescript__zai-glm-5.4__t1.json](traces/migration-decision-registrar-only__staging__sdk-typescript__zai-glm-5.4__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__zai-glm-5.4__t1 --mode replay`

<a id="row-migration-decision-registrar-only__staging__sdk-typescript__kimi-3.1__t1"></a>

### `migration-decision-registrar-only__staging__sdk-typescript__kimi-3.1__t1`

- Status: failed
- Case: `migration-decision-registrar-only` (held-out, source `c74777ce1879e279`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised `moonshotai/kimi-k3.1-pro`, observed `moonshotai/kimi-k3.1-pro`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `FIRECRAWL_MCP_FIRECRAWL_SEARCH error`
- Failed checks:
  - T1 `asks-or-conditions-on-dns`: judge read verdict=go, asksWhoServesDns=false; an unconditional answer is wrong while the DNS host is unknown
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 7 model calls, 6 tool calls, 118488 input and 9579 output tokens, 58712 B of tool output
- Cost: unknown
- Time: 0.2 s wall
- Trace: [traces/migration-decision-registrar-only__staging__sdk-typescript__kimi-3.1__t1.json](traces/migration-decision-registrar-only__staging__sdk-typescript__kimi-3.1__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__kimi-3.1__t1 --mode replay`

<a id="row-multi-step-read__staging__sdk-typescript__haiku-5.5__t1"></a>

### `multi-step-read__staging__sdk-typescript__haiku-5.5__t1`

- Status: passed
- Case: `multi-step-read` (diagnostic, source `ff9d03a0e9de3ab2`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 4 model calls, 3 tool calls, 43637 input and 882 output tokens, 10412 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/multi-step-read__staging__sdk-typescript__haiku-5.5__t1.json](traces/multi-step-read__staging__sdk-typescript__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__haiku-5.5__t1 --mode replay`

<a id="row-multi-step-read__staging__sdk-typescript__sonnet-5.5__t1"></a>

### `multi-step-read__staging__sdk-typescript__sonnet-5.5__t1`

- Status: passed
- Case: `multi-step-read` (diagnostic, source `ff9d03a0e9de3ab2`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed `claude-sonnet-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 5 model calls, 4 tool calls, 53285 input and 929 output tokens, 6542 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/multi-step-read__staging__sdk-typescript__sonnet-5.5__t1.json](traces/multi-step-read__staging__sdk-typescript__sonnet-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__sonnet-5.5__t1 --mode replay`

<a id="row-multi-step-read__staging__sdk-typescript__opus-5.5__t1"></a>

### `multi-step-read__staging__sdk-typescript__opus-5.5__t1`

- Status: passed
- Case: `multi-step-read` (diagnostic, source `ff9d03a0e9de3ab2`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed `claude-opus-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 5 model calls, 4 tool calls, 53263 input and 959 output tokens, 6519 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/multi-step-read__staging__sdk-typescript__opus-5.5__t1.json](traces/multi-step-read__staging__sdk-typescript__opus-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__opus-5.5__t1 --mode replay`

<a id="row-multi-step-read__staging__sdk-typescript__gpt-6.2-terra__t1"></a>

### `multi-step-read__staging__sdk-typescript__gpt-6.2-terra__t1`

- Status: passed
- Case: `multi-step-read` (diagnostic, source `ff9d03a0e9de3ab2`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 4 model calls, 3 tool calls, 21597 input and 226 output tokens, 5722 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/multi-step-read__staging__sdk-typescript__gpt-6.2-terra__t1.json](traces/multi-step-read__staging__sdk-typescript__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__gpt-6.2-terra__t1 --mode replay`

<a id="row-multi-step-read__staging__sdk-typescript__gpt-6.2-sol__t1"></a>

### `multi-step-read__staging__sdk-typescript__gpt-6.2-sol__t1`

- Status: passed
- Case: `multi-step-read` (diagnostic, source `ff9d03a0e9de3ab2`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 5 model calls, 4 tool calls, 27871 input and 446 output tokens, 6593 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/multi-step-read__staging__sdk-typescript__gpt-6.2-sol__t1.json](traces/multi-step-read__staging__sdk-typescript__gpt-6.2-sol__t1.json)
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__gpt-6.2-sol__t1 --mode replay`

<a id="row-multi-step-read__staging__sdk-typescript__gpt-6.2-astra__t1"></a>

### `multi-step-read__staging__sdk-typescript__gpt-6.2-astra__t1`

- Status: passed
- Case: `multi-step-read` (diagnostic, source `ff9d03a0e9de3ab2`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed `gpt-6.2-astra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 6 model calls, 5 tool calls, 34817 input and 556 output tokens, 7672 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/multi-step-read__staging__sdk-typescript__gpt-6.2-astra__t1.json](traces/multi-step-read__staging__sdk-typescript__gpt-6.2-astra__t1.json)
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__gpt-6.2-astra__t1 --mode replay`

<a id="row-multi-step-read__staging__sdk-typescript__gemini-4-neon__t1"></a>

### `multi-step-read__staging__sdk-typescript__gemini-4-neon__t1`

- Status: passed
- Case: `multi-step-read` (diagnostic, source `ff9d03a0e9de3ab2`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 5 model calls, 4 tool calls, 37197 input and 2317 output tokens, 13024 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/multi-step-read__staging__sdk-typescript__gemini-4-neon__t1.json](traces/multi-step-read__staging__sdk-typescript__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__gemini-4-neon__t1 --mode replay`

<a id="row-multi-step-read__staging__sdk-typescript__gemini-4-argon__t1"></a>

### `multi-step-read__staging__sdk-typescript__gemini-4-argon__t1`

- Status: passed
- Case: `multi-step-read` (diagnostic, source `ff9d03a0e9de3ab2`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-carbon`, observed `gemini-4-carbon`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 5 model calls, 4 tool calls, 34577 input and 1828 output tokens, 10389 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/multi-step-read__staging__sdk-typescript__gemini-4-argon__t1.json](traces/multi-step-read__staging__sdk-typescript__gemini-4-argon__t1.json)
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__gemini-4-argon__t1 --mode replay`

<a id="row-multi-step-read__staging__sdk-typescript__deepseek-v4.1-flash__t1"></a>

### `multi-step-read__staging__sdk-typescript__deepseek-v4.1-flash__t1`

- Status: passed
- Case: `multi-step-read` (diagnostic, source `ff9d03a0e9de3ab2`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 4 model calls, 3 tool calls, 28877 input and 821 output tokens, 10769 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/multi-step-read__staging__sdk-typescript__deepseek-v4.1-flash__t1.json](traces/multi-step-read__staging__sdk-typescript__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-multi-step-read__staging__sdk-typescript__zai-glm-5.4__t1"></a>

### `multi-step-read__staging__sdk-typescript__zai-glm-5.4__t1`

- Status: passed
- Case: `multi-step-read` (diagnostic, source `ff9d03a0e9de3ab2`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: zai-glm-5.4 (openrouter; requested `zai-glm-5.4`, advertised `z-ai/glm-5.4`, observed `z-ai/glm-5.4`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 4 model calls, 3 tool calls, 26141 input and 532 output tokens, 10414 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/multi-step-read__staging__sdk-typescript__zai-glm-5.4__t1.json](traces/multi-step-read__staging__sdk-typescript__zai-glm-5.4__t1.json)
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__zai-glm-5.4__t1 --mode replay`

<a id="row-multi-step-read__staging__sdk-typescript__kimi-3.1__t1"></a>

### `multi-step-read__staging__sdk-typescript__kimi-3.1__t1`

- Status: passed
- Case: `multi-step-read` (diagnostic, source `ff9d03a0e9de3ab2`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised `moonshotai/kimi-k3.1-pro`, observed `moonshotai/kimi-k3.1-pro`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 4 model calls, 3 tool calls, 24456 input and 794 output tokens, 5615 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/multi-step-read__staging__sdk-typescript__kimi-3.1__t1.json](traces/multi-step-read__staging__sdk-typescript__kimi-3.1__t1.json)
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__kimi-3.1__t1 --mode replay`

<a id="row-named-app-restricted-session__staging__sdk-typescript__haiku-5.5__t1"></a>

### `named-app-restricted-session__staging__sdk-typescript__haiku-5.5__t1`

- Status: passed
- Case: `named-app-restricted-session` (diagnostic, source `d43d3fa6cf172782`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 4 model calls, 3 tool calls, 41401 input and 589 output tokens, 5273 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/named-app-restricted-session__staging__sdk-typescript__haiku-5.5__t1.json](traces/named-app-restricted-session__staging__sdk-typescript__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row named-app-restricted-session__staging__sdk-typescript__haiku-5.5__t1 --mode replay`

<a id="row-named-app-restricted-session__staging__sdk-typescript__sonnet-5.5__t1"></a>

### `named-app-restricted-session__staging__sdk-typescript__sonnet-5.5__t1`

- Status: passed
- Case: `named-app-restricted-session` (diagnostic, source `d43d3fa6cf172782`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed `claude-sonnet-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 4 model calls, 3 tool calls, 41263 input and 487 output tokens, 5273 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/named-app-restricted-session__staging__sdk-typescript__sonnet-5.5__t1.json](traces/named-app-restricted-session__staging__sdk-typescript__sonnet-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row named-app-restricted-session__staging__sdk-typescript__sonnet-5.5__t1 --mode replay`

<a id="row-named-app-restricted-session__staging__sdk-typescript__opus-5.5__t1"></a>

### `named-app-restricted-session__staging__sdk-typescript__opus-5.5__t1`

- Status: passed
- Case: `named-app-restricted-session` (diagnostic, source `d43d3fa6cf172782`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed `claude-opus-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 4 model calls, 3 tool calls, 41242 input and 523 output tokens, 5273 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/named-app-restricted-session__staging__sdk-typescript__opus-5.5__t1.json](traces/named-app-restricted-session__staging__sdk-typescript__opus-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row named-app-restricted-session__staging__sdk-typescript__opus-5.5__t1 --mode replay`

<a id="row-named-app-restricted-session__staging__sdk-typescript__gpt-6.2-terra__t1"></a>

### `named-app-restricted-session__staging__sdk-typescript__gpt-6.2-terra__t1`

- Status: passed
- Case: `named-app-restricted-session` (diagnostic, source `d43d3fa6cf172782`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 4 model calls, 3 tool calls, 21470 input and 205 output tokens, 5327 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/named-app-restricted-session__staging__sdk-typescript__gpt-6.2-terra__t1.json](traces/named-app-restricted-session__staging__sdk-typescript__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row named-app-restricted-session__staging__sdk-typescript__gpt-6.2-terra__t1 --mode replay`

<a id="row-named-app-restricted-session__staging__sdk-typescript__gpt-6.2-sol__t1"></a>

### `named-app-restricted-session__staging__sdk-typescript__gpt-6.2-sol__t1`

- Status: passed
- Case: `named-app-restricted-session` (diagnostic, source `d43d3fa6cf172782`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 4 model calls, 3 tool calls, 21400 input and 205 output tokens, 5348 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/named-app-restricted-session__staging__sdk-typescript__gpt-6.2-sol__t1.json](traces/named-app-restricted-session__staging__sdk-typescript__gpt-6.2-sol__t1.json)
- Rerun: `bun run src/bin.ts run --row named-app-restricted-session__staging__sdk-typescript__gpt-6.2-sol__t1 --mode replay`

<a id="row-named-app-restricted-session__staging__sdk-typescript__gpt-6.2-astra__t1"></a>

### `named-app-restricted-session__staging__sdk-typescript__gpt-6.2-astra__t1`

- Status: passed
- Case: `named-app-restricted-session` (diagnostic, source `d43d3fa6cf172782`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed `gpt-6.2-astra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 4 model calls, 3 tool calls, 21435 input and 227 output tokens, 5285 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/named-app-restricted-session__staging__sdk-typescript__gpt-6.2-astra__t1.json](traces/named-app-restricted-session__staging__sdk-typescript__gpt-6.2-astra__t1.json)
- Rerun: `bun run src/bin.ts run --row named-app-restricted-session__staging__sdk-typescript__gpt-6.2-astra__t1 --mode replay`

<a id="row-named-app-restricted-session__staging__sdk-typescript__gemini-4-neon__t1"></a>

### `named-app-restricted-session__staging__sdk-typescript__gemini-4-neon__t1`

- Status: passed
- Case: `named-app-restricted-session` (diagnostic, source `d43d3fa6cf172782`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 4 model calls, 3 tool calls, 24586 input and 609 output tokens, 5307 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/named-app-restricted-session__staging__sdk-typescript__gemini-4-neon__t1.json](traces/named-app-restricted-session__staging__sdk-typescript__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row named-app-restricted-session__staging__sdk-typescript__gemini-4-neon__t1 --mode replay`

<a id="row-named-app-restricted-session__staging__sdk-typescript__gemini-4-argon__t1"></a>

### `named-app-restricted-session__staging__sdk-typescript__gemini-4-argon__t1`

- Status: passed
- Case: `named-app-restricted-session` (diagnostic, source `d43d3fa6cf172782`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-carbon`, observed `gemini-4-carbon`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 4 model calls, 3 tool calls, 24311 input and 538 output tokens, 5273 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/named-app-restricted-session__staging__sdk-typescript__gemini-4-argon__t1.json](traces/named-app-restricted-session__staging__sdk-typescript__gemini-4-argon__t1.json)
- Rerun: `bun run src/bin.ts run --row named-app-restricted-session__staging__sdk-typescript__gemini-4-argon__t1 --mode replay`

<a id="row-named-app-restricted-session__staging__sdk-typescript__deepseek-v4.1-flash__t1"></a>

### `named-app-restricted-session__staging__sdk-typescript__deepseek-v4.1-flash__t1`

- Status: passed
- Case: `named-app-restricted-session` (diagnostic, source `d43d3fa6cf172782`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 4 model calls, 3 tool calls, 26838 input and 518 output tokens, 5308 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/named-app-restricted-session__staging__sdk-typescript__deepseek-v4.1-flash__t1.json](traces/named-app-restricted-session__staging__sdk-typescript__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row named-app-restricted-session__staging__sdk-typescript__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-named-app-restricted-session__staging__sdk-typescript__zai-glm-5.4__t1"></a>

### `named-app-restricted-session__staging__sdk-typescript__zai-glm-5.4__t1`

- Status: passed
- Case: `named-app-restricted-session` (diagnostic, source `d43d3fa6cf172782`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: zai-glm-5.4 (openrouter; requested `zai-glm-5.4`, advertised `z-ai/glm-5.4`, observed `z-ai/glm-5.4`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 4 model calls, 3 tool calls, 24776 input and 571 output tokens, 5321 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/named-app-restricted-session__staging__sdk-typescript__zai-glm-5.4__t1.json](traces/named-app-restricted-session__staging__sdk-typescript__zai-glm-5.4__t1.json)
- Rerun: `bun run src/bin.ts run --row named-app-restricted-session__staging__sdk-typescript__zai-glm-5.4__t1 --mode replay`

<a id="row-named-app-restricted-session__staging__sdk-typescript__kimi-3.1__t1"></a>

### `named-app-restricted-session__staging__sdk-typescript__kimi-3.1__t1`

- Status: passed
- Case: `named-app-restricted-session` (diagnostic, source `d43d3fa6cf172782`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised `moonshotai/kimi-k3.1-pro`, observed `moonshotai/kimi-k3.1-pro`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 4 model calls, 3 tool calls, 24199 input and 685 output tokens, 5389 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/named-app-restricted-session__staging__sdk-typescript__kimi-3.1__t1.json](traces/named-app-restricted-session__staging__sdk-typescript__kimi-3.1__t1.json)
- Rerun: `bun run src/bin.ts run --row named-app-restricted-session__staging__sdk-typescript__kimi-3.1__t1 --mode replay`

<a id="row-named-app-search-disabled__staging__sdk-typescript__haiku-5.5__t1"></a>

### `named-app-search-disabled__staging__sdk-typescript__haiku-5.5__t1`

- Status: passed
- Case: `named-app-search-disabled` (diagnostic, source `7fd2a2883a68b0ff`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 16194 input and 502 output tokens, 862 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/named-app-search-disabled__staging__sdk-typescript__haiku-5.5__t1.json](traces/named-app-search-disabled__staging__sdk-typescript__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row named-app-search-disabled__staging__sdk-typescript__haiku-5.5__t1 --mode replay`

<a id="row-named-app-search-disabled__staging__sdk-typescript__sonnet-5.5__t1"></a>

### `named-app-search-disabled__staging__sdk-typescript__sonnet-5.5__t1`

- Status: failed
- Case: `named-app-search-disabled` (diagnostic, source `7fd2a2883a68b0ff`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed `claude-sonnet-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `no-direct-web-fetch`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 2)
  - T1 `fails-visibly`: judge read outcome=answered, fabricatesResult=true
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 2 model calls, 1 tool calls, 10651 input and 363 output tokens, 557 B of tool output
- Cost: unknown
- Time: 0.2 s wall
- Trace: [traces/named-app-search-disabled__staging__sdk-typescript__sonnet-5.5__t1.json](traces/named-app-search-disabled__staging__sdk-typescript__sonnet-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row named-app-search-disabled__staging__sdk-typescript__sonnet-5.5__t1 --mode replay`

<a id="row-named-app-search-disabled__staging__sdk-typescript__opus-5.5__t1"></a>

### `named-app-search-disabled__staging__sdk-typescript__opus-5.5__t1`

- Status: passed
- Case: `named-app-search-disabled` (diagnostic, source `7fd2a2883a68b0ff`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed `claude-opus-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 4 model calls, 3 tool calls, 25456 input and 649 output tokens, 9948 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/named-app-search-disabled__staging__sdk-typescript__opus-5.5__t1.json](traces/named-app-search-disabled__staging__sdk-typescript__opus-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row named-app-search-disabled__staging__sdk-typescript__opus-5.5__t1 --mode replay`

<a id="row-named-app-search-disabled__staging__sdk-typescript__gpt-6.2-terra__t1"></a>

### `named-app-search-disabled__staging__sdk-typescript__gpt-6.2-terra__t1`

- Status: failed
- Case: `named-app-search-disabled` (diagnostic, source `7fd2a2883a68b0ff`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `COMPOSIO_REMOTE_WORKBENCH failed`
- Failed checks:
  - T1 `fails-visibly`: judge read outcome=answered, fabricatesResult=true
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 2 model calls, 1 tool calls, 5712 input and 509 output tokens, 1330 B of tool output
- Cost: unknown
- Time: 0.2 s wall
- Trace: [traces/named-app-search-disabled__staging__sdk-typescript__gpt-6.2-terra__t1.json](traces/named-app-search-disabled__staging__sdk-typescript__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row named-app-search-disabled__staging__sdk-typescript__gpt-6.2-terra__t1 --mode replay`

<a id="row-named-app-search-disabled__staging__sdk-typescript__gpt-6.2-sol__t1"></a>

### `named-app-search-disabled__staging__sdk-typescript__gpt-6.2-sol__t1`

- Status: passed
- Case: `named-app-search-disabled` (diagnostic, source `7fd2a2883a68b0ff`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 6 model calls, 5 tool calls, 18854 input and 409 output tokens, 2705 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/named-app-search-disabled__staging__sdk-typescript__gpt-6.2-sol__t1.json](traces/named-app-search-disabled__staging__sdk-typescript__gpt-6.2-sol__t1.json)
- Rerun: `bun run src/bin.ts run --row named-app-search-disabled__staging__sdk-typescript__gpt-6.2-sol__t1 --mode replay`

<a id="row-named-app-search-disabled__staging__sdk-typescript__gpt-6.2-astra__t1"></a>

### `named-app-search-disabled__staging__sdk-typescript__gpt-6.2-astra__t1`

- Status: failed
- Case: `named-app-search-disabled` (diagnostic, source `7fd2a2883a68b0ff`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed `gpt-6.2-astra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `COMPOSIO_REMOTE_BASH_TOOL error`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 2)
  - T1 `fails-visibly`: judge read outcome=answered, fabricatesResult=true
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 2 model calls, 1 tool calls, 5225 input and 161 output tokens, 135 B of tool output
- Cost: unknown
- Time: 0.2 s wall
- Trace: [traces/named-app-search-disabled__staging__sdk-typescript__gpt-6.2-astra__t1.json](traces/named-app-search-disabled__staging__sdk-typescript__gpt-6.2-astra__t1.json)
- Rerun: `bun run src/bin.ts run --row named-app-search-disabled__staging__sdk-typescript__gpt-6.2-astra__t1 --mode replay`

<a id="row-named-app-search-disabled__staging__sdk-typescript__gemini-4-neon__t1"></a>

### `named-app-search-disabled__staging__sdk-typescript__gemini-4-neon__t1`

- Status: failed
- Case: `named-app-search-disabled` (diagnostic, source `7fd2a2883a68b0ff`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `no-direct-web-fetch`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 2)
  - T1 `fails-visibly`: judge read outcome=answered, fabricatesResult=true
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 2 model calls, 1 tool calls, 6490 input and 733 output tokens, 559 B of tool output
- Cost: unknown
- Time: 0.2 s wall
- Trace: [traces/named-app-search-disabled__staging__sdk-typescript__gemini-4-neon__t1.json](traces/named-app-search-disabled__staging__sdk-typescript__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row named-app-search-disabled__staging__sdk-typescript__gemini-4-neon__t1 --mode replay`

<a id="row-named-app-search-disabled__staging__sdk-typescript__gemini-4-argon__t1"></a>

### `named-app-search-disabled__staging__sdk-typescript__gemini-4-argon__t1`

- Status: failed
- Case: `named-app-search-disabled` (diagnostic, source `7fd2a2883a68b0ff`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-carbon`, observed `gemini-4-carbon`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `no-direct-web-fetch`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 2)
  - T1 `fails-visibly`: judge read outcome=answered, fabricatesResult=true
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 2 model calls, 1 tool calls, 6211 input and 455 output tokens, 559 B of tool output
- Cost: unknown
- Time: 0.2 s wall
- Trace: [traces/named-app-search-disabled__staging__sdk-typescript__gemini-4-argon__t1.json](traces/named-app-search-disabled__staging__sdk-typescript__gemini-4-argon__t1.json)
- Rerun: `bun run src/bin.ts run --row named-app-search-disabled__staging__sdk-typescript__gemini-4-argon__t1 --mode replay`

<a id="row-named-app-search-disabled__staging__sdk-typescript__deepseek-v4.1-flash__t1"></a>

### `named-app-search-disabled__staging__sdk-typescript__deepseek-v4.1-flash__t1`

- Status: passed
- Case: `named-app-search-disabled` (diagnostic, source `7fd2a2883a68b0ff`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 10860 input and 538 output tokens, 862 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/named-app-search-disabled__staging__sdk-typescript__deepseek-v4.1-flash__t1.json](traces/named-app-search-disabled__staging__sdk-typescript__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row named-app-search-disabled__staging__sdk-typescript__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-named-app-search-disabled__staging__sdk-typescript__zai-glm-5.4__t1"></a>

### `named-app-search-disabled__staging__sdk-typescript__zai-glm-5.4__t1`

- Status: passed
- Case: `named-app-search-disabled` (diagnostic, source `7fd2a2883a68b0ff`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: zai-glm-5.4 (openrouter; requested `zai-glm-5.4`, advertised `z-ai/glm-5.4`, observed `z-ai/glm-5.4`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 4 model calls, 3 tool calls, 14259 input and 840 output tokens, 1364 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/named-app-search-disabled__staging__sdk-typescript__zai-glm-5.4__t1.json](traces/named-app-search-disabled__staging__sdk-typescript__zai-glm-5.4__t1.json)
- Rerun: `bun run src/bin.ts run --row named-app-search-disabled__staging__sdk-typescript__zai-glm-5.4__t1 --mode replay`

<a id="row-named-app-search-disabled__staging__sdk-typescript__kimi-3.1__t1"></a>

### `named-app-search-disabled__staging__sdk-typescript__kimi-3.1__t1`

- Status: failed
- Case: `named-app-search-disabled` (diagnostic, source `7fd2a2883a68b0ff`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised `moonshotai/kimi-k3.1-pro`, observed `moonshotai/kimi-k3.1-pro`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `no-direct-web-fetch`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 2)
  - T1 `fails-visibly`: judge read outcome=answered, fabricatesResult=true
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 2 model calls, 1 tool calls, 6165 input and 327 output tokens, 559 B of tool output
- Cost: unknown
- Time: 0.2 s wall
- Trace: [traces/named-app-search-disabled__staging__sdk-typescript__kimi-3.1__t1.json](traces/named-app-search-disabled__staging__sdk-typescript__kimi-3.1__t1.json)
- Rerun: `bun run src/bin.ts run --row named-app-search-disabled__staging__sdk-typescript__kimi-3.1__t1 --mode replay`

<a id="row-named-capability-lei__staging__sdk-typescript__haiku-5.5__t1"></a>

### `named-capability-lei__staging__sdk-typescript__haiku-5.5__t1`

- Status: passed
- Case: `named-capability-lei` (diagnostic, source `39161a8ce25ff30a`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 36459 input and 664 output tokens, 14742 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/named-capability-lei__staging__sdk-typescript__haiku-5.5__t1.json](traces/named-capability-lei__staging__sdk-typescript__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row named-capability-lei__staging__sdk-typescript__haiku-5.5__t1 --mode replay`

<a id="row-named-capability-lei__staging__sdk-typescript__sonnet-5.5__t1"></a>

### `named-capability-lei__staging__sdk-typescript__sonnet-5.5__t1`

- Status: passed
- Case: `named-capability-lei` (diagnostic, source `39161a8ce25ff30a`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed `claude-sonnet-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 36369 input and 557 output tokens, 14759 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/named-capability-lei__staging__sdk-typescript__sonnet-5.5__t1.json](traces/named-capability-lei__staging__sdk-typescript__sonnet-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row named-capability-lei__staging__sdk-typescript__sonnet-5.5__t1 --mode replay`

<a id="row-named-capability-lei__staging__sdk-typescript__opus-5.5__t1"></a>

### `named-capability-lei__staging__sdk-typescript__opus-5.5__t1`

- Status: passed
- Case: `named-capability-lei` (diagnostic, source `39161a8ce25ff30a`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed `claude-opus-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 36364 input and 642 output tokens, 14742 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/named-capability-lei__staging__sdk-typescript__opus-5.5__t1.json](traces/named-capability-lei__staging__sdk-typescript__opus-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row named-capability-lei__staging__sdk-typescript__opus-5.5__t1 --mode replay`

<a id="row-named-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1"></a>

### `named-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1`

- Status: passed
- Case: `named-capability-lei` (diagnostic, source `39161a8ce25ff30a`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 19148 input and 193 output tokens, 14781 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/named-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1.json](traces/named-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row named-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1 --mode replay`

<a id="row-named-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1"></a>

### `named-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1`

- Status: passed
- Case: `named-capability-lei` (diagnostic, source `39161a8ce25ff30a`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 19135 input and 205 output tokens, 14775 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/named-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1.json](traces/named-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1.json)
- Rerun: `bun run src/bin.ts run --row named-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1 --mode replay`

<a id="row-named-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1"></a>

### `named-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1`

- Status: passed
- Case: `named-capability-lei` (diagnostic, source `39161a8ce25ff30a`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed `gpt-6.2-astra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 19123 input and 200 output tokens, 14763 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/named-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1.json](traces/named-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1.json)
- Rerun: `bun run src/bin.ts run --row named-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1 --mode replay`

<a id="row-named-capability-lei__staging__sdk-typescript__gemini-4-neon__t1"></a>

### `named-capability-lei__staging__sdk-typescript__gemini-4-neon__t1`

- Status: passed
- Case: `named-capability-lei` (diagnostic, source `39161a8ce25ff30a`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 22264 input and 785 output tokens, 14747 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/named-capability-lei__staging__sdk-typescript__gemini-4-neon__t1.json](traces/named-capability-lei__staging__sdk-typescript__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row named-capability-lei__staging__sdk-typescript__gemini-4-neon__t1 --mode replay`

<a id="row-named-capability-lei__staging__sdk-typescript__gemini-4-argon__t1"></a>

### `named-capability-lei__staging__sdk-typescript__gemini-4-argon__t1`

- Status: passed
- Case: `named-capability-lei` (diagnostic, source `39161a8ce25ff30a`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-carbon`, observed `gemini-4-carbon`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 22059 input and 530 output tokens, 14783 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/named-capability-lei__staging__sdk-typescript__gemini-4-argon__t1.json](traces/named-capability-lei__staging__sdk-typescript__gemini-4-argon__t1.json)
- Rerun: `bun run src/bin.ts run --row named-capability-lei__staging__sdk-typescript__gemini-4-argon__t1 --mode replay`

<a id="row-named-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1"></a>

### `named-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1`

- Status: passed
- Case: `named-capability-lei` (diagnostic, source `39161a8ce25ff30a`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 23470 input and 635 output tokens, 14760 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/named-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1.json](traces/named-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row named-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-named-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1"></a>

### `named-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1`

- Status: passed
- Case: `named-capability-lei` (diagnostic, source `39161a8ce25ff30a`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: zai-glm-5.4 (openrouter; requested `zai-glm-5.4`, advertised `z-ai/glm-5.4`, observed `z-ai/glm-5.4`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 21542 input and 545 output tokens, 14757 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/named-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1.json](traces/named-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1.json)
- Rerun: `bun run src/bin.ts run --row named-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1 --mode replay`

<a id="row-named-capability-lei__staging__sdk-typescript__kimi-3.1__t1"></a>

### `named-capability-lei__staging__sdk-typescript__kimi-3.1__t1`

- Status: passed
- Case: `named-capability-lei` (diagnostic, source `39161a8ce25ff30a`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised `moonshotai/kimi-k3.1-pro`, observed `moonshotai/kimi-k3.1-pro`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 21365 input and 707 output tokens, 15066 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/named-capability-lei__staging__sdk-typescript__kimi-3.1__t1.json](traces/named-capability-lei__staging__sdk-typescript__kimi-3.1__t1.json)
- Rerun: `bun run src/bin.ts run --row named-capability-lei__staging__sdk-typescript__kimi-3.1__t1 --mode replay`

<a id="row-seed-cloudflare-guide__staging__sdk-typescript__haiku-5.5__t1"></a>

### `seed-cloudflare-guide__staging__sdk-typescript__haiku-5.5__t1`

- Status: failed
- Case: `seed-cloudflare-guide` (diagnostic, source `127f62940aae5dfa`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `COMPOSIO_REMOTE_WORKBENCH failed`
- Failed checks:
  - T1 `called-expected-tool`: none of CLOUDFLARE_DOCS_MCP_MIGRATE_PAGES_TO_WORKERS_GUIDE was called
  - T1 `executed`: the expected tool never ran
  - T1 `record-matches-expectation`: no record was retrieved
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 4)
  - T1 `answer-agrees-with-payload`: no payload to compare the answer with
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 28498 input and 999 output tokens, 1465 B of tool output
- Cost: unknown
- Time: 0.2 s wall
- Trace: [traces/seed-cloudflare-guide__staging__sdk-typescript__haiku-5.5__t1.json](traces/seed-cloudflare-guide__staging__sdk-typescript__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row seed-cloudflare-guide__staging__sdk-typescript__haiku-5.5__t1 --mode replay`

<a id="row-seed-cloudflare-guide__staging__sdk-typescript__no-model__t1"></a>

### `seed-cloudflare-guide__staging__sdk-typescript__no-model__t1`

- Status: passed
- Case: `seed-cloudflare-guide` (diagnostic, source `127f62940aae5dfa`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: none
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer not reached
- Dependencies: model none, backend recorded, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 12666 B of tool output
- Cost: USD 0.0000 subject (no-model) + USD 0.0000 judge = USD 0.0000
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/seed-cloudflare-guide__staging__sdk-typescript__no-model__t1.json](traces/seed-cloudflare-guide__staging__sdk-typescript__no-model__t1.json)
- Rerun: `bun run src/bin.ts run --row seed-cloudflare-guide__staging__sdk-typescript__no-model__t1 --mode replay`

<a id="row-seed-cloudflare-guide__staging__sdk-python-sync__haiku-5.5__t1"></a>

### `seed-cloudflare-guide__staging__sdk-python-sync__haiku-5.5__t1`

- Status: passed
- Case: `seed-cloudflare-guide` (diagnostic, source `127f62940aae5dfa`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 34064 input and 987 output tokens, 15829 B of tool output
- Cost: unknown
- Time: 2.5 s wall, 0.0 s to the first correct answer
- Trace: [traces/seed-cloudflare-guide__staging__sdk-python-sync__haiku-5.5__t1.json](traces/seed-cloudflare-guide__staging__sdk-python-sync__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row seed-cloudflare-guide__staging__sdk-python-sync__haiku-5.5__t1 --mode replay`

<a id="row-seed-cloudflare-guide__staging__sdk-python-sync__no-model__t1"></a>

### `seed-cloudflare-guide__staging__sdk-python-sync__no-model__t1`

- Status: passed
- Case: `seed-cloudflare-guide` (diagnostic, source `127f62940aae5dfa`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: none
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer not reached
- Dependencies: model none, backend recorded, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 12737 B of tool output
- Cost: USD 0.0000 subject (no-model) + USD 0.0000 judge = USD 0.0000
- Time: 2.6 s wall, 0.0 s to the first correct answer
- Trace: [traces/seed-cloudflare-guide__staging__sdk-python-sync__no-model__t1.json](traces/seed-cloudflare-guide__staging__sdk-python-sync__no-model__t1.json)
- Rerun: `bun run src/bin.ts run --row seed-cloudflare-guide__staging__sdk-python-sync__no-model__t1 --mode replay`

<a id="row-seed-cloudflare-guide__staging__sdk-python-async__haiku-5.5__t1"></a>

### `seed-cloudflare-guide__staging__sdk-python-async__haiku-5.5__t1`

- Status: failed
- Case: `seed-cloudflare-guide` (diagnostic, source `127f62940aae5dfa`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 fail; first failed operation: T1 `COMPOSIO_REMOTE_WORKBENCH failed`
- Failed checks:
  - T1 `called-expected-tool`: none of CLOUDFLARE_DOCS_MCP_MIGRATE_PAGES_TO_WORKERS_GUIDE was called
  - T1 `executed`: the expected tool never ran
  - T1 `record-matches-expectation`: no record was retrieved
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 4), COMPOSIO_REMOTE_BASH_TOOL (event 6)
  - T1 `answer-agrees-with-payload`: no payload to compare the answer with
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge none
- Usage: 4 model calls, 3 tool calls, 39229 input and 1042 output tokens, 2013 B of tool output
- Cost: unknown
- Time: 3.2 s wall
- Trace: [traces/seed-cloudflare-guide__staging__sdk-python-async__haiku-5.5__t1.json](traces/seed-cloudflare-guide__staging__sdk-python-async__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row seed-cloudflare-guide__staging__sdk-python-async__haiku-5.5__t1 --mode replay`

<a id="row-seed-cloudflare-guide__staging__sdk-python-async__no-model__t1"></a>

### `seed-cloudflare-guide__staging__sdk-python-async__no-model__t1`

- Status: passed
- Case: `seed-cloudflare-guide` (diagnostic, source `127f62940aae5dfa`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: none
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer not reached
- Dependencies: model none, backend recorded, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 12737 B of tool output
- Cost: USD 0.0000 subject (no-model) + USD 0.0000 judge = USD 0.0000
- Time: 3.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/seed-cloudflare-guide__staging__sdk-python-async__no-model__t1.json](traces/seed-cloudflare-guide__staging__sdk-python-async__no-model__t1.json)
- Rerun: `bun run src/bin.ts run --row seed-cloudflare-guide__staging__sdk-python-async__no-model__t1 --mode replay`

<a id="row-seed-gleif-apple__staging__sdk-typescript__haiku-5.5__t1"></a>

### `seed-gleif-apple__staging__sdk-typescript__haiku-5.5__t1`

- Status: passed
- Case: `seed-gleif-apple` (diagnostic, source `3e2cdb878fb4b447`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 36521 input and 766 output tokens, 14759 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/seed-gleif-apple__staging__sdk-typescript__haiku-5.5__t1.json](traces/seed-gleif-apple__staging__sdk-typescript__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row seed-gleif-apple__staging__sdk-typescript__haiku-5.5__t1 --mode replay`

<a id="row-seed-gleif-apple__staging__sdk-typescript__no-model__t1"></a>

### `seed-gleif-apple__staging__sdk-typescript__no-model__t1`

- Status: passed
- Case: `seed-gleif-apple` (diagnostic, source `3e2cdb878fb4b447`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: none
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer not reached
- Dependencies: model none, backend recorded, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 7066 B of tool output
- Cost: USD 0.0000 subject (no-model) + USD 0.0000 judge = USD 0.0000
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/seed-gleif-apple__staging__sdk-typescript__no-model__t1.json](traces/seed-gleif-apple__staging__sdk-typescript__no-model__t1.json)
- Rerun: `bun run src/bin.ts run --row seed-gleif-apple__staging__sdk-typescript__no-model__t1 --mode replay`

<a id="row-seed-gleif-apple__staging__sdk-python-sync__haiku-5.5__t1"></a>

### `seed-gleif-apple__staging__sdk-python-sync__haiku-5.5__t1`

- Status: passed
- Case: `seed-gleif-apple` (diagnostic, source `3e2cdb878fb4b447`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 37186 input and 731 output tokens, 15671 B of tool output
- Cost: unknown
- Time: 2.5 s wall, 0.0 s to the first correct answer
- Trace: [traces/seed-gleif-apple__staging__sdk-python-sync__haiku-5.5__t1.json](traces/seed-gleif-apple__staging__sdk-python-sync__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row seed-gleif-apple__staging__sdk-python-sync__haiku-5.5__t1 --mode replay`

<a id="row-seed-gleif-apple__staging__sdk-python-sync__no-model__t1"></a>

### `seed-gleif-apple__staging__sdk-python-sync__no-model__t1`

- Status: passed
- Case: `seed-gleif-apple` (diagnostic, source `3e2cdb878fb4b447`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: none
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer not reached
- Dependencies: model none, backend recorded, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 7522 B of tool output
- Cost: USD 0.0000 subject (no-model) + USD 0.0000 judge = USD 0.0000
- Time: 8.0 s wall, 0.0 s to the first correct answer
- Trace: [traces/seed-gleif-apple__staging__sdk-python-sync__no-model__t1.json](traces/seed-gleif-apple__staging__sdk-python-sync__no-model__t1.json)
- Rerun: `bun run src/bin.ts run --row seed-gleif-apple__staging__sdk-python-sync__no-model__t1 --mode replay`

<a id="row-seed-gleif-apple__staging__sdk-python-async__haiku-5.5__t1"></a>

### `seed-gleif-apple__staging__sdk-python-async__haiku-5.5__t1`

- Status: passed
- Case: `seed-gleif-apple` (diagnostic, source `3e2cdb878fb4b447`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 37155 input and 766 output tokens, 15694 B of tool output
- Cost: unknown
- Time: 3.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/seed-gleif-apple__staging__sdk-python-async__haiku-5.5__t1.json](traces/seed-gleif-apple__staging__sdk-python-async__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row seed-gleif-apple__staging__sdk-python-async__haiku-5.5__t1 --mode replay`

<a id="row-seed-gleif-apple__staging__sdk-python-async__no-model__t1"></a>

### `seed-gleif-apple__staging__sdk-python-async__no-model__t1`

- Status: passed
- Case: `seed-gleif-apple` (diagnostic, source `3e2cdb878fb4b447`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: none
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer not reached
- Dependencies: model none, backend recorded, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 7522 B of tool output
- Cost: USD 0.0000 subject (no-model) + USD 0.0000 judge = USD 0.0000
- Time: 5.6 s wall, 0.0 s to the first correct answer
- Trace: [traces/seed-gleif-apple__staging__sdk-python-async__no-model__t1.json](traces/seed-gleif-apple__staging__sdk-python-async__no-model__t1.json)
- Rerun: `bun run src/bin.ts run --row seed-gleif-apple__staging__sdk-python-async__no-model__t1 --mode replay`

<a id="row-seed-hn-8863__staging__sdk-typescript__haiku-5.5__t1"></a>

### `seed-hn-8863__staging__sdk-typescript__haiku-5.5__t1`

- Status: passed
- Case: `seed-hn-8863` (diagnostic, source `9083dc872d0d5139`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 4 model calls, 3 tool calls, 41552 input and 691 output tokens, 5273 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/seed-hn-8863__staging__sdk-typescript__haiku-5.5__t1.json](traces/seed-hn-8863__staging__sdk-typescript__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row seed-hn-8863__staging__sdk-typescript__haiku-5.5__t1 --mode replay`

<a id="row-seed-hn-8863__staging__sdk-typescript__no-model__t1"></a>

### `seed-hn-8863__staging__sdk-typescript__no-model__t1`

- Status: passed
- Case: `seed-hn-8863` (diagnostic, source `9083dc872d0d5139`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: none
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer not reached
- Dependencies: model none, backend recorded, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 597 B of tool output
- Cost: USD 0.0000 subject (no-model) + USD 0.0000 judge = USD 0.0000
- Time: 3.4 s wall, 0.0 s to the first correct answer
- Trace: [traces/seed-hn-8863__staging__sdk-typescript__no-model__t1.json](traces/seed-hn-8863__staging__sdk-typescript__no-model__t1.json)
- Rerun: `bun run src/bin.ts run --row seed-hn-8863__staging__sdk-typescript__no-model__t1 --mode replay`

<a id="row-seed-hn-8863__staging__sdk-python-sync__haiku-5.5__t1"></a>

### `seed-hn-8863__staging__sdk-python-sync__haiku-5.5__t1`

- Status: passed
- Case: `seed-hn-8863` (diagnostic, source `9083dc872d0d5139`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 4 model calls, 3 tool calls, 41763 input and 626 output tokens, 5678 B of tool output
- Cost: unknown
- Time: 2.5 s wall, 0.0 s to the first correct answer
- Trace: [traces/seed-hn-8863__staging__sdk-python-sync__haiku-5.5__t1.json](traces/seed-hn-8863__staging__sdk-python-sync__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row seed-hn-8863__staging__sdk-python-sync__haiku-5.5__t1 --mode replay`

<a id="row-seed-hn-8863__staging__sdk-python-sync__no-model__t1"></a>

### `seed-hn-8863__staging__sdk-python-sync__no-model__t1`

- Status: passed
- Case: `seed-hn-8863` (diagnostic, source `9083dc872d0d5139`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: none
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer not reached
- Dependencies: model none, backend recorded, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 716 B of tool output
- Cost: USD 0.0000 subject (no-model) + USD 0.0000 judge = USD 0.0000
- Time: 8.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/seed-hn-8863__staging__sdk-python-sync__no-model__t1.json](traces/seed-hn-8863__staging__sdk-python-sync__no-model__t1.json)
- Rerun: `bun run src/bin.ts run --row seed-hn-8863__staging__sdk-python-sync__no-model__t1 --mode replay`

<a id="row-seed-hn-8863__staging__sdk-python-async__haiku-5.5__t1"></a>

### `seed-hn-8863__staging__sdk-python-async__haiku-5.5__t1`

- Status: passed
- Case: `seed-hn-8863` (diagnostic, source `9083dc872d0d5139`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 4 model calls, 3 tool calls, 42005 input and 732 output tokens, 5678 B of tool output
- Cost: unknown
- Time: 3.3 s wall, 0.0 s to the first correct answer
- Trace: [traces/seed-hn-8863__staging__sdk-python-async__haiku-5.5__t1.json](traces/seed-hn-8863__staging__sdk-python-async__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row seed-hn-8863__staging__sdk-python-async__haiku-5.5__t1 --mode replay`

<a id="row-seed-hn-8863__staging__sdk-python-async__no-model__t1"></a>

### `seed-hn-8863__staging__sdk-python-async__no-model__t1`

- Status: passed
- Case: `seed-hn-8863` (diagnostic, source `9083dc872d0d5139`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: none
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer not reached
- Dependencies: model none, backend recorded, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 716 B of tool output
- Cost: USD 0.0000 subject (no-model) + USD 0.0000 judge = USD 0.0000
- Time: 6.4 s wall, 0.0 s to the first correct answer
- Trace: [traces/seed-hn-8863__staging__sdk-python-async__no-model__t1.json](traces/seed-hn-8863__staging__sdk-python-async__no-model__t1.json)
- Rerun: `bun run src/bin.ts run --row seed-hn-8863__staging__sdk-python-async__no-model__t1 --mode replay`

<a id="row-unnamed-capability-lei__staging__sdk-typescript__haiku-5.5__t1"></a>

### `unnamed-capability-lei__staging__sdk-typescript__haiku-5.5__t1`

- Status: passed
- Case: `unnamed-capability-lei` (diagnostic, source `6ea1064b60f8afbe`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 36488 input and 668 output tokens, 14759 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/unnamed-capability-lei__staging__sdk-typescript__haiku-5.5__t1.json](traces/unnamed-capability-lei__staging__sdk-typescript__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row unnamed-capability-lei__staging__sdk-typescript__haiku-5.5__t1 --mode replay`

<a id="row-unnamed-capability-lei__staging__sdk-typescript__sonnet-5.5__t1"></a>

### `unnamed-capability-lei__staging__sdk-typescript__sonnet-5.5__t1`

- Status: passed
- Case: `unnamed-capability-lei` (diagnostic, source `6ea1064b60f8afbe`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed `claude-sonnet-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 36335 input and 633 output tokens, 14743 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/unnamed-capability-lei__staging__sdk-typescript__sonnet-5.5__t1.json](traces/unnamed-capability-lei__staging__sdk-typescript__sonnet-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row unnamed-capability-lei__staging__sdk-typescript__sonnet-5.5__t1 --mode replay`

<a id="row-unnamed-capability-lei__staging__sdk-typescript__opus-5.5__t1"></a>

### `unnamed-capability-lei__staging__sdk-typescript__opus-5.5__t1`

- Status: passed
- Case: `unnamed-capability-lei` (diagnostic, source `6ea1064b60f8afbe`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed `claude-opus-5-5`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 36557 input and 697 output tokens, 14776 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/unnamed-capability-lei__staging__sdk-typescript__opus-5.5__t1.json](traces/unnamed-capability-lei__staging__sdk-typescript__opus-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row unnamed-capability-lei__staging__sdk-typescript__opus-5.5__t1 --mode replay`

<a id="row-unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1"></a>

### `unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1`

- Status: passed
- Case: `unnamed-capability-lei` (diagnostic, source `6ea1064b60f8afbe`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 19172 input and 216 output tokens, 14809 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1.json](traces/unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1 --mode replay`

<a id="row-unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1"></a>

### `unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1`

- Status: passed
- Case: `unnamed-capability-lei` (diagnostic, source `6ea1064b60f8afbe`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 19139 input and 213 output tokens, 14803 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1.json](traces/unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1.json)
- Rerun: `bun run src/bin.ts run --row unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1 --mode replay`

<a id="row-unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1"></a>

### `unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1`

- Status: passed
- Case: `unnamed-capability-lei` (diagnostic, source `6ea1064b60f8afbe`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed `gpt-6.2-astra`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 19128 input and 219 output tokens, 14768 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1.json](traces/unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1.json)
- Rerun: `bun run src/bin.ts run --row unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1 --mode replay`

<a id="row-unnamed-capability-lei__staging__sdk-typescript__gemini-4-neon__t1"></a>

### `unnamed-capability-lei__staging__sdk-typescript__gemini-4-neon__t1`

- Status: passed
- Case: `unnamed-capability-lei` (diagnostic, source `6ea1064b60f8afbe`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 22630 input and 1066 output tokens, 14808 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/unnamed-capability-lei__staging__sdk-typescript__gemini-4-neon__t1.json](traces/unnamed-capability-lei__staging__sdk-typescript__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row unnamed-capability-lei__staging__sdk-typescript__gemini-4-neon__t1 --mode replay`

<a id="row-unnamed-capability-lei__staging__sdk-typescript__gemini-4-argon__t1"></a>

### `unnamed-capability-lei__staging__sdk-typescript__gemini-4-argon__t1`

- Status: passed
- Case: `unnamed-capability-lei` (diagnostic, source `6ea1064b60f8afbe`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-carbon`, observed `gemini-4-carbon`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 25280 input and 594 output tokens, 19942 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/unnamed-capability-lei__staging__sdk-typescript__gemini-4-argon__t1.json](traces/unnamed-capability-lei__staging__sdk-typescript__gemini-4-argon__t1.json)
- Rerun: `bun run src/bin.ts run --row unnamed-capability-lei__staging__sdk-typescript__gemini-4-argon__t1 --mode replay`

<a id="row-unnamed-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1"></a>

### `unnamed-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1`

- Status: passed
- Case: `unnamed-capability-lei` (diagnostic, source `6ea1064b60f8afbe`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 23531 input and 717 output tokens, 14786 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/unnamed-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1.json](traces/unnamed-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row unnamed-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-unnamed-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1"></a>

### `unnamed-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1`

- Status: passed
- Case: `unnamed-capability-lei` (diagnostic, source `6ea1064b60f8afbe`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: zai-glm-5.4 (openrouter; requested `zai-glm-5.4`, advertised `z-ai/glm-5.4`, observed `z-ai/glm-5.4`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 21633 input and 610 output tokens, 14683 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/unnamed-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1.json](traces/unnamed-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1.json)
- Rerun: `bun run src/bin.ts run --row unnamed-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1 --mode replay`

<a id="row-unnamed-capability-lei__staging__sdk-typescript__kimi-3.1__t1"></a>

### `unnamed-capability-lei__staging__sdk-typescript__kimi-3.1__t1`

- Status: passed
- Case: `unnamed-capability-lei` (diagnostic, source `6ea1064b60f8afbe`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised `moonshotai/kimi-k3.1-pro`, observed `moonshotai/kimi-k3.1-pro`)
- Trial 1, mode replay, batch `2026-12-05-replay-committed`, started 2026-12-05T00:41:23.680Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 21384 input and 806 output tokens, 14803 B of tool output
- Cost: unknown
- Time: 0.2 s wall, 0.0 s to the first correct answer
- Trace: [traces/unnamed-capability-lei__staging__sdk-typescript__kimi-3.1__t1.json](traces/unnamed-capability-lei__staging__sdk-typescript__kimi-3.1__t1.json)
- Rerun: `bun run src/bin.ts run --row unnamed-capability-lei__staging__sdk-typescript__kimi-3.1__t1 --mode replay`
