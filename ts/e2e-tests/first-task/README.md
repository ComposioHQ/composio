# First-task E2E suite

This suite answers one product question: does a developer's first task with Composio complete?
A model, or a coding agent such as Claude Code, gets a plain-language request and the Composio
tools a new project has. The suite records what it did, grades the answer against the data the
tools returned, and reports the funnel step where the task stopped and what each success cost.

Run the commands on this page from `ts/e2e-tests/first-task` after installing the workspace
dependencies. The suite uses Bun and Effect. Live and record runs target staging.

## Start here

Replay the shared task on the TypeScript SDK. It needs no keys and spends nothing.

```bash
bun run fixtures:fetch   # once: download the recordings that replay serves
bun run eval
```

stderr prints one line per variant as it finishes. A failed line names the first funnel step
it missed, the turn, and the check that decided it. stdout gets a JSON summary, and the report is
`results/eval/<batch>/matrix.md`. Its "By case" section shows which variants passed and where
each failure stopped.

Widen one thing at a time from there.

```bash
bun run eval --list                                    # the cases, grouped by role
bun run eval --case seed-hn-8863 --model haiku-5.5     # a diagnostic case, with a model
bun run eval --entry-point typescript,python-sync      # the shared task on two SDKs
bun run eval --model haiku-5.5 --mode live --dry-run   # the cost of a live run on staging
```

Replay covers only the variants that someone recorded. A variant with no recording gets a
`blocked` row with the reason `no-recording`. To evaluate it, run it with `--mode live`. See
[Run a prompt change](docs/RUNBOOK.md#run-a-prompt-change) for the keys a live run needs.

| If you want to                                                                 | Use                                                                  |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| Compare cases, prompts, or models on an SDK                                    | `eval`, as above                                                     |
| Add a case that needs no host and no new recording                             | [Add a diagnostic case](docs/AUTHORING.md#add-a-diagnostic-case)     |
| Measure first-task completion and cost for a release                           | [`plan` and `run`](#plan-a-run-and-see-its-cost)                     |
| Check published setup, plugin discovery, or CLI use inside a real coding agent | [A host variant](docs/RUNBOOK.md#run-a-coding-agent-host)            |
| Replace one stale recording                                                    | [`refresh`](docs/RUNBOOK.md#refresh-a-bundle)                        |
| Write a standalone check of one tool-routing decision                          | [The evaluation core](docs/AUTHORING.md#add-a-controlled-evaluation) |

## Contents

- [Concepts](#concepts)
  - [The shared task, the diagnostic cases, and the examples inventory](#the-shared-task-the-diagnostic-cases-and-the-examples-inventory)
  - [Case, variant, and row](#case-variant-and-row)
  - [Row statuses](#row-statuses)
  - [The funnel](#the-funnel)
  - [Cost per successful task](#cost-per-successful-task)
- [Controlled runs and real hosts](#controlled-runs-and-real-hosts)
- [How to reason about a failure](#how-to-reason-about-a-failure)
- [Architecture overview](#architecture-overview)
- [Where the rest of the documentation is](#where-the-rest-of-the-documentation-is)
- [Layout](#layout)
- [Configuration](#configuration)
- [Commands](#commands)
  - [Plan a run and see its cost](#plan-a-run-and-see-its-cost)
  - [Run variants](#run-variants)
    - [Replay recorded bundles](#replay-recorded-bundles)
    - [When a run exits 1](#when-a-run-exits-1)
  - [Check the environment](#check-the-environment)
  - [Render a report again](#render-a-report-again)
  - [List the defects](#list-the-defects)
  - [Regrade a batch](#regrade-a-batch)
  - [Check the Composio CLI directly](#check-the-composio-cli-directly)
  - [Prune the cache](#prune-the-cache)

## Concepts

### The shared task, the diagnostic cases, and the examples inventory

Every case has one of three roles. `bun run eval --list` prints the cases under their role.

- The **shared task**, `migration-decision`, is the first task the suite measures. Over two
  turns, the developer asks whether a site can move from Cloudflare Pages to Workers, given a
  Hacker News comment and the Cloudflare docs. Its pass rate is the headline result. It is the
  only case in the `dev` split, the one you tune prompts against.
- The **held-out cases** reword the shared task. They show whether a prompt change helps the
  task or only its wording. They are the `held-out` split, and you never tune against them.
- The **diagnostic cases** each isolate one step, such as a fixed lookup with no model, a
  session restricted to one app, or a request that no tool can serve. When the shared task
  fails, they tell you which step broke. They are the `diagnostic` split, and they never count
  as the headline result.

The **published-examples inventory** is not part of this suite. It lives in its own package,
[`ts/e2e-tests/examples`](../examples/README.md), and checks that every code snippet in the docs
and the READMEs still compiles and runs. It has no cases and no grader.

### Case, variant, and row

| Term    | Meaning                                                                                                                                                                                                                                          |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Case    | What the developer asks (one or two user turns), the Composio session the model gets, and the grader that decides the answer. Cases live in `src/cases/`.                                                                                        |
| Surface | Where a case runs: an SDK entry point (`sdk-typescript`, `sdk-python-sync`, `sdk-python-async`), the Composio CLI with no model (`cli-direct`), or a coding-agent host under a condition, such as `host-claude-plugin`.                          |
| Variant | One case on one surface with one model. The `matrix` rules in the config decide which variants exist, and `plan` lists them. Earlier versions of the suite called a variant a "cell".                                                            |
| Trial   | One attempt at a variant. `budget.trials` sets how many trials a run makes.                                                                                                                                                                      |
| Row     | The result of one trial of one variant: one line of `rows.jsonl` and one entry in the report. Every planned variant gets a row, even a variant that could not run. The row ID, `<case>__<environment>__<surface>__<model>__t<trial>`, reruns it. |
| Batch   | The rows of one `eval` or `run` command, written under `results/<batch>/`.                                                                                                                                                                       |
| Bundle  | The recorded traffic of one row. Replay serves it so the variant runs with no keys. See [Replay bundles](docs/RUNBOOK.md#replay-bundles).                                                                                                        |

### Row statuses

A row has one of six statuses.

| Status     | Meaning                                                                                                     |
| ---------- | ----------------------------------------------------------------------------------------------------------- |
| `passed`   | The case ran and every deciding check passed on every turn.                                                 |
| `failed`   | The case ran and a deciding check failed, or a host's published Composio setup failed.                      |
| `blocked`  | A named precondition kept the variant from running. See [Blocked reasons](docs/RUNBOOK.md#blocked-reasons). |
| `stale`    | A replay bundle no longer matches what it was recorded from.                                                |
| `excluded` | The variant is out of scope by rule.                                                                        |
| `not-run`  | The variant was planned and never started, for example after the batch budget ran out.                      |

The report shows one more outcome, `observed`. It is a `failed` row of a case that a matrix
rule marks `observation: true`, such as the logged-out first run. The report lists observed rows
with their turn verdicts in their own section, outside the pass and fail counts, and they never
fail a command.

### The funnel

Every executed row records the five steps of a first task, in order. A step that the row never
reached is recorded as not reached, and the report leaves it out of that step's denominator.

| Step                 | Field            | The row passes the step when                                                                                                                                       |
| -------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Clean setup          | `setup`          | The SDK, the CLI, or the host's Composio setup worked, and the model got its first turn.                                                                           |
| First discovery      | `discovery`      | The model found Composio's tools, for example through a search. Each grader decides what counts, and a grader that does not measure the step leaves it unrecorded. |
| Correct tool         | `correctTool`    | The model called the tool that the case needs.                                                                                                                     |
| Successful execution | `execution`      | That tool call returned data.                                                                                                                                      |
| Grounded answer      | `groundedAnswer` | The final answer agrees with the data that the tools returned.                                                                                                     |

### Cost per successful task

Cost per successful task is the cost of every executed row of a case, failures included,
divided by the rows that passed. The report gives it per case and surface and per case and
model, with the shared task first. Each figure is the subject's cost plus the judge's cost. A row
that ran with no model has a known subject cost of zero. The figure is undefined when no row
passed. It is unknown while any row has no cost. A missing cost is never counted as zero.

## Controlled runs and real hosts

The suite runs a case in one of two ways. Start with a controlled run. Use a host variant only
when the question is about the agent's own setup or behavior.

|                 | Controlled run                                                                                                                                                | Host variant                                                                                                                                        |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| What runs       | The suite's own tool loop. It calls the model and gives it the Composio tools through an SDK entry point. `cli-direct` drives the Composio CLI with no model. | A real coding agent (Claude Code, Codex, Antigravity CLI, Pi, or OpenCode) with its own shell, set up the way a developer would set it up.          |
| What it answers | Can a model finish the task with the tools that Composio gives it?                                                                                            | Do the published setup, plugin or skill discovery, and CLI use work inside that agent?                                                              |
| Commands        | `eval`, or `run`                                                                                                                                              | `run --allow-host-variants`                                                                                                                         |
| Replay          | On Linux and macOS, with no keys. `cli-direct` replays need `--allow-cli-replay`, because they install the standalone CLI.                                    | On macOS only, the OS in `recording.hostPlatform`. On any other OS, a host replay is `blocked` with `replay-platform-mismatch`.                     |
| Live cost       | `plan` estimates one shared-task SDK variant at USD 0.02 to 1.65, depending on the model.                                                                     | Higher, and `plan` counts its estimate as a lower bound.                                                                                            |
| Risk            | The read-only guard checks every SDK tool call before it runs.                                                                                                | The agent holds live keys and a shell that runs as your OS user. Read [Security of host variants](docs/RUNBOOK.md#security-of-host-variants) first. |

Both ways share the cases, the graders, the rows, and the report, so a host row and an SDK row
of one case sit in the same table.

## How to reason about a failure

Read a row's status first. Only a `failed` row says something about the product. For a failed
row, find the first funnel step it missed. The progress line of `eval` and `run` names it. The
"By case" section at the top of `matrix.md` lists it for every failed variant, with where to look
next, and the JSON summary gives the same hint in each row's `next` field.

| The row says                         | What happened                                                                                                                                                                 | Where to look next                                                                                                                           |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `blocked`                            | The variant never ran, because a named precondition failed: a key, a model, a host install, an opt-in flag, or a recording. It says nothing about the product.                | The reason in [Blocked reasons](docs/RUNBOOK.md#blocked-reasons). Fix it and rerun the row.                                                  |
| `stale`                              | The bundle no longer matches the code or the config it was recorded from.                                                                                                     | [Refresh the bundle](docs/RUNBOOK.md#refresh-a-bundle), or `regrade` after a grader-only change.                                             |
| `not-run`                            | The batch ran out of budget or time, or the suite itself failed on the variant.                                                                                               | Rerun the row. A runner failure is a defect in the suite, not a result.                                                                      |
| `failed` at `setup`                  | The developer never got a working start. The SDK, the session, the CLI, or a host's published Composio setup failed. On a host, the first failed operation is `setup:<step>`. | Composio's install path, or the host's plugin or skill setup.                                                                                |
| `failed` at `discovery`              | The model never found Composio's tools, for example because no search ran.                                                                                                    | Tool search, and what the session tells the model.                                                                                           |
| `failed` at `correctTool`            | The model never called the tool that the case needs.                                                                                                                          | Search ranking, tool descriptions, and the session's toolkits. Compare the diagnostic cases that name the app.                               |
| `failed` at `execution`              | The model called the right tool, and the call failed or was refused.                                                                                                          | The tool, its arguments, or auth. On a host, run [`cli-direct`](#check-the-composio-cli-directly) to tell a CLI defect from a model failure. |
| `failed` at `groundedAnswer`         | The tools worked, but the answer is wrong or is not backed by what they returned.                                                                                             | The model or the prompt. Read the failed check's evidence and the trace.                                                                     |
| `failed`, with no funnel step missed | A case-specific check failed, such as the read-only guard or a required citation.                                                                                             | The check that the progress line names.                                                                                                      |
| `failed`, with no check failed       | A replay disagrees with its recording: it used the recorded turns differently, or it reached another verdict than the live run.                                               | The row's detail. Refresh the bundle if the recording is out of date.                                                                        |
| `observed`                           | An observation case failed as expected, such as the logged-out first run.                                                                                                     | Nothing fails. Read its turn verdicts in the report.                                                                                         |

A replayed row that fails on the same checks as its recorded live run reproduces a known
failure, and the batch stays green. `defects` groups failed rows that share a check and its
evidence into one bug, with the command that reproduces it. To follow a row to its trace, see
[Trace a row from the report to its evidence](docs/RUNBOOK.md#trace-a-row-from-the-report-to-its-evidence).

## Architecture overview

Read this before the planner or the host adapters. One batch moves through five stages, and
every stage hands the next one plain data.

```text
first-task.config.ts + src/cases/
        │
        ▼
  plan (src/plan.ts)            cases × surfaces × models → planned variants, some already blocked
        │
        ▼
  run (src/run/batch.ts)        bounded concurrency, budget, wall time; one row per variant
        │
        ├─ controlled path      src/run/sdk-variant.ts → src/sdk/ + drivers/ → src/core/agent-loop.ts
        │                       src/run/cli-direct-variant.ts (no model; installs the published CLI)
        │                       src/loop/fixed-lookup.ts (no model; one known tool call)
        │
        └─ real-host path       src/run/host-variant.ts → src/hosts/runner.ts (clean home, published setup)
                                src/hosts/descriptors.ts (one descriptor per host) + *-stream.ts parsers
        │
        ▼
  grade (src/graders/, src/judge/)   same graders for every surface; funnel + checks → verdict
        │
        ▼
  rows.jsonl (src/rows.ts) → report (src/report/), defects (src/run/defects.ts), regrade (src/run/regrade.ts)
```

- **The mode is a choice of endpoints, not a code path.** `sdk-variant.ts` does not know whether
  it runs live, records, or replays. Live calls the real providers and backend, record puts
  recorders in front of them, and replay (`src/run/replay.ts`) serves a bundle through AIMock and
  the backend replayer. Hosts follow the same rule through `src/run/host-recording.ts`.
- **The two paths meet at the trace.** A controlled variant produces its trace from the suite's
  own loop. A host variant parses the agent's event stream into the same trace shape, with shell
  commands as tool events. From there, grading, rows, and the report do not know which path ran.
- **Recording goes through replay before it counts.** `src/run/record.ts` promotes a recording to
  `fixtures/` only when replaying it reproduces the live verdict. Anything else stays under
  `results/<batch>/failed-evidence/`.
- **The report reads rows only.** `src/report/` renders `matrix.md` from `rows.jsonl` with no
  clock or environment, so the same rows always render the same report.

## Where the rest of the documentation is

| Read                                             | For                                                                                                                                                                                                                |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [docs/RUNBOOK.md](docs/RUNBOOK.md)               | Modes, credentials, [security of host variants](docs/RUNBOOK.md#security-of-host-variants), reading a result, replay bundles and staleness, the graders, judge calibration, blocked reasons, and the CI workflows. |
| [docs/AUTHORING.md](docs/AUTHORING.md)           | Writing cases and graders and registering host descriptors.                                                                                                                                                        |
| [`../examples/README.md`](../examples/README.md) | The published-examples inventory: does every code snippet in the docs and the READMEs still compile and run. It is a separate package.                                                                             |

## Layout

| Path                                  | Contents                                                                                                                           |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `first-task.config.ts`                | The single configuration file. See [Configuration](#configuration).                                                                |
| `src/bin.ts`                          | The command-line entry point for every command on this page.                                                                       |
| `src/core/`                           | Case and adapter contracts, the controlled loop, and single-trace recording and grading.                                           |
| `src/cases/`                          | Case definitions, the read-only guard, and the map from product findings to cases.                                                 |
| `src/graders/`                        | Evidence extraction and the checks that decide a verdict.                                                                          |
| `src/judge/`                          | Rubrics, the model judge, and the mapping from judge labels to checks.                                                             |
| `src/plan.ts`                         | The planner: matrix rules to variants, filters, and the cost estimate.                                                             |
| `src/preflight.ts`                    | Checks of staging, the tool catalog, credentials, models, SDK versions, and hosts.                                                 |
| `src/run/`                            | Batch execution, SDK, host, and CLI variants, recording, replay, regrade, findings, and defects.                                   |
| `src/sdk/`, `drivers/`                | The TypeScript and Python programs that drive each SDK entry point.                                                                |
| `src/hosts/`                          | Host descriptors, clean homes, and stream parsers for Claude Code, Codex, Antigravity CLI, and Pi.                                 |
| `src/llm/`, `src/model/`, `src/loop/` | Provider wire formats, the model catalog and prices, and the fixed-lookup control.                                                 |
| `src/backend/`, `src/fixtures/`       | The backend recorder and the replay bundle format.                                                                                 |
| `src/scan/`                           | The secret and personal-data scanner for rows, traces, reports, and bundles.                                                       |
| `src/report/`                         | The matrix renderer.                                                                                                               |
| `fixtures/`                           | Replay bundles and their index. Git ignores it. `bun run fixtures:fetch` fills it from the release that `fixtures.lock.json` pins. |
| `test/`                               | Keyless tests, and live tests named `*.live.test.ts` that skip without keys.                                                       |
| `docs/`                               | The [runbook](docs/RUNBOOK.md) and the [authoring guide](docs/AUTHORING.md).                                                       |
| `results/`                            | Batch output. Git ignores it.                                                                                                      |
| `composio-first-task-<uid>/`          | Private caches for installed SDK releases, host CLIs, and CLI releases under the OS temporary directory.                           |

## Configuration

`first-task.config.ts` is the only place that names the backend, models, prices, SDK versions,
host versions, budgets, and matrix rules. The workflows and the code read these values from
the config. Don't repeat them anywhere else.

| To change                                                             | Edit                                                            |
| --------------------------------------------------------------------- | --------------------------------------------------------------- |
| The backend the suite targets                                         | `environment`                                                   |
| A model, its catalog ID, or its price                                 | `models`. Each price records its `source` and `checkedOn` date. |
| A provider's key name or wire format                                  | `providers`                                                     |
| The model that judges answers                                         | `judge`                                                         |
| An SDK release under test                                             | `sdkEntryPoints`                                                |
| A host CLI version or its conditions                                  | `hosts`                                                         |
| A host installation method, invocation, permissions, or output parser | `src/hosts/descriptors.ts`                                      |
| The Composio CLI release hosts install                                | `cli.releaseTag`                                                |
| Spending and time limits                                              | `budget`                                                        |
| Which cases run on which surfaces and models                          | `matrix`                                                        |
| How long a replay bundle stays valid                                  | `recording.maxAgeDays`                                          |

The product configuration types are in `src/config-schema.ts`. See the [host descriptor guide](docs/AUTHORING.md#add-or-update-a-host-descriptor) for host protocol fields.

Two limits in `budget` bound what a run can spend. `maxBatchCost` applies to one `run`
command. Once the batch has spent that much, no further variant starts, and the remaining variants
become `not-run` rows with the reason `budget-exhausted`. Variants that use no model run first,
and the batch budget never holds them back. `maxVariantCost` and `variantWallTimeSeconds` bound a
single variant. `batchWallTimeSeconds` bounds the whole batch: when it passes, no further variant
starts, the variants still running finish or hit their own variant limit, and the rest become
`not-run` rows with the reason `batch-cut-short`. A `SIGTERM` cuts a batch short the same way
and still prints its summary. `run --max-cost <amount>` lowers the batch limit for one run. No
flag raises it.
Check the estimate with `plan` before you raise the limits in the config. `plan` also refuses an
estimate it cannot trust: it exits 1 when a cycle of the matrix would cost more than
`budget.maxCycleCost`, and when a price in `models` is older than `prices.maxAgeDays`.

A changed model ID, SDK version, CLI version, or host version makes the affected replay bundles
stale. Record them again in the same pull request. See
[Replay bundles](docs/RUNBOOK.md#replay-bundles).

## Commands

Every command prints its result to stdout and its progress to stderr.

| Command       | What it does                                                                                                                                | Exits 1 when                                                                             |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `eval`        | Evaluates selected cases and models using an SDK through the controlled loop. Defaults to TypeScript replay.                                | A requested run does not pass.                                                           |
| `preflight`   | Checks staging, the catalog, credentials, models, SDK versions, and the CLI release. Checks hosts on opt-in. Writes `preflight.json`.       | Any check failed.                                                                        |
| `plan`        | Lists the variants a run would execute and estimates their cost. Needs no keys.                                                             | The filters match no variant, the estimate breaks the cycle budget, or a price is stale. |
| `run`         | Runs the planned variants and writes one row per variant.                                                                                   | The batch is not green. See [When a run exits 1](#when-a-run-exits-1).                   |
| `refresh`     | Records and verifies one product row, then replaces its bundle. Accepts `--dry-run`.                                                        | The bundle was not promoted.                                                             |
| `report`      | Renders `matrix.md` from a batch's rows, or one `matrix.md` from several batches with `--merge`.                                            | A row is `failed` or `stale`.                                                            |
| `regrade`     | Grades a batch's stored traces again with the current graders, offline. See [After a grader change](docs/RUNBOOK.md#after-a-grader-change). | A row needs a live rerun.                                                                |
| `findings`    | Decides each product finding from the checks that measure it.                                                                               | A finding reproduced.                                                                    |
| `defects`     | Groups failed rows into reproducible bugs, each with a rerun command, a likely owner, and what verifies a fix.                              | Any defect is listed.                                                                    |
| `cli-direct`  | Runs the Composio CLI directly, with no model, as the control for host failures.                                                            | An operation failed, or the CLI's help lacks a flag that an operation uses.              |
| `cache prune` | Removes the example cache entries nothing has used for a while, and prints what it freed.                                                   | Nothing: an entry it cannot remove is reported and left out of the count.                |

Add `--help` to any command to see its flags.

```bash
bun run src/bin.ts run --help
```

The published-examples commands are not here. `check`, `update`, and `run` for the published
snippets live in [`ts/e2e-tests/examples`](../examples/README.md), which holds their lock,
reports, tests, and cache. `cache prune` stays here because it only reclaims a directory.

### Plan a run and see its cost

`plan` needs no keys and spends nothing. Run it before every paid run.

```bash
bun run src/bin.ts plan
bun run src/bin.ts plan --surface sdk --model haiku-5.5
bun run src/bin.ts plan --case migration-decision --json
```

The output lists the planned variants, the variants the config already blocks, and the expected cost
per provider against `budget.maxBatchCost`. The estimate is a set of assumptions about tokens
per variant, not a measurement. It also lists the planned variants by surface, with a status, the row
ID, and the cost of each.

`plan` and `run` share these filters. Each takes comma-separated values.

| Flag                    | Selects                                                                          |
| ----------------------- | -------------------------------------------------------------------------------- |
| `--case`                | Case IDs.                                                                        |
| `--model`               | Model labels from the config.                                                    |
| `--surface`             | A kind (`sdk`, `host`, `cli-direct`), or a key such as `sdk-typescript`.         |
| `--entry-point`         | SDK entry points. Used without `--host`, it drops host variants.                 |
| `--host`, `--condition` | Hosts and host conditions. Used without `--entry-point`, they drop SDK variants. |
| `--trial`               | Trial numbers.                                                                   |
| `--row`                 | Exactly one row ID.                                                              |
| `--trials`              | The number of trials per variant. The default is `budget.trials`.                |

### Run variants

`run` defaults to replay mode, which needs no keys.

```bash
bun run src/bin.ts run
```

A row ID names one variant and one trial: `<case>__<environment>__<surface>__<model>__t<trial>`.
To rerun one row, pass its ID.

```bash
bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__gpt-6.2-sol__t1 --mode replay
```

The command prints a JSON summary and writes the batch under `results/<batch>/`.

```json
{
  "counts": {
    "planned": 1,
    "executed": 1,
    "passed": 1,
    "failed": 0,
    "observed": 0,
    "excluded": 0,
    "blocked": 0,
    "stale": 0,
    "notRun": 0
  },
  "problems": [],
  "rows": [
    {
      "rowId": "migration-decision__staging__sdk-typescript__gpt-6.2-sol__t1",
      "status": "passed",
      "traceRef": "traces/migration-decision__staging__sdk-typescript__gpt-6.2-sol__t1.json"
    }
  ]
}
```

This is an excerpt. The full summary also holds the batch ID, the mode, the paths of the rows
file and the report, the amount spent, and each row's turns, time, and cost. `problems` lists
every reason the batch is not green.

Pass `--allow-host-variants` to opt into real host execution in any mode. Selected hosts show
`host-variants-not-enabled` by default. See [Run a coding-agent host](docs/RUNBOOK.md#run-a-coding-agent-host).

#### Replay recorded bundles

`run --mode replay` is the mode every pull-request check uses, and it is the default. It reads
only the bundles `fixtures/index.json` lists, serves the recorded traffic on the loopback
interface, and needs no keys. The default installs the pinned SDK releases. Pass
`--allow-cli-replay` to install the standalone Composio CLI for control rows, and
`--allow-host-variants` to replay with real host agents on the recording OS.

```bash
bun run src/bin.ts run --mode replay
bun run src/bin.ts run --mode replay --surface sdk
```

A replay must account for every recorded exchange and reproduce the verdict. A bundle that
no longer matches the code or the config is `stale`, and a replay that disagrees with the
recorded verdict is `failed`. See [Replay bundles](docs/RUNBOOK.md#replay-bundles).

#### When a run exits 1

`run` exits 1 when `problems` is not empty or the report was not written. A batch has a
problem in these cases.

- A row is `failed`, `stale`, or `not-run`. An observed row does not count. In replay mode, a
  `failed` row does not count when its bundle records a failed live verdict and the replay
  failed on the same checks.
- No row was executed. A batch in which every row is blocked proves nothing.
- An indexed replay row is blocked unexpectedly. Host and CLI opt-out and host recording-OS
  mismatch are expected blocks.
- A full-matrix replay is missing a required recording.

Live and record runs need [staging credentials](docs/RUNBOOK.md#credentials). Select the fixed
lookup with `eval` when you only want the model-free diagnostic.

In live and record mode, `run` first runs a preflight scoped to the planned variants and writes
it to `results/<batch>/preflight.json`. A failed check blocks only the variants it affects. Pass
`--batch <name>` to choose the directory name under `results/`.

### Check the environment

`preflight` reports what is true of staging, the catalog, your credentials, the configured
models, and the hosts. It makes one small model call per configured model that has a key.

```bash
keyshroud run --only COMPOSIO_API_KEY,ANTHROPIC_API_KEY -- bun run src/bin.ts preflight
```

A missing key is a failed check, so `preflight` exits 1 unless every configured credential
is present. Host checks are skipped by default. Pass `--allow-host-variants` to install and
examine the host CLIs. Existing scripts can still pass `--skip-hosts` to skip them explicitly.

### Render a report again

```bash
bun run src/bin.ts report --batch <batch>
bun run src/bin.ts findings --batch <batch>
```

`report` accepts a directory name under `results/` or a path. `findings` and `defects` accept
one or more names under `results/`, separated by commas. Without `--batch`, they read every
batch under `results/`. A replayed row speaks for a variant only when the variant has no live row, so
a later replay cannot hide what a live run showed.

To report on several batches as one, pass them to `--merge`. The merged report uses the latest
row of each row ID and links each trace in the batch that holds it. Example batches from
`examples run` can be merged too.

```bash
bun run src/bin.ts report --merge <batch>,<batch> --out results/<name>
```

Without `--out`, the report goes to `results/merged/matrix.md`. Keep the output directory
under `results/`, so that the trace links stay relative to the package. The live workflow builds
its report this way.

`findings` also runs the grader mutation tests, because they decide the finding about weak
graders. Pass `--skip-mutation-tests` to leave that finding unverified.

### List the defects

`defects` turns failed rows into a list of bugs to fix, most urgent first. Rows that failed on
the same check with the same decisive evidence form one defect. Each defect names the cases and
rows it affects, the cheapest command that reproduces it, what one attempt costs, a likely
owner, and what must be observed before a fix counts as verified. The owners are team-level
guesses. Observed rows, blocked rows, and passes are not defects.

```bash
bun run src/bin.ts defects --batch <batch>
```

`matrix.md` carries the same list in its "Defects" section.

### Regrade a batch

`regrade` grades a batch's stored traces again with the current graders. It needs no keys,
calls no model, and spends nothing. Use it after a grader-only change, so that the bundles it
touches do not need a new recording.

```bash
bun run src/bin.ts regrade --batch <batch>
bun run src/bin.ts report --batch <batch>
bun run src/bin.ts run --mode replay
```

It rewrites the rows, the affected traces, and the verdict of each bundle it can grade again,
and it exits 1 when a row needs a live rerun. See
[After a grader change](docs/RUNBOOK.md#after-a-grader-change) for what it changes, its journal,
and the cases it refuses.

### Check the Composio CLI directly

`cli-direct` installs the CLI release from the config into a clean home and runs a fixed set
of operations with no model. Use it to tell a CLI defect from a host or model failure.

```bash
bun run src/bin.ts cli-direct
```

Without `COMPOSIO_USER_API_KEY`, the command installs the CLI, checks that its help lists the
flags the operations use, and reports every operation that needs a login as `not-attempted`.

### Prune the cache

The published-examples package gives every example its own workspace under
`<tmpdir>/composio-first-task-<uid>/examples`. `FIRST_TASK_EXAMPLES_CACHE` overrides that path.
Use a private directory owned by your user when overriding it. `cache prune` removes entries
that no run has used for a while.

```bash
bun run src/bin.ts cache prune --dry-run
bun run src/bin.ts cache prune --older-than-days 14
```

It prints a JSON summary: the cache root, the age it used, how many entries it examined and
removed, the bytes it freed, and the names it removed. `--dry-run` reports what would go
without removing anything. The default age is 14 days.
