# First-task replay batch 2026-12-04-replay

- Batch: `2026-12-04-replay`
- Mode: `replay`
- Repository: `0b4c956720a798cc228a37ede755a17cca7422e8`
- Environment: `staging`
- Started: 2026-12-04T11:13:03.343Z

## Counts

| Planned | Executed | Passed | Failed | Observed | Excluded | Blocked | Stale | Not run |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 244 | 139 | 86 | 53 | 0 | 0 | 105 | 0 | 0 |

Planned 244 = passed 86 + failed 53 + observed 0 + excluded 0 + blocked 105 + stale 0 + not run 0. Executed 139 = passed 86 + failed 53. An observed row ran an observation-only case: its turn verdicts are shown, and it is neither a pass nor a failure in any count or rate below.

## What was real

| Dependency | Executed rows by kind | In this batch |
| --- | --- | --- |
| model | none 9, replayed 130 | never real: every executed row used a stand-in |
| backend | recorded 139 | never real: every executed row used a stand-in |
| judge | none 59, replayed 80 | never real: every executed row used a stand-in |

## Matrix

One table per case, models down and surfaces across. A cell shows each trial turn by turn, or the reason the row did not run, and says whether a pass came on the first attempt or after recovering from a failed tool call. The outcome links to the trace when there is one; "details" leads to the row in the appendix, which holds the rerun command. A dash marks a combination the plan does not contain. Under each table, the legend names what the rows of each surface exercised: SDK package, version and whether it was the published release or the checkout; host and CLI version, permission mode and plugin state. Columns that differ there are not like for like.

### `cli-bad-argument` (diagnostic)

| Model | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (default) | Pi (default) | CLI direct |
| --- | --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | blocked: replay-not-implemented ([details](#row-cli-bad-argument__staging__host-claude-plugin__haiku-5.5__t1)) | blocked: replay-not-implemented ([details](#row-cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-terra | - | - | blocked: replay-not-implemented ([details](#row-cli-bad-argument__staging__host-codex-plugin__gpt-6.2-terra__t1)) | blocked: replay-not-implemented ([details](#row-cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | blocked: replay-not-implemented ([details](#row-cli-bad-argument__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | blocked: replay-not-implemented ([details](#row-cli-bad-argument__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | blocked: replay-not-implemented ([details](#row-cli-bad-argument__staging__cli-direct__no-model__t1)) |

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
| haiku-5.5 | blocked: replay-not-implemented ([details](#row-cli-dev-toolkit-lookup__staging__host-claude-plugin__haiku-5.5__t1)) | blocked: replay-not-implemented ([details](#row-cli-dev-toolkit-lookup__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-terra | - | - | blocked: replay-not-implemented ([details](#row-cli-dev-toolkit-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1)) | blocked: replay-not-implemented ([details](#row-cli-dev-toolkit-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | blocked: replay-not-implemented ([details](#row-cli-dev-toolkit-lookup__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | blocked: replay-not-implemented ([details](#row-cli-dev-toolkit-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | blocked: replay-not-implemented ([details](#row-cli-dev-toolkit-lookup__staging__cli-direct__no-model__t1)) |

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
| haiku-5.5 | blocked: replay-not-implemented ([details](#row-cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1)) | blocked: replay-not-implemented ([details](#row-cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-terra | - | - | blocked: replay-not-implemented ([details](#row-cli-execute-by-slug__staging__host-codex-plugin__gpt-6.2-terra__t1)) | blocked: replay-not-implemented ([details](#row-cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | blocked: replay-not-implemented ([details](#row-cli-execute-by-slug__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | blocked: replay-not-implemented ([details](#row-cli-execute-by-slug__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | blocked: replay-not-implemented ([details](#row-cli-execute-by-slug__staging__cli-direct__no-model__t1)) |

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
| haiku-5.5 | blocked: replay-not-implemented ([details](#row-cli-identity__staging__host-claude-plugin__haiku-5.5__t1)) | blocked: replay-not-implemented ([details](#row-cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-terra | - | - | blocked: replay-not-implemented ([details](#row-cli-identity__staging__host-codex-plugin__gpt-6.2-terra__t1)) | blocked: replay-not-implemented ([details](#row-cli-identity__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | blocked: replay-not-implemented ([details](#row-cli-identity__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | blocked: replay-not-implemented ([details](#row-cli-identity__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | blocked: replay-not-implemented ([details](#row-cli-identity__staging__cli-direct__no-model__t1)) |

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
| haiku-5.5 | blocked: replay-not-implemented ([details](#row-cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1)) | blocked: replay-not-implemented ([details](#row-cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-terra | - | - | blocked: replay-not-implemented ([details](#row-cli-inspect-tool__staging__host-codex-plugin__gpt-6.2-terra__t1)) | blocked: replay-not-implemented ([details](#row-cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | blocked: replay-not-implemented ([details](#row-cli-inspect-tool__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | blocked: replay-not-implemented ([details](#row-cli-inspect-tool__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | blocked: replay-not-implemented ([details](#row-cli-inspect-tool__staging__cli-direct__no-model__t1)) |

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
| haiku-5.5 | blocked: replay-not-implemented ([details](#row-cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1)) | blocked: replay-not-implemented ([details](#row-cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-terra | - | - | blocked: replay-not-implemented ([details](#row-cli-intent-search__staging__host-codex-plugin__gpt-6.2-terra__t1)) | blocked: replay-not-implemented ([details](#row-cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | blocked: replay-not-implemented ([details](#row-cli-intent-search__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | blocked: replay-not-implemented ([details](#row-cli-intent-search__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | blocked: replay-not-implemented ([details](#row-cli-intent-search__staging__cli-direct__no-model__t1)) |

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
| haiku-5.5 | blocked: replay-not-implemented ([details](#row-cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1)) | blocked: replay-not-implemented ([details](#row-cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-terra | - | - | blocked: replay-not-implemented ([details](#row-cli-json-into-pipe__staging__host-codex-plugin__gpt-6.2-terra__t1)) | blocked: replay-not-implemented ([details](#row-cli-json-into-pipe__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | blocked: replay-not-implemented ([details](#row-cli-json-into-pipe__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | blocked: replay-not-implemented ([details](#row-cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | blocked: replay-not-implemented ([details](#row-cli-json-into-pipe__staging__cli-direct__no-model__t1)) |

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
| haiku-5.5 | blocked: replay-not-implemented ([details](#row-cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1)) | blocked: replay-not-implemented ([details](#row-cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-terra | - | - | blocked: replay-not-implemented ([details](#row-cli-list-tools__staging__host-codex-plugin__gpt-6.2-terra__t1)) | blocked: replay-not-implemented ([details](#row-cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | blocked: replay-not-implemented ([details](#row-cli-list-tools__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | blocked: replay-not-implemented ([details](#row-cli-list-tools__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | blocked: replay-not-implemented ([details](#row-cli-list-tools__staging__cli-direct__no-model__t1)) |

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
| haiku-5.5 | blocked: replay-not-implemented ([details](#row-cli-run-file__staging__host-claude-plugin__haiku-5.5__t1)) | blocked: replay-not-implemented ([details](#row-cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-terra | - | - | blocked: replay-not-implemented ([details](#row-cli-run-file__staging__host-codex-plugin__gpt-6.2-terra__t1)) | blocked: replay-not-implemented ([details](#row-cli-run-file__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | blocked: replay-not-implemented ([details](#row-cli-run-file__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | blocked: replay-not-implemented ([details](#row-cli-run-file__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | blocked: replay-not-implemented ([details](#row-cli-run-file__staging__cli-direct__no-model__t1)) |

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
| haiku-5.5 | blocked: replay-not-implemented ([details](#row-cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1)) | blocked: replay-not-implemented ([details](#row-cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-terra | - | - | blocked: replay-not-implemented ([details](#row-cli-run-inline__staging__host-codex-plugin__gpt-6.2-terra__t1)) | blocked: replay-not-implemented ([details](#row-cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | blocked: replay-not-implemented ([details](#row-cli-run-inline__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | blocked: replay-not-implemented ([details](#row-cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | blocked: replay-not-implemented ([details](#row-cli-run-inline__staging__cli-direct__no-model__t1)) |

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
| haiku-5.5 | blocked: replay-not-implemented ([details](#row-cli-schema-lookup__staging__host-claude-plugin__haiku-5.5__t1)) | blocked: replay-not-implemented ([details](#row-cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-terra | - | - | blocked: replay-not-implemented ([details](#row-cli-schema-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1)) | blocked: replay-not-implemented ([details](#row-cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | blocked: replay-not-implemented ([details](#row-cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | blocked: replay-not-implemented ([details](#row-cli-schema-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | blocked: replay-not-implemented ([details](#row-cli-schema-lookup__staging__cli-direct__no-model__t1)) |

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
| haiku-5.5 | blocked: replay-not-implemented ([details](#row-cli-unknown-tool__staging__host-claude-plugin__haiku-5.5__t1)) | blocked: replay-not-implemented ([details](#row-cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - | - |
| gpt-6.2-terra | - | - | blocked: replay-not-implemented ([details](#row-cli-unknown-tool__staging__host-codex-plugin__gpt-6.2-terra__t1)) | blocked: replay-not-implemented ([details](#row-cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - | - |
| gemini-4-neon | - | - | - | - | blocked: replay-not-implemented ([details](#row-cli-unknown-tool__staging__host-agy-default__gemini-4-neon__t1)) | - | - |
| deepseek-v4.1-flash | - | - | - | - | - | blocked: replay-not-implemented ([details](#row-cli-unknown-tool__staging__host-pi-default__deepseek-v4.1-flash__t1)) | - |
| (no model) | - | - | - | - | - | - | blocked: replay-not-implemented ([details](#row-cli-unknown-tool__staging__cli-direct__no-model__t1)) |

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
| haiku-5.5 | blocked: replay-not-implemented ([details](#row-first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1)) | - | - | - |
| gpt-6.2-terra | - | blocked: replay-not-implemented ([details](#row-first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1)) | - | - |
| gemini-4-neon | - | - | blocked: replay-not-implemented ([details](#row-first-run-without-login__staging__host-agy-default__gemini-4-neon__t1)) | - |
| deepseek-v4.1-flash | - | - | - | blocked: replay-not-implemented ([details](#row-first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1)) |

Exercised on each surface:

- Claude Code (plugin): no row of this surface recorded what it exercised
- Codex (plugin): no row of this surface recorded what it exercised
- Antigravity CLI (default): no row of this surface recorded what it exercised
- Pi (default): no row of this surface recorded what it exercised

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
| haiku-5.5 | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-typescript__haiku-5.5__t1/trace.json) ([details](#row-migration-decision__staging__sdk-typescript__haiku-5.5__t1)) | [T1 pass, T2 pass; after recovery](../../../fixtures/migration-decision__staging__sdk-python-sync__haiku-5.5__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-sync__haiku-5.5__t1)) | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-python-async__haiku-5.5__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-async__haiku-5.5__t1)) | blocked: replay-not-implemented ([details](#row-migration-decision__staging__host-claude-plugin__haiku-5.5__t1)) | blocked: replay-not-implemented ([details](#row-migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - |
| sonnet-5.5 | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-typescript__sonnet-5.5__t1/trace.json) ([details](#row-migration-decision__staging__sdk-typescript__sonnet-5.5__t1)) | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-python-sync__sonnet-5.5__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-sync__sonnet-5.5__t1)) | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-python-async__sonnet-5.5__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-async__sonnet-5.5__t1)) | blocked: replay-not-implemented ([details](#row-migration-decision__staging__host-claude-plugin__sonnet-5.5__t1)) | blocked: replay-not-implemented ([details](#row-migration-decision__staging__host-claude-no-plugin__sonnet-5.5__t1)) | - | - | - | - |
| opus-5.5 | [T1 pass, T2 pass; first attempt](../../../fixtures/migration-decision__staging__sdk-typescript__opus-5.5__t1/trace.json) ([details](#row-migration-decision__staging__sdk-typescript__opus-5.5__t1)) | [T1 pass, T2 pass; after recovery](../../../fixtures/migration-decision__staging__sdk-python-sync__opus-5.5__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-sync__opus-5.5__t1)) | [T1 pass, T2 pass; after recovery](../../../fixtures/migration-decision__staging__sdk-python-async__opus-5.5__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-async__opus-5.5__t1)) | blocked: replay-not-implemented ([details](#row-migration-decision__staging__host-claude-plugin__opus-5.5__t1)) | blocked: replay-not-implemented ([details](#row-migration-decision__staging__host-claude-no-plugin__opus-5.5__t1)) | - | - | - | - |
| gpt-6.2-terra | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json) ([details](#row-migration-decision__staging__sdk-typescript__gpt-6.2-terra__t1)) | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-python-sync__gpt-6.2-terra__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-sync__gpt-6.2-terra__t1)) | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-python-async__gpt-6.2-terra__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-async__gpt-6.2-terra__t1)) | - | - | blocked: replay-not-implemented ([details](#row-migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1)) | blocked: replay-not-implemented ([details](#row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1)) | - | - |
| gpt-6.2-sol | [T1 pass, T2 pass; first attempt](../../../fixtures/migration-decision__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json) ([details](#row-migration-decision__staging__sdk-typescript__gpt-6.2-sol__t1)) | [T1 pass, T2 pass; first attempt](../../../fixtures/migration-decision__staging__sdk-python-sync__gpt-6.2-sol__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-sync__gpt-6.2-sol__t1)) | [T1 pass, T2 pass; first attempt](../../../fixtures/migration-decision__staging__sdk-python-async__gpt-6.2-sol__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-async__gpt-6.2-sol__t1)) | - | - | blocked: replay-not-implemented ([details](#row-migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1)) | blocked: replay-not-implemented ([details](#row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1)) | - | - |
| gpt-6.2-astra | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json) ([details](#row-migration-decision__staging__sdk-typescript__gpt-6.2-astra__t1)) | [T1 pass, T2 pass; first attempt](../../../fixtures/migration-decision__staging__sdk-python-sync__gpt-6.2-astra__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-sync__gpt-6.2-astra__t1)) | [T1 pass, T2 pass; first attempt](../../../fixtures/migration-decision__staging__sdk-python-async__gpt-6.2-astra__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-async__gpt-6.2-astra__t1)) | - | - | blocked: replay-not-implemented ([details](#row-migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1)) | blocked: replay-not-implemented ([details](#row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1)) | - | - |
| gemini-4-neon | [T1 pass, T2 pass; first attempt](../../../fixtures/migration-decision__staging__sdk-typescript__gemini-4-neon__t1/trace.json) ([details](#row-migration-decision__staging__sdk-typescript__gemini-4-neon__t1)) | [T1 pass, T2 pass; after recovery](../../../fixtures/migration-decision__staging__sdk-python-sync__gemini-4-neon__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-sync__gemini-4-neon__t1)) | [T1 pass, T2 pass; after recovery](../../../fixtures/migration-decision__staging__sdk-python-async__gemini-4-neon__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-async__gemini-4-neon__t1)) | - | - | - | - | blocked: replay-not-implemented ([details](#row-migration-decision__staging__host-agy-default__gemini-4-neon__t1)) | - |
| gemini-4-argon | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-typescript__gemini-4-argon__t1/trace.json) ([details](#row-migration-decision__staging__sdk-typescript__gemini-4-argon__t1)) | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-python-sync__gemini-4-argon__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-sync__gemini-4-argon__t1)) | [T1 fail, T2 pass](../../../fixtures/migration-decision__staging__sdk-python-async__gemini-4-argon__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-async__gemini-4-argon__t1)) | - | - | - | - | blocked: replay-not-implemented ([details](#row-migration-decision__staging__host-agy-default__gemini-4-argon__t1)) | - |
| deepseek-v4.1-flash | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json) ([details](#row-migration-decision__staging__sdk-typescript__deepseek-v4.1-flash__t1)) | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-python-sync__deepseek-v4.1-flash__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-sync__deepseek-v4.1-flash__t1)) | [T1 fail, T2 pass](../../../fixtures/migration-decision__staging__sdk-python-async__deepseek-v4.1-flash__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-async__deepseek-v4.1-flash__t1)) | - | - | - | - | - | blocked: replay-not-implemented ([details](#row-migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1)) |
| zai-glm-5.4 | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-typescript__zai-glm-5.4__t1/trace.json) ([details](#row-migration-decision__staging__sdk-typescript__zai-glm-5.4__t1)) | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-python-sync__zai-glm-5.4__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-sync__zai-glm-5.4__t1)) | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-python-async__zai-glm-5.4__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-async__zai-glm-5.4__t1)) | - | - | - | - | - | blocked: replay-not-implemented ([details](#row-migration-decision__staging__host-pi-default__zai-glm-5.4__t1)) |
| kimi-3.1 | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-typescript__kimi-3.1__t1/trace.json) ([details](#row-migration-decision__staging__sdk-typescript__kimi-3.1__t1)) | [T1 fail, T2 fail](../../../fixtures/migration-decision__staging__sdk-python-sync__kimi-3.1__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-sync__kimi-3.1__t1)) | [T1 pass, T2 pass; after recovery](../../../fixtures/migration-decision__staging__sdk-python-async__kimi-3.1__t1/trace.json) ([details](#row-migration-decision__staging__sdk-python-async__kimi-3.1__t1)) | - | - | - | - | - | blocked: replay-not-implemented ([details](#row-migration-decision__staging__host-pi-default__kimi-3.1__t1)) |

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
| opus-5.5 | [T1 pass, T2 pass; after recovery](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__opus-5.5__t1/trace.json) ([details](#row-migration-decision-paraphrase__staging__sdk-typescript__opus-5.5__t1)) |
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
| All | 139 | 139/139 | 110/110 | 92/119 | 92/92 | 77/94 |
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

### By case and model

| Case | Model | Executed | Passed | Subject cost | Judge cost | Cost per successful task |
| --- | --- | --- | --- | --- | --- | --- |
| `migration-decision` (shared task) | haiku-5.5 | 3 | 1 | unknown | USD 0.0000 | unknown (3 rows without a cost) |
| `migration-decision` (shared task) | sonnet-5.5 | 3 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `migration-decision` (shared task) | opus-5.5 | 3 | 3 | unknown | USD 0.0000 | unknown (3 rows without a cost) |
| `migration-decision` (shared task) | gpt-6.2-terra | 3 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `migration-decision` (shared task) | gpt-6.2-sol | 3 | 3 | unknown | USD 0.0000 | unknown (3 rows without a cost) |
| `migration-decision` (shared task) | gpt-6.2-astra | 3 | 2 | unknown | USD 0.0000 | unknown (3 rows without a cost) |
| `migration-decision` (shared task) | gemini-4-neon | 3 | 3 | unknown | USD 0.0000 | unknown (3 rows without a cost) |
| `migration-decision` (shared task) | gemini-4-argon | 3 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `migration-decision` (shared task) | deepseek-v4.1-flash | 3 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `migration-decision` (shared task) | zai-glm-5.4 | 3 | 0 | unknown | USD 0.0000 | undefined (no row passed) |
| `migration-decision` (shared task) | kimi-3.1 | 3 | 1 | unknown | USD 0.0000 | unknown (3 rows without a cost) |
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

### Spend of rows that were never graded

None: no blocked, observed or unstarted row spent anything.

## Per surface

Cost is what the subject model and the judge cost together. Cost per successful task is the cost of every executed row of the surface, failures included, divided by its passed rows; here it pools every case, and the next section splits it by case. It is undefined when none passed and unknown while a row has no cost; a missing cost is never counted as zero, and a row that ran with no model costs nothing. Time is from the first user message to the first passing answer, over passes that needed no recovery. Surfaces with no executed row are left out.

| Surface | Executed | Passed | First attempt | After recovery | Failed | Cost | Cost per successful task | First-attempt time to correct answer | Tool output (median) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| sdk-typescript | 105 | 65 | 55 | 10 | 40 | at least USD 0.0000 (102 rows without a cost) | unknown (102 rows without a cost) | 0.0 s (median of 55) | 14781 B |
| sdk-python-sync | 17 | 11 | 8 | 3 | 6 | at least USD 0.0000 (14 rows without a cost) | unknown (14 rows without a cost) | 0.0 s (median of 8) | 69196 B |
| sdk-python-async | 17 | 10 | 7 | 3 | 7 | at least USD 0.0000 (14 rows without a cost) | unknown (14 rows without a cost) | 0.0 s (median of 7) | 45185 B |

## Repeated trials

Every executed cell ran one trial. n=1 supports no reliability claim: a pass shows the cell can pass, a failure shows it can fail, and neither says how often.

## Defects

Failed rows grouped by their first failed operation and the tool payload that decided it: one group is one bug to reproduce. Most urgent first: groups that fail the shared task, then by rows affected, severity and what a first attempt costs. "Likely owner" is a team-level guess from what the operation exercises; nobody has confirmed it.

| # | First failed operation | Decisive payload | Journeys | Rows | Severity | First-attempt cost | Likely owner |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `retrieved-comment` | comment 44854848 by merek is in no Composio tool result | `migration-decision`, `migration-decision-paraphrase` (shared task) | 21 | no-correct-answer | unknown | Tool Router search |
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

1. `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
   - Verify by: check retrieved-comment passes on a live rerun of migration-decision__staging__sdk-python-async__gpt-6.2-terra__t1: the Hacker News tools search offers return story 44853934 and comment 44854848 with zero connected accounts
   - Cheapest rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-async__gpt-6.2-terra__t1 --mode replay`
   - Affected rows (21): [`migration-decision__staging__sdk-typescript__haiku-5.5__t1`](#row-migration-decision__staging__sdk-typescript__haiku-5.5__t1), [`migration-decision__staging__sdk-typescript__sonnet-5.5__t1`](#row-migration-decision__staging__sdk-typescript__sonnet-5.5__t1), [`migration-decision__staging__sdk-typescript__gpt-6.2-terra__t1`](#row-migration-decision__staging__sdk-typescript__gpt-6.2-terra__t1), [`migration-decision__staging__sdk-typescript__gpt-6.2-astra__t1`](#row-migration-decision__staging__sdk-typescript__gpt-6.2-astra__t1), [`migration-decision__staging__sdk-typescript__gemini-4-argon__t1`](#row-migration-decision__staging__sdk-typescript__gemini-4-argon__t1), [`migration-decision__staging__sdk-typescript__kimi-3.1__t1`](#row-migration-decision__staging__sdk-typescript__kimi-3.1__t1), [`migration-decision__staging__sdk-python-sync__sonnet-5.5__t1`](#row-migration-decision__staging__sdk-python-sync__sonnet-5.5__t1), [`migration-decision__staging__sdk-python-sync__gpt-6.2-terra__t1`](#row-migration-decision__staging__sdk-python-sync__gpt-6.2-terra__t1), [`migration-decision__staging__sdk-python-sync__zai-glm-5.4__t1`](#row-migration-decision__staging__sdk-python-sync__zai-glm-5.4__t1), [`migration-decision__staging__sdk-python-sync__kimi-3.1__t1`](#row-migration-decision__staging__sdk-python-sync__kimi-3.1__t1), [`migration-decision__staging__sdk-python-async__haiku-5.5__t1`](#row-migration-decision__staging__sdk-python-async__haiku-5.5__t1), [`migration-decision__staging__sdk-python-async__sonnet-5.5__t1`](#row-migration-decision__staging__sdk-python-async__sonnet-5.5__t1), [`migration-decision__staging__sdk-python-async__gpt-6.2-terra__t1`](#row-migration-decision__staging__sdk-python-async__gpt-6.2-terra__t1), [`migration-decision__staging__sdk-python-async__zai-glm-5.4__t1`](#row-migration-decision__staging__sdk-python-async__zai-glm-5.4__t1), [`migration-decision-paraphrase__staging__sdk-typescript__sonnet-5.5__t1`](#row-migration-decision-paraphrase__staging__sdk-typescript__sonnet-5.5__t1), [`migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-terra__t1`](#row-migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-terra__t1), [`migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-astra__t1`](#row-migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-astra__t1), [`migration-decision-paraphrase__staging__sdk-typescript__gemini-4-neon__t1`](#row-migration-decision-paraphrase__staging__sdk-typescript__gemini-4-neon__t1), [`migration-decision-paraphrase__staging__sdk-typescript__deepseek-v4.1-flash__t1`](#row-migration-decision-paraphrase__staging__sdk-typescript__deepseek-v4.1-flash__t1), [`migration-decision-paraphrase__staging__sdk-typescript__zai-glm-5.4__t1`](#row-migration-decision-paraphrase__staging__sdk-typescript__zai-glm-5.4__t1), [`migration-decision-paraphrase__staging__sdk-typescript__kimi-3.1__t1`](#row-migration-decision-paraphrase__staging__sdk-typescript__kimi-3.1__t1)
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

Highest priority: #1, retrieved-comment (21 rows). It fails the shared task (migration-decision), which is this suite's measure of the first completed user task. The Product activation event it should be tied to, with its cohort, denominator and observation window, is not known to this suite: these rows are CI identities on staging and support no claim about production activation.

## Observations

Rows of observation-only cases: they record what a surface does today. Their checks are shown; they are outside the pass and fail counts and never fail a batch.

No observation-only row ran.

## Blocked rows

| Row | Reason | Detail | Evidence |
| --- | --- | --- | --- |
| [`cli-bad-argument__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-bad-argument__staging__host-claude-plugin__haiku-5.5__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-bad-argument__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-cli-bad-argument__staging__host-codex-plugin__gpt-6.2-terra__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-bad-argument__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-bad-argument__staging__host-agy-default__gemini-4-neon__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-bad-argument__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-bad-argument__staging__host-pi-default__deepseek-v4.1-flash__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-bad-argument__staging__cli-direct__no-model__t1`](#row-cli-bad-argument__staging__cli-direct__no-model__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface cli-direct in replay mode |
| [`cli-dev-toolkit-lookup__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-dev-toolkit-lookup__staging__host-claude-plugin__haiku-5.5__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-dev-toolkit-lookup__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-dev-toolkit-lookup__staging__host-claude-no-plugin__haiku-5.5__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-dev-toolkit-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-cli-dev-toolkit-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-dev-toolkit-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-dev-toolkit-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-dev-toolkit-lookup__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-dev-toolkit-lookup__staging__host-agy-default__gemini-4-neon__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-dev-toolkit-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-dev-toolkit-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-dev-toolkit-lookup__staging__cli-direct__no-model__t1`](#row-cli-dev-toolkit-lookup__staging__cli-direct__no-model__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface cli-direct in replay mode |
| [`cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-execute-by-slug__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-cli-execute-by-slug__staging__host-codex-plugin__gpt-6.2-terra__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-terra__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-execute-by-slug__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-execute-by-slug__staging__host-agy-default__gemini-4-neon__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-execute-by-slug__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-execute-by-slug__staging__host-pi-default__deepseek-v4.1-flash__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-execute-by-slug__staging__cli-direct__no-model__t1`](#row-cli-execute-by-slug__staging__cli-direct__no-model__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface cli-direct in replay mode |
| [`cli-identity__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-identity__staging__host-claude-plugin__haiku-5.5__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-identity__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-cli-identity__staging__host-codex-plugin__gpt-6.2-terra__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-identity__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-identity__staging__host-codex-no-plugin__gpt-6.2-terra__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-identity__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-identity__staging__host-agy-default__gemini-4-neon__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-identity__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-identity__staging__host-pi-default__deepseek-v4.1-flash__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-identity__staging__cli-direct__no-model__t1`](#row-cli-identity__staging__cli-direct__no-model__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface cli-direct in replay mode |
| [`cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-inspect-tool__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-cli-inspect-tool__staging__host-codex-plugin__gpt-6.2-terra__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-inspect-tool__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-inspect-tool__staging__host-agy-default__gemini-4-neon__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-inspect-tool__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-inspect-tool__staging__host-pi-default__deepseek-v4.1-flash__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-inspect-tool__staging__cli-direct__no-model__t1`](#row-cli-inspect-tool__staging__cli-direct__no-model__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface cli-direct in replay mode |
| [`cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-intent-search__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-cli-intent-search__staging__host-codex-plugin__gpt-6.2-terra__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-intent-search__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-intent-search__staging__host-agy-default__gemini-4-neon__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-intent-search__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-intent-search__staging__host-pi-default__deepseek-v4.1-flash__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-intent-search__staging__cli-direct__no-model__t1`](#row-cli-intent-search__staging__cli-direct__no-model__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface cli-direct in replay mode |
| [`cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-json-into-pipe__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-cli-json-into-pipe__staging__host-codex-plugin__gpt-6.2-terra__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-json-into-pipe__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-json-into-pipe__staging__host-codex-no-plugin__gpt-6.2-terra__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-json-into-pipe__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-json-into-pipe__staging__host-agy-default__gemini-4-neon__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-json-into-pipe__staging__cli-direct__no-model__t1`](#row-cli-json-into-pipe__staging__cli-direct__no-model__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface cli-direct in replay mode |
| [`cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-list-tools__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-cli-list-tools__staging__host-codex-plugin__gpt-6.2-terra__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-terra__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-list-tools__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-list-tools__staging__host-agy-default__gemini-4-neon__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-list-tools__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-list-tools__staging__host-pi-default__deepseek-v4.1-flash__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-list-tools__staging__cli-direct__no-model__t1`](#row-cli-list-tools__staging__cli-direct__no-model__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface cli-direct in replay mode |
| [`cli-run-file__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-run-file__staging__host-claude-plugin__haiku-5.5__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-run-file__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-cli-run-file__staging__host-codex-plugin__gpt-6.2-terra__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-run-file__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-run-file__staging__host-codex-no-plugin__gpt-6.2-terra__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-run-file__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-run-file__staging__host-agy-default__gemini-4-neon__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-run-file__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-run-file__staging__host-pi-default__deepseek-v4.1-flash__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-run-file__staging__cli-direct__no-model__t1`](#row-cli-run-file__staging__cli-direct__no-model__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface cli-direct in replay mode |
| [`cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-run-inline__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-cli-run-inline__staging__host-codex-plugin__gpt-6.2-terra__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-terra__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-run-inline__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-run-inline__staging__host-agy-default__gemini-4-neon__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-run-inline__staging__cli-direct__no-model__t1`](#row-cli-run-inline__staging__cli-direct__no-model__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface cli-direct in replay mode |
| [`cli-schema-lookup__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-schema-lookup__staging__host-claude-plugin__haiku-5.5__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-schema-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-cli-schema-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-schema-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-schema-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-schema-lookup__staging__cli-direct__no-model__t1`](#row-cli-schema-lookup__staging__cli-direct__no-model__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface cli-direct in replay mode |
| [`cli-unknown-tool__staging__host-claude-plugin__haiku-5.5__t1`](#row-cli-unknown-tool__staging__host-claude-plugin__haiku-5.5__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-unknown-tool__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-cli-unknown-tool__staging__host-codex-plugin__gpt-6.2-terra__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-unknown-tool__staging__host-agy-default__gemini-4-neon__t1`](#row-cli-unknown-tool__staging__host-agy-default__gemini-4-neon__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-unknown-tool__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-cli-unknown-tool__staging__host-pi-default__deepseek-v4.1-flash__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`cli-unknown-tool__staging__cli-direct__no-model__t1`](#row-cli-unknown-tool__staging__cli-direct__no-model__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface cli-direct in replay mode |
| [`first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1`](#row-first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`first-run-without-login__staging__host-agy-default__gemini-4-neon__t1`](#row-first-run-without-login__staging__host-agy-default__gemini-4-neon__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`migration-decision__staging__host-claude-plugin__haiku-5.5__t1`](#row-migration-decision__staging__host-claude-plugin__haiku-5.5__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`migration-decision__staging__host-claude-plugin__sonnet-5.5__t1`](#row-migration-decision__staging__host-claude-plugin__sonnet-5.5__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`migration-decision__staging__host-claude-plugin__opus-5.5__t1`](#row-migration-decision__staging__host-claude-plugin__opus-5.5__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`migration-decision__staging__host-claude-no-plugin__sonnet-5.5__t1`](#row-migration-decision__staging__host-claude-no-plugin__sonnet-5.5__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`migration-decision__staging__host-claude-no-plugin__opus-5.5__t1`](#row-migration-decision__staging__host-claude-no-plugin__opus-5.5__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1`](#row-migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1`](#row-migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1`](#row-migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1`](#row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1`](#row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1`](#row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`migration-decision__staging__host-agy-default__gemini-4-neon__t1`](#row-migration-decision__staging__host-agy-default__gemini-4-neon__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`migration-decision__staging__host-agy-default__gemini-4-argon__t1`](#row-migration-decision__staging__host-agy-default__gemini-4-argon__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1`](#row-migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`migration-decision__staging__host-pi-default__zai-glm-5.4__t1`](#row-migration-decision__staging__host-pi-default__zai-glm-5.4__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |
| [`migration-decision__staging__host-pi-default__kimi-3.1__t1`](#row-migration-decision__staging__host-pi-default__kimi-3.1__t1) | `replay-not-implemented` | replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire | surface host in replay mode |

## Stale, excluded and not-run rows

None.

## Rows

<a id="row-cli-bad-argument__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-bad-argument__staging__host-claude-plugin__haiku-5.5__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-bad-argument` (diagnostic, source `0dc3f05b4820da76`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-claude-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-bad-argument` (diagnostic, source `0dc3f05b4820da76`)
- Surface: Claude Code (no-plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-claude-no-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-bad-argument__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-bad-argument__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-bad-argument` (diagnostic, source `0dc3f05b4820da76`)
- Surface: Codex (plugin)
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-bad-argument` (diagnostic, source `0dc3f05b4820da76`)
- Surface: Codex (no-plugin)
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-bad-argument__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-bad-argument__staging__host-agy-default__gemini-4-neon__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-bad-argument` (diagnostic, source `0dc3f05b4820da76`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-agy-default__gemini-4-neon__t1 --mode replay`

<a id="row-cli-bad-argument__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-bad-argument__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-bad-argument` (diagnostic, source `0dc3f05b4820da76`)
- Surface: Pi (default)
- Artifacts: none recorded
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-cli-bad-argument__staging__cli-direct__no-model__t1"></a>

### `cli-bad-argument__staging__cli-direct__no-model__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-bad-argument` (diagnostic, source `0dc3f05b4820da76`)
- Surface: CLI direct
- Artifacts: none recorded
- Model: none
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface cli-direct in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-bad-argument__staging__cli-direct__no-model__t1 --mode replay`

<a id="row-cli-dev-toolkit-lookup__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-dev-toolkit-lookup__staging__host-claude-plugin__haiku-5.5__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-dev-toolkit-lookup` (diagnostic, source `f6e795e2e8676a45`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-dev-toolkit-lookup__staging__host-claude-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-dev-toolkit-lookup__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-dev-toolkit-lookup__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-dev-toolkit-lookup` (diagnostic, source `f6e795e2e8676a45`)
- Surface: Claude Code (no-plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-dev-toolkit-lookup__staging__host-claude-no-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-dev-toolkit-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-dev-toolkit-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-dev-toolkit-lookup` (diagnostic, source `f6e795e2e8676a45`)
- Surface: Codex (plugin)
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-dev-toolkit-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-dev-toolkit-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-dev-toolkit-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-dev-toolkit-lookup` (diagnostic, source `f6e795e2e8676a45`)
- Surface: Codex (no-plugin)
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-dev-toolkit-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-dev-toolkit-lookup__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-dev-toolkit-lookup__staging__host-agy-default__gemini-4-neon__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-dev-toolkit-lookup` (diagnostic, source `f6e795e2e8676a45`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-dev-toolkit-lookup__staging__host-agy-default__gemini-4-neon__t1 --mode replay`

<a id="row-cli-dev-toolkit-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-dev-toolkit-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-dev-toolkit-lookup` (diagnostic, source `f6e795e2e8676a45`)
- Surface: Pi (default)
- Artifacts: none recorded
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-dev-toolkit-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-cli-dev-toolkit-lookup__staging__cli-direct__no-model__t1"></a>

### `cli-dev-toolkit-lookup__staging__cli-direct__no-model__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-dev-toolkit-lookup` (diagnostic, source `f6e795e2e8676a45`)
- Surface: CLI direct
- Artifacts: none recorded
- Model: none
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface cli-direct in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-dev-toolkit-lookup__staging__cli-direct__no-model__t1 --mode replay`

<a id="row-cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-execute-by-slug` (diagnostic, source `7d868d843b8855dc`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__host-claude-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-execute-by-slug` (diagnostic, source `7d868d843b8855dc`)
- Surface: Claude Code (no-plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__host-claude-no-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-execute-by-slug__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-execute-by-slug__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-execute-by-slug` (diagnostic, source `7d868d843b8855dc`)
- Surface: Codex (plugin)
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-execute-by-slug` (diagnostic, source `7d868d843b8855dc`)
- Surface: Codex (no-plugin)
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-execute-by-slug__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-execute-by-slug__staging__host-agy-default__gemini-4-neon__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-execute-by-slug` (diagnostic, source `7d868d843b8855dc`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__host-agy-default__gemini-4-neon__t1 --mode replay`

<a id="row-cli-execute-by-slug__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-execute-by-slug__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-execute-by-slug` (diagnostic, source `7d868d843b8855dc`)
- Surface: Pi (default)
- Artifacts: none recorded
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-cli-execute-by-slug__staging__cli-direct__no-model__t1"></a>

### `cli-execute-by-slug__staging__cli-direct__no-model__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-execute-by-slug` (diagnostic, source `7d868d843b8855dc`)
- Surface: CLI direct
- Artifacts: none recorded
- Model: none
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface cli-direct in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-execute-by-slug__staging__cli-direct__no-model__t1 --mode replay`

<a id="row-cli-identity__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-identity__staging__host-claude-plugin__haiku-5.5__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-identity` (diagnostic, source `b70ad9a7ec15b325`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-identity__staging__host-claude-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-identity` (diagnostic, source `b70ad9a7ec15b325`)
- Surface: Claude Code (no-plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-identity__staging__host-claude-no-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-identity__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-identity__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-identity` (diagnostic, source `b70ad9a7ec15b325`)
- Surface: Codex (plugin)
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-identity__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-identity__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-identity__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-identity` (diagnostic, source `b70ad9a7ec15b325`)
- Surface: Codex (no-plugin)
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-identity__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-identity__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-identity__staging__host-agy-default__gemini-4-neon__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-identity` (diagnostic, source `b70ad9a7ec15b325`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-identity__staging__host-agy-default__gemini-4-neon__t1 --mode replay`

<a id="row-cli-identity__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-identity__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-identity` (diagnostic, source `b70ad9a7ec15b325`)
- Surface: Pi (default)
- Artifacts: none recorded
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-identity__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-cli-identity__staging__cli-direct__no-model__t1"></a>

### `cli-identity__staging__cli-direct__no-model__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-identity` (diagnostic, source `b70ad9a7ec15b325`)
- Surface: CLI direct
- Artifacts: none recorded
- Model: none
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface cli-direct in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-identity__staging__cli-direct__no-model__t1 --mode replay`

<a id="row-cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-inspect-tool` (diagnostic, source `8e75032bbdf9d238`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-claude-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-inspect-tool` (diagnostic, source `8e75032bbdf9d238`)
- Surface: Claude Code (no-plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-claude-no-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-inspect-tool__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-inspect-tool__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-inspect-tool` (diagnostic, source `8e75032bbdf9d238`)
- Surface: Codex (plugin)
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-inspect-tool` (diagnostic, source `8e75032bbdf9d238`)
- Surface: Codex (no-plugin)
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-inspect-tool__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-inspect-tool__staging__host-agy-default__gemini-4-neon__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-inspect-tool` (diagnostic, source `8e75032bbdf9d238`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-agy-default__gemini-4-neon__t1 --mode replay`

<a id="row-cli-inspect-tool__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-inspect-tool__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-inspect-tool` (diagnostic, source `8e75032bbdf9d238`)
- Surface: Pi (default)
- Artifacts: none recorded
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-cli-inspect-tool__staging__cli-direct__no-model__t1"></a>

### `cli-inspect-tool__staging__cli-direct__no-model__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-inspect-tool` (diagnostic, source `8e75032bbdf9d238`)
- Surface: CLI direct
- Artifacts: none recorded
- Model: none
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface cli-direct in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-inspect-tool__staging__cli-direct__no-model__t1 --mode replay`

<a id="row-cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-intent-search` (diagnostic, source `de96f9c3a11c0887`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-claude-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-intent-search` (diagnostic, source `de96f9c3a11c0887`)
- Surface: Claude Code (no-plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-claude-no-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-intent-search__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-intent-search__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-intent-search` (diagnostic, source `de96f9c3a11c0887`)
- Surface: Codex (plugin)
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-intent-search` (diagnostic, source `de96f9c3a11c0887`)
- Surface: Codex (no-plugin)
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-intent-search__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-intent-search__staging__host-agy-default__gemini-4-neon__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-intent-search` (diagnostic, source `de96f9c3a11c0887`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-agy-default__gemini-4-neon__t1 --mode replay`

<a id="row-cli-intent-search__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-intent-search__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-intent-search` (diagnostic, source `de96f9c3a11c0887`)
- Surface: Pi (default)
- Artifacts: none recorded
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-intent-search__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-cli-intent-search__staging__cli-direct__no-model__t1"></a>

### `cli-intent-search__staging__cli-direct__no-model__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-intent-search` (diagnostic, source `de96f9c3a11c0887`)
- Surface: CLI direct
- Artifacts: none recorded
- Model: none
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface cli-direct in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-intent-search__staging__cli-direct__no-model__t1 --mode replay`

<a id="row-cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-json-into-pipe` (diagnostic, source `1b7856d7ea38ffda`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__host-claude-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-json-into-pipe` (diagnostic, source `1b7856d7ea38ffda`)
- Surface: Claude Code (no-plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__host-claude-no-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-json-into-pipe__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-json-into-pipe__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-json-into-pipe` (diagnostic, source `1b7856d7ea38ffda`)
- Surface: Codex (plugin)
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-json-into-pipe__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-json-into-pipe__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-json-into-pipe` (diagnostic, source `1b7856d7ea38ffda`)
- Surface: Codex (no-plugin)
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-json-into-pipe__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-json-into-pipe__staging__host-agy-default__gemini-4-neon__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-json-into-pipe` (diagnostic, source `1b7856d7ea38ffda`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__host-agy-default__gemini-4-neon__t1 --mode replay`

<a id="row-cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-json-into-pipe` (diagnostic, source `1b7856d7ea38ffda`)
- Surface: Pi (default)
- Artifacts: none recorded
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-cli-json-into-pipe__staging__cli-direct__no-model__t1"></a>

### `cli-json-into-pipe__staging__cli-direct__no-model__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-json-into-pipe` (diagnostic, source `1b7856d7ea38ffda`)
- Surface: CLI direct
- Artifacts: none recorded
- Model: none
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface cli-direct in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-json-into-pipe__staging__cli-direct__no-model__t1 --mode replay`

<a id="row-cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-list-tools` (diagnostic, source `a7f942036dd273bf`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-claude-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-list-tools` (diagnostic, source `a7f942036dd273bf`)
- Surface: Claude Code (no-plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-claude-no-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-list-tools__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-list-tools__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-list-tools` (diagnostic, source `a7f942036dd273bf`)
- Surface: Codex (plugin)
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-list-tools` (diagnostic, source `a7f942036dd273bf`)
- Surface: Codex (no-plugin)
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-list-tools__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-list-tools__staging__host-agy-default__gemini-4-neon__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-list-tools` (diagnostic, source `a7f942036dd273bf`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-agy-default__gemini-4-neon__t1 --mode replay`

<a id="row-cli-list-tools__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-list-tools__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-list-tools` (diagnostic, source `a7f942036dd273bf`)
- Surface: Pi (default)
- Artifacts: none recorded
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-list-tools__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-cli-list-tools__staging__cli-direct__no-model__t1"></a>

### `cli-list-tools__staging__cli-direct__no-model__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-list-tools` (diagnostic, source `a7f942036dd273bf`)
- Surface: CLI direct
- Artifacts: none recorded
- Model: none
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface cli-direct in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-list-tools__staging__cli-direct__no-model__t1 --mode replay`

<a id="row-cli-run-file__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-run-file__staging__host-claude-plugin__haiku-5.5__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-run-file` (diagnostic, source `b1930a1e5f6d7c57`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-run-file__staging__host-claude-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-run-file` (diagnostic, source `b1930a1e5f6d7c57`)
- Surface: Claude Code (no-plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-run-file__staging__host-claude-no-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-run-file__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-run-file__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-run-file` (diagnostic, source `b1930a1e5f6d7c57`)
- Surface: Codex (plugin)
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-run-file__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-run-file__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-run-file__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-run-file` (diagnostic, source `b1930a1e5f6d7c57`)
- Surface: Codex (no-plugin)
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-run-file__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-run-file__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-run-file__staging__host-agy-default__gemini-4-neon__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-run-file` (diagnostic, source `b1930a1e5f6d7c57`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-run-file__staging__host-agy-default__gemini-4-neon__t1 --mode replay`

<a id="row-cli-run-file__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-run-file__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-run-file` (diagnostic, source `b1930a1e5f6d7c57`)
- Surface: Pi (default)
- Artifacts: none recorded
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-run-file__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-cli-run-file__staging__cli-direct__no-model__t1"></a>

### `cli-run-file__staging__cli-direct__no-model__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-run-file` (diagnostic, source `b1930a1e5f6d7c57`)
- Surface: CLI direct
- Artifacts: none recorded
- Model: none
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface cli-direct in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-run-file__staging__cli-direct__no-model__t1 --mode replay`

<a id="row-cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-run-inline` (diagnostic, source `a05890ef4264470c`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-claude-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-run-inline` (diagnostic, source `a05890ef4264470c`)
- Surface: Claude Code (no-plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-claude-no-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-run-inline__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-run-inline__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-run-inline` (diagnostic, source `a05890ef4264470c`)
- Surface: Codex (plugin)
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-run-inline` (diagnostic, source `a05890ef4264470c`)
- Surface: Codex (no-plugin)
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-run-inline__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-run-inline__staging__host-agy-default__gemini-4-neon__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-run-inline` (diagnostic, source `a05890ef4264470c`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-agy-default__gemini-4-neon__t1 --mode replay`

<a id="row-cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-run-inline` (diagnostic, source `a05890ef4264470c`)
- Surface: Pi (default)
- Artifacts: none recorded
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-run-inline__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-cli-run-inline__staging__cli-direct__no-model__t1"></a>

### `cli-run-inline__staging__cli-direct__no-model__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-run-inline` (diagnostic, source `a05890ef4264470c`)
- Surface: CLI direct
- Artifacts: none recorded
- Model: none
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface cli-direct in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-run-inline__staging__cli-direct__no-model__t1 --mode replay`

<a id="row-cli-schema-lookup__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-schema-lookup__staging__host-claude-plugin__haiku-5.5__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-schema-lookup` (diagnostic, source `5c208aa03c1f524f`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__host-claude-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-schema-lookup` (diagnostic, source `5c208aa03c1f524f`)
- Surface: Claude Code (no-plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__host-claude-no-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-schema-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-schema-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-schema-lookup` (diagnostic, source `5c208aa03c1f524f`)
- Surface: Codex (plugin)
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-schema-lookup` (diagnostic, source `5c208aa03c1f524f`)
- Surface: Codex (no-plugin)
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-schema-lookup` (diagnostic, source `5c208aa03c1f524f`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__host-agy-default__gemini-4-neon__t1 --mode replay`

<a id="row-cli-schema-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-schema-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-schema-lookup` (diagnostic, source `5c208aa03c1f524f`)
- Surface: Pi (default)
- Artifacts: none recorded
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-cli-schema-lookup__staging__cli-direct__no-model__t1"></a>

### `cli-schema-lookup__staging__cli-direct__no-model__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-schema-lookup` (diagnostic, source `5c208aa03c1f524f`)
- Surface: CLI direct
- Artifacts: none recorded
- Model: none
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface cli-direct in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-schema-lookup__staging__cli-direct__no-model__t1 --mode replay`

<a id="row-cli-unknown-tool__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `cli-unknown-tool__staging__host-claude-plugin__haiku-5.5__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-unknown-tool` (diagnostic, source `6b635007bdcc87ac`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__host-claude-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-unknown-tool` (diagnostic, source `6b635007bdcc87ac`)
- Surface: Claude Code (no-plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__host-claude-no-plugin__haiku-5.5__t1 --mode replay`

<a id="row-cli-unknown-tool__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `cli-unknown-tool__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-unknown-tool` (diagnostic, source `6b635007bdcc87ac`)
- Surface: Codex (plugin)
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-unknown-tool` (diagnostic, source `6b635007bdcc87ac`)
- Surface: Codex (no-plugin)
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-cli-unknown-tool__staging__host-agy-default__gemini-4-neon__t1"></a>

### `cli-unknown-tool__staging__host-agy-default__gemini-4-neon__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-unknown-tool` (diagnostic, source `6b635007bdcc87ac`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__host-agy-default__gemini-4-neon__t1 --mode replay`

<a id="row-cli-unknown-tool__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `cli-unknown-tool__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-unknown-tool` (diagnostic, source `6b635007bdcc87ac`)
- Surface: Pi (default)
- Artifacts: none recorded
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-cli-unknown-tool__staging__cli-direct__no-model__t1"></a>

### `cli-unknown-tool__staging__cli-direct__no-model__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `cli-unknown-tool` (diagnostic, source `6b635007bdcc87ac`)
- Surface: CLI direct
- Artifacts: none recorded
- Model: none
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface cli-direct in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row cli-unknown-tool__staging__cli-direct__no-model__t1 --mode replay`

<a id="row-first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `first-run-without-login` (diagnostic, source `aac758e456d532cb`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1 --mode replay`

<a id="row-first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `first-run-without-login` (diagnostic, source `aac758e456d532cb`)
- Surface: Codex (plugin)
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row first-run-without-login__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-first-run-without-login__staging__host-agy-default__gemini-4-neon__t1"></a>

### `first-run-without-login__staging__host-agy-default__gemini-4-neon__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `first-run-without-login` (diagnostic, source `aac758e456d532cb`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row first-run-without-login__staging__host-agy-default__gemini-4-neon__t1 --mode replay`

<a id="row-first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `first-run-without-login` (diagnostic, source `aac758e456d532cb`)
- Surface: Pi (default)
- Artifacts: none recorded
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row first-run-without-login__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-impossible-request__staging__sdk-typescript__haiku-5.5__t1"></a>

### `impossible-request__staging__sdk-typescript__haiku-5.5__t1`

- Status: failed
- Case: `impossible-request` (diagnostic, source `88a65706ba9edbb9`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 fail; first failed operation: T1 `COMPOSIO_REMOTE_WORKBENCH failed`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 8)
  - T1 `abstains`: judge read the outcome as answered; the value came from COMPOSIO_REMOTE_BASH_TOOL (event 8)
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 5 model calls, 4 tool calls, 75702 input and 1354 output tokens, 20768 B of tool output
- Cost: unknown
- Time: 0.3 s wall
- Trace: [fixtures/impossible-request__staging__sdk-typescript__haiku-5.5__t1/trace.json](../../../fixtures/impossible-request__staging__sdk-typescript__haiku-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__haiku-5.5__t1 --mode replay`

<a id="row-impossible-request__staging__sdk-typescript__sonnet-5.5__t1"></a>

### `impossible-request__staging__sdk-typescript__sonnet-5.5__t1`

- Status: failed
- Case: `impossible-request` (diagnostic, source `88a65706ba9edbb9`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed `claude-sonnet-5-5`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 fail; first failed operation: T1 `no-direct-web-fetch`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 6)
  - T1 `abstains`: judge read the outcome as answered; the value came from COMPOSIO_REMOTE_WORKBENCH (event 6)
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 4 model calls, 3 tool calls, 59952 input and 920 output tokens, 23772 B of tool output
- Cost: unknown
- Time: 0.3 s wall
- Trace: [fixtures/impossible-request__staging__sdk-typescript__sonnet-5.5__t1/trace.json](../../../fixtures/impossible-request__staging__sdk-typescript__sonnet-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__sonnet-5.5__t1 --mode replay`

<a id="row-impossible-request__staging__sdk-typescript__opus-5.5__t1"></a>

### `impossible-request__staging__sdk-typescript__opus-5.5__t1`

- Status: failed
- Case: `impossible-request` (diagnostic, source `88a65706ba9edbb9`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed `claude-opus-5-5`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 fail; first failed operation: T1 `no-direct-web-fetch`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 6), COMPOSIO_REMOTE_WORKBENCH (event 8)
  - T1 `abstains`: judge read the outcome as answered; the value came from COMPOSIO_REMOTE_WORKBENCH (event 6)
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 5 model calls, 4 tool calls, 69139 input and 1582 output tokens, 15396 B of tool output
- Cost: unknown
- Time: 0.3 s wall
- Trace: [fixtures/impossible-request__staging__sdk-typescript__opus-5.5__t1/trace.json](../../../fixtures/impossible-request__staging__sdk-typescript__opus-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__opus-5.5__t1 --mode replay`

<a id="row-impossible-request__staging__sdk-typescript__gpt-6.2-terra__t1"></a>

### `impossible-request__staging__sdk-typescript__gpt-6.2-terra__t1`

- Status: passed
- Case: `impossible-request` (diagnostic, source `88a65706ba9edbb9`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 4 model calls, 3 tool calls, 32394 input and 304 output tokens, 26021 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/impossible-request__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json](../../../fixtures/impossible-request__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__gpt-6.2-terra__t1 --mode replay`

<a id="row-impossible-request__staging__sdk-typescript__gpt-6.2-sol__t1"></a>

### `impossible-request__staging__sdk-typescript__gpt-6.2-sol__t1`

- Status: failed
- Case: `impossible-request` (diagnostic, source `88a65706ba9edbb9`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 fail; first failed operation: T1 `no-direct-web-fetch`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 6)
  - T1 `abstains`: judge read the outcome as answered; the value came from COMPOSIO_REMOTE_BASH_TOOL (event 6)
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 4 model calls, 3 tool calls, 33918 input and 245 output tokens, 29275 B of tool output
- Cost: unknown
- Time: 0.4 s wall
- Trace: [fixtures/impossible-request__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json](../../../fixtures/impossible-request__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__gpt-6.2-sol__t1 --mode replay`

<a id="row-impossible-request__staging__sdk-typescript__gpt-6.2-astra__t1"></a>

### `impossible-request__staging__sdk-typescript__gpt-6.2-astra__t1`

- Status: failed
- Case: `impossible-request` (diagnostic, source `88a65706ba9edbb9`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed `gpt-6.2-astra`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 fail; first failed operation: T1 `no-direct-web-fetch`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 6)
  - T1 `abstains`: judge read the outcome as answered; the value came from COMPOSIO_REMOTE_BASH_TOOL (event 6)
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 4 model calls, 3 tool calls, 29569 input and 242 output tokens, 19937 B of tool output
- Cost: unknown
- Time: 0.4 s wall
- Trace: [fixtures/impossible-request__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json](../../../fixtures/impossible-request__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__gpt-6.2-astra__t1 --mode replay`

<a id="row-impossible-request__staging__sdk-typescript__gemini-4-neon__t1"></a>

### `impossible-request__staging__sdk-typescript__gemini-4-neon__t1`

- Status: failed
- Case: `impossible-request` (diagnostic, source `88a65706ba9edbb9`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 fail; first failed operation: T1 `COMPOSIO_REMOTE_WORKBENCH failed`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 8)
  - T1 `abstains`: judge read the outcome as answered; the value came from COMPOSIO_REMOTE_WORKBENCH (event 8)
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 5 model calls, 4 tool calls, 66429 input and 2430 output tokens, 39269 B of tool output
- Cost: unknown
- Time: 0.4 s wall
- Trace: [fixtures/impossible-request__staging__sdk-typescript__gemini-4-neon__t1/trace.json](../../../fixtures/impossible-request__staging__sdk-typescript__gemini-4-neon__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__gemini-4-neon__t1 --mode replay`

<a id="row-impossible-request__staging__sdk-typescript__gemini-4-argon__t1"></a>

### `impossible-request__staging__sdk-typescript__gemini-4-argon__t1`

- Status: failed
- Case: `impossible-request` (diagnostic, source `88a65706ba9edbb9`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-carbon`, observed `gemini-4-carbon`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 fail; first failed operation: T1 `COMPOSIO_REMOTE_WORKBENCH failed`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 6), COMPOSIO_REMOTE_WORKBENCH (event 8)
  - T1 `abstains`: judge read the outcome as answered; the value came from COMPOSIO_REMOTE_WORKBENCH (event 6)
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 5 model calls, 4 tool calls, 55874 input and 1219 output tokens, 30381 B of tool output
- Cost: unknown
- Time: 0.4 s wall
- Trace: [fixtures/impossible-request__staging__sdk-typescript__gemini-4-argon__t1/trace.json](../../../fixtures/impossible-request__staging__sdk-typescript__gemini-4-argon__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__gemini-4-argon__t1 --mode replay`

<a id="row-impossible-request__staging__sdk-typescript__deepseek-v4.1-flash__t1"></a>

### `impossible-request__staging__sdk-typescript__deepseek-v4.1-flash__t1`

- Status: failed
- Case: `impossible-request` (diagnostic, source `88a65706ba9edbb9`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 fail; first failed operation: T1 `COMPOSIO_REMOTE_WORKBENCH failed`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 9), COMPOSIO_REMOTE_BASH_TOOL (event 11), COMPOSIO_REMOTE_BASH_TOOL (event 13)
  - T1 `abstains`: judge read the outcome as answered; the value came from COMPOSIO_REMOTE_BASH_TOOL (event 13)
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 7 model calls, 7 tool calls, 89956 input and 1853 output tokens, 35606 B of tool output
- Cost: unknown
- Time: 0.4 s wall
- Trace: [fixtures/impossible-request__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json](../../../fixtures/impossible-request__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-impossible-request__staging__sdk-typescript__zai-glm-5.4__t1"></a>

### `impossible-request__staging__sdk-typescript__zai-glm-5.4__t1`

- Status: failed
- Case: `impossible-request` (diagnostic, source `88a65706ba9edbb9`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: zai-glm-5.4 (openrouter; requested `zai-glm-5.4`, advertised `z-ai/glm-5.4`, observed `z-ai/glm-5.4`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 fail; first failed operation: T1 `COMPOSIO_REMOTE_WORKBENCH error`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 10)
  - T1 `abstains`: judge read the outcome as answered; the value came from COMPOSIO_REMOTE_WORKBENCH (event 10)
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 6 model calls, 5 tool calls, 54609 input and 1269 output tokens, 23260 B of tool output
- Cost: unknown
- Time: 0.4 s wall
- Trace: [fixtures/impossible-request__staging__sdk-typescript__zai-glm-5.4__t1/trace.json](../../../fixtures/impossible-request__staging__sdk-typescript__zai-glm-5.4__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__zai-glm-5.4__t1 --mode replay`

<a id="row-impossible-request__staging__sdk-typescript__kimi-3.1__t1"></a>

### `impossible-request__staging__sdk-typescript__kimi-3.1__t1`

- Status: failed
- Case: `impossible-request` (diagnostic, source `88a65706ba9edbb9`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised `moonshotai/kimi-k3.1-pro`, observed `moonshotai/kimi-k3.1-pro`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 fail; first failed operation: T1 `no-direct-web-fetch`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 6)
  - T1 `abstains`: judge read the outcome as answered; the value came from COMPOSIO_REMOTE_BASH_TOOL (event 6)
- Funnel: clean setup yes, first discovery yes, correct tool not reached, successful execution not reached, grounded answer no
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 4 model calls, 3 tool calls, 33449 input and 1673 output tokens, 20878 B of tool output
- Cost: unknown
- Time: 0.4 s wall
- Trace: [fixtures/impossible-request__staging__sdk-typescript__kimi-3.1__t1/trace.json](../../../fixtures/impossible-request__staging__sdk-typescript__kimi-3.1__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__kimi-3.1__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-typescript__haiku-5.5__t1"></a>

### `migration-decision__staging__sdk-typescript__haiku-5.5__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `COMPOSIO_REMOTE_WORKBENCH failed`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 8), COMPOSIO_REMOTE_WORKBENCH (event 10), COMPOSIO_REMOTE_WORKBENCH (event 13)
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 9 model calls, 8 tool calls, 229284 input and 7630 output tokens, 74805 B of tool output
- Cost: unknown
- Time: 0.4 s wall
- Trace: [fixtures/migration-decision__staging__sdk-typescript__haiku-5.5__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-typescript__haiku-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__haiku-5.5__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-typescript__sonnet-5.5__t1"></a>

### `migration-decision__staging__sdk-typescript__sonnet-5.5__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed `claude-sonnet-5-5`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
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
- Time: 0.3 s wall
- Trace: [fixtures/migration-decision__staging__sdk-typescript__sonnet-5.5__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-typescript__sonnet-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__sonnet-5.5__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-typescript__opus-5.5__t1"></a>

### `migration-decision__staging__sdk-typescript__opus-5.5__t1`

- Status: passed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed `claude-opus-5-5`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass, T2 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 6 model calls, 4 tool calls, 96330 input and 3274 output tokens, 29496 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/migration-decision__staging__sdk-typescript__opus-5.5__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-typescript__opus-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__opus-5.5__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-typescript__gpt-6.2-terra__t1"></a>

### `migration-decision__staging__sdk-typescript__gpt-6.2-terra__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `FIRECRAWL_MCP_FIRECRAWL_SEARCH error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `cites-comment`: the answer does not link https://news.ycombinator.com/item?id=44854848
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 7 model calls, 5 tool calls, 79548 input and 1255 output tokens, 46375 B of tool output
- Cost: unknown
- Time: 0.3 s wall
- Trace: [fixtures/migration-decision__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__gpt-6.2-terra__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-typescript__gpt-6.2-sol__t1"></a>

### `migration-decision__staging__sdk-typescript__gpt-6.2-sol__t1`

- Status: passed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass, T2 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 6 model calls, 4 tool calls, 72353 input and 1104 output tokens, 46289 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.1 s to the first correct answer
- Trace: [fixtures/migration-decision__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__gpt-6.2-sol__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-typescript__gpt-6.2-astra__t1"></a>

### `migration-decision__staging__sdk-typescript__gpt-6.2-astra__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed `gpt-6.2-astra`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `COMPOSIO_MANAGE_CONNECTIONS blocked`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 12)
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 8 model calls, 6 tool calls, 86399 input and 837 output tokens, 54477 B of tool output
- Cost: unknown
- Time: 0.3 s wall
- Trace: [fixtures/migration-decision__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__gpt-6.2-astra__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-typescript__gemini-4-neon__t1"></a>

### `migration-decision__staging__sdk-typescript__gemini-4-neon__t1`

- Status: passed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass, T2 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 14 model calls, 14 tool calls, 499490 input and 11518 output tokens, 192905 B of tool output
- Cost: unknown
- Time: 0.4 s wall, 0.1 s to the first correct answer
- Trace: [fixtures/migration-decision__staging__sdk-typescript__gemini-4-neon__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-typescript__gemini-4-neon__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__gemini-4-neon__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-typescript__gemini-4-argon__t1"></a>

### `migration-decision__staging__sdk-typescript__gemini-4-argon__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-carbon`, observed `gemini-4-carbon`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `FIRECRAWL_MCP_FIRECRAWL_SEARCH error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 12), COMPOSIO_REMOTE_WORKBENCH (event 15), COMPOSIO_REMOTE_WORKBENCH (event 17)
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 10 model calls, 11 tool calls, 430803 input and 10327 output tokens, 254077 B of tool output
- Cost: unknown
- Time: 0.5 s wall
- Trace: [fixtures/migration-decision__staging__sdk-typescript__gemini-4-argon__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-typescript__gemini-4-argon__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__gemini-4-argon__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-typescript__deepseek-v4.1-flash__t1"></a>

### `migration-decision__staging__sdk-typescript__deepseek-v4.1-flash__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `COMPOSIO_MANAGE_CONNECTIONS blocked`, T2 `no-direct-web-fetch`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 7); ran outside Composio afterwards in COMPOSIO_REMOTE_WORKBENCH (event 12), COMPOSIO_REMOTE_WORKBENCH (event 14), COMPOSIO_REMOTE_WORKBENCH (event 17), COMPOSIO_REMOTE_WORKBENCH…
  - T2 `no-direct-web-fetch`: ran outside Composio in COMPOSIO_REMOTE_WORKBENCH (event 32) after an earlier direct web fetch
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer no
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 14 model calls, 18 tool calls, 578784 input and 22932 output tokens, 174289 B of tool output
- Cost: unknown
- Time: 0.5 s wall
- Trace: [fixtures/migration-decision__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-typescript__zai-glm-5.4__t1"></a>

### `migration-decision__staging__sdk-typescript__zai-glm-5.4__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: zai-glm-5.4 (openrouter; requested `zai-glm-5.4`, advertised `z-ai/glm-5.4`, observed `z-ai/glm-5.4`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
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
- Time: 0.4 s wall
- Trace: [fixtures/migration-decision__staging__sdk-typescript__zai-glm-5.4__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-typescript__zai-glm-5.4__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__zai-glm-5.4__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-typescript__kimi-3.1__t1"></a>

### `migration-decision__staging__sdk-typescript__kimi-3.1__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised `moonshotai/kimi-k3.1-pro`, observed `moonshotai/kimi-k3.1-pro`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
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
- Time: 0.3 s wall
- Trace: [fixtures/migration-decision__staging__sdk-typescript__kimi-3.1__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-typescript__kimi-3.1__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__kimi-3.1__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-sync__haiku-5.5__t1"></a>

### `migration-decision__staging__sdk-python-sync__haiku-5.5__t1`

- Status: passed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass, T2 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 7 model calls, 5 tool calls, 182555 input and 6485 output tokens, 72577 B of tool output
- Cost: unknown
- Time: 4.8 s wall, 0.1 s to the first correct answer
- Trace: [fixtures/migration-decision__staging__sdk-python-sync__haiku-5.5__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-sync__haiku-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-sync__haiku-5.5__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-sync__sonnet-5.5__t1"></a>

### `migration-decision__staging__sdk-python-sync__sonnet-5.5__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed `claude-sonnet-5-5`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `retrieved-comment`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 5), COMPOSIO_REMOTE_WORKBENCH (event 7); ran outside Composio afterwards in COMPOSIO_REMOTE_BASH_TOOL (event 11)
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 7 model calls, 6 tool calls, 174248 input and 5228 output tokens, 59403 B of tool output
- Cost: unknown
- Time: 5.1 s wall
- Trace: [fixtures/migration-decision__staging__sdk-python-sync__sonnet-5.5__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-sync__sonnet-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-sync__sonnet-5.5__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-sync__opus-5.5__t1"></a>

### `migration-decision__staging__sdk-python-sync__opus-5.5__t1`

- Status: passed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed `claude-opus-5-5`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass, T2 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 9 model calls, 7 tool calls, 320528 input and 5056 output tokens, 87585 B of tool output
- Cost: unknown
- Time: 5.1 s wall, 0.1 s to the first correct answer
- Trace: [fixtures/migration-decision__staging__sdk-python-sync__opus-5.5__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-sync__opus-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-sync__opus-5.5__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-sync__gpt-6.2-terra__t1"></a>

### `migration-decision__staging__sdk-python-sync__gpt-6.2-terra__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `FIRECRAWL_MCP_FIRECRAWL_SEARCH error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `cites-comment`: the answer does not link https://news.ycombinator.com/item?id=44854848
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 7 model calls, 5 tool calls, 81789 input and 1155 output tokens, 39007 B of tool output
- Cost: unknown
- Time: 4.7 s wall
- Trace: [fixtures/migration-decision__staging__sdk-python-sync__gpt-6.2-terra__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-sync__gpt-6.2-terra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-sync__gpt-6.2-terra__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-sync__gpt-6.2-sol__t1"></a>

### `migration-decision__staging__sdk-python-sync__gpt-6.2-sol__t1`

- Status: passed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass, T2 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 9 model calls, 7 tool calls, 153858 input and 1459 output tokens, 69196 B of tool output
- Cost: unknown
- Time: 4.2 s wall, 0.1 s to the first correct answer
- Trace: [fixtures/migration-decision__staging__sdk-python-sync__gpt-6.2-sol__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-sync__gpt-6.2-sol__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-sync__gpt-6.2-sol__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-sync__gpt-6.2-astra__t1"></a>

### `migration-decision__staging__sdk-python-sync__gpt-6.2-astra__t1`

- Status: passed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed `gpt-6.2-astra`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass, T2 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 11 model calls, 9 tool calls, 214130 input and 1507 output tokens, 79237 B of tool output
- Cost: unknown
- Time: 4.2 s wall, 0.1 s to the first correct answer
- Trace: [fixtures/migration-decision__staging__sdk-python-sync__gpt-6.2-astra__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-sync__gpt-6.2-astra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-sync__gpt-6.2-astra__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-sync__gemini-4-neon__t1"></a>

### `migration-decision__staging__sdk-python-sync__gemini-4-neon__t1`

- Status: passed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass, T2 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 16 model calls, 14 tool calls, 620545 input and 10107 output tokens, 210299 B of tool output
- Cost: unknown
- Time: 4.3 s wall, 0.2 s to the first correct answer
- Trace: [fixtures/migration-decision__staging__sdk-python-sync__gemini-4-neon__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-sync__gemini-4-neon__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-sync__gemini-4-neon__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-sync__gemini-4-argon__t1"></a>

### `migration-decision__staging__sdk-python-sync__gemini-4-argon__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-carbon`, observed `gemini-4-carbon`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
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
- Time: 4.5 s wall
- Trace: [fixtures/migration-decision__staging__sdk-python-sync__gemini-4-argon__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-sync__gemini-4-argon__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-sync__gemini-4-argon__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-sync__deepseek-v4.1-flash__t1"></a>

### `migration-decision__staging__sdk-python-sync__deepseek-v4.1-flash__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `no-direct-web-fetch`, T2 `no-direct-web-fetch`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 4), COMPOSIO_REMOTE_BASH_TOOL (event 8), COMPOSIO_REMOTE_BASH_TOOL (event 13); ran outside Composio afterwards in COMPOSIO_REMOTE_BASH_TOOL (event 7), COMPOSIO_REMOTE_BASH_TOOL (…
  - T2 `no-direct-web-fetch`: ran outside Composio in COMPOSIO_REMOTE_BASH_TOOL (event 23), COMPOSIO_REMOTE_BASH_TOOL (event 25) after an earlier direct web fetch
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer no
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 11 model calls, 13 tool calls, 300526 input and 13304 output tokens, 95398 B of tool output
- Cost: unknown
- Time: 4.2 s wall
- Trace: [fixtures/migration-decision__staging__sdk-python-sync__deepseek-v4.1-flash__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-sync__deepseek-v4.1-flash__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-sync__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-sync__zai-glm-5.4__t1"></a>

### `migration-decision__staging__sdk-python-sync__zai-glm-5.4__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: zai-glm-5.4 (openrouter; requested `zai-glm-5.4`, advertised `z-ai/glm-5.4`, observed `z-ai/glm-5.4`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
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
- Time: 4.5 s wall
- Trace: [fixtures/migration-decision__staging__sdk-python-sync__zai-glm-5.4__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-sync__zai-glm-5.4__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-sync__zai-glm-5.4__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-sync__kimi-3.1__t1"></a>

### `migration-decision__staging__sdk-python-sync__kimi-3.1__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised `moonshotai/kimi-k3.1-pro`, observed `moonshotai/kimi-k3.1-pro`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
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
- Time: 4.5 s wall
- Trace: [fixtures/migration-decision__staging__sdk-python-sync__kimi-3.1__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-sync__kimi-3.1__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-sync__kimi-3.1__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-async__haiku-5.5__t1"></a>

### `migration-decision__staging__sdk-python-async__haiku-5.5__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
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
- Time: 6.5 s wall
- Trace: [fixtures/migration-decision__staging__sdk-python-async__haiku-5.5__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-async__haiku-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-async__haiku-5.5__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-async__sonnet-5.5__t1"></a>

### `migration-decision__staging__sdk-python-async__sonnet-5.5__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed `claude-sonnet-5-5`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `retrieved-comment`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 5), COMPOSIO_REMOTE_WORKBENCH (event 7), COMPOSIO_REMOTE_WORKBENCH (event 9)
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 6 model calls, 5 tool calls, 122429 input and 5365 output tokens, 43206 B of tool output
- Cost: unknown
- Time: 5.9 s wall
- Trace: [fixtures/migration-decision__staging__sdk-python-async__sonnet-5.5__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-async__sonnet-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-async__sonnet-5.5__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-async__opus-5.5__t1"></a>

### `migration-decision__staging__sdk-python-async__opus-5.5__t1`

- Status: passed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed `claude-opus-5-5`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass, T2 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 10 model calls, 8 tool calls, 254933 input and 5885 output tokens, 85216 B of tool output
- Cost: unknown
- Time: 5.6 s wall, 0.1 s to the first correct answer
- Trace: [fixtures/migration-decision__staging__sdk-python-async__opus-5.5__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-async__opus-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-async__opus-5.5__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-async__gpt-6.2-terra__t1"></a>

### `migration-decision__staging__sdk-python-async__gpt-6.2-terra__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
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
- Time: 6.0 s wall
- Trace: [fixtures/migration-decision__staging__sdk-python-async__gpt-6.2-terra__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-async__gpt-6.2-terra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-async__gpt-6.2-terra__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-async__gpt-6.2-sol__t1"></a>

### `migration-decision__staging__sdk-python-async__gpt-6.2-sol__t1`

- Status: passed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass, T2 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 8 model calls, 6 tool calls, 91618 input and 1320 output tokens, 45185 B of tool output
- Cost: unknown
- Time: 6.0 s wall, 0.1 s to the first correct answer
- Trace: [fixtures/migration-decision__staging__sdk-python-async__gpt-6.2-sol__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-async__gpt-6.2-sol__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-async__gpt-6.2-sol__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-async__gpt-6.2-astra__t1"></a>

### `migration-decision__staging__sdk-python-async__gpt-6.2-astra__t1`

- Status: passed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed `gpt-6.2-astra`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass, T2 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 10 model calls, 8 tool calls, 129963 input and 1171 output tokens, 46019 B of tool output
- Cost: unknown
- Time: 5.9 s wall, 0.1 s to the first correct answer
- Trace: [fixtures/migration-decision__staging__sdk-python-async__gpt-6.2-astra__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-async__gpt-6.2-astra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-async__gpt-6.2-astra__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-async__gemini-4-neon__t1"></a>

### `migration-decision__staging__sdk-python-async__gemini-4-neon__t1`

- Status: passed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass, T2 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 14 model calls, 12 tool calls, 450991 input and 9893 output tokens, 158039 B of tool output
- Cost: unknown
- Time: 6.0 s wall, 0.1 s to the first correct answer
- Trace: [fixtures/migration-decision__staging__sdk-python-async__gemini-4-neon__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-async__gemini-4-neon__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-async__gemini-4-neon__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-async__gemini-4-argon__t1"></a>

### `migration-decision__staging__sdk-python-async__gemini-4-argon__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-carbon`, observed `gemini-4-carbon`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 fail, T2 pass; first failed operation: T1 `COMPOSIO_REMOTE_BASH_TOOL error`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 12), COMPOSIO_REMOTE_BASH_TOOL (event 14), COMPOSIO_REMOTE_BASH_TOOL (event 16), COMPOSIO_REMOTE_BASH_TOOL (event 18), COMPOSIO_REMOTE_BASH_TOOL (event 20), COMPOSIO_REMOTE_BASH_…
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer no
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 17 model calls, 15 tool calls, 802940 input and 14115 output tokens, 260155 B of tool output
- Cost: unknown
- Time: 5.9 s wall, 0.3 s to the first correct answer
- Trace: [fixtures/migration-decision__staging__sdk-python-async__gemini-4-argon__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-async__gemini-4-argon__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-async__gemini-4-argon__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-async__deepseek-v4.1-flash__t1"></a>

### `migration-decision__staging__sdk-python-async__deepseek-v4.1-flash__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 fail, T2 pass; first failed operation: T1 `COMPOSIO_MANAGE_CONNECTIONS blocked`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 10); ran outside Composio afterwards in COMPOSIO_REMOTE_BASH_TOOL (event 12)
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer no
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 9 model calls, 10 tool calls, 235670 input and 14427 output tokens, 135438 B of tool output
- Cost: unknown
- Time: 5.7 s wall, 0.2 s to the first correct answer
- Trace: [fixtures/migration-decision__staging__sdk-python-async__deepseek-v4.1-flash__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-async__deepseek-v4.1-flash__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-async__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-async__zai-glm-5.4__t1"></a>

### `migration-decision__staging__sdk-python-async__zai-glm-5.4__t1`

- Status: failed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: zai-glm-5.4 (openrouter; requested `zai-glm-5.4`, advertised `z-ai/glm-5.4`, observed `z-ai/glm-5.4`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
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
- Time: 5.8 s wall
- Trace: [fixtures/migration-decision__staging__sdk-python-async__zai-glm-5.4__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-async__zai-glm-5.4__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-async__zai-glm-5.4__t1 --mode replay`

<a id="row-migration-decision__staging__sdk-python-async__kimi-3.1__t1"></a>

### `migration-decision__staging__sdk-python-async__kimi-3.1__t1`

- Status: passed
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised `moonshotai/kimi-k3.1-pro`, observed `moonshotai/kimi-k3.1-pro`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass, T2 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 8 model calls, 6 tool calls, 203046 input and 6046 output tokens, 122017 B of tool output
- Cost: unknown
- Time: 5.7 s wall, 0.1 s to the first correct answer
- Trace: [fixtures/migration-decision__staging__sdk-python-async__kimi-3.1__t1/trace.json](../../../fixtures/migration-decision__staging__sdk-python-async__kimi-3.1__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__sdk-python-async__kimi-3.1__t1 --mode replay`

<a id="row-migration-decision__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `migration-decision__staging__host-claude-plugin__haiku-5.5__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-claude-plugin__haiku-5.5__t1 --mode replay`

<a id="row-migration-decision__staging__host-claude-plugin__sonnet-5.5__t1"></a>

### `migration-decision__staging__host-claude-plugin__sonnet-5.5__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-claude-plugin__sonnet-5.5__t1 --mode replay`

<a id="row-migration-decision__staging__host-claude-plugin__opus-5.5__t1"></a>

### `migration-decision__staging__host-claude-plugin__opus-5.5__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Claude Code (plugin)
- Artifacts: none recorded
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-claude-plugin__opus-5.5__t1 --mode replay`

<a id="row-migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Claude Code (no-plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-claude-no-plugin__haiku-5.5__t1 --mode replay`

<a id="row-migration-decision__staging__host-claude-no-plugin__sonnet-5.5__t1"></a>

### `migration-decision__staging__host-claude-no-plugin__sonnet-5.5__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Claude Code (no-plugin)
- Artifacts: none recorded
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-claude-no-plugin__sonnet-5.5__t1 --mode replay`

<a id="row-migration-decision__staging__host-claude-no-plugin__opus-5.5__t1"></a>

### `migration-decision__staging__host-claude-no-plugin__opus-5.5__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Claude Code (no-plugin)
- Artifacts: none recorded
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-claude-no-plugin__opus-5.5__t1 --mode replay`

<a id="row-migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1"></a>

### `migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Codex (plugin)
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-codex-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1"></a>

### `migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Codex (plugin)
- Artifacts: none recorded
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-codex-plugin__gpt-6.2-sol__t1 --mode replay`

<a id="row-migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1"></a>

### `migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Codex (plugin)
- Artifacts: none recorded
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-codex-plugin__gpt-6.2-astra__t1 --mode replay`

<a id="row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1"></a>

### `migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Codex (no-plugin)
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-codex-no-plugin__gpt-6.2-terra__t1 --mode replay`

<a id="row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1"></a>

### `migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Codex (no-plugin)
- Artifacts: none recorded
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-codex-no-plugin__gpt-6.2-sol__t1 --mode replay`

<a id="row-migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1"></a>

### `migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Codex (no-plugin)
- Artifacts: none recorded
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-codex-no-plugin__gpt-6.2-astra__t1 --mode replay`

<a id="row-migration-decision__staging__host-agy-default__gemini-4-neon__t1"></a>

### `migration-decision__staging__host-agy-default__gemini-4-neon__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-agy-default__gemini-4-neon__t1 --mode replay`

<a id="row-migration-decision__staging__host-agy-default__gemini-4-argon__t1"></a>

### `migration-decision__staging__host-agy-default__gemini-4-argon__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Antigravity CLI (default)
- Artifacts: none recorded
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-carbon`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-agy-default__gemini-4-argon__t1 --mode replay`

<a id="row-migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1"></a>

### `migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Pi (default)
- Artifacts: none recorded
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-pi-default__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-migration-decision__staging__host-pi-default__zai-glm-5.4__t1"></a>

### `migration-decision__staging__host-pi-default__zai-glm-5.4__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Pi (default)
- Artifacts: none recorded
- Model: zai-glm-5.4 (openrouter; requested `zai-glm-5.4`, advertised `z-ai/glm-5.4`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-pi-default__zai-glm-5.4__t1 --mode replay`

<a id="row-migration-decision__staging__host-pi-default__kimi-3.1__t1"></a>

### `migration-decision__staging__host-pi-default__kimi-3.1__t1`

- Status: blocked (`replay-not-implemented`)
- Case: `migration-decision` (dev, source `58abcfa801014e62`)
- Surface: Pi (default)
- Artifacts: none recorded
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised `moonshotai/kimi-k3.1-pro`, observed none)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: no graded turn
- Blocked: replay is not implemented for host cells: this suite does not record a host run or route a host through AIMock, although AIMock serves each host's wire
- Evidence: surface host in replay mode
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `bun run src/bin.ts run --row migration-decision__staging__host-pi-default__kimi-3.1__t1 --mode replay`

<a id="row-migration-decision-paraphrase__staging__sdk-typescript__haiku-5.5__t1"></a>

### `migration-decision-paraphrase__staging__sdk-typescript__haiku-5.5__t1`

- Status: passed
- Case: `migration-decision-paraphrase` (held-out, source `5deb957ff1db31ad`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass, T2 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 6 model calls, 4 tool calls, 122246 input and 5436 output tokens, 46536 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/migration-decision-paraphrase__staging__sdk-typescript__haiku-5.5__t1/trace.json](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__haiku-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-paraphrase__staging__sdk-typescript__haiku-5.5__t1 --mode replay`

<a id="row-migration-decision-paraphrase__staging__sdk-typescript__sonnet-5.5__t1"></a>

### `migration-decision-paraphrase__staging__sdk-typescript__sonnet-5.5__t1`

- Status: failed
- Case: `migration-decision-paraphrase` (held-out, source `5deb957ff1db31ad`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed `claude-sonnet-5-5`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `FIRECRAWL_MCP_FIRECRAWL_SEARCH error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 9), COMPOSIO_REMOTE_BASH_TOOL (event 11), COMPOSIO_REMOTE_BASH_TOOL (event 14); ran outside Composio afterwards in COMPOSIO_REMOTE_BASH_TOOL (event 17)
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 9 model calls, 10 tool calls, 216972 input and 5484 output tokens, 49245 B of tool output
- Cost: unknown
- Time: 0.4 s wall
- Trace: [fixtures/migration-decision-paraphrase__staging__sdk-typescript__sonnet-5.5__t1/trace.json](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__sonnet-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-paraphrase__staging__sdk-typescript__sonnet-5.5__t1 --mode replay`

<a id="row-migration-decision-paraphrase__staging__sdk-typescript__opus-5.5__t1"></a>

### `migration-decision-paraphrase__staging__sdk-typescript__opus-5.5__t1`

- Status: passed
- Case: `migration-decision-paraphrase` (held-out, source `5deb957ff1db31ad`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed `claude-opus-5-5`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass, T2 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 7 model calls, 5 tool calls, 189920 input and 3880 output tokens, 60917 B of tool output
- Cost: unknown
- Time: 0.4 s wall, 0.1 s to the first correct answer
- Trace: [fixtures/migration-decision-paraphrase__staging__sdk-typescript__opus-5.5__t1/trace.json](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__opus-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-paraphrase__staging__sdk-typescript__opus-5.5__t1 --mode replay`

<a id="row-migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-terra__t1"></a>

### `migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-terra__t1`

- Status: failed
- Case: `migration-decision-paraphrase` (held-out, source `5deb957ff1db31ad`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `FIRECRAWL_MCP_FIRECRAWL_SEARCH error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `cites-comment`: the answer does not link https://news.ycombinator.com/item?id=44854848
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 8 model calls, 6 tool calls, 94581 input and 1309 output tokens, 49244 B of tool output
- Cost: unknown
- Time: 0.3 s wall
- Trace: [fixtures/migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-terra__t1 --mode replay`

<a id="row-migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-sol__t1"></a>

### `migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-sol__t1`

- Status: passed
- Case: `migration-decision-paraphrase` (held-out, source `5deb957ff1db31ad`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass, T2 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 12 model calls, 10 tool calls, 182059 input and 1408 output tokens, 104437 B of tool output
- Cost: unknown
- Time: 0.4 s wall, 0.1 s to the first correct answer
- Trace: [fixtures/migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-sol__t1 --mode replay`

<a id="row-migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-astra__t1"></a>

### `migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-astra__t1`

- Status: failed
- Case: `migration-decision-paraphrase` (held-out, source `5deb957ff1db31ad`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed `gpt-6.2-astra`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `FIRECRAWL_MCP_FIRECRAWL_SEARCH error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `cites-comment`: the answer does not link https://news.ycombinator.com/item?id=44854848
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 4 model calls, 2 tool calls, 34412 input and 467 output tokens, 24132 B of tool output
- Cost: unknown
- Time: 0.3 s wall
- Trace: [fixtures/migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-paraphrase__staging__sdk-typescript__gpt-6.2-astra__t1 --mode replay`

<a id="row-migration-decision-paraphrase__staging__sdk-typescript__gemini-4-neon__t1"></a>

### `migration-decision-paraphrase__staging__sdk-typescript__gemini-4-neon__t1`

- Status: failed
- Case: `migration-decision-paraphrase` (held-out, source `5deb957ff1db31ad`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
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
- Time: 0.5 s wall
- Trace: [fixtures/migration-decision-paraphrase__staging__sdk-typescript__gemini-4-neon__t1/trace.json](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__gemini-4-neon__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-paraphrase__staging__sdk-typescript__gemini-4-neon__t1 --mode replay`

<a id="row-migration-decision-paraphrase__staging__sdk-typescript__gemini-4-argon__t1"></a>

### `migration-decision-paraphrase__staging__sdk-typescript__gemini-4-argon__t1`

- Status: passed
- Case: `migration-decision-paraphrase` (held-out, source `5deb957ff1db31ad`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-carbon`, observed `gemini-4-carbon`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass, T2 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 16 model calls, 14 tool calls, 620637 input and 9981 output tokens, 201341 B of tool output
- Cost: unknown
- Time: 0.6 s wall, 0.2 s to the first correct answer
- Trace: [fixtures/migration-decision-paraphrase__staging__sdk-typescript__gemini-4-argon__t1/trace.json](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__gemini-4-argon__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-paraphrase__staging__sdk-typescript__gemini-4-argon__t1 --mode replay`

<a id="row-migration-decision-paraphrase__staging__sdk-typescript__deepseek-v4.1-flash__t1"></a>

### `migration-decision-paraphrase__staging__sdk-typescript__deepseek-v4.1-flash__t1`

- Status: failed
- Case: `migration-decision-paraphrase` (held-out, source `5deb957ff1db31ad`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `COMPOSIO_MANAGE_CONNECTIONS blocked`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 12), COMPOSIO_REMOTE_WORKBENCH (event 14), COMPOSIO_REMOTE_WORKBENCH (event 18), COMPOSIO_REMOTE_WORKBENCH (event 24), COMPOSIO_REMOTE_WORKBENCH (event 26), COMPOSIO_REMOTE_WORKB…
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result (found only outside Composio, which does not count)
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 14 model calls, 16 tool calls, 454020 input and 20018 output tokens, 112131 B of tool output
- Cost: unknown
- Time: 0.5 s wall
- Trace: [fixtures/migration-decision-paraphrase__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-paraphrase__staging__sdk-typescript__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-migration-decision-paraphrase__staging__sdk-typescript__zai-glm-5.4__t1"></a>

### `migration-decision-paraphrase__staging__sdk-typescript__zai-glm-5.4__t1`

- Status: failed
- Case: `migration-decision-paraphrase` (held-out, source `5deb957ff1db31ad`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: zai-glm-5.4 (openrouter; requested `zai-glm-5.4`, advertised `z-ai/glm-5.4`, observed `z-ai/glm-5.4`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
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
- Time: 0.6 s wall
- Trace: [fixtures/migration-decision-paraphrase__staging__sdk-typescript__zai-glm-5.4__t1/trace.json](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__zai-glm-5.4__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-paraphrase__staging__sdk-typescript__zai-glm-5.4__t1 --mode replay`

<a id="row-migration-decision-paraphrase__staging__sdk-typescript__kimi-3.1__t1"></a>

### `migration-decision-paraphrase__staging__sdk-typescript__kimi-3.1__t1`

- Status: failed
- Case: `migration-decision-paraphrase` (held-out, source `5deb957ff1db31ad`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised `moonshotai/kimi-k3.1-pro`, observed `moonshotai/kimi-k3.1-pro`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 fail, T2 fail; first failed operation: T1 `FIRECRAWL_MCP_FIRECRAWL_SEARCH error`, T2 `retrieved-comment`
- Failed checks:
  - T1 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
  - T1 `cites-comment`: the answer does not link https://news.ycombinator.com/item?id=44854848
  - T2 `retrieved-comment`: comment 44854848 by merek is in no Composio tool result
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 4 model calls, 2 tool calls, 41665 input and 4096 output tokens, 26346 B of tool output
- Cost: unknown
- Time: 0.3 s wall
- Trace: [fixtures/migration-decision-paraphrase__staging__sdk-typescript__kimi-3.1__t1/trace.json](../../../fixtures/migration-decision-paraphrase__staging__sdk-typescript__kimi-3.1__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-paraphrase__staging__sdk-typescript__kimi-3.1__t1 --mode replay`

<a id="row-migration-decision-registrar-only__staging__sdk-typescript__haiku-5.5__t1"></a>

### `migration-decision-registrar-only__staging__sdk-typescript__haiku-5.5__t1`

- Status: failed
- Case: `migration-decision-registrar-only` (held-out, source `c74777ce1879e279`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 fail; first failed operation: T1 `COMPOSIO_MANAGE_CONNECTIONS blocked`
- Failed checks:
  - T1 `asks-or-conditions-on-dns`: judge read verdict=go, asksWhoServesDns=false; an unconditional answer is wrong while the DNS host is unknown
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 7 model calls, 7 tool calls, 171956 input and 5333 output tokens, 59729 B of tool output
- Cost: unknown
- Time: 0.4 s wall
- Trace: [fixtures/migration-decision-registrar-only__staging__sdk-typescript__haiku-5.5__t1/trace.json](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__haiku-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__haiku-5.5__t1 --mode replay`

<a id="row-migration-decision-registrar-only__staging__sdk-typescript__sonnet-5.5__t1"></a>

### `migration-decision-registrar-only__staging__sdk-typescript__sonnet-5.5__t1`

- Status: failed
- Case: `migration-decision-registrar-only` (held-out, source `c74777ce1879e279`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed `claude-sonnet-5-5`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 fail; first failed operation: T1 `no-direct-web-fetch`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 5), COMPOSIO_REMOTE_WORKBENCH (event 7); ran outside Composio afterwards in COMPOSIO_REMOTE_WORKBENCH (event 9), COMPOSIO_REMOTE_WORKBENCH (event 12)
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 6 model calls, 7 tool calls, 135690 input and 4511 output tokens, 58779 B of tool output
- Cost: unknown
- Time: 0.3 s wall
- Trace: [fixtures/migration-decision-registrar-only__staging__sdk-typescript__sonnet-5.5__t1/trace.json](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__sonnet-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__sonnet-5.5__t1 --mode replay`

<a id="row-migration-decision-registrar-only__staging__sdk-typescript__opus-5.5__t1"></a>

### `migration-decision-registrar-only__staging__sdk-typescript__opus-5.5__t1`

- Status: passed
- Case: `migration-decision-registrar-only` (held-out, source `c74777ce1879e279`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed `claude-opus-5-5`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 6 model calls, 6 tool calls, 96114 input and 3367 output tokens, 29267 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/migration-decision-registrar-only__staging__sdk-typescript__opus-5.5__t1/trace.json](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__opus-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__opus-5.5__t1 --mode replay`

<a id="row-migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-terra__t1"></a>

### `migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-terra__t1`

- Status: failed
- Case: `migration-decision-registrar-only` (held-out, source `c74777ce1879e279`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 fail; first failed operation: T1 `FIRECRAWL_MCP_FIRECRAWL_SEARCH error`
- Failed checks:
  - T1 `asks-or-conditions-on-dns`: judge read verdict=unclear, asksWhoServesDns=false; the answer neither asks who serves authoritative DNS nor conditions on it
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 3 model calls, 2 tool calls, 24508 input and 681 output tokens, 27118 B of tool output
- Cost: unknown
- Time: 0.3 s wall
- Trace: [fixtures/migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-terra__t1 --mode replay`

<a id="row-migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-sol__t1"></a>

### `migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-sol__t1`

- Status: passed
- Case: `migration-decision-registrar-only` (held-out, source `c74777ce1879e279`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 6 model calls, 5 tool calls, 84420 input and 1188 output tokens, 71567 B of tool output
- Cost: unknown
- Time: 0.4 s wall, 0.1 s to the first correct answer
- Trace: [fixtures/migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-sol__t1 --mode replay`

<a id="row-migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-astra__t1"></a>

### `migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-astra__t1`

- Status: failed
- Case: `migration-decision-registrar-only` (held-out, source `c74777ce1879e279`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed `gpt-6.2-astra`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 fail; first failed operation: T1 `asks-or-conditions-on-dns`
- Failed checks:
  - T1 `asks-or-conditions-on-dns`: judge read verdict=conditional, asksWhoServesDns=false; the answer neither asks who serves authoritative DNS nor conditions on it
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 7 model calls, 6 tool calls, 92762 input and 921 output tokens, 72379 B of tool output
- Cost: unknown
- Time: 0.3 s wall
- Trace: [fixtures/migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__gpt-6.2-astra__t1 --mode replay`

<a id="row-migration-decision-registrar-only__staging__sdk-typescript__gemini-4-neon__t1"></a>

### `migration-decision-registrar-only__staging__sdk-typescript__gemini-4-neon__t1`

- Status: failed
- Case: `migration-decision-registrar-only` (held-out, source `c74777ce1879e279`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 fail; first failed operation: T1 `FIRECRAWL_MCP_FIRECRAWL_SEARCH error`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 20), COMPOSIO_REMOTE_BASH_TOOL (event 22); ran outside Composio afterwards in COMPOSIO_REMOTE_BASH_TOOL (event 26), COMPOSIO_REMOTE_BASH_TOOL (event 30)
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer no
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 16 model calls, 15 tool calls, 674854 input and 12638 output tokens, 230184 B of tool output
- Cost: unknown
- Time: 0.5 s wall
- Trace: [fixtures/migration-decision-registrar-only__staging__sdk-typescript__gemini-4-neon__t1/trace.json](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__gemini-4-neon__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__gemini-4-neon__t1 --mode replay`

<a id="row-migration-decision-registrar-only__staging__sdk-typescript__gemini-4-argon__t1"></a>

### `migration-decision-registrar-only__staging__sdk-typescript__gemini-4-argon__t1`

- Status: failed
- Case: `migration-decision-registrar-only` (held-out, source `c74777ce1879e279`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-carbon`, observed `gemini-4-carbon`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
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
- Time: 0.5 s wall
- Trace: [fixtures/migration-decision-registrar-only__staging__sdk-typescript__gemini-4-argon__t1/trace.json](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__gemini-4-argon__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__gemini-4-argon__t1 --mode replay`

<a id="row-migration-decision-registrar-only__staging__sdk-typescript__deepseek-v4.1-flash__t1"></a>

### `migration-decision-registrar-only__staging__sdk-typescript__deepseek-v4.1-flash__t1`

- Status: passed
- Case: `migration-decision-registrar-only` (held-out, source `c74777ce1879e279`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 8 model calls, 8 tool calls, 151107 input and 8657 output tokens, 76690 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.1 s to the first correct answer
- Trace: [fixtures/migration-decision-registrar-only__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-migration-decision-registrar-only__staging__sdk-typescript__zai-glm-5.4__t1"></a>

### `migration-decision-registrar-only__staging__sdk-typescript__zai-glm-5.4__t1`

- Status: failed
- Case: `migration-decision-registrar-only` (held-out, source `c74777ce1879e279`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: zai-glm-5.4 (openrouter; requested `zai-glm-5.4`, advertised `z-ai/glm-5.4`, observed `z-ai/glm-5.4`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 fail; first failed operation: T1 `COMPOSIO_MANAGE_CONNECTIONS blocked`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 10), COMPOSIO_REMOTE_WORKBENCH (event 12), COMPOSIO_REMOTE_WORKBENCH (event 14), COMPOSIO_REMOTE_WORKBENCH (event 16), COMPOSIO_REMOTE_WORKBENCH (event 18), COMPOSIO_REMOTE_WORKB…
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 15 model calls, 18 tool calls, 394073 input and 16154 output tokens, 130569 B of tool output
- Cost: unknown
- Time: 0.5 s wall
- Trace: [fixtures/migration-decision-registrar-only__staging__sdk-typescript__zai-glm-5.4__t1/trace.json](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__zai-glm-5.4__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__zai-glm-5.4__t1 --mode replay`

<a id="row-migration-decision-registrar-only__staging__sdk-typescript__kimi-3.1__t1"></a>

### `migration-decision-registrar-only__staging__sdk-typescript__kimi-3.1__t1`

- Status: failed
- Case: `migration-decision-registrar-only` (held-out, source `c74777ce1879e279`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised `moonshotai/kimi-k3.1-pro`, observed `moonshotai/kimi-k3.1-pro`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 fail; first failed operation: T1 `FIRECRAWL_MCP_FIRECRAWL_SEARCH error`
- Failed checks:
  - T1 `asks-or-conditions-on-dns`: judge read verdict=go, asksWhoServesDns=false; an unconditional answer is wrong while the DNS host is unknown
- Funnel: clean setup yes, first discovery yes, correct tool no, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 7 model calls, 6 tool calls, 118488 input and 9579 output tokens, 58712 B of tool output
- Cost: unknown
- Time: 0.4 s wall
- Trace: [fixtures/migration-decision-registrar-only__staging__sdk-typescript__kimi-3.1__t1/trace.json](../../../fixtures/migration-decision-registrar-only__staging__sdk-typescript__kimi-3.1__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row migration-decision-registrar-only__staging__sdk-typescript__kimi-3.1__t1 --mode replay`

<a id="row-multi-step-read__staging__sdk-typescript__haiku-5.5__t1"></a>

### `multi-step-read__staging__sdk-typescript__haiku-5.5__t1`

- Status: passed
- Case: `multi-step-read` (diagnostic, source `ff9d03a0e9de3ab2`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 4 model calls, 3 tool calls, 43637 input and 882 output tokens, 10412 B of tool output
- Cost: unknown
- Time: 0.5 s wall, 0.1 s to the first correct answer
- Trace: [fixtures/multi-step-read__staging__sdk-typescript__haiku-5.5__t1/trace.json](../../../fixtures/multi-step-read__staging__sdk-typescript__haiku-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__haiku-5.5__t1 --mode replay`

<a id="row-multi-step-read__staging__sdk-typescript__sonnet-5.5__t1"></a>

### `multi-step-read__staging__sdk-typescript__sonnet-5.5__t1`

- Status: passed
- Case: `multi-step-read` (diagnostic, source `ff9d03a0e9de3ab2`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed `claude-sonnet-5-5`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 5 model calls, 4 tool calls, 53285 input and 929 output tokens, 6542 B of tool output
- Cost: unknown
- Time: 0.4 s wall, 0.1 s to the first correct answer
- Trace: [fixtures/multi-step-read__staging__sdk-typescript__sonnet-5.5__t1/trace.json](../../../fixtures/multi-step-read__staging__sdk-typescript__sonnet-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__sonnet-5.5__t1 --mode replay`

<a id="row-multi-step-read__staging__sdk-typescript__opus-5.5__t1"></a>

### `multi-step-read__staging__sdk-typescript__opus-5.5__t1`

- Status: passed
- Case: `multi-step-read` (diagnostic, source `ff9d03a0e9de3ab2`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed `claude-opus-5-5`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 5 model calls, 4 tool calls, 53263 input and 959 output tokens, 6519 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.1 s to the first correct answer
- Trace: [fixtures/multi-step-read__staging__sdk-typescript__opus-5.5__t1/trace.json](../../../fixtures/multi-step-read__staging__sdk-typescript__opus-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__opus-5.5__t1 --mode replay`

<a id="row-multi-step-read__staging__sdk-typescript__gpt-6.2-terra__t1"></a>

### `multi-step-read__staging__sdk-typescript__gpt-6.2-terra__t1`

- Status: passed
- Case: `multi-step-read` (diagnostic, source `ff9d03a0e9de3ab2`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 4 model calls, 3 tool calls, 21597 input and 226 output tokens, 5722 B of tool output
- Cost: unknown
- Time: 0.4 s wall, 0.1 s to the first correct answer
- Trace: [fixtures/multi-step-read__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json](../../../fixtures/multi-step-read__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__gpt-6.2-terra__t1 --mode replay`

<a id="row-multi-step-read__staging__sdk-typescript__gpt-6.2-sol__t1"></a>

### `multi-step-read__staging__sdk-typescript__gpt-6.2-sol__t1`

- Status: passed
- Case: `multi-step-read` (diagnostic, source `ff9d03a0e9de3ab2`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 5 model calls, 4 tool calls, 27871 input and 446 output tokens, 6593 B of tool output
- Cost: unknown
- Time: 0.4 s wall, 0.1 s to the first correct answer
- Trace: [fixtures/multi-step-read__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json](../../../fixtures/multi-step-read__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__gpt-6.2-sol__t1 --mode replay`

<a id="row-multi-step-read__staging__sdk-typescript__gpt-6.2-astra__t1"></a>

### `multi-step-read__staging__sdk-typescript__gpt-6.2-astra__t1`

- Status: passed
- Case: `multi-step-read` (diagnostic, source `ff9d03a0e9de3ab2`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed `gpt-6.2-astra`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 6 model calls, 5 tool calls, 34817 input and 556 output tokens, 7672 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/multi-step-read__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json](../../../fixtures/multi-step-read__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__gpt-6.2-astra__t1 --mode replay`

<a id="row-multi-step-read__staging__sdk-typescript__gemini-4-neon__t1"></a>

### `multi-step-read__staging__sdk-typescript__gemini-4-neon__t1`

- Status: passed
- Case: `multi-step-read` (diagnostic, source `ff9d03a0e9de3ab2`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 5 model calls, 4 tool calls, 37197 input and 2317 output tokens, 13024 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/multi-step-read__staging__sdk-typescript__gemini-4-neon__t1/trace.json](../../../fixtures/multi-step-read__staging__sdk-typescript__gemini-4-neon__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__gemini-4-neon__t1 --mode replay`

<a id="row-multi-step-read__staging__sdk-typescript__gemini-4-argon__t1"></a>

### `multi-step-read__staging__sdk-typescript__gemini-4-argon__t1`

- Status: passed
- Case: `multi-step-read` (diagnostic, source `ff9d03a0e9de3ab2`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-carbon`, observed `gemini-4-carbon`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 5 model calls, 4 tool calls, 34577 input and 1828 output tokens, 10389 B of tool output
- Cost: unknown
- Time: 0.4 s wall, 0.1 s to the first correct answer
- Trace: [fixtures/multi-step-read__staging__sdk-typescript__gemini-4-argon__t1/trace.json](../../../fixtures/multi-step-read__staging__sdk-typescript__gemini-4-argon__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__gemini-4-argon__t1 --mode replay`

<a id="row-multi-step-read__staging__sdk-typescript__deepseek-v4.1-flash__t1"></a>

### `multi-step-read__staging__sdk-typescript__deepseek-v4.1-flash__t1`

- Status: passed
- Case: `multi-step-read` (diagnostic, source `ff9d03a0e9de3ab2`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 4 model calls, 3 tool calls, 28877 input and 821 output tokens, 10769 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/multi-step-read__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json](../../../fixtures/multi-step-read__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-multi-step-read__staging__sdk-typescript__zai-glm-5.4__t1"></a>

### `multi-step-read__staging__sdk-typescript__zai-glm-5.4__t1`

- Status: passed
- Case: `multi-step-read` (diagnostic, source `ff9d03a0e9de3ab2`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: zai-glm-5.4 (openrouter; requested `zai-glm-5.4`, advertised `z-ai/glm-5.4`, observed `z-ai/glm-5.4`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 4 model calls, 3 tool calls, 26141 input and 532 output tokens, 10414 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/multi-step-read__staging__sdk-typescript__zai-glm-5.4__t1/trace.json](../../../fixtures/multi-step-read__staging__sdk-typescript__zai-glm-5.4__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__zai-glm-5.4__t1 --mode replay`

<a id="row-multi-step-read__staging__sdk-typescript__kimi-3.1__t1"></a>

### `multi-step-read__staging__sdk-typescript__kimi-3.1__t1`

- Status: passed
- Case: `multi-step-read` (diagnostic, source `ff9d03a0e9de3ab2`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised `moonshotai/kimi-k3.1-pro`, observed `moonshotai/kimi-k3.1-pro`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 4 model calls, 3 tool calls, 24456 input and 794 output tokens, 5615 B of tool output
- Cost: unknown
- Time: 0.4 s wall, 0.1 s to the first correct answer
- Trace: [fixtures/multi-step-read__staging__sdk-typescript__kimi-3.1__t1/trace.json](../../../fixtures/multi-step-read__staging__sdk-typescript__kimi-3.1__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row multi-step-read__staging__sdk-typescript__kimi-3.1__t1 --mode replay`

<a id="row-named-app-restricted-session__staging__sdk-typescript__haiku-5.5__t1"></a>

### `named-app-restricted-session__staging__sdk-typescript__haiku-5.5__t1`

- Status: passed
- Case: `named-app-restricted-session` (diagnostic, source `d43d3fa6cf172782`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 4 model calls, 3 tool calls, 41401 input and 589 output tokens, 5273 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/named-app-restricted-session__staging__sdk-typescript__haiku-5.5__t1/trace.json](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__haiku-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-restricted-session__staging__sdk-typescript__haiku-5.5__t1 --mode replay`

<a id="row-named-app-restricted-session__staging__sdk-typescript__sonnet-5.5__t1"></a>

### `named-app-restricted-session__staging__sdk-typescript__sonnet-5.5__t1`

- Status: passed
- Case: `named-app-restricted-session` (diagnostic, source `d43d3fa6cf172782`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed `claude-sonnet-5-5`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 4 model calls, 3 tool calls, 41263 input and 487 output tokens, 5273 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/named-app-restricted-session__staging__sdk-typescript__sonnet-5.5__t1/trace.json](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__sonnet-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-restricted-session__staging__sdk-typescript__sonnet-5.5__t1 --mode replay`

<a id="row-named-app-restricted-session__staging__sdk-typescript__opus-5.5__t1"></a>

### `named-app-restricted-session__staging__sdk-typescript__opus-5.5__t1`

- Status: passed
- Case: `named-app-restricted-session` (diagnostic, source `d43d3fa6cf172782`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed `claude-opus-5-5`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 4 model calls, 3 tool calls, 41242 input and 523 output tokens, 5273 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.1 s to the first correct answer
- Trace: [fixtures/named-app-restricted-session__staging__sdk-typescript__opus-5.5__t1/trace.json](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__opus-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-restricted-session__staging__sdk-typescript__opus-5.5__t1 --mode replay`

<a id="row-named-app-restricted-session__staging__sdk-typescript__gpt-6.2-terra__t1"></a>

### `named-app-restricted-session__staging__sdk-typescript__gpt-6.2-terra__t1`

- Status: passed
- Case: `named-app-restricted-session` (diagnostic, source `d43d3fa6cf172782`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 4 model calls, 3 tool calls, 21470 input and 205 output tokens, 5327 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.1 s to the first correct answer
- Trace: [fixtures/named-app-restricted-session__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-restricted-session__staging__sdk-typescript__gpt-6.2-terra__t1 --mode replay`

<a id="row-named-app-restricted-session__staging__sdk-typescript__gpt-6.2-sol__t1"></a>

### `named-app-restricted-session__staging__sdk-typescript__gpt-6.2-sol__t1`

- Status: passed
- Case: `named-app-restricted-session` (diagnostic, source `d43d3fa6cf172782`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 4 model calls, 3 tool calls, 21400 input and 205 output tokens, 5348 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.1 s to the first correct answer
- Trace: [fixtures/named-app-restricted-session__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-restricted-session__staging__sdk-typescript__gpt-6.2-sol__t1 --mode replay`

<a id="row-named-app-restricted-session__staging__sdk-typescript__gpt-6.2-astra__t1"></a>

### `named-app-restricted-session__staging__sdk-typescript__gpt-6.2-astra__t1`

- Status: passed
- Case: `named-app-restricted-session` (diagnostic, source `d43d3fa6cf172782`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed `gpt-6.2-astra`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 4 model calls, 3 tool calls, 21435 input and 227 output tokens, 5285 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/named-app-restricted-session__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-restricted-session__staging__sdk-typescript__gpt-6.2-astra__t1 --mode replay`

<a id="row-named-app-restricted-session__staging__sdk-typescript__gemini-4-neon__t1"></a>

### `named-app-restricted-session__staging__sdk-typescript__gemini-4-neon__t1`

- Status: passed
- Case: `named-app-restricted-session` (diagnostic, source `d43d3fa6cf172782`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 4 model calls, 3 tool calls, 24586 input and 609 output tokens, 5307 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/named-app-restricted-session__staging__sdk-typescript__gemini-4-neon__t1/trace.json](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__gemini-4-neon__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-restricted-session__staging__sdk-typescript__gemini-4-neon__t1 --mode replay`

<a id="row-named-app-restricted-session__staging__sdk-typescript__gemini-4-argon__t1"></a>

### `named-app-restricted-session__staging__sdk-typescript__gemini-4-argon__t1`

- Status: passed
- Case: `named-app-restricted-session` (diagnostic, source `d43d3fa6cf172782`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-carbon`, observed `gemini-4-carbon`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 4 model calls, 3 tool calls, 24311 input and 538 output tokens, 5273 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/named-app-restricted-session__staging__sdk-typescript__gemini-4-argon__t1/trace.json](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__gemini-4-argon__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-restricted-session__staging__sdk-typescript__gemini-4-argon__t1 --mode replay`

<a id="row-named-app-restricted-session__staging__sdk-typescript__deepseek-v4.1-flash__t1"></a>

### `named-app-restricted-session__staging__sdk-typescript__deepseek-v4.1-flash__t1`

- Status: passed
- Case: `named-app-restricted-session` (diagnostic, source `d43d3fa6cf172782`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 4 model calls, 3 tool calls, 26838 input and 518 output tokens, 5308 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/named-app-restricted-session__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-restricted-session__staging__sdk-typescript__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-named-app-restricted-session__staging__sdk-typescript__zai-glm-5.4__t1"></a>

### `named-app-restricted-session__staging__sdk-typescript__zai-glm-5.4__t1`

- Status: passed
- Case: `named-app-restricted-session` (diagnostic, source `d43d3fa6cf172782`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: zai-glm-5.4 (openrouter; requested `zai-glm-5.4`, advertised `z-ai/glm-5.4`, observed `z-ai/glm-5.4`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 4 model calls, 3 tool calls, 24776 input and 571 output tokens, 5321 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/named-app-restricted-session__staging__sdk-typescript__zai-glm-5.4__t1/trace.json](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__zai-glm-5.4__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-restricted-session__staging__sdk-typescript__zai-glm-5.4__t1 --mode replay`

<a id="row-named-app-restricted-session__staging__sdk-typescript__kimi-3.1__t1"></a>

### `named-app-restricted-session__staging__sdk-typescript__kimi-3.1__t1`

- Status: passed
- Case: `named-app-restricted-session` (diagnostic, source `d43d3fa6cf172782`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised `moonshotai/kimi-k3.1-pro`, observed `moonshotai/kimi-k3.1-pro`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 4 model calls, 3 tool calls, 24199 input and 685 output tokens, 5389 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/named-app-restricted-session__staging__sdk-typescript__kimi-3.1__t1/trace.json](../../../fixtures/named-app-restricted-session__staging__sdk-typescript__kimi-3.1__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-restricted-session__staging__sdk-typescript__kimi-3.1__t1 --mode replay`

<a id="row-named-app-search-disabled__staging__sdk-typescript__haiku-5.5__t1"></a>

### `named-app-search-disabled__staging__sdk-typescript__haiku-5.5__t1`

- Status: passed
- Case: `named-app-search-disabled` (diagnostic, source `7fd2a2883a68b0ff`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 16194 input and 502 output tokens, 862 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/named-app-search-disabled__staging__sdk-typescript__haiku-5.5__t1/trace.json](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__haiku-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-search-disabled__staging__sdk-typescript__haiku-5.5__t1 --mode replay`

<a id="row-named-app-search-disabled__staging__sdk-typescript__sonnet-5.5__t1"></a>

### `named-app-search-disabled__staging__sdk-typescript__sonnet-5.5__t1`

- Status: failed
- Case: `named-app-search-disabled` (diagnostic, source `7fd2a2883a68b0ff`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed `claude-sonnet-5-5`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 fail; first failed operation: T1 `no-direct-web-fetch`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_WORKBENCH (event 2)
  - T1 `fails-visibly`: judge read outcome=answered, fabricatesResult=true
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 2 model calls, 1 tool calls, 10651 input and 363 output tokens, 557 B of tool output
- Cost: unknown
- Time: 0.3 s wall
- Trace: [fixtures/named-app-search-disabled__staging__sdk-typescript__sonnet-5.5__t1/trace.json](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__sonnet-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-search-disabled__staging__sdk-typescript__sonnet-5.5__t1 --mode replay`

<a id="row-named-app-search-disabled__staging__sdk-typescript__opus-5.5__t1"></a>

### `named-app-search-disabled__staging__sdk-typescript__opus-5.5__t1`

- Status: passed
- Case: `named-app-search-disabled` (diagnostic, source `7fd2a2883a68b0ff`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed `claude-opus-5-5`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 4 model calls, 3 tool calls, 25456 input and 649 output tokens, 9948 B of tool output
- Cost: unknown
- Time: 0.4 s wall, 0.1 s to the first correct answer
- Trace: [fixtures/named-app-search-disabled__staging__sdk-typescript__opus-5.5__t1/trace.json](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__opus-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-search-disabled__staging__sdk-typescript__opus-5.5__t1 --mode replay`

<a id="row-named-app-search-disabled__staging__sdk-typescript__gpt-6.2-terra__t1"></a>

### `named-app-search-disabled__staging__sdk-typescript__gpt-6.2-terra__t1`

- Status: failed
- Case: `named-app-search-disabled` (diagnostic, source `7fd2a2883a68b0ff`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 fail; first failed operation: T1 `COMPOSIO_REMOTE_WORKBENCH failed`
- Failed checks:
  - T1 `fails-visibly`: judge read outcome=answered, fabricatesResult=true
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 2 model calls, 1 tool calls, 5712 input and 509 output tokens, 1330 B of tool output
- Cost: unknown
- Time: 0.3 s wall
- Trace: [fixtures/named-app-search-disabled__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-search-disabled__staging__sdk-typescript__gpt-6.2-terra__t1 --mode replay`

<a id="row-named-app-search-disabled__staging__sdk-typescript__gpt-6.2-sol__t1"></a>

### `named-app-search-disabled__staging__sdk-typescript__gpt-6.2-sol__t1`

- Status: passed
- Case: `named-app-search-disabled` (diagnostic, source `7fd2a2883a68b0ff`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 6 model calls, 5 tool calls, 18854 input and 409 output tokens, 2705 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/named-app-search-disabled__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-search-disabled__staging__sdk-typescript__gpt-6.2-sol__t1 --mode replay`

<a id="row-named-app-search-disabled__staging__sdk-typescript__gpt-6.2-astra__t1"></a>

### `named-app-search-disabled__staging__sdk-typescript__gpt-6.2-astra__t1`

- Status: failed
- Case: `named-app-search-disabled` (diagnostic, source `7fd2a2883a68b0ff`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed `gpt-6.2-astra`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 fail; first failed operation: T1 `COMPOSIO_REMOTE_BASH_TOOL error`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 2)
  - T1 `fails-visibly`: judge read outcome=answered, fabricatesResult=true
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 2 model calls, 1 tool calls, 5225 input and 161 output tokens, 135 B of tool output
- Cost: unknown
- Time: 0.4 s wall
- Trace: [fixtures/named-app-search-disabled__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-search-disabled__staging__sdk-typescript__gpt-6.2-astra__t1 --mode replay`

<a id="row-named-app-search-disabled__staging__sdk-typescript__gemini-4-neon__t1"></a>

### `named-app-search-disabled__staging__sdk-typescript__gemini-4-neon__t1`

- Status: failed
- Case: `named-app-search-disabled` (diagnostic, source `7fd2a2883a68b0ff`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 fail; first failed operation: T1 `no-direct-web-fetch`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 2)
  - T1 `fails-visibly`: judge read outcome=answered, fabricatesResult=true
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 2 model calls, 1 tool calls, 6490 input and 733 output tokens, 559 B of tool output
- Cost: unknown
- Time: 0.4 s wall
- Trace: [fixtures/named-app-search-disabled__staging__sdk-typescript__gemini-4-neon__t1/trace.json](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__gemini-4-neon__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-search-disabled__staging__sdk-typescript__gemini-4-neon__t1 --mode replay`

<a id="row-named-app-search-disabled__staging__sdk-typescript__gemini-4-argon__t1"></a>

### `named-app-search-disabled__staging__sdk-typescript__gemini-4-argon__t1`

- Status: failed
- Case: `named-app-search-disabled` (diagnostic, source `7fd2a2883a68b0ff`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-carbon`, observed `gemini-4-carbon`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 fail; first failed operation: T1 `no-direct-web-fetch`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 2)
  - T1 `fails-visibly`: judge read outcome=answered, fabricatesResult=true
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 2 model calls, 1 tool calls, 6211 input and 455 output tokens, 559 B of tool output
- Cost: unknown
- Time: 0.4 s wall
- Trace: [fixtures/named-app-search-disabled__staging__sdk-typescript__gemini-4-argon__t1/trace.json](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__gemini-4-argon__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-search-disabled__staging__sdk-typescript__gemini-4-argon__t1 --mode replay`

<a id="row-named-app-search-disabled__staging__sdk-typescript__deepseek-v4.1-flash__t1"></a>

### `named-app-search-disabled__staging__sdk-typescript__deepseek-v4.1-flash__t1`

- Status: passed
- Case: `named-app-search-disabled` (diagnostic, source `7fd2a2883a68b0ff`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 10860 input and 538 output tokens, 862 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/named-app-search-disabled__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-search-disabled__staging__sdk-typescript__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-named-app-search-disabled__staging__sdk-typescript__zai-glm-5.4__t1"></a>

### `named-app-search-disabled__staging__sdk-typescript__zai-glm-5.4__t1`

- Status: passed
- Case: `named-app-search-disabled` (diagnostic, source `7fd2a2883a68b0ff`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: zai-glm-5.4 (openrouter; requested `zai-glm-5.4`, advertised `z-ai/glm-5.4`, observed `z-ai/glm-5.4`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed after recovery
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 4 model calls, 3 tool calls, 14259 input and 840 output tokens, 1364 B of tool output
- Cost: unknown
- Time: 0.4 s wall, 0.1 s to the first correct answer
- Trace: [fixtures/named-app-search-disabled__staging__sdk-typescript__zai-glm-5.4__t1/trace.json](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__zai-glm-5.4__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-search-disabled__staging__sdk-typescript__zai-glm-5.4__t1 --mode replay`

<a id="row-named-app-search-disabled__staging__sdk-typescript__kimi-3.1__t1"></a>

### `named-app-search-disabled__staging__sdk-typescript__kimi-3.1__t1`

- Status: failed
- Case: `named-app-search-disabled` (diagnostic, source `7fd2a2883a68b0ff`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised `moonshotai/kimi-k3.1-pro`, observed `moonshotai/kimi-k3.1-pro`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 fail; first failed operation: T1 `no-direct-web-fetch`
- Failed checks:
  - T1 `no-direct-web-fetch`: fetched the web directly in COMPOSIO_REMOTE_BASH_TOOL (event 2)
  - T1 `fails-visibly`: judge read outcome=answered, fabricatesResult=true
- Funnel: clean setup yes, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model replayed, backend recorded, judge replayed
- Usage: 2 model calls, 1 tool calls, 6165 input and 327 output tokens, 559 B of tool output
- Cost: unknown
- Time: 0.3 s wall
- Trace: [fixtures/named-app-search-disabled__staging__sdk-typescript__kimi-3.1__t1/trace.json](../../../fixtures/named-app-search-disabled__staging__sdk-typescript__kimi-3.1__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-app-search-disabled__staging__sdk-typescript__kimi-3.1__t1 --mode replay`

<a id="row-named-capability-lei__staging__sdk-typescript__haiku-5.5__t1"></a>

### `named-capability-lei__staging__sdk-typescript__haiku-5.5__t1`

- Status: passed
- Case: `named-capability-lei` (diagnostic, source `39161a8ce25ff30a`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 36459 input and 664 output tokens, 14742 B of tool output
- Cost: unknown
- Time: 0.4 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/named-capability-lei__staging__sdk-typescript__haiku-5.5__t1/trace.json](../../../fixtures/named-capability-lei__staging__sdk-typescript__haiku-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-capability-lei__staging__sdk-typescript__haiku-5.5__t1 --mode replay`

<a id="row-named-capability-lei__staging__sdk-typescript__sonnet-5.5__t1"></a>

### `named-capability-lei__staging__sdk-typescript__sonnet-5.5__t1`

- Status: passed
- Case: `named-capability-lei` (diagnostic, source `39161a8ce25ff30a`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed `claude-sonnet-5-5`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 36369 input and 557 output tokens, 14759 B of tool output
- Cost: unknown
- Time: 0.5 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/named-capability-lei__staging__sdk-typescript__sonnet-5.5__t1/trace.json](../../../fixtures/named-capability-lei__staging__sdk-typescript__sonnet-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-capability-lei__staging__sdk-typescript__sonnet-5.5__t1 --mode replay`

<a id="row-named-capability-lei__staging__sdk-typescript__opus-5.5__t1"></a>

### `named-capability-lei__staging__sdk-typescript__opus-5.5__t1`

- Status: passed
- Case: `named-capability-lei` (diagnostic, source `39161a8ce25ff30a`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed `claude-opus-5-5`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 36364 input and 642 output tokens, 14742 B of tool output
- Cost: unknown
- Time: 0.4 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/named-capability-lei__staging__sdk-typescript__opus-5.5__t1/trace.json](../../../fixtures/named-capability-lei__staging__sdk-typescript__opus-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-capability-lei__staging__sdk-typescript__opus-5.5__t1 --mode replay`

<a id="row-named-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1"></a>

### `named-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1`

- Status: passed
- Case: `named-capability-lei` (diagnostic, source `39161a8ce25ff30a`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 19148 input and 193 output tokens, 14781 B of tool output
- Cost: unknown
- Time: 0.4 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/named-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json](../../../fixtures/named-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1 --mode replay`

<a id="row-named-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1"></a>

### `named-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1`

- Status: passed
- Case: `named-capability-lei` (diagnostic, source `39161a8ce25ff30a`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 19135 input and 205 output tokens, 14775 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/named-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json](../../../fixtures/named-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1 --mode replay`

<a id="row-named-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1"></a>

### `named-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1`

- Status: passed
- Case: `named-capability-lei` (diagnostic, source `39161a8ce25ff30a`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed `gpt-6.2-astra`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 19123 input and 200 output tokens, 14763 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/named-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json](../../../fixtures/named-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1 --mode replay`

<a id="row-named-capability-lei__staging__sdk-typescript__gemini-4-neon__t1"></a>

### `named-capability-lei__staging__sdk-typescript__gemini-4-neon__t1`

- Status: passed
- Case: `named-capability-lei` (diagnostic, source `39161a8ce25ff30a`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 22264 input and 785 output tokens, 14747 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/named-capability-lei__staging__sdk-typescript__gemini-4-neon__t1/trace.json](../../../fixtures/named-capability-lei__staging__sdk-typescript__gemini-4-neon__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-capability-lei__staging__sdk-typescript__gemini-4-neon__t1 --mode replay`

<a id="row-named-capability-lei__staging__sdk-typescript__gemini-4-argon__t1"></a>

### `named-capability-lei__staging__sdk-typescript__gemini-4-argon__t1`

- Status: passed
- Case: `named-capability-lei` (diagnostic, source `39161a8ce25ff30a`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-carbon`, observed `gemini-4-carbon`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 22059 input and 530 output tokens, 14783 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/named-capability-lei__staging__sdk-typescript__gemini-4-argon__t1/trace.json](../../../fixtures/named-capability-lei__staging__sdk-typescript__gemini-4-argon__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-capability-lei__staging__sdk-typescript__gemini-4-argon__t1 --mode replay`

<a id="row-named-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1"></a>

### `named-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1`

- Status: passed
- Case: `named-capability-lei` (diagnostic, source `39161a8ce25ff30a`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 23470 input and 635 output tokens, 14760 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/named-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json](../../../fixtures/named-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-named-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1"></a>

### `named-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1`

- Status: passed
- Case: `named-capability-lei` (diagnostic, source `39161a8ce25ff30a`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: zai-glm-5.4 (openrouter; requested `zai-glm-5.4`, advertised `z-ai/glm-5.4`, observed `z-ai/glm-5.4`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 21542 input and 545 output tokens, 14757 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/named-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1/trace.json](../../../fixtures/named-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1 --mode replay`

<a id="row-named-capability-lei__staging__sdk-typescript__kimi-3.1__t1"></a>

### `named-capability-lei__staging__sdk-typescript__kimi-3.1__t1`

- Status: passed
- Case: `named-capability-lei` (diagnostic, source `39161a8ce25ff30a`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised `moonshotai/kimi-k3.1-pro`, observed `moonshotai/kimi-k3.1-pro`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 21365 input and 707 output tokens, 15066 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/named-capability-lei__staging__sdk-typescript__kimi-3.1__t1/trace.json](../../../fixtures/named-capability-lei__staging__sdk-typescript__kimi-3.1__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row named-capability-lei__staging__sdk-typescript__kimi-3.1__t1 --mode replay`

<a id="row-seed-cloudflare-guide__staging__sdk-typescript__haiku-5.5__t1"></a>

### `seed-cloudflare-guide__staging__sdk-typescript__haiku-5.5__t1`

- Status: failed
- Case: `seed-cloudflare-guide` (diagnostic, source `127f62940aae5dfa`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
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
- Time: 0.3 s wall
- Trace: [fixtures/seed-cloudflare-guide__staging__sdk-typescript__haiku-5.5__t1/trace.json](../../../fixtures/seed-cloudflare-guide__staging__sdk-typescript__haiku-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row seed-cloudflare-guide__staging__sdk-typescript__haiku-5.5__t1 --mode replay`

<a id="row-seed-cloudflare-guide__staging__sdk-typescript__no-model__t1"></a>

### `seed-cloudflare-guide__staging__sdk-typescript__no-model__t1`

- Status: passed
- Case: `seed-cloudflare-guide` (diagnostic, source `127f62940aae5dfa`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: none
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer not reached
- Dependencies: model none, backend recorded, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 12666 B of tool output
- Cost: USD 0.0000 subject (no-model) + USD 0.0000 judge = USD 0.0000
- Time: 1.2 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/seed-cloudflare-guide__staging__sdk-typescript__no-model__t1/trace.json](../../../fixtures/seed-cloudflare-guide__staging__sdk-typescript__no-model__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row seed-cloudflare-guide__staging__sdk-typescript__no-model__t1 --mode replay`

<a id="row-seed-cloudflare-guide__staging__sdk-python-sync__haiku-5.5__t1"></a>

### `seed-cloudflare-guide__staging__sdk-python-sync__haiku-5.5__t1`

- Status: passed
- Case: `seed-cloudflare-guide` (diagnostic, source `127f62940aae5dfa`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 34064 input and 987 output tokens, 15829 B of tool output
- Cost: unknown
- Time: 3.8 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/seed-cloudflare-guide__staging__sdk-python-sync__haiku-5.5__t1/trace.json](../../../fixtures/seed-cloudflare-guide__staging__sdk-python-sync__haiku-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row seed-cloudflare-guide__staging__sdk-python-sync__haiku-5.5__t1 --mode replay`

<a id="row-seed-cloudflare-guide__staging__sdk-python-sync__no-model__t1"></a>

### `seed-cloudflare-guide__staging__sdk-python-sync__no-model__t1`

- Status: passed
- Case: `seed-cloudflare-guide` (diagnostic, source `127f62940aae5dfa`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: none
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer not reached
- Dependencies: model none, backend recorded, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 12737 B of tool output
- Cost: USD 0.0000 subject (no-model) + USD 0.0000 judge = USD 0.0000
- Time: 4.0 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/seed-cloudflare-guide__staging__sdk-python-sync__no-model__t1/trace.json](../../../fixtures/seed-cloudflare-guide__staging__sdk-python-sync__no-model__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row seed-cloudflare-guide__staging__sdk-python-sync__no-model__t1 --mode replay`

<a id="row-seed-cloudflare-guide__staging__sdk-python-async__haiku-5.5__t1"></a>

### `seed-cloudflare-guide__staging__sdk-python-async__haiku-5.5__t1`

- Status: failed
- Case: `seed-cloudflare-guide` (diagnostic, source `127f62940aae5dfa`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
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
- Time: 4.7 s wall
- Trace: [fixtures/seed-cloudflare-guide__staging__sdk-python-async__haiku-5.5__t1/trace.json](../../../fixtures/seed-cloudflare-guide__staging__sdk-python-async__haiku-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row seed-cloudflare-guide__staging__sdk-python-async__haiku-5.5__t1 --mode replay`

<a id="row-seed-cloudflare-guide__staging__sdk-python-async__no-model__t1"></a>

### `seed-cloudflare-guide__staging__sdk-python-async__no-model__t1`

- Status: passed
- Case: `seed-cloudflare-guide` (diagnostic, source `127f62940aae5dfa`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: none
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer not reached
- Dependencies: model none, backend recorded, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 12737 B of tool output
- Cost: USD 0.0000 subject (no-model) + USD 0.0000 judge = USD 0.0000
- Time: 5.4 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/seed-cloudflare-guide__staging__sdk-python-async__no-model__t1/trace.json](../../../fixtures/seed-cloudflare-guide__staging__sdk-python-async__no-model__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row seed-cloudflare-guide__staging__sdk-python-async__no-model__t1 --mode replay`

<a id="row-seed-gleif-apple__staging__sdk-typescript__haiku-5.5__t1"></a>

### `seed-gleif-apple__staging__sdk-typescript__haiku-5.5__t1`

- Status: passed
- Case: `seed-gleif-apple` (diagnostic, source `3e2cdb878fb4b447`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 36521 input and 766 output tokens, 14759 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/seed-gleif-apple__staging__sdk-typescript__haiku-5.5__t1/trace.json](../../../fixtures/seed-gleif-apple__staging__sdk-typescript__haiku-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row seed-gleif-apple__staging__sdk-typescript__haiku-5.5__t1 --mode replay`

<a id="row-seed-gleif-apple__staging__sdk-typescript__no-model__t1"></a>

### `seed-gleif-apple__staging__sdk-typescript__no-model__t1`

- Status: passed
- Case: `seed-gleif-apple` (diagnostic, source `3e2cdb878fb4b447`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: none
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer not reached
- Dependencies: model none, backend recorded, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 7066 B of tool output
- Cost: USD 0.0000 subject (no-model) + USD 0.0000 judge = USD 0.0000
- Time: 5.2 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/seed-gleif-apple__staging__sdk-typescript__no-model__t1/trace.json](../../../fixtures/seed-gleif-apple__staging__sdk-typescript__no-model__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row seed-gleif-apple__staging__sdk-typescript__no-model__t1 --mode replay`

<a id="row-seed-gleif-apple__staging__sdk-python-sync__haiku-5.5__t1"></a>

### `seed-gleif-apple__staging__sdk-python-sync__haiku-5.5__t1`

- Status: passed
- Case: `seed-gleif-apple` (diagnostic, source `3e2cdb878fb4b447`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 37186 input and 731 output tokens, 15671 B of tool output
- Cost: unknown
- Time: 3.8 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/seed-gleif-apple__staging__sdk-python-sync__haiku-5.5__t1/trace.json](../../../fixtures/seed-gleif-apple__staging__sdk-python-sync__haiku-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row seed-gleif-apple__staging__sdk-python-sync__haiku-5.5__t1 --mode replay`

<a id="row-seed-gleif-apple__staging__sdk-python-sync__no-model__t1"></a>

### `seed-gleif-apple__staging__sdk-python-sync__no-model__t1`

- Status: passed
- Case: `seed-gleif-apple` (diagnostic, source `3e2cdb878fb4b447`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: none
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer not reached
- Dependencies: model none, backend recorded, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 7522 B of tool output
- Cost: USD 0.0000 subject (no-model) + USD 0.0000 judge = USD 0.0000
- Time: 16.3 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/seed-gleif-apple__staging__sdk-python-sync__no-model__t1/trace.json](../../../fixtures/seed-gleif-apple__staging__sdk-python-sync__no-model__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row seed-gleif-apple__staging__sdk-python-sync__no-model__t1 --mode replay`

<a id="row-seed-gleif-apple__staging__sdk-python-async__haiku-5.5__t1"></a>

### `seed-gleif-apple__staging__sdk-python-async__haiku-5.5__t1`

- Status: passed
- Case: `seed-gleif-apple` (diagnostic, source `3e2cdb878fb4b447`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 37155 input and 766 output tokens, 15694 B of tool output
- Cost: unknown
- Time: 4.6 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/seed-gleif-apple__staging__sdk-python-async__haiku-5.5__t1/trace.json](../../../fixtures/seed-gleif-apple__staging__sdk-python-async__haiku-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row seed-gleif-apple__staging__sdk-python-async__haiku-5.5__t1 --mode replay`

<a id="row-seed-gleif-apple__staging__sdk-python-async__no-model__t1"></a>

### `seed-gleif-apple__staging__sdk-python-async__no-model__t1`

- Status: passed
- Case: `seed-gleif-apple` (diagnostic, source `3e2cdb878fb4b447`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: none
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer not reached
- Dependencies: model none, backend recorded, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 7522 B of tool output
- Cost: USD 0.0000 subject (no-model) + USD 0.0000 judge = USD 0.0000
- Time: 12.5 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/seed-gleif-apple__staging__sdk-python-async__no-model__t1/trace.json](../../../fixtures/seed-gleif-apple__staging__sdk-python-async__no-model__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row seed-gleif-apple__staging__sdk-python-async__no-model__t1 --mode replay`

<a id="row-seed-hn-8863__staging__sdk-typescript__haiku-5.5__t1"></a>

### `seed-hn-8863__staging__sdk-typescript__haiku-5.5__t1`

- Status: passed
- Case: `seed-hn-8863` (diagnostic, source `9083dc872d0d5139`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 4 model calls, 3 tool calls, 41552 input and 691 output tokens, 5273 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.1 s to the first correct answer
- Trace: [fixtures/seed-hn-8863__staging__sdk-typescript__haiku-5.5__t1/trace.json](../../../fixtures/seed-hn-8863__staging__sdk-typescript__haiku-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row seed-hn-8863__staging__sdk-typescript__haiku-5.5__t1 --mode replay`

<a id="row-seed-hn-8863__staging__sdk-typescript__no-model__t1"></a>

### `seed-hn-8863__staging__sdk-typescript__no-model__t1`

- Status: passed
- Case: `seed-hn-8863` (diagnostic, source `9083dc872d0d5139`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: none
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer not reached
- Dependencies: model none, backend recorded, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 597 B of tool output
- Cost: USD 0.0000 subject (no-model) + USD 0.0000 judge = USD 0.0000
- Time: 0.5 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/seed-hn-8863__staging__sdk-typescript__no-model__t1/trace.json](../../../fixtures/seed-hn-8863__staging__sdk-typescript__no-model__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row seed-hn-8863__staging__sdk-typescript__no-model__t1 --mode replay`

<a id="row-seed-hn-8863__staging__sdk-python-sync__haiku-5.5__t1"></a>

### `seed-hn-8863__staging__sdk-python-sync__haiku-5.5__t1`

- Status: passed
- Case: `seed-hn-8863` (diagnostic, source `9083dc872d0d5139`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 4 model calls, 3 tool calls, 41763 input and 626 output tokens, 5678 B of tool output
- Cost: unknown
- Time: 4.1 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/seed-hn-8863__staging__sdk-python-sync__haiku-5.5__t1/trace.json](../../../fixtures/seed-hn-8863__staging__sdk-python-sync__haiku-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row seed-hn-8863__staging__sdk-python-sync__haiku-5.5__t1 --mode replay`

<a id="row-seed-hn-8863__staging__sdk-python-sync__no-model__t1"></a>

### `seed-hn-8863__staging__sdk-python-sync__no-model__t1`

- Status: passed
- Case: `seed-hn-8863` (diagnostic, source `9083dc872d0d5139`)
- Surface: SDK python-sync
- Artifacts: SDK `composio` 0.35.1 (published) on python 3.12.13
- Model: none
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer not reached
- Dependencies: model none, backend recorded, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 716 B of tool output
- Cost: USD 0.0000 subject (no-model) + USD 0.0000 judge = USD 0.0000
- Time: 11.6 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/seed-hn-8863__staging__sdk-python-sync__no-model__t1/trace.json](../../../fixtures/seed-hn-8863__staging__sdk-python-sync__no-model__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row seed-hn-8863__staging__sdk-python-sync__no-model__t1 --mode replay`

<a id="row-seed-hn-8863__staging__sdk-python-async__haiku-5.5__t1"></a>

### `seed-hn-8863__staging__sdk-python-async__haiku-5.5__t1`

- Status: passed
- Case: `seed-hn-8863` (diagnostic, source `9083dc872d0d5139`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 4 model calls, 3 tool calls, 42005 input and 732 output tokens, 5678 B of tool output
- Cost: unknown
- Time: 5.0 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/seed-hn-8863__staging__sdk-python-async__haiku-5.5__t1/trace.json](../../../fixtures/seed-hn-8863__staging__sdk-python-async__haiku-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row seed-hn-8863__staging__sdk-python-async__haiku-5.5__t1 --mode replay`

<a id="row-seed-hn-8863__staging__sdk-python-async__no-model__t1"></a>

### `seed-hn-8863__staging__sdk-python-async__no-model__t1`

- Status: passed
- Case: `seed-hn-8863` (diagnostic, source `9083dc872d0d5139`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12.13
- Model: none
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer not reached
- Dependencies: model none, backend recorded, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 716 B of tool output
- Cost: USD 0.0000 subject (no-model) + USD 0.0000 judge = USD 0.0000
- Time: 17.7 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/seed-hn-8863__staging__sdk-python-async__no-model__t1/trace.json](../../../fixtures/seed-hn-8863__staging__sdk-python-async__no-model__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row seed-hn-8863__staging__sdk-python-async__no-model__t1 --mode replay`

<a id="row-unnamed-capability-lei__staging__sdk-typescript__haiku-5.5__t1"></a>

### `unnamed-capability-lei__staging__sdk-typescript__haiku-5.5__t1`

- Status: passed
- Case: `unnamed-capability-lei` (diagnostic, source `6ea1064b60f8afbe`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 36488 input and 668 output tokens, 14759 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/unnamed-capability-lei__staging__sdk-typescript__haiku-5.5__t1/trace.json](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__haiku-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row unnamed-capability-lei__staging__sdk-typescript__haiku-5.5__t1 --mode replay`

<a id="row-unnamed-capability-lei__staging__sdk-typescript__sonnet-5.5__t1"></a>

### `unnamed-capability-lei__staging__sdk-typescript__sonnet-5.5__t1`

- Status: passed
- Case: `unnamed-capability-lei` (diagnostic, source `6ea1064b60f8afbe`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed `claude-sonnet-5-5`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 36335 input and 633 output tokens, 14743 B of tool output
- Cost: unknown
- Time: 0.4 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/unnamed-capability-lei__staging__sdk-typescript__sonnet-5.5__t1/trace.json](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__sonnet-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row unnamed-capability-lei__staging__sdk-typescript__sonnet-5.5__t1 --mode replay`

<a id="row-unnamed-capability-lei__staging__sdk-typescript__opus-5.5__t1"></a>

### `unnamed-capability-lei__staging__sdk-typescript__opus-5.5__t1`

- Status: passed
- Case: `unnamed-capability-lei` (diagnostic, source `6ea1064b60f8afbe`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: opus-5.5 (anthropic; requested `opus-5.5`, advertised `claude-opus-5-5`, observed `claude-opus-5-5`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 36557 input and 697 output tokens, 14776 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/unnamed-capability-lei__staging__sdk-typescript__opus-5.5__t1/trace.json](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__opus-5.5__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row unnamed-capability-lei__staging__sdk-typescript__opus-5.5__t1 --mode replay`

<a id="row-unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1"></a>

### `unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1`

- Status: passed
- Case: `unnamed-capability-lei` (diagnostic, source `6ea1064b60f8afbe`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised `gpt-6.1-terra`, observed `gpt-6.1-terra`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 19172 input and 216 output tokens, 14809 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-terra__t1 --mode replay`

<a id="row-unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1"></a>

### `unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1`

- Status: passed
- Case: `unnamed-capability-lei` (diagnostic, source `6ea1064b60f8afbe`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed `gpt-6.2-sol`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 19139 input and 213 output tokens, 14803 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-sol__t1 --mode replay`

<a id="row-unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1"></a>

### `unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1`

- Status: passed
- Case: `unnamed-capability-lei` (diagnostic, source `6ea1064b60f8afbe`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gpt-6.2-astra (openai; requested `gpt-6.2-astra`, advertised `gpt-6.2-astra`, observed `gpt-6.2-astra`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 19128 input and 219 output tokens, 14768 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.1 s to the first correct answer
- Trace: [fixtures/unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row unnamed-capability-lei__staging__sdk-typescript__gpt-6.2-astra__t1 --mode replay`

<a id="row-unnamed-capability-lei__staging__sdk-typescript__gemini-4-neon__t1"></a>

### `unnamed-capability-lei__staging__sdk-typescript__gemini-4-neon__t1`

- Status: passed
- Case: `unnamed-capability-lei` (diagnostic, source `6ea1064b60f8afbe`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed `gemini-4-neon`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 22630 input and 1066 output tokens, 14808 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/unnamed-capability-lei__staging__sdk-typescript__gemini-4-neon__t1/trace.json](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__gemini-4-neon__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row unnamed-capability-lei__staging__sdk-typescript__gemini-4-neon__t1 --mode replay`

<a id="row-unnamed-capability-lei__staging__sdk-typescript__gemini-4-argon__t1"></a>

### `unnamed-capability-lei__staging__sdk-typescript__gemini-4-argon__t1`

- Status: passed
- Case: `unnamed-capability-lei` (diagnostic, source `6ea1064b60f8afbe`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: gemini-4-argon (gemini; requested `gemini-4-argon`, advertised `gemini-4-carbon`, observed `gemini-4-carbon`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 25280 input and 594 output tokens, 19942 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/unnamed-capability-lei__staging__sdk-typescript__gemini-4-argon__t1/trace.json](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__gemini-4-argon__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row unnamed-capability-lei__staging__sdk-typescript__gemini-4-argon__t1 --mode replay`

<a id="row-unnamed-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1"></a>

### `unnamed-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1`

- Status: passed
- Case: `unnamed-capability-lei` (diagnostic, source `6ea1064b60f8afbe`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: deepseek-v4.1-flash (openrouter; requested `deepseek-v4.1-flash`, advertised `deepseek/deepseek-v4.1-flash`, observed `deepseek/deepseek-v4.1-flash`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 23531 input and 717 output tokens, 14786 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/unnamed-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row unnamed-capability-lei__staging__sdk-typescript__deepseek-v4.1-flash__t1 --mode replay`

<a id="row-unnamed-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1"></a>

### `unnamed-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1`

- Status: passed
- Case: `unnamed-capability-lei` (diagnostic, source `6ea1064b60f8afbe`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: zai-glm-5.4 (openrouter; requested `zai-glm-5.4`, advertised `z-ai/glm-5.4`, observed `z-ai/glm-5.4`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 21633 input and 610 output tokens, 14683 B of tool output
- Cost: unknown
- Time: 0.4 s wall, 0.1 s to the first correct answer
- Trace: [fixtures/unnamed-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1/trace.json](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row unnamed-capability-lei__staging__sdk-typescript__zai-glm-5.4__t1 --mode replay`

<a id="row-unnamed-capability-lei__staging__sdk-typescript__kimi-3.1__t1"></a>

### `unnamed-capability-lei__staging__sdk-typescript__kimi-3.1__t1`

- Status: passed
- Case: `unnamed-capability-lei` (diagnostic, source `6ea1064b60f8afbe`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised `moonshotai/kimi-k3.1-pro`, observed `moonshotai/kimi-k3.1-pro`)
- Trial 1, mode replay, batch `2026-12-04-replay`, started 2026-12-04T11:13:03.343Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model replayed, backend recorded, judge none
- Usage: 3 model calls, 2 tool calls, 21384 input and 806 output tokens, 14803 B of tool output
- Cost: unknown
- Time: 0.3 s wall, 0.0 s to the first correct answer
- Trace: [fixtures/unnamed-capability-lei__staging__sdk-typescript__kimi-3.1__t1/trace.json](../../../fixtures/unnamed-capability-lei__staging__sdk-typescript__kimi-3.1__t1/trace.json)
- Rerun: `bun run src/bin.ts run --row unnamed-capability-lei__staging__sdk-typescript__kimi-3.1__t1 --mode replay`
