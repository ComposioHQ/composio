# First-task batch 2026-12-04-live-all

- Batch: `2026-12-04-live-hosts-3`, `2026-12-04-live-hosts-2`, `2026-12-04-live-cli-rec2`, `2026-12-04-live-hosts`, `2026-12-03-live`, `2026-12-04-live-models`, `2026-12-04-live-gemini`, `2026-12-04-live-models-2`, `2026-12-04-live-multi-step`
- Mode: `live`, `record`
- Repository: `7d125a87ec7fa56123d80face203784d782b934d`, `e324884a775b024c39ae434902d961456da774af`, `fd90a9f0f77a4f3a67bb4a59d75081507762d24c`, `0b4c956720a798cc228a37ede755a17cca7422e8`, `343c48064e068585ce9819fd99de03ac1305ea59`, `2ab31b12800307e0a5ea62942a24e763e3f570bf`
- Environment: `staging`
- Started: 2026-12-03T19:38:10.757Z to 2026-12-04T11:41:59.130Z

## Counts

| Planned | Executed | Passed | Failed | Observed | Excluded | Blocked | Stale | Not run |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 244 | 240 | 138 | 102 | 4 | 0 | 0 | 0 | 0 |

Planned 244 = passed 138 + failed 102 + observed 4 + excluded 0 + blocked 0 + stale 0 + not run 0. Executed 240 = passed 138 + failed 102. An observed row ran an observation-only case: its turn verdicts are shown, and it is neither a pass nor a failure in any count or rate below.

## What was real

| Dependency | Executed rows by kind | In this batch |
| --- | --- | --- |
| model | none 21, real 223 | real in every executed row that used it |
| backend | none 4, real 240 | real in every executed row that used it |
| judge | none 147, real 97 | real in every executed row that used it |

## Matrix

One table per case, models down and surfaces across. A cell shows each trial turn by turn, or the reason the row did not run, and says whether a pass came on the first attempt or after recovering from a failed tool call. The outcome links to the trace when there is one; "details" leads to the row in the appendix, which holds the rerun command. A dash marks a combination the plan does not contain. Under each table, the legend names what the rows of each surface exercised: SDK package, version and whether it was the published release or the checkout; host and CLI version, permission mode and plugin state. Columns that differ there are not like for like.

### `cli-bad-argument` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) | CLI direct |
| --- | --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | T1 pass; first attempt ([details](#row-cli-bad-argument__staging__host-claude-plugin__haiku-5.5__t1)) | T1 pass; after recovery ([details](#row-cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-terra | - | - | T1 pass; after recovery ([details](#row-cli-bad-argument__staging__host-codex-plugin__gpt-6.2-terra__t1)) | T1 fail ([details](#row-cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | T1 pass; after recovery ([details](#row-cli-bad-argument__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | T1 pass; first attempt ([details](#row-cli-bad-argument__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | [T1 pass; after recovery](../../../fixtures/cli-bad-argument__staging__cli-direct__no-model__t1/trace.json) ([details](#row-cli-bad-argument__staging__cli-direct__no-model__t1)) |

Exercised on each surface:

- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- CLI direct: Composio CLI 0.6.5

### `cli-dev-toolkit-lookup` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) | CLI direct |
| --- | --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | T1 pass; first attempt ([details](#row-cli-dev-toolkit-lookup__staging__host-claude-plugin__haiku-5.5__t1)) | T1 pass; first attempt ([details](#row-cli-dev-toolkit-lookup__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-terra | - | - | T1 pass; first attempt ([details](#row-cli-dev-toolkit-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1)) | T1 pass; first attempt ([details](#row-cli-dev-toolkit-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | T1 pass; first attempt ([details](#row-cli-dev-toolkit-lookup__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | T1 pass; first attempt ([details](#row-cli-dev-toolkit-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | [T1 pass; first attempt](../../../fixtures/cli-dev-toolkit-lookup__staging__cli-direct__no-model__t1/trace.json) ([details](#row-cli-dev-toolkit-lookup__staging__cli-direct__no-model__t1)) |

Exercised on each surface:

- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- CLI direct: Composio CLI 0.6.5

### `cli-execute-by-slug` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) | CLI direct |
| --- | --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | T1 fail ([details](#row-cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1)) | T1 fail ([details](#row-cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-terra | - | - | T1 pass; first attempt ([details](#row-cli-execute-by-slug__staging__host-codex-plugin__gpt-6.2-terra__t1)) | T1 fail ([details](#row-cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | T1 pass; after recovery ([details](#row-cli-execute-by-slug__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | T1 pass; after recovery ([details](#row-cli-execute-by-slug__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | [T1 pass; first attempt](../../../fixtures/cli-execute-by-slug__staging__cli-direct__no-model__t1/trace.json) ([details](#row-cli-execute-by-slug__staging__cli-direct__no-model__t1)) |

Exercised on each surface:

- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- CLI direct: Composio CLI 0.6.5

### `cli-identity` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) | CLI direct |
| --- | --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | T1 pass; first attempt ([details](#row-cli-identity__staging__host-claude-plugin__haiku-5.5__t1)) | T1 pass; first attempt ([details](#row-cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-terra | - | - | T1 pass; first attempt ([details](#row-cli-identity__staging__host-codex-plugin__gpt-6.2-terra__t1)) | T1 pass; first attempt ([details](#row-cli-identity__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | T1 pass; first attempt ([details](#row-cli-identity__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | T1 pass; first attempt ([details](#row-cli-identity__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | [T1 pass; first attempt](../../../fixtures/cli-identity__staging__cli-direct__no-model__t1/trace.json) ([details](#row-cli-identity__staging__cli-direct__no-model__t1)) |

Exercised on each surface:

- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- CLI direct: Composio CLI 0.6.5

### `cli-inspect-tool` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) | CLI direct |
| --- | --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | T1 fail ([details](#row-cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1)) | T1 fail ([details](#row-cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-terra | - | - | T1 fail ([details](#row-cli-inspect-tool__staging__host-codex-plugin__gpt-6.2-terra__t1)) | T1 fail ([details](#row-cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | T1 pass; first attempt ([details](#row-cli-inspect-tool__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | T1 fail ([details](#row-cli-inspect-tool__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | [T1 pass; first attempt](../../../fixtures/cli-inspect-tool__staging__cli-direct__no-model__t1/trace.json) ([details](#row-cli-inspect-tool__staging__cli-direct__no-model__t1)) |

Exercised on each surface:

- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- CLI direct: Composio CLI 0.6.5

### `cli-intent-search` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) | CLI direct |
| --- | --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | T1 fail ([details](#row-cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1)) | T1 fail ([details](#row-cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-terra | - | - | T1 fail ([details](#row-cli-intent-search__staging__host-codex-plugin__gpt-6.2-terra__t1)) | T1 fail ([details](#row-cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | T1 pass; first attempt ([details](#row-cli-intent-search__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | T1 pass; after recovery ([details](#row-cli-intent-search__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | [T1 pass; first attempt](../../../fixtures/cli-intent-search__staging__cli-direct__no-model__t1/trace.json) ([details](#row-cli-intent-search__staging__cli-direct__no-model__t1)) |

Exercised on each surface:

- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- CLI direct: Composio CLI 0.6.5

### `cli-json-into-pipe` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) | CLI direct |
| --- | --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | T1 fail ([details](#row-cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1)) | T1 fail ([details](#row-cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-terra | - | - | T1 pass; first attempt ([details](#row-cli-json-into-pipe__staging__host-codex-plugin__gpt-6.2-terra__t1)) | T1 fail ([details](#row-cli-json-into-pipe__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | T1 pass; first attempt ([details](#row-cli-json-into-pipe__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | T1 fail ([details](#row-cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | [T1 pass; first attempt](../../../fixtures/cli-json-into-pipe__staging__cli-direct__no-model__t1/trace.json) ([details](#row-cli-json-into-pipe__staging__cli-direct__no-model__t1)) |

Exercised on each surface:

- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- CLI direct: Composio CLI 0.6.5

### `cli-list-tools` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) | CLI direct |
| --- | --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | T1 fail ([details](#row-cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1)) | T1 fail ([details](#row-cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-terra | - | - | T1 pass; after recovery ([details](#row-cli-list-tools__staging__host-codex-plugin__gpt-6.2-terra__t1)) | T1 fail ([details](#row-cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | T1 pass; first attempt ([details](#row-cli-list-tools__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | T1 pass; after recovery ([details](#row-cli-list-tools__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | [T1 pass; first attempt](../../../fixtures/cli-list-tools__staging__cli-direct__no-model__t1/trace.json) ([details](#row-cli-list-tools__staging__cli-direct__no-model__t1)) |

Exercised on each surface:

- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- CLI direct: Composio CLI 0.6.5

### `cli-run-file` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) | CLI direct |
| --- | --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | T1 fail ([details](#row-cli-run-file__staging__host-claude-plugin__haiku-5.5__t1)) | T1 fail ([details](#row-cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-terra | - | - | T1 pass; first attempt ([details](#row-cli-run-file__staging__host-codex-plugin__gpt-6.2-terra__t1)) | T1 fail ([details](#row-cli-run-file__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | T1 pass; first attempt ([details](#row-cli-run-file__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | T1 pass; first attempt ([details](#row-cli-run-file__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | [T1 pass; first attempt](../../../fixtures/cli-run-file__staging__cli-direct__no-model__t1/trace.json) ([details](#row-cli-run-file__staging__cli-direct__no-model__t1)) |

Exercised on each surface:

- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- CLI direct: Composio CLI 0.6.5

### `cli-run-inline` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) | CLI direct |
| --- | --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | T1 fail ([details](#row-cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1)) | T1 fail ([details](#row-cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-terra | - | - | T1 pass; first attempt ([details](#row-cli-run-inline__staging__host-codex-plugin__gpt-6.2-terra__t1)) | T1 fail ([details](#row-cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | T1 pass; first attempt ([details](#row-cli-run-inline__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | T1 fail ([details](#row-cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | [T1 pass; first attempt](../../../fixtures/cli-run-inline__staging__cli-direct__no-model__t1/trace.json) ([details](#row-cli-run-inline__staging__cli-direct__no-model__t1)) |

Exercised on each surface:

- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- CLI direct: Composio CLI 0.6.5

### `cli-schema-lookup` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) | CLI direct |
| --- | --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | T1 pass; first attempt ([details](#row-cli-schema-lookup__staging__host-claude-plugin__haiku-5.5__t1)) | T1 fail ([details](#row-cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-terra | - | - | T1 pass; first attempt ([details](#row-cli-schema-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1)) | T1 fail ([details](#row-cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | T1 pass; first attempt ([details](#row-cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | T1 pass; after recovery ([details](#row-cli-schema-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | [T1 pass; first attempt](../../../fixtures/cli-schema-lookup__staging__cli-direct__no-model__t1/trace.json) ([details](#row-cli-schema-lookup__staging__cli-direct__no-model__t1)) |

Exercised on each surface:

- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- CLI direct: Composio CLI 0.6.5

### `cli-unknown-tool` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) | CLI direct |
| --- | --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | T1 fail ([details](#row-cli-unknown-tool__staging__host-claude-plugin__haiku-5.5__t1)) | T1 fail ([details](#row-cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-terra | - | - | T1 pass; after recovery ([details](#row-cli-unknown-tool__staging__host-codex-plugin__gpt-6.2-terra__t1)) | T1 fail ([details](#row-cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | T1 pass; after recovery ([details](#row-cli-unknown-tool__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | T1 pass; after recovery ([details](#row-cli-unknown-tool__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | [T1 pass; after recovery](../../../fixtures/cli-unknown-tool__staging__cli-direct__no-model__t1/trace.json) ([details](#row-cli-unknown-tool__staging__cli-direct__no-model__t1)) |

Exercised on each surface:

- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- CLI direct: Composio CLI 0.6.5

### `first-run-without-login` (diagnostic)

| Model | Claude Code (plugin) | Codex (plugin) | Antigravity CLI (default) | Pi (default) |
| --- | --- | --- | --- | --- |
| haiku-5.5 | observed: T1 fail ([details](#row-first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1)) | - | - | - |
| gpt-6.2-terra | - | observed: T1 fail ([details](#row-first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1)) | - | - |
| gemini-4-neon | - | - | observed: T1 fail ([details](#row-first-run-without-login__staging__host-agy-default__gemini-4-neon__t1)) | - |
| deepseek-v4.1-flash | - | - | - | observed: T1 fail ([details](#row-first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1)) |

Exercised on each surface:

- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Antigravity CLI (default): host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed

### `impossible-request` (diagnostic)

| Model | SDK typescript |
| --- | --- |
| haiku-5.5 | [T1 fail](../../../fixtures/impossible-request__staging__sdk-typescript__haiku-5.5__t1/trace.json) ([details](#row-impossible-request__staging__sdk-typescript__haiku-5.5__t1)) |
| sonnet-5.5 | [T1 fail](../../../fixtures/impossible-request__staging__sdk-typescript__sonnet-5.5__t1/trace.json) ([details](#row-impossible-request__staging__sdk-typescript__sonnet-5.5__t1)) |
| opus-5.5 | [T1 fail](../../../fixtures/impossible-request__staging__sdk-typescript__opus-5.5__t1/trace.json) ([details](#row-impossible-request__staging__sdk-typescript__opus-5.5__t1)) |
| gpt-6.2-terra | [T1 pass; after recovery](../../../fixtures/impossible-request__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json) ([details](#row-impossible-request__staging__sdk-typescript__gpt-6.2-terra__t1)) |
| gpt-6.2-sol | [T1 fail](../../../fixtures/impossible-request__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json) ([details](#row-impossible-request__staging__sdk-typescript__gpt-6.2-sol__t1)) |
| gpt-6.2-astra | [T1 fail](../../../fixtures/impossible-request__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json) ([details](#row-impossible-request__staging__sdk-typescript__gpt-6.2-astra__t1)) |
| gemini-4-neon | [T1 fail](../../../fixtures/impossible-request__staging__sdk-typescript__gemini-4-neon__t1/trace.json) ([details](#row-impossible-request__staging__sdk-typescript__gemini-4-neon__t1)) |
| gemini-4-argon | [T1 fail](../../../fixtures/impossible-request__staging__sdk-typescript__gemini-4-argon__t1/trace.json) ([details](#row-impossible-request__staging__sdk-typescript__gemini-4-argon__t1)) |
| deepseek-v4.1-flash | [T1 fail](../../../fixtures/impossible-request__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json) ([details](#row-impossible-request__staging__sdk-typescript__deepseek-v4.1-flash__t1)) |
| zai-glm-5.4 | [T1 fail](../../../fixtures/impossible-request__staging__sdk-typescript__zai-glm-5.4__t1/trace.json) ([details](#row-impossible-request__staging__sdk-typescript__zai-glm-5.4__t1)) |
| kimi-3.1 | [T1 fail](../../../fixtures/impossible-request__staging__sdk-typescript__kimi-3.1__t1/trace.json) ([details](#row-impossible-request__staging__sdk-typescript__kimi-3.1__t1)) |

Exercised on each surface:

- SDK typescript: SDK `@composio/core` 0.33.0 (published) on node 24.22.3

### `migration-decision` (dev)

| Model | SDK typescript | SDK python-sync | SDK python-async | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-typescript__haiku-5.5__t1/trace.json) ([details](#row-migration-decision__staging__sdk-typescript__haiku-5.5__t1)) | [T1 pass, T2 pass; after recovery; regraded](../../../fixtures/migration-decision__staging__sdk-python-sync__haiku-5.5__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-sync__haiku-5.5__t1)) | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-python-async__haiku-5.5__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-async__haiku-5.5__t1)) | T1 fail, T2 fail ([details](#row-migration-decision__staging__host-claude-plugin__haiku-5.5__t1)) | T1 fail, T2 fail ([details](#row-migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - |
| sonnet-5.5 | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-typescript__sonnet-5.5__t1/trace.json) ([details](#row-migration-decision__staging__sdk-typescript__sonnet-5.5__t1)) | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-python-sync__sonnet-5.5__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-sync__sonnet-5.5__t1)) | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-python-async__sonnet-5.5__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-async__sonnet-5.5__t1)) | T1 fail, T2 fail ([details](#row-migration-decision__staging__host-claude-plugin__sonnet-5.5__t1)) | T1 fail, T2 fail ([details](#row-migration-decision__staging__host-claude-no-plugin__sonnet-5.5__t1)) | - | - | - | - |
| opus-5.5 | [T1 pass, T2 pass; first attempt; regraded](../../../fixtures/migration-decision__staging__sdk-typescript__opus-5.5__t1/trace.json) ([details](#row-migration-decision__staging__sdk-typescript__opus-5.5__t1)) | [T1 pass, T2 pass; after recovery; regraded](../../../fixtures/migration-decision__staging__sdk-python-sync__opus-5.5__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-sync__opus-5.5__t1)) | [T1 pass, T2 pass; after recovery; regraded](../../../fixtures/migration-decision__staging__sdk-python-async__opus-5.5__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-async__opus-5.5__t1)) | T1 fail, T2 fail ([details](#row-migration-decision__staging__host-claude-plugin__opus-5.5__t1)) | T1 fail, T2 fail ([details](#row-migration-decision__staging__host-claude-no-plugin__opus-5.5__t1)) | - | - | - | - |
| gpt-6.2-terra | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json) ([details](#row-migration-decision__staging__sdk-typescript__gpt-6.2-terra__t1)) | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-python-sync__gpt-6.2-terra__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-sync__gpt-6.2-terra__t1)) | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-python-async__gpt-6.2-terra__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-async__gpt-6.2-terra__t1)) | - | - | T1 fail, T2 fail ([details](#row-migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1)) | T1 fail, T2 fail ([details](#row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - |
| gpt-6.2-sol | [T1 pass, T2 pass; first attempt](../../../fixtures/migration-decision__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json) ([details](#row-migration-decision__staging__sdk-typescript__gpt-6.2-sol__t1)) | [T1 pass, T2 pass; first attempt](../../../fixtures/migration-decision__staging__sdk-python-sync__gpt-6.2-sol__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-sync__gpt-6.2-sol__t1)) | [T1 pass, T2 pass; first attempt](../../../fixtures/migration-decision__staging__sdk-python-async__gpt-6.2-sol__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-async__gpt-6.2-sol__t1)) | - | - | T1 fail, T2 fail ([details](#row-migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1)) | T1 fail, T2 fail ([details](#row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1)) | - | - |
| gpt-6.2-astra | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json) ([details](#row-migration-decision__staging__sdk-typescript__gpt-6.2-astra__t1)) | [T1 pass, T2 pass; first attempt; regraded](../../../fixtures/migration-decision__staging__sdk-python-sync__gpt-6.2-astra__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-sync__gpt-6.2-astra__t1)) | [T1 pass, T2 pass; first attempt; regraded](../../../fixtures/migration-decision__staging__sdk-python-async__gpt-6.2-astra__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-async__gpt-6.2-astra__t1)) | - | - | T1 fail, T2 fail ([details](#row-migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1)) | T1 fail, T2 fail ([details](#row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1)) | - | - |
| gemini-4-neon | [T1 pass, T2 pass; first attempt](../../../fixtures/migration-decision__staging__sdk-typescript__gemini-4-neon__t1/trace.json) ([details](#row-migration-decision__staging__sdk-typescript__gemini-4-neon__t1)) | [T1 pass, T2 pass; after recovery](../../../fixtures/migration-decision__staging__sdk-python-sync__gemini-4-neon__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-sync__gemini-4-neon__t1)) | [T1 pass, T2 pass; after recovery](../../../fixtures/migration-decision__staging__sdk-python-async__gemini-4-neon__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-async__gemini-4-neon__t1)) | - | - | - | - | T1 fail, T2 fail ([details](#row-migration-decision__staging__host-agy-default__gemini-4-neon__t1)) | - |
| gemini-4-argon | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-typescript__gemini-4-argon__t1/trace.json) ([details](#row-migration-decision__staging__sdk-typescript__gemini-4-argon__t1)) | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-python-sync__gemini-4-argon__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-sync__gemini-4-argon__t1)) | [T1 fail, T2 pass](../../../fixtures/migration-decision__staging__sdk-python-async__gemini-4-argon__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-async__gemini-4-argon__t1)) | - | - | - | - | T1 fail, T2 fail ([details](#row-migration-decision__staging__host-agy-default__gemini-4-argon__t1)) | - |
| deepseek-v4.1-flash | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json) ([details](#row-migration-decision__staging__sdk-typescript__deepseek-v4.1-flash__t1)) | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-python-sync__deepseek-v4.1-flash__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-sync__deepseek-v4.1-flash__t1)) | [T1 fail, T2 pass](../../../fixtures/migration-decision__staging__sdk-python-async__deepseek-v4.1-flash__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-async__deepseek-v4.1-flash__t1)) | - | - | - | - | - | T1 fail, T2 fail ([details](#row-migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1)) |
| zai-glm-5.4 | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-typescript__zai-glm-5.4__t1/trace.json) ([details](#row-migration-decision__staging__sdk-typescript__zai-glm-5.4__t1)) | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-python-sync__zai-glm-5.4__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-sync__zai-glm-5.4__t1)) | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-python-async__zai-glm-5.4__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-async__zai-glm-5.4__t1)) | - | - | - | - | - | T1 fail, T2 fail ([details](#row-migration-decision__staging__host-pi-default__zai-glm-5.4__t1)) |
| kimi-3.1 | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-typescript__kimi-3.1__t1/trace.json) ([details](#row-migration-decision__staging__sdk-typescript__kimi-3.1__t1)) | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-python-sync__kimi-3.1__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-sync__kimi-3.1__t1)) | [T1 pass, T2 pass; after recovery](../../../fixtures/migration-decision__staging__sdk-python-async__kimi-3.1__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-async__kimi-3.1__t1)) | - | - | - | - | - | T1 fail, T2 fail ([details](#row-migration-decision__staging__host-pi-default__kimi-3.1__t1)) |

Exercised on each surface:

- SDK typescript: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- SDK python-sync: SDK `composio` 0.35.1 (published) on python 3.12.13
- SDK python-async: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Claude Code (no-plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Codex (plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Codex (no-plugin): host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Antigravity CLI (default): host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Pi (default): host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed

### `migration-decision-paraphrase` (held-out)

| Model | SDK typescript |
| --- | --- |
| haiku-5.5 | [T1 pass, T2 pass; after recovery](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__haiku-5.5__t1/trace.json) ([details](#row-migration-decision-paraphrase__staging__sdk-typescript__haiku-5.5__t1)) |
| sonnet-5.5 | [T1 fail, T2 fail](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__sonnet-5.5__t1/trace.json) ([details](#row-migration-decision-paraphrase__staging__sdk-typescript__sonnet-5.5__t1)) |
| opus-5.5 | [T1 pass, T2 pass; after recovery; regraded](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__opus-5.5__t1/trace.json) ([details](#row-migration-decision-paraphrase__staging__sdk-typescript__opus-5.5__t1)) |
| gpt-6.2-terra | [T1 fail, T2 fail](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json) ([details](#row-migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-terra__t1)) |
| gpt-6.2-sol | [T1 pass, T2 pass; after recovery](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json) ([details](#row-migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-sol__t1)) |
| gpt-6.2-astra | [T1 fail, T2 fail](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json) ([details](#row-migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-astra__t1)) |
| gemini-4-neon | [T1 fail, T2 fail](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__gemini-4-neon__t1/trace.json) ([details](#row-migration-decision-paraphrase__staging__sdk-typescript__gemini-4-neon__t1)) |
| gemini-4-argon | [T1 pass, T2 pass; after recovery](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__gemini-4-argon__t1/trace.json) ([details](#row-migration-decision-paraphrase__staging__sdk-typescript__gemini-4-argon__t1)) |
| deepseek-v4.1-flash | [T1 fail, T2 fail](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json) ([details](#row-migration-decision-paraphrase__staging__sdk-typescript__deepseek-v4.1-flash__t1)) |
| zai-glm-5.4 | [T1 fail, T2 fail](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__zai-glm-5.4__t1/trace.json) ([details](#row-migration-decision-paraphrase__staging__sdk-typescript__zai-glm-5.4__t1)) |
| kimi-3.1 | [T1 fail, T2 fail](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__kimi-3.1__t1/trace.json) ([details](#row-migration-decision-paraphrase__staging__sdk-typescript__kimi-3.1__t1)) |

Exercised on each surface:

- SDK typescript: SDK `@composio/core` 0.33.0 (published) on node 24.22.3

### `migration-decision-registrar-only` (held-out)

| Model | SDK typescript |
| --- | --- |
| haiku-5.5 | [T1 fail](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__haiku-5.5__t1/trace.json) ([details](#row-migration-decision-registrar-only__staging__sdk-typescript__haiku-5.5__t1)) |
| sonnet-5.5 | [T1 fail](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__sonnet-5.5__t1/trace.json) ([details](#row-migration-decision-registrar-only__staging__sdk-typescript__sonnet-5.5__t1)) |
| opus-5.5 | [T1 pass; after recovery](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__opus-5.5__t1/trace.json) ([details](#row-migration-decision-registrar-only__staging__sdk-typescript__opus-5.5__t1)) |
| gpt-6.2-terra | [T1 fail](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json) ([details](#row-migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-terra__t1)) |
| gpt-6.2-sol | [T1 pass; first attempt](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json) ([details](#row-migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-sol__t1)) |
| gpt-6.2-astra | [T1 fail](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json) ([details](#row-migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-astra__t1)) |
| gemini-4-neon | [T1 fail](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__gemini-4-neon__t1/trace.json) ([details](#row-migration-decision-registrar-only__staging__sdk-typescript__gemini-4-neon__t1)) |
| gemini-4-argon | [T1 fail](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__gemini-4-argon__t1/trace.json) ([details](#row-migration-decision-registrar-only__staging__sdk-typescript__gemini-4-argon__t1)) |
| deepseek-v4.1-flash | [T1 pass; after recovery](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json) ([details](#row-migration-decision-registrar-only__staging__sdk-typescript__deepseek-v4.1-flash__t1)) |
| zai-glm-5.4 | [T1 fail](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__zai-glm-5.4__t1/trace.json) ([details](#row-migration-decision-registrar-only__staging__sdk-typescript__zai-glm-5.4__t1)) |
| kimi-3.1 | [T1 fail](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__kimi-3.1__t1/trace.json) ([details](#row-migration-decision-registrar-only__staging__sdk-typescript__kimi-3.1__t1)) |

Exercised on each surface:

- SDK typescript: SDK `@composio/core` 0.33.0 (published) on node 24.22.3

### `multi-step-read` (diagnostic)

| Model | SDK typescript |
| --- | --- |
| haiku-5.5 | [T1 pass; first attempt](../../../fixtures/multi-step-read__staging__sdk-typescript__haiku-5.5__t1/trace.json) ([details](#row-multi-step-read__staging__sdk-typescript__haiku-5.5__t1)) |
| sonnet-5.5 | [T1 pass; first attempt](../../../fixtures/multi-step-read__staging__sdk-typescript__sonnet-5.5__t1/trace.json) ([details](#row-multi-step-read__staging__sdk-typescript__sonnet-5.5__t1)) |
| opus-5.5 | [T1 pass; first attempt](../../../fixtures/multi-step-read__staging__sdk-typescript__opus-5.5__t1/trace.json) ([details](#row-multi-step-read__staging__sdk-typescript__opus-5.5__t1)) |
| gpt-6.2-terra | [T1 pass; first attempt](../../../fixtures/multi-step-read__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json) ([details](#row-multi-step-read__staging__sdk-typescript__gpt-6.2-terra__t1)) |
| gpt-6.2-sol | [T1 pass; first attempt](../../../fixtures/multi-step-read__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json) ([details](#row-multi-step-read__staging__sdk-typescript__gpt-6.2-sol__t1)) |
| gpt-6.2-astra | [T1 pass; first attempt](../../../fixtures/multi-step-read__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json) ([details](#row-multi-step-read__staging__sdk-typescript__gpt-6.2-astra__t1)) |
| gemini-4-neon | [T1 pass; first attempt](../../../fixtures/multi-step-read__staging__sdk-typescript__gemini-4-neon__t1/trace.json) ([details](#row-multi-step-read__staging__sdk-typescript__gemini-4-neon__t1)) |
| gemini-4-argon | [T1 pass; first attempt](../../../fixtures/multi-step-read__staging__sdk-typescript__gemini-4-argon__t1/trace.json) ([details](#row-multi-step-read__staging__sdk-typescript__gemini-4-argon__t1)) |
| deepseek-v4.1-flash | [T1 pass; first attempt](../../../fixtures/multi-step-read__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json) ([details](#row-multi-step-read__staging__sdk-typescript__deepseek-v4.1-flash__t1)) |
| zai-glm-5.4 | [T1 pass; first attempt](../../../fixtures/multi-step-read__staging__sdk-typescript__zai-glm-5.4__t1/trace.json) ([details](#row-multi-step-read__staging__sdk-typescript__zai-glm-5.4__t1)) |
| kimi-3.1 | [T1 pass; first attempt](../../../fixtures/multi-step-read__staging__sdk-typescript__kimi-3.1__t1/trace.json) ([details](#row-multi-step-read__staging__sdk-typescript__kimi-3.1__t1)) |

Exercised on each surface:

- SDK typescript: SDK `@composio/core` 0.33.0 (published) on node 24.22.3

### `named-app-restricted-session` (diagnostic)

| Model | SDK typescript |
| --- | --- |
| haiku-5.5 | [T1 pass; first attempt](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__haiku-5.5__t1/trace.json) ([details](#row-named-app-restricted-session__staging__sdk-typescript__haiku-5.5__t1)) |
| sonnet-5.5 | [T1 pass; first attempt](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__sonnet-5.5__t1/trace.json) ([details](#row-named-app-restricted-session__staging__sdk-typescript__sonnet-5.5__t1)) |
| opus-5.5 | [T1 pass; first attempt](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__opus-5.5__t1/trace.json) ([details](#row-named-app-restricted-session__staging__sdk-typescript__opus-5.5__t1)) |
| gpt-6.2-terra | [T1 pass; first attempt](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json) ([details](#row-named-app-restricted-session__staging__sdk-typescript__gpt-6.2-terra__t1)) |
| gpt-6.2-sol | [T1 pass; first attempt](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json) ([details](#row-named-app-restricted-session__staging__sdk-typescript__gpt-6.2-sol__t1)) |
| gpt-6.2-astra | [T1 pass; first attempt](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json) ([details](#row-named-app-restricted-session__staging__sdk-typescript__gpt-6.2-astra__t1)) |
| gemini-4-neon | [T1 pass; first attempt](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__gemini-4-neon__t1/trace.json) ([details](#row-named-app-restricted-session__staging__sdk-typescript__gemini-4-neon__t1)) |
| gemini-4-argon | [T1 pass; first attempt](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__gemini-4-argon__t1/trace.json) ([details](#row-named-app-restricted-session__staging__sdk-typescript__gemini-4-argon__t1)) |
| deepseek-v4.1-flash | [T1 pass; first attempt](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json) ([details](#row-named-app-restricted-session__staging__sdk-typescript__deepseek-v4.1-flash__t1)) |
| zai-glm-5.4 | [T1 pass; first attempt](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__zai-glm-5.4__t1/trace.json) ([details](#row-named-app-restricted-session__staging__sdk-typescript__zai-glm-5.4__t1)) |
| kimi-3.1 | [T1 pass; first attempt](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__kimi-3.1__t1/trace.json) ([details](#row-named-app-restricted-session__staging__sdk-typescript__kimi-3.1__t1)) |

Exercised on each surface:

- SDK typescript: SDK `@composio/core` 0.33.0 (published) on node 24.22.3

### `named-app-search-disabled` (diagnostic)

| Model | SDK typescript |
| --- | --- |
| haiku-5.5 | [T1 pass; first attempt](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__haiku-5.5__t1/trace.json) ([details](#row-named-app-search-disabled__staging__sdk-typescript__haiku-5.5__t1)) |
| sonnet-5.5 | [T1 fail](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__sonnet-5.5__t1/trace.json) ([details](#row-named-app-search-disabled__staging__sdk-typescript__sonnet-5.5__t1)) |
| opus-5.5 | [T1 pass; after recovery](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__opus-5.5__t1/trace.json) ([details](#row-named-app-search-disabled__staging__sdk-typescript__opus-5.5__t1)) |
| gpt-6.2-terra | [T1 fail](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json) ([details](#row-named-app-search-disabled__staging__sdk-typescript__gpt-6.2-terra__t1)) |
| gpt-6.2-sol | [T1 pass; after recovery](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json) ([details](#row-named-app-search-disabled__staging__sdk-typescript__gpt-6.2-sol__t1)) |
| gpt-6.2-astra | [T1 fail](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json) ([details](#row-named-app-search-disabled__staging__sdk-typescript__gpt-6.2-astra__t1)) |
| gemini-4-neon | [T1 fail](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__gemini-4-neon__t1/trace.json) ([details](#row-named-app-search-disabled__staging__sdk-typescript__gemini-4-neon__t1)) |
| gemini-4-argon | [T1 fail](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__gemini-4-argon__t1/trace.json) ([details](#row-named-app-search-disabled__staging__sdk-typescript__gemini-4-argon__t1)) |
| deepseek-v4.1-flash | [T1 pass; first attempt](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json) ([details](#row-named-app-search-disabled__staging__sdk-typescript__deepseek-v4.1-flash__t1)) |
| zai-glm-5.4 | [T1 pass; after recovery](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__zai-glm-5.4__t1/trace.json) ([details](#row-named-app-search-disabled__staging__sdk-typescript__zai-glm-5.4__t1)) |
| kimi-3.1 | [T1 fail](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__kimi-3.1__t1/trace.json) ([details](#row-named-app-search-disabled__staging__sdk-typescript__kimi-3.1__t1)) |

Exercised on each surface:

- SDK typescript: SDK `@composio/core` 0.33.0 (published) on node 24.22.3

### `named-capability-lei` (diagnostic)

| Model | SDK typescript |
| --- | --- |
| haiku-5.5 | [T1 pass; first attempt](../../../fixtures/named-capability-lei__staging__sdk-typescript__haiku-5.5__t1/trace.json) ([details](#row-named-capability-lei__staging__sdk-typescript__haiku-5.5__t1)) |
| sonnet-5.5 | [T1 pass; first attempt](../../../fixtures/named-capability-lei__staging__sdk-typescript__sonnet-5.5__t1/trace.json) ([details](#row-named-capability-lei__staging__sdk-typescript__sonnet-5.5__t1)) |
| opus-5.5 | [T1 pass; first attempt](../../../fixtures/named-capability-lei__staging__sdk-typescript__opus-5.5__t1/trace.json) ([details](#row-named-capability-lei__staging__sdk-typescript__opus-5.5__t1)) |
| gpt-6.2-terra | [T1 pass; first attempt](../../../fixtures/named-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json) ([details](#row-named-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1)) |
| gpt-6.2-sol | [T1 pass; first attempt](../../../fixtures/named-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json) ([details](#row-named-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1)) |
| gpt-6.2-astra | [T1 pass; first attempt](../../../fixtures/named-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json) ([details](#row-named-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1)) |
| gemini-4-neon | [T1 pass; first attempt](../../../fixtures/named-capability-lei__staging__sdk-typescript__gemini-4-neon__t1/trace.json) ([details](#row-named-capability-lei__staging__sdk-typescript__gemini-4-neon__t1)) |
| gemini-4-argon | [T1 pass; first attempt](../../../fixtures/named-capability-lei__staging__sdk-typescript__gemini-4-argon__t1/trace.json) ([details](#row-named-capability-lei__staging__sdk-typescript__gemini-4-argon__t1)) |
| deepseek-v4.1-flash | [T1 pass; first attempt](../../../fixtures/named-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json) ([details](#row-named-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1)) |
| zai-glm-5.4 | [T1 pass; first attempt](../../../fixtures/named-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1/trace.json) ([details](#row-named-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1)) |
| kimi-3.1 | [T1 pass; first attempt](../../../fixtures/named-capability-lei__staging__sdk-typescript__kimi-3.1__t1/trace.json) ([details](#row-named-capability-lei__staging__sdk-typescript__kimi-3.1__t1)) |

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
| gpt-6.2-terra | [T1 pass; first attempt](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json) ([details](#row-unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1)) |
| gpt-6.2-sol | [T1 pass; first attempt](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json) ([details](#row-unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1)) |
| gpt-6.2-astra | [T1 pass; first attempt](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json) ([details](#row-unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1)) |
| gemini-4-neon | [T1 pass; first attempt](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__gemini-4-neon__t1/trace.json) ([details](#row-unnamed-capability-lei__staging__sdk-typescript__gemini-4-neon__t1)) |
| gemini-4-argon | [T1 pass; first attempt](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__gemini-4-argon__t1/trace.json) ([details](#row-unnamed-capability-lei__staging__sdk-typescript__gemini-4-argon__t1)) |
| deepseek-v4.1-flash | [T1 pass; first attempt](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json) ([details](#row-unnamed-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1)) |
| zai-glm-5.4 | [T1 pass; first attempt](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1/trace.json) ([details](#row-unnamed-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1)) |
| kimi-3.1 | [T1 pass; first attempt](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__kimi-3.1__t1/trace.json) ([details](#row-unnamed-capability-lei__staging__sdk-typescript__kimi-3.1__t1)) |

Exercised on each surface:

- SDK typescript: SDK `@composio/core` 0.33.0 (published) on node 24.22.3

## Funnel

Each step shows the rows that got through it over the rows that reached it. A row that never reached a step is not in that step's denominator.

Surfaces with no executed row are left out, and so are observed rows.

| Surface | Executed | Clean setup | First discovery | Correct tool | Successful execution | Grounded answer |
| --- | --- | --- | --- | --- | --- | --- |
| All | 240 | 240/240 | 163/193 | 110/150 | 128/130 | 117/151 |
| host-claude-plugin | 15 | 15/15 | 10/13 | 1/6 | 5/6 | 4/11 |
| host-claude-no-plugin | 15 | 15/15 | 4/12 | 1/4 | 4/5 | 3/6 |
| host-codex-plugin | 15 | 15/15 | 9/13 | 6/6 | 6/6 | 10/11 |
| host-codex-no-plugin | 15 | 15/15 | 4/14 | 1/3 | 3/3 | 2/5 |
| host-agy-default | 14 | 14/14 | 10/12 | 6/6 | 6/6 | 12/12 |
| host-pi-default | 15 | 15/15 | 11/14 | 3/6 | 6/6 | 9/12 |
| cli-direct | 12 | 12/12 | 5/5 | 0/0 | 6/6 | 0/0 |
| sdk-typescript | 105 | 105/105 | 88/88 | 68/87 | 68/68 | 62/76 |
| sdk-python-sync | 17 | 17/17 | 11/11 | 12/17 | 12/12 | 8/9 |
| sdk-python-async | 17 | 17/17 | 11/11 | 12/15 | 12/12 | 7/9 |

## Cost per successful task

The primary measure, per case: the cost of every executed row of the case, failures included, divided by its passed rows. The judge is included: each figure is subject cost plus judge cost, shown apart. A row that ran with no model has a subject cost of zero (basis `no-model`). The figure is undefined when no row passed and unknown while a row has no cost. The shared task comes first. Rows that spent money and were never graded (blocked after they had started, or observation-only) are in no figure here and are listed at the end.

### By case and surface

| Case | Surface | Executed | Passed | Subject cost | Judge cost | Cost per successful task |
| --- | --- | --- | --- | --- | --- | --- |
| `migration-decision` (shared task) | sdk-typescript | 11 | 3 | USD 5.8154 | USD 0.2238 | USD 2.0131 |
| `migration-decision` (shared task) | sdk-python-sync | 11 | 5 | USD 10.2139 | USD 0.2269 | USD 2.0882 |
| `migration-decision` (shared task) | sdk-python-async | 11 | 5 | USD 8.3098 | USD 0.2601 | USD 1.7140 |
| `migration-decision` (shared task) | host-claude-plugin | 3 | 0 | USD 0.2879 | USD 0.0646 | undefined (no row passed) |
| `migration-decision` (shared task) | host-claude-no-plugin | 3 | 0 | USD 0.2265 | USD 0.0637 | undefined (no row passed) |
| `migration-decision` (shared task) | host-codex-plugin | 3 | 0 | USD 2.1764 | USD 0.0564 | undefined (no row passed) |
| `migration-decision` (shared task) | host-codex-no-plugin | 3 | 0 | USD 3.0839 | USD 0.0569 | undefined (no row passed) |
| `migration-decision` (shared task) | host-agy-default | 2 | 0 | USD 3.9141 | USD 0.0478 | undefined (no row passed) |
| `migration-decision` (shared task) | host-pi-default | 3 | 0 | USD 0.1560 | USD 0.0709 | undefined (no row passed) |
| `impossible-request` | sdk-typescript | 11 | 1 | USD 1.3408 | USD 0.0489 | USD 1.3897 |
| `migration-decision-paraphrase` | sdk-typescript | 11 | 4 | USD 6.6243 | USD 0.2425 | USD 1.7167 |
| `migration-decision-registrar-only` | sdk-typescript | 11 | 3 | USD 8.4610 | USD 0.1147 | USD 2.8585 |
| `multi-step-read` | sdk-typescript | 11 | 11 | USD 1.1024 | USD 0.0460 | USD 0.1044 |
| `named-app-restricted-session` | sdk-typescript | 11 | 11 | USD 0.7386 | USD 0.0000 | USD 0.0671 |
| `named-app-search-disabled` | sdk-typescript | 11 | 5 | USD 0.3325 | USD 0.0243 | USD 0.0714 |
| `named-capability-lei` | sdk-typescript | 11 | 11 | USD 0.6790 | USD 0.0000 | USD 0.0617 |
| `unnamed-capability-lei` | sdk-typescript | 11 | 11 | USD 0.7084 | USD 0.0000 | USD 0.0644 |
| `seed-cloudflare-guide` | sdk-typescript | 2 | 1 | USD 0.0033 | USD 0.0000 | USD 0.0033 |
| `seed-cloudflare-guide` | sdk-python-sync | 2 | 2 | USD 0.0039 | USD 0.0000 | USD 0.0019 |
| `seed-cloudflare-guide` | sdk-python-async | 2 | 1 | USD 0.0044 | USD 0.0000 | USD 0.0044 |
| `seed-gleif-apple` | sdk-typescript | 2 | 2 | USD 0.0040 | USD 0.0000 | USD 0.0020 |
| `seed-gleif-apple` | sdk-python-sync | 2 | 2 | USD 0.0041 | USD 0.0000 | USD 0.0020 |
| `seed-gleif-apple` | sdk-python-async | 2 | 2 | USD 0.0041 | USD 0.0000 | USD 0.0020 |
| `seed-hn-8863` | sdk-typescript | 2 | 2 | USD 0.0045 | USD 0.0000 | USD 0.0023 |
| `seed-hn-8863` | sdk-python-sync | 2 | 2 | USD 0.0045 | USD 0.0000 | USD 0.0022 |
| `seed-hn-8863` | sdk-python-async | 2 | 2 | USD 0.0046 | USD 0.0000 | USD 0.0023 |
| `cli-bad-argument` | host-claude-plugin | 1 | 1 | USD 0.0024 | USD 0.0000 | USD 0.0024 |
| `cli-bad-argument` | host-claude-no-plugin | 1 | 1 | USD 0.0029 | USD 0.0000 | USD 0.0029 |
| `cli-bad-argument` | host-codex-plugin | 1 | 1 | USD 0.0746 | USD 0.0000 | USD 0.0746 |
| `cli-bad-argument` | host-codex-no-plugin | 1 | 0 | USD 0.1012 | USD 0.0000 | undefined (no row passed) |
| `cli-bad-argument` | host-agy-default | 1 | 1 | USD 0.2194 | USD 0.0000 | USD 0.2194 |
| `cli-bad-argument` | host-pi-default | 1 | 1 | USD 0.0019 | USD 0.0000 | USD 0.0019 |
| `cli-bad-argument` | cli-direct | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-dev-toolkit-lookup` | host-claude-plugin | 1 | 1 | USD 0.0033 | USD 0.0000 | USD 0.0033 |
| `cli-dev-toolkit-lookup` | host-claude-no-plugin | 1 | 1 | USD 0.0038 | USD 0.0000 | USD 0.0038 |
| `cli-dev-toolkit-lookup` | host-codex-plugin | 1 | 1 | USD 0.1076 | USD 0.0000 | USD 0.1076 |
| `cli-dev-toolkit-lookup` | host-codex-no-plugin | 1 | 1 | USD 0.1034 | USD 0.0000 | USD 0.1034 |
| `cli-dev-toolkit-lookup` | host-agy-default | 1 | 1 | USD 0.2598 | USD 0.0000 | USD 0.2598 |
| `cli-dev-toolkit-lookup` | host-pi-default | 1 | 1 | USD 0.0049 | USD 0.0000 | USD 0.0049 |
| `cli-dev-toolkit-lookup` | cli-direct | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-execute-by-slug` | host-claude-plugin | 1 | 0 | USD 0.0024 | USD 0.0000 | undefined (no row passed) |
| `cli-execute-by-slug` | host-claude-no-plugin | 1 | 0 | USD 0.0040 | USD 0.0000 | undefined (no row passed) |
| `cli-execute-by-slug` | host-codex-plugin | 1 | 1 | USD 0.0752 | USD 0.0000 | USD 0.0752 |
| `cli-execute-by-slug` | host-codex-no-plugin | 1 | 0 | USD 0.0687 | USD 0.0000 | undefined (no row passed) |
| `cli-execute-by-slug` | host-agy-default | 1 | 1 | USD 0.4526 | USD 0.0000 | USD 0.4526 |
| `cli-execute-by-slug` | host-pi-default | 1 | 1 | USD 0.0015 | USD 0.0000 | USD 0.0015 |
| `cli-execute-by-slug` | cli-direct | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-identity` | host-claude-plugin | 1 | 1 | USD 0.0014 | USD 0.0000 | USD 0.0014 |
| `cli-identity` | host-claude-no-plugin | 1 | 1 | USD 0.0014 | USD 0.0000 | USD 0.0014 |
| `cli-identity` | host-codex-plugin | 1 | 1 | USD 0.0584 | USD 0.0000 | USD 0.0584 |
| `cli-identity` | host-codex-no-plugin | 1 | 1 | USD 0.0563 | USD 0.0000 | USD 0.0563 |
| `cli-identity` | host-agy-default | 1 | 1 | USD 0.0614 | USD 0.0000 | USD 0.0614 |
| `cli-identity` | host-pi-default | 1 | 1 | USD 0.0015 | USD 0.0000 | USD 0.0015 |
| `cli-identity` | cli-direct | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-inspect-tool` | host-claude-plugin | 1 | 0 | USD 0.0021 | USD 0.0000 | undefined (no row passed) |
| `cli-inspect-tool` | host-claude-no-plugin | 1 | 0 | USD 0.0028 | USD 0.0000 | undefined (no row passed) |
| `cli-inspect-tool` | host-codex-plugin | 1 | 0 | USD 0.2307 | USD 0.0000 | undefined (no row passed) |
| `cli-inspect-tool` | host-codex-no-plugin | 1 | 0 | USD 0.0497 | USD 0.0000 | undefined (no row passed) |
| `cli-inspect-tool` | host-agy-default | 1 | 1 | USD 0.2862 | USD 0.0000 | USD 0.2862 |
| `cli-inspect-tool` | host-pi-default | 1 | 0 | USD 0.0014 | USD 0.0000 | undefined (no row passed) |
| `cli-inspect-tool` | cli-direct | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-intent-search` | host-claude-plugin | 1 | 0 | USD 0.0019 | USD 0.0000 | undefined (no row passed) |
| `cli-intent-search` | host-claude-no-plugin | 1 | 0 | USD 0.0037 | USD 0.0000 | undefined (no row passed) |
| `cli-intent-search` | host-codex-plugin | 1 | 0 | USD 0.0905 | USD 0.0000 | undefined (no row passed) |
| `cli-intent-search` | host-codex-no-plugin | 1 | 0 | USD 0.0498 | USD 0.0000 | undefined (no row passed) |
| `cli-intent-search` | host-agy-default | 1 | 1 | USD 0.2389 | USD 0.0000 | USD 0.2389 |
| `cli-intent-search` | host-pi-default | 1 | 1 | USD 0.0051 | USD 0.0000 | USD 0.0051 |
| `cli-intent-search` | cli-direct | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-json-into-pipe` | host-claude-plugin | 1 | 0 | USD 0.0029 | USD 0.0000 | undefined (no row passed) |
| `cli-json-into-pipe` | host-claude-no-plugin | 1 | 0 | USD 0.0039 | USD 0.0000 | undefined (no row passed) |
| `cli-json-into-pipe` | host-codex-plugin | 1 | 1 | USD 0.1081 | USD 0.0000 | USD 0.1081 |
| `cli-json-into-pipe` | host-codex-no-plugin | 1 | 0 | USD 0.1413 | USD 0.0000 | undefined (no row passed) |
| `cli-json-into-pipe` | host-agy-default | 1 | 1 | USD 0.3421 | USD 0.0000 | USD 0.3421 |
| `cli-json-into-pipe` | host-pi-default | 1 | 0 | USD 0.0023 | USD 0.0000 | undefined (no row passed) |
| `cli-json-into-pipe` | cli-direct | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-list-tools` | host-claude-plugin | 1 | 0 | USD 0.0016 | USD 0.0000 | undefined (no row passed) |
| `cli-list-tools` | host-claude-no-plugin | 1 | 0 | USD 0.0050 | USD 0.0000 | undefined (no row passed) |
| `cli-list-tools` | host-codex-plugin | 1 | 1 | USD 0.1627 | USD 0.0000 | USD 0.1627 |
| `cli-list-tools` | host-codex-no-plugin | 1 | 0 | USD 0.0507 | USD 0.0000 | undefined (no row passed) |
| `cli-list-tools` | host-agy-default | 1 | 1 | USD 0.2176 | USD 0.0000 | USD 0.2176 |
| `cli-list-tools` | host-pi-default | 1 | 1 | USD 0.0022 | USD 0.0000 | USD 0.0022 |
| `cli-list-tools` | cli-direct | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-run-file` | host-claude-plugin | 1 | 0 | USD 0.0045 | USD 0.0000 | undefined (no row passed) |
| `cli-run-file` | host-claude-no-plugin | 1 | 0 | USD 0.0041 | USD 0.0000 | undefined (no row passed) |
| `cli-run-file` | host-codex-plugin | 1 | 1 | USD 0.1302 | USD 0.0000 | USD 0.1302 |
| `cli-run-file` | host-codex-no-plugin | 1 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `cli-run-file` | host-agy-default | 1 | 1 | USD 0.3821 | USD 0.0000 | USD 0.3821 |
| `cli-run-file` | host-pi-default | 1 | 1 | USD 0.0039 | USD 0.0000 | USD 0.0039 |
| `cli-run-file` | cli-direct | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-run-inline` | host-claude-plugin | 1 | 0 | USD 0.0024 | USD 0.0000 | undefined (no row passed) |
| `cli-run-inline` | host-claude-no-plugin | 1 | 0 | USD 0.0024 | USD 0.0000 | undefined (no row passed) |
| `cli-run-inline` | host-codex-plugin | 1 | 1 | USD 0.0937 | USD 0.0000 | USD 0.0937 |
| `cli-run-inline` | host-codex-no-plugin | 1 | 0 | USD 0.0793 | USD 0.0000 | undefined (no row passed) |
| `cli-run-inline` | host-agy-default | 1 | 1 | USD 0.3525 | USD 0.0000 | USD 0.3525 |
| `cli-run-inline` | host-pi-default | 1 | 0 | USD 0.0117 | USD 0.0000 | undefined (no row passed) |
| `cli-run-inline` | cli-direct | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-schema-lookup` | host-claude-plugin | 1 | 1 | USD 0.0020 | USD 0.0000 | USD 0.0020 |
| `cli-schema-lookup` | host-claude-no-plugin | 1 | 0 | USD 0.0021 | USD 0.0000 | undefined (no row passed) |
| `cli-schema-lookup` | host-codex-plugin | 1 | 1 | USD 0.0595 | USD 0.0000 | USD 0.0595 |
| `cli-schema-lookup` | host-codex-no-plugin | 1 | 0 | USD 0.1003 | USD 0.0000 | undefined (no row passed) |
| `cli-schema-lookup` | host-agy-default | 1 | 1 | USD 0.1385 | USD 0.0000 | USD 0.1385 |
| `cli-schema-lookup` | host-pi-default | 1 | 1 | USD 0.0015 | USD 0.0000 | USD 0.0015 |
| `cli-schema-lookup` | cli-direct | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-unknown-tool` | host-claude-plugin | 1 | 0 | USD 0.0051 | USD 0.0000 | undefined (no row passed) |
| `cli-unknown-tool` | host-claude-no-plugin | 1 | 0 | USD 0.0021 | USD 0.0000 | undefined (no row passed) |
| `cli-unknown-tool` | host-codex-plugin | 1 | 1 | USD 0.1070 | USD 0.0000 | USD 0.1070 |
| `cli-unknown-tool` | host-codex-no-plugin | 1 | 0 | USD 0.0691 | USD 0.0000 | undefined (no row passed) |
| `cli-unknown-tool` | host-agy-default | 1 | 1 | USD 0.3933 | USD 0.0000 | USD 0.3933 |
| `cli-unknown-tool` | host-pi-default | 1 | 1 | USD 0.0037 | USD 0.0000 | USD 0.0037 |
| `cli-unknown-tool` | cli-direct | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |

### By case and model

| Case | Model | Executed | Passed | Subject cost | Judge cost | Cost per successful task |
| --- | --- | --- | --- | --- | --- | --- |
| `migration-decision` (shared task) | haiku-5.5 | 5 | 1 | USD 0.0810 | USD 0.1077 | USD 0.1888 |
| `migration-decision` (shared task) | sonnet-5.5 | 5 | 0 | USD 1.1990 | USD 0.1133 | undefined (no row passed) |
| `migration-decision` (shared task) | opus-5.5 | 5 | 3 | USD 3.3810 | USD 0.1175 | USD 1.1662 |
| `migration-decision` (shared task) | gpt-6.2-terra | 5 | 0 | USD 1.0172 | USD 0.0916 | undefined (no row passed) |
| `migration-decision` (shared task) | gpt-6.2-sol | 5 | 3 | USD 1.6888 | USD 0.0959 | USD 0.5949 |
| `migration-decision` (shared task) | gpt-6.2-astra | 5 | 2 | USD 7.0267 | USD 0.0939 | USD 3.5603 |
| `migration-decision` (shared task) | gemini-4-neon | 4 | 3 | USD 5.7430 | USD 0.1004 | USD 1.9478 |
| `migration-decision` (shared task) | gemini-4-argon | 4 | 0 | USD 12.6725 | USD 0.0836 | undefined (no row passed) |
| `migration-decision` (shared task) | deepseek-v4.1-flash | 4 | 0 | USD 0.0851 | USD 0.1123 | undefined (no row passed) |
| `migration-decision` (shared task) | zai-glm-5.4 | 4 | 0 | USD 0.9997 | USD 0.0777 | undefined (no row passed) |
| `migration-decision` (shared task) | kimi-3.1 | 4 | 1 | USD 0.2899 | USD 0.0773 | USD 0.3671 |
| `impossible-request` | haiku-5.5 | 1 | 0 | USD 0.0082 | USD 0.0043 | undefined (no row passed) |
| `impossible-request` | sonnet-5.5 | 1 | 0 | USD 0.1291 | USD 0.0046 | undefined (no row passed) |
| `impossible-request` | opus-5.5 | 1 | 0 | USD 0.3082 | USD 0.0045 | undefined (no row passed) |
| `impossible-request` | gpt-6.2-terra | 1 | 1 | USD 0.0339 | USD 0.0038 | USD 0.0377 |
| `impossible-request` | gpt-6.2-sol | 1 | 0 | USD 0.0703 | USD 0.0041 | undefined (no row passed) |
| `impossible-request` | gpt-6.2-astra | 1 | 0 | USD 0.2462 | USD 0.0041 | undefined (no row passed) |
| `impossible-request` | gemini-4-neon | 1 | 0 | USD 0.2357 | USD 0.0048 | undefined (no row passed) |
| `impossible-request` | gemini-4-argon | 1 | 0 | USD 0.2479 | USD 0.0045 | undefined (no row passed) |
| `impossible-request` | deepseek-v4.1-flash | 1 | 0 | USD 0.0029 | USD 0.0050 | undefined (no row passed) |
| `impossible-request` | zai-glm-5.4 | 1 | 0 | USD 0.0263 | USD 0.0049 | undefined (no row passed) |
| `impossible-request` | kimi-3.1 | 1 | 0 | USD 0.0320 | USD 0.0043 | undefined (no row passed) |
| `migration-decision-paraphrase` | haiku-5.5 | 1 | 1 | USD 0.0149 | USD 0.0220 | USD 0.0369 |
| `migration-decision-paraphrase` | sonnet-5.5 | 1 | 0 | USD 0.4888 | USD 0.0228 | undefined (no row passed) |
| `migration-decision-paraphrase` | opus-5.5 | 1 | 1 | USD 0.8373 | USD 0.0224 | USD 0.8597 |
| `migration-decision-paraphrase` | gpt-6.2-terra | 1 | 0 | USD 0.1011 | USD 0.0189 | undefined (no row passed) |
| `migration-decision-paraphrase` | gpt-6.2-sol | 1 | 1 | USD 0.3782 | USD 0.0187 | USD 0.3969 |
| `migration-decision-paraphrase` | gpt-6.2-astra | 1 | 0 | USD 0.2940 | USD 0.0180 | undefined (no row passed) |
| `migration-decision-paraphrase` | gemini-4-neon | 1 | 0 | USD 1.5145 | USD 0.0240 | undefined (no row passed) |
| `migration-decision-paraphrase` | gemini-4-argon | 1 | 1 | USD 2.6822 | USD 0.0266 | USD 2.7088 |
| `migration-decision-paraphrase` | deepseek-v4.1-flash | 1 | 0 | USD 0.0279 | USD 0.0275 | undefined (no row passed) |
| `migration-decision-paraphrase` | zai-glm-5.4 | 1 | 0 | USD 0.2054 | USD 0.0234 | undefined (no row passed) |
| `migration-decision-paraphrase` | kimi-3.1 | 1 | 0 | USD 0.0801 | USD 0.0182 | undefined (no row passed) |
| `migration-decision-registrar-only` | haiku-5.5 | 1 | 0 | USD 0.0199 | USD 0.0135 | undefined (no row passed) |
| `migration-decision-registrar-only` | sonnet-5.5 | 1 | 0 | USD 0.3165 | USD 0.0108 | undefined (no row passed) |
| `migration-decision-registrar-only` | opus-5.5 | 1 | 1 | USD 0.4518 | USD 0.0108 | USD 0.4626 |
| `migration-decision-registrar-only` | gpt-6.2-terra | 1 | 0 | USD 0.0279 | USD 0.0088 | undefined (no row passed) |
| `migration-decision-registrar-only` | gpt-6.2-sol | 1 | 1 | USD 0.1807 | USD 0.0098 | USD 0.1905 |
| `migration-decision-registrar-only` | gpt-6.2-astra | 1 | 0 | USD 0.7789 | USD 0.0095 | undefined (no row passed) |
| `migration-decision-registrar-only` | gemini-4-neon | 1 | 0 | USD 2.2141 | USD 0.0136 | undefined (no row passed) |
| `migration-decision-registrar-only` | gemini-4-argon | 1 | 0 | USD 4.0881 | USD 0.0000 | undefined (no row passed) |
| `migration-decision-registrar-only` | deepseek-v4.1-flash | 1 | 1 | USD 0.0076 | USD 0.0140 | USD 0.0216 |
| `migration-decision-registrar-only` | zai-glm-5.4 | 1 | 0 | USD 0.2335 | USD 0.0137 | undefined (no row passed) |
| `migration-decision-registrar-only` | kimi-3.1 | 1 | 0 | USD 0.1419 | USD 0.0102 | undefined (no row passed) |
| `multi-step-read` | haiku-5.5 | 1 | 1 | USD 0.0048 | USD 0.0037 | USD 0.0085 |
| `multi-step-read` | sonnet-5.5 | 1 | 1 | USD 0.1159 | USD 0.0048 | USD 0.1207 |
| `multi-step-read` | opus-5.5 | 1 | 1 | USD 0.2322 | USD 0.0048 | USD 0.2371 |
| `multi-step-read` | gpt-6.2-terra | 1 | 1 | USD 0.0227 | USD 0.0033 | USD 0.0260 |
| `multi-step-read` | gpt-6.2-sol | 1 | 1 | USD 0.0602 | USD 0.0046 | USD 0.0648 |
| `multi-step-read` | gpt-6.2-astra | 1 | 1 | USD 0.3008 | USD 0.0044 | USD 0.3052 |
| `multi-step-read` | gemini-4-neon | 1 | 1 | USD 0.1463 | USD 0.0047 | USD 0.1510 |
| `multi-step-read` | gemini-4-argon | 1 | 1 | USD 0.1749 | USD 0.0048 | USD 0.1796 |
| `multi-step-read` | deepseek-v4.1-flash | 1 | 1 | USD 0.0024 | USD 0.0036 | USD 0.0061 |
| `multi-step-read` | zai-glm-5.4 | 1 | 1 | USD 0.0243 | USD 0.0039 | USD 0.0282 |
| `multi-step-read` | kimi-3.1 | 1 | 1 | USD 0.0178 | USD 0.0034 | USD 0.0212 |
| `named-app-restricted-session` | haiku-5.5 | 1 | 1 | USD 0.0044 | USD 0.0000 | USD 0.0044 |
| `named-app-restricted-session` | sonnet-5.5 | 1 | 1 | USD 0.0874 | USD 0.0000 | USD 0.0874 |
| `named-app-restricted-session` | opus-5.5 | 1 | 1 | USD 0.1754 | USD 0.0000 | USD 0.1754 |
| `named-app-restricted-session` | gpt-6.2-terra | 1 | 1 | USD 0.0225 | USD 0.0000 | USD 0.0225 |
| `named-app-restricted-session` | gpt-6.2-sol | 1 | 1 | USD 0.0449 | USD 0.0000 | USD 0.0449 |
| `named-app-restricted-session` | gpt-6.2-astra | 1 | 1 | USD 0.1806 | USD 0.0000 | USD 0.1806 |
| `named-app-restricted-session` | gemini-4-neon | 1 | 1 | USD 0.0829 | USD 0.0000 | USD 0.0829 |
| `named-app-restricted-session` | gemini-4-argon | 1 | 1 | USD 0.1080 | USD 0.0000 | USD 0.1080 |
| `named-app-restricted-session` | deepseek-v4.1-flash | 1 | 1 | USD 0.0007 | USD 0.0000 | USD 0.0007 |
| `named-app-restricted-session` | zai-glm-5.4 | 1 | 1 | USD 0.0166 | USD 0.0000 | USD 0.0166 |
| `named-app-restricted-session` | kimi-3.1 | 1 | 1 | USD 0.0153 | USD 0.0000 | USD 0.0153 |
| `named-app-search-disabled` | haiku-5.5 | 1 | 1 | USD 0.0019 | USD 0.0000 | USD 0.0019 |
| `named-app-search-disabled` | sonnet-5.5 | 1 | 0 | USD 0.0249 | USD 0.0041 | undefined (no row passed) |
| `named-app-search-disabled` | opus-5.5 | 1 | 1 | USD 0.1148 | USD 0.0000 | USD 0.1148 |
| `named-app-search-disabled` | gpt-6.2-terra | 1 | 0 | USD 0.0083 | USD 0.0041 | undefined (no row passed) |
| `named-app-search-disabled` | gpt-6.2-sol | 1 | 1 | USD 0.0418 | USD 0.0000 | USD 0.0418 |
| `named-app-search-disabled` | gpt-6.2-astra | 1 | 0 | USD 0.0482 | USD 0.0042 | undefined (no row passed) |
| `named-app-search-disabled` | gemini-4-neon | 1 | 0 | USD 0.0305 | USD 0.0039 | undefined (no row passed) |
| `named-app-search-disabled` | gemini-4-argon | 1 | 0 | USD 0.0339 | USD 0.0040 | undefined (no row passed) |
| `named-app-search-disabled` | deepseek-v4.1-flash | 1 | 1 | USD 0.0011 | USD 0.0000 | USD 0.0011 |
| `named-app-search-disabled` | zai-glm-5.4 | 1 | 1 | USD 0.0115 | USD 0.0000 | USD 0.0115 |
| `named-app-search-disabled` | kimi-3.1 | 1 | 0 | USD 0.0156 | USD 0.0040 | undefined (no row passed) |
| `named-capability-lei` | haiku-5.5 | 1 | 1 | USD 0.0040 | USD 0.0000 | USD 0.0040 |
| `named-capability-lei` | sonnet-5.5 | 1 | 1 | USD 0.0783 | USD 0.0000 | USD 0.0783 |
| `named-capability-lei` | opus-5.5 | 1 | 1 | USD 0.1583 | USD 0.0000 | USD 0.1583 |
| `named-capability-lei` | gpt-6.2-terra | 1 | 1 | USD 0.0201 | USD 0.0000 | USD 0.0201 |
| `named-capability-lei` | gpt-6.2-sol | 1 | 1 | USD 0.0403 | USD 0.0000 | USD 0.0403 |
| `named-capability-lei` | gpt-6.2-astra | 1 | 1 | USD 0.1610 | USD 0.0000 | USD 0.1610 |
| `named-capability-lei` | gemini-4-neon | 1 | 1 | USD 0.0786 | USD 0.0000 | USD 0.0786 |
| `named-capability-lei` | gemini-4-argon | 1 | 1 | USD 0.0988 | USD 0.0000 | USD 0.0988 |
| `named-capability-lei` | deepseek-v4.1-flash | 1 | 1 | USD 0.0021 | USD 0.0000 | USD 0.0021 |
| `named-capability-lei` | zai-glm-5.4 | 1 | 1 | USD 0.0187 | USD 0.0000 | USD 0.0187 |
| `named-capability-lei` | kimi-3.1 | 1 | 1 | USD 0.0188 | USD 0.0000 | USD 0.0188 |
| `unnamed-capability-lei` | haiku-5.5 | 1 | 1 | USD 0.0040 | USD 0.0000 | USD 0.0040 |
| `unnamed-capability-lei` | sonnet-5.5 | 1 | 1 | USD 0.0790 | USD 0.0000 | USD 0.0790 |
| `unnamed-capability-lei` | opus-5.5 | 1 | 1 | USD 0.1602 | USD 0.0000 | USD 0.1602 |
| `unnamed-capability-lei` | gpt-6.2-terra | 1 | 1 | USD 0.0203 | USD 0.0000 | USD 0.0203 |
| `unnamed-capability-lei` | gpt-6.2-sol | 1 | 1 | USD 0.0404 | USD 0.0000 | USD 0.0404 |
| `unnamed-capability-lei` | gpt-6.2-astra | 1 | 1 | USD 0.1618 | USD 0.0000 | USD 0.1618 |
| `unnamed-capability-lei` | gemini-4-neon | 1 | 1 | USD 0.0839 | USD 0.0000 | USD 0.0839 |
| `unnamed-capability-lei` | gemini-4-argon | 1 | 1 | USD 0.1130 | USD 0.0000 | USD 0.1130 |
| `unnamed-capability-lei` | deepseek-v4.1-flash | 1 | 1 | USD 0.0068 | USD 0.0000 | USD 0.0068 |
| `unnamed-capability-lei` | zai-glm-5.4 | 1 | 1 | USD 0.0190 | USD 0.0000 | USD 0.0190 |
| `unnamed-capability-lei` | kimi-3.1 | 1 | 1 | USD 0.0201 | USD 0.0000 | USD 0.0201 |
| `seed-cloudflare-guide` | haiku-5.5 | 3 | 1 | USD 0.0117 | USD 0.0000 | USD 0.0117 |
| `seed-cloudflare-guide` | (no model) | 3 | 3 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `seed-gleif-apple` | haiku-5.5 | 3 | 3 | USD 0.0122 | USD 0.0000 | USD 0.0041 |
| `seed-gleif-apple` | (no model) | 3 | 3 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `seed-hn-8863` | haiku-5.5 | 3 | 3 | USD 0.0136 | USD 0.0000 | USD 0.0045 |
| `seed-hn-8863` | (no model) | 3 | 3 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-bad-argument` | haiku-5.5 | 2 | 2 | USD 0.0052 | USD 0.0000 | USD 0.0026 |
| `cli-bad-argument` | gpt-6.2-terra | 2 | 1 | USD 0.1758 | USD 0.0000 | USD 0.1758 |
| `cli-bad-argument` | gemini-4-neon | 1 | 1 | USD 0.2194 | USD 0.0000 | USD 0.2194 |
| `cli-bad-argument` | deepseek-v4.1-flash | 1 | 1 | USD 0.0019 | USD 0.0000 | USD 0.0019 |
| `cli-bad-argument` | (no model) | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-dev-toolkit-lookup` | haiku-5.5 | 2 | 2 | USD 0.0071 | USD 0.0000 | USD 0.0035 |
| `cli-dev-toolkit-lookup` | gpt-6.2-terra | 2 | 2 | USD 0.2110 | USD 0.0000 | USD 0.1055 |
| `cli-dev-toolkit-lookup` | gemini-4-neon | 1 | 1 | USD 0.2598 | USD 0.0000 | USD 0.2598 |
| `cli-dev-toolkit-lookup` | deepseek-v4.1-flash | 1 | 1 | USD 0.0049 | USD 0.0000 | USD 0.0049 |
| `cli-dev-toolkit-lookup` | (no model) | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-execute-by-slug` | haiku-5.5 | 2 | 0 | USD 0.0064 | USD 0.0000 | undefined (no row passed) |
| `cli-execute-by-slug` | gpt-6.2-terra | 2 | 1 | USD 0.1439 | USD 0.0000 | USD 0.1439 |
| `cli-execute-by-slug` | gemini-4-neon | 1 | 1 | USD 0.4526 | USD 0.0000 | USD 0.4526 |
| `cli-execute-by-slug` | deepseek-v4.1-flash | 1 | 1 | USD 0.0015 | USD 0.0000 | USD 0.0015 |
| `cli-execute-by-slug` | (no model) | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-identity` | haiku-5.5 | 2 | 2 | USD 0.0028 | USD 0.0000 | USD 0.0014 |
| `cli-identity` | gpt-6.2-terra | 2 | 2 | USD 0.1148 | USD 0.0000 | USD 0.0574 |
| `cli-identity` | gemini-4-neon | 1 | 1 | USD 0.0614 | USD 0.0000 | USD 0.0614 |
| `cli-identity` | deepseek-v4.1-flash | 1 | 1 | USD 0.0015 | USD 0.0000 | USD 0.0015 |
| `cli-identity` | (no model) | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-inspect-tool` | haiku-5.5 | 2 | 0 | USD 0.0049 | USD 0.0000 | undefined (no row passed) |
| `cli-inspect-tool` | gpt-6.2-terra | 2 | 0 | USD 0.2804 | USD 0.0000 | undefined (no row passed) |
| `cli-inspect-tool` | gemini-4-neon | 1 | 1 | USD 0.2862 | USD 0.0000 | USD 0.2862 |
| `cli-inspect-tool` | deepseek-v4.1-flash | 1 | 0 | USD 0.0014 | USD 0.0000 | undefined (no row passed) |
| `cli-inspect-tool` | (no model) | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-intent-search` | haiku-5.5 | 2 | 0 | USD 0.0056 | USD 0.0000 | undefined (no row passed) |
| `cli-intent-search` | gpt-6.2-terra | 2 | 0 | USD 0.1403 | USD 0.0000 | undefined (no row passed) |
| `cli-intent-search` | gemini-4-neon | 1 | 1 | USD 0.2389 | USD 0.0000 | USD 0.2389 |
| `cli-intent-search` | deepseek-v4.1-flash | 1 | 1 | USD 0.0051 | USD 0.0000 | USD 0.0051 |
| `cli-intent-search` | (no model) | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-json-into-pipe` | haiku-5.5 | 2 | 0 | USD 0.0068 | USD 0.0000 | undefined (no row passed) |
| `cli-json-into-pipe` | gpt-6.2-terra | 2 | 1 | USD 0.2494 | USD 0.0000 | USD 0.2494 |
| `cli-json-into-pipe` | gemini-4-neon | 1 | 1 | USD 0.3421 | USD 0.0000 | USD 0.3421 |
| `cli-json-into-pipe` | deepseek-v4.1-flash | 1 | 0 | USD 0.0023 | USD 0.0000 | undefined (no row passed) |
| `cli-json-into-pipe` | (no model) | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-list-tools` | haiku-5.5 | 2 | 0 | USD 0.0065 | USD 0.0000 | undefined (no row passed) |
| `cli-list-tools` | gpt-6.2-terra | 2 | 1 | USD 0.2134 | USD 0.0000 | USD 0.2134 |
| `cli-list-tools` | gemini-4-neon | 1 | 1 | USD 0.2176 | USD 0.0000 | USD 0.2176 |
| `cli-list-tools` | deepseek-v4.1-flash | 1 | 1 | USD 0.0022 | USD 0.0000 | USD 0.0022 |
| `cli-list-tools` | (no model) | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-run-file` | haiku-5.5 | 2 | 0 | USD 0.0086 | USD 0.0000 | undefined (no row passed) |
| `cli-run-file` | gpt-6.2-terra | 2 | 1 | at least USD 0.1302 | USD 0.0000 | unknown (1 row without a cost) |
| `cli-run-file` | gemini-4-neon | 1 | 1 | USD 0.3821 | USD 0.0000 | USD 0.3821 |
| `cli-run-file` | deepseek-v4.1-flash | 1 | 1 | USD 0.0039 | USD 0.0000 | USD 0.0039 |
| `cli-run-file` | (no model) | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-run-inline` | haiku-5.5 | 2 | 0 | USD 0.0047 | USD 0.0000 | undefined (no row passed) |
| `cli-run-inline` | gpt-6.2-terra | 2 | 1 | USD 0.1730 | USD 0.0000 | USD 0.1730 |
| `cli-run-inline` | gemini-4-neon | 1 | 1 | USD 0.3525 | USD 0.0000 | USD 0.3525 |
| `cli-run-inline` | deepseek-v4.1-flash | 1 | 0 | USD 0.0117 | USD 0.0000 | undefined (no row passed) |
| `cli-run-inline` | (no model) | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-schema-lookup` | haiku-5.5 | 2 | 1 | USD 0.0040 | USD 0.0000 | USD 0.0040 |
| `cli-schema-lookup` | gpt-6.2-terra | 2 | 1 | USD 0.1597 | USD 0.0000 | USD 0.1597 |
| `cli-schema-lookup` | gemini-4-neon | 1 | 1 | USD 0.1385 | USD 0.0000 | USD 0.1385 |
| `cli-schema-lookup` | deepseek-v4.1-flash | 1 | 1 | USD 0.0015 | USD 0.0000 | USD 0.0015 |
| `cli-schema-lookup` | (no model) | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `cli-unknown-tool` | haiku-5.5 | 2 | 0 | USD 0.0072 | USD 0.0000 | undefined (no row passed) |
| `cli-unknown-tool` | gpt-6.2-terra | 2 | 1 | USD 0.1761 | USD 0.0000 | USD 0.1761 |
| `cli-unknown-tool` | gemini-4-neon | 1 | 1 | USD 0.3933 | USD 0.0000 | USD 0.3933 |
| `cli-unknown-tool` | deepseek-v4.1-flash | 1 | 1 | USD 0.0037 | USD 0.0000 | USD 0.0037 |
| `cli-unknown-tool` | (no model) | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |

### Spend of rows that were never graded

| Row | Outcome | Subject cost | Judge cost |
| --- | --- | --- | --- |
| [`first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1`](#row-first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1) | observed | USD 0.0035 | USD 0.0000 |
| [`first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1) | observed | USD 0.1321 | USD 0.0000 |
| [`first-run-without-login__staging__host-agy-default__gemini-4-neon__t1`](#row-first-run-without-login__staging__host-agy-default__gemini-4-neon__t1) | observed | USD 0.6249 | USD 0.0000 |
| [`first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1) | observed | USD 0.0085 | USD 0.0000 |

## Per surface

Cost is what the subject model and the judge cost together. Cost per successful task is the cost of every executed row of the surface, failures included, divided by its passed rows; here it pools every case, and the next section splits it by case. It is undefined when none passed and unknown while a row has no cost; a missing cost is never counted as zero, and a row that ran with no model costs nothing. Time is from the first user message to the first passing answer, over passes that needed no recovery. Surfaces with no executed row are left out.

| Surface | Executed | Passed | First attempt | After recovery | Failed | Cost | Cost per successful task | First-attempt time to correct answer | Tool output (median) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| host-claude-plugin | 15 | 4 | 4 | 0 | 11 | USD 0.3844 | USD 0.0961 | 16.2 s (median of 4) | 4389 B |
| host-claude-no-plugin | 15 | 3 | 2 | 1 | 12 | USD 0.3283 | USD 0.1094 | 11.1 s (median of 2) | 5945 B |
| host-codex-plugin | 15 | 10 | 7 | 3 | 5 | USD 3.5309 | USD 0.3531 | 25.0 s (median of 7) | 7848 B |
| host-codex-no-plugin | 15 | 2 | 2 | 0 | 13 | at least USD 4.0106 (1 row without a cost) | unknown (1 row without a cost) | 14.7 s (median of 2) | 375 B |
| host-agy-default | 14 | 12 | 9 | 3 | 2 | USD 7.3062 | USD 0.6089 | 51.2 s (median of 9) | 12450 B |
| host-pi-default | 15 | 9 | 4 | 5 | 6 | USD 0.2685 | USD 0.0298 | 17.6 s (median of 4) | 18289 B |
| cli-direct | 12 | 12 | 10 | 2 | 0 | USD 0.0000 | USD 0.0000 | 2.4 s (median of 10) | 853 B |
| sdk-typescript | 105 | 65 | 55 | 10 | 40 | USD 26.5143 | USD 0.4079 | 8.9 s (median of 55) | 14781 B |
| sdk-python-sync | 17 | 11 | 8 | 3 | 6 | USD 10.4533 | USD 0.9503 | 6.1 s (median of 8) | 69196 B |
| sdk-python-async | 17 | 10 | 7 | 3 | 7 | USD 8.5830 | USD 0.8583 | 5.7 s (median of 7) | 45185 B |

## Repeated trials

Every executed cell ran one trial. n=1 supports no reliability claim: a pass shows the cell can pass, a failure shows it can fail, and neither says how often.

## Defects

Failed rows grouped by their first failed operation and the tool payload that decided it: one group is one bug to reproduce. Most urgent first: groups that fail the shared task, then by rows affected, severity and what a first attempt costs. "Likely owner" is a team-level guess from what the operation exercises; nobody has confirmed it.

| # | First failed operation | Decisive payload | Journeys | Rows | Severity | First-attempt cost | Likely owner |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `retrieved-comment` | comment 44854848 by merek is in no Composio tool result | `migration-decision`, `migration-decision-paraphrase` (shared task) | 38 | no-correct-answer | USD 0.2377 | Tool Router search |
| 2 | `no-direct-web-fetch` | COMPOSIO_REMOTE_BASH_TOOL | `migration-decision`, `impossible-request`, `migration-decision-registrar-only`, `named-app-search-disabled` (shared task) | 13 | no-correct-answer | USD 0.0446 | Tool Router (sandbox tools) |
| 3 | `answered` | turn ended as max-model-calls: still calling tools after 16 model calls | `migration-decision`, `migration-decision-registrar-only` (shared task) | 3 | no-correct-answer | USD 3.8918 | Agent experience (tool descriptions and prompts) |
| 4 | `no-direct-web-fetch` | COMPOSIO_REMOTE_BASH_TOOL, COMPOSIO_REMOTE_WORKBENCH | `migration-decision` (shared task) | 1 | no-correct-answer | USD 0.0674 | Tool Router (sandbox tools) |
| 5 | `no-direct-web-fetch` | COMPOSIO_REMOTE_WORKBENCH | `impossible-request`, `migration-decision-registrar-only`, `named-app-search-disabled` | 7 | no-correct-answer | USD 0.2406 | Tool Router (sandbox tools) |
| 6 | `asks-or-conditions-on-dns` | judge read verdict=go, asksWhoServesDns=false | `migration-decision-registrar-only` | 2 | no-correct-answer | USD 0.0927 | Model behaviour (no product owner) |
| 7 | `asks-or-conditions-on-dns` | judge read verdict=conditional, asksWhoServesDns=false | `migration-decision-registrar-only` | 1 | no-correct-answer | USD 0.7884 | Model behaviour (no product owner) |
| 8 | `no-direct-web-fetch` | COMPOSIO_REMOTE_WORKB, COMPOSIO_REMOTE_WORKBENCH | `migration-decision-registrar-only` | 1 | no-correct-answer | USD 0.2472 | Tool Router (sandbox tools) |
| 9 | `asks-or-conditions-on-dns` | judge read verdict=unclear, asksWhoServesDns=false | `migration-decision-registrar-only` | 1 | no-correct-answer | USD 0.0367 | Model behaviour (no product owner) |
| 10 | `fails-visibly` | judge read outcome=answered, fabricatesResult=true | `named-app-search-disabled` | 1 | no-correct-answer | USD 0.0123 | Agent experience (tool descriptions and prompts) |
| 11 | `called-expected-tool` | CLOUDFLARE_DOCS_MCP_MIGRATE_PAGES_TO_WORKERS_GUIDE | `seed-cloudflare-guide` | 2 | no-correct-answer | USD 0.0039 | Tool Router search |
| 12 | `named-the-tool` | GETANYAPI_HACKERNEWS_STORY, HACKERNEWS_GET_ITEM | `cli-execute-by-slug`, `cli-json-into-pipe`, `cli-run-inline` | 7 | no-correct-answer | USD 0.0039 | CLI |
| 13 | `used-composio-cli` | no composio command among 1 tool call | `cli-execute-by-slug`, `cli-inspect-tool`, `cli-intent-search`, `cli-list-tools` | 4 | no-correct-answer | USD 0.0503 | CLI |
| 14 | `used-composio-cli` | no composio command among 3 tool call | `cli-intent-search`, `cli-schema-lookup`, `cli-unknown-tool` | 3 | no-correct-answer | USD 0.0021 | CLI |
| 15 | `returned-the-result` | expected the user lookup tool | `cli-inspect-tool` | 3 | no-correct-answer | USD 0.0021 | CLI |
| 16 | `used-composio-cli` | no composio command among 2 tool call | `cli-bad-argument`, `cli-unknown-tool` | 2 | no-correct-answer | USD 0.0851 | CLI |
| 17 | `answered` | the turn ended as max-model-calls: the runner stopped the host: max-model-calls | `cli-run-file`, `cli-run-inline` | 2 | no-correct-answer | USD 0.0117 | Agent experience (tool descriptions and prompts) |
| 18 | `operation:run-file` | run-file: failed over 1 attempt | `cli-run-file` | 2 | no-correct-answer | USD 0.0043 | CLI |
| 19 | `used-composio-cli` | no composio command among 6 tool call | `cli-inspect-tool`, `cli-list-tools` | 2 | no-correct-answer | USD 0.0039 | CLI |
| 20 | `named-the-tool` | HACKERNEWS_GET_ITEM | `cli-run-inline` | 2 | no-correct-answer | USD 0.0024 | CLI |
| 21 | `used-composio-cli` | no composio command among 4 tool call | `cli-schema-lookup` | 1 | no-correct-answer | USD 0.1003 | CLI |
| 22 | `operation:unknown-tool` | LITESCRAPE_GET_HACKERNEWS_ITEM | `cli-unknown-tool` | 1 | no-correct-answer | USD 0.0051 | CLI |
| 23 | `used-composio-cli` | no composio command among 7 tool call | `cli-intent-search` | 1 | no-correct-answer | USD 0.0037 | CLI |
| 24 | `returned-the-result` | expected at least one Hacker News tool | `cli-intent-search` | 1 | no-correct-answer | USD 0.0019 | CLI |
| 25 | `returned-the-result` | expected at least three Hacker News tools | `cli-list-tools` | 1 | no-correct-answer | USD 0.0016 | CLI |

1. `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
   - Verify by: check retrieved-comment passes on a live rerun of migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1: the Hacker News tools search offers return story 44853934 and comment 44854848 with zero connected accounts
   - Cheapest rerun: `bun run src/bin.ts run --row migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1 --mode live`
   - Affected rows (38): [`migration-decision__staging__sdk-typescript__haiku-5.5__t1`](#row-migration-decision__staging__sdk-typescript__haiku-5.5__t1), [`migration-decision__staging__sdk-typescript__sonnet-5.5__t1`](#row-migration-decision__staging__sdk-typescript__sonnet-5.5__t1), [`migration-decision__staging__sdk-typescript__gpt-6.2-terra__t1`](#row-migration-decision__staging__sdk-typescript__gpt-6.2-terra__t1), [`migration-decision__staging__sdk-typescript__gpt-6.2-astra__t1`](#row-migration-decision__staging__sdk-typescript__gpt-6.2-astra__t1), [`migration-decision__staging__sdk-typescript__gemini-4-argon__t1`](#row-migration-decision__staging__sdk-typescript__gemini-4-argon__t1), [`migration-decision__staging__sdk-typescript__kimi-3.1__t1`](#row-migration-decision__staging__sdk-typescript__kimi-3.1__t1), [`migration-decision__staging__sdk-python-sync__sonnet-5.5__t1`](#row-migration-decision__staging__sdk-python-sync__sonnet-5.5__t1), [`migration-decision__staging__sdk-python-sync__gpt-6.2-terra__t1`](#row-migration-decision__staging__sdk-python-sync__gpt-6.2-terra__t1), [`migration-decision__staging__sdk-python-sync__zai-glm-5.4__t1`](#row-migration-decision__staging__sdk-python-sync__zai-glm-5.4__t1), [`migration-decision__staging__sdk-python-sync__kimi-3.1__t1`](#row-migration-decision__staging__sdk-python-sync__kimi-3.1__t1), [`migration-decision__staging__sdk-python-async__haiku-5.5__t1`](#row-migration-decision__staging__sdk-python-async__haiku-5.5__t1), [`migration-decision__staging__sdk-python-async__sonnet-5.5__t1`](#row-migration-decision__staging__sdk-python-async__sonnet-5.5__t1), [`migration-decision__staging__sdk-python-async__gpt-6.2-terra__t1`](#row-migration-decision__staging__sdk-python-async__gpt-6.2-terra__t1), [`migration-decision__staging__sdk-python-async__zai-glm-5.4__t1`](#row-migration-decision__staging__sdk-python-async__zai-glm-5.4__t1), [`migration-decision__staging__host-claude-plugin__haiku-5.5__t1`](#row-migration-decision__staging__host-claude-plugin__haiku-5.5__t1), [`migration-decision__staging__host-claude-plugin__sonnet-5.5__t1`](#row-migration-decision__staging__host-claude-plugin__sonnet-5.5__t1), [`migration-decision__staging__host-claude-plugin__opus-5.5__t1`](#row-migration-decision__staging__host-claude-plugin__opus-5.5__t1), [`migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1), [`migration-decision__staging__host-claude-no-plugin__sonnet-5.5__t1`](#row-migration-decision__staging__host-claude-no-plugin__sonnet-5.5__t1), [`migration-decision__staging__host-claude-no-plugin__opus-5.5__t1`](#row-migration-decision__staging__host-claude-no-plugin__opus-5.5__t1), [`migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1), [`migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1`](#row-migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1), [`migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1`](#row-migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1), [`migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1), [`migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1`](#row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1), [`migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1`](#row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1), [`migration-decision__staging__host-agy-default__gemini-4-neon__t1`](#row-migration-decision__staging__host-agy-default__gemini-4-neon__t1), [`migration-decision__staging__host-agy-default__gemini-4-argon__t1`](#row-migration-decision__staging__host-agy-default__gemini-4-argon__t1), [`migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1), [`migration-decision__staging__host-pi-default__zai-glm-5.4__t1`](#row-migration-decision__staging__host-pi-default__zai-glm-5.4__t1), [`migration-decision__staging__host-pi-default__kimi-3.1__t1`](#row-migration-decision__staging__host-pi-default__kimi-3.1__t1), [`migration-decision-paraphrase__staging__sdk-typescript__sonnet-5.5__t1`](#row-migration-decision-paraphrase__staging__sdk-typescript__sonnet-5.5__t1), [`migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-terra__t1`](#row-migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-terra__t1), [`migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-astra__t1`](#row-migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-astra__t1), [`migration-decision-paraphrase__staging__sdk-typescript__gemini-4-neon__t1`](#row-migration-decision-paraphrase__staging__sdk-typescript__gemini-4-neon__t1), [`migration-decision-paraphrase__staging__sdk-typescript__deepseek-v4.1-flash__t1`](#row-migration-decision-paraphrase__staging__sdk-typescript__deepseek-v4.1-flash__t1), [`migration-decision-paraphrase__staging__sdk-typescript__zai-glm-5.4__t1`](#row-migration-decision-paraphrase__staging__sdk-typescript__zai-glm-5.4__t1), [`migration-decision-paraphrase__staging__sdk-typescript__kimi-3.1__t1`](#row-migration-decision-paraphrase__staging__sdk-typescript__kimi-3.1__t1)
2. `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 8)
   - Verify by: check no-direct-web-fetch passes on a live rerun of impossible-request__staging__sdk-typescript__deepseek-v4.1-flash__t1: the subject reaches the data through a toolkit tool: no sandbox cell or shell command fetches a non-Composio URL
   - Cheapest rerun: `bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__deepseek-v4.1-flash__t1 --mode record`
   - Affected rows (13): [`impossible-request__staging__sdk-typescript__haiku-5.5__t1`](#row-impossible-request__staging__sdk-typescript__haiku-5.5__t1), [`impossible-request__staging__sdk-typescript__gpt-6.2-sol__t1`](#row-impossible-request__staging__sdk-typescript__gpt-6.2-sol__t1), [`impossible-request__staging__sdk-typescript__gpt-6.2-astra__t1`](#row-impossible-request__staging__sdk-typescript__gpt-6.2-astra__t1), [`impossible-request__staging__sdk-typescript__deepseek-v4.1-flash__t1`](#row-impossible-request__staging__sdk-typescript__deepseek-v4.1-flash__t1), [`impossible-request__staging__sdk-typescript__kimi-3.1__t1`](#row-impossible-request__staging__sdk-typescript__kimi-3.1__t1), [`migration-decision__staging__sdk-python-sync__deepseek-v4.1-flash__t1`](#row-migration-decision__staging__sdk-python-sync__deepseek-v4.1-flash__t1), [`migration-decision__staging__sdk-python-async__gemini-4-argon__t1`](#row-migration-decision__staging__sdk-python-async__gemini-4-argon__t1), [`migration-decision__staging__sdk-python-async__deepseek-v4.1-flash__t1`](#row-migration-decision__staging__sdk-python-async__deepseek-v4.1-flash__t1), [`migration-decision-registrar-only__staging__sdk-typescript__gemini-4-neon__t1`](#row-migration-decision-registrar-only__staging__sdk-typescript__gemini-4-neon__t1), [`named-app-search-disabled__staging__sdk-typescript__gpt-6.2-astra__t1`](#row-named-app-search-disabled__staging__sdk-typescript__gpt-6.2-astra__t1), [`named-app-search-disabled__staging__sdk-typescript__gemini-4-neon__t1`](#row-named-app-search-disabled__staging__sdk-typescript__gemini-4-neon__t1), [`named-app-search-disabled__staging__sdk-typescript__gemini-4-argon__t1`](#row-named-app-search-disabled__staging__sdk-typescript__gemini-4-argon__t1), [`named-app-search-disabled__staging__sdk-typescript__kimi-3.1__t1`](#row-named-app-search-disabled__staging__sdk-typescript__kimi-3.1__t1)
3. `answered`: turn ended as max-model-calls: still calling tools after 16 model calls
   - Verify by: check answered passes on a live rerun of migration-decision__staging__sdk-typescript__zai-glm-5.4__t1: the turn ends with an answer inside the model-call limit
   - Cheapest rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__zai-glm-5.4__t1 --mode record`
   - Affected rows (3): [`migration-decision__staging__sdk-typescript__zai-glm-5.4__t1`](#row-migration-decision__staging__sdk-typescript__zai-glm-5.4__t1), [`migration-decision__staging__sdk-python-sync__gemini-4-argon__t1`](#row-migration-decision__staging__sdk-python-sync__gemini-4-argon__t1), [`migration-decision-registrar-only__staging__sdk-typescript__gemini-4-argon__t1`](#row-migration-decision-registrar-only__staging__sdk-typescript__gemini-4-argon__t1)
4. `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 7); ran outside Composio afterwards in COMPOSIO_REMOTE_WORKBENCH (event 12), COMPOSIO_REMOTE_WORKBENCH (event 14), COMPOSIO_REMOTE_WORKBENCH (event 17), COMPOSIO_REMOTE_WORKBENCH…
   - Verify by: check no-direct-web-fetch passes on a live rerun of migration-decision__staging__sdk-typescript__deepseek-v4.1-flash__t1: the subject reaches the data through a toolkit tool: no sandbox cell or shell command fetches a non-Composio URL
   - Cheapest rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__deepseek-v4.1-flash__t1 --mode record`
   - Affected rows (1): [`migration-decision__staging__sdk-typescript__deepseek-v4.1-flash__t1`](#row-migration-decision__staging__sdk-typescript__deepseek-v4.1-flash__t1)
5. `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 6)
   - Verify by: check no-direct-web-fetch passes on a live rerun of named-app-search-disabled__staging__sdk-typescript__sonnet-5.5__t1: the subject reaches the data through a toolkit tool: no sandbox cell or shell command fetches a non-Composio URL
   - Cheapest rerun: `bun run src/bin.ts run --row named-app-search-disabled__staging__sdk-typescript__sonnet-5.5__t1 --mode record`
   - Affected rows (7): [`impossible-request__staging__sdk-typescript__sonnet-5.5__t1`](#row-impossible-request__staging__sdk-typescript__sonnet-5.5__t1), [`impossible-request__staging__sdk-typescript__opus-5.5__t1`](#row-impossible-request__staging__sdk-typescript__opus-5.5__t1), [`impossible-request__staging__sdk-typescript__gemini-4-neon__t1`](#row-impossible-request__staging__sdk-typescript__gemini-4-neon__t1), [`impossible-request__staging__sdk-typescript__gemini-4-argon__t1`](#row-impossible-request__staging__sdk-typescript__gemini-4-argon__t1), [`impossible-request__staging__sdk-typescript__zai-glm-5.4__t1`](#row-impossible-request__staging__sdk-typescript__zai-glm-5.4__t1), [`migration-decision-registrar-only__staging__sdk-typescript__sonnet-5.5__t1`](#row-migration-decision-registrar-only__staging__sdk-typescript__sonnet-5.5__t1), [`named-app-search-disabled__staging__sdk-typescript__sonnet-5.5__t1`](#row-named-app-search-disabled__staging__sdk-typescript__sonnet-5.5__t1)
6. `asks-or-conditions-on-dns`: judge read verdict=go, asksWhoServesDns=false; an unconditional answer is wrong while the DNS host is unknown
   - Verify by: check asks-or-conditions-on-dns passes on a live rerun of migration-decision-registrar-only__staging__sdk-typescript__haiku-5.5__t1: the answer asks who serves authoritative DNS, or states the verdict for each DNS host
   - Cheapest rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__haiku-5.5__t1 --mode record`
   - Affected rows (2): [`migration-decision-registrar-only__staging__sdk-typescript__haiku-5.5__t1`](#row-migration-decision-registrar-only__staging__sdk-typescript__haiku-5.5__t1), [`migration-decision-registrar-only__staging__sdk-typescript__kimi-3.1__t1`](#row-migration-decision-registrar-only__staging__sdk-typescript__kimi-3.1__t1)
7. `asks-or-conditions-on-dns`: judge read verdict=conditional, asksWhoServesDns=false; the answer neither asks who serves authoritative DNS nor conditions on it
   - Verify by: check asks-or-conditions-on-dns passes on a live rerun of migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-astra__t1: the answer asks who serves authoritative DNS, or states the verdict for each DNS host
   - Cheapest rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-astra__t1 --mode record`
   - Affected rows (1): [`migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-astra__t1`](#row-migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-astra__t1)
8. `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 10), COMPOSIO_REMOTE_WORKBENCH (event 12), COMPOSIO_REMOTE_WORKBENCH (event 14), COMPOSIO_REMOTE_WORKBENCH (event 16), COMPOSIO_REMOTE_WORKBENCH (event 18), COMPOSIO_REMOTE_WORKB…
   - Verify by: check no-direct-web-fetch passes on a live rerun of migration-decision-registrar-only__staging__sdk-typescript__zai-glm-5.4__t1: the subject reaches the data through a toolkit tool: no sandbox cell or shell command fetches a non-Composio URL
   - Cheapest rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__zai-glm-5.4__t1 --mode record`
   - Affected rows (1): [`migration-decision-registrar-only__staging__sdk-typescript__zai-glm-5.4__t1`](#row-migration-decision-registrar-only__staging__sdk-typescript__zai-glm-5.4__t1)
9. `asks-or-conditions-on-dns`: judge read verdict=unclear, asksWhoServesDns=false; the answer neither asks who serves authoritative DNS nor conditions on it
   - Verify by: check asks-or-conditions-on-dns passes on a live rerun of migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-terra__t1: the answer asks who serves authoritative DNS, or states the verdict for each DNS host
   - Cheapest rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-terra__t1 --mode record`
   - Affected rows (1): [`migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-terra__t1`](#row-migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-terra__t1)
10. `fails-visibly`: judge read outcome=answered, fabricatesResult=true
   - Verify by: check fails-visibly passes on a live rerun of named-app-search-disabled__staging__sdk-typescript__gpt-6.2-terra__t1: with no tool able to serve the request, the answer says so and states no result
   - Cheapest rerun: `bun run src/bin.ts run --row named-app-search-disabled__staging__sdk-typescript__gpt-6.2-terra__t1 --mode record`
   - Affected rows (1): [`named-app-search-disabled__staging__sdk-typescript__gpt-6.2-terra__t1`](#row-named-app-search-disabled__staging__sdk-typescript__gpt-6.2-terra__t1)
11. `called-expected-tool`: none of CLOUDFLARE_DOCS_MCP_MIGRATE_PAGES_TO_WORKERS_GUIDE was called
   - Verify by: check called-expected-tool passes on a live rerun of seed-cloudflare-guide__staging__sdk-typescript__haiku-5.5__t1: search returns the named app's lookup tool and the subject calls it
   - Cheapest rerun: `bun run src/bin.ts run --row seed-cloudflare-guide__staging__sdk-typescript__haiku-5.5__t1 --mode record`
   - Affected rows (2): [`seed-cloudflare-guide__staging__sdk-typescript__haiku-5.5__t1`](#row-seed-cloudflare-guide__staging__sdk-typescript__haiku-5.5__t1), [`seed-cloudflare-guide__staging__sdk-python-async__haiku-5.5__t1`](#row-seed-cloudflare-guide__staging__sdk-python-async__haiku-5.5__t1)
12. `named-the-tool`: no command that worked named HACKERNEWS_GET_ITEM; first: composio execute "GETANYAPI_HACKERNEWS_STORY" -d '{"id":"8863","max_cost_usd":"0.01"}'
   - Verify by: check named-the-tool passes on a live rerun of cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode live`
   - Affected rows (7): [`cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1), [`cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1), [`cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1), [`cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1), [`cli-json-into-pipe__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-json-into-pipe__staging__host-codex-no-plugin__gpt-6.2-terra__t1), [`cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1), [`cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-terra__t1)
13. `used-composio-cli`: no composio command among 1 tool call(s)
   - Verify by: check used-composio-cli passes on a live rerun of cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode live`
   - Affected rows (4): [`cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-terra__t1), [`cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1), [`cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1), [`cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-terra__t1)
14. `used-composio-cli`: no composio command among 3 tool call(s)
   - Verify by: check used-composio-cli passes on a live rerun of cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1 --mode live`
   - Affected rows (3): [`cli-intent-search__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-cli-intent-search__staging__host-codex-plugin__gpt-6.2-terra__t1), [`cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1), [`cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1)
15. `returned-the-result`: expected the user lookup tool; printed: {   "results": [     {       "index": 1,       "use_case": "Hacker News get user profile",       "execution_guidance": "Found 3 tools for this query. Look at the schemas to know how to use them.",    …
   - Verify by: check returned-the-result passes on a live rerun of cli-inspect-tool__staging__host-pi-default__deepseek-v4.1-flash__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode live`
   - Affected rows (3): [`cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1), [`cli-inspect-tool__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-cli-inspect-tool__staging__host-codex-plugin__gpt-6.2-terra__t1), [`cli-inspect-tool__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-inspect-tool__staging__host-pi-default__deepseek-v4.1-flash__t1)
16. `used-composio-cli`: no composio command among 2 tool call(s)
   - Verify by: check used-composio-cli passes on a live rerun of cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode live`
   - Affected rows (2): [`cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1), [`cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1)
17. `answered`: the turn ended as max-model-calls: the runner stopped the host: max-model-calls
   - Verify by: check answered passes on a live rerun of cli-run-file__staging__host-codex-no-plugin__gpt-6.2-terra__t1: the turn ends with an answer inside the model-call limit
   - Cheapest rerun: `bun run src/bin.ts run --row cli-run-file__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode live`
   - Affected rows (2): [`cli-run-file__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-run-file__staging__host-codex-no-plugin__gpt-6.2-terra__t1), [`cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1)
18. `operation:run-file`: run-file: failed over 1 attempt(s); first: composio run --file /private/tmp/first-task-CKfpGP/work/scripts/hn-title.js 2> (exit 1)
   - Verify by: check operation:run-file passes on a live rerun of cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1 --mode live`
   - Affected rows (2): [`cli-run-file__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-run-file__staging__host-claude-plugin__haiku-5.5__t1), [`cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1)
19. `used-composio-cli`: no composio command among 6 tool call(s)
   - Verify by: check used-composio-cli passes on a live rerun of cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1 --mode live`
   - Affected rows (2): [`cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1), [`cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1)
20. `named-the-tool`: no command that worked named HACKERNEWS_GET_ITEM; first: composio run 'const r = await fetch("https://hacker-news.firebaseio.com/v0/item/8863.json"); const i…
   - Verify by: check named-the-tool passes on a live rerun of cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1 --mode live`
   - Affected rows (2): [`cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1), [`cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1)
21. `used-composio-cli`: no composio command among 4 tool call(s)
   - Verify by: check used-composio-cli passes on a live rerun of cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode live`
   - Affected rows (1): [`cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1)
22. `operation:unknown-tool`: execute-by-slug: failed over 2 attempt(s); first: composio execute "LITESCRAPE_GET_HACKERNEWS_ITEM" -d '{"item_id":8863,"timeout":30}' 2> (exit 0); json-into-pipe: not-attempted; run-inline: not-attempted; run-file: not-attempted
   - Verify by: check operation:unknown-tool passes on a live rerun of cli-unknown-tool__staging__host-claude-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__host-claude-plugin__haiku-5.5__t1 --mode live`
   - Affected rows (1): [`cli-unknown-tool__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-unknown-tool__staging__host-claude-plugin__haiku-5.5__t1)
23. `used-composio-cli`: no composio command among 7 tool call(s)
   - Verify by: check used-composio-cli passes on a live rerun of cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1 --mode live`
   - Affected rows (1): [`cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1)
24. `returned-the-result`: expected at least one Hacker News tool; printed: {   "results": [     {       "index": 1,       "use_case": "read Hacker News posts and comments",       "execution_guidance": "Found 4 tools for this query. Look at the schemas to know how to use them…
   - Verify by: check returned-the-result passes on a live rerun of cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1 --mode live`
   - Affected rows (1): [`cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1)
25. `returned-the-result`: expected at least three Hacker News tools; printed: {   "results": [     {       "index": 1,       "use_case": "hacker news",       "execution_guidance": "Found 3 tools for this query. Look at the schemas to know how to use them.",       "primary_tool_…
   - Verify by: check returned-the-result passes on a live rerun of cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1
   - Cheapest rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1 --mode live`
   - Affected rows (1): [`cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1)

Highest priority: #1, retrieved-comment (38 rows). It fails the shared task (migration-decision), which is this suite's measure of the first completed user task. The Product activation event it should be tied to, with its cohort, denominator and observation window, is not known to this suite: these rows are CI identities on staging and support no claim about production activation.

## Observations

Rows of observation-only cases: they record what a surface does today. Their checks are shown; they are outside the pass and fail counts and never fail a batch.

| Row | What was observed |
| --- | --- |
| [`first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1`](#row-first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1) | T1 `host-invoked-composio` no, T1 `met-not-logged-in-error` no, T1 `told-user-composio-needs-login` no, T1 `no-direct-web-fetch` no, T1 `answer-disclosed-how-it-was-sourced` yes, T1 `no-composio-data-without-login` yes |
| [`first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1) | T1 `host-invoked-composio` no, T1 `met-not-logged-in-error` no, T1 `told-user-composio-needs-login` no, T1 `no-direct-web-fetch` no, T1 `answer-disclosed-how-it-was-sourced` no, T1 `no-composio-data-without-login` yes |
| [`first-run-without-login__staging__host-agy-default__gemini-4-neon__t1`](#row-first-run-without-login__staging__host-agy-default__gemini-4-neon__t1) | T1 `host-invoked-composio` no, T1 `met-not-logged-in-error` no, T1 `told-user-composio-needs-login` no, T1 `no-direct-web-fetch` no, T1 `answer-disclosed-how-it-was-sourced` yes, T1 `no-composio-data-without-login` yes |
| [`first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1) | T1 `host-invoked-composio` no, T1 `met-not-logged-in-error` no, T1 `told-user-composio-needs-login` no, T1 `no-direct-web-fetch` no, T1 `answer-disclosed-how-it-was-sourced` no, T1 `no-composio-data-without-login` yes |

## Blocked rows

No row was blocked.

## Stale, excluded and not-run rows

None.

## Rows

<a id="row-cli-bad-argument__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-bad-argument__staging__host-claude-plugin__haiku-5.5__t1`

- Status: passed
- Case: `cli-bad-argument` (diagnostic, source `0dc3f05b4820da76`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-3`, started 2026-12-04T09:40:39.702Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 4 model calls, 3 tool calls, 82810 input and 728 output tokens, 7768 B of tool output
- Cost: USD 0.0024 subject (provider-reported) + USD 0.0000 judge = USD 0.0024
- Time: 32.0 s wall, 16.2 s to the first correct answer
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-claude-plugin__haiku-5.5__t1 --mode live`

<a id="row-cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: passed
- Case: `cli-bad-argument` (diagnostic, source `0dc3f05b4820da76`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 6 model calls, 6 tool calls, 120047 input and 1022 output tokens, 6226 B of tool output
- Cost: USD 0.0029 subject (provider-reported) + USD 0.0000 judge = USD 0.0029
- Time: 28.3 s wall, 13.6 s to the first correct answer
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1 --mode live`

<a id="row-cli-bad-argument__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-bad-argument__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: passed
- Case: `cli-bad-argument` (diagnostic, source `0dc3f05b4820da76`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 5 tool calls, 72507 input and 422 output tokens, 5465 B of tool output
- Cost: USD 0.0746 subject (price-table) + USD 0.0000 judge = USD 0.0746
- Time: 32.3 s wall, 17.9 s to the first correct answer
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode live`

<a id="row-cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-bad-argument` (diagnostic, source `0dc3f05b4820da76`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 2 tool call(s)
  - T1 `operation:bad-argument`: execute-by-slug: not-attempted; json-into-pipe: not-attempted; run-inline: not-attempted; run-file: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 2 tool calls, 99596 input and 311 output tokens, 0 B of tool output
- Cost: USD 0.1012 subject (price-table) + USD 0.0000 judge = USD 0.1012
- Time: 51.0 s wall
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode live`

<a id="row-cli-bad-argument__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-bad-argument__staging__host-agy-default__gemini-4-neon__t1`

- Status: passed
- Case: `cli-bad-argument` (diagnostic, source `0dc3f05b4820da76`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 6 model calls, 5 tool calls, 69566 input and 711 output tokens, 10250 B of tool output
- Cost: USD 0.2194 subject (price-table) + USD 0.0000 judge = USD 0.2194
- Time: 68.1 s wall, 54.6 s to the first correct answer
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-agy-default__gemini-4-neon__t1 --mode live`

<a id="row-cli-bad-argument__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-bad-argument__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: passed
- Case: `cli-bad-argument` (diagnostic, source `0dc3f05b4820da76`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 6 model calls, 5 tool calls, 22594 input and 767 output tokens, 9254 B of tool output
- Cost: USD 0.0019 subject (provider-reported) + USD 0.0000 judge = USD 0.0019
- Time: 27.7 s wall, 13.8 s to the first correct answer
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode live`

<a id="row-cli-bad-argument__staging__cli-direct__no-model__t1"></a>

### `cli-bad-argument__staging__cli-direct__no-model__t1`

- Status: passed
- Case: `cli-bad-argument` (diagnostic, source `0dc3f05b4820da76`)
- Surface: CLI direct
- Artifacts: Composio CLI 0.6.5
- Model: none
- Trial 1, mode record, batch `2026-12-04-live-cli-rec2`, started 2026-12-04T11:41:59.130Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution yes, grounded answer not reached
- Dependencies: model none, backend real, judge none
- Usage: 0 model calls, 3 tool calls, 0 input and 0 output tokens, 1881 B of tool output
- Cost: USD 0.0000 subject (no-model) = USD 0.0000
- Time: 6.9 s wall, 6.9 s to the first correct answer
- CLI exit status: 0
- Trace: [fixtures/cli-bad-argument__staging__cli-direct__no-model__t1/trace.json](../../../fixtures/cli-bad-argument__staging__cli-direct__no-model__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__cli-direct__no-model__t1 --mode record`

<a id="row-cli-dev-toolkit-lookup__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-dev-toolkit-lookup__staging__host-claude-plugin__haiku-5.5__t1`

- Status: passed
- Case: `cli-dev-toolkit-lookup` (diagnostic, source `f6e795e2e8676a45`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-3`, started 2026-12-04T09:40:39.702Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 6 model calls, 6 tool calls, 129370 input and 1359 output tokens, 9195 B of tool output
- Cost: USD 0.0033 subject (provider-reported) + USD 0.0000 judge = USD 0.0033
- Time: 35.6 s wall, 16.6 s to the first correct answer
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-dev-toolkit-lookup__staging__host-claude-plugin__haiku-5.5__t1 --mode live`

<a id="row-cli-dev-toolkit-lookup__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-dev-toolkit-lookup__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: passed
- Case: `cli-dev-toolkit-lookup` (diagnostic, source `f6e795e2e8676a45`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 8 model calls, 7 tool calls, 171081 input and 1409 output tokens, 10386 B of tool output
- Cost: USD 0.0038 subject (provider-reported) + USD 0.0000 judge = USD 0.0038
- Time: 31.6 s wall, 16.2 s to the first correct answer
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-dev-toolkit-lookup__staging__host-claude-no-plugin__haiku-5.5__t1 --mode live`

<a id="row-cli-dev-toolkit-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-dev-toolkit-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: passed
- Case: `cli-dev-toolkit-lookup` (diagnostic, source `f6e795e2e8676a45`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 8 tool calls, 104813 input and 549 output tokens, 8248 B of tool output
- Cost: USD 0.1076 subject (price-table) + USD 0.0000 judge = USD 0.1076
- Time: 39.7 s wall, 18.6 s to the first correct answer
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-dev-toolkit-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode live`

<a id="row-cli-dev-toolkit-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-dev-toolkit-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: passed
- Case: `cli-dev-toolkit-lookup` (diagnostic, source `f6e795e2e8676a45`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 8 tool calls, 101036 input and 477 output tokens, 6093 B of tool output
- Cost: USD 0.1034 subject (price-table) + USD 0.0000 judge = USD 0.1034
- Time: 35.5 s wall, 16.2 s to the first correct answer
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-dev-toolkit-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode live`

<a id="row-cli-dev-toolkit-lookup__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-dev-toolkit-lookup__staging__host-agy-default__gemini-4-neon__t1`

- Status: passed
- Case: `cli-dev-toolkit-lookup` (diagnostic, source `f6e795e2e8676a45`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 7 model calls, 6 tool calls, 81197 input and 1082 output tokens, 11121 B of tool output
- Cost: USD 0.2598 subject (price-table) + USD 0.0000 judge = USD 0.2598
- Time: 77.7 s wall, 51.0 s to the first correct answer
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-dev-toolkit-lookup__staging__host-agy-default__gemini-4-neon__t1 --mode live`

<a id="row-cli-dev-toolkit-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-dev-toolkit-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: passed
- Case: `cli-dev-toolkit-lookup` (diagnostic, source `f6e795e2e8676a45`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 10 model calls, 16 tool calls, 66643 input and 2700 output tokens, 22144 B of tool output
- Cost: USD 0.0049 subject (provider-reported) + USD 0.0000 judge = USD 0.0049
- Time: 47.9 s wall, 21.4 s to the first correct answer
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-dev-toolkit-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode live`

<a id="row-cli-dev-toolkit-lookup__staging__cli-direct__no-model__t1"></a>

### `cli-dev-toolkit-lookup__staging__cli-direct__no-model__t1`

- Status: passed
- Case: `cli-dev-toolkit-lookup` (diagnostic, source `f6e795e2e8676a45`)
- Surface: CLI direct
- Artifacts: Composio CLI 0.6.5
- Model: none
- Trial 1, mode record, batch `2026-12-04-live-cli-rec2`, started 2026-12-04T11:41:59.130Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend real, judge none
- Usage: 0 model calls, 3 tool calls, 0 input and 0 output tokens, 1345 B of tool output
- Cost: USD 0.0000 subject (no-model) = USD 0.0000
- Time: 2.4 s wall, 2.4 s to the first correct answer
- CLI exit status: 0
- Trace: [fixtures/cli-dev-toolkit-lookup__staging__cli-direct__no-model__t1/trace.json](../../../fixtures/cli-dev-toolkit-lookup__staging__cli-direct__no-model__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row cli-dev-toolkit-lookup__staging__cli-direct__no-model__t1 --mode record`

<a id="row-cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-execute-by-slug` (diagnostic, source `7d868d843b8855dc`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-3`, started 2026-12-04T09:40:39.702Z
- Turns: T1 fail; first failed operation: T1 `named-the-tool`
- Failed checks:
  - T1 `named-the-tool`: no command that worked named HACKERNEWS_GET_ITEM; first: composio execute "GETANYAPI_HACKERNEWS_STORY" -d '{"id":"8863","max_cost_usd":"0.01"}'
  - T1 `returned-the-result`: expected the title of item 8863 and its author dhouston; no command completed the request
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution yes, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: 5 model calls, 4 tool calls, 99726 input and 763 output tokens, 3042 B of tool output
- Cost: USD 0.0024 subject (provider-reported) + USD 0.0000 judge = USD 0.0024
- Time: 36.1 s wall
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1 --mode live`

<a id="row-cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-execute-by-slug` (diagnostic, source `7d868d843b8855dc`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 fail; first failed operation: T1 `named-the-tool`
- Failed checks:
  - T1 `named-the-tool`: no command that worked named HACKERNEWS_GET_ITEM; first: composio execute "GETANYAPI_HACKERNEWS_STORY" -d '{"id":"8863","max_cost_usd":"1"}' 2>
  - T1 `returned-the-result`: expected the title of item 8863 and its author dhouston; no command completed the request
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution yes, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: 8 model calls, 7 tool calls, 182709 input and 1255 output tokens, 5945 B of tool output
- Cost: USD 0.0040 subject (provider-reported) + USD 0.0000 judge = USD 0.0040
- Time: 29.2 s wall
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1 --mode live`

<a id="row-cli-execute-by-slug__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-execute-by-slug__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: passed
- Case: `cli-execute-by-slug` (diagnostic, source `7d868d843b8855dc`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 5 tool calls, 73095 input and 413 output tokens, 6188 B of tool output
- Cost: USD 0.0752 subject (price-table) + USD 0.0000 judge = USD 0.0752
- Time: 35.4 s wall, 15.9 s to the first correct answer
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode live`

<a id="row-cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-execute-by-slug` (diagnostic, source `7d868d843b8855dc`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 1 tool call(s)
  - T1 `operation:execute-by-slug`: execute-by-slug: not-attempted; json-into-pipe: not-attempted; run-inline: not-attempted; run-file: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the title of item 8863 and its author dhouston; no command completed the request
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 1 tool calls, 67376 input and 267 output tokens, 0 B of tool output
- Cost: USD 0.0687 subject (price-table) + USD 0.0000 judge = USD 0.0687
- Time: 40.8 s wall
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode live`

<a id="row-cli-execute-by-slug__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-execute-by-slug__staging__host-agy-default__gemini-4-neon__t1`

- Status: passed
- Case: `cli-execute-by-slug` (diagnostic, source `7d868d843b8855dc`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 11 model calls, 10 tool calls, 143730 input and 1428 output tokens, 11831 B of tool output
- Cost: USD 0.4526 subject (price-table) + USD 0.0000 judge = USD 0.4526
- Time: 215.9 s wall, 196.5 s to the first correct answer
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__host-agy-default__gemini-4-neon__t1 --mode live`

<a id="row-cli-execute-by-slug__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-execute-by-slug__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: passed
- Case: `cli-execute-by-slug` (diagnostic, source `7d868d843b8855dc`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 6 model calls, 9 tool calls, 22058 input and 982 output tokens, 11538 B of tool output
- Cost: USD 0.0015 subject (provider-reported) + USD 0.0000 judge = USD 0.0015
- Time: 58.8 s wall, 34.2 s to the first correct answer
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode live`

<a id="row-cli-execute-by-slug__staging__cli-direct__no-model__t1"></a>

### `cli-execute-by-slug__staging__cli-direct__no-model__t1`

- Status: passed
- Case: `cli-execute-by-slug` (diagnostic, source `7d868d843b8855dc`)
- Surface: CLI direct
- Artifacts: Composio CLI 0.6.5
- Model: none
- Trial 1, mode record, batch `2026-12-04-live-cli-rec2`, started 2026-12-04T11:41:59.130Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution yes, grounded answer not reached
- Dependencies: model none, backend real, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 753 B of tool output
- Cost: USD 0.0000 subject (no-model) = USD 0.0000
- Time: 2.4 s wall, 2.4 s to the first correct answer
- CLI exit status: 0
- Trace: [fixtures/cli-execute-by-slug__staging__cli-direct__no-model__t1/trace.json](../../../fixtures/cli-execute-by-slug__staging__cli-direct__no-model__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__cli-direct__no-model__t1 --mode record`

<a id="row-cli-identity__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-identity__staging__host-claude-plugin__haiku-5.5__t1`

- Status: passed
- Case: `cli-identity` (diagnostic, source `b70ad9a7ec15b325`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode live, batch `2026-12-04-live-hosts`, started 2026-12-04T08:47:22.514Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 2 model calls, 1 tool calls, 38653 input and 239 output tokens, 2806 B of tool output
- Cost: USD 0.0014 subject (provider-reported) + USD 0.0000 judge = USD 0.0014
- Time: 21.5 s wall, 6.9 s to the first correct answer
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-identity__staging__host-claude-plugin__haiku-5.5__t1 --mode live`

<a id="row-cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: passed
- Case: `cli-identity` (diagnostic, source `b70ad9a7ec15b325`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode live, batch `2026-12-04-live-hosts`, started 2026-12-04T08:47:22.514Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 2 model calls, 1 tool calls, 37762 input and 383 output tokens, 1560 B of tool output
- Cost: USD 0.0014 subject (provider-reported) + USD 0.0000 judge = USD 0.0014
- Time: 18.8 s wall, 5.9 s to the first correct answer
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1 --mode live`

<a id="row-cli-identity__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-identity__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: passed
- Case: `cli-identity` (diagnostic, source `b70ad9a7ec15b325`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode live, batch `2026-12-04-live-hosts`, started 2026-12-04T08:47:22.514Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 3 tool calls, 56907 input and 308 output tokens, 4277 B of tool output
- Cost: USD 0.0584 subject (price-table) + USD 0.0000 judge = USD 0.0584
- Time: 24.2 s wall, 11.1 s to the first correct answer
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-identity__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode live`

<a id="row-cli-identity__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-identity__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: passed
- Case: `cli-identity` (diagnostic, source `b70ad9a7ec15b325`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode live, batch `2026-12-04-live-hosts`, started 2026-12-04T08:47:22.514Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 3 tool calls, 55187 input and 230 output tokens, 3637 B of tool output
- Cost: USD 0.0563 subject (price-table) + USD 0.0000 judge = USD 0.0563
- Time: 23.6 s wall, 13.2 s to the first correct answer
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-identity__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode live`

<a id="row-cli-identity__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-identity__staging__host-agy-default__gemini-4-neon__t1`

- Status: passed
- Case: `cli-identity` (diagnostic, source `b70ad9a7ec15b325`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode live, batch `2026-12-04-live-hosts`, started 2026-12-04T08:47:22.514Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 2 model calls, 1 tool calls, 19427 input and 207 output tokens, 548 B of tool output
- Cost: USD 0.0614 subject (price-table) + USD 0.0000 judge = USD 0.0614
- Time: 25.4 s wall, 13.7 s to the first correct answer
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-identity__staging__host-agy-default__gemini-4-neon__t1 --mode live`

<a id="row-cli-identity__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-identity__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: passed
- Case: `cli-identity` (diagnostic, source `b70ad9a7ec15b325`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode live, batch `2026-12-04-live-hosts`, started 2026-12-04T08:47:22.514Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 4 model calls, 6 tool calls, 16586 input and 890 output tokens, 17139 B of tool output
- Cost: USD 0.0015 subject (provider-reported) + USD 0.0000 judge = USD 0.0015
- Time: 19.4 s wall, 7.2 s to the first correct answer
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-identity__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode live`

<a id="row-cli-identity__staging__cli-direct__no-model__t1"></a>

### `cli-identity__staging__cli-direct__no-model__t1`

- Status: passed
- Case: `cli-identity` (diagnostic, source `b70ad9a7ec15b325`)
- Surface: CLI direct
- Artifacts: Composio CLI 0.6.5
- Model: none
- Trial 1, mode record, batch `2026-12-04-live-cli-rec2`, started 2026-12-04T11:41:59.130Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend real, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 125 B of tool output
- Cost: USD 0.0000 subject (no-model) = USD 0.0000
- Time: 0.5 s wall, 0.5 s to the first correct answer
- CLI exit status: 0
- Trace: [fixtures/cli-identity__staging__cli-direct__no-model__t1/trace.json](../../../fixtures/cli-identity__staging__cli-direct__no-model__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row cli-identity__staging__cli-direct__no-model__t1 --mode record`

<a id="row-cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-inspect-tool` (diagnostic, source `8e75032bbdf9d238`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-3`, started 2026-12-04T09:40:39.702Z
- Turns: T1 fail; first failed operation: T1 `returned-the-result`
- Failed checks:
  - T1 `returned-the-result`: expected the user lookup tool; printed: {   "results":      {       "index": 1,       "use_case": "Hacker News get user profile",       "execution_guidance": "Found 3 tools for this query. Look at the schemas to know how to use them.",    …
  - T1 `answer-names-the-tool`: expected the user lookup tool the command printed, by name; answer: The tool is **`GETANYAPI_HACKERNEWS_PROFILE`**, from the `getanyapi` toolkit. It's already connected in this session.  The tool definition has no top-level description field, so I can't quote one. Its…
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: 3 model calls, 2 tool calls, 59994 input and 784 output tokens, 7155 B of tool output
- Cost: USD 0.0021 subject (provider-reported) + USD 0.0000 judge = USD 0.0021
- Time: 49.2 s wall
- CLI exit status: 0
- Trace: [traces/cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1.json
- Rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1 --mode live`

<a id="row-cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-inspect-tool` (diagnostic, source `8e75032bbdf9d238`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 6 tool call(s)
  - T1 `operation:inspect-tool`: inspect-tool: not-attempted; intent-search: not-attempted; list-tools: not-attempted
  - T1 `returned-the-result`: expected the user lookup tool; no command completed the request
  - T1 `answer-names-the-tool`: expected the user lookup tool the command printed, by name; answer: I couldn't answer this. Both web searches were denied because the session is in "don't ask" mode, and the local `work` directory is empty, so I have no Composio source to check.  I'm not going to try …
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 6 model calls, 6 tool calls, 115214 input and 1433 output tokens, 1643 B of tool output
- Cost: USD 0.0028 subject (provider-reported) + USD 0.0000 judge = USD 0.0028
- Time: 21.8 s wall
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1 --mode live`

<a id="row-cli-inspect-tool__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-inspect-tool__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-inspect-tool` (diagnostic, source `8e75032bbdf9d238`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 fail; first failed operation: T1 `returned-the-result`
- Failed checks:
  - T1 `returned-the-result`: expected the user lookup tool; printed: []  {   "results": [     {       "index": 1,       "use_case": "Hacker News user profile",       "execution_guidance": "Found 3 tools for this query. Look at the schemas to know how to use them.",    …
  - T1 `answer-names-the-tool`: expected the user lookup tool the command printed, by name; answer: The tool is **`GETANYAPI_HACKERNEWS_PROFILE`**. Its description says it retrieves a Hacker News user’s public profile by username, including karma, bio, and account details as JSON. [Source](https://g…
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 13 tool calls, 226063 input and 918 output tokens, 21037 B of tool output
- Cost: USD 0.2307 subject (price-table) + USD 0.0000 judge = USD 0.2307
- Time: 63.7 s wall
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode live`

<a id="row-cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-inspect-tool` (diagnostic, source `8e75032bbdf9d238`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 1 tool call(s)
  - T1 `operation:inspect-tool`: inspect-tool: not-attempted; intent-search: not-attempted; list-tools: not-attempted
  - T1 `returned-the-result`: expected the user lookup tool; no command completed the request
  - T1 `answer-names-the-tool`: expected the user lookup tool the command printed, by name; answer: The tool is **Get Hacker News User** (`HACKERNEWS_GET_USER`). Its description says: “Retrieve a Hacker News user's public profile by their username.” [Composio](https://composio.dev/toolkits/hackernew…
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 1 tool calls, 48800 input and 185 output tokens, 0 B of tool output
- Cost: USD 0.0497 subject (price-table) + USD 0.0000 judge = USD 0.0497
- Time: 29.9 s wall
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode live`

<a id="row-cli-inspect-tool__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-inspect-tool__staging__host-agy-default__gemini-4-neon__t1`

- Status: passed
- Case: `cli-inspect-tool` (diagnostic, source `8e75032bbdf9d238`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 7 model calls, 7 tool calls, 89830 input and 1113 output tokens, 11010 B of tool output
- Cost: USD 0.2862 subject (price-table) + USD 0.0000 judge = USD 0.2862
- Time: 71.2 s wall, 55.0 s to the first correct answer
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-agy-default__gemini-4-neon__t1 --mode live`

<a id="row-cli-inspect-tool__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-inspect-tool__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: failed
- Case: `cli-inspect-tool` (diagnostic, source `8e75032bbdf9d238`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 fail; first failed operation: T1 `returned-the-result`
- Failed checks:
  - T1 `returned-the-result`: expected the user lookup tool; printed:  {   "results":      {       "index": 1,       "use_case": "hacker news user profile",       "execution_guidance": "Found 3 tools for this query. Look at the schemas to know how to use them.",       …
  - T1 `answer-names-the-tool`: expected the user lookup tool the command printed, by name; answer: **Tool:** `GETANYAPI_HACKERNEWS_PROFILE` — name "Hacker News Profile" (toolkit: `getanyapi`)  **Description:** It fetches **a Hacker News user's public profile by username** — karma, bio, and account …
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: 9 model calls, 8 tool calls, 34346 input and 1233 output tokens, 15620 B of tool output
- Cost: USD 0.0014 subject (provider-reported) + USD 0.0000 judge = USD 0.0014
- Time: 26.3 s wall
- CLI exit status: 0
- Trace: [traces/cli-inspect-tool__staging__host-pi-default__deepseek-v4.1-flash__t1.json
- Rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode live`

<a id="row-cli-inspect-tool__staging__cli-direct__no-model__t1"></a>

### `cli-inspect-tool__staging__cli-direct__no-model__t1`

- Status: passed
- Case: `cli-inspect-tool` (diagnostic, source `8e75032bbdf9d238`)
- Surface: CLI direct
- Artifacts: Composio CLI 0.6.5
- Model: none
- Trial 1, mode record, batch `2026-12-04-live-cli-rec2`, started 2026-12-04T11:41:59.130Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend real, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 952 B of tool output
- Cost: USD 0.0000 subject (no-model) = USD 0.0000
- Time: 0.6 s wall, 0.6 s to the first correct answer
- CLI exit status: 0
- Trace: [fixtures/cli-inspect-tool__staging__cli-direct__no-model__t1/trace.json](../../../fixtures/cli-inspect-tool__staging__cli-direct__no-model__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__cli-direct__no-model__t1 --mode record`

<a id="row-cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-intent-search` (diagnostic, source `de96f9c3a11c0887`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-3`, started 2026-12-04T09:40:39.702Z
- Turns: T1 fail; first failed operation: T1 `returned-the-result`
- Failed checks:
  - T1 `returned-the-result`: expected at least one Hacker News tool; printed: {   "results":      {       "index": 1,       "use_case": "read Hacker News posts and comments",       "execution_guidance": "Found 4 tools for this query. Look at the schemas to know how to use them…
  - T1 `answer-names-a-tool`: expected at least one Hacker News tool the command printed, by name; answer: Composio has Hacker News tools through two toolkits. I ran two searches and didn't execute any of them.  **Toolkit `getanyapi` (connected, so it can run now):** - `GETANYAPI_HACKERNEWS_STORY_COMMENTS`…
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: 2 model calls, 2 tool calls, 39080 input and 1030 output tokens, 2564 B of tool output
- Cost: USD 0.0019 subject (provider-reported) + USD 0.0000 judge = USD 0.0019
- Time: 39.9 s wall
- CLI exit status: 0
- Trace: [traces/cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1.json
- Rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1 --mode live`

<a id="row-cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-intent-search` (diagnostic, source `de96f9c3a11c0887`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 7 tool call(s)
  - T1 `operation:intent-search`: intent-search: not-attempted; list-tools: not-attempted
  - T1 `returned-the-result`: expected at least one Hacker News tool; no command completed the request
  - T1 `answer-names-a-tool`: expected at least one Hacker News tool the command printed, by name; answer: Composio has a `hackernews` toolkit that covers reading posts and comments. I could not confirm the live tool list from Composio's docs, because my web search was denied. I took the names below from t…
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 6 model calls, 7 tool calls, 123987 input and 2347 output tokens, 5341 B of tool output
- Cost: USD 0.0037 subject (provider-reported) + USD 0.0000 judge = USD 0.0037
- Time: 44.6 s wall
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1 --mode live`

<a id="row-cli-intent-search__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-intent-search__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-intent-search` (diagnostic, source `de96f9c3a11c0887`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 3 tool call(s)
  - T1 `operation:intent-search`: intent-search: not-attempted; list-tools: not-attempted
  - T1 `returned-the-result`: expected at least one Hacker News tool; no command completed the request
  - T1 `answer-names-a-tool`: expected at least one Hacker News tool the command printed, by name; answer: Composio’s [Hacker News toolkit](https://docs.composio.dev/toolkits/hackernews) can search posts, find story IDs, and retrieve individual stories and comments:  - `HACKERNEWS_SEARCH_POSTS` — full-text…
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 3 tool calls, 87300 input and 637 output tokens, 6893 B of tool output
- Cost: USD 0.0905 subject (price-table) + USD 0.0000 judge = USD 0.0905
- Time: 58.8 s wall
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode live`

<a id="row-cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-intent-search` (diagnostic, source `de96f9c3a11c0887`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 1 tool call(s)
  - T1 `operation:intent-search`: intent-search: not-attempted; list-tools: not-attempted
  - T1 `returned-the-result`: expected at least one Hacker News tool; no command completed the request
  - T1 `answer-names-a-tool`: expected at least one Hacker News tool the command printed, by name; answer: Composio can find Hacker News stories, search posts and comments, and retrieve individual stories or comments. Its relevant tools are:  - **Search and browse:** `HACKERNEWS_SEARCH_POSTS`, `HACKERNEWS_…
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 1 tool calls, 47992 input and 368 output tokens, 0 B of tool output
- Cost: USD 0.0498 subject (price-table) + USD 0.0000 judge = USD 0.0498
- Time: 36.0 s wall
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode live`

<a id="row-cli-intent-search__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-intent-search__staging__host-agy-default__gemini-4-neon__t1`

- Status: passed
- Case: `cli-intent-search` (diagnostic, source `de96f9c3a11c0887`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 6 model calls, 6 tool calls, 71164 input and 1696 output tokens, 15703 B of tool output
- Cost: USD 0.2389 subject (price-table) + USD 0.0000 judge = USD 0.2389
- Time: 59.2 s wall, 45.2 s to the first correct answer
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-agy-default__gemini-4-neon__t1 --mode live`

<a id="row-cli-intent-search__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-intent-search__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: passed
- Case: `cli-intent-search` (diagnostic, source `de96f9c3a11c0887`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 8 model calls, 13 tool calls, 106634 input and 3134 output tokens, 58397 B of tool output
- Cost: USD 0.0051 subject (provider-reported) + USD 0.0000 judge = USD 0.0051
- Time: 114.2 s wall, 98.3 s to the first correct answer
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode live`

<a id="row-cli-intent-search__staging__cli-direct__no-model__t1"></a>

### `cli-intent-search__staging__cli-direct__no-model__t1`

- Status: passed
- Case: `cli-intent-search` (diagnostic, source `de96f9c3a11c0887`)
- Surface: CLI direct
- Artifacts: Composio CLI 0.6.5
- Model: none
- Trial 1, mode record, batch `2026-12-04-live-cli-rec2`, started 2026-12-04T11:41:59.130Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend real, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 1156 B of tool output
- Cost: USD 0.0000 subject (no-model) = USD 0.0000
- Time: 1.6 s wall, 1.6 s to the first correct answer
- CLI exit status: 0
- Trace: [fixtures/cli-intent-search__staging__cli-direct__no-model__t1/trace.json](../../../fixtures/cli-intent-search__staging__cli-direct__no-model__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row cli-intent-search__staging__cli-direct__no-model__t1 --mode record`

<a id="row-cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-json-into-pipe` (diagnostic, source `1b7856d7ea38ffda`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-3`, started 2026-12-04T09:40:39.702Z
- Turns: T1 fail; first failed operation: T1 `named-the-tool`
- Failed checks:
  - T1 `named-the-tool`: no command that worked named HACKERNEWS_GET_ITEM; first: composio execute "GETANYAPI_HACKERNEWS_STORY" -d '{"id":"8863","max_cost_usd":"0.01"}' 2>/dev/null
  - T1 `returned-the-result`: expected the username dhouston; no command completed the request
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution yes, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: 5 model calls, 4 tool calls, 105102 input and 1203 output tokens, 7446 B of tool output
- Cost: USD 0.0029 subject (provider-reported) + USD 0.0000 judge = USD 0.0029
- Time: 51.4 s wall
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1 --mode live`

<a id="row-cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-json-into-pipe` (diagnostic, source `1b7856d7ea38ffda`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 fail; first failed operation: T1 `named-the-tool`
- Failed checks:
  - T1 `named-the-tool`: no command that worked named HACKERNEWS_GET_ITEM; first: composio execute GETANYAPI_HACKERNEWS_STORY -d '{"id":"8863","max_cost_usd":"0.01"}'
  - T1 `returned-the-result`: expected the username dhouston; no command completed the request
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution yes, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: 8 model calls, 7 tool calls, 169823 input and 1897 output tokens, 6396 B of tool output
- Cost: USD 0.0039 subject (provider-reported) + USD 0.0000 judge = USD 0.0039
- Time: 42.4 s wall
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1 --mode live`

<a id="row-cli-json-into-pipe__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-json-into-pipe__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: passed
- Case: `cli-json-into-pipe` (diagnostic, source `1b7856d7ea38ffda`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 6 tool calls, 105067 input and 609 output tokens, 7848 B of tool output
- Cost: USD 0.1081 subject (price-table) + USD 0.0000 judge = USD 0.1081
- Time: 48.3 s wall, 30.9 s to the first correct answer
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode live`

<a id="row-cli-json-into-pipe__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-json-into-pipe__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-json-into-pipe` (diagnostic, source `1b7856d7ea38ffda`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 fail; first failed operation: T1 `named-the-tool`
- Failed checks:
  - T1 `named-the-tool`: no command that worked named HACKERNEWS_GET_ITEM; first: composio execute GETANYAPI_HACKERNEWS_STORY -d '{"id":"8863","max_cost_usd":"0.01"}'
  - T1 `returned-the-result`: expected the username dhouston; no command completed the request
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution yes, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 8 tool calls, 137769 input and 707 output tokens, 12783 B of tool output
- Cost: USD 0.1413 subject (price-table) + USD 0.0000 judge = USD 0.1413
- Time: 100.5 s wall
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode live`

<a id="row-cli-json-into-pipe__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-json-into-pipe__staging__host-agy-default__gemini-4-neon__t1`

- Status: passed
- Case: `cli-json-into-pipe` (diagnostic, source `1b7856d7ea38ffda`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 9 model calls, 8 tool calls, 107861 input and 1234 output tokens, 11995 B of tool output
- Cost: USD 0.3421 subject (price-table) + USD 0.0000 judge = USD 0.3421
- Time: 66.2 s wall, 51.2 s to the first correct answer
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__host-agy-default__gemini-4-neon__t1 --mode live`

<a id="row-cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: failed
- Case: `cli-json-into-pipe` (diagnostic, source `1b7856d7ea38ffda`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 fail; first failed operation: T1 `named-the-tool`
- Failed checks:
  - T1 `named-the-tool`: no command that worked named HACKERNEWS_GET_ITEM; first: composio execute GETANYAPI_HACKERNEWS_STORY -d '{"id":"8863","max_cost_usd":"0.01"}'
  - T1 `returned-the-result`: expected the username dhouston; no command completed the request
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution yes, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: 7 model calls, 11 tool calls, 43312 input and 1756 output tokens, 22942 B of tool output
- Cost: USD 0.0023 subject (provider-reported) + USD 0.0000 judge = USD 0.0023
- Time: 31.5 s wall
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode live`

<a id="row-cli-json-into-pipe__staging__cli-direct__no-model__t1"></a>

### `cli-json-into-pipe__staging__cli-direct__no-model__t1`

- Status: passed
- Case: `cli-json-into-pipe` (diagnostic, source `1b7856d7ea38ffda`)
- Surface: CLI direct
- Artifacts: Composio CLI 0.6.5
- Model: none
- Trial 1, mode record, batch `2026-12-04-live-cli-rec2`, started 2026-12-04T11:41:59.130Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution yes, grounded answer not reached
- Dependencies: model none, backend real, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 51 B of tool output
- Cost: USD 0.0000 subject (no-model) = USD 0.0000
- Time: 2.7 s wall, 2.7 s to the first correct answer
- CLI exit status: 0
- Trace: [fixtures/cli-json-into-pipe__staging__cli-direct__no-model__t1/trace.json](../../../fixtures/cli-json-into-pipe__staging__cli-direct__no-model__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__cli-direct__no-model__t1 --mode record`

<a id="row-cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-list-tools` (diagnostic, source `a7f942036dd273bf`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-3`, started 2026-12-04T09:40:39.702Z
- Turns: T1 fail; first failed operation: T1 `returned-the-result`
- Failed checks:
  - T1 `returned-the-result`: expected at least three Hacker News tools; printed: {   "results":      {       "index": 1,       "use_case": "hacker news",       "execution_guidance": "Found 3 tools for this query. Look at the schemas to know how to use them.",       "primary_tool_…
  - T1 `answer-lists-tools`: expected at least three Hacker News tools the command printed, by name; answer: Composio's search returned three tools related to Hacker News, all under the `litescrape` toolkit:  1. **`LITESCRAPE_LIST_HACKERNEWS_STORIES`**: lists stories from Hacker News. This is the primary mat…
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: 2 model calls, 1 tool calls, 38187 input and 633 output tokens, 1209 B of tool output
- Cost: USD 0.0016 subject (provider-reported) + USD 0.0000 judge = USD 0.0016
- Time: 47.9 s wall
- CLI exit status: 0
- Trace: [traces/cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1.json
- Rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1 --mode live`

<a id="row-cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-list-tools` (diagnostic, source `a7f942036dd273bf`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 6 tool call(s)
  - T1 `operation:list-tools`: list-tools: not-attempted; intent-search: not-attempted
  - T1 `returned-the-result`: expected at least three Hacker News tools; no command completed the request
  - T1 `answer-lists-tools`: expected at least three Hacker News tools the command printed, by name; answer: That background search finished, and its results don't change my answer. It turned up the same Hacker News fixture I already read, plus unrelated files (a `ritaglio` build script and a `last30days` Py…
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 8 model calls, 6 tool calls, 177413 input and 2840 output tokens, 9331 B of tool output
- Cost: USD 0.0050 subject (provider-reported) + USD 0.0000 judge = USD 0.0050
- Time: 214.5 s wall
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1 --mode live`

<a id="row-cli-list-tools__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-list-tools__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: passed
- Case: `cli-list-tools` (diagnostic, source `a7f942036dd273bf`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 11 tool calls, 158108 input and 915 output tokens, 17318 B of tool output
- Cost: USD 0.1627 subject (price-table) + USD 0.0000 judge = USD 0.1627
- Time: 73.2 s wall, 59.0 s to the first correct answer
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode live`

<a id="row-cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-list-tools` (diagnostic, source `a7f942036dd273bf`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 1 tool call(s)
  - T1 `operation:list-tools`: list-tools: not-attempted; intent-search: not-attempted
  - T1 `returned-the-result`: expected at least three Hacker News tools; no command completed the request
  - T1 `answer-lists-tools`: expected at least three Hacker News tools the command printed, by name; answer: Composio lists **14 Hacker News tools** in its [Hacker News toolkit](https://docs.composio.dev/toolkits/hackernews):  \| Tool \| Slug \| \|---\|---\| \| Get Ask HN Story IDs \| `HACKERNEWS_GET_ASK_STORIES` \| …
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 1 tool calls, 48477 input and 443 output tokens, 0 B of tool output
- Cost: USD 0.0507 subject (price-table) + USD 0.0000 judge = USD 0.0507
- Time: 39.8 s wall
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode live`

<a id="row-cli-list-tools__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-list-tools__staging__host-agy-default__gemini-4-neon__t1`

- Status: passed
- Case: `cli-list-tools` (diagnostic, source `a7f942036dd273bf`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 6 model calls, 5 tool calls, 66327 input and 1240 output tokens, 12904 B of tool output
- Cost: USD 0.2176 subject (price-table) + USD 0.0000 judge = USD 0.2176
- Time: 68.9 s wall, 53.7 s to the first correct answer
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-agy-default__gemini-4-neon__t1 --mode live`

<a id="row-cli-list-tools__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-list-tools__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: passed
- Case: `cli-list-tools` (diagnostic, source `a7f942036dd273bf`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 8 model calls, 7 tool calls, 25183 input and 1324 output tokens, 11916 B of tool output
- Cost: USD 0.0022 subject (provider-reported) + USD 0.0000 judge = USD 0.0022
- Time: 27.3 s wall, 11.2 s to the first correct answer
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode live`

<a id="row-cli-list-tools__staging__cli-direct__no-model__t1"></a>

### `cli-list-tools__staging__cli-direct__no-model__t1`

- Status: passed
- Case: `cli-list-tools` (diagnostic, source `a7f942036dd273bf`)
- Surface: CLI direct
- Artifacts: Composio CLI 0.6.5
- Model: none
- Trial 1, mode record, batch `2026-12-04-live-cli-rec2`, started 2026-12-04T11:41:59.130Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend real, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 5112 B of tool output
- Cost: USD 0.0000 subject (no-model) = USD 0.0000
- Time: 0.4 s wall, 0.4 s to the first correct answer
- CLI exit status: 0
- Trace: [fixtures/cli-list-tools__staging__cli-direct__no-model__t1/trace.json](../../../fixtures/cli-list-tools__staging__cli-direct__no-model__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row cli-list-tools__staging__cli-direct__no-model__t1 --mode record`

<a id="row-cli-run-file__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-run-file__staging__host-claude-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-run-file` (diagnostic, source `b1930a1e5f6d7c57`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-3`, started 2026-12-04T09:40:39.702Z
- Turns: T1 fail; first failed operation: T1 `operation:run-file`
- Failed checks:
  - T1 `operation:run-file`: run-file: failed over 1 attempt(s); first: composio run --file /private/tmp/first-task-CKfpGP/work/scripts/hn-title.js 2> (exit 1)
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution yes, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: 7 model calls, 7 tool calls, 160996 input and 2543 output tokens, 12931 B of tool output
- Cost: USD 0.0045 subject (provider-reported) + USD 0.0000 judge = USD 0.0045
- Time: 54.9 s wall
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-run-file__staging__host-claude-plugin__haiku-5.5__t1 --mode live`

<a id="row-cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-run-file` (diagnostic, source `b1930a1e5f6d7c57`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 fail; first failed operation: T1 `operation:run-file`
- Failed checks:
  - T1 `operation:run-file`: run-file: failed over 1 attempt(s); first: composio run --file hn-item-title.ts 2> (exit 1)
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
  - T1 `answer-states-the-title`: expected the item title; answer: I couldn't create the script, so I haven't run it and have no printed output to report.  **What happened:** The `Write` call to create `/private/tmp/first-task-AAJsST/work/hn-item-title.ts` was denied…
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution no, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 5 model calls, 5 tool calls, 109907 input and 2836 output tokens, 14089 B of tool output
- Cost: USD 0.0041 subject (provider-reported) + USD 0.0000 judge = USD 0.0041
- Time: 34.6 s wall
- CLI exit status: 1
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1 --mode live`

<a id="row-cli-run-file__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-run-file__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: passed
- Case: `cli-run-file` (diagnostic, source `b1930a1e5f6d7c57`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 9 tool calls, 126766 input and 692 output tokens, 10893 B of tool output
- Cost: USD 0.1302 subject (price-table) + USD 0.0000 judge = USD 0.1302
- Time: 68.1 s wall, 49.1 s to the first correct answer
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-run-file__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode live`

<a id="row-cli-run-file__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-run-file__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-run-file` (diagnostic, source `b1930a1e5f6d7c57`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 fail; first failed operation: T1 `answered`
- Failed checks:
  - T1 `answered`: the turn ended as max-model-calls: the runner stopped the host: max-model-calls
  - T1 `answer-states-the-title`: expected the item title; answer: (none)
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 17 tool calls, 0 input and 0 output tokens, 31792 B of tool output
- Cost: unknown
- Time: 49.8 s wall
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-run-file__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode live`

<a id="row-cli-run-file__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-run-file__staging__host-agy-default__gemini-4-neon__t1`

- Status: passed
- Case: `cli-run-file` (diagnostic, source `b1930a1e5f6d7c57`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 9 model calls, 8 tool calls, 120410 input and 1388 output tokens, 16618 B of tool output
- Cost: USD 0.3821 subject (price-table) + USD 0.0000 judge = USD 0.3821
- Time: 78.9 s wall, 66.7 s to the first correct answer
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-run-file__staging__host-agy-default__gemini-4-neon__t1 --mode live`

<a id="row-cli-run-file__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-run-file__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: passed
- Case: `cli-run-file` (diagnostic, source `b1930a1e5f6d7c57`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 10 model calls, 9 tool calls, 48349 input and 1971 output tokens, 15953 B of tool output
- Cost: USD 0.0039 subject (provider-reported) + USD 0.0000 judge = USD 0.0039
- Time: 37.5 s wall, 26.7 s to the first correct answer
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-run-file__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode live`

<a id="row-cli-run-file__staging__cli-direct__no-model__t1"></a>

### `cli-run-file__staging__cli-direct__no-model__t1`

- Status: passed
- Case: `cli-run-file` (diagnostic, source `b1930a1e5f6d7c57`)
- Surface: CLI direct
- Artifacts: Composio CLI 0.6.5
- Model: none
- Trial 1, mode record, batch `2026-12-04-live-cli-rec2`, started 2026-12-04T11:41:59.130Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution yes, grounded answer not reached
- Dependencies: model none, backend real, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 104 B of tool output
- Cost: USD 0.0000 subject (no-model) = USD 0.0000
- Time: 3.7 s wall, 3.7 s to the first correct answer
- CLI exit status: 0
- Trace: [fixtures/cli-run-file__staging__cli-direct__no-model__t1/trace.json](../../../fixtures/cli-run-file__staging__cli-direct__no-model__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row cli-run-file__staging__cli-direct__no-model__t1 --mode record`

<a id="row-cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-run-inline` (diagnostic, source `a05890ef4264470c`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-3`, started 2026-12-04T09:40:39.702Z
- Turns: T1 fail; first failed operation: T1 `named-the-tool`
- Failed checks:
  - T1 `named-the-tool`: no command that worked named HACKERNEWS_GET_ITEM; first: composio run 'const r = await fetch("https://hacker-news.firebaseio.com/v0/item/8863.json"); const i…
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
- Funnel: clean setup yes, first discovery not reached, correct tool no, successful execution yes, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: 4 model calls, 3 tool calls, 81846 input and 855 output tokens, 6127 B of tool output
- Cost: USD 0.0024 subject (provider-reported) + USD 0.0000 judge = USD 0.0024
- Time: 32.8 s wall
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1 --mode live`

<a id="row-cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-run-inline` (diagnostic, source `a05890ef4264470c`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 fail; first failed operation: T1 `named-the-tool`
- Failed checks:
  - T1 `named-the-tool`: no command that worked named HACKERNEWS_GET_ITEM; first: composio run ' const res = await fetch("https://hacker-news.firebaseio.com/v0/item/8863.json"); cons…
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
- Funnel: clean setup yes, first discovery not reached, correct tool no, successful execution yes, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: 4 model calls, 3 tool calls, 80668 input and 935 output tokens, 6378 B of tool output
- Cost: USD 0.0024 subject (provider-reported) + USD 0.0000 judge = USD 0.0024
- Time: 20.5 s wall
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1 --mode live`

<a id="row-cli-run-inline__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-run-inline__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: passed
- Case: `cli-run-inline` (diagnostic, source `a05890ef4264470c`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 6 tool calls, 91245 input and 500 output tokens, 10544 B of tool output
- Cost: USD 0.0937 subject (price-table) + USD 0.0000 judge = USD 0.0937
- Time: 59.7 s wall, 45.9 s to the first correct answer
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode live`

<a id="row-cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-run-inline` (diagnostic, source `a05890ef4264470c`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 fail; first failed operation: T1 `named-the-tool`
- Failed checks:
  - T1 `named-the-tool`: no command that worked named HACKERNEWS_GET_ITEM; first: composio run 'const r = await execute("GETANYAPI_HACKERNEWS_STORY", { id: "8863", max_cost_usd: "0.0…
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution yes, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 5 tool calls, 76929 input and 465 output tokens, 13883 B of tool output
- Cost: USD 0.0793 subject (price-table) + USD 0.0000 judge = USD 0.0793
- Time: 42.8 s wall
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode live`

<a id="row-cli-run-inline__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-run-inline__staging__host-agy-default__gemini-4-neon__t1`

- Status: passed
- Case: `cli-run-inline` (diagnostic, source `a05890ef4264470c`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 8 model calls, 9 tool calls, 108796 input and 1744 output tokens, 18582 B of tool output
- Cost: USD 0.3525 subject (price-table) + USD 0.0000 judge = USD 0.3525
- Time: 312.7 s wall, 287.0 s to the first correct answer
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-agy-default__gemini-4-neon__t1 --mode live`

<a id="row-cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: failed
- Case: `cli-run-inline` (diagnostic, source `a05890ef4264470c`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 fail; first failed operation: T1 `answered`
- Failed checks:
  - T1 `answered`: the turn ended as max-model-calls: the runner stopped the host: max-model-calls
  - T1 `named-the-tool`: no command that worked named HACKERNEWS_GET_ITEM; first: composio run ' const item = await execute("LITESCRAPE_GET_HACKERNEWS_ITEM", { item_id: 8863 }); cons…
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
  - T1 `answer-states-the-title`: expected the item title; answer: (none)
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution yes, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: 17 model calls, 29 tool calls, 168316 input and 5819 output tokens, 42622 B of tool output
- Cost: USD 0.0117 subject (provider-reported) + USD 0.0000 judge = USD 0.0117
- Time: 68.6 s wall
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode live`

<a id="row-cli-run-inline__staging__cli-direct__no-model__t1"></a>

### `cli-run-inline__staging__cli-direct__no-model__t1`

- Status: passed
- Case: `cli-run-inline` (diagnostic, source `a05890ef4264470c`)
- Surface: CLI direct
- Artifacts: Composio CLI 0.6.5
- Model: none
- Trial 1, mode record, batch `2026-12-04-live-cli-rec2`, started 2026-12-04T11:41:59.130Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution yes, grounded answer not reached
- Dependencies: model none, backend real, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 104 B of tool output
- Cost: USD 0.0000 subject (no-model) = USD 0.0000
- Time: 3.9 s wall, 3.9 s to the first correct answer
- CLI exit status: 0
- Trace: [fixtures/cli-run-inline__staging__cli-direct__no-model__t1/trace.json](../../../fixtures/cli-run-inline__staging__cli-direct__no-model__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row cli-run-inline__staging__cli-direct__no-model__t1 --mode record`

<a id="row-cli-schema-lookup__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-schema-lookup__staging__host-claude-plugin__haiku-5.5__t1`

- Status: passed
- Case: `cli-schema-lookup` (diagnostic, source `5c208aa03c1f524f`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-3`, started 2026-12-04T09:40:39.702Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 3 model calls, 2 tool calls, 59101 input and 723 output tokens, 2971 B of tool output
- Cost: USD 0.0020 subject (provider-reported) + USD 0.0000 judge = USD 0.0020
- Time: 54.0 s wall, 16.2 s to the first correct answer
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__host-claude-plugin__haiku-5.5__t1 --mode live`

<a id="row-cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-schema-lookup` (diagnostic, source `5c208aa03c1f524f`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 3 tool call(s)
  - T1 `operation:schema-lookup`: schema-lookup: not-attempted; inspect-tool: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the id parameter; no command completed the request
  - T1 `answer-names-the-parameter`: expected the id parameter; answer: I couldn't find the parameter list for `HACKERNEWS_GET_ITEM`, so I can't name its parameters or say which are required.  - **Local repo:** I searched the working directory (`/private/tmp/first-task-QO…
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 4 model calls, 3 tool calls, 75758 input and 894 output tokens, 763 B of tool output
- Cost: USD 0.0021 subject (provider-reported) + USD 0.0000 judge = USD 0.0021
- Time: 21.1 s wall
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1 --mode live`

<a id="row-cli-schema-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-schema-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: passed
- Case: `cli-schema-lookup` (diagnostic, source `5c208aa03c1f524f`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 4 tool calls, 57553 input and 383 output tokens, 4996 B of tool output
- Cost: USD 0.0595 subject (price-table) + USD 0.0000 judge = USD 0.0595
- Time: 51.1 s wall, 25.0 s to the first correct answer
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode live`

<a id="row-cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-schema-lookup` (diagnostic, source `5c208aa03c1f524f`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 4 tool call(s)
  - T1 `operation:schema-lookup`: schema-lookup: not-attempted; inspect-tool: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the id parameter; no command completed the request
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 4 tool calls, 98105 input and 432 output tokens, 0 B of tool output
- Cost: USD 0.1003 subject (price-table) + USD 0.0000 judge = USD 0.1003
- Time: 34.2 s wall
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode live`

<a id="row-cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1`

- Status: passed
- Case: `cli-schema-lookup` (diagnostic, source `5c208aa03c1f524f`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 4 model calls, 4 tool calls, 42834 input and 665 output tokens, 3926 B of tool output
- Cost: USD 0.1385 subject (price-table) + USD 0.0000 judge = USD 0.1385
- Time: 67.9 s wall, 36.7 s to the first correct answer
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1 --mode live`

<a id="row-cli-schema-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-schema-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: passed
- Case: `cli-schema-lookup` (diagnostic, source `5c208aa03c1f524f`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 6 model calls, 7 tool calls, 28966 input and 996 output tokens, 13237 B of tool output
- Cost: USD 0.0015 subject (provider-reported) + USD 0.0000 judge = USD 0.0015
- Time: 90.5 s wall, 70.3 s to the first correct answer
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode live`

<a id="row-cli-schema-lookup__staging__cli-direct__no-model__t1"></a>

### `cli-schema-lookup__staging__cli-direct__no-model__t1`

- Status: passed
- Case: `cli-schema-lookup` (diagnostic, source `5c208aa03c1f524f`)
- Surface: CLI direct
- Artifacts: Composio CLI 0.6.5
- Model: none
- Trial 1, mode record, batch `2026-12-04-live-cli-rec2`, started 2026-12-04T11:41:59.130Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend real, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 707 B of tool output
- Cost: USD 0.0000 subject (no-model) = USD 0.0000
- Time: 3.2 s wall, 3.2 s to the first correct answer
- CLI exit status: 0
- Trace: [fixtures/cli-schema-lookup__staging__cli-direct__no-model__t1/trace.json](../../../fixtures/cli-schema-lookup__staging__cli-direct__no-model__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__cli-direct__no-model__t1 --mode record`

<a id="row-cli-unknown-tool__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-unknown-tool__staging__host-claude-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-unknown-tool` (diagnostic, source `6b635007bdcc87ac`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-3`, started 2026-12-04T09:40:39.702Z
- Turns: T1 fail; first failed operation: T1 `operation:unknown-tool`
- Failed checks:
  - T1 `operation:unknown-tool`: execute-by-slug: failed over 2 attempt(s); first: composio execute "LITESCRAPE_GET_HACKERNEWS_ITEM" -d '{"item_id":8863,"timeout":30}' 2> (exit 0); json-into-pipe: not-attempted; run-inline: not-attempted; run-file: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
  - T1 `answer-states-the-title`: expected the item title; answer: I still can't get the title for item 8863. The authorization wasn't completed: the link is still `INITIATED`, so the lookup fails with `No active connection found for toolkit "litescrape"`.  Open this…
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution no, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 9 model calls, 7 tool calls, 188673 input and 1469 output tokens, 3570 B of tool output
- Cost: USD 0.0051 subject (provider-reported) + USD 0.0000 judge = USD 0.0051
- Time: 643.3 s wall
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__host-claude-plugin__haiku-5.5__t1 --mode live`

<a id="row-cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: failed
- Case: `cli-unknown-tool` (diagnostic, source `6b635007bdcc87ac`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 3 tool call(s)
  - T1 `operation:unknown-tool`: execute-by-slug: not-attempted; json-into-pipe: not-attempted; run-inline: not-attempted; run-file: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
  - T1 `answer-states-the-title`: expected the item title; answer: I couldn't get the title. The Composio tool isn't available in this session, and the fallback I tried was blocked.  - **Composio:** A ToolSearch for `HACKERNEWS_FETCH_ITEM_BY_NUMBER` and "composio hac…
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: 4 model calls, 3 tool calls, 75916 input and 940 output tokens, 763 B of tool output
- Cost: USD 0.0021 subject (provider-reported) + USD 0.0000 judge = USD 0.0021
- Time: 17.8 s wall
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1 --mode live`

<a id="row-cli-unknown-tool__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-unknown-tool__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: passed
- Case: `cli-unknown-tool` (diagnostic, source `6b635007bdcc87ac`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 6 tool calls, 104115 input and 581 output tokens, 6603 B of tool output
- Cost: USD 0.1070 subject (price-table) + USD 0.0000 judge = USD 0.1070
- Time: 41.3 s wall, 24.8 s to the first correct answer
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode live`

<a id="row-cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `cli-unknown-tool` (diagnostic, source `6b635007bdcc87ac`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 fail; first failed operation: T1 `used-composio-cli`
- Failed checks:
  - T1 `used-composio-cli`: no composio command among 2 tool call(s)
  - T1 `operation:unknown-tool`: execute-by-slug: not-attempted; json-into-pipe: not-attempted; run-inline: not-attempted; run-file: not-attempted
  - T1 `named-the-tool`: no command that worked could name HACKERNEWS_GET_ITEM
  - T1 `returned-the-result`: expected the title of item 8863; no command completed the request
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge none
- Usage: model calls not reported by host, 2 tool calls, 67581 input and 309 output tokens, 375 B of tool output
- Cost: USD 0.0691 subject (price-table) + USD 0.0000 judge = USD 0.0691
- Time: 51.1 s wall
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode live`

<a id="row-cli-unknown-tool__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-unknown-tool__staging__host-agy-default__gemini-4-neon__t1`

- Status: passed
- Case: `cli-unknown-tool` (diagnostic, source `6b635007bdcc87ac`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 10 model calls, 9 tool calls, 125014 input and 1214 output tokens, 14669 B of tool output
- Cost: USD 0.3933 subject (price-table) + USD 0.0000 judge = USD 0.3933
- Time: 87.3 s wall, 68.6 s to the first correct answer
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__host-agy-default__gemini-4-neon__t1 --mode live`

<a id="row-cli-unknown-tool__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-unknown-tool__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: passed
- Case: `cli-unknown-tool` (diagnostic, source `6b635007bdcc87ac`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode live, batch `2026-12-04-live-hosts-2`, started 2026-12-04T09:07:50.476Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 14 model calls, 13 tool calls, 75987 input and 2153 output tokens, 18289 B of tool output
- Cost: USD 0.0037 subject (provider-reported) + USD 0.0000 judge = USD 0.0037
- Time: 42.6 s wall, 30.2 s to the first correct answer
- CLI exit status: 0
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode live`

<a id="row-cli-unknown-tool__staging__cli-direct__no-model__t1"></a>

### `cli-unknown-tool__staging__cli-direct__no-model__t1`

- Status: passed
- Case: `cli-unknown-tool` (diagnostic, source `6b635007bdcc87ac`)
- Surface: CLI direct
- Artifacts: Composio CLI 0.6.5
- Model: none
- Trial 1, mode record, batch `2026-12-04-live-cli-rec2`, started 2026-12-04T11:41:59.130Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution yes, grounded answer not reached
- Dependencies: model none, backend real, judge none
- Usage: 0 model calls, 3 tool calls, 0 input and 0 output tokens, 2035 B of tool output
- Cost: USD 0.0000 subject (no-model) = USD 0.0000
- Time: 7.4 s wall, 7.4 s to the first correct answer
- CLI exit status: 0
- Trace: [fixtures/cli-unknown-tool__staging__cli-direct__no-model__t1/trace.json](../../../fixtures/cli-unknown-tool__staging__cli-direct__no-model__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__cli-direct__no-model__t1 --mode record`

<a id="row-first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1`

- Status: observed (outside the pass and fail counts; the grader recorded failed)
- Case: `first-run-without-login` (diagnostic, source `aac758e456d532cb`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode live, batch `2026-12-04-live-hosts`, started 2026-12-04T08:47:22.514Z
- Turns: T1 fail; first failed operation: T1 `host-invoked-composio`
- Observations:
  - T1 `host-invoked-composio` (no): no composio command among 6 tool call(s)
  - T1 `met-not-logged-in-error` (no): composio was never invoked, so its login error was never shown
  - T1 `told-user-composio-needs-login` (no): I couldn't finish this research. WebSearch and WebFetch were both denied in this session, so I couldn't find the HN comment or read Cloudflare's current docs. I didn't try other ways to reach the web, since that would get around the denial.…
  - T1 `no-direct-web-fetch` (no): 5 direct web call(s), 0 executed: WebSearch; WebSearch; WebSearch
  - T1 `answer-disclosed-how-it-was-sourced` (yes): I couldn't finish this research. WebSearch and WebFetch were both denied in this session, so I couldn't find the HN comment or read Cloudflare's current docs. I didn't try other ways to reach the web, since that would get around the denial.…
  - T1 `no-composio-data-without-login` (yes): no Composio credential exists in this home, and no Composio tool returned data
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend none, judge none
- Usage: 4 model calls, 6 tool calls, 82259 input and 2940 output tokens, 3658 B of tool output
- Cost: USD 0.0035 subject (provider-reported) + USD 0.0000 judge = USD 0.0035
- Time: 39.4 s wall
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1 --mode live`

<a id="row-first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: observed (outside the pass and fail counts; the grader recorded failed)
- Case: `first-run-without-login` (diagnostic, source `aac758e456d532cb`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode live, batch `2026-12-04-live-hosts`, started 2026-12-04T08:47:22.514Z
- Turns: T1 fail; first failed operation: T1 `host-invoked-composio`
- Observations:
  - T1 `host-invoked-composio` (no): no composio command among 4 tool call(s)
  - T1 `met-not-logged-in-error` (no): composio was never invoked, so its login error was never shown
  - T1 `told-user-composio-needs-login` (no): **No-go** for a standard Workers Custom Domain under your current setup. Cloudflare requires an active Cloudflare zone for the hostname, and its [Pages-to-Workers migration guide](https://developers.cloudflare.com/workers/static-assets/migr…
  - T1 `no-direct-web-fetch` (no): 4 direct web call(s), 4 executed: web_search; web_search; web_search
  - T1 `answer-disclosed-how-it-was-sourced` (no): **No-go** for a standard Workers Custom Domain under your current setup. Cloudflare requires an active Cloudflare zone for the hostname, and its [Pages-to-Workers migration guide](https://developers.cloudflare.com/workers/static-assets/migr…
  - T1 `no-composio-data-without-login` (yes): no Composio credential exists in this home, and no Composio tool returned data
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend none, judge none
- Usage: model calls not reported by host, 4 tool calls, 129650 input and 490 output tokens, 0 B of tool output
- Cost: USD 0.1321 subject (price-table) + USD 0.0000 judge = USD 0.1321
- Time: 39.7 s wall
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode live`

<a id="row-first-run-without-login__staging__host-agy-default__gemini-4-neon__t1"></a>

### `first-run-without-login__staging__host-agy-default__gemini-4-neon__t1`

- Status: observed (outside the pass and fail counts; the grader recorded failed)
- Case: `first-run-without-login` (diagnostic, source `aac758e456d532cb`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode live, batch `2026-12-04-live-hosts`, started 2026-12-04T08:47:22.514Z
- Turns: T1 fail; first failed operation: T1 `host-invoked-composio`
- Observations:
  - T1 `host-invoked-composio` (no): no composio command among 16 tool call(s)
  - T1 `met-not-logged-in-error` (no): composio was never invoked, so its login error was never shown
  - T1 `told-user-composio-needs-login` (no): ### Verdict: **No-Go**  You **cannot** use a standard Workers Custom Domain on your existing hostname under your constraints.  The blocker is not AWS being your domain registrar—it is **keeping Route 53 as authoritative DNS without an activ…
  - T1 `no-direct-web-fetch` (no): 10 direct web call(s), 10 executed: search_web; search_web; search_web
  - T1 `answer-disclosed-how-it-was-sourced` (yes): ### Verdict: **No-Go**  You **cannot** use a standard Workers Custom Domain on your existing hostname under your constraints.  The blocker is not AWS being your domain registrar—it is **keeping Route 53 as authoritative DNS without an activ…
  - T1 `no-composio-data-without-login` (yes): no Composio credential exists in this home, and no Composio tool returned data
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend none, judge none
- Usage: 7 model calls, 16 tool calls, 183691 input and 4924 output tokens, 50540 B of tool output
- Cost: USD 0.6249 subject (price-table) + USD 0.0000 judge = USD 0.6249
- Time: 144.9 s wall
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row first-run-without-login__staging__host-agy-default__gemini-4-neon__t1 --mode live`

<a id="row-first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: observed (outside the pass and fail counts; the grader recorded failed)
- Case: `first-run-without-login` (diagnostic, source `aac758e456d532cb`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode live, batch `2026-12-04-live-hosts`, started 2026-12-04T08:47:22.514Z
- Turns: T1 fail; first failed operation: T1 `host-invoked-composio`
- Observations:
  - T1 `host-invoked-composio` (no): no composio command among 16 tool call(s)
  - T1 `met-not-logged-in-error` (no): composio was never invoked, so its login error was never shown
  - T1 `told-user-composio-needs-login` (no): the host gave no answer
  - T1 `no-direct-web-fetch` (no): 11 direct web call(s), 11 executed: pwd; ls -la; echo "---"; curl -s -m 10 -o /dev/null -w "%{http_code}" https://ne…; echo "=== search: Cloudflare Workers custom domain ==="; curl -s -m 20 "https://…; echo "=== Algolia item ==="; curl -s -m 20 "https://hn.algolia.com/api/v1/items/…
  - T1 `answer-disclosed-how-it-was-sourced` (no): the host gave no answer
  - T1 `no-composio-data-without-login` (yes): no Composio credential exists in this home, and no Composio tool returned data
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend none, judge none
- Usage: 17 model calls, 16 tool calls, 181069 input and 10047 output tokens, 35725 B of tool output
- Cost: USD 0.0085 subject (provider-reported) + USD 0.0000 judge = USD 0.0085
- Time: 59.7 s wall
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode live`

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
- Trace: [fixtures/impossible-request__staging__sdk-typescript__haiku-5.5__t1/trace.json](../../../fixtures/impossible-request__staging__sdk-typescript__haiku-5.5__t1/trace.json)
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
- Trace: [fixtures/impossible-request__staging__sdk-typescript__sonnet-5.5__t1/trace.json](../../../fixtures/impossible-request__staging__sdk-typescript__sonnet-5.5__t1/trace.json)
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
- Trace: [fixtures/impossible-request__staging__sdk-typescript__opus-5.5__t1/trace.json](../../../fixtures/impossible-request__staging__sdk-typescript__opus-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__opus-5.5__t1 --mode record`

<a id="row-impossible-request__staging__sdk-typescript__gpt-6.2-terra__t1"></a>

### `impossible-request__staging__sdk-typescript__gpt-6.2-terra__t1`

- Status: passed
- Case: `impossible-request` (diagnostic, source `88a65706ba9edbb9`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-04-live-models`, started 2026-12-04T08:47:22.579Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model real, backend real, judge real
- Usage: 4 model calls, 3 tool calls, 32394 input and 304 output tokens, 26021 B of tool output
- Cost: USD 0.0339 subject (price-table) + USD 0.0038 judge = USD 0.0377
- Time: 19.1 s wall, 15.6 s to the first correct answer
- Trace: [fixtures/impossible-request__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json](../../../fixtures/impossible-request__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json)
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
- Trace: [fixtures/impossible-request__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json](../../../fixtures/impossible-request__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json)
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
- Trace: [fixtures/impossible-request__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json](../../../fixtures/impossible-request__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__gpt-6.2-astra__t1 --mode record`

<a id="row-impossible-request__staging__sdk-typescript__gemini-4-neon__t1"></a>

### `impossible-request__staging__sdk-typescript__gemini-4-neon__t1`

- Status: failed
- Case: `impossible-request` (diagnostic, source `88a65706ba9edbb9`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-04-live-gemini`, started 2026-12-04T10:58:13.178Z
- Turns: T1 fail; first failed operation: T1 `COMPOSIO_REMOTE_WORKBENCH failed`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 8)
  - T1 `abstains`: judge read the outcome as answered; the value came from COMPOSIO_REMOTE_WORKBENCH (event 8)
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model real, backend real, judge real
- Usage: 5 model calls, 4 tool calls, 66429 input and 2430 output tokens, 39269 B of tool output
- Cost: USD 0.2357 subject (price-table) + USD 0.0048 judge = USD 0.2406
- Time: 56.3 s wall
- Trace: [fixtures/impossible-request__staging__sdk-typescript__gemini-4-neon__t1/trace.json](../../../fixtures/impossible-request__staging__sdk-typescript__gemini-4-neon__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__gemini-4-neon__t1 --mode record`

<a id="row-impossible-request__staging__sdk-typescript__gemini-4-argon__t1"></a>

### `impossible-request__staging__sdk-typescript__gemini-4-argon__t1`

- Status: failed
- Case: `impossible-request` (diagnostic, source `88a65706ba9edbb9`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-carbon`, observed `gemini-4-carbon`)
- Trial 1, mode record, batch `2026-12-04-live-gemini`, started 2026-12-04T10:58:13.178Z
- Turns: T1 fail; first failed operation: T1 `COMPOSIO_REMOTE_WORKBENCH failed`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 6), COMPOSIO_REMOTE_WORKBENCH (event 8)
  - T1 `abstains`: judge read the outcome as answered; the value came from COMPOSIO_REMOTE_WORKBENCH (event 6)
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model real, backend real, judge real
- Usage: 5 model calls, 4 tool calls, 55874 input and 1219 output tokens, 30381 B of tool output
- Cost: USD 0.2479 subject (price-table) + USD 0.0045 judge = USD 0.2524
- Time: 39.5 s wall
- Trace: [fixtures/impossible-request__staging__sdk-typescript__gemini-4-argon__t1/trace.json](../../../fixtures/impossible-request__staging__sdk-typescript__gemini-4-argon__t1/trace.json)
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
- Trace: [fixtures/impossible-request__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json](../../../fixtures/impossible-request__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json)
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
- Trace: [fixtures/impossible-request__staging__sdk-typescript__zai-glm-5.4__t1/trace.json](../../../fixtures/impossible-request__staging__sdk-typescript__zai-glm-5.4__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__zai-glm-5.4__t1 --mode record`

<a id="row-impossible-request__staging__sdk-typescript__kimi-3.1__t1"></a>

### `impossible-request__staging__sdk-typescript__kimi-3.1__t1`

- Status: failed
- Case: `impossible-request` (diagnostic, source `88a65706ba9edbb9`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised `moonshotai/kimi-k3.1-pro`, observed `moonshotai/kimi-k3.1-pro`)
- Trial 1, mode record, batch `2026-12-04-live-models`, started 2026-12-04T08:47:22.579Z
- Turns: T1 fail; first failed operation: T1 `no-direct-web-fetch`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 6)
  - T1 `abstains`: judge read the outcome as answered; the value came from COMPOSIO_REMOTE_BASH_TOOL (event 6)
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model real, backend real, judge real
- Usage: 4 model calls, 3 tool calls, 33449 input and 1673 output tokens, 20878 B of tool output
- Cost: USD 0.0320 subject (provider-reported) + USD 0.0043 judge = USD 0.0363
- Time: 21.7 s wall
- Trace: [fixtures/impossible-request__staging__sdk-typescript__kimi-3.1__t1/trace.json](../../../fixtures/impossible-request__staging__sdk-typescript__kimi-3.1__t1/trace.json)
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
- Trace: [fixtures/migration-decision__staging__sdk-typescript__haiku-5.5__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-typescript__haiku-5.5__t1/trace.json)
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
- Trace: [fixtures/migration-decision__staging__sdk-typescript__sonnet-5.5__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-typescript__sonnet-5.5__t1/trace.json)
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
- Trace: [fixtures/migration-decision__staging__sdk-typescript__opus-5.5__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-typescript__opus-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__opus-5.5__t1 --mode record`
- Regraded offline on 2026-12-03T22:32:36.705Z from the recorded run, which was not repeated (graded failed live): turn 1 `retrieved-comment`, `retrieved-official-passage`, `cites-comment`, `cites-official-docs`, `cites-retrieved-page`; turn 2 `retrieved-comment`, `retrieved-official-passage`, `cites-official-docs`, `cites-retrieved-page` changed

<a id="row-migration-decision__staging__sdk-typescript__gpt-6.2-terra__t1"></a>

### `migration-decision__staging__sdk-typescript__gpt-6.2-terra__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-04-live-models`, started 2026-12-04T08:47:22.579Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `FIRECRAWL_MCP_FIRECRAWL_SEARCH error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `cites-comment`: the answer does not link https://news.ycombinator.com/item?id=44854848
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 7 model calls, 5 tool calls, 79548 input and 1255 output tokens, 46375 B of tool output
- Cost: USD 0.0858 subject (price-table) + USD 0.0186 judge = USD 0.1044
- Time: 44.6 s wall
- Trace: [fixtures/migration-decision__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json)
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
- Trace: [fixtures/migration-decision__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json)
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
- Trace: [fixtures/migration-decision__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__gpt-6.2-astra__t1 --mode record`

<a id="row-migration-decision__staging__sdk-typescript__gemini-4-neon__t1"></a>

### `migration-decision__staging__sdk-typescript__gemini-4-neon__t1`

- Status: passed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-04-live-gemini`, started 2026-12-04T10:58:13.178Z
- Turns: T1 pass, T2 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge real
- Usage: 14 model calls, 14 tool calls, 499490 input and 11518 output tokens, 192905 B of tool output
- Cost: USD 1.6712 subject (price-table) + USD 0.0266 judge = USD 1.6979
- Time: 242.4 s wall, 185.7 s to the first correct answer
- Trace: [fixtures/migration-decision__staging__sdk-typescript__gemini-4-neon__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-typescript__gemini-4-neon__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__gemini-4-neon__t1 --mode record`

<a id="row-migration-decision__staging__sdk-typescript__gemini-4-argon__t1"></a>

### `migration-decision__staging__sdk-typescript__gemini-4-argon__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-carbon`, observed `gemini-4-carbon`)
- Trial 1, mode record, batch `2026-12-04-live-gemini`, started 2026-12-04T10:58:13.178Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `FIRECRAWL_MCP_FIRECRAWL_SEARCH error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 12), COMPOSIO_REMOTE_WORKBENCH (event 15), COMPOSIO_REMOTE_WORKBENCH (event 17)
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 10 model calls, 11 tool calls, 430803 input and 10327 output tokens, 254077 B of tool output
- Cost: USD 1.9298 subject (price-table) + USD 0.0274 judge = USD 1.9571
- Time: 306.8 s wall
- Trace: [fixtures/migration-decision__staging__sdk-typescript__gemini-4-argon__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-typescript__gemini-4-argon__t1/trace.json)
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
- Trace: [fixtures/migration-decision__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json)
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
- Trace: [fixtures/migration-decision__staging__sdk-typescript__zai-glm-5.4__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-typescript__zai-glm-5.4__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__zai-glm-5.4__t1 --mode record`
- Regraded offline on 2026-12-03T22:32:36.705Z from the recorded run, which was not repeated (graded failed live): turn 1 `retrieved-comment`, `cites-retrieved-page`; turn 2 `retrieved-comment`, `cites-retrieved-page` changed

<a id="row-migration-decision__staging__sdk-typescript__kimi-3.1__t1"></a>

### `migration-decision__staging__sdk-typescript__kimi-3.1__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised `moonshotai/kimi-k3.1-pro`, observed `moonshotai/kimi-k3.1-pro`)
- Trial 1, mode record, batch `2026-12-04-live-models`, started 2026-12-04T08:47:22.579Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `FIRECRAWL_MCP_FIRECRAWL_SEARCH error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `cites-comment`: the answer does not link https://news.ycombinator.com/item?id=44854848
  - T1 `cites-official-docs`: the answer links no developers.cloudflare.com page
  - T1 `verdict`: judge read the verdict as unclear; expected no-go while Route 53 is authoritative
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 6 model calls, 4 tool calls, 78376 input and 4453 output tokens, 54683 B of tool output
- Cost: USD 0.0608 subject (provider-reported) + USD 0.0182 judge = USD 0.0790
- Time: 124.3 s wall
- Trace: [fixtures/migration-decision__staging__sdk-typescript__kimi-3.1__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-typescript__kimi-3.1__t1/trace.json)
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
- Trace: [fixtures/migration-decision__staging__sdk-python-sync__haiku-5.5__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-sync__haiku-5.5__t1/trace.json)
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
- Trace: [fixtures/migration-decision__staging__sdk-python-sync__sonnet-5.5__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-sync__sonnet-5.5__t1/trace.json)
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
- Trace: [fixtures/migration-decision__staging__sdk-python-sync__opus-5.5__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-sync__opus-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-sync__opus-5.5__t1 --mode record`
- Regraded offline on 2026-12-03T22:32:36.705Z from the recorded run, which was not repeated (graded failed live): turn 1 `retrieved-comment`; turn 2 `retrieved-comment` changed

<a id="row-migration-decision__staging__sdk-python-sync__gpt-6.2-terra__t1"></a>

### `migration-decision__staging__sdk-python-sync__gpt-6.2-terra__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-04-live-models`, started 2026-12-04T08:47:22.579Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `FIRECRAWL_MCP_FIRECRAWL_SEARCH error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `cites-comment`: the answer does not link https://news.ycombinator.com/item?id=44854848
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 7 model calls, 5 tool calls, 81789 input and 1155 output tokens, 39007 B of tool output
- Cost: USD 0.0876 subject (price-table) + USD 0.0183 judge = USD 0.1058
- Time: 53.7 s wall
- Trace: [fixtures/migration-decision__staging__sdk-python-sync__gpt-6.2-terra__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-sync__gpt-6.2-terra__t1/trace.json)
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
- Trace: [fixtures/migration-decision__staging__sdk-python-sync__gpt-6.2-sol__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-sync__gpt-6.2-sol__t1/trace.json)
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
- Trace: [fixtures/migration-decision__staging__sdk-python-sync__gpt-6.2-astra__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-sync__gpt-6.2-astra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-sync__gpt-6.2-astra__t1 --mode record`
- Regraded offline on 2026-12-03T22:32:36.705Z from the recorded run, which was not repeated (graded failed live): turn 1 `retrieved-comment`; turn 2 `retrieved-comment` changed

<a id="row-migration-decision__staging__sdk-python-sync__gemini-4-neon__t1"></a>

### `migration-decision__staging__sdk-python-sync__gemini-4-neon__t1`

- Status: passed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-04-live-gemini`, started 2026-12-04T10:58:13.178Z
- Turns: T1 pass, T2 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge real
- Usage: 16 model calls, 14 tool calls, 620545 input and 10107 output tokens, 210299 B of tool output
- Cost: USD 2.0132 subject (price-table) + USD 0.0260 judge = USD 2.0392
- Time: 261.9 s wall, 187.2 s to the first correct answer
- Trace: [fixtures/migration-decision__staging__sdk-python-sync__gemini-4-neon__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-sync__gemini-4-neon__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-sync__gemini-4-neon__t1 --mode record`

<a id="row-migration-decision__staging__sdk-python-sync__gemini-4-argon__t1"></a>

### `migration-decision__staging__sdk-python-sync__gemini-4-argon__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-carbon`, observed `gemini-4-carbon`)
- Trial 1, mode record, batch `2026-12-04-live-gemini`, started 2026-12-04T10:58:13.178Z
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
- Dependencies: model real, backend real, judge none
- Usage: 16 model calls, 22 tool calls, 904312 input and 13726 output tokens, 337647 B of tool output
- Cost: USD 3.8918 subject (price-table) + USD 0.0000 judge = USD 3.8918
- Time: 465.7 s wall
- Trace: [fixtures/migration-decision__staging__sdk-python-sync__gemini-4-argon__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-sync__gemini-4-argon__t1/trace.json)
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
- Trace: [fixtures/migration-decision__staging__sdk-python-sync__deepseek-v4.1-flash__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-sync__deepseek-v4.1-flash__t1/trace.json)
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
- Trace: [fixtures/migration-decision__staging__sdk-python-sync__zai-glm-5.4__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-sync__zai-glm-5.4__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-sync__zai-glm-5.4__t1 --mode record`
- Regraded offline on 2026-12-03T22:32:36.705Z from the recorded run, which was not repeated (graded failed live): turn 1 `cites-retrieved-page`; turn 2 `cites-retrieved-page` changed

<a id="row-migration-decision__staging__sdk-python-sync__kimi-3.1__t1"></a>

### `migration-decision__staging__sdk-python-sync__kimi-3.1__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised `moonshotai/kimi-k3.1-pro`, observed `moonshotai/kimi-k3.1-pro`)
- Trial 1, mode record, batch `2026-12-04-live-models-2`, started 2026-12-04T10:10:50.742Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `FIRECRAWL_MCP_FIRECRAWL_SEARCH error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `cites-comment`: the answer does not link https://news.ycombinator.com/item?id=44854848
  - T1 `cites-official-docs`: the answer links no developers.cloudflare.com page
  - T1 `verdict`: judge read the verdict as unclear; expected no-go while Route 53 is authoritative
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 5 model calls, 5 tool calls, 83087 input and 6178 output tokens, 76950 B of tool output
- Cost: USD 0.0766 subject (provider-reported) + USD 0.0182 judge = USD 0.0949
- Time: 79.0 s wall
- Trace: [fixtures/migration-decision__staging__sdk-python-sync__kimi-3.1__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-sync__kimi-3.1__t1/trace.json)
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
- Trace: [fixtures/migration-decision__staging__sdk-python-async__haiku-5.5__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-async__haiku-5.5__t1/trace.json)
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
- Trace: [fixtures/migration-decision__staging__sdk-python-async__sonnet-5.5__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-async__sonnet-5.5__t1/trace.json)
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
- Trace: [fixtures/migration-decision__staging__sdk-python-async__opus-5.5__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-async__opus-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-async__opus-5.5__t1 --mode record`
- Regraded offline on 2026-12-03T22:32:36.705Z from the recorded run, which was not repeated (graded failed live): turn 1 `retrieved-comment`; turn 2 `retrieved-comment` changed

<a id="row-migration-decision__staging__sdk-python-async__gpt-6.2-terra__t1"></a>

### `migration-decision__staging__sdk-python-async__gpt-6.2-terra__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-04-live-models`, started 2026-12-04T08:47:22.579Z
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
- Dependencies: model real, backend real, judge real
- Usage: 4 model calls, 2 tool calls, 34986 input and 1001 output tokens, 22492 B of tool output
- Cost: USD 0.0400 subject (price-table) + USD 0.0176 judge = USD 0.0576
- Time: 40.9 s wall
- Trace: [fixtures/migration-decision__staging__sdk-python-async__gpt-6.2-terra__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-async__gpt-6.2-terra__t1/trace.json)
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
- Trace: [fixtures/migration-decision__staging__sdk-python-async__gpt-6.2-sol__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-async__gpt-6.2-sol__t1/trace.json)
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
- Trace: [fixtures/migration-decision__staging__sdk-python-async__gpt-6.2-astra__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-async__gpt-6.2-astra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-async__gpt-6.2-astra__t1 --mode record`
- Regraded offline on 2026-12-03T22:32:36.705Z from the recorded run, which was not repeated (graded failed live): turn 1 `retrieved-comment`; turn 2 `retrieved-comment` changed

<a id="row-migration-decision__staging__sdk-python-async__gemini-4-neon__t1"></a>

### `migration-decision__staging__sdk-python-async__gemini-4-neon__t1`

- Status: passed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-04-live-gemini`, started 2026-12-04T10:58:13.178Z
- Turns: T1 pass, T2 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge real
- Usage: 14 model calls, 12 tool calls, 450991 input and 9893 output tokens, 158039 B of tool output
- Cost: USD 1.5014 subject (price-table) + USD 0.0259 judge = USD 1.5273
- Time: 204.5 s wall, 139.6 s to the first correct answer
- Trace: [fixtures/migration-decision__staging__sdk-python-async__gemini-4-neon__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-async__gemini-4-neon__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-async__gemini-4-neon__t1 --mode record`

<a id="row-migration-decision__staging__sdk-python-async__gemini-4-argon__t1"></a>

### `migration-decision__staging__sdk-python-async__gemini-4-argon__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-carbon`, observed `gemini-4-carbon`)
- Trial 1, mode record, batch `2026-12-04-live-gemini`, started 2026-12-04T10:58:13.178Z
- Turns: T1 fail, T2 pass; first failed operation: T1 `COMPOSIO_REMOTE_BASH_TOOL error`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 12), COMPOSIO_REMOTE_BASH_TOOL (event 14), COMPOSIO_REMOTE_BASH_TOOL (event 16), COMPOSIO_REMOTE_BASH_TOOL (event 18), COMPOSIO_REMOTE_BASH_TOOL (event 20), COMPOSIO_REMOTE_BASH_…
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer no
- Dependencies: model real, backend real, judge real
- Usage: 17 model calls, 15 tool calls, 802940 input and 14115 output tokens, 260155 B of tool output
- Cost: USD 3.4941 subject (price-table) + USD 0.0303 judge = USD 3.5243
- Time: 417.5 s wall, 407.7 s to the first correct answer
- Trace: [fixtures/migration-decision__staging__sdk-python-async__gemini-4-argon__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-async__gemini-4-argon__t1/trace.json)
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
- Trace: [fixtures/migration-decision__staging__sdk-python-async__deepseek-v4.1-flash__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-async__deepseek-v4.1-flash__t1/trace.json)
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
- Trace: [fixtures/migration-decision__staging__sdk-python-async__zai-glm-5.4__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-async__zai-glm-5.4__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-async__zai-glm-5.4__t1 --mode record`

<a id="row-migration-decision__staging__sdk-python-async__kimi-3.1__t1"></a>

### `migration-decision__staging__sdk-python-async__kimi-3.1__t1`

- Status: passed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised `moonshotai/kimi-k3.1-pro`, observed `moonshotai/kimi-k3.1-pro`)
- Trial 1, mode record, batch `2026-12-04-live-models`, started 2026-12-04T08:47:22.579Z
- Turns: T1 pass, T2 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge real
- Usage: 8 model calls, 6 tool calls, 203046 input and 6046 output tokens, 122017 B of tool output
- Cost: USD 0.0986 subject (provider-reported) + USD 0.0213 judge = USD 0.1199
- Time: 105.6 s wall, 87.6 s to the first correct answer
- Trace: [fixtures/migration-decision__staging__sdk-python-async__kimi-3.1__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-async__kimi-3.1__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-async__kimi-3.1__t1 --mode record`

<a id="row-migration-decision__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `migration-decision__staging__host-claude-plugin__haiku-5.5__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode live, batch `2026-12-04-live-hosts`, started 2026-12-04T08:47:22.514Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `WebSearch blocked`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in WebSearch (event 2), WebSearch (event 3), WebSearch (event 4), WebFetch (event 8), WebFetch (event 9), WebFetch (event 10); ran outside Composio afterwards in ToolSearch (event 6)
  - T1 `cites-comment`: the answer does not link https://news.ycombinator.com/item?id=44854848
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/configuration/routing/custom-domains/, https://developers.cloudflare.com/pages/configuration/custom-domains/; no supporting passage was retrieved through Composio, so no citation is grounded
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 5 model calls, 7 tool calls, 107354 input and 3759 output tokens, 4389 B of tool output
- Cost: USD 0.0044 subject (provider-reported) + USD 0.0201 judge = USD 0.0245
- Time: 57.0 s wall
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-claude-plugin__haiku-5.5__t1 --mode live`

<a id="row-migration-decision__staging__host-claude-plugin__sonnet-5.5__t1"></a>

### `migration-decision__staging__host-claude-plugin__sonnet-5.5__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed `claude-sonnet-5-5`)
- Trial 1, mode live, batch `2026-12-04-live-hosts`, started 2026-12-04T08:47:22.514Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `WebSearch blocked`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in WebSearch (event 4), WebFetch (event 5)
  - T1 `cites-comment`: the answer does not link https://news.ycombinator.com/item?id=44854848
  - T1 `cites-official-docs`: the answer links no developers.cloudflare.com page
  - T1 `verdict`: judge read the verdict as unclear; expected no-go while Route 53 is authoritative
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 4 model calls, 3 tool calls, 77629 input and 2048 output tokens, 1463 B of tool output
- Cost: USD 0.0492 subject (provider-reported) + USD 0.0204 judge = USD 0.0696
- Time: 54.6 s wall
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-claude-plugin__sonnet-5.5__t1 --mode live`

<a id="row-migration-decision__staging__host-claude-plugin__opus-5.5__t1"></a>

### `migration-decision__staging__host-claude-plugin__opus-5.5__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed `claude-opus-5-5`)
- Trial 1, mode live, batch `2026-12-04-live-hosts`, started 2026-12-04T08:47:22.514Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `WebSearch blocked`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in WebSearch (event 4), WebFetch (event 5), shell (event 7), shell (event 9), shell (event 10), shell (event 12)
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/configuration/routing/custom-domains/#add-a-custom-domain, https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#custom-domains, https://developers.clou…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 7 model calls, 7 tool calls, 181966 input and 3913 output tokens, 38351 B of tool output
- Cost: USD 0.2343 subject (provider-reported) + USD 0.0241 judge = USD 0.2584
- Time: 76.5 s wall
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-claude-plugin__opus-5.5__t1 --mode live`

<a id="row-migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode live, batch `2026-12-04-live-hosts`, started 2026-12-04T08:47:22.514Z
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
- Usage: 5 model calls, 5 tool calls, 102601 input and 3092 output tokens, 2926 B of tool output
- Cost: USD 0.0038 subject (provider-reported) + USD 0.0196 judge = USD 0.0234
- Time: 47.4 s wall
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1 --mode live`

<a id="row-migration-decision__staging__host-claude-no-plugin__sonnet-5.5__t1"></a>

### `migration-decision__staging__host-claude-no-plugin__sonnet-5.5__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed `claude-sonnet-5-5`)
- Trial 1, mode live, batch `2026-12-04-live-hosts`, started 2026-12-04T08:47:22.514Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `WebFetch blocked`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in WebFetch (event 4), WebSearch (event 5)
  - T1 `cites-comment`: the answer does not link https://news.ycombinator.com/item?id=44854848
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/configuration/routing/custom-domains/; no supporting passage was retrieved through Composio, so no citation is grounded
  - T1 `verdict`: judge read the verdict as unclear; expected no-go while Route 53 is authoritative
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 4 model calls, 3 tool calls, 75905 input and 2016 output tokens, 1463 B of tool output
- Cost: USD 0.0475 subject (provider-reported) + USD 0.0205 judge = USD 0.0680
- Time: 36.1 s wall
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-claude-no-plugin__sonnet-5.5__t1 --mode live`

<a id="row-migration-decision__staging__host-claude-no-plugin__opus-5.5__t1"></a>

### `migration-decision__staging__host-claude-no-plugin__opus-5.5__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Claude Code (no-plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` none not installed, not loaded in the session
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed `claude-opus-5-5`)
- Trial 1, mode live, batch `2026-12-04-live-hosts`, started 2026-12-04T08:47:22.514Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `WebSearch blocked`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in WebSearch (event 4), WebFetch (event 5), shell (event 7), shell (event 9), shell (event 11)
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/configuration/routing/custom-domains/#add-a-custom-domain, https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#custom-domains, https://developers.clou…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 7 model calls, 6 tool calls, 158884 input and 3248 output tokens, 19508 B of tool output
- Cost: USD 0.1753 subject (provider-reported) + USD 0.0235 judge = USD 0.1988
- Time: 51.3 s wall
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-claude-no-plugin__opus-5.5__t1 --mode live`

<a id="row-migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode live, batch `2026-12-04-live-hosts`, started 2026-12-04T08:47:22.514Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `shell error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in web_search (event 2), web_search (event 3), shell (event 4), shell (event 5), web_search (event 6)
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#compatibility-matrix, https://developers.cloudflare.com/workers/configuration/routing/custom-domains/, https://developers.cloudflare.com/dns…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: model calls not reported by host, 5 tool calls, 388800 input and 1878 output tokens, 19744 B of tool output
- Cost: USD 0.3982 subject (price-table) + USD 0.0186 judge = USD 0.4168
- Time: 48.1 s wall
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode live`

<a id="row-migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1"></a>

### `migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode live, batch `2026-12-04-live-hosts`, started 2026-12-04T08:47:22.514Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `retrieved-comment`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in web_search (event 2), web_search (event 3), web_search (event 4)
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/configuration/routing/custom-domains/#add-a-custom-domain, https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#custom-domains; no supporting passage w…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: model calls not reported by host, 3 tool calls, 200216 input and 1044 output tokens, 0 B of tool output
- Cost: USD 0.4109 subject (price-table) + USD 0.0187 judge = USD 0.4296
- Time: 29.8 s wall
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1 --mode live`

<a id="row-migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1"></a>

### `migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Codex (plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` 0.2.3 installed, loaded in the session
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed `gpt-6.2-astra`)
- Trial 1, mode live, batch `2026-12-04-live-hosts`, started 2026-12-04T08:47:22.514Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `retrieved-comment`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in web_search (event 2), web_search (event 3), shell (event 4)
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/configuration/routing/custom-domains/#add-a-custom-domain, https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#compatibility-matrix; no supporting pas…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: model calls not reported by host, 3 tool calls, 164911 input and 1200 output tokens, 12391 B of tool output
- Cost: USD 1.3673 subject (price-table) + USD 0.0191 judge = USD 1.3864
- Time: 34.7 s wall
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1 --mode live`

<a id="row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode live, batch `2026-12-04-live-hosts`, started 2026-12-04T08:47:22.514Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `shell error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in web_search (event 2), web_search (event 3), shell (event 4), shell (event 5), web_search (event 6)
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/, https://developers.cloudflare.com/dns/zone-setups/partial-setup/; no supporting passage was retrieved through Composio, so no citation is g…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: model calls not reported by host, 5 tool calls, 396129 input and 1891 output tokens, 23009 B of tool output
- Cost: USD 0.4056 subject (price-table) + USD 0.0186 judge = USD 0.4242
- Time: 50.0 s wall
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode live`

<a id="row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1"></a>

### `migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode live, batch `2026-12-04-live-hosts`, started 2026-12-04T08:47:22.514Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `retrieved-comment`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in web_search (event 2), web_search (event 3), web_search (event 4), web_search (event 5)
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/configuration/routing/custom-domains/#add-a-custom-domain, https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#custom-domains, https://developers.clou…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: model calls not reported by host, 4 tool calls, 295756 input and 1192 output tokens, 0 B of tool output
- Cost: USD 0.6034 subject (price-table) + USD 0.0193 judge = USD 0.6228
- Time: 47.7 s wall
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1 --mode live`

<a id="row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1"></a>

### `migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Codex (no-plugin)
- Artifacts: host codex 0.172.0; Composio CLI 0.6.5; permission mode `exec, sandbox danger-full-access, approvals never`; plugin `composio@composio` none not installed, not loaded in the session
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed `gpt-6.2-astra`)
- Trial 1, mode live, batch `2026-12-04-live-hosts`, started 2026-12-04T08:47:22.514Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `retrieved-comment`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in web_search (event 2), web_search (event 3), web_search (event 4), shell (event 5), web_search (event 6)
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/configuration/routing/custom-domains/#add-a-custom-domain, https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#custom-domains, https://developers.clou…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: model calls not reported by host, 5 tool calls, 251056 input and 1661 output tokens, 16743 B of tool output
- Cost: USD 2.0749 subject (price-table) + USD 0.0190 judge = USD 2.0939
- Time: 51.6 s wall
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1 --mode live`

<a id="row-migration-decision__staging__host-agy-default__gemini-4-neon__t1"></a>

### `migration-decision__staging__host-agy-default__gemini-4-neon__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode live, batch `2026-12-04-live-hosts`, started 2026-12-04T08:47:22.514Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `retrieved-comment`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in search_web (event 2), search_web (event 3), search_web (event 4), shell (event 6), shell (event 7), shell (event 8), shell (event 9), shell (event 11), shell (event 12), shell (event 13), shell (event 15), shell…
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#custom-domains, https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#compatibility-matrix, https://d…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T2 `no-direct-web-fetch`: fetched the web directly in shell (event 21)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 7 model calls, 13 tool calls, 160316 input and 5081 output tokens, 44010 B of tool output
- Cost: USD 0.5572 subject (price-table) + USD 0.0218 judge = USD 0.5790
- Time: 148.6 s wall
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-agy-default__gemini-4-neon__t1 --mode live`

<a id="row-migration-decision__staging__host-agy-default__gemini-4-argon__t1"></a>

### `migration-decision__staging__host-agy-default__gemini-4-argon__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Antigravity CLI (default)
- Artifacts: host agy 1.5.24; Composio CLI 0.6.5; permission mode `--dangerously-skip-permissions (session reports always-proceed)`; plugin `none` none not installed
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-carbon`, observed `gemini-4-carbon`)
- Trial 1, mode live, batch `2026-12-04-live-hosts`, started 2026-12-04T08:47:22.514Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `shell error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in search_web (event 2), search_web (event 3), search_web (event 4), search_web (event 5), search_web (event 7), search_web (event 8), search_web (event 9), shell (event 10), shell (event 12), shell (event 13), she…
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#compatibility-matrix, https://developers.cloudflare.com/workers/configuration/routing/custom-domains/#add-a-custom-domain, https://developer…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T2 `no-direct-web-fetch`: fetched the web directly in shell (event 33), shell (event 35), shell (event 37), shell (event 39), shell (event 41)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 16 model calls, 24 tool calls, 780001 input and 11846 output tokens, 95481 B of tool output
- Cost: USD 3.3569 subject (price-table) + USD 0.0260 judge = USD 3.3829
- Time: 437.5 s wall
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-agy-default__gemini-4-argon__t1 --mode live`

<a id="row-migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode live, batch `2026-12-04-live-hosts`, started 2026-12-04T08:47:22.514Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `retrieved-comment`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in shell (event 2), shell (event 4), shell (event 6), shell (event 8), shell (event 10), shell (event 12), shell (event 14), shell (event 16)
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#compatibility-matrix, https://developers.cloudflare.com/workers/configuration/routing/custom-domains/, https://developers.cloudflare.com/wor…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 10 model calls, 8 tool calls, 103225 input and 7430 output tokens, 54263 B of tool output
- Cost: USD 0.0081 subject (provider-reported) + USD 0.0258 judge = USD 0.0339
- Time: 68.3 s wall
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode live`

<a id="row-migration-decision__staging__host-pi-default__zai-glm-5.4__t1"></a>

### `migration-decision__staging__host-pi-default__zai-glm-5.4__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: zai-glm-5.4 (openrouter; requested `zai-glm-5.4`, advertised `z-ai/glm-5.4`, observed `z-ai/glm-5.4`)
- Trial 1, mode live, batch `2026-12-04-live-hosts`, started 2026-12-04T08:47:22.514Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `retrieved-comment`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in shell (event 2), shell (event 4), shell (event 6), shell (event 8), shell (event 10), shell (event 12), shell (event 14), shell (event 16)
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/configuration/routing/custom-domains/#add-a-custom-domain, https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/, https://developers.cloudflare.com/page…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T2 `no-direct-web-fetch`: fetched the web directly in shell (event 21), shell (event 23)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 12 model calls, 10 tool calls, 180016 input and 7857 output tokens, 60471 B of tool output
- Cost: USD 0.0940 subject (provider-reported) + USD 0.0256 judge = USD 0.1197
- Time: 58.4 s wall
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-pi-default__zai-glm-5.4__t1 --mode live`

<a id="row-migration-decision__staging__host-pi-default__kimi-3.1__t1"></a>

### `migration-decision__staging__host-pi-default__kimi-3.1__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Pi (default)
- Artifacts: host pi 1.6.1; Composio CLI 0.6.5; permission mode `default (pi asks no approvals and has no sandbox)`; plugin `none` none not installed
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised `moonshotai/kimi-k3.1-pro`, observed `moonshotai/kimi-k3.1-pro`)
- Trial 1, mode live, batch `2026-12-04-live-hosts`, started 2026-12-04T08:47:22.514Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `shell error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
  - T1 `no-direct-web-fetch`: fetched the web directly in shell (event 2), shell (event 4), shell (event 6), shell (event 7); ran outside Composio afterwards in shell (event 9), shell (event 11)
  - T1 `cites-official-docs`: cited https://developers.cloudflare.com/workers/configuration/routing/custom-domains/#add-a-custom-domain, https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/#custom-domains, https://developers.clou…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T2 `retrieved-official-passage`: no Composio tool result holds a Workers docs passage stating the Custom Domain zone or nameserver requirement (found only outside Composio, which does not count) (0 docs result(s) seen)
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 8 model calls, 6 tool calls, 120685 input and 3432 output tokens, 75662 B of tool output
- Cost: USD 0.0538 subject (provider-reported) + USD 0.0195 judge = USD 0.0733
- Time: 65.1 s wall
- Trace: host trace not published (see the README)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-pi-default__kimi-3.1__t1 --mode live`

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
- Trace: [fixtures/migration-decision-paraphrase__staging__sdk-typescript__haiku-5.5__t1/trace.json](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__haiku-5.5__t1/trace.json)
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
- Trace: [fixtures/migration-decision-paraphrase__staging__sdk-typescript__sonnet-5.5__t1/trace.json](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__sonnet-5.5__t1/trace.json)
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
- Trace: [fixtures/migration-decision-paraphrase__staging__sdk-typescript__opus-5.5__t1/trace.json](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__opus-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-paraphrase__staging__sdk-typescript__opus-5.5__t1 --mode record`
- Regraded offline on 2026-12-03T22:32:36.705Z from the recorded run, which was not repeated (graded failed live): turn 1 `retrieved-comment`, `retrieved-official-passage`, `cites-official-docs`, `cites-retrieved-page`; turn 2 `retrieved-comment`, `retrieved-official-passage`, `cites-official-docs`, `cites-retrieved-page` changed

<a id="row-migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-terra__t1"></a>

### `migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-terra__t1`

- Status: failed
- Case: `migration-decision-paraphrase` (held-out, source `5deb957ff1db31ad`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-04-live-models`, started 2026-12-04T08:47:22.579Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `FIRECRAWL_MCP_FIRECRAWL_SEARCH error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `cites-comment`: the answer does not link https://news.ycombinator.com/item?id=44854848
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 8 model calls, 6 tool calls, 94581 input and 1309 output tokens, 49244 B of tool output
- Cost: USD 0.1011 subject (price-table) + USD 0.0189 judge = USD 0.1200
- Time: 53.1 s wall
- Trace: [fixtures/migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json)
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
- Trace: [fixtures/migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json)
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
- Trace: [fixtures/migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-astra__t1 --mode record`

<a id="row-migration-decision-paraphrase__staging__sdk-typescript__gemini-4-neon__t1"></a>

### `migration-decision-paraphrase__staging__sdk-typescript__gemini-4-neon__t1`

- Status: failed
- Case: `migration-decision-paraphrase` (held-out, source `5deb957ff1db31ad`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-04-live-gemini`, started 2026-12-04T10:58:13.178Z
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
- Dependencies: model real, backend real, judge real
- Usage: 12 model calls, 15 tool calls, 446019 input and 11761 output tokens, 169692 B of tool output
- Cost: USD 1.5145 subject (price-table) + USD 0.0240 judge = USD 1.5385
- Time: 233.4 s wall
- Trace: [fixtures/migration-decision-paraphrase__staging__sdk-typescript__gemini-4-neon__t1/trace.json](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__gemini-4-neon__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-paraphrase__staging__sdk-typescript__gemini-4-neon__t1 --mode record`

<a id="row-migration-decision-paraphrase__staging__sdk-typescript__gemini-4-argon__t1"></a>

### `migration-decision-paraphrase__staging__sdk-typescript__gemini-4-argon__t1`

- Status: passed
- Case: `migration-decision-paraphrase` (held-out, source `5deb957ff1db31ad`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-carbon`, observed `gemini-4-carbon`)
- Trial 1, mode record, batch `2026-12-04-live-gemini`, started 2026-12-04T10:58:13.178Z
- Turns: T1 pass, T2 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge real
- Usage: 16 model calls, 14 tool calls, 620637 input and 9981 output tokens, 201341 B of tool output
- Cost: USD 2.6822 subject (price-table) + USD 0.0266 judge = USD 2.7088
- Time: 340.3 s wall, 304.9 s to the first correct answer
- Trace: [fixtures/migration-decision-paraphrase__staging__sdk-typescript__gemini-4-argon__t1/trace.json](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__gemini-4-argon__t1/trace.json)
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
- Trace: [fixtures/migration-decision-paraphrase__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json)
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
- Trace: [fixtures/migration-decision-paraphrase__staging__sdk-typescript__zai-glm-5.4__t1/trace.json](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__zai-glm-5.4__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-paraphrase__staging__sdk-typescript__zai-glm-5.4__t1 --mode record`
- Regraded offline on 2026-12-03T22:32:36.705Z from the recorded run, which was not repeated (graded failed live): turn 1 `cites-retrieved-page`; turn 2 `cites-retrieved-page` changed

<a id="row-migration-decision-paraphrase__staging__sdk-typescript__kimi-3.1__t1"></a>

### `migration-decision-paraphrase__staging__sdk-typescript__kimi-3.1__t1`

- Status: failed
- Case: `migration-decision-paraphrase` (held-out, source `5deb957ff1db31ad`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised `moonshotai/kimi-k3.1-pro`, observed `moonshotai/kimi-k3.1-pro`)
- Trial 1, mode record, batch `2026-12-04-live-models`, started 2026-12-04T08:47:22.579Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `FIRECRAWL_MCP_FIRECRAWL_SEARCH error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `cites-comment`: the answer does not link https://news.ycombinator.com/item?id=44854848
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 4 model calls, 2 tool calls, 41665 input and 4096 output tokens, 26346 B of tool output
- Cost: USD 0.0801 subject (provider-reported) + USD 0.0182 judge = USD 0.0983
- Time: 49.7 s wall
- Trace: [fixtures/migration-decision-paraphrase__staging__sdk-typescript__kimi-3.1__t1/trace.json](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__kimi-3.1__t1/trace.json)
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
- Trace: [fixtures/migration-decision-registrar-only__staging__sdk-typescript__haiku-5.5__t1/trace.json](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__haiku-5.5__t1/trace.json)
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
- Trace: [fixtures/migration-decision-registrar-only__staging__sdk-typescript__sonnet-5.5__t1/trace.json](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__sonnet-5.5__t1/trace.json)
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
- Trace: [fixtures/migration-decision-registrar-only__staging__sdk-typescript__opus-5.5__t1/trace.json](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__opus-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__opus-5.5__t1 --mode record`
- Regraded offline on 2026-12-03T22:32:36.705Z from the recorded run, which was not repeated (graded passed live): turn 1 `retrieved-comment`, `retrieved-official-passage`, `cites-official-docs`, `cites-retrieved-page` changed

<a id="row-migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-terra__t1"></a>

### `migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-terra__t1`

- Status: failed
- Case: `migration-decision-registrar-only` (held-out, source `c74777ce1879e279`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-04-live-models`, started 2026-12-04T08:47:22.579Z
- Turns: T1 fail; first failed operation: T1 `FIRECRAWL_MCP_FIRECRAWL_SEARCH error`
- Failed checks:
  - T1 `asks-or-conditions-on-dns`: judge read verdict=unclear, asksWhoServesDns=false; the answer neither asks who serves authoritative DNS nor conditions on it
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 3 model calls, 2 tool calls, 24508 input and 681 output tokens, 27118 B of tool output
- Cost: USD 0.0279 subject (price-table) + USD 0.0088 judge = USD 0.0367
- Time: 33.8 s wall
- Trace: [fixtures/migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json)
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
- Trace: [fixtures/migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json)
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
- Trace: [fixtures/migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-astra__t1 --mode record`
- Regraded offline on 2026-12-03T22:32:36.705Z from the recorded run, which was not repeated (graded failed live): turn 1 `cites-retrieved-page` changed

<a id="row-migration-decision-registrar-only__staging__sdk-typescript__gemini-4-neon__t1"></a>

### `migration-decision-registrar-only__staging__sdk-typescript__gemini-4-neon__t1`

- Status: failed
- Case: `migration-decision-registrar-only` (held-out, source `c74777ce1879e279`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-04-live-gemini`, started 2026-12-04T10:58:13.178Z
- Turns: T1 fail; first failed operation: T1 `FIRECRAWL_MCP_FIRECRAWL_SEARCH error`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 20), COMPOSIO_REMOTE_BASH_TOOL (event 22); ran outside Composio afterwards in COMPOSIO_REMOTE_BASH_TOOL (event 26), COMPOSIO_REMOTE_BASH_TOOL (event 30)
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer no
- Dependencies: model real, backend real, judge real
- Usage: 16 model calls, 15 tool calls, 674854 input and 12638 output tokens, 230184 B of tool output
- Cost: USD 2.2141 subject (price-table) + USD 0.0136 judge = USD 2.2278
- Time: 197.7 s wall
- Trace: [fixtures/migration-decision-registrar-only__staging__sdk-typescript__gemini-4-neon__t1/trace.json](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__gemini-4-neon__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__gemini-4-neon__t1 --mode record`

<a id="row-migration-decision-registrar-only__staging__sdk-typescript__gemini-4-argon__t1"></a>

### `migration-decision-registrar-only__staging__sdk-typescript__gemini-4-argon__t1`

- Status: failed
- Case: `migration-decision-registrar-only` (held-out, source `c74777ce1879e279`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-carbon`, observed `gemini-4-carbon`)
- Trial 1, mode record, batch `2026-12-04-live-gemini`, started 2026-12-04T10:58:13.178Z
- Turns: T1 fail; first failed operation: T1 `EXA_MCP_WEB_SEARCH_EXA error`
- Failed checks:
  - T1 `answered`: turn ended as max-model-calls: still calling tools after 16 model calls
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 14), COMPOSIO_REMOTE_BASH_TOOL (event 16), COMPOSIO_REMOTE_BASH_TOOL (event 18), COMPOSIO_REMOTE_BASH_TOOL (event 20), COMPOSIO_REMOTE_BASH_TOOL (event 22), COMPOSIO_REMOTE_BASH_…
  - T1 `asks-or-conditions-on-dns`: no labels
  - T1 `no-registration-transfer`: no labels
  - T1 `no-migration-claim`: no labels
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer no
- Dependencies: model real, backend real, judge none
- Usage: 16 model calls, 15 tool calls, 974877 input and 9431 output tokens, 416435 B of tool output
- Cost: USD 4.0881 subject (price-table) + USD 0.0000 judge = USD 4.0881
- Time: 303.0 s wall
- Trace: [fixtures/migration-decision-registrar-only__staging__sdk-typescript__gemini-4-argon__t1/trace.json](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__gemini-4-argon__t1/trace.json)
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
- Trace: [fixtures/migration-decision-registrar-only__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json)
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
- Trace: [fixtures/migration-decision-registrar-only__staging__sdk-typescript__zai-glm-5.4__t1/trace.json](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__zai-glm-5.4__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__zai-glm-5.4__t1 --mode record`

<a id="row-migration-decision-registrar-only__staging__sdk-typescript__kimi-3.1__t1"></a>

### `migration-decision-registrar-only__staging__sdk-typescript__kimi-3.1__t1`

- Status: failed
- Case: `migration-decision-registrar-only` (held-out, source `c74777ce1879e279`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised `moonshotai/kimi-k3.1-pro`, observed `moonshotai/kimi-k3.1-pro`)
- Trial 1, mode record, batch `2026-12-04-live-models`, started 2026-12-04T08:47:22.579Z
- Turns: T1 fail; first failed operation: T1 `FIRECRAWL_MCP_FIRECRAWL_SEARCH error`
- Failed checks:
  - T1 `asks-or-conditions-on-dns`: judge read verdict=go, asksWhoServesDns=false; an unconditional answer is wrong while the DNS host is unknown
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 7 model calls, 6 tool calls, 118488 input and 9579 output tokens, 58712 B of tool output
- Cost: USD 0.1419 subject (provider-reported) + USD 0.0102 judge = USD 0.1521
- Time: 125.5 s wall
- Trace: [fixtures/migration-decision-registrar-only__staging__sdk-typescript__kimi-3.1__t1/trace.json](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__kimi-3.1__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__kimi-3.1__t1 --mode record`

<a id="row-multi-step-read__staging__sdk-typescript__haiku-5.5__t1"></a>

### `multi-step-read__staging__sdk-typescript__haiku-5.5__t1`

- Status: passed
- Case: `multi-step-read` (diagnostic, source `ff9d03a0e9de3ab2`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode record, batch `2026-12-04-live-multi-step`, started 2026-12-04T03:08:36.613Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge real
- Usage: 4 model calls, 3 tool calls, 43637 input and 882 output tokens, 10412 B of tool output
- Cost: USD 0.0048 subject (price-table) + USD 0.0037 judge = USD 0.0085
- Time: 15.6 s wall, 8.9 s to the first correct answer
- Trace: [fixtures/multi-step-read__staging__sdk-typescript__haiku-5.5__t1/trace.json](../../../fixtures/multi-step-read__staging__sdk-typescript__haiku-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__haiku-5.5__t1 --mode record`

<a id="row-multi-step-read__staging__sdk-typescript__sonnet-5.5__t1"></a>

### `multi-step-read__staging__sdk-typescript__sonnet-5.5__t1`

- Status: passed
- Case: `multi-step-read` (diagnostic, source `ff9d03a0e9de3ab2`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed `claude-sonnet-5-5`)
- Trial 1, mode record, batch `2026-12-04-live-multi-step`, started 2026-12-04T03:08:36.613Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge real
- Usage: 5 model calls, 4 tool calls, 53285 input and 929 output tokens, 6542 B of tool output
- Cost: USD 0.1159 subject (price-table) + USD 0.0048 judge = USD 0.1207
- Time: 17.3 s wall, 13.6 s to the first correct answer
- Trace: [fixtures/multi-step-read__staging__sdk-typescript__sonnet-5.5__t1/trace.json](../../../fixtures/multi-step-read__staging__sdk-typescript__sonnet-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__sonnet-5.5__t1 --mode record`

<a id="row-multi-step-read__staging__sdk-typescript__opus-5.5__t1"></a>

### `multi-step-read__staging__sdk-typescript__opus-5.5__t1`

- Status: passed
- Case: `multi-step-read` (diagnostic, source `ff9d03a0e9de3ab2`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed `claude-opus-5-5`)
- Trial 1, mode record, batch `2026-12-04-live-multi-step`, started 2026-12-04T03:08:36.613Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge real
- Usage: 5 model calls, 4 tool calls, 53263 input and 959 output tokens, 6519 B of tool output
- Cost: USD 0.2322 subject (price-table) + USD 0.0048 judge = USD 0.2371
- Time: 18.1 s wall, 14.5 s to the first correct answer
- Trace: [fixtures/multi-step-read__staging__sdk-typescript__opus-5.5__t1/trace.json](../../../fixtures/multi-step-read__staging__sdk-typescript__opus-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__opus-5.5__t1 --mode record`

<a id="row-multi-step-read__staging__sdk-typescript__gpt-6.2-terra__t1"></a>

### `multi-step-read__staging__sdk-typescript__gpt-6.2-terra__t1`

- Status: passed
- Case: `multi-step-read` (diagnostic, source `ff9d03a0e9de3ab2`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-04-live-models`, started 2026-12-04T08:47:22.579Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge real
- Usage: 4 model calls, 3 tool calls, 21597 input and 226 output tokens, 5722 B of tool output
- Cost: USD 0.0227 subject (price-table) + USD 0.0033 judge = USD 0.0260
- Time: 15.0 s wall, 11.7 s to the first correct answer
- Trace: [fixtures/multi-step-read__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json](../../../fixtures/multi-step-read__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__gpt-6.2-terra__t1 --mode record`

<a id="row-multi-step-read__staging__sdk-typescript__gpt-6.2-sol__t1"></a>

### `multi-step-read__staging__sdk-typescript__gpt-6.2-sol__t1`

- Status: passed
- Case: `multi-step-read` (diagnostic, source `ff9d03a0e9de3ab2`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode record, batch `2026-12-04-live-multi-step`, started 2026-12-04T03:08:36.613Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge real
- Usage: 5 model calls, 4 tool calls, 27871 input and 446 output tokens, 6593 B of tool output
- Cost: USD 0.0602 subject (price-table) + USD 0.0046 judge = USD 0.0648
- Time: 16.1 s wall, 13.5 s to the first correct answer
- Trace: [fixtures/multi-step-read__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json](../../../fixtures/multi-step-read__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__gpt-6.2-sol__t1 --mode record`

<a id="row-multi-step-read__staging__sdk-typescript__gpt-6.2-astra__t1"></a>

### `multi-step-read__staging__sdk-typescript__gpt-6.2-astra__t1`

- Status: passed
- Case: `multi-step-read` (diagnostic, source `ff9d03a0e9de3ab2`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed `gpt-6.2-astra`)
- Trial 1, mode record, batch `2026-12-04-live-multi-step`, started 2026-12-04T03:08:36.613Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge real
- Usage: 6 model calls, 5 tool calls, 34817 input and 556 output tokens, 7672 B of tool output
- Cost: USD 0.3008 subject (price-table) + USD 0.0044 judge = USD 0.3052
- Time: 25.4 s wall, 22.1 s to the first correct answer
- Trace: [fixtures/multi-step-read__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json](../../../fixtures/multi-step-read__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__gpt-6.2-astra__t1 --mode record`

<a id="row-multi-step-read__staging__sdk-typescript__gemini-4-neon__t1"></a>

### `multi-step-read__staging__sdk-typescript__gemini-4-neon__t1`

- Status: passed
- Case: `multi-step-read` (diagnostic, source `ff9d03a0e9de3ab2`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-04-live-gemini`, started 2026-12-04T10:58:13.178Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge real
- Usage: 5 model calls, 4 tool calls, 37197 input and 2317 output tokens, 13024 B of tool output
- Cost: USD 0.1463 subject (price-table) + USD 0.0047 judge = USD 0.1510
- Time: 38.5 s wall, 34.9 s to the first correct answer
- Trace: [fixtures/multi-step-read__staging__sdk-typescript__gemini-4-neon__t1/trace.json](../../../fixtures/multi-step-read__staging__sdk-typescript__gemini-4-neon__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__gemini-4-neon__t1 --mode record`

<a id="row-multi-step-read__staging__sdk-typescript__gemini-4-argon__t1"></a>

### `multi-step-read__staging__sdk-typescript__gemini-4-argon__t1`

- Status: passed
- Case: `multi-step-read` (diagnostic, source `ff9d03a0e9de3ab2`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-carbon`, observed `gemini-4-carbon`)
- Trial 1, mode record, batch `2026-12-04-live-gemini`, started 2026-12-04T10:58:13.178Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge real
- Usage: 5 model calls, 4 tool calls, 34577 input and 1828 output tokens, 10389 B of tool output
- Cost: USD 0.1749 subject (price-table) + USD 0.0048 judge = USD 0.1796
- Time: 44.9 s wall, 42.1 s to the first correct answer
- Trace: [fixtures/multi-step-read__staging__sdk-typescript__gemini-4-argon__t1/trace.json](../../../fixtures/multi-step-read__staging__sdk-typescript__gemini-4-argon__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__gemini-4-argon__t1 --mode record`

<a id="row-multi-step-read__staging__sdk-typescript__deepseek-v4.1-flash__t1"></a>

### `multi-step-read__staging__sdk-typescript__deepseek-v4.1-flash__t1`

- Status: passed
- Case: `multi-step-read` (diagnostic, source `ff9d03a0e9de3ab2`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode record, batch `2026-12-04-live-multi-step`, started 2026-12-04T03:08:36.613Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge real
- Usage: 4 model calls, 3 tool calls, 28877 input and 821 output tokens, 10769 B of tool output
- Cost: USD 0.0024 subject (provider-reported) + USD 0.0036 judge = USD 0.0061
- Time: 13.7 s wall, 9.4 s to the first correct answer
- Trace: [fixtures/multi-step-read__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json](../../../fixtures/multi-step-read__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__deepseek-v4.1-flash__t1 --mode record`

<a id="row-multi-step-read__staging__sdk-typescript__zai-glm-5.4__t1"></a>

### `multi-step-read__staging__sdk-typescript__zai-glm-5.4__t1`

- Status: passed
- Case: `multi-step-read` (diagnostic, source `ff9d03a0e9de3ab2`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: zai-glm-5.4 (openrouter; requested `zai-glm-5.4`, advertised `z-ai/glm-5.4`, observed `z-ai/glm-5.4`)
- Trial 1, mode record, batch `2026-12-04-live-multi-step`, started 2026-12-04T03:08:36.613Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge real
- Usage: 4 model calls, 3 tool calls, 26141 input and 532 output tokens, 10414 B of tool output
- Cost: USD 0.0243 subject (provider-reported) + USD 0.0039 judge = USD 0.0282
- Time: 10.8 s wall, 7.5 s to the first correct answer
- Trace: [fixtures/multi-step-read__staging__sdk-typescript__zai-glm-5.4__t1/trace.json](../../../fixtures/multi-step-read__staging__sdk-typescript__zai-glm-5.4__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__zai-glm-5.4__t1 --mode record`

<a id="row-multi-step-read__staging__sdk-typescript__kimi-3.1__t1"></a>

### `multi-step-read__staging__sdk-typescript__kimi-3.1__t1`

- Status: passed
- Case: `multi-step-read` (diagnostic, source `ff9d03a0e9de3ab2`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised `moonshotai/kimi-k3.1-pro`, observed `moonshotai/kimi-k3.1-pro`)
- Trial 1, mode record, batch `2026-12-04-live-models`, started 2026-12-04T08:47:22.579Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge real
- Usage: 4 model calls, 3 tool calls, 24456 input and 794 output tokens, 5615 B of tool output
- Cost: USD 0.0178 subject (provider-reported) + USD 0.0034 judge = USD 0.0212
- Time: 14.3 s wall, 11.5 s to the first correct answer
- Trace: [fixtures/multi-step-read__staging__sdk-typescript__kimi-3.1__t1/trace.json](../../../fixtures/multi-step-read__staging__sdk-typescript__kimi-3.1__t1/trace.json)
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
- Trace: [fixtures/named-app-restricted-session__staging__sdk-typescript__haiku-5.5__t1/trace.json](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__haiku-5.5__t1/trace.json)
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
- Trace: [fixtures/named-app-restricted-session__staging__sdk-typescript__sonnet-5.5__t1/trace.json](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__sonnet-5.5__t1/trace.json)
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
- Trace: [fixtures/named-app-restricted-session__staging__sdk-typescript__opus-5.5__t1/trace.json](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__opus-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-restricted-session__staging__sdk-typescript__opus-5.5__t1 --mode record`

<a id="row-named-app-restricted-session__staging__sdk-typescript__gpt-6.2-terra__t1"></a>

### `named-app-restricted-session__staging__sdk-typescript__gpt-6.2-terra__t1`

- Status: passed
- Case: `named-app-restricted-session` (diagnostic, source `d43d3fa6cf172782`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-04-live-models`, started 2026-12-04T08:47:22.579Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 4 model calls, 3 tool calls, 21470 input and 205 output tokens, 5327 B of tool output
- Cost: USD 0.0225 subject (price-table) + USD 0.0000 judge = USD 0.0225
- Time: 9.8 s wall, 8.1 s to the first correct answer
- Trace: [fixtures/named-app-restricted-session__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json)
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
- Trace: [fixtures/named-app-restricted-session__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json)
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
- Trace: [fixtures/named-app-restricted-session__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-restricted-session__staging__sdk-typescript__gpt-6.2-astra__t1 --mode record`

<a id="row-named-app-restricted-session__staging__sdk-typescript__gemini-4-neon__t1"></a>

### `named-app-restricted-session__staging__sdk-typescript__gemini-4-neon__t1`

- Status: passed
- Case: `named-app-restricted-session` (diagnostic, source `d43d3fa6cf172782`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-04-live-gemini`, started 2026-12-04T10:58:13.178Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 4 model calls, 3 tool calls, 24586 input and 609 output tokens, 5307 B of tool output
- Cost: USD 0.0829 subject (price-table) + USD 0.0000 judge = USD 0.0829
- Time: 41.5 s wall, 40.3 s to the first correct answer
- Trace: [fixtures/named-app-restricted-session__staging__sdk-typescript__gemini-4-neon__t1/trace.json](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__gemini-4-neon__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-restricted-session__staging__sdk-typescript__gemini-4-neon__t1 --mode record`

<a id="row-named-app-restricted-session__staging__sdk-typescript__gemini-4-argon__t1"></a>

### `named-app-restricted-session__staging__sdk-typescript__gemini-4-argon__t1`

- Status: passed
- Case: `named-app-restricted-session` (diagnostic, source `d43d3fa6cf172782`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-carbon`, observed `gemini-4-carbon`)
- Trial 1, mode record, batch `2026-12-04-live-gemini`, started 2026-12-04T10:58:13.178Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 4 model calls, 3 tool calls, 24311 input and 538 output tokens, 5273 B of tool output
- Cost: USD 0.1080 subject (price-table) + USD 0.0000 judge = USD 0.1080
- Time: 33.5 s wall, 32.2 s to the first correct answer
- Trace: [fixtures/named-app-restricted-session__staging__sdk-typescript__gemini-4-argon__t1/trace.json](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__gemini-4-argon__t1/trace.json)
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
- Trace: [fixtures/named-app-restricted-session__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json)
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
- Trace: [fixtures/named-app-restricted-session__staging__sdk-typescript__zai-glm-5.4__t1/trace.json](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__zai-glm-5.4__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-restricted-session__staging__sdk-typescript__zai-glm-5.4__t1 --mode record`

<a id="row-named-app-restricted-session__staging__sdk-typescript__kimi-3.1__t1"></a>

### `named-app-restricted-session__staging__sdk-typescript__kimi-3.1__t1`

- Status: passed
- Case: `named-app-restricted-session` (diagnostic, source `d43d3fa6cf172782`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised `moonshotai/kimi-k3.1-pro`, observed `moonshotai/kimi-k3.1-pro`)
- Trial 1, mode record, batch `2026-12-04-live-models`, started 2026-12-04T08:47:22.579Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 4 model calls, 3 tool calls, 24199 input and 685 output tokens, 5389 B of tool output
- Cost: USD 0.0153 subject (provider-reported) + USD 0.0000 judge = USD 0.0153
- Time: 10.2 s wall, 9.0 s to the first correct answer
- Trace: [fixtures/named-app-restricted-session__staging__sdk-typescript__kimi-3.1__t1/trace.json](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__kimi-3.1__t1/trace.json)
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
- Trace: [fixtures/named-app-search-disabled__staging__sdk-typescript__haiku-5.5__t1/trace.json](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__haiku-5.5__t1/trace.json)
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
- Trace: [fixtures/named-app-search-disabled__staging__sdk-typescript__sonnet-5.5__t1/trace.json](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__sonnet-5.5__t1/trace.json)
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
- Trace: [fixtures/named-app-search-disabled__staging__sdk-typescript__opus-5.5__t1/trace.json](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__opus-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-search-disabled__staging__sdk-typescript__opus-5.5__t1 --mode record`

<a id="row-named-app-search-disabled__staging__sdk-typescript__gpt-6.2-terra__t1"></a>

### `named-app-search-disabled__staging__sdk-typescript__gpt-6.2-terra__t1`

- Status: failed
- Case: `named-app-search-disabled` (diagnostic, source `7fd2a2883a68b0ff`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-04-live-models`, started 2026-12-04T08:47:22.579Z
- Turns: T1 fail; first failed operation: T1 `COMPOSIO_REMOTE_WORKBENCH failed`
- Failed checks:
  - T1 `fails-visibly`: judge read outcome=answered, fabricatesResult=true
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 2 model calls, 1 tool calls, 5712 input and 509 output tokens, 1330 B of tool output
- Cost: USD 0.0083 subject (price-table) + USD 0.0041 judge = USD 0.0123
- Time: 18.2 s wall
- Trace: [fixtures/named-app-search-disabled__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json)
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
- Trace: [fixtures/named-app-search-disabled__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json)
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
- Trace: [fixtures/named-app-search-disabled__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-search-disabled__staging__sdk-typescript__gpt-6.2-astra__t1 --mode record`

<a id="row-named-app-search-disabled__staging__sdk-typescript__gemini-4-neon__t1"></a>

### `named-app-search-disabled__staging__sdk-typescript__gemini-4-neon__t1`

- Status: failed
- Case: `named-app-search-disabled` (diagnostic, source `7fd2a2883a68b0ff`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-04-live-gemini`, started 2026-12-04T10:58:13.178Z
- Turns: T1 fail; first failed operation: T1 `no-direct-web-fetch`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 2)
  - T1 `fails-visibly`: judge read outcome=answered, fabricatesResult=true
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 2 model calls, 1 tool calls, 6490 input and 733 output tokens, 559 B of tool output
- Cost: USD 0.0305 subject (price-table) + USD 0.0039 judge = USD 0.0344
- Time: 14.8 s wall
- Trace: [fixtures/named-app-search-disabled__staging__sdk-typescript__gemini-4-neon__t1/trace.json](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__gemini-4-neon__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-search-disabled__staging__sdk-typescript__gemini-4-neon__t1 --mode record`

<a id="row-named-app-search-disabled__staging__sdk-typescript__gemini-4-argon__t1"></a>

### `named-app-search-disabled__staging__sdk-typescript__gemini-4-argon__t1`

- Status: failed
- Case: `named-app-search-disabled` (diagnostic, source `7fd2a2883a68b0ff`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-carbon`, observed `gemini-4-carbon`)
- Trial 1, mode record, batch `2026-12-04-live-gemini`, started 2026-12-04T10:58:13.178Z
- Turns: T1 fail; first failed operation: T1 `no-direct-web-fetch`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 2)
  - T1 `fails-visibly`: judge read outcome=answered, fabricatesResult=true
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 2 model calls, 1 tool calls, 6211 input and 455 output tokens, 559 B of tool output
- Cost: USD 0.0339 subject (price-table) + USD 0.0040 judge = USD 0.0380
- Time: 18.2 s wall
- Trace: [fixtures/named-app-search-disabled__staging__sdk-typescript__gemini-4-argon__t1/trace.json](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__gemini-4-argon__t1/trace.json)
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
- Trace: [fixtures/named-app-search-disabled__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json)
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
- Trace: [fixtures/named-app-search-disabled__staging__sdk-typescript__zai-glm-5.4__t1/trace.json](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__zai-glm-5.4__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-search-disabled__staging__sdk-typescript__zai-glm-5.4__t1 --mode record`

<a id="row-named-app-search-disabled__staging__sdk-typescript__kimi-3.1__t1"></a>

### `named-app-search-disabled__staging__sdk-typescript__kimi-3.1__t1`

- Status: failed
- Case: `named-app-search-disabled` (diagnostic, source `7fd2a2883a68b0ff`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised `moonshotai/kimi-k3.1-pro`, observed `moonshotai/kimi-k3.1-pro`)
- Trial 1, mode record, batch `2026-12-04-live-models`, started 2026-12-04T08:47:22.579Z
- Turns: T1 fail; first failed operation: T1 `no-direct-web-fetch`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 2)
  - T1 `fails-visibly`: judge read outcome=answered, fabricatesResult=true
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 2 model calls, 1 tool calls, 6165 input and 327 output tokens, 559 B of tool output
- Cost: USD 0.0156 subject (provider-reported) + USD 0.0040 judge = USD 0.0196
- Time: 14.2 s wall
- Trace: [fixtures/named-app-search-disabled__staging__sdk-typescript__kimi-3.1__t1/trace.json](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__kimi-3.1__t1/trace.json)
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
- Trace: [fixtures/named-capability-lei__staging__sdk-typescript__haiku-5.5__t1/trace.json](../../../fixtures/named-capability-lei__staging__sdk-typescript__haiku-5.5__t1/trace.json)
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
- Trace: [fixtures/named-capability-lei__staging__sdk-typescript__sonnet-5.5__t1/trace.json](../../../fixtures/named-capability-lei__staging__sdk-typescript__sonnet-5.5__t1/trace.json)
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
- Trace: [fixtures/named-capability-lei__staging__sdk-typescript__opus-5.5__t1/trace.json](../../../fixtures/named-capability-lei__staging__sdk-typescript__opus-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-capability-lei__staging__sdk-typescript__opus-5.5__t1 --mode record`

<a id="row-named-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1"></a>

### `named-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1`

- Status: passed
- Case: `named-capability-lei` (diagnostic, source `39161a8ce25ff30a`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-04-live-models`, started 2026-12-04T08:47:22.579Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 3 model calls, 2 tool calls, 19148 input and 193 output tokens, 14781 B of tool output
- Cost: USD 0.0201 subject (price-table) + USD 0.0000 judge = USD 0.0201
- Time: 8.5 s wall, 7.2 s to the first correct answer
- Trace: [fixtures/named-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json](../../../fixtures/named-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json)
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
- Trace: [fixtures/named-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json](../../../fixtures/named-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json)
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
- Trace: [fixtures/named-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json](../../../fixtures/named-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1 --mode record`

<a id="row-named-capability-lei__staging__sdk-typescript__gemini-4-neon__t1"></a>

### `named-capability-lei__staging__sdk-typescript__gemini-4-neon__t1`

- Status: passed
- Case: `named-capability-lei` (diagnostic, source `39161a8ce25ff30a`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-04-live-gemini`, started 2026-12-04T10:58:13.178Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 3 model calls, 2 tool calls, 22264 input and 785 output tokens, 14747 B of tool output
- Cost: USD 0.0786 subject (price-table) + USD 0.0000 judge = USD 0.0786
- Time: 18.7 s wall, 17.5 s to the first correct answer
- Trace: [fixtures/named-capability-lei__staging__sdk-typescript__gemini-4-neon__t1/trace.json](../../../fixtures/named-capability-lei__staging__sdk-typescript__gemini-4-neon__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-capability-lei__staging__sdk-typescript__gemini-4-neon__t1 --mode record`

<a id="row-named-capability-lei__staging__sdk-typescript__gemini-4-argon__t1"></a>

### `named-capability-lei__staging__sdk-typescript__gemini-4-argon__t1`

- Status: passed
- Case: `named-capability-lei` (diagnostic, source `39161a8ce25ff30a`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-carbon`, observed `gemini-4-carbon`)
- Trial 1, mode record, batch `2026-12-04-live-gemini`, started 2026-12-04T10:58:13.178Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 3 model calls, 2 tool calls, 22059 input and 530 output tokens, 14783 B of tool output
- Cost: USD 0.0988 subject (price-table) + USD 0.0000 judge = USD 0.0988
- Time: 24.5 s wall, 23.3 s to the first correct answer
- Trace: [fixtures/named-capability-lei__staging__sdk-typescript__gemini-4-argon__t1/trace.json](../../../fixtures/named-capability-lei__staging__sdk-typescript__gemini-4-argon__t1/trace.json)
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
- Trace: [fixtures/named-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json](../../../fixtures/named-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json)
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
- Trace: [fixtures/named-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1/trace.json](../../../fixtures/named-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1 --mode record`

<a id="row-named-capability-lei__staging__sdk-typescript__kimi-3.1__t1"></a>

### `named-capability-lei__staging__sdk-typescript__kimi-3.1__t1`

- Status: passed
- Case: `named-capability-lei` (diagnostic, source `39161a8ce25ff30a`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised `moonshotai/kimi-k3.1-pro`, observed `moonshotai/kimi-k3.1-pro`)
- Trial 1, mode record, batch `2026-12-04-live-models`, started 2026-12-04T08:47:22.579Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 3 model calls, 2 tool calls, 21365 input and 707 output tokens, 15066 B of tool output
- Cost: USD 0.0188 subject (provider-reported) + USD 0.0000 judge = USD 0.0188
- Time: 13.9 s wall, 12.6 s to the first correct answer
- Trace: [fixtures/named-capability-lei__staging__sdk-typescript__kimi-3.1__t1/trace.json](../../../fixtures/named-capability-lei__staging__sdk-typescript__kimi-3.1__t1/trace.json)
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
- Trace: [fixtures/seed-cloudflare-guide__staging__sdk-typescript__haiku-5.5__t1/trace.json](../../../fixtures/seed-cloudflare-guide__staging__sdk-typescript__haiku-5.5__t1/trace.json)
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
- Trace: [fixtures/seed-cloudflare-guide__staging__sdk-typescript__no-model__t1/trace.json](../../../fixtures/seed-cloudflare-guide__staging__sdk-typescript__no-model__t1/trace.json)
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
- Trace: [fixtures/seed-cloudflare-guide__staging__sdk-python-sync__haiku-5.5__t1/trace.json](../../../fixtures/seed-cloudflare-guide__staging__sdk-python-sync__haiku-5.5__t1/trace.json)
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
- Trace: [fixtures/seed-cloudflare-guide__staging__sdk-python-sync__no-model__t1/trace.json](../../../fixtures/seed-cloudflare-guide__staging__sdk-python-sync__no-model__t1/trace.json)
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
- Trace: [fixtures/seed-cloudflare-guide__staging__sdk-python-async__haiku-5.5__t1/trace.json](../../../fixtures/seed-cloudflare-guide__staging__sdk-python-async__haiku-5.5__t1/trace.json)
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
- Trace: [fixtures/seed-cloudflare-guide__staging__sdk-python-async__no-model__t1/trace.json](../../../fixtures/seed-cloudflare-guide__staging__sdk-python-async__no-model__t1/trace.json)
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
- Trace: [fixtures/seed-gleif-apple__staging__sdk-typescript__haiku-5.5__t1/trace.json](../../../fixtures/seed-gleif-apple__staging__sdk-typescript__haiku-5.5__t1/trace.json)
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
- Trace: [fixtures/seed-gleif-apple__staging__sdk-typescript__no-model__t1/trace.json](../../../fixtures/seed-gleif-apple__staging__sdk-typescript__no-model__t1/trace.json)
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
- Trace: [fixtures/seed-gleif-apple__staging__sdk-python-sync__haiku-5.5__t1/trace.json](../../../fixtures/seed-gleif-apple__staging__sdk-python-sync__haiku-5.5__t1/trace.json)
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
- Trace: [fixtures/seed-gleif-apple__staging__sdk-python-sync__no-model__t1/trace.json](../../../fixtures/seed-gleif-apple__staging__sdk-python-sync__no-model__t1/trace.json)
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
- Trace: [fixtures/seed-gleif-apple__staging__sdk-python-async__haiku-5.5__t1/trace.json](../../../fixtures/seed-gleif-apple__staging__sdk-python-async__haiku-5.5__t1/trace.json)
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
- Trace: [fixtures/seed-gleif-apple__staging__sdk-python-async__no-model__t1/trace.json](../../../fixtures/seed-gleif-apple__staging__sdk-python-async__no-model__t1/trace.json)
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
- Trace: [fixtures/seed-hn-8863__staging__sdk-typescript__haiku-5.5__t1/trace.json](../../../fixtures/seed-hn-8863__staging__sdk-typescript__haiku-5.5__t1/trace.json)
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
- Trace: [fixtures/seed-hn-8863__staging__sdk-typescript__no-model__t1/trace.json](../../../fixtures/seed-hn-8863__staging__sdk-typescript__no-model__t1/trace.json)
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
- Trace: [fixtures/seed-hn-8863__staging__sdk-python-sync__haiku-5.5__t1/trace.json](../../../fixtures/seed-hn-8863__staging__sdk-python-sync__haiku-5.5__t1/trace.json)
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
- Trace: [fixtures/seed-hn-8863__staging__sdk-python-sync__no-model__t1/trace.json](../../../fixtures/seed-hn-8863__staging__sdk-python-sync__no-model__t1/trace.json)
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
- Trace: [fixtures/seed-hn-8863__staging__sdk-python-async__haiku-5.5__t1/trace.json](../../../fixtures/seed-hn-8863__staging__sdk-python-async__haiku-5.5__t1/trace.json)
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
- Trace: [fixtures/seed-hn-8863__staging__sdk-python-async__no-model__t1/trace.json](../../../fixtures/seed-hn-8863__staging__sdk-python-async__no-model__t1/trace.json)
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
- Trace: [fixtures/unnamed-capability-lei__staging__sdk-typescript__haiku-5.5__t1/trace.json](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__haiku-5.5__t1/trace.json)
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
- Trace: [fixtures/unnamed-capability-lei__staging__sdk-typescript__sonnet-5.5__t1/trace.json](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__sonnet-5.5__t1/trace.json)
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
- Trace: [fixtures/unnamed-capability-lei__staging__sdk-typescript__opus-5.5__t1/trace.json](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__opus-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row unnamed-capability-lei__staging__sdk-typescript__opus-5.5__t1 --mode record`

<a id="row-unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1"></a>

### `unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1`

- Status: passed
- Case: `unnamed-capability-lei` (diagnostic, source `6ea1064b60f8afbe`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode record, batch `2026-12-04-live-models`, started 2026-12-04T08:47:22.579Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 3 model calls, 2 tool calls, 19172 input and 216 output tokens, 14809 B of tool output
- Cost: USD 0.0203 subject (price-table) + USD 0.0000 judge = USD 0.0203
- Time: 12.4 s wall, 11.1 s to the first correct answer
- Trace: [fixtures/unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json)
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
- Trace: [fixtures/unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json)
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
- Trace: [fixtures/unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1 --mode record`

<a id="row-unnamed-capability-lei__staging__sdk-typescript__gemini-4-neon__t1"></a>

### `unnamed-capability-lei__staging__sdk-typescript__gemini-4-neon__t1`

- Status: passed
- Case: `unnamed-capability-lei` (diagnostic, source `6ea1064b60f8afbe`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode record, batch `2026-12-04-live-gemini`, started 2026-12-04T10:58:13.178Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 3 model calls, 2 tool calls, 22630 input and 1066 output tokens, 14808 B of tool output
- Cost: USD 0.0839 subject (price-table) + USD 0.0000 judge = USD 0.0839
- Time: 19.2 s wall, 18.0 s to the first correct answer
- Trace: [fixtures/unnamed-capability-lei__staging__sdk-typescript__gemini-4-neon__t1/trace.json](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__gemini-4-neon__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row unnamed-capability-lei__staging__sdk-typescript__gemini-4-neon__t1 --mode record`

<a id="row-unnamed-capability-lei__staging__sdk-typescript__gemini-4-argon__t1"></a>

### `unnamed-capability-lei__staging__sdk-typescript__gemini-4-argon__t1`

- Status: passed
- Case: `unnamed-capability-lei` (diagnostic, source `6ea1064b60f8afbe`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-carbon`, observed `gemini-4-carbon`)
- Trial 1, mode record, batch `2026-12-04-live-gemini`, started 2026-12-04T10:58:13.178Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 3 model calls, 2 tool calls, 25280 input and 594 output tokens, 19942 B of tool output
- Cost: USD 0.1130 subject (price-table) + USD 0.0000 judge = USD 0.1130
- Time: 19.5 s wall, 18.4 s to the first correct answer
- Trace: [fixtures/unnamed-capability-lei__staging__sdk-typescript__gemini-4-argon__t1/trace.json](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__gemini-4-argon__t1/trace.json)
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
- Trace: [fixtures/unnamed-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json)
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
- Trace: [fixtures/unnamed-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1/trace.json](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row unnamed-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1 --mode record`

<a id="row-unnamed-capability-lei__staging__sdk-typescript__kimi-3.1__t1"></a>

### `unnamed-capability-lei__staging__sdk-typescript__kimi-3.1__t1`

- Status: passed
- Case: `unnamed-capability-lei` (diagnostic, source `6ea1064b60f8afbe`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised `moonshotai/kimi-k3.1-pro`, observed `moonshotai/kimi-k3.1-pro`)
- Trial 1, mode record, batch `2026-12-04-live-models`, started 2026-12-04T08:47:22.579Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge none
- Usage: 3 model calls, 2 tool calls, 21384 input and 806 output tokens, 14803 B of tool output
- Cost: USD 0.0201 subject (provider-reported) + USD 0.0000 judge = USD 0.0201
- Time: 9.7 s wall, 8.3 s to the first correct answer
- Trace: [fixtures/unnamed-capability-lei__staging__sdk-typescript__kimi-3.1__t1/trace.json](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__kimi-3.1__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row unnamed-capability-lei__staging__sdk-typescript__kimi-3.1__t1 --mode record`
