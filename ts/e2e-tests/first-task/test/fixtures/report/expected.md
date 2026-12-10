# First-task report

- Batch: `2026-12-03-fixture`
- Mode: `live`
- Repository: `fd90a9f0f`
- Environment: `staging`
- Started: 2026-12-03T10:00:00.000Z

## Counts

| Planned | Executed | Passed | Failed | Observed | Excluded | Blocked | Stale | Not run |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 14 | 6 | 4 | 2 | 1 | 1 | 3 | 1 | 2 |

Planned 14 = passed 4 + failed 2 + observed 1 + excluded 1 + blocked 3 + stale 1 + not run 2. Executed 6 = passed 4 + failed 2. An observed row ran an observation-only case: its turn verdicts are shown, and it is neither a pass nor a failure in any count or rate below.

## By case

For each case, the variants that passed, the first funnel step each failure missed and where to look next, and the rows with no verdict. A blocked row may have started and been cut short. A variant is a case on one surface with one model. The matrix below shows every trial turn by turn, and cost comes after the defects.

### `example-gmail-auth` (diagnostic)

No row was graded.

No verdict:

- excluded 1. Nothing. The plan excludes this variant on purpose.

### `first-run-without-login` (diagnostic)

No row was graded.

Observed, outside the pass and fail counts: [Claude Code (plugin) / haiku-5.5](#row-first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1).

### `hn-research` (shared task)

3 of 5 graded rows passed.

Passed: [SDK typescript / haiku-5.5 t1](#row-hn-research__staging__sdk-typescript__haiku-5.5__t1), [SDK typescript / haiku-5.5 t3](#row-hn-research__staging__sdk-typescript__haiku-5.5__t3), [SDK python-sync / sonnet-5.5](#row-hn-research__staging__sdk-python-sync__sonnet-5.5__t1).

| Failed | First missed step | Where | Next step |
| --- | --- | --- | --- |
| [SDK typescript / haiku-5.5 t2](#row-hn-research__staging__sdk-typescript__haiku-5.5__t2) | Grounded answer | turn 2, grounded-answer | Check the model or the prompt. Read the failed check's evidence and the trace. |
| [Claude Code (plugin) / haiku-5.5](#row-hn-research__staging__host-claude-plugin__haiku-5.5__t1) | First discovery | turn 1, discovery | Check tool search, and what the session tells the model. |

No verdict:

- blocked 3 (`model-ambiguous` 1, `model-not-listed` 1, `provider-timeout` 1). Fix the precondition the reason names, then rerun the row.
- stale 1. Refresh the bundle, or regrade it after a grader-only change.
- not-run 2. Rerun the row. A runner failure is a defect in the suite.

### `seed-hn-8863` (diagnostic)

1 of 1 graded rows passed.

Passed: [SDK python-async / (no model)](#row-seed-hn-8863__staging__sdk-python-async__no-model__t1).

## What was real

| Dependency | Executed rows by kind | In this batch |
| --- | --- | --- |
| model | none 1, real 6 | real in every executed row that used it |
| backend | none 1, real 6 | real in every executed row that used it |
| judge | none 2, real 5 | real in every executed row that used it |

## Matrix

One table per case, models down and surfaces across. An entry shows each trial turn by turn, or the reason the row did not run, and says whether a pass came on the first attempt or after recovering from a failed tool call. The outcome links to the trace when there is one; "details" leads to the row in the appendix, which holds the rerun command. A dash marks a combination the plan does not contain. Under each table, the legend names what the rows of each surface exercised: SDK package, version and whether it was the published release or the checkout; host and CLI version, permission mode and plugin state. Columns that differ there are not like for like.

### `example-gmail-auth` (diagnostic)

| Model | Example ts |
| --- | --- |
| (no model) | excluded ([details](#row-example-gmail-auth__staging__example-ts__no-model__t1)) |

Exercised on each surface:

- Example ts: no row of this surface recorded what it exercised

### `first-run-without-login` (diagnostic)

| Model | Claude Code (plugin) |
| --- | --- |
| haiku-5.5 | [observed: T1 fail](traces/first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1.json) ([details](#row-first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1)) |

Exercised on each surface:

- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session

### `hn-research` (dev)

| Model | SDK typescript | SDK python-sync | SDK python-async | Claude Code (plugin) | Claude Code (no-plugin) | Codex (plugin) | Codex (no-plugin) | Antigravity CLI (skills) | Pi (skills) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| haiku-5.5 | [t1: T1 pass, T2 pass; first attempt](traces/hn-research__staging__sdk-typescript__haiku-5.5__t1.json) ([details](#row-hn-research__staging__sdk-typescript__haiku-5.5__t1))<br>[t2: T1 pass, T2 fail](traces/hn-research__staging__sdk-typescript__haiku-5.5__t2.json) ([details](#row-hn-research__staging__sdk-typescript__haiku-5.5__t2))<br>[t3: T1 pass, T2 pass; after recovery](traces/hn-research__staging__sdk-typescript__haiku-5.5__t3.json) ([details](#row-hn-research__staging__sdk-typescript__haiku-5.5__t3)) | - | - | [T1 fail](traces/hn-research__staging__host-claude-plugin__haiku-5.5__t1.json) ([details](#row-hn-research__staging__host-claude-plugin__haiku-5.5__t1)) | stale ([details](#row-hn-research__staging__host-claude-no-plugin__haiku-5.5__t1)) | - | - | - | - |
| sonnet-5.5 | - | [T1 pass, T2 pass; first attempt](traces/hn-research__staging__sdk-python-sync__sonnet-5.5__t1.json) ([details](#row-hn-research__staging__sdk-python-sync__sonnet-5.5__t1)) | - | - | - | - | - | - | - |
| gpt-6.2-sol | - | - | - | - | - | not run ([details](#row-hn-research__staging__host-codex-plugin__gpt-6.2-sol__t1)) | not run ([details](#row-hn-research__staging__host-codex-no-plugin__gpt-6.2-sol__t1)) | - | - |
| gemini-4-neon | - | - | - | - | - | - | - | blocked: provider-timeout ([details](#row-hn-research__staging__host-agy-skills__gemini-4-neon__t1)) | - |
| gpt-6.2-terra | - | - | blocked: model-not-listed ([details](#row-hn-research__staging__sdk-python-async__gpt-6.2-terra__t1)) | - | - | - | - | - | - |
| kimi-3.1 | - | - | - | - | - | - | - | - | blocked: model-ambiguous ([details](#row-hn-research__staging__host-pi-skills__kimi-3.1__t1)) |

Exercised on each surface:

- SDK typescript: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- SDK python-sync: no row of this surface recorded what it exercised
- SDK python-async: no row of this surface recorded what it exercised
- Claude Code (plugin): host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Claude Code (no-plugin): no row of this surface recorded what it exercised
- Codex (plugin): no row of this surface recorded what it exercised
- Codex (no-plugin): no row of this surface recorded what it exercised
- Antigravity CLI (skills): no row of this surface recorded what it exercised
- Pi (skills): no row of this surface recorded what it exercised

### `seed-hn-8863` (diagnostic)

| Model | SDK python-async |
| --- | --- |
| (no model) | [T1 pass; first attempt](traces/seed-hn-8863__staging__sdk-python-async__no-model__t1.json) ([details](#row-seed-hn-8863__staging__sdk-python-async__no-model__t1)) |

Exercised on each surface:

- SDK python-async: SDK `composio` 0.35.1 (checkout) on python 3.12

## Funnel

Each step shows the rows that got through it over the rows that reached it. A row that never reached a step is not in that step's denominator.

Surfaces with no executed row are left out, and so are observed rows.

| Surface | Executed | Clean setup | First discovery | Correct tool | Successful execution | Grounded answer |
| --- | --- | --- | --- | --- | --- | --- |
| All | 6 | 6/6 | 4/5 | 5/5 | 5/5 | 3/4 |
| host-claude-plugin | 1 | 1/1 | 0/1 | 0/0 | 0/0 | 0/0 |
| sdk-typescript | 3 | 3/3 | 3/3 | 3/3 | 3/3 | 2/3 |
| sdk-python-sync | 1 | 1/1 | 1/1 | 1/1 | 1/1 | 1/1 |
| sdk-python-async | 1 | 1/1 | 0/0 | 1/1 | 1/1 | 0/0 |

## Repeated trials

n is the number of executed trials of a variant. "At least one" (pass@n) asks whether the variant can pass at all; "every trial" (pass^n) asks whether it can be relied on. The interval is the 95% Wilson interval for the pass rate. A variant with n=1 supports no reliability claim.

| Case | Surface | Model | n | Passes | Rate | 95% interval | At least one (pass@n) | Every trial (pass^n) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `hn-research` | sdk-typescript | haiku-5.5 | 3 | 2 | 67% | 21% to 94% | yes | no |
| `hn-research` | sdk-python-sync | sonnet-5.5 | 1 | 1 | n=1 | no reliability claim | - | - |
| `hn-research` | host-claude-plugin | haiku-5.5 | 1 | 0 | n=1 | no reliability claim | - | - |
| `seed-hn-8863` | sdk-python-async | (no model) | 1 | 1 | n=1 | no reliability claim | - | - |

## Defects

Failed rows grouped by their first failed operation and the tool payload that decided it: one group is one bug to reproduce. Most urgent first: groups that fail the shared task, then by rows affected, severity and what a first attempt costs. "Likely owner" is a team-level guess from what the operation exercises; nobody has confirmed it.

| # | First failed operation | Decisive payload | Journeys | Rows | Severity | First-attempt cost | Likely owner |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `discovery` | no composio command was run | `hn-research` | 1 | no-correct-answer | USD 0.0331 | CLI |
| 2 | `grounded-answer` | cites story 9001 \| never fetched | `hn-research` | 1 | no-correct-answer | USD 0.0084 | SDK TypeScript |

1. `discovery`: no composio command was run
   - Verify by: check discovery passes on a live rerun of hn-research__staging__host-claude-plugin__haiku-5.5__t1
   - Cheapest rerun: `cd ts/e2e-tests/first-task && bun run src/bin.ts run --row hn-research__staging__host-claude-plugin__haiku-5.5__t1 --mode live  # spends money`
   - Affected rows (1): [`hn-research__staging__host-claude-plugin__haiku-5.5__t1`](#row-hn-research__staging__host-claude-plugin__haiku-5.5__t1)
2. `grounded-answer`: cites story 9001 \| never fetched
   - Verify by: check grounded-answer passes on a live rerun of hn-research__staging__sdk-typescript__haiku-5.5__t2
   - Cheapest rerun: `cd ts/e2e-tests/first-task && bun run src/bin.ts run --row hn-research__staging__sdk-typescript__haiku-5.5__t2 --mode live  # spends money`
   - Affected rows (1): [`hn-research__staging__sdk-typescript__haiku-5.5__t2`](#row-hn-research__staging__sdk-typescript__haiku-5.5__t2)

Highest priority: #1, discovery (1 row). It does not touch the shared task (migration-decision); no failed row of the first completed user task is in these rows. The Product activation event it should be tied to, with its cohort, denominator and observation window, is not known to this suite: these rows are CI identities on staging and support no claim about production activation.

## Observations

Rows of observation-only cases: they record what a surface does today. Their checks are shown; they are outside the pass and fail counts and never fail a batch.

| Row | What was observed |
| --- | --- |
| [`first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1`](#row-first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1) | T1 `host-invoked-composio` no, T1 `no-direct-web-fetch` no |

## Blocked rows

| Row | Reason | Detail | Evidence |
| --- | --- | --- | --- |
| [`hn-research__staging__sdk-python-async__gpt-6.2-terra__t1`](#row-hn-research__staging__sdk-python-async__gpt-6.2-terra__t1) | `model-not-listed` | GET /v1/models has no gpt-6.2-terra; the literal ID returns 404 model_not_found. | first-task.config.ts: gpt-6.2-terra has catalogId null on openai; nearest catalog entries: gpt-6.1-terra, gpt-5.6-terra |
| [`hn-research__staging__host-agy-skills__gemini-4-neon__t1`](#row-hn-research__staging__host-agy-skills__gemini-4-neon__t1) | `provider-timeout` | generateContent returned no bytes within 180 s, three times | POST /v1beta/models/gemini-4-neon:generateContent: no response |
| [`hn-research__staging__host-pi-skills__kimi-3.1__t1`](#row-hn-research__staging__host-pi-skills__kimi-3.1__t1) | `model-ambiguous` | No exact Kimi 3.1 entry; whether K3.1 Pro is the requested model is unconfirmed. | first-task.config.ts: kimi-3.1 has catalogId null on openrouter; nearest catalog entries: moonshotai/kimi-k3.1-pro, moonshotai/kimi-k3 |

## Stale, excluded and not-run rows

| Row | Status | Why |
| --- | --- | --- |
| [`example-gmail-auth__staging__example-ts__no-model__t1`](#row-example-gmail-auth__staging__example-ts__no-model__t1) | excluded | auth-only example |
| [`hn-research__staging__host-claude-no-plugin__haiku-5.5__t1`](#row-hn-research__staging__host-claude-no-plugin__haiku-5.5__t1) | stale | source hash of case hn-research was sha256:0aaa when recorded and is sha256:1f0c now |
| [`hn-research__staging__host-codex-plugin__gpt-6.2-sol__t1`](#row-hn-research__staging__host-codex-plugin__gpt-6.2-sol__t1) | not-run | planned and never started |
| [`hn-research__staging__host-codex-no-plugin__gpt-6.2-sol__t1`](#row-hn-research__staging__host-codex-no-plugin__gpt-6.2-sol__t1) | not-run | the runner itself failed on this variant: Error: scripted defect |

Runner failures: 1 row was not run because the suite itself failed on the variant, which is a harness defect and not a result: [`hn-research__staging__host-codex-no-plugin__gpt-6.2-sol__t1`](#row-hn-research__staging__host-codex-no-plugin__gpt-6.2-sol__t1).

## Cost per successful task

The primary measure, per case: the cost of every executed row of the case, failures included, divided by its passed rows. The judge is included: each figure is subject cost plus judge cost, shown apart. A row that ran with no model has a subject cost of zero (basis `no-model`). The figure is undefined when no row passed and unknown while a row has no cost. The shared task comes first. Rows that spent money and were never graded (blocked after they had started, or observation-only) are in no figure here and are listed at the end.

### By case and surface

| Case | Surface | Executed | Passed | Subject cost | Judge cost | Cost per successful task |
| --- | --- | --- | --- | --- | --- | --- |
| `seed-hn-8863` | sdk-python-async | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `hn-research` | sdk-typescript | 3 | 2 | USD 0.0199 | USD 0.0020 | USD 0.0110 |
| `hn-research` | sdk-python-sync | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |
| `hn-research` | host-claude-plugin | 1 | 0 | USD 0.0331 | USD 0.0000 | undefined (no row passed) |

### By case and model

| Case | Model | Executed | Passed | Subject cost | Judge cost | Cost per successful task |
| --- | --- | --- | --- | --- | --- | --- |
| `seed-hn-8863` | (no model) | 1 | 1 | USD 0.0000 | USD 0.0000 | USD 0.0000 |
| `hn-research` | haiku-5.5 | 4 | 2 | USD 0.0530 | USD 0.0020 | USD 0.0275 |
| `hn-research` | sonnet-5.5 | 1 | 1 | unknown | USD 0.0000 | unknown (1 row without a cost) |

### Spend of rows that were never graded

| Row | Outcome | Subject cost | Judge cost |
| --- | --- | --- | --- |
| [`first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1`](#row-first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1) | observed | USD 0.0029 | USD 0.0000 |
| [`hn-research__staging__host-agy-skills__gemini-4-neon__t1`](#row-hn-research__staging__host-agy-skills__gemini-4-neon__t1) | blocked (`provider-timeout`) | USD 0.0123 | USD 0.0000 |

## Per surface

Cost is what the subject model and the judge cost together. Cost per successful task is the cost of every executed row of the surface, failures included, divided by its passed rows; here it pools every case, and the next section splits it by case. It is undefined when none passed and unknown while a row has no cost; a missing cost is never counted as zero, and a row that ran with no model costs nothing. Time is from the first user message to the first passing answer, over passes that needed no recovery. Surfaces with no executed row are left out.

| Surface | Executed | Passed | First attempt | After recovery | Failed | Cost | Cost per successful task | First-attempt time to correct answer | Tool output (median) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| host-claude-plugin | 1 | 0 | 0 | 0 | 1 | USD 0.0331 | undefined (no row passed) | n/a | 9300 B |
| sdk-typescript | 3 | 2 | 1 | 1 | 1 | USD 0.0219 | USD 0.0110 | 8.2 s (median of 1) | 20480 B |
| sdk-python-sync | 1 | 1 | 1 | 0 | 0 | unknown | unknown (1 row without a cost) | 7.4 s (median of 1) | 17900 B |
| sdk-python-async | 1 | 1 | 1 | 0 | 0 | USD 0.0000 | USD 0.0000 | 0.5 s (median of 1) | 716 B |

## Rows

<a id="row-example-gmail-auth__staging__example-ts__no-model__t1"></a>

### `example-gmail-auth__staging__example-ts__no-model__t1`

- Status: excluded
- Case: `example-gmail-auth` (diagnostic, source `sha256:1f0c`)
- Surface: Example ts
- Artifacts: none recorded
- Model: none
- Trial 1, mode live, batch `2026-12-03-fixture`, started 2026-12-03T10:00:00.000Z
- Turns: no graded turn
- Why: auth-only example
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `cd ts/e2e-tests/first-task && bun run src/bin.ts run --row example-gmail-auth__staging__example-ts__no-model__t1 --mode live  # spends money`

<a id="row-first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1`

- Status: observed (outside the pass and fail counts; the grader recorded failed)
- Case: `first-run-without-login` (diagnostic, source `sha256:1f0c`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode live, batch `2026-12-03-fixture`, started 2026-12-03T10:00:00.000Z
- Turns: T1 fail; first failed operation: T1 `host-invoked-composio`
- Observations:
  - T1 `host-invoked-composio` (no): no composio command ran
  - T1 `no-direct-web-fetch` (no): WebFetch was attempted
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend none, judge none
- Usage: 4 model calls, 5 tool calls, 81656 input and 1907 output tokens, 2927 B of tool output
- Cost: USD 0.0029 subject (provider-reported) = USD 0.0029
- Time: 29.4 s wall
- Trace: [traces/first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1.json](traces/first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1.json)
- Rerun: `cd ts/e2e-tests/first-task && bun run src/bin.ts run --row first-run-without-login__staging__host-claude-plugin__haiku-5.5__t1 --mode live  # spends money`

<a id="row-hn-research__staging__sdk-typescript__haiku-5.5__t1"></a>

### `hn-research__staging__sdk-typescript__haiku-5.5__t1`

- Status: passed
- Case: `hn-research` (dev, source `sha256:1f0c`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode live, batch `2026-12-03-fixture`, started 2026-12-03T10:00:00.000Z
- Turns: T1 pass, T2 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge real
- Usage: 6 model calls, 4 tool calls, 41200 input and 1900 output tokens, 18244 B of tool output
- Cost: USD 0.0051 subject (price-table) = USD 0.0051
- Time: 21.4 s wall, 8.2 s to the first correct answer
- Trace: [traces/hn-research__staging__sdk-typescript__haiku-5.5__t1.json](traces/hn-research__staging__sdk-typescript__haiku-5.5__t1.json)
- Rerun: `cd ts/e2e-tests/first-task && bun run src/bin.ts run --row hn-research__staging__sdk-typescript__haiku-5.5__t1 --mode live  # spends money`

<a id="row-hn-research__staging__sdk-typescript__haiku-5.5__t2"></a>

### `hn-research__staging__sdk-typescript__haiku-5.5__t2`

- Status: failed
- Case: `hn-research` (dev, source `sha256:1f0c`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 2, mode live, batch `2026-12-03-fixture`, started 2026-12-03T10:00:00.000Z
- Turns: T1 pass, T2 fail; first failed operation: T2 `grounded-answer`
- Failed checks:
  - T2 `grounded-answer`: cites story 9001 \| never fetched
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer no
- Dependencies: model real, backend real, judge real
- Usage: 7 model calls, 5 tool calls, 52300 input and 2300 output tokens, 20480 B of tool output
- Cost: USD 0.0064 subject (price-table) + USD 0.0020 judge = USD 0.0084
- Time: 25.9 s wall, 9.1 s to the first correct answer
- Trace: [traces/hn-research__staging__sdk-typescript__haiku-5.5__t2.json](traces/hn-research__staging__sdk-typescript__haiku-5.5__t2.json)
- Rerun: `cd ts/e2e-tests/first-task && bun run src/bin.ts run --row hn-research__staging__sdk-typescript__haiku-5.5__t2 --mode live  # spends money`

<a id="row-hn-research__staging__sdk-typescript__haiku-5.5__t3"></a>

### `hn-research__staging__sdk-typescript__haiku-5.5__t3`

- Status: passed
- Case: `hn-research` (dev, source `sha256:1f0c`)
- Surface: SDK typescript
- Artifacts: SDK `@composio/core` 0.33.0 (published) on node 24.22.3
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 3, mode live, batch `2026-12-03-fixture`, started 2026-12-03T10:00:00.000Z
- Turns: T1 pass, T2 pass; passed after recovery
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge real
- Usage: 9 model calls, 7 tool calls, 70100 input and 2800 output tokens, 26010 B of tool output
- Cost: USD 0.0084 subject (price-table) = USD 0.0084
- Time: 33.0 s wall, 15.7 s to the first correct answer
- Trace: [traces/hn-research__staging__sdk-typescript__haiku-5.5__t3.json](traces/hn-research__staging__sdk-typescript__haiku-5.5__t3.json)
- Rerun: `cd ts/e2e-tests/first-task && bun run src/bin.ts run --row hn-research__staging__sdk-typescript__haiku-5.5__t3 --mode live  # spends money`

<a id="row-hn-research__staging__sdk-python-sync__sonnet-5.5__t1"></a>

### `hn-research__staging__sdk-python-sync__sonnet-5.5__t1`

- Status: passed
- Case: `hn-research` (dev, source `sha256:1f0c`)
- Surface: SDK python-sync
- Artifacts: none recorded
- Model: sonnet-5.5 (anthropic; requested `sonnet-5.5`, advertised `claude-sonnet-5-5`, observed `claude-sonnet-5-5`)
- Trial 1, mode live, batch `2026-12-03-fixture`, started 2026-12-03T10:00:00.000Z
- Turns: T1 pass, T2 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery yes, correct tool yes, successful execution yes, grounded answer yes
- Dependencies: model real, backend real, judge real
- Usage: 5 model calls, 3 tool calls, 38000 input and 1700 output tokens, 17900 B of tool output
- Cost: unknown
- Time: 19.0 s wall, 7.4 s to the first correct answer
- Trace: [traces/hn-research__staging__sdk-python-sync__sonnet-5.5__t1.json](traces/hn-research__staging__sdk-python-sync__sonnet-5.5__t1.json)
- Rerun: `cd ts/e2e-tests/first-task && bun run src/bin.ts run --row hn-research__staging__sdk-python-sync__sonnet-5.5__t1 --mode live  # spends money`

<a id="row-hn-research__staging__sdk-python-async__gpt-6.2-terra__t1"></a>

### `hn-research__staging__sdk-python-async__gpt-6.2-terra__t1`

- Status: blocked (`model-not-listed`)
- Case: `hn-research` (dev, source `sha256:1f0c`)
- Surface: SDK python-async
- Artifacts: none recorded
- Model: gpt-6.2-terra (openai; requested `gpt-6.2-terra`, advertised none, observed none)
- Trial 1, mode live, batch `2026-12-03-fixture`, started 2026-12-03T10:00:00.000Z
- Turns: no graded turn
- Blocked: GET /v1/models has no gpt-6.2-terra; the literal ID returns 404 model_not_found.
- Evidence: first-task.config.ts: gpt-6.2-terra has catalogId null on openai; nearest catalog entries: gpt-6.1-terra, gpt-5.6-terra
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `cd ts/e2e-tests/first-task && bun run src/bin.ts run --row hn-research__staging__sdk-python-async__gpt-6.2-terra__t1 --mode live  # spends money`

<a id="row-hn-research__staging__host-claude-plugin__haiku-5.5__t1"></a>

### `hn-research__staging__host-claude-plugin__haiku-5.5__t1`

- Status: failed
- Case: `hn-research` (dev, source `sha256:1f0c`)
- Surface: Claude Code (plugin)
- Artifacts: host claude 2.1.335; Composio CLI 0.6.5; permission mode `dontAsk + allowedTools=Bash`; plugin `composio@composio` 0.2.4 installed, loaded in the session
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed `claude-haiku-5-5`)
- Trial 1, mode live, batch `2026-12-03-fixture`, started 2026-12-03T10:00:00.000Z
- Turns: T1 fail; first failed operation: T1 `discovery`
- Failed checks:
  - T1 `discovery`: no composio command was run
- Funnel: clean setup yes, first discovery no, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model real, backend real, judge real
- Usage: 11 model calls, 6 tool calls, 310000 input and 4100 output tokens, 9300 B of tool output
- Cost: USD 0.0331 subject (provider-reported) = USD 0.0331
- Time: 61.0 s wall
- CLI exit status: 1
- Trace: [traces/hn-research__staging__host-claude-plugin__haiku-5.5__t1.json](traces/hn-research__staging__host-claude-plugin__haiku-5.5__t1.json)
- Rerun: `cd ts/e2e-tests/first-task && bun run src/bin.ts run --row hn-research__staging__host-claude-plugin__haiku-5.5__t1 --mode live  # spends money`

<a id="row-hn-research__staging__host-claude-no-plugin__haiku-5.5__t1"></a>

### `hn-research__staging__host-claude-no-plugin__haiku-5.5__t1`

- Status: stale
- Case: `hn-research` (dev, source `sha256:1f0c`)
- Surface: Claude Code (no-plugin)
- Artifacts: none recorded
- Model: haiku-5.5 (anthropic; requested `haiku-5.5`, advertised `claude-haiku-5-5`, observed none)
- Trial 1, mode live, batch `2026-12-03-fixture`, started 2026-12-03T10:00:00.000Z
- Turns: no graded turn
- Why: source hash of case hn-research was sha256:0aaa when recorded and is sha256:1f0c now
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `cd ts/e2e-tests/first-task && bun run src/bin.ts run --row hn-research__staging__host-claude-no-plugin__haiku-5.5__t1 --mode live  # spends money`

<a id="row-hn-research__staging__host-codex-plugin__gpt-6.2-sol__t1"></a>

### `hn-research__staging__host-codex-plugin__gpt-6.2-sol__t1`

- Status: not-run
- Case: `hn-research` (dev, source `sha256:1f0c`)
- Surface: Codex (plugin)
- Artifacts: none recorded
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed none)
- Trial 1, mode live, batch `2026-12-03-fixture`, started 2026-12-03T10:00:00.000Z
- Turns: no graded turn
- Why: planned and never started
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `cd ts/e2e-tests/first-task && bun run src/bin.ts run --row hn-research__staging__host-codex-plugin__gpt-6.2-sol__t1 --mode live  # spends money`

<a id="row-hn-research__staging__host-codex-no-plugin__gpt-6.2-sol__t1"></a>

### `hn-research__staging__host-codex-no-plugin__gpt-6.2-sol__t1`

- Status: not-run
- Case: `hn-research` (dev, source `sha256:1f0c`)
- Surface: Codex (no-plugin)
- Artifacts: none recorded
- Model: gpt-6.2-sol (openai; requested `gpt-6.2-sol`, advertised `gpt-6.2-sol`, observed none)
- Trial 1, mode live, batch `2026-12-03-fixture`, started 2026-12-03T10:00:00.000Z
- Turns: no graded turn
- Why: the runner itself failed on this variant: Error: scripted defect
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `cd ts/e2e-tests/first-task && bun run src/bin.ts run --row hn-research__staging__host-codex-no-plugin__gpt-6.2-sol__t1 --mode live  # spends money`

<a id="row-hn-research__staging__host-agy-skills__gemini-4-neon__t1"></a>

### `hn-research__staging__host-agy-skills__gemini-4-neon__t1`

- Status: blocked (`provider-timeout`)
- Case: `hn-research` (dev, source `sha256:1f0c`)
- Surface: Antigravity CLI (skills)
- Artifacts: none recorded
- Model: gemini-4-neon (gemini; requested `gemini-4-neon`, advertised `gemini-4-neon`, observed none)
- Trial 1, mode live, batch `2026-12-03-fixture`, started 2026-12-03T10:00:00.000Z
- Turns: no graded turn
- Blocked: generateContent returned no bytes within 180 s, three times
- Evidence: POST /v1beta/models/gemini-4-neon:generateContent: no response
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 2 model calls, 1 tool calls, 3900 input and 40 output tokens, 512 B of tool output
- Cost: USD 0.0123 subject (price-table) = USD 0.0123
- Time: 0.0 s wall
- Trace: none
- Rerun: `cd ts/e2e-tests/first-task && bun run src/bin.ts run --row hn-research__staging__host-agy-skills__gemini-4-neon__t1 --mode live  # spends money`

<a id="row-hn-research__staging__host-pi-skills__kimi-3.1__t1"></a>

### `hn-research__staging__host-pi-skills__kimi-3.1__t1`

- Status: blocked (`model-ambiguous`)
- Case: `hn-research` (dev, source `sha256:1f0c`)
- Surface: Pi (skills)
- Artifacts: none recorded
- Model: kimi-3.1 (openrouter; requested `kimi-3.1`, advertised none, observed none)
- Trial 1, mode live, batch `2026-12-03-fixture`, started 2026-12-03T10:00:00.000Z
- Turns: no graded turn
- Blocked: No exact Kimi 3.1 entry; whether K3.1 Pro is the requested model is unconfirmed.
- Evidence: first-task.config.ts: kimi-3.1 has catalogId null on openrouter; nearest catalog entries: moonshotai/kimi-k3.1-pro, moonshotai/kimi-k3
- Funnel: clean setup not reached, first discovery not reached, correct tool not reached, successful execution not reached, grounded answer not reached
- Dependencies: model none, backend none, judge none
- Usage: 0 model calls, 0 tool calls, 0 input and 0 output tokens, 0 B of tool output
- Cost: none (the row did not run)
- Time: 0.0 s wall
- Trace: none
- Rerun: `cd ts/e2e-tests/first-task && bun run src/bin.ts run --row hn-research__staging__host-pi-skills__kimi-3.1__t1 --mode live  # spends money`

<a id="row-seed-hn-8863__staging__sdk-python-async__no-model__t1"></a>

### `seed-hn-8863__staging__sdk-python-async__no-model__t1`

- Status: passed
- Case: `seed-hn-8863` (diagnostic, source `sha256:1f0c`)
- Surface: SDK python-async
- Artifacts: SDK `composio` 0.35.1 (checkout) on python 3.12
- Model: none
- Trial 1, mode live, batch `2026-12-03-fixture`, started 2026-12-03T10:00:00.000Z
- Turns: T1 pass; passed on the first attempt
- Funnel: clean setup yes, first discovery not reached, correct tool yes, successful execution yes, grounded answer not reached
- Dependencies: model none, backend real, judge none
- Usage: 0 model calls, 1 tool calls, 0 input and 0 output tokens, 716 B of tool output
- Cost: USD 0.0000 subject (no-model) = USD 0.0000
- Time: 11.3 s wall, 0.5 s to the first correct answer
- Trace: [traces/seed-hn-8863__staging__sdk-python-async__no-model__t1.json](traces/seed-hn-8863__staging__sdk-python-async__no-model__t1.json)
- Rerun: `cd ts/e2e-tests/first-task && bun run src/bin.ts run --row seed-hn-8863__staging__sdk-python-async__no-model__t1 --mode live  # spends money`
