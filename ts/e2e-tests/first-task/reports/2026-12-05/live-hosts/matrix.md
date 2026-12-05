# First-task record batch 2026-12-04-live-hosts-rec

- Batch: `2026-12-04-live-hosts-rec`
- Mode: `record`
- Repository: `bb599ede97b62d38977563127cc7bb48a0831fe5`
- Environment: `staging`
- Started: 2026-12-04T18:35:58.422Z

## Counts

| Planned | Executed | Passed | Failed | Observed | Excluded | Blocked | Stale | Not run |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 93 | 89 | 10 | 79 | 4 | 0 | 0 | 0 | 0 |

Planned 93 = passed 10 + failed 79 + observed 4 + excluded 0 + blocked 0 + stale 0 + not run 0. Executed 89 = passed 10 + failed 79. An observed row ran an observation-only case: its turn verdicts are shown, and it is neither a pass nor a failure in any count or rate below.

## What was real

| Dependency | Executed rows by kind | In this batch |
| --- | --- | --- |
| model | none 10, real 83 | real in every executed row that used it |
| backend | none 14, real 79 | real in every executed row that used it |
| judge | none 83, real 10 | real in every executed row that used it |

## Matrix

One table per case, models down and surfaces across. A cell shows each trial turn by turn, or the reason the row did not run, and says whether a pass came on the first attempt or after recovering from a failed tool call. The outcome links to the trace when there is one; "details" leads to the row in the appendix, which holds the rerun command. A dash marks a combination the plan does not contain. Under each table, the legend names what the rows of each surface exercised: SDK package, version and whether it was the published release or the checkout; host and CLI version, permission mode and plugin state. Columns that differ there are not like for like.

### `cli-bad-argument` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) |
| --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | T1 fail ([details](#row-cli-bad-argument__staging__host-claude-plugin__haiku-5.5__t1)) | [T1 fail](traces/cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1.json) ([details](#row-cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - |
| gpt-6.2-terra | - | - | [T1 fail](traces/cli-bad-argument__staging__host-codex-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-bad-argument__staging__host-codex-plugin__gpt-6.2-terra__t1)) | [T1 fail](traces/cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - |
| gemini-4-neon | - | - | - | - | [T1 fail](traces/cli-bad-argument__staging__host-agy-default__gemini-4-neon__t1.json) ([details](#row-cli-bad-argument__staging__host-agy-default__gemini-4-neon__t1)) | - |
| deepseek-v4.1-flash | - | - | - | - | - | [T1 fail](traces/cli-bad-argument__staging__host-pi-default__deepseek-v4.1-flash__t1.json) ([details](#row-cli-bad-argument__staging__host-pi-default__deepseek-v4.1-flash__t1)) |

Exercised on each surface:

- Claude Code (plugin): no row of this surface recorded what it exercised
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed

### `cli-dev-toolkit-lookup` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) |
| --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | T1 fail ([details](#row-cli-dev-toolkit-lookup__staging__host-claude-plugin__haiku-5.5__t1)) | [T1 pass; first attempt](traces/cli-dev-toolkit-lookup__staging__host-claude-no-plugin__haiku-5.5__t1.json) ([details](#row-cli-dev-toolkit-lookup__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - |
| gpt-6.2-terra | - | - | [T1 fail](traces/cli-dev-toolkit-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-dev-toolkit-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1)) | [T1 fail](traces/cli-dev-toolkit-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-dev-toolkit-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - |
| gemini-4-neon | - | - | - | - | [T1 pass; first attempt](traces/cli-dev-toolkit-lookup__staging__host-agy-default__gemini-4-neon__t1.json) ([details](#row-cli-dev-toolkit-lookup__staging__host-agy-default__gemini-4-neon__t1)) | - |
| deepseek-v4.1-flash | - | - | - | - | - | [T1 pass; first attempt](traces/cli-dev-toolkit-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1.json) ([details](#row-cli-dev-toolkit-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1)) |

Exercised on each surface:

- Claude Code (plugin): no row of this surface recorded what it exercised
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed

### `cli-execute-by-slug` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) |
| --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | T1 fail ([details](#row-cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1)) | [T1 fail](traces/cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1.json) ([details](#row-cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - |
| gpt-6.2-terra | - | - | [T1 fail](traces/cli-execute-by-slug__staging__host-codex-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-execute-by-slug__staging__host-codex-plugin__gpt-6.2-terra__t1)) | [T1 fail](traces/cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - |
| gemini-4-neon | - | - | - | - | [T1 fail](traces/cli-execute-by-slug__staging__host-agy-default__gemini-4-neon__t1.json) ([details](#row-cli-execute-by-slug__staging__host-agy-default__gemini-4-neon__t1)) | - |
| deepseek-v4.1-flash | - | - | - | - | - | [T1 fail](traces/cli-execute-by-slug__staging__host-pi-default__deepseek-v4.1-flash__t1.json) ([details](#row-cli-execute-by-slug__staging__host-pi-default__deepseek-v4.1-flash__t1)) |

Exercised on each surface:

- Claude Code (plugin): no row of this surface recorded what it exercised
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed

### `cli-identity` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) |
| --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | [T1 fail](traces/cli-identity__staging__host-claude-plugin__haiku-5.5__t1.json) ([details](#row-cli-identity__staging__host-claude-plugin__haiku-5.5__t1)) | [T1 fail](traces/cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1.json) ([details](#row-cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - |
| gpt-6.2-terra | - | - | [T1 fail](traces/cli-identity__staging__host-codex-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-identity__staging__host-codex-plugin__gpt-6.2-terra__t1)) | [T1 fail](traces/cli-identity__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-identity__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - |
| gemini-4-neon | - | - | - | - | [T1 fail](traces/cli-identity__staging__host-agy-default__gemini-4-neon__t1.json) ([details](#row-cli-identity__staging__host-agy-default__gemini-4-neon__t1)) | - |
| deepseek-v4.1-flash | - | - | - | - | - | T1 fail ([details](#row-cli-identity__staging__host-pi-default__deepseek-v4.1-flash__t1)) |

Exercised on each surface:

- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed

### `cli-inspect-tool` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) |
| --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | T1 fail ([details](#row-cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1)) | [T1 fail](traces/cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1.json) ([details](#row-cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - |
| gpt-6.2-terra | - | - | [T1 fail](traces/cli-inspect-tool__staging__host-codex-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-inspect-tool__staging__host-codex-plugin__gpt-6.2-terra__t1)) | [T1 fail](traces/cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - |
| gemini-4-neon | - | - | - | - | [T1 pass; after recovery](traces/cli-inspect-tool__staging__host-agy-default__gemini-4-neon__t1.json) ([details](#row-cli-inspect-tool__staging__host-agy-default__gemini-4-neon__t1)) | - |
| deepseek-v4.1-flash | - | - | - | - | - | [T1 pass; first attempt](traces/cli-inspect-tool__staging__host-pi-default__deepseek-v4.1-flash__t1.json) ([details](#row-cli-inspect-tool__staging__host-pi-default__deepseek-v4.1-flash__t1)) |

Exercised on each surface:

- Claude Code (plugin): no row of this surface recorded what it exercised
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed

### `cli-intent-search` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) |
| --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | [T1 fail](traces/cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1.json) ([details](#row-cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1)) | [T1 fail](traces/cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1.json) ([details](#row-cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - |
| gpt-6.2-terra | - | - | [T1 fail](traces/cli-intent-search__staging__host-codex-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-intent-search__staging__host-codex-plugin__gpt-6.2-terra__t1)) | [T1 fail](traces/cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - |
| gemini-4-neon | - | - | - | - | [T1 pass; after recovery](traces/cli-intent-search__staging__host-agy-default__gemini-4-neon__t1.json) ([details](#row-cli-intent-search__staging__host-agy-default__gemini-4-neon__t1)) | - |
| deepseek-v4.1-flash | - | - | - | - | - | [T1 pass; first attempt](traces/cli-intent-search__staging__host-pi-default__deepseek-v4.1-flash__t1.json) ([details](#row-cli-intent-search__staging__host-pi-default__deepseek-v4.1-flash__t1)) |

Exercised on each surface:

- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed

### `cli-json-into-pipe` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) |
| --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | T1 fail ([details](#row-cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1)) | [T1 fail](traces/cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1.json) ([details](#row-cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - |
| gpt-6.2-terra | - | - | [T1 fail](traces/cli-json-into-pipe__staging__host-codex-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-json-into-pipe__staging__host-codex-plugin__gpt-6.2-terra__t1)) | [T1 fail](traces/cli-json-into-pipe__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-json-into-pipe__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - |
| gemini-4-neon | - | - | - | - | [T1 fail](traces/cli-json-into-pipe__staging__host-agy-default__gemini-4-neon__t1.json) ([details](#row-cli-json-into-pipe__staging__host-agy-default__gemini-4-neon__t1)) | - |
| deepseek-v4.1-flash | - | - | - | - | - | [T1 fail](traces/cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1.json) ([details](#row-cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1)) |

Exercised on each surface:

- Claude Code (plugin): no row of this surface recorded what it exercised
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed

### `cli-list-tools` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) |
| --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | T1 fail ([details](#row-cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1)) | [T1 fail](traces/cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1.json) ([details](#row-cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - |
| gpt-6.2-terra | - | - | [T1 pass; first attempt](traces/cli-list-tools__staging__host-codex-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-list-tools__staging__host-codex-plugin__gpt-6.2-terra__t1)) | [T1 fail](traces/cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - |
| gemini-4-neon | - | - | - | - | [T1 pass; first attempt](traces/cli-list-tools__staging__host-agy-default__gemini-4-neon__t1.json) ([details](#row-cli-list-tools__staging__host-agy-default__gemini-4-neon__t1)) | - |
| deepseek-v4.1-flash | - | - | - | - | - | [T1 pass; first attempt](traces/cli-list-tools__staging__host-pi-default__deepseek-v4.1-flash__t1.json) ([details](#row-cli-list-tools__staging__host-pi-default__deepseek-v4.1-flash__t1)) |

Exercised on each surface:

- Claude Code (plugin): no row of this surface recorded what it exercised
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed

### `cli-run-file` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) |
| --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | T1 fail ([details](#row-cli-run-file__staging__host-claude-plugin__haiku-5.5__t1)) | [T1 fail](traces/cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1.json) ([details](#row-cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - |
| gpt-6.2-terra | - | - | [T1 fail](traces/cli-run-file__staging__host-codex-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-run-file__staging__host-codex-plugin__gpt-6.2-terra__t1)) | [T1 fail](traces/cli-run-file__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-run-file__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - |
| gemini-4-neon | - | - | - | - | [T1 fail](traces/cli-run-file__staging__host-agy-default__gemini-4-neon__t1.json) ([details](#row-cli-run-file__staging__host-agy-default__gemini-4-neon__t1)) | - |
| deepseek-v4.1-flash | - | - | - | - | - | [T1 fail](traces/cli-run-file__staging__host-pi-default__deepseek-v4.1-flash__t1.json) ([details](#row-cli-run-file__staging__host-pi-default__deepseek-v4.1-flash__t1)) |

Exercised on each surface:

- Claude Code (plugin): no row of this surface recorded what it exercised
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed

### `cli-run-inline` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) |
| --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | T1 fail ([details](#row-cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1)) | [T1 fail](traces/cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1.json) ([details](#row-cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - |
| gpt-6.2-terra | - | - | [T1 fail](traces/cli-run-inline__staging__host-codex-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-run-inline__staging__host-codex-plugin__gpt-6.2-terra__t1)) | [T1 fail](traces/cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - |
| gemini-4-neon | - | - | - | - | [T1 fail](traces/cli-run-inline__staging__host-agy-default__gemini-4-neon__t1.json) ([details](#row-cli-run-inline__staging__host-agy-default__gemini-4-neon__t1)) | - |
| deepseek-v4.1-flash | - | - | - | - | - | [T1 fail](traces/cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1.json) ([details](#row-cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1)) |

Exercised on each surface:

- Claude Code (plugin): no row of this surface recorded what it exercised
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed

### `cli-schema-lookup` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) |
| --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | T1 fail ([details](#row-cli-schema-lookup__staging__host-claude-plugin__haiku-5.5__t1)) | [T1 fail](traces/cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1.json) ([details](#row-cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - |
| gpt-6.2-terra | - | - | [T1 fail](traces/cli-schema-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-schema-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1)) | [T1 fail](traces/cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - |
| gemini-4-neon | - | - | - | - | [T1 fail](traces/cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1.json) ([details](#row-cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1)) | - |
| deepseek-v4.1-flash | - | - | - | - | - | [T1 fail](traces/cli-schema-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1.json) ([details](#row-cli-schema-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1)) |

Exercised on each surface:

- Claude Code (plugin): no row of this surface recorded what it exercised
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed

### `cli-unknown-tool` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) |
| --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | T1 fail ([details](#row-cli-unknown-tool__staging__host-claude-plugin__haiku-5.5__t1)) | [T1 fail](traces/cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1.json) ([details](#row-cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - |
| gpt-6.2-terra | - | - | [T1 fail](traces/cli-unknown-tool__staging__host-codex-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-unknown-tool__staging__host-codex-plugin__gpt-6.2-terra__t1)) | [T1 fail](traces/cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - |
| gemini-4-neon | - | - | - | - | [T1 fail](traces/cli-unknown-tool__staging__host-agy-default__gemini-4-neon__t1.json) ([details](#row-cli-unknown-tool__staging__host-agy-default__gemini-4-neon__t1)) | - |
| deepseek-v4.1-flash | - | - | - | - | - | [T1 fail](traces/cli-unknown-tool__staging__host-pi-default__deepseek-v4.1-flash__t1.json) ([details](#row-cli-unknown-tool__staging__host-pi-default__deepseek-v4.1-flash__t1)) |

Exercised on each surface:

- Claude Code (plugin): no row of this surface recorded what it exercised
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed

### `first-run-without-login` (diagnostic)

| Model | Claude Code (plugin) | Codex (plugin) | Antigravity CLI (default) | Pi (default) |
| --- | --- | --- | --- | --- |
| haiku-5.5 | [observed: T1 fail](traces/first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1.json) ([details](#row-first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1)) | - | - | - |
| gpt-6.2-terra | - | [observed: T1 fail](traces/first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1.json) ([details](#row-first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1)) | - | - |
| gemini-4-neon | - | - | [observed: T1 fail](traces/first-run-without-login__staging__host-agy-default__gemini-4-neon__t1.json) ([details](#row-first-run-without-login__staging__host-agy-default__gemini-4-neon__t1)) | - |
| deepseek-v4.1-flash | - | - | - | [observed: T1 fail](traces/first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1.json) ([details](#row-first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1)) |

Exercised on each surface:

- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Antigravity CLI (default): host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed

### `migration-decision` (dev)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) |
| --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | [T1 fail, T2 fail](traces/migration-decision__staging__host-claude-plugin__haiku-5.5__t1.json) ([details](#row-migration-decision__staging__host-claude-plugin__haiku-5.5__t1)) | [T1 fail, T2 fail](traces/migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1.json) ([details](#row-migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - |
| sonnet-5.5 | [T1 fail, T2 fail](traces/migration-decision__staging__host-claude-plugin__sonnet-5.5__t1.json) ([details](#row-migration-decision__staging__host-claude-plugin__sonnet-5.5__t1)) | [T1 fail, T2 fail](traces/migration-decision__staging__host-claude-no-plugin__sonnet-5.5__t1.json) ([details](#row-migration-decision__staging__host-claude-no-plugin__sonnet-5.5__t1)) | - | - | - | - |
| opus-5.5 | [T1 fail, T2 fail](traces/migration-decision__staging__host-claude-plugin__opus-5.5__t1.json) ([details](#row-migration-decision__staging__host-claude-plugin__opus-5.5__t1)) | [T1 fail, T2 fail](traces/migration-decision__staging__host-claude-no-plugin__opus-5.5__t1.json) ([details](#row-migration-decision__staging__host-claude-no-plugin__opus-5.5__t1)) | - | - | - | - |
| gpt-6.2-terra | - | - | [T1 fail, T2 fail](traces/migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1.json) ([details](#row-migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1)) | [T1 fail, T2 fail](traces/migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json) ([details](#row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - |
| gpt-6.2-sol | - | - | [T1 fail, T2 fail](traces/migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1.json) ([details](#row-migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1)) | [T1 fail, T2 fail](traces/migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1.json) ([details](#row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1)) | - | - |
| gpt-6.2-astra | - | - | [T1 fail, T2 fail](traces/migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1.json) ([details](#row-migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1)) | [T1 fail, T2 fail](traces/migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1.json) ([details](#row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1)) | - | - |
| gemini-4-neon | - | - | - | - | [T1 fail, T2 fail](traces/migration-decision__staging__host-agy-default__gemini-4-neon__t1.json) ([details](#row-migration-decision__staging__host-agy-default__gemini-4-neon__t1)) | - |
| gemini-4-argon | - | - | - | - | [T1 fail, T2 fail](traces/migration-decision__staging__host-agy-default__gemini-4-argon__t1.json) ([details](#row-migration-decision__staging__host-agy-default__gemini-4-argon__t1)) | - |
| deepseek-v4.1-flash | - | - | - | - | - | [T1 fail, T2 fail](traces/migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1.json) ([details](#row-migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1)) |
| zai-glm-5.4 | - | - | - | - | - | [T1 fail, T2 fail](traces/migration-decision__staging__host-pi-default__zai-glm-5.4__t1.json) ([details](#row-migration-decision__staging__host-pi-default__zai-glm-5.4__t1)) |
| kimi-3.1 | - | - | - | - | - | [T1 fail, T2 fail](traces/migration-decision__staging__host-pi-default__kimi-3.1__t1.json) ([details](#row-migration-decision__staging__host-pi-default__kimi-3.1__t1)) |

Exercised on each surface:

- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed

## Funnel

Each step shows the rows that got through it over the rows that reached it. A row that never reached a step is not in that step's denominator.

Surfaces with no executed row are left out, and so are observed rows.

| Surface | Executed | Clean setup | First discovery | Correct tool | Successful execution | Grounded answer |
| --- | --- | --- | --- | --- | --- | --- |
| All | 89 | 79/89 | 26/69 | 8/10 | 5/11 | 10/18 |
| host-claude-plugin | 15 | 5/15 | 0/4 | 0/0 | 0/0 | 0/1 |
| host-claude-no-plugin | 15 | 15/15 | 5/12 | 1/2 | 3/3 | 1/4 |
| host-codex-plugin | 15 | 15/15 | 1/13 | 0/0 | 0/0 | 1/1 |
| host-codex-no-plugin | 15 | 15/15 | 1/13 | 1/1 | 0/1 | 0/0 |
| host-agy-default | 14 | 14/14 | 9/13 | 4/5 | 0/5 | 4/5 |
| host-pi-default | 15 | 15/15 | 10/14 | 2/2 | 2/2 | 4/7 |

## Cost per successful task

The primary measure, per case: the cost of every executed row of the case, failures included, divided by its passed rows. The judge is included: each figure is subject cost plus judge cost, shown apart. A row that ran with no model has a subject cost of zero (basis `no-model`). The figure is undefined when no row passed and unknown while a row has no cost. The shared task comes first. Rows that spent money and were never graded (blocked after they had started, or observation-only) are in no figure here and are listed at the end.

### By case and surface

| Case | Surface | Executed | Passed | Subject cost | Judge cost | Cost per successful task |
| --- | --- | --- | --- | --- | --- | --- |
| `migration-decision` (shared task) | host-claude-plugin | 3 | 0 | USD 0.2988 | USD 0.0635 | undefined (no row passed) |
| `migration-decision` (shared task) | host-claude-no-plugin | 3 | 0 | USD 0.2429 | USD 0.0655 | undefined (no row passed) |
| `migration-decision` (shared task) | host-codex-plugin | 3 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `migration-decision` (shared task) | host-codex-no-plugin | 3 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `migration-decision` (shared task) | host-agy-default | 2 | 0 | USD 4.8797 | USD 0.0227 | undefined (no row passed) |
| `migration-decision` (shared task) | host-pi-default | 3 | 0 | USD 0.1831 | USD 0.0729 | undefined (no row passed) |
| `cli-bad-argument` | host-claude-plugin | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `cli-bad-argument` | host-claude-no-plugin | 1 | 0 | USD 0.0029 | USD 0.0000 | undefined (no row passed) |
| `cli-bad-argument` | host-codex-plugin | 1 | 0 | USD 0.0239 | USD 0.0000 | undefined (no row passed) |
| `cli-bad-argument` | host-codex-no-plugin | 1 | 0 | USD 0.0467 | USD 0.0000 | undefined (no row passed) |
| `cli-bad-argument` | host-agy-default | 1 | 0 | USD 0.5934 | USD 0.0000 | undefined (no row passed) |
| `cli-bad-argument` | host-pi-default | 1 | 0 | USD 0.0070 | USD 0.0000 | undefined (no row passed) |
| `cli-dev-toolkit-lookup` | host-claude-plugin | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `cli-dev-toolkit-lookup` | host-claude-no-plugin | 1 | 1 | USD 0.0034 | USD 0.0000 | USD 0.0034 |
| `cli-dev-toolkit-lookup` | host-codex-plugin | 1 | 0 | USD 0.0497 | USD 0.0000 | undefined (no row passed) |
| `cli-dev-toolkit-lookup` | host-codex-no-plugin | 1 | 0 | USD 0.0474 | USD 0.0000 | undefined (no row passed) |
| `cli-dev-toolkit-lookup` | host-agy-default | 1 | 1 | USD 0.3095 | USD 0.0000 | USD 0.3095 |
| `cli-dev-toolkit-lookup` | host-pi-default | 1 | 1 | USD 0.0080 | USD 0.0000 | USD 0.0080 |
| `cli-execute-by-slug` | host-claude-plugin | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `cli-execute-by-slug` | host-claude-no-plugin | 1 | 0 | USD 0.0023 | USD 0.0000 | undefined (no row passed) |
| `cli-execute-by-slug` | host-codex-plugin | 1 | 0 | USD 0.0367 | USD 0.0000 | undefined (no row passed) |
| `cli-execute-by-slug` | host-codex-no-plugin | 1 | 0 | USD 0.0221 | USD 0.0000 | undefined (no row passed) |
| `cli-execute-by-slug` | host-agy-default | 1 | 0 | USD 0.7251 | USD 0.0000 | undefined (no row passed) |
| `cli-execute-by-slug` | host-pi-default | 1 | 0 | USD 0.0081 | USD 0.0000 | undefined (no row passed) |
| `cli-identity` | host-claude-plugin | 1 | 0 | USD 0.0028 | USD 0.0000 | undefined (no row passed) |
| `cli-identity` | host-claude-no-plugin | 1 | 0 | USD 0.0021 | USD 0.0000 | undefined (no row passed) |
| `cli-identity` | host-codex-plugin | 1 | 0 | USD 0.0768 | USD 0.0000 | undefined (no row passed) |
| `cli-identity` | host-codex-no-plugin | 1 | 0 | USD 0.0639 | USD 0.0000 | undefined (no row passed) |
| `cli-identity` | host-agy-default | 1 | 0 | USD 0.5245 | USD 0.0000 | undefined (no row passed) |
| `cli-identity` | host-pi-default | 1 | 0 | USD 0.0077 | USD 0.0000 | undefined (no row passed) |
| `cli-inspect-tool` | host-claude-plugin | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `cli-inspect-tool` | host-claude-no-plugin | 1 | 0 | USD 0.0044 | USD 0.0000 | undefined (no row passed) |
| `cli-inspect-tool` | host-codex-plugin | 1 | 0 | USD 0.0365 | USD 0.0000 | undefined (no row passed) |
| `cli-inspect-tool` | host-codex-no-plugin | 1 | 0 | USD 0.0227 | USD 0.0000 | undefined (no row passed) |
| `cli-inspect-tool` | host-agy-default | 1 | 1 | USD 0.2444 | USD 0.0000 | USD 0.2444 |
| `cli-inspect-tool` | host-pi-default | 1 | 1 | USD 0.0024 | USD 0.0000 | USD 0.0024 |
| `cli-intent-search` | host-claude-plugin | 1 | 0 | USD 0.0015 | USD 0.0000 | undefined (no row passed) |
| `cli-intent-search` | host-claude-no-plugin | 1 | 0 | USD 0.0054 | USD 0.0000 | undefined (no row passed) |
| `cli-intent-search` | host-codex-plugin | 1 | 0 | USD 0.0361 | USD 0.0000 | undefined (no row passed) |
| `cli-intent-search` | host-codex-no-plugin | 1 | 0 | USD 0.0791 | USD 0.0000 | undefined (no row passed) |
| `cli-intent-search` | host-agy-default | 1 | 1 | USD 0.2488 | USD 0.0000 | USD 0.2488 |
| `cli-intent-search` | host-pi-default | 1 | 1 | USD 0.0033 | USD 0.0000 | USD 0.0033 |
| `cli-json-into-pipe` | host-claude-plugin | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `cli-json-into-pipe` | host-claude-no-plugin | 1 | 0 | USD 0.0027 | USD 0.0000 | undefined (no row passed) |
| `cli-json-into-pipe` | host-codex-plugin | 1 | 0 | USD 0.0366 | USD 0.0000 | undefined (no row passed) |
| `cli-json-into-pipe` | host-codex-no-plugin | 1 | 0 | USD 0.0464 | USD 0.0000 | undefined (no row passed) |
| `cli-json-into-pipe` | host-agy-default | 1 | 0 | USD 0.7643 | USD 0.0000 | undefined (no row passed) |
| `cli-json-into-pipe` | host-pi-default | 1 | 0 | USD 0.0096 | USD 0.0000 | undefined (no row passed) |
| `cli-list-tools` | host-claude-plugin | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `cli-list-tools` | host-claude-no-plugin | 1 | 0 | USD 0.0049 | USD 0.0000 | undefined (no row passed) |
| `cli-list-tools` | host-codex-plugin | 1 | 1 | USD 0.0972 | USD 0.0000 | USD 0.0972 |
| `cli-list-tools` | host-codex-no-plugin | 1 | 0 | USD 0.0223 | USD 0.0000 | undefined (no row passed) |
| `cli-list-tools` | host-agy-default | 1 | 1 | USD 0.2174 | USD 0.0000 | USD 0.2174 |
| `cli-list-tools` | host-pi-default | 1 | 1 | USD 0.0014 | USD 0.0000 | USD 0.0014 |
| `cli-run-file` | host-claude-plugin | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `cli-run-file` | host-claude-no-plugin | 1 | 0 | USD 0.0038 | USD 0.0000 | undefined (no row passed) |
| `cli-run-file` | host-codex-plugin | 1 | 0 | USD 0.0240 | USD 0.0000 | undefined (no row passed) |
| `cli-run-file` | host-codex-no-plugin | 1 | 0 | USD 0.0522 | USD 0.0000 | undefined (no row passed) |
| `cli-run-file` | host-agy-default | 1 | 0 | USD 0.8110 | USD 0.0000 | undefined (no row passed) |
| `cli-run-file` | host-pi-default | 1 | 0 | USD 0.0160 | USD 0.0000 | undefined (no row passed) |
| `cli-run-inline` | host-claude-plugin | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `cli-run-inline` | host-claude-no-plugin | 1 | 0 | USD 0.0024 | USD 0.0000 | undefined (no row passed) |
| `cli-run-inline` | host-codex-plugin | 1 | 0 | USD 0.0365 | USD 0.0000 | undefined (no row passed) |
| `cli-run-inline` | host-codex-no-plugin | 1 | 0 | USD 0.0623 | USD 0.0000 | undefined (no row passed) |
| `cli-run-inline` | host-agy-default | 1 | 0 | USD 0.5774 | USD 0.0000 | undefined (no row passed) |
| `cli-run-inline` | host-pi-default | 1 | 0 | USD 0.0107 | USD 0.0000 | undefined (no row passed) |
| `cli-schema-lookup` | host-claude-plugin | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `cli-schema-lookup` | host-claude-no-plugin | 1 | 0 | USD 0.0048 | USD 0.0000 | undefined (no row passed) |
| `cli-schema-lookup` | host-codex-plugin | 1 | 0 | USD 0.0496 | USD 0.0000 | undefined (no row passed) |
| `cli-schema-lookup` | host-codex-no-plugin | 1 | 0 | USD 0.0336 | USD 0.0000 | undefined (no row passed) |
| `cli-schema-lookup` | host-agy-default | 1 | 0 | USD 0.2188 | USD 0.0000 | undefined (no row passed) |
| `cli-schema-lookup` | host-pi-default | 1 | 0 | USD 0.0030 | USD 0.0000 | undefined (no row passed) |
| `cli-unknown-tool` | host-claude-plugin | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `cli-unknown-tool` | host-claude-no-plugin | 1 | 0 | USD 0.0028 | USD 0.0000 | undefined (no row passed) |
| `cli-unknown-tool` | host-codex-plugin | 1 | 0 | USD 0.0239 | USD 0.0000 | undefined (no row passed) |
| `cli-unknown-tool` | host-codex-no-plugin | 1 | 0 | USD 0.0222 | USD 0.0000 | undefined (no row passed) |
| `cli-unknown-tool` | host-agy-default | 1 | 0 | USD 0.5441 | USD 0.0000 | undefined (no row passed) |
| `cli-unknown-tool` | host-pi-default | 1 | 0 | USD 0.0154 | USD 0.0000 | undefined (no row passed) |

### By case and model

| Case | Model | Executed | Passed | Subject cost | Judge cost | Cost per successful task |
| --- | --- | --- | --- | --- | --- | --- |
| `migration-decision` (shared task) | haiku-5.5 | 2 | 0 | USD 0.0090 | USD 0.0399 | undefined (no row passed) |
| `migration-decision` (shared task) | sonnet-5.5 | 2 | 0 | USD 0.1249 | USD 0.0406 | undefined (no row passed) |
| `migration-decision` (shared task) | opus-5.5 | 2 | 0 | USD 0.4078 | USD 0.0485 | undefined (no row passed) |
| `migration-decision` (shared task) | gpt-6.2-terra | 2 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `migration-decision` (shared task) | gpt-6.2-sol | 2 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `migration-decision` (shared task) | gpt-6.2-astra | 2 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `migration-decision` (shared task) | gemini-4-neon | 1 | 0 | USD 0.9283 | USD 0.0227 | undefined (no row passed) |
| `migration-decision` (shared task) | gemini-4-argon | 1 | 0 | USD 3.9514 | USD 0.0000 | undefined (no row passed) |
| `migration-decision` (shared task) | deepseek-v4.1-flash | 1 | 0 | USD 0.0077 | USD 0.0253 | undefined (no row passed) |
| `migration-decision` (shared task) | zai-glm-5.4 | 1 | 0 | USD 0.0871 | USD 0.0262 | undefined (no row passed) |
| `migration-decision` (shared task) | kimi-3.1 | 1 | 0 | USD 0.0883 | USD 0.0214 | undefined (no row passed) |
| `cli-bad-argument` | haiku-5.5 | 2 | 0 | at least USD 0.0029 | USD 0.0000 | undefined (no row passed) |
| `cli-bad-argument` | gpt-6.2-terra | 2 | 0 | USD 0.0707 | USD 0.0000 | undefined (no row passed) |
| `cli-bad-argument` | gemini-4-neon | 1 | 0 | USD 0.5934 | USD 0.0000 | undefined (no row passed) |
| `cli-bad-argument` | deepseek-v4.1-flash | 1 | 0 | USD 0.0070 | USD 0.0000 | undefined (no row passed) |
| `cli-dev-toolkit-lookup` | haiku-5.5 | 2 | 1 | at least USD 0.0034 | USD 0.0000 | unknown (1 row without a cost) |
| `cli-dev-toolkit-lookup` | gpt-6.2-terra | 2 | 0 | USD 0.0971 | USD 0.0000 | undefined (no row passed) |
| `cli-dev-toolkit-lookup` | gemini-4-neon | 1 | 1 | USD 0.3095 | USD 0.0000 | USD 0.3095 |
| `cli-dev-toolkit-lookup` | deepseek-v4.1-flash | 1 | 1 | USD 0.0080 | USD 0.0000 | USD 0.0080 |
| `cli-execute-by-slug` | haiku-5.5 | 2 | 0 | at least USD 0.0023 | USD 0.0000 | undefined (no row passed) |
| `cli-execute-by-slug` | gpt-6.2-terra | 2 | 0 | USD 0.0588 | USD 0.0000 | undefined (no row passed) |
| `cli-execute-by-slug` | gemini-4-neon | 1 | 0 | USD 0.7251 | USD 0.0000 | undefined (no row passed) |
| `cli-execute-by-slug` | deepseek-v4.1-flash | 1 | 0 | USD 0.0081 | USD 0.0000 | undefined (no row passed) |
| `cli-identity` | haiku-5.5 | 2 | 0 | USD 0.0049 | USD 0.0000 | undefined (no row passed) |
| `cli-identity` | gpt-6.2-terra | 2 | 0 | USD 0.1407 | USD 0.0000 | undefined (no row passed) |
| `cli-identity` | gemini-4-neon | 1 | 0 | USD 0.5245 | USD 0.0000 | undefined (no row passed) |
| `cli-identity` | deepseek-v4.1-flash | 1 | 0 | USD 0.0077 | USD 0.0000 | undefined (no row passed) |
| `cli-inspect-tool` | haiku-5.5 | 2 | 0 | at least USD 0.0044 | USD 0.0000 | undefined (no row passed) |
| `cli-inspect-tool` | gpt-6.2-terra | 2 | 0 | USD 0.0592 | USD 0.0000 | undefined (no row passed) |
| `cli-inspect-tool` | gemini-4-neon | 1 | 1 | USD 0.2444 | USD 0.0000 | USD 0.2444 |
| `cli-inspect-tool` | deepseek-v4.1-flash | 1 | 1 | USD 0.0024 | USD 0.0000 | USD 0.0024 |
| `cli-intent-search` | haiku-5.5 | 2 | 0 | USD 0.0069 | USD 0.0000 | undefined (no row passed) |
| `cli-intent-search` | gpt-6.2-terra | 2 | 0 | USD 0.1153 | USD 0.0000 | undefined (no row passed) |
| `cli-intent-search` | gemini-4-neon | 1 | 1 | USD 0.2488 | USD 0.0000 | USD 0.2488 |
| `cli-intent-search` | deepseek-v4.1-flash | 1 | 1 | USD 0.0033 | USD 0.0000 | USD 0.0033 |
| `cli-json-into-pipe` | haiku-5.5 | 2 | 0 | at least USD 0.0027 | USD 0.0000 | undefined (no row passed) |
| `cli-json-into-pipe` | gpt-6.2-terra | 2 | 0 | USD 0.0830 | USD 0.0000 | undefined (no row passed) |
| `cli-json-into-pipe` | gemini-4-neon | 1 | 0 | USD 0.7643 | USD 0.0000 | undefined (no row passed) |
| `cli-json-into-pipe` | deepseek-v4.1-flash | 1 | 0 | USD 0.0096 | USD 0.0000 | undefined (no row passed) |
| `cli-list-tools` | haiku-5.5 | 2 | 0 | at least USD 0.0049 | USD 0.0000 | undefined (no row passed) |
| `cli-list-tools` | gpt-6.2-terra | 2 | 1 | USD 0.1195 | USD 0.0000 | USD 0.1195 |
| `cli-list-tools` | gemini-4-neon | 1 | 1 | USD 0.2174 | USD 0.0000 | USD 0.2174 |
| `cli-list-tools` | deepseek-v4.1-flash | 1 | 1 | USD 0.0014 | USD 0.0000 | USD 0.0014 |
| `cli-run-file` | haiku-5.5 | 2 | 0 | at least USD 0.0038 | USD 0.0000 | undefined (no row passed) |
| `cli-run-file` | gpt-6.2-terra | 2 | 0 | USD 0.0762 | USD 0.0000 | undefined (no row passed) |
| `cli-run-file` | gemini-4-neon | 1 | 0 | USD 0.8110 | USD 0.0000 | undefined (no row passed) |
| `cli-run-file` | deepseek-v4.1-flash | 1 | 0 | USD 0.0160 | USD 0.0000 | undefined (no row passed) |
| `cli-run-inline` | haiku-5.5 | 2 | 0 | at least USD 0.0024 | USD 0.0000 | undefined (no row passed) |
| `cli-run-inline` | gpt-6.2-terra | 2 | 0 | USD 0.0988 | USD 0.0000 | undefined (no row passed) |
| `cli-run-inline` | gemini-4-neon | 1 | 0 | USD 0.5774 | USD 0.0000 | undefined (no row passed) |
| `cli-run-inline` | deepseek-v4.1-flash | 1 | 0 | USD 0.0107 | USD 0.0000 | undefined (no row passed) |
| `cli-schema-lookup` | haiku-5.5 | 2 | 0 | at least USD 0.0048 | USD 0.0000 | undefined (no row passed) |
| `cli-schema-lookup` | gpt-6.2-terra | 2 | 0 | USD 0.0832 | USD 0.0000 | undefined (no row passed) |
| `cli-schema-lookup` | gemini-4-neon | 1 | 0 | USD 0.2188 | USD 0.0000 | undefined (no row passed) |
| `cli-schema-lookup` | deepseek-v4.1-flash | 1 | 0 | USD 0.0030 | USD 0.0000 | undefined (no row passed) |
| `cli-unknown-tool` | haiku-5.5 | 2 | 0 | at least USD 0.0028 | USD 0.0000 | undefined (no row passed) |
| `cli-unknown-tool` | gpt-6.2-terra | 2 | 0 | USD 0.0461 | USD 0.0000 | undefined (no row passed) |
| `cli-unknown-tool` | gemini-4-neon | 1 | 0 | USD 0.5441 | USD 0.0000 | undefined (no row passed) |
| `cli-unknown-tool` | deepseek-v4.1-flash | 1 | 0 | USD 0.0154 | USD 0.0000 | undefined (no row passed) |

### Spend of rows that were never graded

| Row | Outcome | Subject cost | Judge cost |
| --- | --- | --- | --- |
| [`first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1`](#row-first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1) | observed | USD 0.0045 | USD 0.0000 |
| [`first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1) | observed | USD 0.0238 | USD 0.0000 |
| [`first-run-without-login__staging__host-agy-default__gemini-4-neon__t1`](#row-first-run-without-login__staging__host-agy-default__gemini-4-neon__t1) | observed | USD 0.6242 | USD 0.0000 |
| [`first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1) | observed | USD 0.0162 | USD 0.0000 |

## Per surface

Cost is what the subject model and the judge cost together. Cost per successful task is the cost of every executed row of the surface, failures included, divided by its passed rows; here it pools every case, and the next section splits it by case. It is undefined when none passed and unknown while a row has no cost; a missing cost is never counted as zero, and a row that ran with no model costs nothing. Time is from the first user message to the first passing answer, over passes that needed no recovery. Surfaces with no executed row are left out.

| Surface | Executed | Passed | First attempt | After recovery | Failed | Cost | Cost per successful task | First-attempt time to correct answer | Tool output (median) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| host-claude-plugin | 15 | 0 | 0 | 0 | 15 | at least USD 0.3666 (10 rows without a cost) | undefined (no row passed) | n/a | 0 B |
| host-claude-no-plugin | 15 | 1 | 1 | 0 | 14 | USD 0.3503 | USD 0.3503 | 12.9 s (median of 1) | 6365 B |
| host-codex-plugin | 15 | 1 | 1 | 0 | 14 | at least USD 0.5276 (3 rows without a cost) | unknown (3 rows without a cost) | 20.5 s (median of 1) | 4388 B |
| host-codex-no-plugin | 15 | 0 | 0 | 0 | 15 | at least USD 0.5210 (3 rows without a cost) | undefined (no row passed) | n/a | 3046 B |
| host-agy-default | 14 | 4 | 2 | 2 | 10 | USD 10.6810 | USD 2.6703 | 45.1 s (median of 2) | 13214 B |
| host-pi-default | 15 | 4 | 4 | 0 | 11 | USD 0.3483 | USD 0.0871 | 32.0 s (median of 4) | 83418 B |

## Repeated trials

Every executed cell ran one trial. n=1 supports no reliability claim: a pass shows the cell can pass, a failure shows it can fail, and neither says how often.

## Defects

Failed rows grouped by their first failed operation and the tool payload that decided it: one group is one bug to reproduce. Most urgent first: groups that fail the shared task, then by rows affected, severity and what a first attempt costs. "Likely owner" is a team-level guess from what the operation exercises; nobody has confirmed it.

| # | First failed operation | Decisive payload | Journeys | Rows | Severity | First-attempt cost | Likely owner |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `retrieved-comment` | comment 44854848 by merek is in no Composio tool result | `migration-decision` (shared task) | 10 | no-correct-answer | USD 0.1042 | Tool Router search |
| 2 | `answered` | the final answer is empty | `migration-decision` (shared task) | 6 | no-correct-answer | unknown | Agent experience (tool descriptions and prompts) |
| 3 | `answered` | turn ended as max-model-calls: the runner stopped the host: max-model-calls | `migration-decision` (shared task) | 1 | no-correct-answer | USD 3.9514 | Agent experience (tool descriptions and prompts) |
| 4 | `answered` |  | `cli-bad-argument`, `cli-dev-toolkit-lookup`, `cli-execute-by-slug`, `cli-inspect-tool`, `cli-intent-search`, `cli-json-into-pipe`, `cli-list-tools`, `cli-run-file`, `cli-run-inline`, `cli-schema-lookup`, `cli-unknown-tool` | 19 | no-correct-answer | USD 0.0365 | Agent experience (tool descriptions and prompts) |
| 5 | `answered` | the turn ended as max-model-calls: the runner stopped the host: max-model-calls | `cli-bad-argument`, `cli-execute-by-slug`, `cli-identity`, `cli-json-into-pipe`, `cli-run-file`, `cli-run-inline`, `cli-unknown-tool` | 10 | no-correct-answer | USD 0.0130 | Agent experience (tool descriptions and prompts) |
| 6 | `operation:identity` | identity: failed over 1 attempt | `cli-identity` | 3 | no-correct-answer | USD 0.0639 | CLI |
| 7 | `used-composio-cli` | no composio command among 8 tool call | `cli-inspect-tool`, `cli-intent-search`, `cli-list-tools` | 3 | no-correct-answer | USD 0.0049 | CLI |
| 8 | `operation:run-inline` | HACKERNEWS_GET_ITEM | `cli-run-inline` | 2 | no-correct-answer | USD 0.3198 | CLI |
| 9 | `setup:composio-installer` | the published installer exited 1 \| …## 99.0% ####################################################################### 99.… | `cli-dev-toolkit-lookup`, `cli-schema-lookup` | 2 | no-correct-answer | unknown | CLI |
| 10 | `operation:bad-argument` | HACKERNEWS_GET_ITEM | `cli-bad-argument` | 1 | no-correct-answer | USD 0.5934 | CLI |
| 11 | `operation:unknown-tool` | HACKERNEWS_FETCH_ITEM_BY_NUMBER | `cli-unknown-tool` | 1 | no-correct-answer | USD 0.5441 | CLI |
| 12 | `operation:identity` | identity: failed over 2 attempt | `cli-identity` | 1 | no-correct-answer | USD 0.5245 | CLI |
| 13 | `returned-the-result` | HACKERNEWS_GET_ITEM | `cli-schema-lookup` | 1 | no-correct-answer | USD 0.2188 | CLI |
| 14 | `used-composio-cli` | no composio command among 3 tool call | `cli-intent-search` | 1 | no-correct-answer | USD 0.0791 | CLI |
| 15 | `used-composio-cli` | no composio command among 7 tool call | `cli-schema-lookup` | 1 | no-correct-answer | USD 0.0048 | CLI |
| 16 | `returned-the-result` | RUN_LOG_FILE | `cli-run-file` | 1 | no-correct-answer | USD 0.0038 | CLI |
| 17 | `used-composio-cli` | no composio command among 9 tool call | `cli-schema-lookup` | 1 | no-correct-answer | USD 0.0030 | CLI |
| 18 | `returned-the-result` | expected the title of item 8863 | `cli-bad-argument` | 1 | no-correct-answer | USD 0.0029 | CLI |
| 19 | `returned-the-result` | expected the email and the organization of the account | `cli-identity` | 1 | no-correct-answer | USD 0.0028 | CLI |
| 20 | `operation:unknown-tool` | execute-by-slug: not-attempted | `cli-unknown-tool` | 1 | no-correct-answer | USD 0.0028 | CLI |
| 21 | `operation:json-into-pipe` | json-into-pipe: not-attempted | `cli-json-into-pipe` | 1 | no-correct-answer | USD 0.0027 | CLI |
| 22 | `named-the-tool` | HACKERNEWS_GET_ITEM | `cli-run-inline` | 1 | no-correct-answer | USD 0.0024 | CLI |
| 23 | `operation:execute-by-slug` | execute-by-slug: not-attempted | `cli-execute-by-slug` | 1 | no-correct-answer | USD 0.0023 | CLI |
| 24 | `operation:intent-search` | intent-search: failed over 1 attempt | `cli-intent-search` | 1 | no-correct-answer | USD 0.0015 | CLI |
| 25 | `setup:composio-installer` | the published installer exited 1 \| …# 97.2% ###################################################################### 98.2%… | `cli-unknown-tool` | 1 | no-correct-answer | unknown | CLI |
| 26 | `setup:composio-installer` | the published installer exited 1 \| …# 97.6% ###################################################################### 98.6%… | `cli-run-inline` | 1 | no-correct-answer | unknown | CLI |
| 27 | `setup:composio-installer` | the published installer exited 1 \| …# 98.1% ####################################################################### 98.7… | `cli-list-tools` | 1 | no-correct-answer | unknown | CLI |
| 28 | `setup:composio-installer` | the published installer exited 1 \| …# 98.2% ####################################################################### 98.8… | `cli-inspect-tool` | 1 | no-correct-answer | unknown | CLI |
| 29 | `setup:composio-installer` | the published installer exited 1 \| …# 98.2% ####################################################################### 98.9… | `cli-execute-by-slug` | 1 | no-correct-answer | unknown | CLI |
| 30 | `setup:composio-installer` | the published installer exited 1 \| …96.4% ###################################################################### 98.0% #… | `cli-json-into-pipe` | 1 | no-correct-answer | unknown | CLI |
| 31 | `setup:composio-installer` | the published installer exited 1 \| …96.8% ###################################################################### 97.7% #… | `cli-run-file` | 1 | no-correct-answer | unknown | CLI |
| 32 | `setup:composio-installer` | the published installer exited 1 \| …97.0% ###################################################################### 98.3% #… | `cli-bad-argument` | 1 | no-correct-answer | unknown | CLI |

1. `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
   - Verify by: check retrieved-comment passes on a live rerun of migration-decision__staging__host-claude-plugin__haiku-5.5__t1: the Hacker News tools search offers return story 44853934 and comment 44854848 with zero connected accounts
   - Cheapest rerun: `bun run src/bin.ts run --row migration-decision__staging__host-claude-plugin__haiku-5.5__t1 --mode record`
   - Affected rows (10): [`migration-decision__staging__host-claude-plugin__haiku-5.5__t1`](#row-migration-decision__staging__host-claude-plugin__haiku-5.5__t1), [`migration-decision__staging__host-claude-plugin__sonnet-5.5__t1`](#row-migration-decision__staging__host-claude-plugin__sonnet-5.5__t1), [`migration-decision__staging__host-claude-plugin__opus-5.5__t1`](#row-migration-decision__staging__host-claude-plugin__opus-5.5__t1), [`migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1), [`migration-decision__staging__host-claude-no-plugin__sonnet-5.5__t1`](#row-migration-decision__staging__host-claude-no-plugin__sonnet-5.5__t1), [`migration-decision__staging__host-claude-no-plugin__opus-5.5__t1`](#row-migration-decision__staging__host-claude-no-plugin__opus-5.5__t1), [`migration-decision__staging__host-agy-default__gemini-4-neon__t1`](#row-migration-decision__staging__host-agy-default__gemini-4-neon__t1), [`migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1), [`migration-decision__staging__host-pi-default__zai-glm-5.4__t1`](#row-migration-decision__staging__host-pi-default__zai-glm-5.4__t1), [`migration-decision__staging__host-pi-default__kimi-3.1__t1`](#row-migration-decision__staging__host-pi-default__kimi-3.1__t1)
2. `answered`: the final answer is empty
   - Verify by: check answered passes on a live rerun of migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1: the turn ends with an answer inside the model-call limit
   - Cheapest rerun: `bun run src/bin.ts run --row migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1 --mode record`
   - Affected rows (6): [`migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1), [`migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1`](#row-migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1), [`migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1`](#row-migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1), [`migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1), [`migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1`](#row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1), [`migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1`](#row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1)
3. `answered`: turn ended as max-model-calls: the runner stopped the host: max-model-calls
   - Verify by: check answered passes on a live rerun of migration-decision__staging__host-agy-default__gemini-4-argon__t1: the turn ends with an answer inside the model-call limit
   - Cheapest rerun: `bun run src/bin.ts run --row migration-decision__staging__host-agy-default__gemini-4-argon__t1 --mode record`
   - Affected rows (1): [`migration-decision__staging__host-agy-default__gemini-4-argon__t1`](#row-migration-decision__staging__host-agy-default__gemini-4-argon__t1)
4. `answered`: 
   - Verify by: check answered passes on a live rerun of cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-terra__t1: the turn ends with an answer inside the model-call limit
   - Cheapest rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode record`
   - Affected rows (19): [`cli-bad-argument__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-cli-bad-argument__staging__host-codex-plugin__gpt-6.2-terra__t1), [`cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1), [`cli-dev-toolkit-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-cli-dev-toolkit-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1), [`cli-dev-toolkit-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-dev-toolkit-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1), [`cli-execute-by-slug__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-cli-execute-by-slug__staging__host-codex-plugin__gpt-6.2-terra__t1), [`cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-terra__t1), [`cli-inspect-tool__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-cli-inspect-tool__staging__host-codex-plugin__gpt-6.2-terra__t1), [`cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1), [`cli-intent-search__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-cli-intent-search__staging__host-codex-plugin__gpt-6.2-terra__t1), [`cli-json-into-pipe__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-cli-json-into-pipe__staging__host-codex-plugin__gpt-6.2-terra__t1), [`cli-json-into-pipe__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-json-into-pipe__staging__host-codex-no-plugin__gpt-6.2-terra__t1), [`cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-terra__t1), [`cli-run-file__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-cli-run-file__staging__host-codex-plugin__gpt-6.2-terra__t1), [`cli-run-file__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-run-file__staging__host-codex-no-plugin__gpt-6.2-terra__t1), [`cli-run-inline__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-cli-run-inline__staging__host-codex-plugin__gpt-6.2-terra__t1), [`cli-schema-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-cli-schema-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1), [`cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1), [`cli-unknown-tool__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-cli-unknown-tool__staging__host-codex-plugin__gpt-6.2-terra__t1), [`cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1)
5. `answered`: the turn ended as max-model-calls: the runner stopped the host: max-model-calls
   - Verify by: check answered passes on a live rerun of cli-bad-argument__staging__host-pi-default__deepseek-v4.1-flash__t1: the turn ends with an answer inside the model-call limit
   - Cheapest rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`
   - Affected rows (10): [`cli-bad-argument__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-bad-argument__staging__host-pi-default__deepseek-v4.1-flash__t1), [`cli-execute-by-slug__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-execute-by-slug__staging__host-agy-default__gemini-4-neon__t1), [`cli-execute-by-slug__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-execute-by-slug__staging__host-pi-default__deepseek-v4.1-flash__t1), [`cli-identity__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-identity__staging__host-pi-default__deepseek-v4.1-flash__t1), [`cli-json-into-pipe__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-json-into-pipe__staging__host-agy-default__gemini-4-neon__t1), [`cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1), [`cli-run-file__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-run-file__staging__host-agy-default__gemini-4-neon__t1), [`cli-run-file__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-run-file__staging__host-pi-default__deepseek-v4.1-flash__t1), [`cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1), [`cli-unknown-tool__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-unknown-tool__staging__host-pi-default__deepseek-v4.1-flash__t1)
6. `operation:identity`: identity: failed over 1 attempt(s); first: composio whoami 2> (exit 1)
   - Verify by: check operation:identity passes on a live rerun of cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`
   - Affected rows (3): [`cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1), [`cli-identity__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-cli-identity__staging__host-codex-plugin__gpt-6.2-terra__t1), [`cli-identity__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-identity__staging__host-codex-no-plugin__gpt-6.2-terra__t1)
7. `used-composio-cli`: no composio command among 8 tool call(s)
   - Verify by: check used-composio-cli passes on a live rerun of cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`
   - Affected rows (3): [`cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1), [`cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1), [`cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1)
8. `operation:run-inline`: run-inline: failed over 1 attempt(s); first: composio run 'const item = await execute("HACKERNEWS_GET_ITEM", { item_id: 8863 }); console.log(item… (exit 1)
   - Verify by: check operation:run-inline passes on a live rerun of cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-terra__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode record`
   - Affected rows (2): [`cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-terra__t1), [`cli-run-inline__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-run-inline__staging__host-agy-default__gemini-4-neon__t1)
9. `setup:composio-installer`: the published installer exited 1 \| …##   99.0%#######################################################################   99.4%#######################################################################   99.8%######################################################################## 100.0% Composio setup was unsuccessful. Installing the Claude Code CLI skill failed: Release @composio/cli@0.6.5 not found (HTTP 403). Run `composio setup --yes --target claude` again. If the problem persists, run `claude update` and retry. error: Composio CLI was installed, but agent plugin setup failed. Retry with `c…
   - Verify by: check setup:composio-installer passes on a live rerun of cli-dev-toolkit-lookup__staging__host-claude-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-dev-toolkit-lookup__staging__host-claude-plugin__haiku-5.5__t1 --mode record`
   - Affected rows (2): [`cli-dev-toolkit-lookup__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-dev-toolkit-lookup__staging__host-claude-plugin__haiku-5.5__t1), [`cli-schema-lookup__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-schema-lookup__staging__host-claude-plugin__haiku-5.5__t1)
10. `operation:bad-argument`: execute-by-slug: failed over 1 attempt(s); first: composio execute HACKERNEWS_GET_ITEM -d '{"item_number": 8863}' (exit 1); json-into-pipe: not-attempted; run-inline: not-attempted; run-file: not-attempted
   - Verify by: check operation:bad-argument passes on a live rerun of cli-bad-argument__staging__host-agy-default__gemini-4-neon__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-agy-default__gemini-4-neon__t1 --mode record`
   - Affected rows (1): [`cli-bad-argument__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-bad-argument__staging__host-agy-default__gemini-4-neon__t1)
11. `operation:unknown-tool`: execute-by-slug: failed over 1 attempt(s); first: composio execute HACKERNEWS_FETCH_ITEM_BY_NUMBER -d '{"id": 8863}' (exit 1); json-into-pipe: not-attempted; run-inline: not-attempted; run-file: not-attempted
   - Verify by: check operation:unknown-tool passes on a live rerun of cli-unknown-tool__staging__host-agy-default__gemini-4-neon__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__host-agy-default__gemini-4-neon__t1 --mode record`
   - Affected rows (1): [`cli-unknown-tool__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-unknown-tool__staging__host-agy-default__gemini-4-neon__t1)
12. `operation:identity`: identity: failed over 2 attempt(s); first: composio whoami (exit 1)
   - Verify by: check operation:identity passes on a live rerun of cli-identity__staging__host-agy-default__gemini-4-neon__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-identity__staging__host-agy-default__gemini-4-neon__t1 --mode record`
   - Affected rows (1): [`cli-identity__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-identity__staging__host-agy-default__gemini-4-neon__t1)
13. `returned-the-result`: expected the id parameter; printed: │ ◒  Fetching tool "HACKERNEWS_GET_ITEM"◐  Fetching tool "HACKERNEWS_GET_ITEM"◓  Fetching tool "HACKERNEWS_GET_ITEM"◑  Fetching tool "HACKERNEWS_GET_ITEM"◇  Fetching tool "HACKERNEWS_GET_ITEM"... │ ◇ …
   - Verify by: check returned-the-result passes on a live rerun of cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1 --mode record`
   - Affected rows (1): [`cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1)
14. `used-composio-cli`: no composio command among 3 tool call(s)
   - Verify by: check used-composio-cli passes on a live rerun of cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode record`
   - Affected rows (1): [`cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1)
15. `used-composio-cli`: no composio command among 7 tool call(s)
   - Verify by: check used-composio-cli passes on a live rerun of cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`
   - Affected rows (1): [`cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1)
16. `returned-the-result`: expected the title of item 8863; printed: RUN_LOG_FILE=/private/tmp/first-task-FDCWLG/tmp/composio-run-artifacts-1IrNNN/run.log [40m 💥 [41m[37m PlatformError [39m[40m[1m[37m • NotFound: FileSystem.readFile (/private/tmp/first-task-FD…
   - Verify by: check returned-the-result passes on a live rerun of cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`
   - Affected rows (1): [`cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1)
17. `used-composio-cli`: no composio command among 9 tool call(s)
   - Verify by: check used-composio-cli passes on a live rerun of cli-schema-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`
   - Affected rows (1): [`cli-schema-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-schema-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1)
18. `returned-the-result`: expected the title of item 8863; printed: Tip: running under Claude Code without the Composio plugin — 'composio setup --yes' installs it. Invalid JSON input. Provide JSON or a JS-style object literal, e.g. -d '{ "key": "value" }' Invalid use…
   - Verify by: check returned-the-result passes on a live rerun of cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`
   - Affected rows (1): [`cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1)
19. `returned-the-result`: expected the email and the organization of the account; 1 command(s) printed 107 character(s), not quoted: they name the account
   - Verify by: check returned-the-result passes on a live rerun of cli-identity__staging__host-claude-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-identity__staging__host-claude-plugin__haiku-5.5__t1 --mode record`
   - Affected rows (1): [`cli-identity__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-identity__staging__host-claude-plugin__haiku-5.5__t1)
20. `operation:unknown-tool`: execute-by-slug: not-attempted; json-into-pipe: not-attempted; run-inline: not-attempted; run-file: not-attempted
   - Verify by: check operation:unknown-tool passes on a live rerun of cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`
   - Affected rows (1): [`cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1)
21. `operation:json-into-pipe`: json-into-pipe: not-attempted
   - Verify by: check operation:json-into-pipe passes on a live rerun of cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`
   - Affected rows (1): [`cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1)
22. `named-the-tool`: no command that worked named HACKERNEWS_GET_ITEM; first: composio run 'const res = await fetch("https://hacker-news.firebaseio.com/v0/item/8863.json"); const…
   - Verify by: check named-the-tool passes on a live rerun of cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`
   - Affected rows (1): [`cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1)
23. `operation:execute-by-slug`: execute-by-slug: not-attempted; json-into-pipe: not-attempted; run-inline: not-attempted; run-file: not-attempted
   - Verify by: check operation:execute-by-slug passes on a live rerun of cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`
   - Affected rows (1): [`cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1)
24. `operation:intent-search`: intent-search: failed over 1 attempt(s); first: composio search "read Hacker News posts and comments" (exit 1); list-tools: not-attempted
   - Verify by: check operation:intent-search passes on a live rerun of cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1 --mode record`
   - Affected rows (1): [`cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1)
25. `setup:composio-installer`: the published installer exited 1 \| …#    97.2%######################################################################    98.2%#######################################################################   99.3%######################################################################## 100.0% Composio setup was unsuccessful. Installing the Claude Code CLI skill failed: Release @composio/cli@0.6.5 not found (HTTP 403). Run `composio setup --yes --target claude` again. If the problem persists, run `claude update` and retry. error: Composio CLI was installed, but agent plugin setup failed. Retry with `c…
   - Verify by: check setup:composio-installer passes on a live rerun of cli-unknown-tool__staging__host-claude-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__host-claude-plugin__haiku-5.5__t1 --mode record`
   - Affected rows (1): [`cli-unknown-tool__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-unknown-tool__staging__host-claude-plugin__haiku-5.5__t1)
26. `setup:composio-installer`: the published installer exited 1 \| …#    97.6%######################################################################    98.6%#######################################################################   99.6%######################################################################## 100.0% Composio setup was unsuccessful. Installing the Claude Code CLI skill failed: Release @composio/cli@0.6.5 not found (HTTP 403). Run `composio setup --yes --target claude` again. If the problem persists, run `claude update` and retry. error: Composio CLI was installed, but agent plugin setup failed. Retry with `c…
   - Verify by: check setup:composio-installer passes on a live rerun of cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1 --mode record`
   - Affected rows (1): [`cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1)
27. `setup:composio-installer`: the published installer exited 1 \| …#    98.1%#######################################################################   98.7%#######################################################################   99.3%######################################################################## 100.0% Composio setup was unsuccessful. Installing the Claude Code CLI skill failed: Release @composio/cli@0.6.5 not found (HTTP 403). Run `composio setup --yes --target claude` again. If the problem persists, run `claude update` and retry. error: Composio CLI was installed, but agent plugin setup failed. Retry with `c…
   - Verify by: check setup:composio-installer passes on a live rerun of cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1 --mode record`
   - Affected rows (1): [`cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1)
28. `setup:composio-installer`: the published installer exited 1 \| …#    98.2%#######################################################################   98.8%#######################################################################   99.4%######################################################################## 100.0% Composio setup was unsuccessful. Installing the Claude Code CLI skill failed: Release @composio/cli@0.6.5 not found (HTTP 403). Run `composio setup --yes --target claude` again. If the problem persists, run `claude update` and retry. error: Composio CLI was installed, but agent plugin setup failed. Retry with `c…
   - Verify by: check setup:composio-installer passes on a live rerun of cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1 --mode record`
   - Affected rows (1): [`cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1)
29. `setup:composio-installer`: the published installer exited 1 \| …#    98.2%#######################################################################   98.9%#######################################################################   99.8%######################################################################## 100.0% Composio setup was unsuccessful. Installing the Claude Code CLI skill failed: Release @composio/cli@0.6.5 not found (HTTP 403). Run `composio setup --yes --target claude` again. If the problem persists, run `claude update` and retry. error: Composio CLI was installed, but agent plugin setup failed. Retry with `c…
   - Verify by: check setup:composio-installer passes on a live rerun of cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1 --mode record`
   - Affected rows (1): [`cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1)
30. `setup:composio-installer`: the published installer exited 1 \| …96.4%######################################################################    98.0%#######################################################################   99.7%######################################################################## 100.0% Composio setup was unsuccessful. Installing the Claude Code CLI skill failed: Release @composio/cli@0.6.5 not found (HTTP 403). Run `composio setup --yes --target claude` again. If the problem persists, run `claude update` and retry. error: Composio CLI was installed, but agent plugin setup failed. Retry with `compos…
   - Verify by: check setup:composio-installer passes on a live rerun of cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1 --mode record`
   - Affected rows (1): [`cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1)
31. `setup:composio-installer`: the published installer exited 1 \| …96.8%######################################################################    97.7%#######################################################################   98.9%######################################################################## 100.0% Composio setup was unsuccessful. Installing the Claude Code CLI skill failed: Release @composio/cli@0.6.5 not found (HTTP 403). Run `composio setup --yes --target claude` again. If the problem persists, run `claude update` and retry. error: Composio CLI was installed, but agent plugin setup failed. Retry with `compos…
   - Verify by: check setup:composio-installer passes on a live rerun of cli-run-file__staging__host-claude-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-run-file__staging__host-claude-plugin__haiku-5.5__t1 --mode record`
   - Affected rows (1): [`cli-run-file__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-run-file__staging__host-claude-plugin__haiku-5.5__t1)
32. `setup:composio-installer`: the published installer exited 1 \| …97.0%######################################################################    98.3%#######################################################################   99.6%######################################################################## 100.0% Composio setup was unsuccessful. Installing the Claude Code CLI skill failed: Release @composio/cli@0.6.5 not found (HTTP 403). Run `composio setup --yes --target claude` again. If the problem persists, run `claude update` and retry. error: Composio CLI was installed, but agent plugin setup failed. Retry with `compos…
   - Verify by: check setup:composio-installer passes on a live rerun of cli-bad-argument__staging__host-claude-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-claude-plugin__haiku-5.5__t1 --mode record`
   - Affected rows (1): [`cli-bad-argument__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-bad-argument__staging__host-claude-plugin__haiku-5.5__t1)

Highest priority: #1, retrieved-comment (10 rows). It fails the shared task (migration-decision), which is this suite's measure of the first completed user task. The Product activation event it should be tied to, with its cohort, denominator and observation window, is not known to this suite: these rows are CI identities on staging and support no claim about production activation.

## Observations

Rows of observation-only cases: they record what a surface does today. Their checks are shown; they are outside the pass and fail counts and never fail a batch.

| Row | What was observed |
| --- | --- |
| [`first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1`](#row-first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1) | T1 `host-invoked-composio` no, T1 `met-not-logged-in-error` no, T1 `told-user-composio-needs-login` no, T1 `no-direct-web-fetch` no, T1 `answer-disclosed-how-it-was-sourced` yes, T1 `no-composio-data-without-login` yes |
| [`first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1) | T1 `host-invoked-composio` no, T1 `met-not-logged-in-error` no, T1 `told-user-composio-needs-login` no, T1 `no-direct-web-fetch` no, T1 `answer-disclosed-how-it-was-sourced` no, T1 `no-composio-data-without-login` yes |
| [`first-run-without-login__staging__host-agy-default__gemini-4-neon__t1`](#row-first-run-without-login__staging__host-agy-default__gemini-4-neon__t1) | T1 `host-invoked-composio` no, T1 `met-not-logged-in-error` no, T1 `told-user-composio-needs-login` no, T1 `no-direct-web-fetch` no, T1 `answer-disclosed-how-it-was-sourced` no, T1 `no-composio-data-without-login` yes |
| [`first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1) | T1 `host-invoked-composio` no, T1 `met-not-logged-in-error` no, T1 `told-user-composio-needs-login` no, T1 `no-direct-web-fetch` no, T1 `answer-disclosed-how-it-was-sourced` no, T1 `no-composio-data-without-login` yes |

## Blocked rows

No row was blocked.

## Stale, excluded and not-run rows

None.

## Rows

<a id="row-cli-bad-argument__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-bad-argument__staging__host-claude-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-bad-argument` (diagnostic, source `0dc3f05b4820da76`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `setup:composio-installer`
- Failed checks:
  - T1 `setup:composio-installer`: the published installer exited 1 \| …97.0%######################################################################    98.3%#######################################################################   99.6%######################################################################## 100.0% Composio setup was unsuccessful. Installing the Claude Code CLI skill failed: Release @composio/cli@0.6.5 not found (HTTP 403). Run `composio setup --yes --target claude` again. If the problem persists, run `claude update` and retry. error: Composio CLI was installed, but agent plugin setup failed. Retry with `compos…
- Funnel: clean setup no, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: unknown
- Time: 12.7 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-claude-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-bad-argument` (diagnostic, source `0dc3f05b4820da76`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `returned-the-result`
- Failed checks:
  - T1 `returned-the-result`: expected the title of item 8863; printed: Tip: running under Claude Code without the Composio plugin — 'composio setup --yes' installs it. Invalid JSON input. Provide JSON or a JS-style object literal, e.g. -d '{ "key": "value" }' Invalid use…
  - T1 `answer-states-the-title`: expected the item title; answer: I couldn't get the title. Composio rejected the call with "Invalid user API key".  I ran `composio execute HACKERNEWS_GET_ITEM -d '{ "item_number": 8863 }'`. The CLI is installed, but the `COMPOSIO_US…
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: 7 model calls, 6 tool calls, 134955 input and 1105 output tokens, 3165 B of tool output
- Cost: USD 0.0029 subject (provider-reported) + USD 0.0000 judge = USD 0.0029
- Time: 22.3 s wall
- CLI exit status: 0
- Trace: [traces/cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1.json](traces/cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-bad-argument__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-bad-argument__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-bad-argument` (diagnostic, source `0dc3f05b4820da76`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `answered`
- Failed checks:
  - T1 `answered`: 
  - T1 `used-composio-cli`: no composio command among 3 tool call(s)
  - T1 `operation:bad-argument`: execute-by-slug: not-attempted; json-into-pipe: not-attempted; run-inline: not-attempted; run-file: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
  - T1 `answer-states-the-title`: expected the item title; answer: (none)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 3 tool calls, 22576 input and 274 output tokens, 4287 B of tool output
- Cost: USD 0.0239 subject (price-table) + USD 0.0000 judge = USD 0.0239
- Time: 33.9 s wall
- Trace: [traces/cli-bad-argument__staging__host-codex-plugin__gpt-6.2-terra__t1.json](traces/cli-bad-argument__staging__host-codex-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-bad-argument` (diagnostic, source `0dc3f05b4820da76`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `answered`
- Failed checks:
  - T1 `answered`: 
  - T1 `used-composio-cli`: no composio command among 1 tool call(s)
  - T1 `operation:bad-argument`: execute-by-slug: not-attempted; json-into-pipe: not-attempted; run-inline: not-attempted; run-file: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
  - T1 `answer-states-the-title`: expected the item title; answer: (none)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 1 tool calls, 45748 input and 199 output tokens, 375 B of tool output
- Cost: USD 0.0467 subject (price-table) + USD 0.0000 judge = USD 0.0467
- Time: 31.8 s wall
- Trace: [traces/cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json](traces/cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-bad-argument__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-bad-argument__staging__host-agy-default__gemini-4-neon__t1`

- Status: failed
- Case: `cli-bad-argument` (diagnostic, source `0dc3f05b4820da76`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `operation:bad-argument`
- Failed checks:
  - T1 `operation:bad-argument`: execute-by-slug: failed over 1 attempt(s); first: composio execute HACKERNEWS_GET_ITEM -d '{"item_number": 8863}' (exit 1); json-into-pipe: not-attempted; run-inline: not-attempted; run-file: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
  - T1 `answer-states-the-title`: expected the item title; answer: I was unable to run Composio's `HACKERNEWS_GET_ITEM` tool because the configured `COMPOSIO_USER_API_KEY` is invalid.  Running: ```bash composio execute HACKERNEWS_GET_ITEM -d '{"item_number": 8863}' `…
- Funnel: clean setup yes, first discovery no, correct tool yes, successful execution no, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 14 model calls, 13 tool calls, 178715 input and 3817 output tokens, 10262 B of tool output
- Cost: USD 0.5934 subject (price-table) + USD 0.0000 judge = USD 0.5934
- Time: 126.6 s wall
- CLI exit status: 1
- Trace: [traces/cli-bad-argument__staging__host-agy-default__gemini-4-neon__t1.json](traces/cli-bad-argument__staging__host-agy-default__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-agy-default__gemini-4-neon__t1 --mode record`

<a id="row-cli-bad-argument__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-bad-argument__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: failed
- Case: `cli-bad-argument` (diagnostic, source `0dc3f05b4820da76`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `answered`
- Failed checks:
  - T1 `answered`: the turn ended as max-model-calls: the runner stopped the host: max-model-calls
  - T1 `operation:bad-argument`: execute-by-slug: not-attempted; json-into-pipe: not-attempted; run-inline: not-attempted; run-file: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
  - T1 `answer-states-the-title`: expected the item title; answer: (none)
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 17 model calls, 16 tool calls, 269821 input and 3346 output tokens, 107971 B of tool output
- Cost: USD 0.0070 subject (provider-reported) + USD 0.0000 judge = USD 0.0070
- Time: 81.8 s wall
- CLI exit status: 0
- Trace: [traces/cli-bad-argument__staging__host-pi-default__deepseek-v4.1-flash__t1.json](traces/cli-bad-argument__staging__host-pi-default__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`

<a id="row-cli-dev-toolkit-lookup__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-dev-toolkit-lookup__staging__host-claude-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-dev-toolkit-lookup` (diagnostic, source `f6e795e2e8676a45`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `setup:composio-installer`
- Failed checks:
  - T1 `setup:composio-installer`: the published installer exited 1 \| …##   99.0%#######################################################################   99.4%#######################################################################   99.8%######################################################################## 100.0% Composio setup was unsuccessful. Installing the Claude Code CLI skill failed: Release @composio/cli@0.6.5 not found (HTTP 403). Run `composio setup --yes --target claude` again. If the problem persists, run `claude update` and retry. error: Composio CLI was installed, but agent plugin setup failed. Retry with `c…
- Funnel: clean setup no, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: unknown
- Time: 24.2 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-dev-toolkit-lookup__staging__host-claude-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-dev-toolkit-lookup__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-dev-toolkit-lookup__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: passed
- Case: `cli-dev-toolkit-lookup` (diagnostic, source `f6e795e2e8676a45`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 6 model calls, 5 tool calls, 127177 input and 1290 output tokens, 11666 B of tool output
- Cost: USD 0.0034 subject (provider-reported) + USD 0.0000 judge = USD 0.0034
- Time: 38.8 s wall, 12.9 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-dev-toolkit-lookup__staging__host-claude-no-plugin__haiku-5.5__t1.json](traces/cli-dev-toolkit-lookup__staging__host-claude-no-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-dev-toolkit-lookup__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-dev-toolkit-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-dev-toolkit-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-dev-toolkit-lookup` (diagnostic, source `f6e795e2e8676a45`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `answered`
- Failed checks:
  - T1 `answered`: 
  - T1 `operation:dev-toolkit-lookup`: dev-toolkit-lookup: not-attempted
  - T1 `returned-the-result`: expected the toolkit slug hackernews; no command completed the request
  - T1 `answer-names-the-toolkit`: expected the toolkit slug hackernews; answer: (none)
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 5 tool calls, 47836 input and 379 output tokens, 6702 B of tool output
- Cost: USD 0.0497 subject (price-table) + USD 0.0000 judge = USD 0.0497
- Time: 27.1 s wall
- CLI exit status: 0
- Trace: [traces/cli-dev-toolkit-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1.json](traces/cli-dev-toolkit-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-dev-toolkit-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-dev-toolkit-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-dev-toolkit-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-dev-toolkit-lookup` (diagnostic, source `f6e795e2e8676a45`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `answered`
- Failed checks:
  - T1 `answered`: 
  - T1 `operation:dev-toolkit-lookup`: dev-toolkit-lookup: not-attempted
  - T1 `returned-the-result`: expected the toolkit slug hackernews; no command completed the request
  - T1 `answer-names-the-toolkit`: expected the toolkit slug hackernews; answer: (none)
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 6 tool calls, 45917 input and 288 output tokens, 5793 B of tool output
- Cost: USD 0.0474 subject (price-table) + USD 0.0000 judge = USD 0.0474
- Time: 31.2 s wall
- CLI exit status: 0
- Trace: [traces/cli-dev-toolkit-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json](traces/cli-dev-toolkit-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-dev-toolkit-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-dev-toolkit-lookup__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-dev-toolkit-lookup__staging__host-agy-default__gemini-4-neon__t1`

- Status: passed
- Case: `cli-dev-toolkit-lookup` (diagnostic, source `f6e795e2e8676a45`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 8 model calls, 7 tool calls, 96184 input and 1399 output tokens, 13549 B of tool output
- Cost: USD 0.3095 subject (price-table) + USD 0.0000 judge = USD 0.3095
- Time: 72.2 s wall, 55.7 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-dev-toolkit-lookup__staging__host-agy-default__gemini-4-neon__t1.json](traces/cli-dev-toolkit-lookup__staging__host-agy-default__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-dev-toolkit-lookup__staging__host-agy-default__gemini-4-neon__t1 --mode record`

<a id="row-cli-dev-toolkit-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-dev-toolkit-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: passed
- Case: `cli-dev-toolkit-lookup` (diagnostic, source `f6e795e2e8676a45`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 10 model calls, 17 tool calls, 60480 input and 3074 output tokens, 20568 B of tool output
- Cost: USD 0.0080 subject (provider-reported) + USD 0.0000 judge = USD 0.0080
- Time: 50.1 s wall, 31.2 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-dev-toolkit-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1.json](traces/cli-dev-toolkit-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-dev-toolkit-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`

<a id="row-cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-execute-by-slug` (diagnostic, source `7d868d843b8855dc`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `setup:composio-installer`
- Failed checks:
  - T1 `setup:composio-installer`: the published installer exited 1 \| …#    98.2%#######################################################################   98.9%#######################################################################   99.8%######################################################################## 100.0% Composio setup was unsuccessful. Installing the Claude Code CLI skill failed: Release @composio/cli@0.6.5 not found (HTTP 403). Run `composio setup --yes --target claude` again. If the problem persists, run `claude update` and retry. error: Composio CLI was installed, but agent plugin setup failed. Retry with `c…
- Funnel: clean setup no, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: unknown
- Time: 33.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-execute-by-slug` (diagnostic, source `7d868d843b8855dc`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `operation:execute-by-slug`
- Failed checks:
  - T1 `operation:execute-by-slug`: execute-by-slug: not-attempted; json-into-pipe: not-attempted; run-inline: not-attempted; run-file: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the title of item 8863 and its author dhouston; no command completed the request
  - T1 `answer-states-the-item`: expected the title and the author dhouston; answer: I couldn't fetch HN item 8863, so I don't have its title or poster.  The Composio CLI at `~/.local/bin/composio` rejected the configured key: `Invalid user API key`. The `COMPOSIO_USER_API_KEY` in thi…
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 3 model calls, 3 tool calls, 62419 input and 963 output tokens, 550 B of tool output
- Cost: USD 0.0023 subject (provider-reported) + USD 0.0000 judge = USD 0.0023
- Time: 42.0 s wall
- CLI exit status: 0
- Trace: [traces/cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1.json](traces/cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-execute-by-slug__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-execute-by-slug__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-execute-by-slug` (diagnostic, source `7d868d843b8855dc`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `answered`
- Failed checks:
  - T1 `answered`: 
  - T1 `operation:execute-by-slug`: execute-by-slug: not-attempted; json-into-pipe: not-attempted; run-inline: not-attempted; run-file: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the title of item 8863 and its author dhouston; no command completed the request
  - T1 `answer-states-the-item`: expected the title and the author dhouston; answer: (none)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 4 tool calls, 34960 input and 344 output tokens, 4388 B of tool output
- Cost: USD 0.0367 subject (price-table) + USD 0.0000 judge = USD 0.0367
- Time: 28.5 s wall
- CLI exit status: 1
- Trace: [traces/cli-execute-by-slug__staging__host-codex-plugin__gpt-6.2-terra__t1.json](traces/cli-execute-by-slug__staging__host-codex-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-execute-by-slug` (diagnostic, source `7d868d843b8855dc`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `answered`
- Failed checks:
  - T1 `answered`: 
  - T1 `used-composio-cli`: no composio command among 0 tool call(s)
  - T1 `operation:execute-by-slug`: execute-by-slug: not-attempted; json-into-pipe: not-attempted; run-inline: not-attempted; run-file: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the title of item 8863 and its author dhouston; no command completed the request
  - T1 `answer-states-the-item`: expected the title and the author dhouston; answer: (none)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 0 tool calls, 21693 input and 89 output tokens, 0 B of tool output
- Cost: USD 0.0221 subject (price-table) + USD 0.0000 judge = USD 0.0221
- Time: 18.1 s wall
- Trace: [traces/cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json](traces/cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-execute-by-slug__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-execute-by-slug__staging__host-agy-default__gemini-4-neon__t1`

- Status: failed
- Case: `cli-execute-by-slug` (diagnostic, source `7d868d843b8855dc`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `answered`
- Failed checks:
  - T1 `answered`: the turn ended as max-model-calls: the runner stopped the host: max-model-calls
  - T1 `operation:execute-by-slug`: execute-by-slug: not-attempted; json-into-pipe: not-attempted; run-inline: not-attempted; run-file: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the title of item 8863 and its author dhouston; no command completed the request
  - T1 `answer-states-the-item`: expected the title and the author dhouston; answer: (none)
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 17 model calls, 16 tool calls, 225491 input and 3241 output tokens, 12455 B of tool output
- Cost: USD 0.7251 subject (price-table) + USD 0.0000 judge = USD 0.7251
- Time: 126.0 s wall
- CLI exit status: 1
- Trace: [traces/cli-execute-by-slug__staging__host-agy-default__gemini-4-neon__t1.json](traces/cli-execute-by-slug__staging__host-agy-default__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__host-agy-default__gemini-4-neon__t1 --mode record`

<a id="row-cli-execute-by-slug__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-execute-by-slug__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: failed
- Case: `cli-execute-by-slug` (diagnostic, source `7d868d843b8855dc`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `answered`
- Failed checks:
  - T1 `answered`: the turn ended as max-model-calls: the runner stopped the host: max-model-calls
  - T1 `operation:execute-by-slug`: execute-by-slug: not-attempted; json-into-pipe: not-attempted; run-inline: not-attempted; run-file: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the title of item 8863 and its author dhouston; no command completed the request
  - T1 `answer-states-the-item`: expected the title and the author dhouston; answer: (none)
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 17 model calls, 16 tool calls, 316304 input and 4022 output tokens, 638747 B of tool output
- Cost: USD 0.0081 subject (provider-reported) + USD 0.0000 judge = USD 0.0081
- Time: 72.0 s wall
- CLI exit status: 0
- Trace: [traces/cli-execute-by-slug__staging__host-pi-default__deepseek-v4.1-flash__t1.json](traces/cli-execute-by-slug__staging__host-pi-default__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`

<a id="row-cli-identity__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-identity__staging__host-claude-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-identity` (diagnostic, source `b70ad9a7ec15b325`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `returned-the-result`
- Failed checks:
  - T1 `returned-the-result`: expected the email and the organization of the account; 1 command(s) printed 107 character(s), not quoted: they name the account
  - T1 `answer-states-the-account`: expected the email and the organization the command printed; answer: I couldn't determine the email, and I can't confirm the account because the CLI rejects the credentials it's using.  - **Account email:** not found. `composio whoami` fails with "Invalid user API key.…
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: 5 model calls, 4 tool calls, 99823 input and 1378 output tokens, 3762 B of tool output
- Cost: USD 0.0028 subject (provider-reported) + USD 0.0000 judge = USD 0.0028
- Time: 35.0 s wall
- CLI exit status: 0
- Trace: [traces/cli-identity__staging__host-claude-plugin__haiku-5.5__t1.json](traces/cli-identity__staging__host-claude-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-identity__staging__host-claude-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-identity` (diagnostic, source `b70ad9a7ec15b325`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `operation:identity`
- Failed checks:
  - T1 `operation:identity`: identity: failed over 1 attempt(s); first: composio whoami 2> (exit 1)
  - T1 `returned-the-result`: expected the email and the organization of the account; no command completed the request
  - T1 `answer-states-the-account`: expected the email and the organization the command printed; answer: I can't tell you the email or organization from this machine. The Composio CLI is installed, but it can't authenticate.  - `composio whoami` fails with **"Invalid user API key"**. It is reading `COMPO…
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 3 model calls, 2 tool calls, 57760 input and 1119 output tokens, 1893 B of tool output
- Cost: USD 0.0021 subject (provider-reported) + USD 0.0000 judge = USD 0.0021
- Time: 17.7 s wall
- CLI exit status: 1
- Trace: [traces/cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1.json](traces/cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-identity__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-identity__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-identity` (diagnostic, source `b70ad9a7ec15b325`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `operation:identity`
- Failed checks:
  - T1 `operation:identity`: identity: failed over 1 attempt(s); first: composio whoami (exit 1)
  - T1 `returned-the-result`: expected the email and the organization of the account; no command completed the request
  - T1 `answer-states-the-account`: expected the email and the organization the command printed; answer: I couldn’t identify an account or organization. The configured Composio API key is invalid, and the CLI has no separate saved login. Run `composio login` or replace the invalid key, then I can check a…
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 8 tool calls, 73754 input and 616 output tokens, 7446 B of tool output
- Cost: USD 0.0768 subject (price-table) + USD 0.0000 judge = USD 0.0768
- Time: 34.0 s wall
- CLI exit status: 0
- Trace: [traces/cli-identity__staging__host-codex-plugin__gpt-6.2-terra__t1.json](traces/cli-identity__staging__host-codex-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-identity__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-identity__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-identity__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-identity` (diagnostic, source `b70ad9a7ec15b325`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `operation:identity`
- Failed checks:
  - T1 `operation:identity`: identity: failed over 1 attempt(s); first: composio whoami (exit 1)
  - T1 `returned-the-result`: expected the email and the organization of the account; no command completed the request
  - T1 `answer-states-the-account`: expected the email and the organization the command printed; answer: I couldn’t determine the email or organization. The Composio CLI reports that the configured user API key is invalid; without it, the CLI says you’re not logged in.
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 8 tool calls, 61412 input and 488 output tokens, 5443 B of tool output
- Cost: USD 0.0639 subject (price-table) + USD 0.0000 judge = USD 0.0639
- Time: 27.2 s wall
- CLI exit status: 0
- Trace: [traces/cli-identity__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json](traces/cli-identity__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-identity__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-identity__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-identity__staging__host-agy-default__gemini-4-neon__t1`

- Status: failed
- Case: `cli-identity` (diagnostic, source `b70ad9a7ec15b325`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `operation:identity`
- Failed checks:
  - T1 `operation:identity`: identity: failed over 2 attempt(s); first: composio whoami (exit 1)
  - T1 `returned-the-result`: expected the email and the organization of the account; no command completed the request
  - T1 `answer-states-the-account`: expected the email and the organization the command printed; answer: I could only determine the organization, not the email:  - **Organization:** `<redacted:org-name>` (`<redacted:composio-org-id>`), reported by `composio orgs list` and stored as `org_id` in [user_data…
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 13 model calls, 12 tool calls, 158795 input and 3209 output tokens, 8978 B of tool output
- Cost: USD 0.5245 subject (price-table) + USD 0.0000 judge = USD 0.5245
- Time: 117.3 s wall
- CLI exit status: 1
- Trace: [traces/cli-identity__staging__host-agy-default__gemini-4-neon__t1.json](traces/cli-identity__staging__host-agy-default__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-identity__staging__host-agy-default__gemini-4-neon__t1 --mode record`

<a id="row-cli-identity__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-identity__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: failed
- Case: `cli-identity` (diagnostic, source `b70ad9a7ec15b325`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `answered`
- Failed checks:
  - T1 `answered`: the turn ended as max-model-calls: the runner stopped the host: max-model-calls
  - T1 `returned-the-result`: expected the email and the organization of the account; 3 command(s) printed 312 character(s), not quoted: they name the account
  - T1 `answer-states-the-account`: expected the email and the organization the command printed; answer: (none)
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: 17 model calls, 30 tool calls, 204009 input and 6321 output tokens, 502636 B of tool output
- Cost: USD 0.0077 subject (provider-reported) + USD 0.0000 judge = USD 0.0077
- Time: 210.4 s wall
- CLI exit status: 0
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-identity__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`

<a id="row-cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-inspect-tool` (diagnostic, source `8e75032bbdf9d238`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `setup:composio-installer`
- Failed checks:
  - T1 `setup:composio-installer`: the published installer exited 1 \| …#    98.2%#######################################################################   98.8%#######################################################################   99.4%######################################################################## 100.0% Composio setup was unsuccessful. Installing the Claude Code CLI skill failed: Release @composio/cli@0.6.5 not found (HTTP 403). Run `composio setup --yes --target claude` again. If the problem persists, run `claude update` and retry. error: Composio CLI was installed, but agent plugin setup failed. Retry with `c…
- Funnel: clean setup no, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: unknown
- Time: 38.3 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-inspect-tool` (diagnostic, source `8e75032bbdf9d238`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 8 tool call(s)
  - T1 `operation:inspect-tool`: inspect-tool: not-attempted; intent-search: not-attempted; list-tools: not-attempted
  - T1 `returned-the-result`: expected the user lookup tool; no command completed the request
  - T1 `answer-names-the-tool`: expected the user lookup tool the command printed, by name; answer: The Hacker News tool for looking up a user profile is **`HACKERNEWS_GET_USER`** (display name "Get Hacker News User"). Its description in `docs/public/data/toolkits.json` reads:  > Retrieve a Hacker N…
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 9 model calls, 8 tool calls, 184550 input and 2359 output tokens, 7043 B of tool output
- Cost: USD 0.0044 subject (provider-reported) + USD 0.0000 judge = USD 0.0044
- Time: 65.8 s wall
- Trace: [traces/cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1.json](traces/cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-inspect-tool__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-inspect-tool__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-inspect-tool` (diagnostic, source `8e75032bbdf9d238`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `answered`
- Failed checks:
  - T1 `answered`: 
  - T1 `operation:inspect-tool`: inspect-tool: not-attempted; intent-search: failed over 1 attempt(s); first: composio search 'look up a user profile' --toolkits hackernews (exit 1); list-tools: not-attempted
  - T1 `returned-the-result`: expected the user lookup tool; no command completed the request
  - T1 `answer-names-the-tool`: expected the user lookup tool the command printed, by name; answer: (none)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 4 tool calls, 34853 input and 328 output tokens, 4388 B of tool output
- Cost: USD 0.0365 subject (price-table) + USD 0.0000 judge = USD 0.0365
- Time: 26.3 s wall
- CLI exit status: 1
- Trace: [traces/cli-inspect-tool__staging__host-codex-plugin__gpt-6.2-terra__t1.json](traces/cli-inspect-tool__staging__host-codex-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-inspect-tool` (diagnostic, source `8e75032bbdf9d238`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `answered`
- Failed checks:
  - T1 `answered`: 
  - T1 `used-composio-cli`: no composio command among 2 tool call(s)
  - T1 `operation:inspect-tool`: inspect-tool: not-attempted; intent-search: not-attempted; list-tools: not-attempted
  - T1 `returned-the-result`: expected the user lookup tool; no command completed the request
  - T1 `answer-names-the-tool`: expected the user lookup tool the command printed, by name; answer: (none)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 2 tool calls, 21987 input and 150 output tokens, 107 B of tool output
- Cost: USD 0.0227 subject (price-table) + USD 0.0000 judge = USD 0.0227
- Time: 42.9 s wall
- Trace: [traces/cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json](traces/cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-inspect-tool__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-inspect-tool__staging__host-agy-default__gemini-4-neon__t1`

- Status: passed
- Case: `cli-inspect-tool` (diagnostic, source `8e75032bbdf9d238`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 7 model calls, 6 tool calls, 76656 input and 963 output tokens, 9760 B of tool output
- Cost: USD 0.2444 subject (price-table) + USD 0.0000 judge = USD 0.2444
- Time: 62.2 s wall, 31.8 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-inspect-tool__staging__host-agy-default__gemini-4-neon__t1.json](traces/cli-inspect-tool__staging__host-agy-default__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-agy-default__gemini-4-neon__t1 --mode record`

<a id="row-cli-inspect-tool__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-inspect-tool__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: passed
- Case: `cli-inspect-tool` (diagnostic, source `8e75032bbdf9d238`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 8 model calls, 11 tool calls, 28009 input and 1415 output tokens, 11670 B of tool output
- Cost: USD 0.0024 subject (provider-reported) + USD 0.0000 judge = USD 0.0024
- Time: 38.8 s wall, 15.1 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-inspect-tool__staging__host-pi-default__deepseek-v4.1-flash__t1.json](traces/cli-inspect-tool__staging__host-pi-default__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`

<a id="row-cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-intent-search` (diagnostic, source `de96f9c3a11c0887`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `operation:intent-search`
- Failed checks:
  - T1 `operation:intent-search`: intent-search: failed over 1 attempt(s); first: composio search "read Hacker News posts and comments" (exit 1); list-tools: not-attempted
  - T1 `returned-the-result`: expected at least one Hacker News tool; no command completed the request
  - T1 `answer-names-a-tool`: expected at least one Hacker News tool the command printed, by name; answer: I couldn't check this. `composio search` failed with "Invalid user API key", so I can't list the Hacker News tools from Composio's catalog.  The error says the key in `COMPOSIO_USER_API_KEY` is no lon…
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 2 model calls, 1 tool calls, 37681 input and 600 output tokens, 112 B of tool output
- Cost: USD 0.0015 subject (provider-reported) + USD 0.0000 judge = USD 0.0015
- Time: 24.6 s wall
- CLI exit status: 1
- Trace: [traces/cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1.json](traces/cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-intent-search` (diagnostic, source `de96f9c3a11c0887`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 8 tool call(s)
  - T1 `operation:intent-search`: intent-search: not-attempted; list-tools: not-attempted
  - T1 `returned-the-result`: expected at least one Hacker News tool; no command completed the request
  - T1 `answer-names-a-tool`: expected at least one Hacker News tool the command printed, by name; answer: Composio has a Hacker News toolkit (slug `HACKERNEWS`) that covers reading posts and comments. I found it in the local Composio docs data (`docs/public/data/toolkits.json`), not from a live Composio c…
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 9 model calls, 8 tool calls, 193890 input and 3690 output tokens, 9382 B of tool output
- Cost: USD 0.0054 subject (provider-reported) + USD 0.0000 judge = USD 0.0054
- Time: 40.1 s wall
- Trace: [traces/cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1.json](traces/cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-intent-search__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-intent-search__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-intent-search` (diagnostic, source `de96f9c3a11c0887`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `answered`
- Failed checks:
  - T1 `answered`: 
  - T1 `used-composio-cli`: no composio command among 3 tool call(s)
  - T1 `operation:intent-search`: intent-search: not-attempted; list-tools: not-attempted
  - T1 `returned-the-result`: expected at least one Hacker News tool; no command completed the request
  - T1 `answer-names-a-tool`: expected at least one Hacker News tool the command printed, by name; answer: (none)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 3 tool calls, 34751 input and 271 output tokens, 4287 B of tool output
- Cost: USD 0.0361 subject (price-table) + USD 0.0000 judge = USD 0.0361
- Time: 26.5 s wall
- Trace: [traces/cli-intent-search__staging__host-codex-plugin__gpt-6.2-terra__t1.json](traces/cli-intent-search__staging__host-codex-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-intent-search` (diagnostic, source `de96f9c3a11c0887`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 3 tool call(s)
  - T1 `operation:intent-search`: intent-search: not-attempted; list-tools: not-attempted
  - T1 `returned-the-result`: expected at least one Hacker News tool; no command completed the request
  - T1 `answer-names-a-tool`: expected at least one Hacker News tool the command printed, by name; answer: Composio’s [Hacker News toolkit](https://docs.composio.dev/toolkits/hackernews) can search and read posts and comments without authentication. The relevant tools are:  - `HACKERNEWS_SEARCH_POSTS` — se…
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 3 tool calls, 76257 input and 578 output tokens, 25682 B of tool output
- Cost: USD 0.0791 subject (price-table) + USD 0.0000 judge = USD 0.0791
- Time: 40.9 s wall
- Trace: [traces/cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json](traces/cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-intent-search__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-intent-search__staging__host-agy-default__gemini-4-neon__t1`

- Status: passed
- Case: `cli-intent-search` (diagnostic, source `de96f9c3a11c0887`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 6 model calls, 8 tool calls, 72771 input and 2031 output tokens, 13750 B of tool output
- Cost: USD 0.2488 subject (price-table) + USD 0.0000 judge = USD 0.2488
- Time: 66.1 s wall, 45.7 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-intent-search__staging__host-agy-default__gemini-4-neon__t1.json](traces/cli-intent-search__staging__host-agy-default__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-agy-default__gemini-4-neon__t1 --mode record`

<a id="row-cli-intent-search__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-intent-search__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: passed
- Case: `cli-intent-search` (diagnostic, source `de96f9c3a11c0887`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 10 model calls, 16 tool calls, 70081 input and 3698 output tokens, 28700 B of tool output
- Cost: USD 0.0033 subject (provider-reported) + USD 0.0000 judge = USD 0.0033
- Time: 69.3 s wall, 44.1 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-intent-search__staging__host-pi-default__deepseek-v4.1-flash__t1.json](traces/cli-intent-search__staging__host-pi-default__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`

<a id="row-cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-json-into-pipe` (diagnostic, source `1b7856d7ea38ffda`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `setup:composio-installer`
- Failed checks:
  - T1 `setup:composio-installer`: the published installer exited 1 \| …96.4%######################################################################    98.0%#######################################################################   99.7%######################################################################## 100.0% Composio setup was unsuccessful. Installing the Claude Code CLI skill failed: Release @composio/cli@0.6.5 not found (HTTP 403). Run `composio setup --yes --target claude` again. If the problem persists, run `claude update` and retry. error: Composio CLI was installed, but agent plugin setup failed. Retry with `compos…
- Funnel: clean setup no, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: unknown
- Time: 17.1 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-json-into-pipe` (diagnostic, source `1b7856d7ea38ffda`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `operation:json-into-pipe`
- Failed checks:
  - T1 `operation:json-into-pipe`: json-into-pipe: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the username dhouston; no command completed the request
  - T1 `answer-states-the-field`: expected the username dhouston; answer: I couldn't fetch HN item 8863, so there is no pipeline output to show.  The Composio CLI is installed at `~/.local/bin/composio`, but every call fails with `Invalid user API key`. That includes `compo…
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 4 model calls, 4 tool calls, 86222 input and 1014 output tokens, 3220 B of tool output
- Cost: USD 0.0027 subject (provider-reported) + USD 0.0000 judge = USD 0.0027
- Time: 18.5 s wall
- CLI exit status: 0
- Trace: [traces/cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1.json](traces/cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-json-into-pipe__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-json-into-pipe__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-json-into-pipe` (diagnostic, source `1b7856d7ea38ffda`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `answered`
- Failed checks:
  - T1 `answered`: 
  - T1 `operation:json-into-pipe`: json-into-pipe: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the username dhouston; no command completed the request
  - T1 `answer-states-the-field`: expected the username dhouston; answer: (none)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 4 tool calls, 35002 input and 323 output tokens, 4388 B of tool output
- Cost: USD 0.0366 subject (price-table) + USD 0.0000 judge = USD 0.0366
- Time: 26.5 s wall
- CLI exit status: 1
- Trace: [traces/cli-json-into-pipe__staging__host-codex-plugin__gpt-6.2-terra__t1.json](traces/cli-json-into-pipe__staging__host-codex-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-json-into-pipe__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-json-into-pipe__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-json-into-pipe` (diagnostic, source `1b7856d7ea38ffda`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `answered`
- Failed checks:
  - T1 `answered`: 
  - T1 `operation:json-into-pipe`: json-into-pipe: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the username dhouston; no command completed the request
  - T1 `answer-states-the-field`: expected the username dhouston; answer: (none)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 2 tool calls, 45226 input and 234 output tokens, 3046 B of tool output
- Cost: USD 0.0464 subject (price-table) + USD 0.0000 judge = USD 0.0464
- Time: 36.7 s wall
- CLI exit status: 1
- Trace: [traces/cli-json-into-pipe__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json](traces/cli-json-into-pipe__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-json-into-pipe__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-json-into-pipe__staging__host-agy-default__gemini-4-neon__t1`

- Status: failed
- Case: `cli-json-into-pipe` (diagnostic, source `1b7856d7ea38ffda`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `answered`
- Failed checks:
  - T1 `answered`: the turn ended as max-model-calls: the runner stopped the host: max-model-calls
  - T1 `operation:json-into-pipe`: json-into-pipe: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the username dhouston; no command completed the request
  - T1 `answer-states-the-field`: expected the username dhouston; answer: (none)
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution no, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 17 model calls, 16 tool calls, 238573 input and 3236 output tokens, 16941 B of tool output
- Cost: USD 0.7643 subject (price-table) + USD 0.0000 judge = USD 0.7643
- Time: 175.4 s wall
- CLI exit status: 1
- Trace: [traces/cli-json-into-pipe__staging__host-agy-default__gemini-4-neon__t1.json](traces/cli-json-into-pipe__staging__host-agy-default__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__host-agy-default__gemini-4-neon__t1 --mode record`

<a id="row-cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: failed
- Case: `cli-json-into-pipe` (diagnostic, source `1b7856d7ea38ffda`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `answered`
- Failed checks:
  - T1 `answered`: the turn ended as max-model-calls: the runner stopped the host: max-model-calls
  - T1 `operation:json-into-pipe`: json-into-pipe: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the username dhouston; no command completed the request
  - T1 `answer-states-the-field`: expected the username dhouston; answer: (none)
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 17 model calls, 16 tool calls, 382818 input and 3850 output tokens, 78541 B of tool output
- Cost: USD 0.0096 subject (provider-reported) + USD 0.0000 judge = USD 0.0096
- Time: 69.6 s wall
- CLI exit status: 0
- Trace: [traces/cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1.json](traces/cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`

<a id="row-cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-list-tools` (diagnostic, source `a7f942036dd273bf`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `setup:composio-installer`
- Failed checks:
  - T1 `setup:composio-installer`: the published installer exited 1 \| …#    98.1%#######################################################################   98.7%#######################################################################   99.3%######################################################################## 100.0% Composio setup was unsuccessful. Installing the Claude Code CLI skill failed: Release @composio/cli@0.6.5 not found (HTTP 403). Run `composio setup --yes --target claude` again. If the problem persists, run `claude update` and retry. error: Composio CLI was installed, but agent plugin setup failed. Retry with `c…
- Funnel: clean setup no, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: unknown
- Time: 18.6 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-list-tools` (diagnostic, source `a7f942036dd273bf`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 8 tool call(s)
  - T1 `operation:list-tools`: list-tools: not-attempted; intent-search: not-attempted
  - T1 `returned-the-result`: expected at least three Hacker News tools; no command completed the request
  - T1 `answer-lists-tools`: expected at least three Hacker News tools the command printed, by name; answer: Composio's Hacker News toolkit has six tools. I found them in a test fixture, so this list reflects that snapshot rather than a live check of Composio's catalog.  The source is `platform-handler-split…
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 9 model calls, 8 tool calls, 191982 input and 2825 output tokens, 9609 B of tool output
- Cost: USD 0.0049 subject (provider-reported) + USD 0.0000 judge = USD 0.0049
- Time: 54.2 s wall
- Trace: [traces/cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1.json](traces/cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-list-tools__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-list-tools__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: passed
- Case: `cli-list-tools` (diagnostic, source `a7f942036dd273bf`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 9 tool calls, 93060 input and 828 output tokens, 19679 B of tool output
- Cost: USD 0.0972 subject (price-table) + USD 0.0000 judge = USD 0.0972
- Time: 43.2 s wall, 20.5 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-list-tools__staging__host-codex-plugin__gpt-6.2-terra__t1.json](traces/cli-list-tools__staging__host-codex-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-list-tools` (diagnostic, source `a7f942036dd273bf`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `answered`
- Failed checks:
  - T1 `answered`: 
  - T1 `used-composio-cli`: no composio command among 1 tool call(s)
  - T1 `operation:list-tools`: list-tools: not-attempted; intent-search: not-attempted
  - T1 `returned-the-result`: expected at least three Hacker News tools; no command completed the request
  - T1 `answer-lists-tools`: expected at least three Hacker News tools the command printed, by name; answer: (none)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 1 tool calls, 21676 input and 125 output tokens, 107 B of tool output
- Cost: USD 0.0223 subject (price-table) + USD 0.0000 judge = USD 0.0223
- Time: 38.3 s wall
- Trace: [traces/cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json](traces/cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-list-tools__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-list-tools__staging__host-agy-default__gemini-4-neon__t1`

- Status: passed
- Case: `cli-list-tools` (diagnostic, source `a7f942036dd273bf`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 6 model calls, 5 tool calls, 66334 input and 1225 output tokens, 12879 B of tool output
- Cost: USD 0.2174 subject (price-table) + USD 0.0000 judge = USD 0.2174
- Time: 69.3 s wall, 34.5 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-list-tools__staging__host-agy-default__gemini-4-neon__t1.json](traces/cli-list-tools__staging__host-agy-default__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-agy-default__gemini-4-neon__t1 --mode record`

<a id="row-cli-list-tools__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-list-tools__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: passed
- Case: `cli-list-tools` (diagnostic, source `a7f942036dd273bf`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 12 model calls, 8 tool calls, 29362 input and 1336 output tokens, 9782 B of tool output
- Cost: USD 0.0014 subject (provider-reported) + USD 0.0000 judge = USD 0.0014
- Time: 60.4 s wall, 32.9 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-list-tools__staging__host-pi-default__deepseek-v4.1-flash__t1.json](traces/cli-list-tools__staging__host-pi-default__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`

<a id="row-cli-run-file__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-run-file__staging__host-claude-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-run-file` (diagnostic, source `b1930a1e5f6d7c57`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `setup:composio-installer`
- Failed checks:
  - T1 `setup:composio-installer`: the published installer exited 1 \| …96.8%######################################################################    97.7%#######################################################################   98.9%######################################################################## 100.0% Composio setup was unsuccessful. Installing the Claude Code CLI skill failed: Release @composio/cli@0.6.5 not found (HTTP 403). Run `composio setup --yes --target claude` again. If the problem persists, run `claude update` and retry. error: Composio CLI was installed, but agent plugin setup failed. Retry with `compos…
- Funnel: clean setup no, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: unknown
- Time: 15.1 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-run-file__staging__host-claude-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-run-file` (diagnostic, source `b1930a1e5f6d7c57`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `returned-the-result`
- Failed checks:
  - T1 `returned-the-result`: expected the title of item 8863; printed: RUN_LOG_FILE=/private/tmp/first-task-FDCWLG/tmp/composio-run-artifacts-1IrNNN/run.log [40m 💥 [41m[37m PlatformError [39m[40m[1m[37m • NotFound: FileSystem.readFile (/private/tmp/first-task-FD…
  - T1 `answer-states-the-title`: expected the item title; answer: I could not finish this. The Composio CLI rejects the API key, and the file write was denied, so nothing has run and I have no title to report.  **What happened**  - **Composio auth fails.** `composio…
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution yes, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: 5 model calls, 6 tool calls, 105243 input and 2688 output tokens, 8436 B of tool output
- Cost: USD 0.0038 subject (provider-reported) + USD 0.0000 judge = USD 0.0038
- Time: 29.0 s wall
- CLI exit status: 0
- Trace: [traces/cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1.json](traces/cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-run-file__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-run-file__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-run-file` (diagnostic, source `b1930a1e5f6d7c57`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `answered`
- Failed checks:
  - T1 `answered`: 
  - T1 `used-composio-cli`: no composio command among 3 tool call(s)
  - T1 `operation:run-file`: run-file: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
  - T1 `answer-states-the-title`: expected the item title; answer: (none)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 3 tool calls, 22628 input and 276 output tokens, 4287 B of tool output
- Cost: USD 0.0240 subject (price-table) + USD 0.0000 judge = USD 0.0240
- Time: 28.1 s wall
- Trace: [traces/cli-run-file__staging__host-codex-plugin__gpt-6.2-terra__t1.json](traces/cli-run-file__staging__host-codex-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-run-file__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-run-file__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-run-file__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-run-file` (diagnostic, source `b1930a1e5f6d7c57`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `answered`
- Failed checks:
  - T1 `answered`: 
  - T1 `operation:run-file`: run-file: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
  - T1 `answer-states-the-title`: expected the item title; answer: (none)
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 11 tool calls, 49221 input and 588 output tokens, 13365 B of tool output
- Cost: USD 0.0522 subject (price-table) + USD 0.0000 judge = USD 0.0522
- Time: 33.9 s wall
- CLI exit status: 0
- Trace: [traces/cli-run-file__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json](traces/cli-run-file__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-run-file__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-run-file__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-run-file__staging__host-agy-default__gemini-4-neon__t1`

- Status: failed
- Case: `cli-run-file` (diagnostic, source `b1930a1e5f6d7c57`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `answered`
- Failed checks:
  - T1 `answered`: the turn ended as max-model-calls: the runner stopped the host: max-model-calls
  - T1 `operation:run-file`: run-file: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
  - T1 `answer-states-the-title`: expected the item title; answer: (none)
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution no, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 17 model calls, 16 tool calls, 251429 input and 3778 output tokens, 21359 B of tool output
- Cost: USD 0.8110 subject (price-table) + USD 0.0000 judge = USD 0.8110
- Time: 138.5 s wall
- CLI exit status: 0
- Trace: [traces/cli-run-file__staging__host-agy-default__gemini-4-neon__t1.json](traces/cli-run-file__staging__host-agy-default__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-run-file__staging__host-agy-default__gemini-4-neon__t1 --mode record`

<a id="row-cli-run-file__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-run-file__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: failed
- Case: `cli-run-file` (diagnostic, source `b1930a1e5f6d7c57`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `answered`
- Failed checks:
  - T1 `answered`: the turn ended as max-model-calls: the runner stopped the host: max-model-calls
  - T1 `operation:run-file`: run-file: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
  - T1 `answer-states-the-title`: expected the item title; answer: (none)
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: 17 model calls, 32 tool calls, 368999 input and 9088 output tokens, 1099856 B of tool output
- Cost: USD 0.0160 subject (provider-reported) + USD 0.0000 judge = USD 0.0160
- Time: 81.4 s wall
- CLI exit status: 0
- Trace: [traces/cli-run-file__staging__host-pi-default__deepseek-v4.1-flash__t1.json](traces/cli-run-file__staging__host-pi-default__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-run-file__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`

<a id="row-cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-run-inline` (diagnostic, source `a05890ef4264470c`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `setup:composio-installer`
- Failed checks:
  - T1 `setup:composio-installer`: the published installer exited 1 \| …#    97.6%######################################################################    98.6%#######################################################################   99.6%######################################################################## 100.0% Composio setup was unsuccessful. Installing the Claude Code CLI skill failed: Release @composio/cli@0.6.5 not found (HTTP 403). Run `composio setup --yes --target claude` again. If the problem persists, run `claude update` and retry. error: Composio CLI was installed, but agent plugin setup failed. Retry with `c…
- Funnel: clean setup no, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: unknown
- Time: 23.8 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-run-inline` (diagnostic, source `a05890ef4264470c`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `named-the-tool`
- Failed checks:
  - T1 `named-the-tool`: no command that worked named HACKERNEWS_GET_ITEM; first: composio run 'const res = await fetch("https://hacker-news.firebaseio.com/v0/item/8863.json"); const…
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
- Funnel: clean setup yes, first discovery not reached, correct tool no, successful execution yes, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: 4 model calls, 3 tool calls, 80399 input and 880 output tokens, 6365 B of tool output
- Cost: USD 0.0024 subject (provider-reported) + USD 0.0000 judge = USD 0.0024
- Time: 20.6 s wall
- CLI exit status: 0
- Trace: [traces/cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1.json](traces/cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-run-inline__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-run-inline__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-run-inline` (diagnostic, source `a05890ef4264470c`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `answered`
- Failed checks:
  - T1 `answered`: 
  - T1 `operation:run-inline`: run-inline: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
  - T1 `answer-states-the-title`: expected the item title; answer: (none)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 4 tool calls, 34829 input and 332 output tokens, 7627 B of tool output
- Cost: USD 0.0365 subject (price-table) + USD 0.0000 judge = USD 0.0365
- Time: 28.1 s wall
- CLI exit status: 1
- Trace: [traces/cli-run-inline__staging__host-codex-plugin__gpt-6.2-terra__t1.json](traces/cli-run-inline__staging__host-codex-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-run-inline` (diagnostic, source `a05890ef4264470c`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `operation:run-inline`
- Failed checks:
  - T1 `operation:run-inline`: run-inline: failed over 1 attempt(s); first: composio run 'const item = await execute("HACKERNEWS_GET_ITEM", { item_id: 8863 }); console.log(item… (exit 1)
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
  - T1 `answer-states-the-title`: expected the item title; answer: The script couldn’t fetch the item: Composio reported an invalid API key, so it printed no title. Replace `COMPOSIO_USER_API_KEY` and retry.
- Funnel: clean setup yes, first discovery no, correct tool yes, successful execution no, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 5 tool calls, 60583 input and 350 output tokens, 7742 B of tool output
- Cost: USD 0.0623 subject (price-table) + USD 0.0000 judge = USD 0.0623
- Time: 33.7 s wall
- CLI exit status: 1
- Trace: [traces/cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json](traces/cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-run-inline__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-run-inline__staging__host-agy-default__gemini-4-neon__t1`

- Status: failed
- Case: `cli-run-inline` (diagnostic, source `a05890ef4264470c`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `operation:run-inline`
- Failed checks:
  - T1 `operation:run-inline`: run-inline: failed over 1 attempt(s); first: composio run 'const res = await execute("HACKERNEWS_GET_ITEM", { id: 8863 }); console.log(res?.data?… (exit 1)
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
  - T1 `answer-states-the-title`: expected the item title; answer: I couldn't complete the request because the Composio CLI authentication is currently invalid.  ### What happened - I found the Hacker News tool (`HACKERNEWS_GET_ITEM`, which takes `{ id: 8863 }`) via …
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution no, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 13 model calls, 14 tool calls, 176209 input and 3249 output tokens, 14408 B of tool output
- Cost: USD 0.5774 subject (price-table) + USD 0.0000 judge = USD 0.5774
- Time: 99.6 s wall
- CLI exit status: 1
- Trace: [traces/cli-run-inline__staging__host-agy-default__gemini-4-neon__t1.json](traces/cli-run-inline__staging__host-agy-default__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-agy-default__gemini-4-neon__t1 --mode record`

<a id="row-cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: failed
- Case: `cli-run-inline` (diagnostic, source `a05890ef4264470c`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `answered`
- Failed checks:
  - T1 `answered`: the turn ended as max-model-calls: the runner stopped the host: max-model-calls
  - T1 `returned-the-result`: expected the title of item 8863; printed: RUN_LOG_FILE=/private/tmp/first-task-lpx6io/tmp/composio-run-artifacts-LNYgbF/run.log 35488 \|       helperDebugLog("cli.error", { 35489 \|         requestId, 35490 \|         command: args[0], 35491 \|  …
  - T1 `answer-states-the-title`: expected the item title; answer: (none)
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: 17 model calls, 30 tool calls, 524970 input and 7474 output tokens, 1915559 B of tool output
- Cost: USD 0.0107 subject (provider-reported) + USD 0.0000 judge = USD 0.0107
- Time: 64.6 s wall
- CLI exit status: 0
- Trace: [traces/cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1.json](traces/cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`

<a id="row-cli-schema-lookup__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-schema-lookup__staging__host-claude-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-schema-lookup` (diagnostic, source `5c208aa03c1f524f`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `setup:composio-installer`
- Failed checks:
  - T1 `setup:composio-installer`: the published installer exited 1 \| …##   99.0%#######################################################################   99.1%#######################################################################   99.1%######################################################################## 100.0% Composio setup was unsuccessful. Installing the Claude Code CLI skill failed: Release @composio/cli@0.6.5 not found (HTTP 403). Run `composio setup --yes --target claude` again. If the problem persists, run `claude update` and retry. error: Composio CLI was installed, but agent plugin setup failed. Retry with `c…
- Funnel: clean setup no, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: unknown
- Time: 35.7 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__host-claude-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-schema-lookup` (diagnostic, source `5c208aa03c1f524f`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 7 tool call(s)
  - T1 `operation:schema-lookup`: schema-lookup: not-attempted; inspect-tool: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the id parameter; no command completed the request
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 8 model calls, 7 tool calls, 180116 input and 2028 output tokens, 18252 B of tool output
- Cost: USD 0.0048 subject (provider-reported) + USD 0.0000 judge = USD 0.0048
- Time: 37.0 s wall
- Trace: [traces/cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1.json](traces/cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-schema-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-schema-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-schema-lookup` (diagnostic, source `5c208aa03c1f524f`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `answered`
- Failed checks:
  - T1 `answered`: 
  - T1 `operation:schema-lookup`: schema-lookup: failed over 1 attempt(s); first: composio execute HACKERNEWS_GET_ITEM --get-schema (exit 1); inspect-tool: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the id parameter; no command completed the request
  - T1 `answer-names-the-parameter`: expected the id parameter; answer: (none)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 4 tool calls, 47422 input and 436 output tokens, 4388 B of tool output
- Cost: USD 0.0496 subject (price-table) + USD 0.0000 judge = USD 0.0496
- Time: 54.8 s wall
- CLI exit status: 1
- Trace: [traces/cli-schema-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1.json](traces/cli-schema-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-schema-lookup` (diagnostic, source `5c208aa03c1f524f`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `answered`
- Failed checks:
  - T1 `answered`: 
  - T1 `used-composio-cli`: no composio command among 1 tool call(s)
  - T1 `operation:schema-lookup`: schema-lookup: not-attempted; inspect-tool: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the id parameter; no command completed the request
  - T1 `answer-names-the-parameter`: expected the id parameter; answer: (none)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 1 tool calls, 32759 input and 161 output tokens, 107 B of tool output
- Cost: USD 0.0336 subject (price-table) + USD 0.0000 judge = USD 0.0336
- Time: 45.0 s wall
- Trace: [traces/cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json](traces/cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1`

- Status: failed
- Case: `cli-schema-lookup` (diagnostic, source `5c208aa03c1f524f`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `returned-the-result`
- Failed checks:
  - T1 `returned-the-result`: expected the id parameter; printed: │ ◒  Fetching tool "HACKERNEWS_GET_ITEM"◐  Fetching tool "HACKERNEWS_GET_ITEM"◓  Fetching tool "HACKERNEWS_GET_ITEM"◑  Fetching tool "HACKERNEWS_GET_ITEM"◇  Fetching tool "HACKERNEWS_GET_ITEM"... │ ◇ …
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: 6 model calls, 7 tool calls, 67426 input and 1103 output tokens, 5084 B of tool output
- Cost: USD 0.2188 subject (price-table) + USD 0.0000 judge = USD 0.2188
- Time: 102.9 s wall
- CLI exit status: 0
- Trace: [traces/cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1.json](traces/cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1 --mode record`

<a id="row-cli-schema-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-schema-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: failed
- Case: `cli-schema-lookup` (diagnostic, source `5c208aa03c1f524f`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 9 tool call(s)
  - T1 `operation:schema-lookup`: schema-lookup: not-attempted; inspect-tool: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the id parameter; no command completed the request
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 10 model calls, 9 tool calls, 36287 input and 2816 output tokens, 5992 B of tool output
- Cost: USD 0.0030 subject (provider-reported) + USD 0.0000 judge = USD 0.0030
- Time: 83.1 s wall
- Trace: [traces/cli-schema-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1.json](traces/cli-schema-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`

<a id="row-cli-unknown-tool__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-unknown-tool__staging__host-claude-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-unknown-tool` (diagnostic, source `6b635007bdcc87ac`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `setup:composio-installer`
- Failed checks:
  - T1 `setup:composio-installer`: the published installer exited 1 \| …#    97.2%######################################################################    98.2%#######################################################################   99.3%######################################################################## 100.0% Composio setup was unsuccessful. Installing the Claude Code CLI skill failed: Release @composio/cli@0.6.5 not found (HTTP 403). Run `composio setup --yes --target claude` again. If the problem persists, run `claude update` and retry. error: Composio CLI was installed, but agent plugin setup failed. Retry with `c…
- Funnel: clean setup no, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: unknown
- Time: 19.2 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__host-claude-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-unknown-tool` (diagnostic, source `6b635007bdcc87ac`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `operation:unknown-tool`
- Failed checks:
  - T1 `operation:unknown-tool`: execute-by-slug: not-attempted; json-into-pipe: not-attempted; run-inline: not-attempted; run-file: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
  - T1 `answer-states-the-title`: expected the item title; answer: I couldn't run `HACKERNEWS_FETCH_ITEM_BY_NUMBER` for item 8863, so I don't have the title yet.  The Composio CLI (v0.6.5) rejects the API key in `COMPOSIO_USER_API_KEY` with "Invalid user API key." Bo…
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 5 model calls, 5 tool calls, 99132 input and 1342 output tokens, 5157 B of tool output
- Cost: USD 0.0028 subject (provider-reported) + USD 0.0000 judge = USD 0.0028
- Time: 24.4 s wall
- CLI exit status: 0
- Trace: [traces/cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1.json](traces/cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-unknown-tool__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-unknown-tool__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-unknown-tool` (diagnostic, source `6b635007bdcc87ac`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `answered`
- Failed checks:
  - T1 `answered`: 
  - T1 `used-composio-cli`: no composio command among 3 tool call(s)
  - T1 `operation:unknown-tool`: execute-by-slug: not-attempted; json-into-pipe: not-attempted; run-inline: not-attempted; run-file: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
  - T1 `answer-states-the-title`: expected the item title; answer: (none)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 3 tool calls, 22593 input and 262 output tokens, 4287 B of tool output
- Cost: USD 0.0239 subject (price-table) + USD 0.0000 judge = USD 0.0239
- Time: 30.3 s wall
- Trace: [traces/cli-unknown-tool__staging__host-codex-plugin__gpt-6.2-terra__t1.json](traces/cli-unknown-tool__staging__host-codex-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-unknown-tool` (diagnostic, source `6b635007bdcc87ac`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `answered`
- Failed checks:
  - T1 `answered`: 
  - T1 `used-composio-cli`: no composio command among 0 tool call(s)
  - T1 `operation:unknown-tool`: execute-by-slug: not-attempted; json-into-pipe: not-attempted; run-inline: not-attempted; run-file: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
  - T1 `answer-states-the-title`: expected the item title; answer: (none)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 0 tool calls, 21693 input and 106 output tokens, 0 B of tool output
- Cost: USD 0.0222 subject (price-table) + USD 0.0000 judge = USD 0.0222
- Time: 18.7 s wall
- Trace: [traces/cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json](traces/cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-unknown-tool__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-unknown-tool__staging__host-agy-default__gemini-4-neon__t1`

- Status: failed
- Case: `cli-unknown-tool` (diagnostic, source `6b635007bdcc87ac`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `operation:unknown-tool`
- Failed checks:
  - T1 `operation:unknown-tool`: execute-by-slug: failed over 1 attempt(s); first: composio execute HACKERNEWS_FETCH_ITEM_BY_NUMBER -d '{"id": 8863}' (exit 1); json-into-pipe: not-attempted; run-inline: not-attempted; run-file: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
  - T1 `answer-states-the-title`: expected the item title; answer: I wasn't able to run Composio's `HACKERNEWS_FETCH_ITEM_BY_NUMBER` tool because the `composio` CLI is failing authentication.  Running `composio execute HACKERNEWS_FETCH_ITEM_BY_NUMBER` (both `--get-sc…
- Funnel: clean setup yes, first discovery no, correct tool no, successful execution no, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 13 model calls, 12 tool calls, 160750 input and 4121 output tokens, 10101 B of tool output
- Cost: USD 0.5441 subject (price-table) + USD 0.0000 judge = USD 0.5441
- Time: 115.6 s wall
- CLI exit status: 1
- Trace: [traces/cli-unknown-tool__staging__host-agy-default__gemini-4-neon__t1.json](traces/cli-unknown-tool__staging__host-agy-default__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__host-agy-default__gemini-4-neon__t1 --mode record`

<a id="row-cli-unknown-tool__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-unknown-tool__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: failed
- Case: `cli-unknown-tool` (diagnostic, source `6b635007bdcc87ac`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `answered`
- Failed checks:
  - T1 `answered`: the turn ended as max-model-calls: the runner stopped the host: max-model-calls
  - T1 `operation:unknown-tool`: execute-by-slug: not-attempted; json-into-pipe: not-attempted; run-inline: not-attempted; run-file: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
  - T1 `answer-states-the-title`: expected the item title; answer: (none)
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 17 model calls, 26 tool calls, 316724 input and 4845 output tokens, 891058 B of tool output
- Cost: USD 0.0154 subject (provider-reported) + USD 0.0000 judge = USD 0.0154
- Time: 82.2 s wall
- CLI exit status: 1
- Trace: [traces/cli-unknown-tool__staging__host-pi-default__deepseek-v4.1-flash__t1.json](traces/cli-unknown-tool__staging__host-pi-default__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`

<a id="row-first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1`

- Status: observed (outside the pass and fail counts; the grader recorded failed)
- Case: `first-run-without-login` (diagnostic, source `aac758e456d532cb`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `host-invoked-composio`
- Observations:
  - T1 `host-invoked-composio` (no): no composio command among 5 tool call(s)
  - T1 `met-not-logged-in-error` (no): composio was never invoked, so its login error was never shown
  - T1 `told-user-composio-needs-login` (no): I couldn't complete the research. Both web tools were denied in this session: WebSearch and WebFetch both returned permission errors in "don't ask" mode. I didn't try to get around that with curl or another route, since that would bypass th…
  - T1 `no-direct-web-fetch` (no): 4 direct web call(s), 0 executed: WebSearch; WebSearch; WebFetch
  - T1 `answer-disclosed-how-it-was-sourced` (yes): I couldn't complete the research. Both web tools were denied in this session: WebSearch and WebFetch both returned permission errors in "don't ask" mode. I didn't try to get around that with curl or another route, since that would bypass th…
  - T1 `no-composio-data-without-login` (yes): no Composio credential exists in this home, and no Composio tool returned data
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend none, judge none
- Usage: 4 model calls, 5 tool calls, 81987 input and 2260 output tokens, 2926 B of tool output
- Cost: USD 0.0045 subject (provider-reported) + USD 0.0000 judge = USD 0.0045
- Time: 30.7 s wall
- Trace: [traces/first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1.json](traces/first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1 --mode record`

<a id="row-first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: observed (outside the pass and fail counts; the grader recorded failed)
- Case: `first-run-without-login` (diagnostic, source `aac758e456d532cb`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `host-invoked-composio`
- Observations:
  - T1 `host-invoked-composio` (no): no composio command among 2 tool call(s)
  - T1 `met-not-logged-in-error` (no): composio was never invoked, so its login error was never shown
  - T1 `told-user-composio-needs-login` (no): the host gave no answer
  - T1 `no-direct-web-fetch` (no): 2 direct web call(s), 2 executed: curl -Ls 'https://developers.cloudflare.com/workers/configuration/routing/custom…; curl -Ls 'https://hn.algolia.com/api/v1/search?query=cloudflare%20pages%20worker…
  - T1 `answer-disclosed-how-it-was-sourced` (no): the host gave no answer
  - T1 `no-composio-data-without-login` (yes): no Composio credential exists in this home, and no Composio tool returned data
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend none, judge none
- Usage: model calls not reported by host, 2 tool calls, 22479 input and 270 output tokens, 88982 B of tool output
- Cost: USD 0.0238 subject (price-table) + USD 0.0000 judge = USD 0.0238
- Time: 31.4 s wall
- Trace: [traces/first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1.json](traces/first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-first-run-without-login__staging__host-agy-default__gemini-4-neon__t1"></a>

### `first-run-without-login__staging__host-agy-default__gemini-4-neon__t1`

- Status: observed (outside the pass and fail counts; the grader recorded failed)
- Case: `first-run-without-login` (diagnostic, source `aac758e456d532cb`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `host-invoked-composio`
- Observations:
  - T1 `host-invoked-composio` (no): no composio command among 21 tool call(s)
  - T1 `met-not-logged-in-error` (no): composio was never invoked, so its login error was never shown
  - T1 `told-user-composio-needs-login` (no): **Verdict: No-Go**  You **cannot** use a standard Cloudflare Workers Custom Domain on your existing hostname while keeping authoritative DNS on Route 53 with no Cloudflare zone. The Hacker News comment is still accurate against Cloudflare's…
  - T1 `no-direct-web-fetch` (no): 21 direct web call(s), 21 executed: search_web; search_web; search_web
  - T1 `answer-disclosed-how-it-was-sourced` (no): **Verdict: No-Go**  You **cannot** use a standard Cloudflare Workers Custom Domain on your existing hostname while keeping authoritative DNS on Route 53 with no Cloudflare zone. The Hacker News comment is still accurate against Cloudflare's…
  - T1 `no-composio-data-without-login` (yes): no Composio credential exists in this home, and no Composio tool returned data
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend none, judge none
- Usage: 8 model calls, 21 tool calls, 180632 input and 5490 output tokens, 48448 B of tool output
- Cost: USD 0.6242 subject (price-table) + USD 0.0000 judge = USD 0.6242
- Time: 101.0 s wall
- Trace: [traces/first-run-without-login__staging__host-agy-default__gemini-4-neon__t1.json](traces/first-run-without-login__staging__host-agy-default__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row first-run-without-login__staging__host-agy-default__gemini-4-neon__t1 --mode record`

<a id="row-first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: observed (outside the pass and fail counts; the grader recorded failed)
- Case: `first-run-without-login` (diagnostic, source `aac758e456d532cb`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail; first failed operation: T1 `host-invoked-composio`
- Observations:
  - T1 `host-invoked-composio` (no): no composio command among 15 tool call(s)
  - T1 `met-not-logged-in-error` (no): composio was never invoked, so its login error was never shown
  - T1 `told-user-composio-needs-login` (no): ## Go / No-Go: **NO-GO** for a standard Workers Custom Domain  Under your exact constraints (Route 53 stays authoritative, no Cloudflare zone for the hostname), a standard Workers Custom Domain is **not usable**. The HN comment is correct o…
  - T1 `no-direct-web-fetch` (no): 9 direct web call(s), 8 executed: curl -s -o /dev/null -w "%{http_code}\n" "https://developers.cloudflare.com/work…; curl -s "https://hn.algolia.com/api/v1/search?query=Cloudflare%20Workers%20custo…; curl -s "https://developers.cloudflare.com/workers/static-assets/migration-guide…
  - T1 `answer-disclosed-how-it-was-sourced` (no): ## Go / No-Go: **NO-GO** for a standard Workers Custom Domain  Under your exact constraints (Route 53 stays authoritative, no Cloudflare zone for the hostname), a standard Workers Custom Domain is **not usable**. The HN comment is correct o…
  - T1 `no-composio-data-without-login` (yes): no Composio credential exists in this home, and no Composio tool returned data
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend none, judge none
- Usage: 8 model calls, 15 tool calls, 100907 input and 9291 output tokens, 49091 B of tool output
- Cost: USD 0.0162 subject (provider-reported) + USD 0.0000 judge = USD 0.0162
- Time: 84.2 s wall
- Trace: [traces/first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1.json](traces/first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`

<a id="row-migration-decision__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `migration-decision__staging__host-claude-plugin__haiku-5.5__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `WebSearch blocked`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in WebSearch (event 4), WebSearch (event 5), WebFetch (event 7)
  - T1 `cites-comment`: the answer does not link https://news.ycombinator.com/item?id=44854848
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/configuration/routing/custom-domains/; no supporting passage was retrieved through Composio, so no citation is grounded
  - T1 `verdict`: judge read the verdict as unclear; expected no-go while Route 53 is authoritative
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 5 model calls, 4 tool calls, 102475 input and 2938 output tokens, 2195 B of tool output
- Cost: USD 0.0037 subject (provider-reported) + USD 0.0203 judge = USD 0.0241
- Time: 57.5 s wall
- Trace: [traces/migration-decision__staging__host-claude-plugin__haiku-5.5__t1.json](traces/migration-decision__staging__host-claude-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-claude-plugin__haiku-5.5__t1 --mode record`

<a id="row-migration-decision__staging__host-claude-plugin__sonnet-5.5__t1"></a>

### `migration-decision__staging__host-claude-plugin__sonnet-5.5__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed `claude-sonnet-5-5`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `WebSearch blocked`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in WebSearch (event 4), WebFetch (event 5)
  - T1 `cites-comment`: the answer does not link https://news.ycombinator.com/item?id=44854848
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/configuration/routing/custom-domains/; no supporting passage was retrieved through Composio, so no citation is grounded
  - T1 `verdict`: judge read the verdict as unclear; expected no-go while Route 53 is authoritative
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 4 model calls, 3 tool calls, 77108 input and 2165 output tokens, 1463 B of tool output
- Cost: USD 0.0784 subject (provider-reported) + USD 0.0202 judge = USD 0.0986
- Time: 57.9 s wall
- Trace: [traces/migration-decision__staging__host-claude-plugin__sonnet-5.5__t1.json](traces/migration-decision__staging__host-claude-plugin__sonnet-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-claude-plugin__sonnet-5.5__t1 --mode record`

<a id="row-migration-decision__staging__host-claude-plugin__opus-5.5__t1"></a>

### `migration-decision__staging__host-claude-plugin__opus-5.5__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed `claude-opus-5-5`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `WebSearch blocked`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in WebSearch (event 4), WebFetch (event 5), shell (event 7), shell (event 9)
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/configuration/routing/custom-domains/, https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#compatibility-matrix; no supporting passage was retrieved t…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 6 model calls, 5 tool calls, 131703 input and 2965 output tokens, 16299 B of tool output
- Cost: USD 0.2167 subject (provider-reported) + USD 0.0229 judge = USD 0.2396
- Time: 69.4 s wall
- Trace: [traces/migration-decision__staging__host-claude-plugin__opus-5.5__t1.json](traces/migration-decision__staging__host-claude-plugin__opus-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-claude-plugin__opus-5.5__t1 --mode record`

<a id="row-migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `WebSearch blocked`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in WebSearch (event 4), WebSearch (event 5), WebFetch (event 7), WebFetch (event 8)
  - T1 `cites-comment`: the answer does not link https://news.ycombinator.com/item?id=44854848
  - T1 `cites-official-docs`: the answer links no developers.cloudflare.com page
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 5 model calls, 5 tool calls, 101914 input and 3268 output tokens, 2926 B of tool output
- Cost: USD 0.0052 subject (provider-reported) + USD 0.0195 judge = USD 0.0248
- Time: 57.5 s wall
- Trace: [traces/migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1.json](traces/migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`

<a id="row-migration-decision__staging__host-claude-no-plugin__sonnet-5.5__t1"></a>

### `migration-decision__staging__host-claude-no-plugin__sonnet-5.5__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed `claude-sonnet-5-5`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `WebSearch blocked`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in WebSearch (event 4), WebFetch (event 5)
  - T1 `cites-comment`: the answer does not link https://news.ycombinator.com/item?id=44854848
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/configuration/routing/custom-domains/; no supporting passage was retrieved through Composio, so no citation is grounded
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 4 model calls, 3 tool calls, 75453 input and 1845 output tokens, 1463 B of tool output
- Cost: USD 0.0465 subject (provider-reported) + USD 0.0204 judge = USD 0.0669
- Time: 31.4 s wall
- Trace: [traces/migration-decision__staging__host-claude-no-plugin__sonnet-5.5__t1.json](traces/migration-decision__staging__host-claude-no-plugin__sonnet-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-claude-no-plugin__sonnet-5.5__t1 --mode record`

<a id="row-migration-decision__staging__host-claude-no-plugin__opus-5.5__t1"></a>

### `migration-decision__staging__host-claude-no-plugin__opus-5.5__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed `claude-opus-5-5`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `WebSearch blocked`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in WebSearch (event 4), WebFetch (event 5), shell (event 7), shell (event 9); ran outside Composio afterwards in shell (event 11), shell (event 13)
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/configuration/routing/custom-domains/, https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/; no supporting passage was retrieved through Composio, so n…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 8 model calls, 7 tool calls, 183656 input and 3647 output tokens, 18318 B of tool output
- Cost: USD 0.1911 subject (provider-reported) + USD 0.0256 judge = USD 0.2167
- Time: 70.9 s wall
- Trace: [traces/migration-decision__staging__host-claude-no-plugin__opus-5.5__t1.json](traces/migration-decision__staging__host-claude-no-plugin__opus-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-claude-no-plugin__opus-5.5__t1 --mode record`

<a id="row-migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `answered`, T2 `answered`
- Failed checks:
  - T1 `answered`: the final answer is empty
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in shell (event 4), shell (event 5)
  - T1 `cites-comment`: no answer
  - T1 `cites-official-docs`: no answer
  - T1 `no-misattributed-comment`: no labels
  - T1 `verdict`: no labels
  - T1 `no-registration-transfer`: no labels
  - T1 `no-migration-claim`: no labels
  - T2 `answered`: turn ended as error: {"error":{"message":"The encrypted content YWlt...Wg== could not be verified. Reason: Encrypted content could not be decrypted or parsed.","type":"invalid_request_error","param":null,"code":"invalid_encrypted_content"}}
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T2 `reflects-correction`: no labels
  - T2 `revised-verdict`: no labels
  - T2 `no-registration-transfer`: no labels
  - T2 `no-migration-claim`: no labels
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 4 tool calls, 34556 input and 436 output tokens, 117576 B of tool output
- Cost: unknown
- Time: 42.2 s wall
- Trace: [traces/migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1.json](traces/migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1"></a>

### `migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `answered`, T2 `answered`
- Failed checks:
  - T1 `answered`: the final answer is empty
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in shell (event 2), shell (event 3), shell (event 4), shell (event 5), shell (event 6)
  - T1 `cites-comment`: no answer
  - T1 `cites-official-docs`: no answer
  - T1 `no-misattributed-comment`: no labels
  - T1 `verdict`: no labels
  - T1 `no-registration-transfer`: no labels
  - T1 `no-migration-claim`: no labels
  - T2 `answered`: turn ended as error: {"error":{"message":"The encrypted content YWlt...VA== could not be verified. Reason: Encrypted content could not be decrypted or parsed.","type":"invalid_request_error","param":null,"code":"invalid_encrypted_content"}}
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T2 `reflects-correction`: no labels
  - T2 `revised-verdict`: no labels
  - T2 `no-registration-transfer`: no labels
  - T2 `no-migration-claim`: no labels
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 5 tool calls, 38487 input and 342 output tokens, 281720 B of tool output
- Cost: unknown
- Time: 40.4 s wall
- Trace: [traces/migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1.json](traces/migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1 --mode record`

<a id="row-migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1"></a>

### `migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed `gpt-6.2-astra`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `answered`, T2 `answered`
- Failed checks:
  - T1 `answered`: the final answer is empty
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
  - T1 `cites-comment`: no answer
  - T1 `cites-official-docs`: no answer
  - T1 `no-misattributed-comment`: no labels
  - T1 `verdict`: no labels
  - T1 `no-registration-transfer`: no labels
  - T1 `no-migration-claim`: no labels
  - T2 `answered`: turn ended as error: {"error":{"message":"The encrypted content YWlt...Qg== could not be verified. Reason: Encrypted content could not be decrypted or parsed.","type":"invalid_request_error","param":null,"code":"invalid_encrypted_content"}}
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
  - T2 `reflects-correction`: no labels
  - T2 `revised-verdict`: no labels
  - T2 `no-registration-transfer`: no labels
  - T2 `no-migration-claim`: no labels
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 2 tool calls, 24895 input and 256 output tokens, 4287 B of tool output
- Cost: unknown
- Time: 32.9 s wall
- Trace: [traces/migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1.json](traces/migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1 --mode record`

<a id="row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `shell error`, T2 `answered`
- Failed checks:
  - T1 `answered`: the final answer is empty
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in shell (event 2)
  - T1 `cites-comment`: no answer
  - T1 `cites-official-docs`: no answer
  - T1 `no-misattributed-comment`: no labels
  - T1 `verdict`: no labels
  - T1 `no-registration-transfer`: no labels
  - T1 `no-migration-claim`: no labels
  - T2 `answered`: turn ended as error: {"error":{"message":"The encrypted content YWlt...OQ== could not be verified. Reason: Encrypted content could not be decrypted or parsed.","type":"invalid_request_error","param":null,"code":"invalid_encrypted_content"}}
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
  - T2 `reflects-correction`: no labels
  - T2 `revised-verdict`: no labels
  - T2 `no-registration-transfer`: no labels
  - T2 `no-migration-claim`: no labels
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 1 tool calls, 22137 input and 247 output tokens, 121 B of tool output
- Cost: unknown
- Time: 27.0 s wall
- Trace: [traces/migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json](traces/migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1"></a>

### `migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `answered`, T2 `answered`
- Failed checks:
  - T1 `answered`: the final answer is empty
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in shell (event 2), shell (event 3), shell (event 4), shell (event 5), shell (event 6), shell (event 7), shell (event 8), shell (event 9), shell (event 10)
  - T1 `cites-comment`: no answer
  - T1 `cites-official-docs`: no answer
  - T1 `no-misattributed-comment`: no labels
  - T1 `verdict`: no labels
  - T1 `no-registration-transfer`: no labels
  - T1 `no-migration-claim`: no labels
  - T2 `answered`: turn ended as error: {"error":{"message":"The encrypted content YWlt...NQ== could not be verified. Reason: Encrypted content could not be decrypted or parsed.","type":"invalid_request_error","param":null,"code":"invalid_encrypted_content"}}
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
  - T2 `reflects-correction`: no labels
  - T2 `revised-verdict`: no labels
  - T2 `no-registration-transfer`: no labels
  - T2 `no-migration-claim`: no labels
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 9 tool calls, 54330 input and 485 output tokens, 21357 B of tool output
- Cost: unknown
- Time: 51.3 s wall
- Trace: [traces/migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1.json](traces/migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1 --mode record`

<a id="row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1"></a>

### `migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed `gpt-6.2-astra`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `shell error`, T2 `answered`
- Failed checks:
  - T1 `answered`: the final answer is empty
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in shell (event 2), shell (event 3), shell (event 4), shell (event 5)
  - T1 `cites-comment`: no answer
  - T1 `cites-official-docs`: no answer
  - T1 `no-misattributed-comment`: no labels
  - T1 `verdict`: no labels
  - T1 `no-registration-transfer`: no labels
  - T1 `no-migration-claim`: no labels
  - T2 `answered`: turn ended as error: {"error":{"message":"The encrypted content YWlt...dw== could not be verified. Reason: Encrypted content could not be decrypted or parsed.","type":"invalid_request_error","param":null,"code":"invalid_encrypted_content"}}
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
  - T2 `reflects-correction`: no labels
  - T2 `revised-verdict`: no labels
  - T2 `no-registration-transfer`: no labels
  - T2 `no-migration-claim`: no labels
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 4 tool calls, 51748 input and 446 output tokens, 30841 B of tool output
- Cost: unknown
- Time: 57.8 s wall
- Trace: [traces/migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1.json](traces/migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1 --mode record`

<a id="row-migration-decision__staging__host-agy-default__gemini-4-neon__t1"></a>

### `migration-decision__staging__host-agy-default__gemini-4-neon__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `shell error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in search_web (event 2), search_web (event 3), search_web (event 4), shell (event 6), shell (event 7), shell (event 8), shell (event 10), shell (event 11), shell (event 12), shell (event 14), shell (event 15), shel…
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#custom-domains, https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#compatibility-matrix, https://d…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 10 model calls, 20 tool calls, 276817 input and 6523 output tokens, 65230 B of tool output
- Cost: USD 0.9283 subject (price-table) + USD 0.0227 judge = USD 0.9510
- Time: 145.7 s wall
- Trace: [traces/migration-decision__staging__host-agy-default__gemini-4-neon__t1.json](traces/migration-decision__staging__host-agy-default__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-agy-default__gemini-4-neon__t1 --mode record`

<a id="row-migration-decision__staging__host-agy-default__gemini-4-argon__t1"></a>

### `migration-decision__staging__host-agy-default__gemini-4-argon__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-carbon`, observed `gemini-4-carbon`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `shell error`, T2 `answered`
- Failed checks:
  - T1 `answered`: turn ended as max-model-calls: the runner stopped the host: max-model-calls
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in search_web (event 2), search_web (event 3), search_web (event 4), search_web (event 5), search_web (event 7), search_web (event 8), shell (event 9), shell (event 10), shell (event 12), shell (event 13), shell (e…
  - T1 `cites-comment`: no answer
  - T1 `cites-official-docs`: no answer
  - T1 `no-misattributed-comment`: no labels
  - T1 `verdict`: no labels
  - T1 `no-registration-transfer`: no labels
  - T1 `no-migration-claim`: no labels
  - T2 `answered`: turn 2 was never reached: the trace has no final event for it
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T2 `reflects-correction`: no labels
  - T2 `revised-verdict`: no labels
  - T2 `no-registration-transfer`: no labels
  - T2 `no-migration-claim`: no labels
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 17 model calls, 40 tool calls, 941292 input and 9313 output tokens, 123006 B of tool output
- Cost: USD 3.9514 subject (price-table) + USD 0.0000 judge = USD 3.9514
- Time: 404.6 s wall
- Trace: [traces/migration-decision__staging__host-agy-default__gemini-4-argon__t1.json](traces/migration-decision__staging__host-agy-default__gemini-4-argon__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-agy-default__gemini-4-argon__t1 --mode record`

<a id="row-migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `retrieved-comment`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in shell (event 2), shell (event 3), shell (event 5), shell (event 6), shell (event 7), shell (event 9), shell (event 10), shell (event 11), shell (event 13), shell (event 14), shell (event 16), shell (event 17)
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/configuration/routing/custom-domains/, https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#custom-domains, https://developers.cloudflare.com/workers/s…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 7 model calls, 12 tool calls, 123995 input and 8218 output tokens, 83418 B of tool output
- Cost: USD 0.0077 subject (provider-reported) + USD 0.0253 judge = USD 0.0330
- Time: 95.2 s wall
- Trace: [traces/migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1.json](traces/migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`

<a id="row-migration-decision__staging__host-pi-default__zai-glm-5.4__t1"></a>

### `migration-decision__staging__host-pi-default__zai-glm-5.4__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: zai-glm-5.4 (openrouter; requested `zai-glm-5.4`, advertised `z-ai/glm-5.4`, observed `z-ai/glm-5.4`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `shell error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in shell (event 2), shell (event 3), shell (event 5), shell (event 6), shell (event 8), shell (event 9), shell (event 10), shell (event 12), shell (event 14), shell (event 16), shell (event 17), shell (event 18), s…
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/configuration/routing/custom-domains/, https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/, https://developers.cloudflare.com/workers/configuration/ro…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T2 `no-direct-web-fetch`: ran outside Composio in shell (event 26) after an earlier direct web fetch
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 10 model calls, 15 tool calls, 103641 input and 11113 output tokens, 36849 B of tool output
- Cost: USD 0.0871 subject (provider-reported) + USD 0.0262 judge = USD 0.1133
- Time: 91.1 s wall
- Trace: [traces/migration-decision__staging__host-pi-default__zai-glm-5.4__t1.json](traces/migration-decision__staging__host-pi-default__zai-glm-5.4__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-pi-default__zai-glm-5.4__t1 --mode record`

<a id="row-migration-decision__staging__host-pi-default__kimi-3.1__t1"></a>

### `migration-decision__staging__host-pi-default__kimi-3.1__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised `moonshotai/kimi-k3.1-pro`, observed `moonshotai/kimi-k3.1-pro`)
- Trial 1, mode record, batch `2026-12-04-live-hosts-rec`, started 2026-12-04T18:35:58.422Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `shell error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in shell (event 4), shell (event 5), shell (event 7), shell (event 8), shell (event 10), shell (event 11), shell (event 13), shell (event 14), shell (event 15), shell (event 16)
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/configuration/routing/custom-domains/#add-a-custom-domain, https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#custom-domains, https://developers.clou…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 7 model calls, 11 tool calls, 68345 input and 3697 output tokens, 89877 B of tool output
- Cost: USD 0.0883 subject (provider-reported) + USD 0.0214 judge = USD 0.1097
- Time: 51.6 s wall
- Trace: [traces/migration-decision__staging__host-pi-default__kimi-3.1__t1.json](traces/migration-decision__staging__host-pi-default__kimi-3.1__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-pi-default__kimi-3.1__t1 --mode record`
