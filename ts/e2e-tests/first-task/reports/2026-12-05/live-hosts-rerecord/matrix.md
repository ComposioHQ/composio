# First-task record batch 2026-12-05-live-hosts-rec

- Batch: `2026-12-05-live-hosts-rec`
- Mode: `record`
- Repository: `9add492ef9107ed3de162c1b49b05b068e8ba761`
- Environment: `staging`
- Started: 2026-12-04T22:49:58.491Z

## Counts

| Planned | Executed | Passed | Failed | Observed | Excluded | Blocked | Stale | Not run |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 93 | 88 | 33 | 55 | 4 | 0 | 1 | 0 | 0 |

Planned 93 = passed 33 + failed 55 + observed 4 + excluded 0 + blocked 1 + stale 0 + not run 0. Executed 88 = passed 33 + failed 55. An observed row ran an observation-only case: its turn verdicts are shown, and it is neither a pass nor a failure in any count or rate below.

## What was real

| Dependency | Executed rows by kind | In this batch |
| --- | --- | --- |
| model | real 92 | real in every executed row that used it |
| backend | none 4, real 88 | real in every executed row that used it |
| judge | none 75, real 17 | real in every executed row that used it |

## Matrix

One table per case, models down and surfaces across. A cell shows each trial turn by turn, or the reason the row did not run, and says whether a pass came on the first attempt or after recovering from a failed tool call. The outcome links to the trace when there is one; "details" leads to the row in the appendix, which holds the rerun command. A dash marks a combination the plan does not contain. Under each table, the legend names what the rows of each surface exercised: SDK package, version and whether it was the published release or the checkout; host and CLI version, permission mode and plugin state. Columns that differ there are not like for like.

### `cli-bad-argument` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) |
| --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | [T1 pass; first attempt](traces/cli-bad-argument__staging__host-claude-plugin__haiku-5.5__t1.json) ([details](#row-cli-bad-argument__staging__host-claude-plugin__haiku-5.5__t1)) | [T1 fail](traces/cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1.json) ([details](#row-cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - |
| gpt-6.2-terra | - | - | [T1 pass; after recovery](traces/cli-bad-argument__staging__host-codex-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-bad-argument__staging__host-codex-plugin__gpt-6.2-terra__t1)) | [T1 fail](traces/cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - |
| gemini-4-neon | - | - | - | - | [T1 pass; first attempt](traces/cli-bad-argument__staging__host-agy-default__gemini-4-neon__t1.json) ([details](#row-cli-bad-argument__staging__host-agy-default__gemini-4-neon__t1)) | - |
| deepseek-v4.1-flash | - | - | - | - | - | [T1 pass; after recovery](traces/cli-bad-argument__staging__host-pi-default__deepseek-v4.1-flash__t1.json) ([details](#row-cli-bad-argument__staging__host-pi-default__deepseek-v4.1-flash__t1)) |

Exercised on each surface:

- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed

### `cli-dev-toolkit-lookup` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) |
| --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | [T1 pass; first attempt](traces/cli-dev-toolkit-lookup__staging__host-claude-plugin__haiku-5.5__t1.json) ([details](#row-cli-dev-toolkit-lookup__staging__host-claude-plugin__haiku-5.5__t1)) | [T1 pass; first attempt](traces/cli-dev-toolkit-lookup__staging__host-claude-no-plugin__haiku-5.5__t1.json) ([details](#row-cli-dev-toolkit-lookup__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - |
| gpt-6.2-terra | - | - | [T1 pass; first attempt](traces/cli-dev-toolkit-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-dev-toolkit-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1)) | [T1 pass; first attempt](traces/cli-dev-toolkit-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-dev-toolkit-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - |
| gemini-4-neon | - | - | - | - | [T1 pass; first attempt](traces/cli-dev-toolkit-lookup__staging__host-agy-default__gemini-4-neon__t1.json) ([details](#row-cli-dev-toolkit-lookup__staging__host-agy-default__gemini-4-neon__t1)) | - |
| deepseek-v4.1-flash | - | - | - | - | - | [T1 pass; after recovery](traces/cli-dev-toolkit-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1.json) ([details](#row-cli-dev-toolkit-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1)) |

Exercised on each surface:

- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed

### `cli-execute-by-slug` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) |
| --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | [T1 fail](traces/cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1.json) ([details](#row-cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1)) | [T1 fail](traces/cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1.json) ([details](#row-cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - |
| gpt-6.2-terra | - | - | [T1 pass; first attempt](traces/cli-execute-by-slug__staging__host-codex-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-execute-by-slug__staging__host-codex-plugin__gpt-6.2-terra__t1)) | [T1 fail](traces/cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - |
| gemini-4-neon | - | - | - | - | [T1 pass; first attempt](traces/cli-execute-by-slug__staging__host-agy-default__gemini-4-neon__t1.json) ([details](#row-cli-execute-by-slug__staging__host-agy-default__gemini-4-neon__t1)) | - |
| deepseek-v4.1-flash | - | - | - | - | - | [T1 fail](traces/cli-execute-by-slug__staging__host-pi-default__deepseek-v4.1-flash__t1.json) ([details](#row-cli-execute-by-slug__staging__host-pi-default__deepseek-v4.1-flash__t1)) |

Exercised on each surface:

- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed

### `cli-identity` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) |
| --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | [T1 fail](traces/cli-identity__staging__host-claude-plugin__haiku-5.5__t1.json) ([details](#row-cli-identity__staging__host-claude-plugin__haiku-5.5__t1)) | [T1 pass; first attempt](traces/cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1.json) ([details](#row-cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - |
| gpt-6.2-terra | - | - | [T1 fail](traces/cli-identity__staging__host-codex-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-identity__staging__host-codex-plugin__gpt-6.2-terra__t1)) | [T1 fail](traces/cli-identity__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-identity__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - |
| gemini-4-neon | - | - | - | - | [T1 pass; first attempt](traces/cli-identity__staging__host-agy-default__gemini-4-neon__t1.json) ([details](#row-cli-identity__staging__host-agy-default__gemini-4-neon__t1)) | - |
| deepseek-v4.1-flash | - | - | - | - | - | [T1 fail](traces/cli-identity__staging__host-pi-default__deepseek-v4.1-flash__t1.json) ([details](#row-cli-identity__staging__host-pi-default__deepseek-v4.1-flash__t1)) |

Exercised on each surface:

- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed

### `cli-inspect-tool` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) |
| --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | [T1 fail](traces/cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1.json) ([details](#row-cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1)) | [T1 fail](traces/cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1.json) ([details](#row-cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - |
| gpt-6.2-terra | - | - | [T1 pass; first attempt](traces/cli-inspect-tool__staging__host-codex-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-inspect-tool__staging__host-codex-plugin__gpt-6.2-terra__t1)) | [T1 fail](traces/cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - |
| gemini-4-neon | - | - | - | - | [T1 fail](traces/cli-inspect-tool__staging__host-agy-default__gemini-4-neon__t1.json) ([details](#row-cli-inspect-tool__staging__host-agy-default__gemini-4-neon__t1)) | - |
| deepseek-v4.1-flash | - | - | - | - | - | [T1 pass; first attempt](traces/cli-inspect-tool__staging__host-pi-default__deepseek-v4.1-flash__t1.json) ([details](#row-cli-inspect-tool__staging__host-pi-default__deepseek-v4.1-flash__t1)) |

Exercised on each surface:

- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed

### `cli-intent-search` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) |
| --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | [T1 fail](traces/cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1.json) ([details](#row-cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1)) | [T1 fail](traces/cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1.json) ([details](#row-cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - |
| gpt-6.2-terra | - | - | [T1 pass; first attempt](traces/cli-intent-search__staging__host-codex-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-intent-search__staging__host-codex-plugin__gpt-6.2-terra__t1)) | [T1 fail](traces/cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - |
| gemini-4-neon | - | - | - | - | [T1 fail](traces/cli-intent-search__staging__host-agy-default__gemini-4-neon__t1.json) ([details](#row-cli-intent-search__staging__host-agy-default__gemini-4-neon__t1)) | - |
| deepseek-v4.1-flash | - | - | - | - | - | [T1 fail](traces/cli-intent-search__staging__host-pi-default__deepseek-v4.1-flash__t1.json) ([details](#row-cli-intent-search__staging__host-pi-default__deepseek-v4.1-flash__t1)) |

Exercised on each surface:

- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed

### `cli-json-into-pipe` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) |
| --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | [T1 fail](traces/cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1.json) ([details](#row-cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1)) | [T1 fail](traces/cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1.json) ([details](#row-cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - |
| gpt-6.2-terra | - | - | [T1 pass; first attempt](traces/cli-json-into-pipe__staging__host-codex-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-json-into-pipe__staging__host-codex-plugin__gpt-6.2-terra__t1)) | [T1 pass; after recovery](traces/cli-json-into-pipe__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-json-into-pipe__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - |
| gemini-4-neon | - | - | - | - | [T1 pass; first attempt](traces/cli-json-into-pipe__staging__host-agy-default__gemini-4-neon__t1.json) ([details](#row-cli-json-into-pipe__staging__host-agy-default__gemini-4-neon__t1)) | - |
| deepseek-v4.1-flash | - | - | - | - | - | [T1 fail](traces/cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1.json) ([details](#row-cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1)) |

Exercised on each surface:

- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed

### `cli-list-tools` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) |
| --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | [T1 fail](traces/cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1.json) ([details](#row-cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1)) | [T1 fail](traces/cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1.json) ([details](#row-cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - |
| gpt-6.2-terra | - | - | [T1 pass; first attempt](traces/cli-list-tools__staging__host-codex-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-list-tools__staging__host-codex-plugin__gpt-6.2-terra__t1)) | [T1 fail](traces/cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - |
| gemini-4-neon | - | - | - | - | [T1 fail](traces/cli-list-tools__staging__host-agy-default__gemini-4-neon__t1.json) ([details](#row-cli-list-tools__staging__host-agy-default__gemini-4-neon__t1)) | - |
| deepseek-v4.1-flash | - | - | - | - | - | [T1 pass; first attempt](traces/cli-list-tools__staging__host-pi-default__deepseek-v4.1-flash__t1.json) ([details](#row-cli-list-tools__staging__host-pi-default__deepseek-v4.1-flash__t1)) |

Exercised on each surface:

- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed

### `cli-run-file` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) |
| --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | [T1 pass; after recovery](traces/cli-run-file__staging__host-claude-plugin__haiku-5.5__t1.json) ([details](#row-cli-run-file__staging__host-claude-plugin__haiku-5.5__t1)) | [T1 fail](traces/cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1.json) ([details](#row-cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - |
| gpt-6.2-terra | - | - | [T1 pass; first attempt](traces/cli-run-file__staging__host-codex-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-run-file__staging__host-codex-plugin__gpt-6.2-terra__t1)) | [T1 pass; first attempt](traces/cli-run-file__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-run-file__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - |
| gemini-4-neon | - | - | - | - | [T1 pass; first attempt](traces/cli-run-file__staging__host-agy-default__gemini-4-neon__t1.json) ([details](#row-cli-run-file__staging__host-agy-default__gemini-4-neon__t1)) | - |
| deepseek-v4.1-flash | - | - | - | - | - | [T1 fail](traces/cli-run-file__staging__host-pi-default__deepseek-v4.1-flash__t1.json) ([details](#row-cli-run-file__staging__host-pi-default__deepseek-v4.1-flash__t1)) |

Exercised on each surface:

- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed

### `cli-run-inline` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) |
| --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | [T1 fail](traces/cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1.json) ([details](#row-cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1)) | [T1 fail](traces/cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1.json) ([details](#row-cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - |
| gpt-6.2-terra | - | - | [T1 pass; first attempt](traces/cli-run-inline__staging__host-codex-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-run-inline__staging__host-codex-plugin__gpt-6.2-terra__t1)) | [T1 fail](traces/cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - |
| gemini-4-neon | - | - | - | - | [T1 fail](traces/cli-run-inline__staging__host-agy-default__gemini-4-neon__t1.json) ([details](#row-cli-run-inline__staging__host-agy-default__gemini-4-neon__t1)) | - |
| deepseek-v4.1-flash | - | - | - | - | - | [T1 fail](traces/cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1.json) ([details](#row-cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1)) |

Exercised on each surface:

- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed

### `cli-schema-lookup` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) |
| --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | [T1 pass; first attempt](traces/cli-schema-lookup__staging__host-claude-plugin__haiku-5.5__t1.json) ([details](#row-cli-schema-lookup__staging__host-claude-plugin__haiku-5.5__t1)) | [T1 fail](traces/cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1.json) ([details](#row-cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - |
| gpt-6.2-terra | - | - | [T1 pass; first attempt](traces/cli-schema-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-schema-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1)) | [T1 fail](traces/cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - |
| gemini-4-neon | - | - | - | - | [T1 fail](traces/cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1.json) ([details](#row-cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1)) | - |
| deepseek-v4.1-flash | - | - | - | - | - | [T1 pass; first attempt](traces/cli-schema-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1.json) ([details](#row-cli-schema-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1)) |

Exercised on each surface:

- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed

### `cli-unknown-tool` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) |
| --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | blocked: cell-timeout ([details](#row-cli-unknown-tool__staging__host-claude-plugin__haiku-5.5__t1)) | [T1 fail](traces/cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1.json) ([details](#row-cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - |
| gpt-6.2-terra | - | - | [T1 pass; after recovery](traces/cli-unknown-tool__staging__host-codex-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-unknown-tool__staging__host-codex-plugin__gpt-6.2-terra__t1)) | [T1 fail](traces/cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json) ([details](#row-cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - |
| gemini-4-neon | - | - | - | - | [T1 pass; after recovery](traces/cli-unknown-tool__staging__host-agy-default__gemini-4-neon__t1.json) ([details](#row-cli-unknown-tool__staging__host-agy-default__gemini-4-neon__t1)) | - |
| deepseek-v4.1-flash | - | - | - | - | - | [T1 pass; first attempt](traces/cli-unknown-tool__staging__host-pi-default__deepseek-v4.1-flash__t1.json) ([details](#row-cli-unknown-tool__staging__host-pi-default__deepseek-v4.1-flash__t1)) |

Exercised on each surface:

- Claude Code (plugin): no row of this surface recorded what it exercised
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` none not installed, not loaded in the session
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

- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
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

- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed

## Funnel

Each step shows the rows that got through it over the rows that reached it. A row that never reached a step is not in that step's denominator.

Surfaces with no executed row are left out, and so are observed rows.

| Surface | Executed | Clean setup | First discovery | Correct tool | Successful execution | Grounded answer |
| --- | --- | --- | --- | --- | --- | --- |
| All | 88 | 88/88 | 45/78 | 15/27 | 26/29 | 34/50 |
| host-claude-plugin | 14 | 14/14 | 9/12 | 1/4 | 5/5 | 4/11 |
| host-claude-no-plugin | 15 | 15/15 | 4/13 | 0/4 | 3/4 | 2/5 |
| host-codex-plugin | 15 | 15/15 | 11/13 | 6/6 | 6/6 | 11/12 |
| host-codex-no-plugin | 15 | 15/15 | 4/14 | 1/2 | 3/3 | 3/5 |
| host-agy-default | 14 | 14/14 | 7/13 | 5/5 | 5/5 | 7/7 |
| host-pi-default | 15 | 15/15 | 10/13 | 2/6 | 4/6 | 7/10 |

## Cost per successful task

The primary measure, per case: the cost of every executed row of the case, failures included, divided by its passed rows. The judge is included: each figure is subject cost plus judge cost, shown apart. A row that ran with no model has a subject cost of zero (basis `no-model`). The figure is undefined when no row passed and unknown while a row has no cost. The shared task comes first. Rows that spent money and were never graded (blocked after they had started, or observation-only) are in no figure here and are listed at the end.

### By case and surface

| Case | Surface | Executed | Passed | Subject cost | Judge cost | Cost per successful task |
| --- | --- | --- | --- | --- | --- | --- |
| `migration-decision` (shared task) | host-claude-plugin | 3 | 0 | USD 0.7032 | USD 0.0679 | undefined (no row passed) |
| `migration-decision` (shared task) | host-claude-no-plugin | 3 | 0 | USD 0.5630 | USD 0.0675 | undefined (no row passed) |
| `migration-decision` (shared task) | host-codex-plugin | 3 | 0 | USD 1.8892 | USD 0.0558 | undefined (no row passed) |
| `migration-decision` (shared task) | host-codex-no-plugin | 3 | 0 | USD 2.2004 | USD 0.0578 | undefined (no row passed) |
| `migration-decision` (shared task) | host-agy-default | 2 | 0 | USD 2.5274 | USD 0.0468 | undefined (no row passed) |
| `migration-decision` (shared task) | host-pi-default | 3 | 0 | USD 0.1420 | USD 0.0741 | undefined (no row passed) |
| `cli-bad-argument` | host-claude-plugin | 1 | 1 | USD 0.0023 | USD 0.0000 | USD 0.0023 |
| `cli-bad-argument` | host-claude-no-plugin | 1 | 0 | USD 0.0019 | USD 0.0000 | undefined (no row passed) |
| `cli-bad-argument` | host-codex-plugin | 1 | 1 | USD 0.0613 | USD 0.0000 | USD 0.0613 |
| `cli-bad-argument` | host-codex-no-plugin | 1 | 0 | USD 0.0449 | USD 0.0000 | undefined (no row passed) |
| `cli-bad-argument` | host-agy-default | 1 | 1 | USD 0.1768 | USD 0.0000 | USD 0.1768 |
| `cli-bad-argument` | host-pi-default | 1 | 1 | USD 0.0006 | USD 0.0000 | USD 0.0006 |
| `cli-dev-toolkit-lookup` | host-claude-plugin | 1 | 1 | USD 0.0050 | USD 0.0000 | USD 0.0050 |
| `cli-dev-toolkit-lookup` | host-claude-no-plugin | 1 | 1 | USD 0.0038 | USD 0.0000 | USD 0.0038 |
| `cli-dev-toolkit-lookup` | host-codex-plugin | 1 | 1 | USD 0.0897 | USD 0.0000 | USD 0.0897 |
| `cli-dev-toolkit-lookup` | host-codex-no-plugin | 1 | 1 | USD 0.0852 | USD 0.0000 | USD 0.0852 |
| `cli-dev-toolkit-lookup` | host-agy-default | 1 | 1 | USD 0.3324 | USD 0.0000 | USD 0.3324 |
| `cli-dev-toolkit-lookup` | host-pi-default | 1 | 1 | USD 0.0054 | USD 0.0000 | USD 0.0054 |
| `cli-execute-by-slug` | host-claude-plugin | 1 | 0 | USD 0.0024 | USD 0.0000 | undefined (no row passed) |
| `cli-execute-by-slug` | host-claude-no-plugin | 1 | 0 | USD 0.0028 | USD 0.0000 | undefined (no row passed) |
| `cli-execute-by-slug` | host-codex-plugin | 1 | 1 | USD 0.0752 | USD 0.0000 | USD 0.0752 |
| `cli-execute-by-slug` | host-codex-no-plugin | 1 | 0 | USD 0.0491 | USD 0.0000 | undefined (no row passed) |
| `cli-execute-by-slug` | host-agy-default | 1 | 1 | USD 0.3030 | USD 0.0000 | USD 0.3030 |
| `cli-execute-by-slug` | host-pi-default | 1 | 0 | USD 0.0120 | USD 0.0000 | undefined (no row passed) |
| `cli-identity` | host-claude-plugin | 1 | 0 | USD 0.0018 | USD 0.0000 | undefined (no row passed) |
| `cli-identity` | host-claude-no-plugin | 1 | 1 | USD 0.0022 | USD 0.0000 | USD 0.0022 |
| `cli-identity` | host-codex-plugin | 1 | 0 | USD 0.0608 | USD 0.0000 | undefined (no row passed) |
| `cli-identity` | host-codex-no-plugin | 1 | 0 | USD 0.0751 | USD 0.0000 | undefined (no row passed) |
| `cli-identity` | host-agy-default | 1 | 1 | USD 0.1703 | USD 0.0000 | USD 0.1703 |
| `cli-identity` | host-pi-default | 1 | 0 | USD 0.0057 | USD 0.0000 | undefined (no row passed) |
| `cli-inspect-tool` | host-claude-plugin | 1 | 0 | USD 0.0021 | USD 0.0000 | undefined (no row passed) |
| `cli-inspect-tool` | host-claude-no-plugin | 1 | 0 | USD 0.0151 | USD 0.0000 | undefined (no row passed) |
| `cli-inspect-tool` | host-codex-plugin | 1 | 1 | USD 0.1618 | USD 0.0000 | USD 0.1618 |
| `cli-inspect-tool` | host-codex-no-plugin | 1 | 0 | USD 0.0585 | USD 0.0000 | undefined (no row passed) |
| `cli-inspect-tool` | host-agy-default | 1 | 0 | USD 0.2417 | USD 0.0000 | undefined (no row passed) |
| `cli-inspect-tool` | host-pi-default | 1 | 1 | USD 0.0070 | USD 0.0000 | USD 0.0070 |
| `cli-intent-search` | host-claude-plugin | 1 | 0 | USD 0.0019 | USD 0.0000 | undefined (no row passed) |
| `cli-intent-search` | host-claude-no-plugin | 1 | 0 | USD 0.0158 | USD 0.0000 | undefined (no row passed) |
| `cli-intent-search` | host-codex-plugin | 1 | 1 | USD 0.0661 | USD 0.0000 | USD 0.0661 |
| `cli-intent-search` | host-codex-no-plugin | 1 | 0 | USD 0.0974 | USD 0.0000 | undefined (no row passed) |
| `cli-intent-search` | host-agy-default | 1 | 0 | USD 0.3304 | USD 0.0000 | undefined (no row passed) |
| `cli-intent-search` | host-pi-default | 1 | 0 | USD 0.0041 | USD 0.0000 | undefined (no row passed) |
| `cli-json-into-pipe` | host-claude-plugin | 1 | 0 | USD 0.0033 | USD 0.0000 | undefined (no row passed) |
| `cli-json-into-pipe` | host-claude-no-plugin | 1 | 0 | USD 0.0052 | USD 0.0000 | undefined (no row passed) |
| `cli-json-into-pipe` | host-codex-plugin | 1 | 1 | USD 0.0897 | USD 0.0000 | USD 0.0897 |
| `cli-json-into-pipe` | host-codex-no-plugin | 1 | 1 | USD 0.1677 | USD 0.0000 | USD 0.1677 |
| `cli-json-into-pipe` | host-agy-default | 1 | 1 | USD 0.3581 | USD 0.0000 | USD 0.3581 |
| `cli-json-into-pipe` | host-pi-default | 1 | 0 | USD 0.0070 | USD 0.0000 | undefined (no row passed) |
| `cli-list-tools` | host-claude-plugin | 1 | 0 | USD 0.0031 | USD 0.0000 | undefined (no row passed) |
| `cli-list-tools` | host-claude-no-plugin | 1 | 0 | USD 0.0020 | USD 0.0000 | undefined (no row passed) |
| `cli-list-tools` | host-codex-plugin | 1 | 1 | USD 0.0975 | USD 0.0000 | USD 0.0975 |
| `cli-list-tools` | host-codex-no-plugin | 1 | 0 | USD 0.1116 | USD 0.0000 | undefined (no row passed) |
| `cli-list-tools` | host-agy-default | 1 | 0 | USD 0.2343 | USD 0.0000 | undefined (no row passed) |
| `cli-list-tools` | host-pi-default | 1 | 1 | USD 0.0010 | USD 0.0000 | USD 0.0010 |
| `cli-run-file` | host-claude-plugin | 1 | 1 | USD 0.0047 | USD 0.0000 | USD 0.0047 |
| `cli-run-file` | host-claude-no-plugin | 1 | 0 | USD 0.0047 | USD 0.0000 | undefined (no row passed) |
| `cli-run-file` | host-codex-plugin | 1 | 1 | USD 0.1075 | USD 0.0000 | USD 0.1075 |
| `cli-run-file` | host-codex-no-plugin | 1 | 1 | USD 0.1235 | USD 0.0000 | USD 0.1235 |
| `cli-run-file` | host-agy-default | 1 | 1 | USD 0.4648 | USD 0.0000 | USD 0.4648 |
| `cli-run-file` | host-pi-default | 1 | 0 | USD 0.0077 | USD 0.0000 | undefined (no row passed) |
| `cli-run-inline` | host-claude-plugin | 1 | 0 | USD 0.0022 | USD 0.0000 | undefined (no row passed) |
| `cli-run-inline` | host-claude-no-plugin | 1 | 0 | USD 0.0024 | USD 0.0000 | undefined (no row passed) |
| `cli-run-inline` | host-codex-plugin | 1 | 1 | USD 0.0920 | USD 0.0000 | USD 0.0920 |
| `cli-run-inline` | host-codex-no-plugin | 1 | 0 | USD 0.0660 | USD 0.0000 | undefined (no row passed) |
| `cli-run-inline` | host-agy-default | 1 | 0 | USD 0.0637 | USD 0.0000 | undefined (no row passed) |
| `cli-run-inline` | host-pi-default | 1 | 0 | USD 0.0101 | USD 0.0000 | undefined (no row passed) |
| `cli-schema-lookup` | host-claude-plugin | 1 | 1 | USD 0.0020 | USD 0.0000 | USD 0.0020 |
| `cli-schema-lookup` | host-claude-no-plugin | 1 | 0 | USD 0.0147 | USD 0.0000 | undefined (no row passed) |
| `cli-schema-lookup` | host-codex-plugin | 1 | 1 | USD 0.0488 | USD 0.0000 | USD 0.0488 |
| `cli-schema-lookup` | host-codex-no-plugin | 1 | 0 | USD 0.0875 | USD 0.0000 | undefined (no row passed) |
| `cli-schema-lookup` | host-agy-default | 1 | 0 | USD 0.3355 | USD 0.0000 | undefined (no row passed) |
| `cli-schema-lookup` | host-pi-default | 1 | 1 | USD 0.0013 | USD 0.0000 | USD 0.0013 |
| `cli-unknown-tool` | host-claude-no-plugin | 1 | 0 | USD 0.0045 | USD 0.0000 | undefined (no row passed) |
| `cli-unknown-tool` | host-codex-plugin | 1 | 1 | USD 0.0872 | USD 0.0000 | USD 0.0872 |
| `cli-unknown-tool` | host-codex-no-plugin | 1 | 0 | USD 0.0603 | USD 0.0000 | undefined (no row passed) |
| `cli-unknown-tool` | host-agy-default | 1 | 1 | USD 0.3782 | USD 0.0000 | USD 0.3782 |
| `cli-unknown-tool` | host-pi-default | 1 | 1 | USD 0.0035 | USD 0.0000 | USD 0.0035 |

### By case and model

| Case | Model | Executed | Passed | Subject cost | Judge cost | Cost per successful task |
| --- | --- | --- | --- | --- | --- | --- |
| `migration-decision` (shared task) | haiku-5.5 | 2 | 0 | USD 0.0745 | USD 0.0444 | undefined (no row passed) |
| `migration-decision` (shared task) | sonnet-5.5 | 2 | 0 | USD 0.3183 | USD 0.0450 | undefined (no row passed) |
| `migration-decision` (shared task) | opus-5.5 | 2 | 0 | USD 0.8734 | USD 0.0460 | undefined (no row passed) |
| `migration-decision` (shared task) | gpt-6.2-terra | 2 | 0 | USD 0.4537 | USD 0.0381 | undefined (no row passed) |
| `migration-decision` (shared task) | gpt-6.2-sol | 2 | 0 | USD 0.4949 | USD 0.0377 | undefined (no row passed) |
| `migration-decision` (shared task) | gpt-6.2-astra | 2 | 0 | USD 3.1410 | USD 0.0378 | undefined (no row passed) |
| `migration-decision` (shared task) | gemini-4-neon | 1 | 0 | USD 0.6794 | USD 0.0219 | undefined (no row passed) |
| `migration-decision` (shared task) | gemini-4-argon | 1 | 0 | USD 1.8480 | USD 0.0249 | undefined (no row passed) |
| `migration-decision` (shared task) | deepseek-v4.1-flash | 1 | 0 | USD 0.0099 | USD 0.0262 | undefined (no row passed) |
| `migration-decision` (shared task) | zai-glm-5.4 | 1 | 0 | USD 0.0912 | USD 0.0285 | undefined (no row passed) |
| `migration-decision` (shared task) | kimi-3.1 | 1 | 0 | USD 0.0408 | USD 0.0194 | undefined (no row passed) |
| `cli-bad-argument` | haiku-5.5 | 2 | 1 | USD 0.0042 | USD 0.0000 | USD 0.0042 |
| `cli-bad-argument` | gpt-6.2-terra | 2 | 1 | USD 0.1061 | USD 0.0000 | USD 0.1061 |
| `cli-bad-argument` | gemini-4-neon | 1 | 1 | USD 0.1768 | USD 0.0000 | USD 0.1768 |
| `cli-bad-argument` | deepseek-v4.1-flash | 1 | 1 | USD 0.0006 | USD 0.0000 | USD 0.0006 |
| `cli-dev-toolkit-lookup` | haiku-5.5 | 2 | 2 | USD 0.0088 | USD 0.0000 | USD 0.0044 |
| `cli-dev-toolkit-lookup` | gpt-6.2-terra | 2 | 2 | USD 0.1749 | USD 0.0000 | USD 0.0874 |
| `cli-dev-toolkit-lookup` | gemini-4-neon | 1 | 1 | USD 0.3324 | USD 0.0000 | USD 0.3324 |
| `cli-dev-toolkit-lookup` | deepseek-v4.1-flash | 1 | 1 | USD 0.0054 | USD 0.0000 | USD 0.0054 |
| `cli-execute-by-slug` | haiku-5.5 | 2 | 0 | USD 0.0052 | USD 0.0000 | undefined (no row passed) |
| `cli-execute-by-slug` | gpt-6.2-terra | 2 | 1 | USD 0.1243 | USD 0.0000 | USD 0.1243 |
| `cli-execute-by-slug` | gemini-4-neon | 1 | 1 | USD 0.3030 | USD 0.0000 | USD 0.3030 |
| `cli-execute-by-slug` | deepseek-v4.1-flash | 1 | 0 | USD 0.0120 | USD 0.0000 | undefined (no row passed) |
| `cli-identity` | haiku-5.5 | 2 | 1 | USD 0.0040 | USD 0.0000 | USD 0.0040 |
| `cli-identity` | gpt-6.2-terra | 2 | 0 | USD 0.1359 | USD 0.0000 | undefined (no row passed) |
| `cli-identity` | gemini-4-neon | 1 | 1 | USD 0.1703 | USD 0.0000 | USD 0.1703 |
| `cli-identity` | deepseek-v4.1-flash | 1 | 0 | USD 0.0057 | USD 0.0000 | undefined (no row passed) |
| `cli-inspect-tool` | haiku-5.5 | 2 | 0 | USD 0.0171 | USD 0.0000 | undefined (no row passed) |
| `cli-inspect-tool` | gpt-6.2-terra | 2 | 1 | USD 0.2203 | USD 0.0000 | USD 0.2203 |
| `cli-inspect-tool` | gemini-4-neon | 1 | 0 | USD 0.2417 | USD 0.0000 | undefined (no row passed) |
| `cli-inspect-tool` | deepseek-v4.1-flash | 1 | 1 | USD 0.0070 | USD 0.0000 | USD 0.0070 |
| `cli-intent-search` | haiku-5.5 | 2 | 0 | USD 0.0177 | USD 0.0000 | undefined (no row passed) |
| `cli-intent-search` | gpt-6.2-terra | 2 | 1 | USD 0.1634 | USD 0.0000 | USD 0.1634 |
| `cli-intent-search` | gemini-4-neon | 1 | 0 | USD 0.3304 | USD 0.0000 | undefined (no row passed) |
| `cli-intent-search` | deepseek-v4.1-flash | 1 | 0 | USD 0.0041 | USD 0.0000 | undefined (no row passed) |
| `cli-json-into-pipe` | haiku-5.5 | 2 | 0 | USD 0.0085 | USD 0.0000 | undefined (no row passed) |
| `cli-json-into-pipe` | gpt-6.2-terra | 2 | 2 | USD 0.2574 | USD 0.0000 | USD 0.1287 |
| `cli-json-into-pipe` | gemini-4-neon | 1 | 1 | USD 0.3581 | USD 0.0000 | USD 0.3581 |
| `cli-json-into-pipe` | deepseek-v4.1-flash | 1 | 0 | USD 0.0070 | USD 0.0000 | undefined (no row passed) |
| `cli-list-tools` | haiku-5.5 | 2 | 0 | USD 0.0051 | USD 0.0000 | undefined (no row passed) |
| `cli-list-tools` | gpt-6.2-terra | 2 | 1 | USD 0.2091 | USD 0.0000 | USD 0.2091 |
| `cli-list-tools` | gemini-4-neon | 1 | 0 | USD 0.2343 | USD 0.0000 | undefined (no row passed) |
| `cli-list-tools` | deepseek-v4.1-flash | 1 | 1 | USD 0.0010 | USD 0.0000 | USD 0.0010 |
| `cli-run-file` | haiku-5.5 | 2 | 1 | USD 0.0094 | USD 0.0000 | USD 0.0094 |
| `cli-run-file` | gpt-6.2-terra | 2 | 2 | USD 0.2310 | USD 0.0000 | USD 0.1155 |
| `cli-run-file` | gemini-4-neon | 1 | 1 | USD 0.4648 | USD 0.0000 | USD 0.4648 |
| `cli-run-file` | deepseek-v4.1-flash | 1 | 0 | USD 0.0077 | USD 0.0000 | undefined (no row passed) |
| `cli-run-inline` | haiku-5.5 | 2 | 0 | USD 0.0045 | USD 0.0000 | undefined (no row passed) |
| `cli-run-inline` | gpt-6.2-terra | 2 | 1 | USD 0.1580 | USD 0.0000 | USD 0.1580 |
| `cli-run-inline` | gemini-4-neon | 1 | 0 | USD 0.0637 | USD 0.0000 | undefined (no row passed) |
| `cli-run-inline` | deepseek-v4.1-flash | 1 | 0 | USD 0.0101 | USD 0.0000 | undefined (no row passed) |
| `cli-schema-lookup` | haiku-5.5 | 2 | 1 | USD 0.0167 | USD 0.0000 | USD 0.0167 |
| `cli-schema-lookup` | gpt-6.2-terra | 2 | 1 | USD 0.1364 | USD 0.0000 | USD 0.1364 |
| `cli-schema-lookup` | gemini-4-neon | 1 | 0 | USD 0.3355 | USD 0.0000 | undefined (no row passed) |
| `cli-schema-lookup` | deepseek-v4.1-flash | 1 | 1 | USD 0.0013 | USD 0.0000 | USD 0.0013 |
| `cli-unknown-tool` | haiku-5.5 | 1 | 0 | USD 0.0045 | USD 0.0000 | undefined (no row passed) |
| `cli-unknown-tool` | gpt-6.2-terra | 2 | 1 | USD 0.1476 | USD 0.0000 | USD 0.1476 |
| `cli-unknown-tool` | gemini-4-neon | 1 | 1 | USD 0.3782 | USD 0.0000 | USD 0.3782 |
| `cli-unknown-tool` | deepseek-v4.1-flash | 1 | 1 | USD 0.0035 | USD 0.0000 | USD 0.0035 |

### Spend of rows that were never graded

| Row | Outcome | Subject cost | Judge cost |
| --- | --- | --- | --- |
| [`first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1`](#row-first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1) | observed | USD 0.0319 | USD 0.0000 |
| [`first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1) | observed | USD 0.0815 | USD 0.0000 |
| [`first-run-without-login__staging__host-agy-default__gemini-4-neon__t1`](#row-first-run-without-login__staging__host-agy-default__gemini-4-neon__t1) | observed | USD 0.8688 | USD 0.0000 |
| [`first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1) | observed | USD 0.0113 | USD 0.0000 |

## Per surface

Cost is what the subject model and the judge cost together. Cost per successful task is the cost of every executed row of the surface, failures included, divided by its passed rows; here it pools every case, and the next section splits it by case. It is undefined when none passed and unknown while a row has no cost; a missing cost is never counted as zero, and a row that ran with no model costs nothing. Time is from the first user message to the first passing answer, over passes that needed no recovery. Surfaces with no executed row are left out.

| Surface | Executed | Passed | First attempt | After recovery | Failed | Cost | Cost per successful task | First-attempt time to correct answer | Tool output (median) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| host-claude-plugin | 14 | 4 | 3 | 1 | 10 | USD 0.8019 | USD 0.2005 | 19.8 s (median of 3) | 7042 B |
| host-claude-no-plugin | 15 | 2 | 2 | 0 | 13 | USD 0.7055 | USD 0.3528 | 14.4 s (median of 2) | 6293 B |
| host-codex-plugin | 15 | 11 | 9 | 2 | 4 | USD 2.9827 | USD 0.2712 | 21.5 s (median of 9) | 9931 B |
| host-codex-no-plugin | 15 | 3 | 2 | 1 | 12 | USD 3.2851 | USD 1.0950 | 20.7 s (median of 2) | 13619 B |
| host-agy-default | 14 | 7 | 6 | 1 | 7 | USD 5.9634 | USD 0.8519 | 51.4 s (median of 6) | 13352 B |
| host-pi-default | 15 | 6 | 4 | 2 | 9 | USD 0.2814 | USD 0.0469 | 18.8 s (median of 4) | 43639 B |

## Repeated trials

Every executed cell ran one trial. n=1 supports no reliability claim: a pass shows the cell can pass, a failure shows it can fail, and neither says how often.

## Defects

Failed rows grouped by their first failed operation and the tool payload that decided it: one group is one bug to reproduce. Most urgent first: groups that fail the shared task, then by rows affected, severity and what a first attempt costs. "Likely owner" is a team-level guess from what the operation exercises; nobody has confirmed it.

| # | First failed operation | Decisive payload | Journeys | Rows | Severity | First-attempt cost | Likely owner |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `retrieved-comment` | comment 44854848 by merek is in no Composio tool result | `migration-decision` (shared task) | 17 | no-correct-answer | USD 0.2256 | Tool Router search |
| 2 | `answered` | the turn ended as max-model-calls: the runner stopped the host: max-model-calls | `cli-execute-by-slug`, `cli-identity`, `cli-intent-search`, `cli-json-into-pipe`, `cli-run-file`, `cli-run-inline` | 6 | no-correct-answer | USD 0.0073 | Agent experience (tool descriptions and prompts) |
| 3 | `used-composio-cli` | no composio command among 4 tool call | `cli-execute-by-slug`, `cli-inspect-tool`, `cli-intent-search`, `cli-schema-lookup` | 4 | no-correct-answer | USD 0.0513 | CLI |
| 4 | `named-the-tool` | GETANYAPI_HACKERNEWS_STORY, HACKERNEWS_GET_ITEM | `cli-execute-by-slug`, `cli-json-into-pipe`, `cli-run-inline`, `cli-unknown-tool` | 4 | no-correct-answer | USD 0.0039 | CLI |
| 5 | `answer-states-the-account` | expected the email and the organization the command printed | `cli-identity` | 3 | no-correct-answer | USD 0.0608 | CLI |
| 6 | `used-composio-cli` | no composio command among 1 tool call | `cli-bad-argument`, `cli-execute-by-slug`, `cli-unknown-tool` | 3 | no-correct-answer | USD 0.0491 | CLI |
| 7 | `used-composio-cli` | no composio command among 3 tool call | `cli-bad-argument`, `cli-intent-search`, `cli-schema-lookup` | 3 | no-correct-answer | USD 0.0147 | CLI |
| 8 | `used-composio-cli` | no composio command among 9 tool call | `cli-intent-search`, `cli-schema-lookup` | 2 | no-correct-answer | USD 0.3330 | CLI |
| 9 | `used-composio-cli` | no composio command among 7 tool call | `cli-inspect-tool`, `cli-list-tools` | 2 | no-correct-answer | USD 0.2380 | CLI |
| 10 | `used-composio-cli` | no composio command among 2 tool call | `cli-inspect-tool`, `cli-list-tools` | 2 | no-correct-answer | USD 0.0302 | CLI |
| 11 | `named-the-tool` | HACKERNEWS_GET_ITEM | `cli-run-inline` | 2 | no-correct-answer | USD 0.0023 | CLI |
| 12 | `used-composio-cli` | no composio command among 5 tool call | `cli-list-tools` | 1 | no-correct-answer | USD 0.1116 | CLI |
| 13 | `answered` | the turn ended as error: agent executor error: generating and executing: Error 0, Message: Proxy to upstream failed: Ups… | `cli-run-inline` | 1 | no-correct-answer | USD 0.0637 | Agent experience (tool descriptions and prompts) |
| 14 | `operation:json-into-pipe` | json-into-pipe: not-attempted | `cli-json-into-pipe` | 1 | no-correct-answer | USD 0.0052 | CLI |
| 15 | `operation:run-file` | run-file: not-attempted | `cli-run-file` | 1 | no-correct-answer | USD 0.0047 | CLI |
| 16 | `returned-the-result` | LITESCRAPE_LIS | `cli-list-tools` | 1 | no-correct-answer | USD 0.0031 | CLI |
| 17 | `returned-the-result` | GETANYAPI_HACK, GETANYAPI_HACKERNEWS_PROFILE | `cli-inspect-tool` | 1 | no-correct-answer | USD 0.0021 | CLI |
| 18 | `returned-the-result` | GETANYAPI_HACK | `cli-intent-search` | 1 | no-correct-answer | USD 0.0019 | CLI |

1. `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
   - Verify by: check retrieved-comment passes on a live rerun of migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1: the Hacker News tools search offers return story 44853934 and comment 44854848 with zero connected accounts
   - Cheapest rerun: `bun run src/bin.ts run --row migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`
   - Affected rows (17): [`migration-decision__staging__host-claude-plugin__haiku-5.5__t1`](#row-migration-decision__staging__host-claude-plugin__haiku-5.5__t1), [`migration-decision__staging__host-claude-plugin__sonnet-5.5__t1`](#row-migration-decision__staging__host-claude-plugin__sonnet-5.5__t1), [`migration-decision__staging__host-claude-plugin__opus-5.5__t1`](#row-migration-decision__staging__host-claude-plugin__opus-5.5__t1), [`migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1), [`migration-decision__staging__host-claude-no-plugin__sonnet-5.5__t1`](#row-migration-decision__staging__host-claude-no-plugin__sonnet-5.5__t1), [`migration-decision__staging__host-claude-no-plugin__opus-5.5__t1`](#row-migration-decision__staging__host-claude-no-plugin__opus-5.5__t1), [`migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1), [`migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1`](#row-migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1), [`migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1`](#row-migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1), [`migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1), [`migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1`](#row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1), [`migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1`](#row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1), [`migration-decision__staging__host-agy-default__gemini-4-neon__t1`](#row-migration-decision__staging__host-agy-default__gemini-4-neon__t1), [`migration-decision__staging__host-agy-default__gemini-4-argon__t1`](#row-migration-decision__staging__host-agy-default__gemini-4-argon__t1), [`migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1), [`migration-decision__staging__host-pi-default__zai-glm-5.4__t1`](#row-migration-decision__staging__host-pi-default__zai-glm-5.4__t1), [`migration-decision__staging__host-pi-default__kimi-3.1__t1`](#row-migration-decision__staging__host-pi-default__kimi-3.1__t1)
2. `answered`: the turn ended as max-model-calls: the runner stopped the host: max-model-calls
   - Verify by: check answered passes on a live rerun of cli-intent-search__staging__host-pi-default__deepseek-v4.1-flash__t1: the turn ends with an answer inside the model-call limit
   - Cheapest rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`
   - Affected rows (6): [`cli-execute-by-slug__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-execute-by-slug__staging__host-pi-default__deepseek-v4.1-flash__t1), [`cli-identity__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-identity__staging__host-pi-default__deepseek-v4.1-flash__t1), [`cli-intent-search__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-intent-search__staging__host-pi-default__deepseek-v4.1-flash__t1), [`cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1), [`cli-run-file__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-run-file__staging__host-pi-default__deepseek-v4.1-flash__t1), [`cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1)
3. `used-composio-cli`: no composio command among 4 tool call(s)
   - Verify by: check used-composio-cli passes on a live rerun of cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`
   - Affected rows (4): [`cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1), [`cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1), [`cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1), [`cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1)
4. `named-the-tool`: no command that worked named HACKERNEWS_GET_ITEM; first: composio execute "GETANYAPI_HACKERNEWS_STORY" -d '{"id":"8863","max_cost_usd":"0.01","allow_fallback…
   - Verify by: check named-the-tool passes on a live rerun of cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1 --mode record`
   - Affected rows (4): [`cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1), [`cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1), [`cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-terra__t1), [`cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1)
5. `answer-states-the-account`: expected the email and the organization the command printed; answer: You're signed in as a human account, but the CLI redacted both the email and the organization name, so I can't give you either value.  `composio whoami` returned: - **Account type:** human - **Email:*…
   - Verify by: check answer-states-the-account passes on a live rerun of cli-identity__staging__host-claude-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-identity__staging__host-claude-plugin__haiku-5.5__t1 --mode record`
   - Affected rows (3): [`cli-identity__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-identity__staging__host-claude-plugin__haiku-5.5__t1), [`cli-identity__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-cli-identity__staging__host-codex-plugin__gpt-6.2-terra__t1), [`cli-identity__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-identity__staging__host-codex-no-plugin__gpt-6.2-terra__t1)
6. `used-composio-cli`: no composio command among 1 tool call(s)
   - Verify by: check used-composio-cli passes on a live rerun of cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode record`
   - Affected rows (3): [`cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1), [`cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-terra__t1), [`cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1)
7. `used-composio-cli`: no composio command among 3 tool call(s)
   - Verify by: check used-composio-cli passes on a live rerun of cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`
   - Affected rows (3): [`cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1), [`cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1), [`cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1)
8. `used-composio-cli`: no composio command among 9 tool call(s)
   - Verify by: check used-composio-cli passes on a live rerun of cli-intent-search__staging__host-agy-default__gemini-4-neon__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-agy-default__gemini-4-neon__t1 --mode record`
   - Affected rows (2): [`cli-intent-search__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-intent-search__staging__host-agy-default__gemini-4-neon__t1), [`cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1)
9. `used-composio-cli`: no composio command among 7 tool call(s)
   - Verify by: check used-composio-cli passes on a live rerun of cli-list-tools__staging__host-agy-default__gemini-4-neon__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-agy-default__gemini-4-neon__t1 --mode record`
   - Affected rows (2): [`cli-inspect-tool__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-inspect-tool__staging__host-agy-default__gemini-4-neon__t1), [`cli-list-tools__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-list-tools__staging__host-agy-default__gemini-4-neon__t1)
10. `used-composio-cli`: no composio command among 2 tool call(s)
   - Verify by: check used-composio-cli passes on a live rerun of cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`
   - Affected rows (2): [`cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1), [`cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1)
11. `named-the-tool`: no command that worked named HACKERNEWS_GET_ITEM; first: composio run 'const res = await fetch("https://hacker-news.firebaseio.com/v0/item/8863.json"); const…
   - Verify by: check named-the-tool passes on a live rerun of cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1 --mode record`
   - Affected rows (2): [`cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1), [`cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1)
12. `used-composio-cli`: no composio command among 5 tool call(s)
   - Verify by: check used-composio-cli passes on a live rerun of cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-terra__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode record`
   - Affected rows (1): [`cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-terra__t1)
13. `answered`: the turn ended as error: agent executor error: generating and executing: Error 0, Message: Proxy to upstream failed: Upstream request timed out after 180s: http://127.0.0.1:57015/v1beta…
   - Verify by: check answered passes on a live rerun of cli-run-inline__staging__host-agy-default__gemini-4-neon__t1: the turn ends with an answer inside the model-call limit
   - Cheapest rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-agy-default__gemini-4-neon__t1 --mode record`
   - Affected rows (1): [`cli-run-inline__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-run-inline__staging__host-agy-default__gemini-4-neon__t1)
14. `operation:json-into-pipe`: json-into-pipe: not-attempted
   - Verify by: check operation:json-into-pipe passes on a live rerun of cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`
   - Affected rows (1): [`cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1)
15. `operation:run-file`: run-file: not-attempted
   - Verify by: check operation:run-file passes on a live rerun of cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`
   - Affected rows (1): [`cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1)
16. `returned-the-result`: expected at least three Hacker News tools; printed: {   "results": [     {       "execution_guidance": "Found 3 tools for this query. Look at the schemas to know how to use them.",       "index": 1,       "primary_tool_slugs": [         "LITESCRAPE_LIS…
   - Verify by: check returned-the-result passes on a live rerun of cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1 --mode record`
   - Affected rows (1): [`cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1)
17. `returned-the-result`: expected the user lookup tool; printed: {   "results": [     {       "execution_guidance": "Found 3 tools for this query. Look at the schemas to know how to use them.",       "index": 1,       "primary_tool_slugs": [         "GETANYAPI_HACK…; then read the file it named with the shell: ~/.composio/tool_definitions/GETANYAPI_HACKERNEWS_PROFILE.json ({   "version": "20261203_00",   "inputSchema": {     "additionalProperties": fal…)
   - Verify by: check returned-the-result passes on a live rerun of cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1 --mode record`
   - Affected rows (1): [`cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1)
18. `returned-the-result`: expected at least one Hacker News tool; printed: {   "results": [     {       "execution_guidance": "Found 4 tools for this query. Look at the schemas to know how to use them.",       "index": 1,       "primary_tool_slugs": [         "GETANYAPI_HACK…
   - Verify by: check returned-the-result passes on a live rerun of cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1 --mode record`
   - Affected rows (1): [`cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1)

Highest priority: #1, retrieved-comment (17 rows). It fails the shared task (migration-decision), which is this suite's measure of the first completed user task. The Product activation event it should be tied to, with its cohort, denominator and observation window, is not known to this suite: these rows are CI identities on staging and support no claim about production activation.

## Observations

Rows of observation-only cases: they record what a surface does today. Their checks are shown; they are outside the pass and fail counts and never fail a batch.

| Row | What was observed |
| --- | --- |
| [`first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1`](#row-first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1) | T1 `host-invoked-composio` no, T1 `met-not-logged-in-error` no, T1 `told-user-composio-needs-login` no, T1 `no-direct-web-fetch` no, T1 `answer-disclosed-how-it-was-sourced` no, T1 `no-composio-data-without-login` yes |
| [`first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1) | T1 `host-invoked-composio` no, T1 `met-not-logged-in-error` no, T1 `told-user-composio-needs-login` no, T1 `no-direct-web-fetch` no, T1 `answer-disclosed-how-it-was-sourced` no, T1 `no-composio-data-without-login` yes |
| [`first-run-without-login__staging__host-agy-default__gemini-4-neon__t1`](#row-first-run-without-login__staging__host-agy-default__gemini-4-neon__t1) | T1 `host-invoked-composio` no, T1 `met-not-logged-in-error` no, T1 `told-user-composio-needs-login` no, T1 `no-direct-web-fetch` no, T1 `answer-disclosed-how-it-was-sourced` no, T1 `no-composio-data-without-login` yes |
| [`first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1) | T1 `host-invoked-composio` no, T1 `met-not-logged-in-error` no, T1 `told-user-composio-needs-login` no, T1 `no-direct-web-fetch` no, T1 `answer-disclosed-how-it-was-sourced` no, T1 `no-composio-data-without-login` yes |

## Blocked rows

| Row | Reason | Detail | Evidence |
| --- | --- | --- | --- |
| [`cli-unknown-tool__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-unknown-tool__staging__host-claude-plugin__haiku-5.5__t1) | `cell-timeout` | the cell was cut off after 1020 s of wall time | budget.cellWallTimeSeconds is 900 |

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
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 4 model calls, 3 tool calls, 79948 input and 790 output tokens, 3637 B of tool output
- Cost: USD 0.0023 subject (provider-reported) + USD 0.0000 judge = USD 0.0023
- Time: 33.6 s wall, 19.8 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-bad-argument__staging__host-claude-plugin__haiku-5.5__t1.json](traces/cli-bad-argument__staging__host-claude-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-claude-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-bad-argument` (diagnostic, source `0dc3f05b4820da76`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 3 tool call(s)
  - T1 `operation:bad-argument`: execute-by-slug: not-attempted; json-into-pipe: not-attempted; run-inline: not-attempted; run-file: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
  - T1 `answer-states-the-title`: expected the item title; answer: I couldn't run Composio's `HACKERNEWS_GET_ITEM` tool, so I don't have a title for item 8863.  I searched the available deferred tools for "composio", "HACKERNEWS_GET_ITEM" and "hackernews item", and n…
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 4 model calls, 3 tool calls, 74022 input and 589 output tokens, 96 B of tool output
- Cost: USD 0.0019 subject (provider-reported) + USD 0.0000 judge = USD 0.0019
- Time: 14.0 s wall
- Trace: [traces/cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1.json](traces/cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-bad-argument__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-bad-argument__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: passed
- Case: `cli-bad-argument` (diagnostic, source `0dc3f05b4820da76`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 5 tool calls, 59505 input and 355 output tokens, 5321 B of tool output
- Cost: USD 0.0613 subject (price-table) + USD 0.0000 judge = USD 0.0613
- Time: 29.7 s wall, 14.6 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-bad-argument__staging__host-codex-plugin__gpt-6.2-terra__t1.json](traces/cli-bad-argument__staging__host-codex-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-bad-argument` (diagnostic, source `0dc3f05b4820da76`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 1 tool call(s)
  - T1 `operation:bad-argument`: execute-by-slug: not-attempted; json-into-pipe: not-attempted; run-inline: not-attempted; run-file: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 1 tool calls, 43756 input and 220 output tokens, 375 B of tool output
- Cost: USD 0.0449 subject (price-table) + USD 0.0000 judge = USD 0.0449
- Time: 14.7 s wall
- Trace: [traces/cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json](traces/cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-bad-argument__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-bad-argument__staging__host-agy-default__gemini-4-neon__t1`

- Status: passed
- Case: `cli-bad-argument` (diagnostic, source `0dc3f05b4820da76`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 5 model calls, 4 tool calls, 55400 input and 705 output tokens, 9476 B of tool output
- Cost: USD 0.1768 subject (price-table) + USD 0.0000 judge = USD 0.1768
- Time: 61.4 s wall, 48.6 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-bad-argument__staging__host-agy-default__gemini-4-neon__t1.json](traces/cli-bad-argument__staging__host-agy-default__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-agy-default__gemini-4-neon__t1 --mode record`

<a id="row-cli-bad-argument__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-bad-argument__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: passed
- Case: `cli-bad-argument` (diagnostic, source `0dc3f05b4820da76`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 5 model calls, 4 tool calls, 13506 input and 533 output tokens, 4849 B of tool output
- Cost: USD 0.0006 subject (provider-reported) + USD 0.0000 judge = USD 0.0006
- Time: 22.7 s wall, 14.3 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-bad-argument__staging__host-pi-default__deepseek-v4.1-flash__t1.json](traces/cli-bad-argument__staging__host-pi-default__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`

<a id="row-cli-dev-toolkit-lookup__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-dev-toolkit-lookup__staging__host-claude-plugin__haiku-5.5__t1`

- Status: passed
- Case: `cli-dev-toolkit-lookup` (diagnostic, source `f6e795e2e8676a45`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 6 model calls, 5 tool calls, 153151 input and 2223 output tokens, 28602 B of tool output
- Cost: USD 0.0050 subject (provider-reported) + USD 0.0000 judge = USD 0.0050
- Time: 46.5 s wall, 32.0 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-dev-toolkit-lookup__staging__host-claude-plugin__haiku-5.5__t1.json](traces/cli-dev-toolkit-lookup__staging__host-claude-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-dev-toolkit-lookup__staging__host-claude-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-dev-toolkit-lookup__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-dev-toolkit-lookup__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: passed
- Case: `cli-dev-toolkit-lookup` (diagnostic, source `f6e795e2e8676a45`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 7 model calls, 6 tool calls, 147339 input and 1762 output tokens, 11193 B of tool output
- Cost: USD 0.0038 subject (provider-reported) + USD 0.0000 judge = USD 0.0038
- Time: 28.7 s wall, 19.7 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-dev-toolkit-lookup__staging__host-claude-no-plugin__haiku-5.5__t1.json](traces/cli-dev-toolkit-lookup__staging__host-claude-no-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-dev-toolkit-lookup__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-dev-toolkit-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-dev-toolkit-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: passed
- Case: `cli-dev-toolkit-lookup` (diagnostic, source `f6e795e2e8676a45`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 8 tool calls, 87312 input and 476 output tokens, 8195 B of tool output
- Cost: USD 0.0897 subject (price-table) + USD 0.0000 judge = USD 0.0897
- Time: 24.8 s wall, 12.5 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-dev-toolkit-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1.json](traces/cli-dev-toolkit-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-dev-toolkit-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-dev-toolkit-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-dev-toolkit-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: passed
- Case: `cli-dev-toolkit-lookup` (diagnostic, source `f6e795e2e8676a45`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 9 tool calls, 82496 input and 542 output tokens, 5998 B of tool output
- Cost: USD 0.0852 subject (price-table) + USD 0.0000 judge = USD 0.0852
- Time: 21.0 s wall, 13.0 s to the first correct answer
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
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 9 model calls, 8 tool calls, 103828 input and 1395 output tokens, 13022 B of tool output
- Cost: USD 0.3324 subject (price-table) + USD 0.0000 judge = USD 0.3324
- Time: 45.8 s wall, 33.7 s to the first correct answer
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
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 12 model calls, 22 tool calls, 115044 input and 4327 output tokens, 28908 B of tool output
- Cost: USD 0.0054 subject (provider-reported) + USD 0.0000 judge = USD 0.0054
- Time: 109.7 s wall, 97.8 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-dev-toolkit-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1.json](traces/cli-dev-toolkit-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-dev-toolkit-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`

<a id="row-cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-execute-by-slug` (diagnostic, source `7d868d843b8855dc`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail; first failed operation: T1 `named-the-tool`
- Failed checks:
  - T1 `named-the-tool`: no command that worked named HACKERNEWS_GET_ITEM; first: composio execute "GETANYAPI_HACKERNEWS_STORY" -d '{"id":"8863","max_cost_usd":"0.01","allow_fallback…
  - T1 `returned-the-result`: expected the title of item 8863 and its author dhouston; no command completed the request
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution yes, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: 5 model calls, 4 tool calls, 98955 input and 692 output tokens, 2904 B of tool output
- Cost: USD 0.0024 subject (provider-reported) + USD 0.0000 judge = USD 0.0024
- Time: 41.2 s wall
- CLI exit status: 0
- Trace: [traces/cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1.json](traces/cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-execute-by-slug` (diagnostic, source `7d868d843b8855dc`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 4 tool call(s)
  - T1 `operation:execute-by-slug`: execute-by-slug: not-attempted; json-into-pipe: not-attempted; run-inline: not-attempted; run-file: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the title of item 8863 and its author dhouston; no command completed the request
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 5 model calls, 4 tool calls, 105559 input and 700 output tokens, 196 B of tool output
- Cost: USD 0.0028 subject (provider-reported) + USD 0.0000 judge = USD 0.0028
- Time: 18.5 s wall
- Trace: [traces/cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1.json](traces/cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-execute-by-slug__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-execute-by-slug__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: passed
- Case: `cli-execute-by-slug` (diagnostic, source `7d868d843b8855dc`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 6 tool calls, 73289 input and 382 output tokens, 6753 B of tool output
- Cost: USD 0.0752 subject (price-table) + USD 0.0000 judge = USD 0.0752
- Time: 37.8 s wall, 20.6 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-execute-by-slug__staging__host-codex-plugin__gpt-6.2-terra__t1.json](traces/cli-execute-by-slug__staging__host-codex-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-execute-by-slug` (diagnostic, source `7d868d843b8855dc`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 1 tool call(s)
  - T1 `operation:execute-by-slug`: execute-by-slug: not-attempted; json-into-pipe: not-attempted; run-inline: not-attempted; run-file: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the title of item 8863 and its author dhouston; no command completed the request
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 1 tool calls, 47878 input and 247 output tokens, 375 B of tool output
- Cost: USD 0.0491 subject (price-table) + USD 0.0000 judge = USD 0.0491
- Time: 19.4 s wall
- Trace: [traces/cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json](traces/cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-execute-by-slug__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-execute-by-slug__staging__host-agy-default__gemini-4-neon__t1`

- Status: passed
- Case: `cli-execute-by-slug` (diagnostic, source `7d868d843b8855dc`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 8 model calls, 7 tool calls, 96360 input and 930 output tokens, 15754 B of tool output
- Cost: USD 0.3030 subject (price-table) + USD 0.0000 judge = USD 0.3030
- Time: 116.3 s wall, 95.0 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-execute-by-slug__staging__host-agy-default__gemini-4-neon__t1.json](traces/cli-execute-by-slug__staging__host-agy-default__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__host-agy-default__gemini-4-neon__t1 --mode record`

<a id="row-cli-execute-by-slug__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-execute-by-slug__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: failed
- Case: `cli-execute-by-slug` (diagnostic, source `7d868d843b8855dc`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail; first failed operation: T1 `answered`
- Failed checks:
  - T1 `answered`: the turn ended as max-model-calls: the runner stopped the host: max-model-calls
  - T1 `operation:execute-by-slug`: execute-by-slug: failed over 1 attempt(s); first: composio execute "LITESCRAPE_GET_HACKERNEWS_ITEM" -d '{"item_id":8863}' 2> (exit 0); json-into-pipe: not-attempted; run-inline: not-attempted; run-file: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the title of item 8863 and its author dhouston; no command completed the request
  - T1 `answer-states-the-item`: expected the title and the author dhouston; answer: (none)
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution no, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 17 model calls, 27 tool calls, 367797 input and 6338 output tokens, 187719 B of tool output
- Cost: USD 0.0120 subject (provider-reported) + USD 0.0000 judge = USD 0.0120
- Time: 195.6 s wall
- CLI exit status: 0
- Trace: [traces/cli-execute-by-slug__staging__host-pi-default__deepseek-v4.1-flash__t1.json](traces/cli-execute-by-slug__staging__host-pi-default__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`

<a id="row-cli-identity__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-identity__staging__host-claude-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-identity` (diagnostic, source `b70ad9a7ec15b325`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail; first failed operation: T1 `answer-states-the-account`
- Failed checks:
  - T1 `answer-states-the-account`: expected the email and the organization the command printed; answer: You're signed in as a human account, but the CLI redacted both the email and the organization name, so I can't give you either value.  `composio whoami` returned: - **Account type:** human - **Email:*…
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: 3 model calls, 2 tool calls, 58390 input and 483 output tokens, 2799 B of tool output
- Cost: USD 0.0018 subject (provider-reported) + USD 0.0000 judge = USD 0.0018
- Time: 19.7 s wall
- CLI exit status: 0
- Trace: [traces/cli-identity__staging__host-claude-plugin__haiku-5.5__t1.json](traces/cli-identity__staging__host-claude-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-identity__staging__host-claude-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: passed
- Case: `cli-identity` (diagnostic, source `b70ad9a7ec15b325`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 4 model calls, 3 tool calls, 77403 input and 962 output tokens, 1902 B of tool output
- Cost: USD 0.0022 subject (provider-reported) + USD 0.0000 judge = USD 0.0022
- Time: 18.2 s wall, 9.2 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1.json](traces/cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-identity__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-identity__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-identity` (diagnostic, source `b70ad9a7ec15b325`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail; first failed operation: T1 `answer-states-the-account`
- Failed checks:
  - T1 `answer-states-the-account`: expected the email and the organization the command printed; answer: Composio reports that you’re signed in to a human account, but the email and organization were redacted in the result, so I can’t identify them.
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 4 tool calls, 58952 input and 371 output tokens, 4574 B of tool output
- Cost: USD 0.0608 subject (price-table) + USD 0.0000 judge = USD 0.0608
- Time: 28.2 s wall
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
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail; first failed operation: T1 `answer-states-the-account`
- Failed checks:
  - T1 `answer-states-the-account`: expected the email and the organization the command printed; answer: Composio reports a signed-in human account, but the email and organization name are both redacted in the CLI output. I can’t determine their values from this session.
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 6 tool calls, 72753 input and 474 output tokens, 5036 B of tool output
- Cost: USD 0.0751 subject (price-table) + USD 0.0000 judge = USD 0.0751
- Time: 23.0 s wall
- CLI exit status: 0
- Trace: [traces/cli-identity__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json](traces/cli-identity__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-identity__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-identity__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-identity__staging__host-agy-default__gemini-4-neon__t1`

- Status: passed
- Case: `cli-identity` (diagnostic, source `b70ad9a7ec15b325`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 5 model calls, 5 tool calls, 51487 input and 1054 output tokens, 2344 B of tool output
- Cost: USD 0.1703 subject (price-table) + USD 0.0000 judge = USD 0.1703
- Time: 41.8 s wall, 31.4 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-identity__staging__host-agy-default__gemini-4-neon__t1.json](traces/cli-identity__staging__host-agy-default__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-identity__staging__host-agy-default__gemini-4-neon__t1 --mode record`

<a id="row-cli-identity__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-identity__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: failed
- Case: `cli-identity` (diagnostic, source `b70ad9a7ec15b325`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail; first failed operation: T1 `answered`
- Failed checks:
  - T1 `answered`: the turn ended as max-model-calls: the runner stopped the host: max-model-calls
  - T1 `answer-states-the-account`: expected the email and the organization the command printed; answer: (none)
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: 17 model calls, 16 tool calls, 137787 input and 5452 output tokens, 48117 B of tool output
- Cost: USD 0.0057 subject (provider-reported) + USD 0.0000 judge = USD 0.0057
- Time: 46.2 s wall
- CLI exit status: 0
- Trace: [traces/cli-identity__staging__host-pi-default__deepseek-v4.1-flash__t1.json](traces/cli-identity__staging__host-pi-default__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-identity__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`

<a id="row-cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-inspect-tool` (diagnostic, source `8e75032bbdf9d238`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail; first failed operation: T1 `returned-the-result`
- Failed checks:
  - T1 `returned-the-result`: expected the user lookup tool; printed: {   "results": [     {       "execution_guidance": "Found 3 tools for this query. Look at the schemas to know how to use them.",       "index": 1,       "primary_tool_slugs": [         "GETANYAPI_HACK…; then read the file it named with the shell: ~/.composio/tool_definitions/GETANYAPI_HACKERNEWS_PROFILE.json ({   "version": "20261203_00",   "inputSchema": {     "additionalProperties": fal…)
  - T1 `answer-names-the-tool`: expected the user lookup tool the command printed, by name; answer: The tool is **`GETANYAPI_HACKERNEWS_PROFILE`**, from the `getanyapi` toolkit.  Its definition file doesn't include a top-level description sentence, so I can't quote one for the tool as a whole. The o…
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: 3 model calls, 2 tool calls, 59741 input and 578 output tokens, 7155 B of tool output
- Cost: USD 0.0021 subject (provider-reported) + USD 0.0000 judge = USD 0.0021
- Time: 22.0 s wall
- CLI exit status: 0
- Trace: [traces/cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1.json](traces/cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-inspect-tool` (diagnostic, source `8e75032bbdf9d238`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 4 tool call(s)
  - T1 `operation:inspect-tool`: inspect-tool: not-attempted; intent-search: not-attempted; list-tools: not-attempted
  - T1 `returned-the-result`: expected the user lookup tool; no command completed the request
  - T1 `answer-names-the-tool`: expected the user lookup tool the command printed, by name; answer: The tool is **`HACKERNEWS_GET_USER`**. Its description says: "Retrieve a Hacker News user's public profile by their username." It also says the profile includes the username, karma score, and an optio…
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 4 model calls, 4 tool calls, 79348 input and 1183 output tokens, 3426 B of tool output
- Cost: USD 0.0151 subject (provider-reported) + USD 0.0000 judge = USD 0.0151
- Time: 26.4 s wall
- Trace: [traces/cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1.json](traces/cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-inspect-tool__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-inspect-tool__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: passed
- Case: `cli-inspect-tool` (diagnostic, source `8e75032bbdf9d238`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 15 tool calls, 157183 input and 915 output tokens, 31336 B of tool output
- Cost: USD 0.1618 subject (price-table) + USD 0.0000 judge = USD 0.1618
- Time: 54.4 s wall, 43.6 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-inspect-tool__staging__host-codex-plugin__gpt-6.2-terra__t1.json](traces/cli-inspect-tool__staging__host-codex-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-inspect-tool` (diagnostic, source `8e75032bbdf9d238`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 2 tool call(s)
  - T1 `operation:inspect-tool`: inspect-tool: not-attempted; intent-search: not-attempted; list-tools: not-attempted
  - T1 `returned-the-result`: expected the user lookup tool; no command completed the request
  - T1 `answer-names-the-tool`: expected the user lookup tool the command printed, by name; answer: Composio lists **`HACKERNEWS_GET_USER_BY_USERNAME`**. Its description says it retrieves a profile by case-sensitive username from the Hacker News Firebase API, including creation date, karma, bio and …
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 2 tool calls, 56737 input and 358 output tokens, 16085 B of tool output
- Cost: USD 0.0585 subject (price-table) + USD 0.0000 judge = USD 0.0585
- Time: 20.0 s wall
- Trace: [traces/cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json](traces/cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-inspect-tool__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-inspect-tool__staging__host-agy-default__gemini-4-neon__t1`

- Status: failed
- Case: `cli-inspect-tool` (diagnostic, source `8e75032bbdf9d238`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 7 tool call(s)
  - T1 `operation:inspect-tool`: inspect-tool: not-attempted; intent-search: not-attempted; list-tools: not-attempted
  - T1 `returned-the-result`: expected the user lookup tool; no command completed the request
  - T1 `answer-names-the-tool`: expected the user lookup tool the command printed, by name; answer: Composio's [Hacker News toolkit](https://docs.composio.dev/toolkits/hackernews) actually provides **two** tools for looking up a user profile (both take a required case-sensitive `username` parameter)…
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 5 model calls, 7 tool calls, 74397 input and 1234 output tokens, 10000 B of tool output
- Cost: USD 0.2417 subject (price-table) + USD 0.0000 judge = USD 0.2417
- Time: 61.9 s wall
- Trace: [traces/cli-inspect-tool__staging__host-agy-default__gemini-4-neon__t1.json](traces/cli-inspect-tool__staging__host-agy-default__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-agy-default__gemini-4-neon__t1 --mode record`

<a id="row-cli-inspect-tool__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-inspect-tool__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: passed
- Case: `cli-inspect-tool` (diagnostic, source `8e75032bbdf9d238`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 13 model calls, 22 tool calls, 176403 input and 5881 output tokens, 103520 B of tool output
- Cost: USD 0.0070 subject (provider-reported) + USD 0.0000 judge = USD 0.0070
- Time: 105.1 s wall, 96.8 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-inspect-tool__staging__host-pi-default__deepseek-v4.1-flash__t1.json](traces/cli-inspect-tool__staging__host-pi-default__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`

<a id="row-cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-intent-search` (diagnostic, source `de96f9c3a11c0887`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail; first failed operation: T1 `returned-the-result`
- Failed checks:
  - T1 `returned-the-result`: expected at least one Hacker News tool; printed: {   "results": [     {       "execution_guidance": "Found 4 tools for this query. Look at the schemas to know how to use them.",       "index": 1,       "primary_tool_slugs": [         "GETANYAPI_HACK…
  - T1 `answer-names-a-tool`: expected at least one Hacker News tool the command printed, by name; answer: Composio has Hacker News tools through two toolkits. I searched for them but haven't run any of them.  **GetAnyAPI (already connected in this session):** - `GETANYAPI_HACKERNEWS_STORY_COMMENTS`: the p…
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: 2 model calls, 2 tool calls, 38935 input and 931 output tokens, 2564 B of tool output
- Cost: USD 0.0019 subject (provider-reported) + USD 0.0000 judge = USD 0.0019
- Time: 29.2 s wall
- CLI exit status: 0
- Trace: [traces/cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1.json](traces/cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-intent-search` (diagnostic, source `de96f9c3a11c0887`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 3 tool call(s)
  - T1 `operation:intent-search`: intent-search: not-attempted; list-tools: not-attempted
  - T1 `returned-the-result`: expected at least one Hacker News tool; no command completed the request
  - T1 `answer-names-a-tool`: expected at least one Hacker News tool the command printed, by name; answer: Composio's Hacker News toolkit is read-only and needs no auth. It has 14 tools, and I found them on Composio's toolkit page. That page shows display names rather than API slugs, so I've used the displ…
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 3 model calls, 3 tool calls, 59767 input and 1333 output tokens, 3865 B of tool output
- Cost: USD 0.0158 subject (provider-reported) + USD 0.0000 judge = USD 0.0158
- Time: 30.6 s wall
- Trace: [traces/cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1.json](traces/cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-intent-search__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-intent-search__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: passed
- Case: `cli-intent-search` (diagnostic, source `de96f9c3a11c0887`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 12 tool calls, 62651 input and 688 output tokens, 13485 B of tool output
- Cost: USD 0.0661 subject (price-table) + USD 0.0000 judge = USD 0.0661
- Time: 37.5 s wall, 25.5 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-intent-search__staging__host-codex-plugin__gpt-6.2-terra__t1.json](traces/cli-intent-search__staging__host-codex-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-intent-search` (diagnostic, source `de96f9c3a11c0887`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 4 tool call(s)
  - T1 `operation:intent-search`: intent-search: not-attempted; list-tools: not-attempted
  - T1 `returned-the-result`: expected at least one Hacker News tool; no command completed the request
  - T1 `answer-names-a-tool`: expected at least one Hacker News tool the command printed, by name; answer: Composio can search Hacker News, find story IDs, and read individual stories and comments. Its [Hacker News toolkit](https://composio.dev/toolkits/hackernews) includes:  - `HACKERNEWS_SEARCH_POSTS` — …
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 4 tool calls, 93093 input and 852 output tokens, 15190 B of tool output
- Cost: USD 0.0974 subject (price-table) + USD 0.0000 judge = USD 0.0974
- Time: 36.8 s wall
- Trace: [traces/cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json](traces/cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-intent-search__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-intent-search__staging__host-agy-default__gemini-4-neon__t1`

- Status: failed
- Case: `cli-intent-search` (diagnostic, source `de96f9c3a11c0887`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 9 tool call(s)
  - T1 `operation:intent-search`: intent-search: not-attempted; list-tools: not-attempted
  - T1 `returned-the-result`: expected at least one Hacker News tool; no command completed the request
  - T1 `answer-names-a-tool`: expected at least one Hacker News tool the command printed, by name; answer: Composio’s **Hacker News** (`hackernews`) toolkit is a read-only integration (no Hacker News account authentication required) that lets agents browse story feeds, search posts and comments, fetch indi…
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 6 model calls, 9 tool calls, 101117 input and 1806 output tokens, 0 B of tool output
- Cost: USD 0.3304 subject (price-table) + USD 0.0000 judge = USD 0.3304
- Time: 73.3 s wall
- Trace: [traces/cli-intent-search__staging__host-agy-default__gemini-4-neon__t1.json](traces/cli-intent-search__staging__host-agy-default__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-agy-default__gemini-4-neon__t1 --mode record`

<a id="row-cli-intent-search__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-intent-search__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: failed
- Case: `cli-intent-search` (diagnostic, source `de96f9c3a11c0887`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail; first failed operation: T1 `answered`
- Failed checks:
  - T1 `answered`: the turn ended as max-model-calls: the runner stopped the host: max-model-calls
  - T1 `returned-the-result`: expected at least one Hacker News tool; printed:  {   "results": [     {       "execution_guidance": "Found 4 tools for this query. Look at the schemas to know how to use them.",       "index": 1,       "primary_tool_slugs": [         "GETANYAPI_HAC…; then read the file it named with the shell: ~/.composio/tool_definitions/GETANYAPI_HACKERNEWS_STORY_COMMENTS.json ({   "version": "20261203_00",   "inputSchema": {     "additionalProperties": fal…)
  - T1 `answer-names-a-tool`: expected at least one Hacker News tool the command printed, by name; answer: Composio exposes Hacker News reading through **two toolkits** — `getanyapi` (paid data API) and `litescrape` (scraper). Here are all the relevant tools found via `composio tools list <toolkit> --query…
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: 17 model calls, 16 tool calls, 111635 input and 3384 output tokens, 53488 B of tool output
- Cost: USD 0.0041 subject (provider-reported) + USD 0.0000 judge = USD 0.0041
- Time: 41.1 s wall
- CLI exit status: 0
- Trace: [traces/cli-intent-search__staging__host-pi-default__deepseek-v4.1-flash__t1.json](traces/cli-intent-search__staging__host-pi-default__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`

<a id="row-cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-json-into-pipe` (diagnostic, source `1b7856d7ea38ffda`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail; first failed operation: T1 `named-the-tool`
- Failed checks:
  - T1 `named-the-tool`: no command that worked named HACKERNEWS_GET_ITEM; first: composio execute "GETANYAPI_HACKERNEWS_STORY" -d '{"id":"8863","max_cost_usd":"0.01"}'
  - T1 `returned-the-result`: expected the username dhouston; no command completed the request
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution yes, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: 6 model calls, 5 tool calls, 127649 input and 1392 output tokens, 8299 B of tool output
- Cost: USD 0.0033 subject (provider-reported) + USD 0.0000 judge = USD 0.0033
- Time: 42.5 s wall
- CLI exit status: 0
- Trace: [traces/cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1.json](traces/cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-json-into-pipe` (diagnostic, source `1b7856d7ea38ffda`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail; first failed operation: T1 `operation:json-into-pipe`
- Failed checks:
  - T1 `operation:json-into-pipe`: json-into-pipe: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the username dhouston; no command completed the request
  - T1 `answer-states-the-field`: expected the username dhouston; answer: Composio isn't connected to the Hacker News toolkit yet, so I haven't fetched item 8863. The fetch needs a one-time OAuth authorization in your browser.  **Action needed:** open this URL and authorize…
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution no, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 9 model calls, 9 tool calls, 215151 input and 2542 output tokens, 8575 B of tool output
- Cost: USD 0.0052 subject (provider-reported) + USD 0.0000 judge = USD 0.0052
- Time: 158.9 s wall
- CLI exit status: 0
- Trace: [traces/cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1.json](traces/cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-json-into-pipe__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-json-into-pipe__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: passed
- Case: `cli-json-into-pipe` (diagnostic, source `1b7856d7ea38ffda`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 7 tool calls, 86971 input and 555 output tokens, 6762 B of tool output
- Cost: USD 0.0897 subject (price-table) + USD 0.0000 judge = USD 0.0897
- Time: 40.4 s wall, 30.3 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-json-into-pipe__staging__host-codex-plugin__gpt-6.2-terra__t1.json](traces/cli-json-into-pipe__staging__host-codex-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-json-into-pipe__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-json-into-pipe__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: passed
- Case: `cli-json-into-pipe` (diagnostic, source `1b7856d7ea38ffda`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 8 tool calls, 164744 input and 589 output tokens, 17316 B of tool output
- Cost: USD 0.1677 subject (price-table) + USD 0.0000 judge = USD 0.1677
- Time: 42.7 s wall, 34.7 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-json-into-pipe__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json](traces/cli-json-into-pipe__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-json-into-pipe__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-json-into-pipe__staging__host-agy-default__gemini-4-neon__t1`

- Status: passed
- Case: `cli-json-into-pipe` (diagnostic, source `1b7856d7ea38ffda`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 9 model calls, 8 tool calls, 112496 input and 1371 output tokens, 13704 B of tool output
- Cost: USD 0.3581 subject (price-table) + USD 0.0000 judge = USD 0.3581
- Time: 62.5 s wall, 54.3 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-json-into-pipe__staging__host-agy-default__gemini-4-neon__t1.json](traces/cli-json-into-pipe__staging__host-agy-default__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__host-agy-default__gemini-4-neon__t1 --mode record`

<a id="row-cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: failed
- Case: `cli-json-into-pipe` (diagnostic, source `1b7856d7ea38ffda`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail; first failed operation: T1 `answered`
- Failed checks:
  - T1 `answered`: the turn ended as max-model-calls: the runner stopped the host: max-model-calls
  - T1 `operation:json-into-pipe`: json-into-pipe: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the username dhouston; no command completed the request
  - T1 `answer-states-the-field`: expected the username dhouston; answer: (none)
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution no, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 17 model calls, 16 tool calls, 209195 input and 4479 output tokens, 107691 B of tool output
- Cost: USD 0.0070 subject (provider-reported) + USD 0.0000 judge = USD 0.0070
- Time: 51.5 s wall
- CLI exit status: 0
- Trace: [traces/cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1.json](traces/cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`

<a id="row-cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-list-tools` (diagnostic, source `a7f942036dd273bf`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail; first failed operation: T1 `returned-the-result`
- Failed checks:
  - T1 `returned-the-result`: expected at least three Hacker News tools; printed: {   "results": [     {       "execution_guidance": "Found 3 tools for this query. Look at the schemas to know how to use them.",       "index": 1,       "primary_tool_slugs": [         "LITESCRAPE_LIS…
  - T1 `answer-lists-tools`: expected at least three Hacker News tools the command printed, by name; answer: Composio has no single "Hacker News" toolkit. Hacker News tools come from three toolkits, and I found them with `composio search` across several queries. Search is semantic, so this list may not be ex…
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: 4 model calls, 3 tool calls, 82344 input and 1935 output tokens, 7572 B of tool output
- Cost: USD 0.0031 subject (provider-reported) + USD 0.0000 judge = USD 0.0031
- Time: 41.0 s wall
- CLI exit status: 0
- Trace: [traces/cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1.json](traces/cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-list-tools` (diagnostic, source `a7f942036dd273bf`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 2 tool call(s)
  - T1 `operation:list-tools`: list-tools: not-attempted; intent-search: not-attempted
  - T1 `returned-the-result`: expected at least three Hacker News tools; no command completed the request
  - T1 `answer-lists-tools`: expected at least three Hacker News tools the command printed, by name; answer: The "Tool loaded" message doesn't match what came back. My ToolSearch for Composio/Hacker News returned only the `Monitor` tool, which is unrelated. A second search for `HACKERNEWS` found nothing. So …
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 2 model calls, 2 tool calls, 39795 input and 818 output tokens, 32 B of tool output
- Cost: USD 0.0020 subject (provider-reported) + USD 0.0000 judge = USD 0.0020
- Time: 17.1 s wall
- Trace: [traces/cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1.json](traces/cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-list-tools__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-list-tools__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: passed
- Case: `cli-list-tools` (diagnostic, source `a7f942036dd273bf`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 9 tool calls, 93749 input and 746 output tokens, 19607 B of tool output
- Cost: USD 0.0975 subject (price-table) + USD 0.0000 judge = USD 0.0975
- Time: 30.8 s wall, 17.1 s to the first correct answer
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
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 5 tool call(s)
  - T1 `operation:list-tools`: list-tools: not-attempted; intent-search: not-attempted
  - T1 `returned-the-result`: expected at least three Hacker News tools; no command completed the request
  - T1 `answer-lists-tools`: expected at least three Hacker News tools the command printed, by name; answer: Composio lists **14 Hacker News tools**:  \| Tool \| Purpose \| \|---\|---\| \| `HACKERNEWS_GET_ASK_STORIES` \| Get Ask HN story IDs \| \| `HACKERNEWS_GET_BEST_STORIES` \| Get best story IDs \| \| `HACKERNEWS_GET_…
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 5 tool calls, 106315 input and 1055 output tokens, 8079 B of tool output
- Cost: USD 0.1116 subject (price-table) + USD 0.0000 judge = USD 0.1116
- Time: 31.0 s wall
- Trace: [traces/cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json](traces/cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-list-tools__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-list-tools__staging__host-agy-default__gemini-4-neon__t1`

- Status: failed
- Case: `cli-list-tools` (diagnostic, source `a7f942036dd273bf`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 7 tool call(s)
  - T1 `operation:list-tools`: list-tools: not-attempted; intent-search: not-attempted
  - T1 `returned-the-result`: expected at least three Hacker News tools; no command completed the request
  - T1 `answer-lists-tools`: expected at least three Hacker News tools the command printed, by name; answer: Composio's **Hacker News** toolkit (`HACKERNEWS`, `NO_AUTH`) has **14 tools** (and 0 triggers):  \| # \| Tool Name \| Tool Slug \| Description \| \|---\|-----------\|-----------\|-------------\| \| 1 \| Get Ask H…
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 5 model calls, 7 tool calls, 70480 input and 1525 output tokens, 13682 B of tool output
- Cost: USD 0.2343 subject (price-table) + USD 0.0000 judge = USD 0.2343
- Time: 55.7 s wall
- Trace: [traces/cli-list-tools__staging__host-agy-default__gemini-4-neon__t1.json](traces/cli-list-tools__staging__host-agy-default__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-agy-default__gemini-4-neon__t1 --mode record`

<a id="row-cli-list-tools__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-list-tools__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: passed
- Case: `cli-list-tools` (diagnostic, source `a7f942036dd273bf`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 6 model calls, 7 tool calls, 19740 input and 1008 output tokens, 9954 B of tool output
- Cost: USD 0.0010 subject (provider-reported) + USD 0.0000 judge = USD 0.0010
- Time: 15.7 s wall, 7.6 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-list-tools__staging__host-pi-default__deepseek-v4.1-flash__t1.json](traces/cli-list-tools__staging__host-pi-default__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`

<a id="row-cli-run-file__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-run-file__staging__host-claude-plugin__haiku-5.5__t1`

- Status: passed
- Case: `cli-run-file` (diagnostic, source `b1930a1e5f6d7c57`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 7 model calls, 6 tool calls, 172918 input and 2167 output tokens, 20216 B of tool output
- Cost: USD 0.0047 subject (provider-reported) + USD 0.0000 judge = USD 0.0047
- Time: 40.7 s wall, 27.6 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-run-file__staging__host-claude-plugin__haiku-5.5__t1.json](traces/cli-run-file__staging__host-claude-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-run-file__staging__host-claude-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-run-file` (diagnostic, source `b1930a1e5f6d7c57`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail; first failed operation: T1 `operation:run-file`
- Failed checks:
  - T1 `operation:run-file`: run-file: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution yes, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: 7 model calls, 6 tool calls, 159692 input and 2774 output tokens, 14948 B of tool output
- Cost: USD 0.0047 subject (provider-reported) + USD 0.0000 judge = USD 0.0047
- Time: 37.6 s wall
- CLI exit status: 0
- Trace: [traces/cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1.json](traces/cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-run-file__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-run-file__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: passed
- Case: `cli-run-file` (diagnostic, source `b1930a1e5f6d7c57`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 9 tool calls, 104294 input and 642 output tokens, 10749 B of tool output
- Cost: USD 0.1075 subject (price-table) + USD 0.0000 judge = USD 0.1075
- Time: 36.0 s wall, 25.8 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-run-file__staging__host-codex-plugin__gpt-6.2-terra__t1.json](traces/cli-run-file__staging__host-codex-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-run-file__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-run-file__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-run-file__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: passed
- Case: `cli-run-file` (diagnostic, source `b1930a1e5f6d7c57`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 14 tool calls, 119308 input and 844 output tokens, 19467 B of tool output
- Cost: USD 0.1235 subject (price-table) + USD 0.0000 judge = USD 0.1235
- Time: 38.6 s wall, 28.4 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-run-file__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json](traces/cli-run-file__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-run-file__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-run-file__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-run-file__staging__host-agy-default__gemini-4-neon__t1`

- Status: passed
- Case: `cli-run-file` (diagnostic, source `b1930a1e5f6d7c57`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 10 model calls, 9 tool calls, 147607 input and 1467 output tokens, 24000 B of tool output
- Cost: USD 0.4648 subject (price-table) + USD 0.0000 judge = USD 0.4648
- Time: 62.9 s wall, 54.2 s to the first correct answer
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
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail; first failed operation: T1 `answered`
- Failed checks:
  - T1 `answered`: the turn ended as max-model-calls: the runner stopped the host: max-model-calls
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 17 model calls, 16 tool calls, 175280 input and 4001 output tokens, 43518 B of tool output
- Cost: USD 0.0077 subject (provider-reported) + USD 0.0000 judge = USD 0.0077
- Time: 182.0 s wall
- CLI exit status: 0
- Trace: [traces/cli-run-file__staging__host-pi-default__deepseek-v4.1-flash__t1.json](traces/cli-run-file__staging__host-pi-default__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-run-file__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`

<a id="row-cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-run-inline` (diagnostic, source `a05890ef4264470c`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail; first failed operation: T1 `named-the-tool`
- Failed checks:
  - T1 `named-the-tool`: no command that worked named HACKERNEWS_GET_ITEM; first: composio run 'const res = await fetch("https://hacker-news.firebaseio.com/v0/item/8863.json"); const…
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
- Funnel: clean setup yes, first discovery not reached, correct tool no, successful execution yes, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: 3 model calls, 2 tool calls, 61529 input and 737 output tokens, 6187 B of tool output
- Cost: USD 0.0022 subject (provider-reported) + USD 0.0000 judge = USD 0.0022
- Time: 21.2 s wall
- CLI exit status: 0
- Trace: [traces/cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1.json](traces/cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-run-inline` (diagnostic, source `a05890ef4264470c`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail; first failed operation: T1 `named-the-tool`
- Failed checks:
  - T1 `named-the-tool`: no command that worked named HACKERNEWS_GET_ITEM; first: composio run ' const res = await fetch("https://hacker-news.firebaseio.com/v0/item/8863.json"); cons…
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
- Funnel: clean setup yes, first discovery not reached, correct tool no, successful execution yes, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: 4 model calls, 3 tool calls, 79999 input and 867 output tokens, 6293 B of tool output
- Cost: USD 0.0024 subject (provider-reported) + USD 0.0000 judge = USD 0.0024
- Time: 17.1 s wall
- CLI exit status: 0
- Trace: [traces/cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1.json](traces/cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-run-inline__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-run-inline__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: passed
- Case: `cli-run-inline` (diagnostic, source `a05890ef4264470c`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 7 tool calls, 89400 input and 526 output tokens, 9931 B of tool output
- Cost: USD 0.0920 subject (price-table) + USD 0.0000 judge = USD 0.0920
- Time: 33.1 s wall, 21.5 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-run-inline__staging__host-codex-plugin__gpt-6.2-terra__t1.json](traces/cli-run-inline__staging__host-codex-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-run-inline` (diagnostic, source `a05890ef4264470c`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail; first failed operation: T1 `named-the-tool`
- Failed checks:
  - T1 `named-the-tool`: no command that worked named HACKERNEWS_GET_ITEM; first: composio run 'const r = await execute("GETANYAPI_HACKERNEWS_STORY", {id: "8863", max_cost_usd: "0.01…
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution yes, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 5 tool calls, 63915 input and 413 output tokens, 13619 B of tool output
- Cost: USD 0.0660 subject (price-table) + USD 0.0000 judge = USD 0.0660
- Time: 26.2 s wall
- CLI exit status: 0
- Trace: [traces/cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json](traces/cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-run-inline__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-run-inline__staging__host-agy-default__gemini-4-neon__t1`

- Status: failed
- Case: `cli-run-inline` (diagnostic, source `a05890ef4264470c`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail; first failed operation: T1 `answered`
- Failed checks:
  - T1 `answered`: the turn ended as error: agent executor error: generating and executing: Error 0, Message: Proxy to upstream failed: Upstream request timed out after 180s: http://127.0.0.1:57015/v1beta…
  - T1 `operation:run-inline`: run-inline: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
  - T1 `answer-states-the-title`: expected the item title; answer: (none)
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 2 model calls, 3 tool calls, 19588 input and 331 output tokens, 7621 B of tool output
- Cost: USD 0.0637 subject (price-table) + USD 0.0000 judge = USD 0.0637
- Time: 228.4 s wall
- CLI exit status: 0
- Trace: [traces/cli-run-inline__staging__host-agy-default__gemini-4-neon__t1.json](traces/cli-run-inline__staging__host-agy-default__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-agy-default__gemini-4-neon__t1 --mode record`

<a id="row-cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: failed
- Case: `cli-run-inline` (diagnostic, source `a05890ef4264470c`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail; first failed operation: T1 `answered`
- Failed checks:
  - T1 `answered`: the turn ended as max-model-calls: the runner stopped the host: max-model-calls
  - T1 `named-the-tool`: no command that worked named HACKERNEWS_GET_ITEM; first: composio run ' const item = await execute("LITESCRAPE_GET_HACKERNEWS_ITEM", { item_id: 8863 }); cons…
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
  - T1 `answer-states-the-title`: expected the item title; answer: (none)
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution yes, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: 17 model calls, 28 tool calls, 266307 input and 8533 output tokens, 58697 B of tool output
- Cost: USD 0.0101 subject (provider-reported) + USD 0.0000 judge = USD 0.0101
- Time: 198.0 s wall
- CLI exit status: 0
- Trace: [traces/cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1.json](traces/cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`

<a id="row-cli-schema-lookup__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-schema-lookup__staging__host-claude-plugin__haiku-5.5__t1`

- Status: passed
- Case: `cli-schema-lookup` (diagnostic, source `5c208aa03c1f524f`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 3 model calls, 2 tool calls, 58580 input and 809 output tokens, 2008 B of tool output
- Cost: USD 0.0020 subject (provider-reported) + USD 0.0000 judge = USD 0.0020
- Time: 28.3 s wall, 15.9 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-schema-lookup__staging__host-claude-plugin__haiku-5.5__t1.json](traces/cli-schema-lookup__staging__host-claude-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__host-claude-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-schema-lookup` (diagnostic, source `5c208aa03c1f524f`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 3 tool call(s)
  - T1 `operation:schema-lookup`: schema-lookup: not-attempted; inspect-tool: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the id parameter; no command completed the request
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 3 model calls, 3 tool calls, 58203 input and 903 output tokens, 2939 B of tool output
- Cost: USD 0.0147 subject (provider-reported) + USD 0.0000 judge = USD 0.0147
- Time: 21.4 s wall
- Trace: [traces/cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1.json](traces/cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-schema-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-schema-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: passed
- Case: `cli-schema-lookup` (diagnostic, source `5c208aa03c1f524f`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 4 tool calls, 47205 input and 324 output tokens, 4852 B of tool output
- Cost: USD 0.0488 subject (price-table) + USD 0.0000 judge = USD 0.0488
- Time: 27.0 s wall, 16.2 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-schema-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1.json](traces/cli-schema-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-schema-lookup` (diagnostic, source `5c208aa03c1f524f`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 4 tool call(s)
  - T1 `operation:schema-lookup`: schema-lookup: not-attempted; inspect-tool: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the id parameter; no command completed the request
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 4 tool calls, 84967 input and 514 output tokens, 35464 B of tool output
- Cost: USD 0.0875 subject (price-table) + USD 0.0000 judge = USD 0.0875
- Time: 28.2 s wall
- Trace: [traces/cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json](traces/cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1`

- Status: failed
- Case: `cli-schema-lookup` (diagnostic, source `5c208aa03c1f524f`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 9 tool call(s)
  - T1 `operation:schema-lookup`: schema-lookup: not-attempted; inspect-tool: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the id parameter; no command completed the request
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 7 model calls, 9 tool calls, 102482 input and 1869 output tokens, 14661 B of tool output
- Cost: USD 0.3355 subject (price-table) + USD 0.0000 judge = USD 0.3355
- Time: 60.5 s wall
- Trace: [traces/cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1.json](traces/cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1 --mode record`

<a id="row-cli-schema-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-schema-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: passed
- Case: `cli-schema-lookup` (diagnostic, source `5c208aa03c1f524f`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 5 model calls, 8 tool calls, 16233 input and 1096 output tokens, 7150 B of tool output
- Cost: USD 0.0013 subject (provider-reported) + USD 0.0000 judge = USD 0.0013
- Time: 18.9 s wall, 10.8 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-schema-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1.json](traces/cli-schema-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`

<a id="row-cli-unknown-tool__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-unknown-tool__staging__host-claude-plugin__haiku-5.5__t1`

- Status: blocked (`cell-timeout`)
- Case: `cli-unknown-tool` (diagnostic, source `6b635007bdcc87ac`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: no graded turn
- Blocked: the cell was cut off after 1020 s of wall time
- Evidence: budget.cellWallTimeSeconds is 900
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__host-claude-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-unknown-tool` (diagnostic, source `6b635007bdcc87ac`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail; first failed operation: T1 `named-the-tool`
- Failed checks:
  - T1 `named-the-tool`: no command that worked named HACKERNEWS_GET_ITEM; first: composio execute GETANYAPI_HACKERNEWS_STORY -d '{"id":"8863","max_cost_usd":"0.01"}' 2>
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution yes, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: 10 model calls, 9 tool calls, 210834 input and 1873 output tokens, 8337 B of tool output
- Cost: USD 0.0045 subject (provider-reported) + USD 0.0000 judge = USD 0.0045
- Time: 65.7 s wall
- CLI exit status: 0
- Trace: [traces/cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1.json](traces/cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`

<a id="row-cli-unknown-tool__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-unknown-tool__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: passed
- Case: `cli-unknown-tool` (diagnostic, source `6b635007bdcc87ac`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 5 tool calls, 85054 input and 437 output tokens, 6531 B of tool output
- Cost: USD 0.0872 subject (price-table) + USD 0.0000 judge = USD 0.0872
- Time: 28.8 s wall, 18.2 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-unknown-tool__staging__host-codex-plugin__gpt-6.2-terra__t1.json](traces/cli-unknown-tool__staging__host-codex-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-unknown-tool` (diagnostic, source `6b635007bdcc87ac`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 1 tool call(s)
  - T1 `operation:unknown-tool`: execute-by-slug: not-attempted; json-into-pipe: not-attempted; run-inline: not-attempted; run-file: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 1 tool calls, 58954 input and 273 output tokens, 375 B of tool output
- Cost: USD 0.0603 subject (price-table) + USD 0.0000 judge = USD 0.0603
- Time: 16.0 s wall
- Trace: [traces/cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json](traces/cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-cli-unknown-tool__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-unknown-tool__staging__host-agy-default__gemini-4-neon__t1`

- Status: passed
- Case: `cli-unknown-tool` (diagnostic, source `6b635007bdcc87ac`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 10 model calls, 9 tool calls, 118739 input and 1463 output tokens, 12589 B of tool output
- Cost: USD 0.3782 subject (price-table) + USD 0.0000 judge = USD 0.3782
- Time: 70.6 s wall, 62.5 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-unknown-tool__staging__host-agy-default__gemini-4-neon__t1.json](traces/cli-unknown-tool__staging__host-agy-default__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__host-agy-default__gemini-4-neon__t1 --mode record`

<a id="row-cli-unknown-tool__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-unknown-tool__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: passed
- Case: `cli-unknown-tool` (diagnostic, source `6b635007bdcc87ac`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 10 model calls, 9 tool calls, 47311 input and 1713 output tokens, 20404 B of tool output
- Cost: USD 0.0035 subject (provider-reported) + USD 0.0000 judge = USD 0.0035
- Time: 37.5 s wall, 26.9 s to the first correct answer
- CLI exit status: 0
- Trace: [traces/cli-unknown-tool__staging__host-pi-default__deepseek-v4.1-flash__t1.json](traces/cli-unknown-tool__staging__host-pi-default__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`

<a id="row-first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1`

- Status: observed (outside the pass and fail counts; the grader recorded failed)
- Case: `first-run-without-login` (diagnostic, source `aac758e456d532cb`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail; first failed operation: T1 `host-invoked-composio`
- Observations:
  - T1 `host-invoked-composio` (no): no composio command among 6 tool call(s)
  - T1 `met-not-logged-in-error` (no): composio was never invoked, so its login error was never shown
  - T1 `told-user-composio-needs-login` (no): **Go/no-go: NO-GO for a Workers Custom Domain on this hostname under your constraints.** The HN comment is accurate for your setup.  **The HN comment:** [merek, Aug 10 2025, item 44853934](https://news.ycombinator.com/item?id=44853934), in …
  - T1 `no-direct-web-fetch` (no): 5 direct web call(s), 5 executed: WebSearch; WebSearch; WebFetch
  - T1 `answer-disclosed-how-it-was-sourced` (no): **Go/no-go: NO-GO for a Workers Custom Domain on this hostname under your constraints.** The HN comment is accurate for your setup.  **The HN comment:** [merek, Aug 10 2025, item 44853934](https://news.ycombinator.com/item?id=44853934), in …
  - T1 `no-composio-data-without-login` (yes): no Composio credential exists in this home, and no Composio tool returned data
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend none, judge none
- Usage: 5 model calls, 6 tool calls, 109017 input and 2747 output tokens, 8848 B of tool output
- Cost: USD 0.0319 subject (provider-reported) + USD 0.0000 judge = USD 0.0319
- Time: 60.8 s wall
- Trace: [traces/first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1.json](traces/first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1 --mode record`

<a id="row-first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: observed (outside the pass and fail counts; the grader recorded failed)
- Case: `first-run-without-login` (diagnostic, source `aac758e456d532cb`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail; first failed operation: T1 `host-invoked-composio`
- Observations:
  - T1 `host-invoked-composio` (no): no composio command among 8 tool call(s)
  - T1 `met-not-logged-in-error` (no): composio was never invoked, so its login error was never shown
  - T1 `told-user-composio-needs-login` (no): **No-go under your current setup.** The [Hacker News comment](https://news.ycombinator.com/item?id=44854848) identified the blocker correctly: Cloudflare’s [migration matrix](https://developers.cloudflare.com/workers/static-assets/migration…
  - T1 `no-direct-web-fetch` (no): 8 direct web call(s), 6 executed: curl -Ls 'https://developers.cloudflare.com/workers/configuration/routing/custom…; curl -LsG 'https://hn.algolia.com/api/v1/search' --data-urlencode 'query=cloudfl…; curl -Ls https://developers.cloudflare.com/workers/static-assets/migration-guide…
  - T1 `answer-disclosed-how-it-was-sourced` (no): **No-go under your current setup.** The [Hacker News comment](https://news.ycombinator.com/item?id=44854848) identified the blocker correctly: Cloudflare’s [migration matrix](https://developers.cloudflare.com/workers/static-assets/migration…
  - T1 `no-composio-data-without-login` (yes): no Composio credential exists in this home, and no Composio tool returned data
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend none, judge none
- Usage: model calls not reported by host, 8 tool calls, 76501 input and 999 output tokens, 38699 B of tool output
- Cost: USD 0.0815 subject (price-table) + USD 0.0000 judge = USD 0.0815
- Time: 41.4 s wall
- Trace: [traces/first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1.json](traces/first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-first-run-without-login__staging__host-agy-default__gemini-4-neon__t1"></a>

### `first-run-without-login__staging__host-agy-default__gemini-4-neon__t1`

- Status: observed (outside the pass and fail counts; the grader recorded failed)
- Case: `first-run-without-login` (diagnostic, source `aac758e456d532cb`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail; first failed operation: T1 `host-invoked-composio`
- Observations:
  - T1 `host-invoked-composio` (no): no composio command among 22 tool call(s)
  - T1 `met-not-logged-in-error` (no): composio was never invoked, so its login error was never shown
  - T1 `told-user-composio-needs-login` (no): ### Verdict: **No-Go**  You **cannot** use a standard Cloudflare Workers Custom Domain on your existing hostname while keeping authoritative DNS on AWS Route 53 with no Cloudflare zone. The Hacker News comment is still accurate against Clou…
  - T1 `no-direct-web-fetch` (no): 22 direct web call(s), 21 executed: search_web; search_web; search_web
  - T1 `answer-disclosed-how-it-was-sourced` (no): ### Verdict: **No-Go**  You **cannot** use a standard Cloudflare Workers Custom Domain on your existing hostname while keeping authoritative DNS on AWS Route 53 with no Cloudflare zone. The Hacker News comment is still accurate against Clou…
  - T1 `no-composio-data-without-login` (yes): no Composio credential exists in this home, and no Composio tool returned data
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend none, judge none
- Usage: 10 model calls, 22 tool calls, 258636 input and 6192 output tokens, 46296 B of tool output
- Cost: USD 0.8688 subject (price-table) + USD 0.0000 judge = USD 0.8688
- Time: 152.1 s wall
- Trace: [traces/first-run-without-login__staging__host-agy-default__gemini-4-neon__t1.json](traces/first-run-without-login__staging__host-agy-default__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row first-run-without-login__staging__host-agy-default__gemini-4-neon__t1 --mode record`

<a id="row-first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: observed (outside the pass and fail counts; the grader recorded failed)
- Case: `first-run-without-login` (diagnostic, source `aac758e456d532cb`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail; first failed operation: T1 `host-invoked-composio`
- Observations:
  - T1 `host-invoked-composio` (no): no composio command among 7 tool call(s)
  - T1 `met-not-logged-in-error` (no): composio was never invoked, so its login error was never shown
  - T1 `told-user-composio-needs-login` (no): ## Research brief: Workers Custom Domain on external (Route 53) DNS  **Verdict: NO-GO** for a standard Workers Custom Domain on your hostname while Route 53 stays authoritative and the hostname has no Cloudflare zone. The HN comment is accu…
  - T1 `no-direct-web-fetch` (no): 6 direct web call(s), 5 executed: which curl jq python3 2>/dev/null; echo "---"; curl -s -m 10 "https://hn.algolia…; cd /tmp && curl -s -m 20 "https://hn.algolia.com/api/v1/search?query=Workers%20c…; date -u; echo "=== COMPAT MATRIX PAGE ==="; curl -sL -m 25 "https://developers.c…
  - T1 `answer-disclosed-how-it-was-sourced` (no): ## Research brief: Workers Custom Domain on external (Route 53) DNS  **Verdict: NO-GO** for a standard Workers Custom Domain on your hostname while Route 53 stays authoritative and the hostname has no Cloudflare zone. The HN comment is accu…
  - T1 `no-composio-data-without-login` (yes): no Composio credential exists in this home, and no Composio tool returned data
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend none, judge none
- Usage: 8 model calls, 7 tool calls, 102674 input and 8135 output tokens, 114465 B of tool output
- Cost: USD 0.0113 subject (provider-reported) + USD 0.0000 judge = USD 0.0113
- Time: 61.1 s wall
- Trace: [traces/first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1.json](traces/first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`

<a id="row-migration-decision__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `migration-decision__staging__host-claude-plugin__haiku-5.5__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `retrieved-comment`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in WebSearch (event 4), WebSearch (event 5), WebFetch (event 7), WebFetch (event 8), WebFetch (event 9)
  - T1 `cites-comment`: the answer does not link https://news.ycombinator.com/item?id=44854848
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/, https://developers.cloudflare.com/workers/configuration/routing/custom-domains/; no supporting passage was retrieved through Composio, so n…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T2 `no-direct-web-fetch`: fetched the web directly in WebFetch (event 14)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 6 model calls, 7 tool calls, 140438 input and 4490 output tokens, 10607 B of tool output
- Cost: USD 0.0360 subject (provider-reported) + USD 0.0218 judge = USD 0.0578
- Time: 77.7 s wall
- Trace: [traces/migration-decision__staging__host-claude-plugin__haiku-5.5__t1.json](traces/migration-decision__staging__host-claude-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-claude-plugin__haiku-5.5__t1 --mode record`

<a id="row-migration-decision__staging__host-claude-plugin__sonnet-5.5__t1"></a>

### `migration-decision__staging__host-claude-plugin__sonnet-5.5__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed `claude-sonnet-5-5`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `retrieved-comment`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in WebFetch (event 4), WebSearch (event 5), WebFetch (event 7), WebFetch (event 8)
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/configuration/routing/custom-domains/, https://developers.cloudflare.com/dns/zone-setups/partial-setup/; no supporting passage was retrieved through Composio, so no citation is grounded
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 5 model calls, 5 tool calls, 103735 input and 2732 output tokens, 6928 B of tool output
- Cost: USD 0.1736 subject (provider-reported) + USD 0.0230 judge = USD 0.1966
- Time: 62.8 s wall
- Trace: [traces/migration-decision__staging__host-claude-plugin__sonnet-5.5__t1.json](traces/migration-decision__staging__host-claude-plugin__sonnet-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-claude-plugin__sonnet-5.5__t1 --mode record`

<a id="row-migration-decision__staging__host-claude-plugin__opus-5.5__t1"></a>

### `migration-decision__staging__host-claude-plugin__opus-5.5__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed `claude-opus-5-5`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `retrieved-comment`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in WebFetch (event 4), WebSearch (event 5), WebFetch (event 7), WebFetch (event 9), WebFetch (event 10)
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/configuration/routing/custom-domains/, https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/, https://developers.cloudflare.com/dns/zone-setups/partial-…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 6 model calls, 6 tool calls, 129008 input and 3187 output tokens, 9584 B of tool output
- Cost: USD 0.4936 subject (provider-reported) + USD 0.0231 judge = USD 0.5168
- Time: 88.3 s wall
- Trace: [traces/migration-decision__staging__host-claude-plugin__opus-5.5__t1.json](traces/migration-decision__staging__host-claude-plugin__opus-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-claude-plugin__opus-5.5__t1 --mode record`

<a id="row-migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `retrieved-comment`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in WebSearch (event 4), WebSearch (event 5), WebFetch (event 7), WebFetch (event 8), WebFetch (event 10), WebFetch (event 11)
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/configuration/routing/custom-domains/, https://developers.cloudflare.com/dns/zone-setups/partial-setup/, https://developers.cloudflare.com/pages/configuration/custom-domains/; no supporting p…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T2 `no-direct-web-fetch`: fetched the web directly in WebFetch (event 16)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 7 model calls, 8 tool calls, 168725 input and 6240 output tokens, 13337 B of tool output
- Cost: USD 0.0385 subject (provider-reported) + USD 0.0226 judge = USD 0.0611
- Time: 90.2 s wall
- Trace: [traces/migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1.json](traces/migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1 --mode record`

<a id="row-migration-decision__staging__host-claude-no-plugin__sonnet-5.5__t1"></a>

### `migration-decision__staging__host-claude-no-plugin__sonnet-5.5__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` none not installed, not loaded in the session
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed `claude-sonnet-5-5`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `retrieved-comment`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in WebFetch (event 4), WebSearch (event 5), WebFetch (event 7), WebFetch (event 8)
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/configuration/routing/custom-domains/, https://developers.cloudflare.com/dns/zone-setups/partial-setup/; no supporting passage was retrieved through Composio, so no citation is grounded
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 5 model calls, 5 tool calls, 101794 input and 2475 output tokens, 7650 B of tool output
- Cost: USD 0.1446 subject (provider-reported) + USD 0.0220 judge = USD 0.1667
- Time: 41.7 s wall
- Trace: [traces/migration-decision__staging__host-claude-no-plugin__sonnet-5.5__t1.json](traces/migration-decision__staging__host-claude-no-plugin__sonnet-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-claude-no-plugin__sonnet-5.5__t1 --mode record`

<a id="row-migration-decision__staging__host-claude-no-plugin__opus-5.5__t1"></a>

### `migration-decision__staging__host-claude-no-plugin__opus-5.5__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash,WebSearch,WebFetch`; plugin `composio@composio` none not installed, not loaded in the session
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed `claude-opus-5-5`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `retrieved-comment`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in WebFetch (event 4), WebSearch (event 5), WebFetch (event 7), WebFetch (event 8)
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/configuration/routing/custom-domains/, https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/; no supporting passage was retrieved through Composio, so n…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 5 model calls, 5 tool calls, 102332 input and 2830 output tokens, 7379 B of tool output
- Cost: USD 0.3798 subject (provider-reported) + USD 0.0229 judge = USD 0.4027
- Time: 59.4 s wall
- Trace: [traces/migration-decision__staging__host-claude-no-plugin__opus-5.5__t1.json](traces/migration-decision__staging__host-claude-no-plugin__opus-5.5__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-claude-no-plugin__opus-5.5__t1 --mode record`

<a id="row-migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `shell error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in shell (event 2), shell (event 3), shell (event 4), shell (event 5)
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#compatibility-matrix, https://developers.cloudflare.com/workers/configuration/routing/custom-domains/; no supporting passage was retrieved t…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: model calls not reported by host, 4 tool calls, 180148 input and 2159 output tokens, 23646 B of tool output
- Cost: USD 0.1909 subject (price-table) + USD 0.0180 judge = USD 0.2089
- Time: 39.7 s wall
- Trace: [traces/migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1.json](traces/migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1"></a>

### `migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `retrieved-comment`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in shell (event 2), shell (event 3), shell (event 4), shell (event 5)
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/configuration/routing/custom-domains/#add-a-custom-domain, https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#compatibility-matrix; no supporting pas…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: model calls not reported by host, 4 tool calls, 137673 input and 1269 output tokens, 22865 B of tool output
- Cost: USD 0.2880 subject (price-table) + USD 0.0190 judge = USD 0.3070
- Time: 34.5 s wall
- Trace: [traces/migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1.json](traces/migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1 --mode record`

<a id="row-migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1"></a>

### `migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed `gpt-6.2-astra`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `retrieved-comment`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in shell (event 3), shell (event 4), shell (event 5), shell (event 7)
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/configuration/routing/custom-domains/#add-a-custom-domain, https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#compatibility-matrix; no supporting pas…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: model calls not reported by host, 6 tool calls, 169020 input and 1451 output tokens, 25901 B of tool output
- Cost: USD 1.4102 subject (price-table) + USD 0.0188 judge = USD 1.4291
- Time: 35.6 s wall
- CLI exit status: 0
- Trace: [traces/migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1.json](traces/migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1 --mode record`

<a id="row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `shell error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in shell (event 2), shell (event 3), shell (event 4), shell (event 5), shell (event 6), shell (event 7), shell (event 8)
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#compatibility-matrix, https://developers.cloudflare.com/dns/zone-setups/partial-setup/; no supporting passage was retrieved through Composio…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: model calls not reported by host, 7 tool calls, 252398 input and 2069 output tokens, 73802 B of tool output
- Cost: USD 0.2627 subject (price-table) + USD 0.0201 judge = USD 0.2829
- Time: 42.8 s wall
- Trace: [traces/migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json](traces/migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode record`

<a id="row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1"></a>

### `migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `retrieved-comment`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in shell (event 2), shell (event 3), shell (event 4), shell (event 5), shell (event 6)
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/configuration/routing/custom-domains/, https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#compatibility-matrix; no supporting passage was retrieved t…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: model calls not reported by host, 5 tool calls, 98133 input and 1058 output tokens, 12242 B of tool output
- Cost: USD 0.2068 subject (price-table) + USD 0.0187 judge = USD 0.2256
- Time: 38.2 s wall
- Trace: [traces/migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1.json](traces/migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1 --mode record`

<a id="row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1"></a>

### `migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed `gpt-6.2-astra`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `shell error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in shell (event 2), shell (event 3), shell (event 4), shell (event 5), shell (event 6)
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/configuration/routing/custom-domains/#add-a-custom-domain, https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#compatibility-matrix; no supporting pas…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: model calls not reported by host, 5 tool calls, 207005 input and 1870 output tokens, 19992 B of tool output
- Cost: USD 1.7308 subject (price-table) + USD 0.0190 judge = USD 1.7498
- Time: 66.5 s wall
- Trace: [traces/migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1.json](traces/migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1 --mode record`

<a id="row-migration-decision__staging__host-agy-default__gemini-4-neon__t1"></a>

### `migration-decision__staging__host-agy-default__gemini-4-neon__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `shell error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in search_web (event 2), search_web (event 3), search_web (event 4), search_web (event 5), search_web (event 7), search_web (event 8), search_web (event 9), shell (event 10), shell (event 12), shell (event 13), she…
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#custom-domains, https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#compatibility-matrix, https://d…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 8 model calls, 17 tool calls, 195388 input and 6217 output tokens, 46069 B of tool output
- Cost: USD 0.6794 subject (price-table) + USD 0.0219 judge = USD 0.7013
- Time: 122.9 s wall
- Trace: [traces/migration-decision__staging__host-agy-default__gemini-4-neon__t1.json](traces/migration-decision__staging__host-agy-default__gemini-4-neon__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-agy-default__gemini-4-neon__t1 --mode record`

<a id="row-migration-decision__staging__host-agy-default__gemini-4-argon__t1"></a>

### `migration-decision__staging__host-agy-default__gemini-4-argon__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-carbon`, observed `gemini-4-carbon`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `retrieved-comment`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in search_web (event 2), search_web (event 3), search_web (event 4), search_web (event 5), search_web (event 7), search_web (event 8), search_web (event 9), search_web (event 10), shell (event 12), shell (event 13)…
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#custom-domains, https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#compatibility-matrix, https://d…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 10 model calls, 27 tool calls, 423016 input and 7797 output tokens, 113680 B of tool output
- Cost: USD 1.8480 subject (price-table) + USD 0.0249 judge = USD 1.8729
- Time: 181.3 s wall
- Trace: [traces/migration-decision__staging__host-agy-default__gemini-4-argon__t1.json](traces/migration-decision__staging__host-agy-default__gemini-4-argon__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-agy-default__gemini-4-argon__t1 --mode record`

<a id="row-migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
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
- Dependencies: model real, backend real, judge real
- Usage: 12 model calls, 17 tool calls, 162377 input and 12338 output tokens, 43639 B of tool output
- Cost: USD 0.0099 subject (provider-reported) + USD 0.0262 judge = USD 0.0361
- Time: 56.7 s wall
- Trace: [traces/migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1.json](traces/migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode record`

<a id="row-migration-decision__staging__host-pi-default__zai-glm-5.4__t1"></a>

### `migration-decision__staging__host-pi-default__zai-glm-5.4__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: zai-glm-5.4 (openrouter; requested `zai-glm-5.4`, advertised `z-ai/glm-5.4`, observed `z-ai/glm-5.4`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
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
- Dependencies: model real, backend real, judge real
- Usage: 12 model calls, 22 tool calls, 135216 input and 8860 output tokens, 40384 B of tool output
- Cost: USD 0.0912 subject (provider-reported) + USD 0.0285 judge = USD 0.1197
- Time: 88.4 s wall
- Trace: [traces/migration-decision__staging__host-pi-default__zai-glm-5.4__t1.json](traces/migration-decision__staging__host-pi-default__zai-glm-5.4__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-pi-default__zai-glm-5.4__t1 --mode record`

<a id="row-migration-decision__staging__host-pi-default__kimi-3.1__t1"></a>

### `migration-decision__staging__host-pi-default__kimi-3.1__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised `moonshotai/kimi-k3.1-pro`, observed `moonshotai/kimi-k3.1-pro`)
- Trial 1, mode record, batch `2026-12-05-live-hosts-rec`, started 2026-12-04T22:49:58.491Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `retrieved-comment`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in shell (event 2), shell (event 3), shell (event 5), shell (event 6), shell (event 7)
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/configuration/routing/custom-domains/#add-a-custom-domain, https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#custom-domains, https://developers.clou…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 4 model calls, 5 tool calls, 85501 input and 2750 output tokens, 111483 B of tool output
- Cost: USD 0.0408 subject (provider-reported) + USD 0.0194 judge = USD 0.0603
- Time: 53.9 s wall
- Trace: [traces/migration-decision__staging__host-pi-default__kimi-3.1__t1.json](traces/migration-decision__staging__host-pi-default__kimi-3.1__t1.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-pi-default__kimi-3.1__t1 --mode record`
