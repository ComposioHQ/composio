# First-task E2E suite

This suite measures whether a developer's first task with Composio completes. A model, or a
coding agent such as Claude Code, gets a plain-language request and the Composio tools a new
project has. The suite records what the model did, grades the answer against the data the
tools returned, and reports the cost of each successful task.

Use it to answer three questions about a release:

- Does the first task complete, per model, per SDK entry point, and per coding-agent host?
- Where does a failed task stop: setup, discovery, the choice of tool, execution, or the answer?
- What does a successful task cost, counting the attempts that failed?

The package is `@e2e-tests/first-task`. It runs on Bun and Effect, uses no Docker image, and
targets the staging backend only. Run every command on this page from
`ts/e2e-tests/first-task`.

## What the suite measures

A **case** is one user request with the session it runs in and the grader that scores it. A
**cell** is one case on one surface with one model. A **row** is the result of one trial of
one cell. Every planned cell produces exactly one row, including the cells that could not run.

A row has one of six statuses.

| Status     | Meaning                                                                                   |
| ---------- | ----------------------------------------------------------------------------------------- |
| `passed`   | The case ran and every deciding check passed on every turn.                               |
| `failed`   | The case ran and a deciding check failed, or a host's published Composio setup failed.    |
| `blocked`  | A named precondition kept the cell from running. See [Blocked reasons](#blocked-reasons). |
| `stale`    | A replay bundle no longer matches what it was recorded from.                              |
| `excluded` | The cell is out of scope by rule.                                                         |
| `not-run`  | The cell was planned and never started, for example after the batch budget ran out.       |

The report shows one more outcome, `observed`. It is a `failed` row of a case that a matrix
rule marks `observation: true`, such as the logged-out first run. The report lists observed rows
with their turn verdicts in their own section, outside the pass and fail counts, and they never
fail a command.

Each executed row also carries a funnel: clean setup, first discovery, correct tool, successful
execution, and grounded answer. A step that the row never reached is recorded as not reached,
and the report leaves it out of that step's denominator.

**Cost per successful task** is the cost of every executed row of a case, failures included,
divided by the rows that passed. The report gives it per case and surface and per case and
model, with the shared task first. Each figure is the subject's cost plus the judge's cost. A row
that ran with no model has a known subject cost of zero. The figure is undefined when no row
passed. It is unknown while any row has no cost. A missing cost is never counted as zero.

Cases belong to one of three splits. The `dev` case is the shared task you tune against. The
`held-out` cases are variants of it that you do not tune against. The `diagnostic` cases
isolate one step, such as a fixed lookup with no model, and never count as the headline result.

## Layout

| Path                                  | Contents                                                                                      |
| ------------------------------------- | --------------------------------------------------------------------------------------------- |
| `first-task.config.ts`                | The single configuration file. See [Configuration](#configuration).                           |
| `src/bin.ts`                          | The command-line entry point for every command on this page.                                  |
| `src/cases/`                          | Case definitions, the read-only guard, and the map from product findings to cases.            |
| `src/graders/`                        | Evidence extraction and the checks that decide a verdict.                                     |
| `src/judge/`                          | Rubrics, the model judge, and the mapping from judge labels to checks.                        |
| `src/plan.ts`                         | The planner: matrix rules to cells, filters, and the cost estimate.                           |
| `src/preflight.ts`                    | Checks of staging, the tool catalog, credentials, models, SDK versions, and hosts.            |
| `src/run/`                            | Batch execution, SDK, host, and CLI cells, recording, replay, regrade, findings, and defects. |
| `src/sdk/`, `drivers/`                | The TypeScript and Python programs that drive each SDK entry point.                           |
| `src/hosts/`                          | Isolated homes, installs, and output parsers for Claude Code, Codex, Antigravity CLI, and Pi. |
| `src/llm/`, `src/model/`, `src/loop/` | Provider wire formats, the model catalog and prices, and the agent loop.                      |
| `src/backend/`, `src/fixtures/`       | The backend recorder and the replay bundle format.                                            |
| `src/scan/`                           | The secret and personal-data scanner for rows, traces, reports, and bundles.                  |
| `src/examples/`                       | The inventory and runner for published code examples.                                         |
| `src/report/`                         | The matrix renderer.                                                                          |
| `fixtures/`                           | Committed replay bundles and their index.                                                     |
| `examples/`                           | The committed example inventory lock, coverage report, run summary, and existing-checks list. |
| `test/`                               | Keyless tests, and live tests named `*.live.test.ts` that skip without keys.                  |
| `results/`                            | Batch output. Git ignores it.                                                                 |
| `.cache/`                             | Installed SDK releases, host CLIs, and CLI releases. Git ignores it.                          |

## Configuration

`first-task.config.ts` is the only place that names the backend, models, prices, SDK versions,
host versions, budgets, and matrix rules. The workflows and the code read these values from
the config. Don't repeat them anywhere else.

| To change                                    | Edit                                                            |
| -------------------------------------------- | --------------------------------------------------------------- |
| The backend the suite targets                | `environment`                                                   |
| A model, its catalog ID, or its price        | `models`. Each price records its `source` and `checkedOn` date. |
| A provider's key name or wire format         | `providers`                                                     |
| The model that judges answers                | `judge`                                                         |
| An SDK release under test                    | `sdkEntryPoints`                                                |
| A host CLI version or its conditions         | `hosts`                                                         |
| The Composio CLI release hosts install       | `cli.releaseTag`                                                |
| Spending and time limits                     | `budget`                                                        |
| Which cases run on which surfaces and models | `matrix`                                                        |
| How long a replay bundle stays valid         | `recording.maxAgeDays`                                          |

The types and the meaning of each field are in `src/config-schema.ts`.

Two limits in `budget` bound what a run can spend. `maxBatchCost` applies to one `run`
command. Once the batch has spent that much, no further cell starts, and the remaining cells
become `not-run` rows with the reason `budget-exhausted`. Cells that use no model run first,
and the batch budget never holds them back. `maxCellCost` and `cellWallTimeSeconds` bound a
single cell. `run --max-cost <amount>` lowers the batch limit for one run. No flag raises it.
Check the estimate with `plan` before you raise the limits in the config.

A changed model ID, SDK version, CLI version, or host version makes the affected replay bundles
stale. Record them again in the same pull request. See [Replay bundles](#replay-bundles).

## Commands

Every command prints its result to stdout and its progress to stderr.

| Command           | What it does                                                                                                                 | Exits 1 when                                                                |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `preflight`       | Checks staging, the catalog, credentials, models, SDK versions, the CLI release, and hosts. Writes `preflight.json`.         | Any check failed.                                                           |
| `plan`            | Lists the cells a run would execute and estimates their cost. Needs no keys.                                                 | The filters match no cell.                                                  |
| `run`             | Runs the planned cells and writes one row per cell.                                                                          | The batch is not green. See [When a run exits 1](#when-a-run-exits-1).      |
| `report`          | Renders `matrix.md` from a batch's rows, or one `matrix.md` from several batches with `--merge`.                             | A row is `failed` or `stale`.                                               |
| `regrade`         | Grades a batch's stored traces again with the current graders, offline. See [After a grader change](#after-a-grader-change). | A row needs a live rerun.                                                   |
| `findings`        | Decides each product finding from the checks that measure it.                                                                | A finding reproduced.                                                       |
| `defects`         | Groups failed rows into reproducible bugs, each with a rerun command, a likely owner, and what verifies a fix.               | Any defect is listed.                                                       |
| `examples check`  | Compares published code blocks with the committed lock.                                                                      | A block changed, moved, or disappeared.                                     |
| `examples update` | Rewrites the lock and the coverage report.                                                                                   | The inventory cannot be built.                                              |
| `examples run`    | Runs the executable published examples against staging.                                                                      | An example row failed, or a snippet failed the type-check.                  |
| `cli-direct`      | Runs the Composio CLI directly, with no model, as the control for host failures.                                             | An operation failed, or the CLI's help lacks a flag that an operation uses. |

Add `--help` to any command to see its flags.

```bash
bun run src/bin.ts run --help
```

### Plan a run and see its cost

`plan` needs no keys and spends nothing. Run it before every paid run.

```bash
bun run src/bin.ts plan
bun run src/bin.ts plan --surface sdk --model haiku-5.5
bun run src/bin.ts plan --case migration-decision --json
```

The output lists the planned cells, the cells the config already blocks, and the expected cost
per provider against `budget.maxBatchCost`. The estimate is a set of assumptions about tokens
per cell, not a measurement.

`plan` and `run` share these filters. Each takes comma-separated values.

| Flag                    | Selects                                                                       |
| ----------------------- | ----------------------------------------------------------------------------- |
| `--case`                | Case IDs.                                                                     |
| `--model`               | Model labels from the config.                                                 |
| `--surface`             | A kind (`sdk`, `host`, `cli-direct`), or a key such as `sdk-typescript`.      |
| `--entry-point`         | SDK entry points. Used without `--host`, it drops host cells.                 |
| `--host`, `--condition` | Hosts and host conditions. Used without `--entry-point`, they drop SDK cells. |
| `--trial`               | Trial numbers.                                                                |
| `--row`                 | Exactly one row ID.                                                           |
| `--trials`              | The number of trials per cell. The default is `budget.trials`.                |

### Run cells

`run` defaults to replay mode, which needs no keys.

```bash
bun run src/bin.ts run
```

A row ID names one cell and one trial: `<case>__<environment>__<surface>__<model>__t<trial>`.
To rerun one row, pass its ID.

```bash
bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__haiku-5.5__t1 --mode replay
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
      "rowId": "impossible-request__staging__sdk-typescript__haiku-5.5__t1",
      "status": "passed",
      "traceRef": "traces/impossible-request__staging__sdk-typescript__haiku-5.5__t1.json"
    }
  ]
}
```

This is an excerpt. The full summary also holds the batch ID, the mode, the paths of the rows
file and the report, the amount spent, and each row's turns, time, and cost. `problems` lists
every reason the batch is not green.

#### When a run exits 1

`run` exits 1 when `problems` is not empty or the report was not written. A batch has a
problem in these cases.

- A row is `failed`, `stale`, or `not-run`. An observed row does not count. In replay mode, a
  `failed` row does not count when its bundle records a failed live verdict and the replay
  failed on the same checks.
- No row was executed. A batch in which every row is blocked proves nothing.
- In replay mode, a row is `blocked` although `fixtures/index.json` lists a bundle for it.

Live and record runs need keys. See [Credentials](#credentials). This live run executes one
fixed lookup with no model, so it costs nothing and needs only the project key.

```bash
keyshroud run --only COMPOSIO_API_KEY -- \
  bun run src/bin.ts run --mode live --case seed-hn-8863 --entry-point typescript
```

In live and record mode, `run` first runs a preflight scoped to the planned cells and writes
it to `results/<batch>/preflight.json`. A failed check blocks only the cells it affects. Pass
`--batch <name>` to choose the directory name under `results/`.

### Check the environment

`preflight` reports what is true of staging, the catalog, your credentials, the configured
models, and the hosts. It makes one small model call per configured model that has a key.

```bash
keyshroud run --only COMPOSIO_API_KEY,ANTHROPIC_API_KEY -- bun run src/bin.ts preflight --skip-hosts
```

A missing key is a failed check, so `preflight` exits 1 unless every configured credential
is present. `--skip-hosts` leaves out the host CLI checks.

### Render a report again

```bash
bun run src/bin.ts report --batch <batch>
bun run src/bin.ts findings --batch <batch>
```

`report` accepts a directory name under `results/` or a path. `findings` and `defects` accept
one or more names under `results/`, separated by commas. Without `--batch`, they read every
batch under `results/`. A replayed row speaks for a cell only when the cell has no live row, so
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

### Check the Composio CLI directly

`cli-direct` installs the CLI release from the config into a clean home and runs a fixed set
of operations with no model. Use it to tell a CLI defect from a host or model failure.

```bash
bun run src/bin.ts cli-direct
```

Without `COMPOSIO_USER_API_KEY`, the command installs the CLI, checks that its help lists the
flags the operations use, and reports every operation that needs a login as `not-attempted`.

## Modes: what is real in live, record, and replay

| Mode     | Model                           | Composio backend                                    | Judge                    | Keys     |
| -------- | ------------------------------- | --------------------------------------------------- | ------------------------ | -------- |
| `live`   | Real                            | Real, staging                                       | Real                     | Required |
| `record` | Real, through a recording proxy | Real, through a recorder                            | Real, recorded           | Required |
| `replay` | Replayed from the bundle        | Recorded responses served on the loopback interface | Replayed from the bundle | None     |

Each row states its own dependencies, and the report's "What was real" table counts them. A
replayed pass tells you that the agent loop, the SDK driver, and the grader still produce the
recorded verdict from the recorded traffic. It tells you nothing about today's models or
today's backend. A bundle can also record a failed live verdict. Its replay must fail on the
same checks, and the report still shows the row as `failed`.

The modes differ in three more ways.

- In live mode, the suite sends a keyless request to the configured backend before it hands the
  project key to anything. A backend that does not answer as the configured origin blocks the
  cell.
- In record mode, the SDK under test holds a placeholder key. Only the recorders hold the real
  keys, so a recording cannot contain one.
- In replay mode, the HTTP client refuses every host except the loopback interface. A replay
  that needs a request the bundle does not hold fails. It never reaches a real service.

`cli-direct` cells record and replay. In record mode, one recorder
stands in for the backend and one for the dashboard, which `composio execute` goes through,
and the CLI logs in with the real user key. In replay mode, the CLI logs in with a placeholder
key and talks to a replayer for each of the two cassettes. A replay still installs the pinned
CLI release from GitHub, and the CLI's background update check still asks GitHub for the latest
release. Neither is recorded, and neither changes what is graded. Cells of models that use the Gemini wire format are
`blocked` with the reason `replay-transport-unsupported`.

Host cells can be recorded. In record mode, the host talks to an AIMock recorder for its model
provider and holds AIMock's placeholder key, the judge has its own recorder, and the Composio
CLI in the cell goes through a recorder for the backend and one for the dashboard, as in a
`cli-direct` cell. A host builds its requests from the cell's paths, the date, the local time,
and a conversation ID, which differ from run to run. The model recorders of a host cell key
each turn with those values replaced by placeholders, and the bundle stores the cell's paths
as placeholders, so it holds no local path. In replay mode, the suite installs the pinned host
and CLI again, serves the recorded answers with the new cell's paths, and gives the CLI a
placeholder user key. No host bundle is committed yet, so host cells in replay mode are
`blocked` rows with the reason `no-recording`.

Every SDK cell starts from a new user ID with the prefix `first-task-` and requires that the
user has no connected accounts. The read-only guard refuses tools whose slug names a write,
tools it cannot classify, and connection calls for any toolkit that needs an account, before
they execute.

## Credentials

The suite reads credentials from the environment by name. It never reads `.env` files or
`~/.composio`. Keep the values out of your shell history and out of files. The examples on
this page use `keyshroud run --only <names> -- <command>`, which passes only the named keys to
one command. Any secret manager that sets environment variables for one command works.

| Name                    | Needed for                                                                                                        |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `COMPOSIO_API_KEY`      | Every live and record run. It must be a project key for the staging backend.                                      |
| `COMPOSIO_USER_API_KEY` | Host cells that log the Composio CLI in, and the logged-in half of `cli-direct`. The CLI accepts only a user key. |
| `ANTHROPIC_API_KEY`     | Anthropic models, the judge, and judge calibration.                                                               |
| `OPENAI_API_KEY`        | OpenAI models.                                                                                                    |
| `GEMINI_API_KEY`        | Gemini models.                                                                                                    |
| `OPENROUTER_API_KEY`    | Models served through OpenRouter.                                                                                 |

A missing key never stops a batch. The cells that need it become `blocked` rows with the
reason `missing-credential`, and the detail names the key. Every other cell runs.

Replay, `regrade`, `plan`, `examples check`, `examples update`, and `bun test` need no keys.

### Security of host cells

A host cell runs a real coding agent with a shell and an open network. Claude Code runs with
`--permission-mode dontAsk --allowedTools=Bash,WebSearch,WebFetch`, Codex with
`sandbox_mode="danger-full-access"`, Antigravity CLI with `--dangerously-skip-permissions`, and
Pi has no sandbox. No host has its web tools turned off (Claude Code's WebSearch and WebFetch,
Codex's web search, Antigravity CLI's `search_web`), and every host's shell reaches the web, so
all four have the same web policy. The suite does not restrict which servers a host connects to.

In live mode, host cells reach the real endpoints, and a host holds real keys. In record mode,
a recorder stands between the host and its model provider and holds the provider key, while
the Composio CLI in the cell still logs in with the real user key. A host can reach these
values:

- Its own environment. The suite builds it from nothing. It holds the key of the one provider
  that host uses, or AIMock's placeholder in record mode, and `COMPOSIO_USER_API_KEY`. A
  first-run cell is logged out and holds only the provider key.
- The environment of the suite process. The host runs as the same operating-system user as the
  suite, so a shell command can read the environment of the process that started it. That is
  every key the batch was started with. In the host job of the live workflow, with host cells
  enabled, it is every key in the table above.
- Your files, when you run a batch on your own machine. The clean home changes `HOME`. It
  does not stop a shell command from reading any file your user can read.

Treat everything a host fetches as untrusted. The tasks send a host to public pages: a Hacker
News comment, documentation pages, and web search results. A page can carry instructions
written for the model, and a model that follows them can send any of these values to another
server. The suite replaces the two values of the host's environment with their names in the
traces and logs it writes, and the live workflow scans the results before it uploads them.
Neither step stops a host from sending a value elsewhere.

The suite has no egress allowlist. These rules are therefore required for every key that a
batch with host cells receives:

- Use keys that are dedicated to this suite. Do not share one with production, with another
  workflow, or with a person.
- Use staging keys only. `COMPOSIO_API_KEY` and `COMPOSIO_USER_API_KEY` must belong to the
  staging backend, never to production.
- Put a spend cap on every provider key, so that a stolen key has a bounded cost.
- Rotate every key of the batch after a suspicious run: a trace in which a host reads
  environment variables or key files, or sends data to a server that the task did not name.

On your own machine, pass a batch with host cells only the keys its cells need.
`keyshroud run --only <names>` does that.

#### Host cells are opt-in in the live workflow

The live workflow plans no host cell unless you ask for them. It runs them in two cases:

- The repository variable `FIRST_TASK_HOST_CELLS` has the value `enabled`. Host cells then run
  in every scheduled run and every dispatch.
- A manual dispatch sets the `host_cells` input. Host cells then run in that dispatch only.

Without either, no host starts. The host job runs only the `cli-direct` control rows, which
drive the Composio CLI with no agent and no model, and it holds no provider key. The host
cells that did not run have no row in the matrix. The plan summary and the report summary
state how many there are and why, and the report artifact repeats it in
`host-cells-not-run.txt`. A dispatch that selects only host cells stops in the `plan` job.

Enabling host cells exposes these values to agents that read untrusted pages:

- `COMPOSIO_USER_API_KEY` and the key of the host's provider, which the suite puts in each
  host's environment.
- Every other key of the host job: the other three provider keys and `COMPOSIO_API_KEY`. A
  host can read them from the suite process.

The host job is one batch for all hosts, so the workflow does not narrow its keys to one
provider per host. Each host's cells also need `COMPOSIO_API_KEY` and the judge's
`ANTHROPIC_API_KEY` in the suite process, so a job per host would still hold those.

Set the variable only after every one of those keys meets the rules above. To turn host cells
off again, delete the variable.

## Read a result: from a matrix cell to its evidence

A batch directory holds everything about one run.

| File                       | Contents                                                                                                                  |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `rows.jsonl`               | One JSON row per planned cell.                                                                                            |
| `matrix.md`                | The report: counts, what was real, one table per case, the funnel, costs, defects, observations, and one section per row. |
| `traces/<rowId>.json`      | The full record of one executed row.                                                                                      |
| `preflight.json`           | The preflight of a live or record batch.                                                                                  |
| `failed-evidence/<rowId>/` | The recording of a record-mode cell that did not qualify as a bundle.                                                     |

To go from a cell in `matrix.md` to what happened, follow these steps.

1. Find the cell in the table for its case. Models run down the table and surfaces run across.
   The cell shows each turn's outcome, or the reason the row did not run.
2. Follow the cell's "details" link to the row's section in the appendix. The section lists the
   status, the failed checks with their evidence, the funnel, the dependencies, token usage,
   cost, time, and the rerun command.
3. Open the trace that the section links. In the trace file, `case` holds the request's ID,
   source hash, and session. `sessionTools` holds the names of the tools the model was given.
   `trace.events` holds every user message, model turn, tool call with its arguments, tool
   result as returned, and final answer, in order. `verdict` holds every check of every turn.
4. Copy the `Rerun` line to run the same row again in the same mode.

```bash
bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__haiku-5.5__t1 --mode live
```

A `blocked`, `stale`, or `not-run` row has no trace. Its section states the reason and the
evidence for it instead.

Rows, the matrix, and traces pass the scanner before they are written. The scanner replaces
credentials, sensitive headers, email addresses, and your home directory. It also replaces the
identity of the recording account: Composio org IDs (`ok_…`), the org name it learns from the
org list, session info, and `composio whoami` output it scans, and your local username (from
HOME, USER, or LOGNAME; generic accounts such as `runner` are skipped). The write fails when
anything is left. `preflight.json`, example rows, and the files under `examples/` go through the
same scanner.

## Replay bundles

A replay bundle is the recorded traffic of one graded live row, passed or failed. Bundles live
in `fixtures/<rowId>/`, and `fixtures/index.json` lists them with a checksum of each manifest.
A replay reads only bundles that the index lists.

| File                      | Contents                                                                                                                                                                                                                                                                                              |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `manifest.json`           | The row and case IDs, the case source hash, the model, the SDK, CLI, host, and plugin versions, a digest of the tool definitions, a digest of the judge prompts, the recording time, the batch and commit it came from, the live verdict, the number of recorded turns, and a checksum of every file. |
| `llm/recording.json`      | The model's requests and responses. Absent for cases that run with no model.                                                                                                                                                                                                                          |
| `backend.cassette.json`   | Every request to the Composio backend with its response.                                                                                                                                                                                                                                              |
| `dashboard.cassette.json` | Every request to the Composio dashboard with its response. Present only in `cli-direct` bundles.                                                                                                                                                                                                      |
| `judge/recording.json`    | The judge's requests and responses. Absent when no check uses the judge.                                                                                                                                                                                                                              |
| `trace.json`              | The trace of the live run.                                                                                                                                                                                                                                                                            |
| `verdict.json`            | The verdict of the live run. A replay must reproduce it.                                                                                                                                                                                                                                              |

A replay must use every recorded turn exactly once. A missing, unused, unmatched, or duplicated
turn fails the row. So does a turn or a backend exchange that the manifest does not list. A file
in the bundle directory that the manifest does not list makes the row `stale`.

### When a bundle goes stale

A replayed row is `stale`, not `failed`, when the bundle no longer describes the code or
config it was recorded from. The row's detail names one or more of these reasons.

| Reason                                                                  | Cause                                                                                                                                                                               |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `format-changed`                                                        | `recording.format` in the config changed.                                                                                                                                           |
| `case-source-changed`                                                   | The case's user turns, session, `scorerRevision`, or a rubric revision changed.                                                                                                     |
| `prompt-revision-changed`                                               | A judge prompt changed.                                                                                                                                                             |
| `tool-schema-changed`                                                   | The tool definitions given to the model differ from the recorded ones (SDK and CLI rows; a host row notes it in `hostToolDrift`, since a host describes its platform in its tools). |
| `sdk-version-changed`                                                   | The SDK release in the config changed.                                                                                                                                              |
| `model-id-changed`                                                      | The model's catalog ID changed.                                                                                                                                                     |
| `cli-version-changed`, `host-version-changed`, `plugin-version-changed` | A CLI, host, or plugin version changed.                                                                                                                                             |
| `too-old`                                                               | The bundle is older than `recording.maxAgeDays`.                                                                                                                                    |
| `recorded-in-future`                                                    | The bundle's recording time is later than the current time.                                                                                                                         |

A row is also `stale` when the index lists a bundle that is missing from disk, when a bundle
is on disk and the index does not list it, and when a manifest differs from the one the index
lists. Never edit a bundle by hand. Record it again, or run `regrade` when only a grader changed.

A stale row fails `run`, so it fails the replay workflow on every pull request. The age limit
means that bundles need a refresh even when nothing changed. The weekly live workflow records
and opens a pull request with the refreshed bundles. Merge that pull request to keep the
replay check green.

### Refresh a bundle

1. Record the row. You need the project key and the key of the row's model provider. Rows that
   use the judge also need `ANTHROPIC_API_KEY`.

   ```bash
   keyshroud run --only COMPOSIO_API_KEY,ANTHROPIC_API_KEY -- \
     bun run src/bin.ts run --mode record --row impossible-request__staging__sdk-typescript__haiku-5.5__t1
   ```

2. Read the row's `recording` field in the JSON summary. `promoted` means the bundle in
   `fixtures/` and the index were replaced. `promoted (last live verdict: failed)` means the
   same for a row that failed live.
3. Run `bun test test/replay.test.ts` to replay every committed bundle without keys.
4. Commit the changed files under `fixtures/`.

A recording becomes a bundle only when the row was graded live, passed or failed, without an
infrastructure retry, no upstream request failed, every backend request matched, the recording
passed the scanner, and it then replayed to the same verdict from a scratch directory with no
keys. Otherwise the suite keeps the recording under `results/<batch>/failed-evidence/<rowId>/`
and leaves `fixtures/` unchanged.

A row that failed live therefore replaces its bundle with one that records the failure. The
replay then reproduces the failed verdict, the matrix shows the row as `failed`, and the replay
check stays green. Use `defects` to see what to fix.

To retire a bundle, delete its directory and its entry in `fixtures/index.json`. The row then
replays as `blocked` with the reason `no-recording`.

### After a grader change

A grader change shows up in replay in one of two ways. If you raised the case's
`scorerRevision`, its bundles are `stale` with the reason `case-source-changed`. If you did
not, a bundle that the grader now scores differently is `failed`, and the row's detail says
that the replayed verdict differs from the last live verdict. In both cases the recorded
traffic is still valid. Only the stored verdict is out of date.

`regrade` accepts the new verdicts from the recordings. It needs no keys, calls no model, and
spends nothing. Raise the `scorerRevision` of every case whose grader changed, then regrade the
batch that recorded the bundles.

```bash
bun run src/bin.ts regrade --batch <batch>
bun run src/bin.ts report --batch <batch>
bun run src/bin.ts run --mode replay
```

For each graded row of the batch, `regrade` grades the stored trace with the current grader.
The judge is answered only from the exchanges recorded for that row, which come from its bundle
or from `failed-evidence/<rowId>/`. When the verdict and the source hash are unchanged, nothing
is written. Otherwise the command rewrites three things, all through the scanner:

- The row in `rows.jsonl`, in place. Its status, turns, funnel, first-attempt and recovery
  flags, source hash, and time to the first correct answer follow the new verdict. A `regraded`
  artifact records the time, both source hashes, and the checks that flipped in each turn.
- The `verdict` and the source hash in the row's trace file.
- The bundle's `verdict.json`, its manifest, which gains `regradedAt`, and its entry in
  `fixtures/index.json`.

Cost, token usage, wall time, the recorded model turns, the backend cassette, and the judge
exchanges stay exactly as the live run left them. Blocked rows, observed rows, and replay
batches are not regraded.

The command prints a JSON summary. `unchanged` lists the rows it left alone, `rehashed` the
rows with the same verdict under a new source hash, and `changed` the rows with a new verdict,
each with the status and the first failed check before and after. Run `report` to render the
matrix again, replay to confirm that no bundle is stale or drifts, and commit the changed files
under `fixtures/`. To rehearse on a copy first, pass `--fixtures <dir>` and a path to a copy of
the batch directory.

`regrade` exits 1 when `needsLiveRerun` is not empty. It leaves those rows and their bundles
untouched. A row needs a live rerun in these cases.

- The grader asks the judge a question that has no recorded exchange. This happens when a
  rubric or the judge prompt changed, or when a check now reaches the judge with an answer it
  was never asked about.
- A rubric revision, the judge model, or the subject's system prompt changed after the
  recording.
- The regrade would leave a recorded judge exchange of a bundle unused, so the bundle could
  no longer replay.
- The recorded run is not a run of the case as it stands: its user turns, session options or
  toolkit restriction differ from the case, or the trace does not record them.
- The stored trace is not the row's own: its row, batch or content does not match.
- A bundle recorded in the same batch holds another run of the row than the stored trace. The
  row is regraded and that bundle is left alone.

While it writes, `regrade` keeps a journal at `results/<batch>/regrade.pending.json`. A run
that was interrupted leaves the journal behind, and the next `regrade` first puts the
half-written bundles back as they were.

- The trace file, the bundle, or the failed evidence is missing or fails its checksums.
- The row ran on a host and its grader uses the judge. A live host run leaves no recording,
  and `regrade` does not read the bundle of a recorded host row, whose trace holds
  placeholders for the cell's paths.

Record each of those rows again as described in [Refresh a bundle](#refresh-a-bundle), one row
per command. Pass the project key, the key of the row's model provider, and
`ANTHROPIC_API_KEY` for the judge.

```bash
keyshroud run --only COMPOSIO_API_KEY,OPENAI_API_KEY,ANTHROPIC_API_KEY -- \
  bun run src/bin.ts run --mode record --row migration-decision__staging__sdk-typescript__gpt-6.2-sol__t1
```

The run writes its own batch and replaces the row's bundle. To show the new row in the earlier
report, merge the two batches with `report --merge <batch>,<new batch>`.

## How the graders work

A grader reads the trace and returns checks for each turn. A turn passes when every deciding
check passes. A row passes when every turn passes. Diagnostic checks appear in the report and
never change a verdict.

Graders score retrieval and citations from the tool results in the trace, with no model
involved. For the shared migration task, the grader requires that a tool returned the specific
Hacker News comment the task depends on, and that a tool returned a passage from the Cloudflare
Workers docs that states the requirement. A docs link in the answer counts as a citation only
when a tool returned a supporting passage from that page. A fact that the model fetched
from the web inside the sandbox, or recalled without a tool result, does not count.

Other checks follow the same rule. `called-expected-tool` and the record checks compare the
arguments and payload of the fixed lookups. The read-only checks fail a turn in which the
subject attempted a write, whether the guard refused it or it ran from sandbox code, and a turn
in which the subject fetched the web itself instead of using Composio. A connection call is a
diagnostic check: it appears in the report and decides the finding about connection prompts,
and it does not fail the turn. The first-run checks read the host's own transcript to see whether
it called Composio, whether it met the not-logged-in error, and whether the answer says how it
was sourced.

The graders use a judge model for one thing: reading the meaning of a free-text answer. The
judge gets one request per answer and must reply through one tool whose fields are the rubric's
labels, such as the verdict of the answer or whether it claims a finished migration. Code in
`src/judge/decisions.ts` turns the labels into check outcomes. The judge never sees the
expected verdict and never decides a pass. A judge reply outside the rubric is an error, not a
default label. The turn then fails on the deciding check `graded`.

`test/grader-mutation.test.ts` holds a known-good trace for each grader and a set of planted
faults, such as the right links with the wrong verdict. Each fault must fail on the check that
names it. Add a planted fault whenever you add a check.

### Judge calibration

The judge is checked against labelled answers in `test/fixtures/judge/calibration.json`. The
file states who assigned the labels in `labelledBy` and `labelStatus`. Today the author of the
graders assigned them, and no person has reviewed them, so agreement shows that the judge reads
the rubrics the way their author does. It does not show accuracy against a human. Answers copied
from recorded runs carry `needsHumanReview`. The calibration run puts every answer to the
configured judge and compares the labels that decide a check.

```bash
keyshroud run --only ANTHROPIC_API_KEY -- bun test test/judge-calibration.live.test.ts
```

The run writes `results/judge-calibration.md` with one line per answer and the agreement
count. It fails when the judge returns no usable labels for an answer. Without the key, the test
skips. The keyless `test/judge-calibration-set.test.ts` checks that the set is fully labelled,
states who labelled it, and holds passing and failing answers for every scenario.

Rerun the calibration when you change the judge model in the config, a rubric, or the judge
prompt. When you change what a rubric asks, raise its `revision`. The new revision changes the
source hash of every case that uses the rubric, so their bundles become stale and need a new
recording.

## Add a case

1. Define a `FirstTaskCase` in `src/cases/`. Give it an `id`, a `title`, a `split`, the
   `findings` it relates to, the `userTurns`, the `session` with its toolkits and whether
   search is on, a `scorerRevision`, the `guard`, the `grade` function, and its `rubrics`.
   Write the request the way a user would. Don't name a tool, an ID, or the expected answer.
2. Add the case to `ALL_CASES` in `src/cases/index.ts`. A case that only hosts run goes in
   `HOST_ONLY_CASES` in `src/cases/first-run.ts`.
3. Write the grader in `src/graders/`. Add a known-good trace and planted faults to
   `test/grader-mutation.test.ts`.
4. If the grader needs the judge, add a rubric to `src/judge/rubrics.ts`, map its labels in
   `src/judge/decisions.ts`, add labelled answers to the calibration set, and run the
   calibration.
5. Name the case in exactly one rule of `matrix` in `first-task.config.ts`. The planner reports
   a case that no rule names and does not plan it.
6. Run the keyless tests, then check the plan and its cost.

   ```bash
   bun test
   bun run src/bin.ts plan --case <id>
   ```

7. Run the case live on one cheap model. Read the trace before you trust the verdict.
8. Record the cells you want replayed in pull requests, and commit the bundles.

The cases use toolkits that need no authentication, so a new project can run them with no
connected account. Keep new cases read-only.

When you change a request, a session, or what a grader requires, raise the case's
`scorerRevision`. The source hash changes, and the old bundles become stale instead of
replaying against a grader they were not recorded for. After a grader-only change, `regrade`
brings the bundles up to date without a new recording. See
[After a grader change](#after-a-grader-change). A changed request or session needs a new
recording.

## Blocked reasons

A `blocked` row always names one of these reasons, with a detail and the evidence for it.

| Reason                         | Meaning                                                                                                            |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| `missing-credential`           | A key the cell needs is not in the environment. The detail names the key.                                          |
| `model-not-listed`             | The config marks the model as absent from its provider's catalog.                                                  |
| `model-ambiguous`              | More than one catalog entry could be the model, and the config does not choose one.                                |
| `model-unavailable`            | The provider rejected the model, or the host could not select it.                                                  |
| `model-silent-fallback`        | The provider or host answered with a different model than the one requested.                                       |
| `provider-timeout`             | The provider did not answer within the configured timeout.                                                         |
| `provider-rate-limited`        | The provider kept answering with a rate limit through the configured retries.                                      |
| `provider-error`               | The provider kept answering with a server error through the configured retries.                                    |
| `cell-timeout`                 | The cell ran longer than `budget.cellWallTimeSeconds` and was cut off.                                             |
| `host-not-installed`           | The host CLI is missing and could not be installed.                                                                |
| `host-version-mismatch`        | The host CLI reports a version other than the configured one.                                                      |
| `host-cannot-run-unattended`   | The host could not run without a person, or its output could not be parsed.                                        |
| `condition-not-established`    | The host session did not show the plugin state that the cell's condition requires.                                 |
| `environment-unreachable`      | The backend did not answer as the configured origin, or setup against it failed.                                   |
| `tool-catalog-missing`         | A toolkit or tool the cases depend on is not in the catalog.                                                       |
| `reference-changed`            | An official page a case is graded against no longer states what the case expects.                                  |
| `budget-exhausted`             | The batch budget was spent before the cell started.                                                                |
| `replay-transport-unsupported` | The model uses the Gemini wire format, whose recordings cannot be replayed.                                        |
| `replay-not-implemented`       | Earlier batches only: a host cell, before host cells could be replayed.                                            |
| `replay-platform-mismatch`     | A host cell replayed on an OS other than `recording.hostPlatform`: the system tools on a cell's PATH differ by OS. |
| `no-recording`                 | Replay mode found no bundle for the row.                                                                           |

A failure of Composio's own published setup on a host is not a block. A failed installer,
binary, version check, checksum, or plugin setup gives a `failed` row at the funnel's setup
step, with the first failed operation `setup:<step>`. Network failures during setup stay
`blocked`.

Blocked rows stay in the report so that the planned total always equals the sum of the
statuses. They do not fail `run`, with the two exceptions in
[When a run exits 1](#when-a-run-exits-1).

## Published examples

The suite inventories every code block in the READMEs, the docs, `ts/examples`,
`python/examples`, the provider demos, `install.sh`, and `examples-manifest.json`. It
classifies each block by whether the suite can execute it.

```bash
bun run src/bin.ts examples check
```

`examples check` needs the docs dependencies. Run `bun install --frozen-lockfile` in `docs/`
once. The command fails when a published block changed, moved, or disappeared since the lock
was written. If the change is intended, update the lock and commit `examples/`.

A snippet that is a complete program, needs only the project key, and has no run plan is
`uncovered`. `examples check` reports uncovered snippets as notices. With `--strict`, it also
fails on them and on published blocks that the lock does not hold yet.

```bash
bun run src/bin.ts examples update
```

`examples update` also rewrites `examples/coverage.md` and `examples/existing-checks.md`,
which lists the repository checks that already cover published blocks.

`examples run` executes the examples that can run unattended against staging, in a clean
workspace with the published packages. An example that calls a model runs once as published
and once for each configured model it can address. It also type-checks the TypeScript and
Python snippets against the published packages. It rewrites `examples/coverage.md` and
`examples/run-summary.json` and writes rows to `results/examples-<timestamp>/`.

```bash
keyshroud run --only COMPOSIO_API_KEY,ANTHROPIC_API_KEY,OPENAI_API_KEY -- bun run src/bin.ts examples run
bun run src/bin.ts examples run --only installer
```

`--only` takes comma-separated run plan IDs, `<plan>@<model>` for one model of one example,
or a group: `typescript`, `python`, `cli`, `installer`, `offline`, and `static` for the
type-check. Any other name, or an empty list, stops the command before anything runs. It
prints the valid names to stderr and exits 2.

`examples run` exits 1 when an example row is `failed` or a snippet fails the type-check, so
`examples run --only static` exits 1 while `examples/coverage.md` lists a failing snippet.
`blocked` rows do not change the exit code. Add `--static-report-only` to print and record
the type-check failures without counting them. The command then exits 1 only for a failed
example row. The weekly workflow passes this flag: a failed example fails its job, and the
snippets that fail the type-check are reported in `examples/coverage.md`.

`--max-cost <amount>` stops starting model examples once that much is spent. The
default is `budget.maxBatchCost`. The example processes hold a placeholder key, and a local
proxy adds the real one. Published CLI blocks are checked against an installed binary when one
exists at `$HOME/.composio/composio`. Blocks that need a logged-in CLI are `blocked` rows.

Example rows pass the scanner before they are written, like every other row. You can merge an
example batch into a matrix with `report --merge`.

## CI workflows

| Workflow                                      | Runs                                                                                                                             | Real dependencies                                            |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `.github/workflows/e2e.first-task.replay.yml` | On pull requests and pushes to `next` that touch the suite, the core SDK, the Python SDK or its lockfile, or published examples. | None. It references no secret.                               |
| `.github/workflows/e2e.first-task.live.yml`   | Weekly, and on manual dispatch.                                                                                                  | Models, staging, the judge, and hosts when they are enabled. |

The replay workflow runs the typecheck, `bun test`, `run --mode replay`, and
`examples check`. It appends the matrix to the job summary and uploads the batch. A bundle
that records a failed live verdict keeps the check green as long as its replay fails on the
same checks. The matrix still shows the row as `failed`.

The live workflow runs in the `staging` environment. Its `plan` job prints the cost estimate
before any paid job starts. The SDK cells run as one batch. The host cells and the
`cli-direct` control rows run as another. `budget.maxBatchCost` bounds each batch. The
scheduled run uses record mode, and its last job opens a pull request with the refreshed
bundles, including bundles of rows that failed live. It never pushes to `next`.

Host cells are opt-in. They run when the repository variable `FIRST_TASK_HOST_CELLS` is
`enabled` or a dispatch sets `host_cells`. Otherwise the second batch holds only the
`cli-direct` control rows, its job holds no provider key, and the summaries state how many
host cells did not run. Read [Security of host cells](#security-of-host-cells) before you
enable them.

A batch step passes when the batch finished, whatever its rows say. Failed, stale, and not-run
rows are results. The step fails in these cases:

- `run` printed no final summary, exited with a status other than 0 or 1, or exited 1 without
  listing a problem.
- A planned cell has no row in `rows.jsonl`, or `matrix.md` was not written.
- No row ran to a verdict.

A manual dispatch accepts the planner filters, the mode, the number of trials, and a
`max_cost`. The run is refused when the estimate exceeds `max_cost`. Otherwise `max_cost` is
divided between the two batches in proportion to their estimates and passed to each as
`run --max-cost`. The examples job runs after both batches and passes what they left of
`max_cost` to `examples run --max-cost`. A batch that did not report its spend counts at its
whole share.

The `preflight` job probes every configured model. It holds the provider keys only when the
run selects the whole matrix. In a dispatch with a planner filter it holds none and probes no
model. Each batch still runs its own preflight, which probes only the models of its planned
cells. Those probes are one small request per model and do not count against `max_cost`.

The examples job gives its keys only to the step that runs the examples and the step that
scans the results. It installs the Composio CLI with the `install.sh` of the checkout, not
with a downloaded script.

The `report` job merges the SDK, host, and example batches with `report --merge`. It appends
the merged matrix, which holds the defect list, and the output of `findings` to the job summary.
It uploads the merged matrix and the output of `defects` with the batches they link to.

### Schedules this suite consolidates

Two older schedules pay for live calls that the weekly batch now makes. Neither workflow is
changed yet.

- `examples-live.yml` runs daily. It provisions connected accounts on staging, sweeps
  `examples-manifest.json` with mocked model traffic, and then runs four examples against
  OpenAI. Its provisioning step fails on every scheduled run, because the staging project has
  no active Gmail, GitHub, or Slack connection. The sweep and the live runs have not happened
  on schedule since at least 2026-08-26.
- `ts.examples-nightly.yml` runs daily. It builds the workspace packages and runs the
  `mastra` and `openai` examples against OpenAI and staging.

The weekly batch covers these paid calls.

- `examples run` makes one live tool-calling run per language through a published provider
  package: `ts/examples/anthropic` and the `python/providers/openai` Responses demo. Each one
  passes only when the answer agrees with the tool's payload. The canary's four runs and the
  nightly's direct-tools runs check the same thing.
- The SDK cells put OpenAI models through a tool-router session on staging with the TypeScript
  and Python SDKs. The nightly's tool-router runs pay for the same path.
- Every cell starts from a user with no connected accounts, so a missing connection cannot
  stop the batch.

A follow-up still has to handle these items.

- Unreleased TypeScript source, and the `@composio/openai` and `@composio/mastra` packages.
  The nightly runs them from the workspace build. This suite runs the published
  `@composio/core`, and only the `python-async` entry point runs the checkout.
- The nightly's keyless `smoke` script, which needs a place in a pull-request check.
- The mocked sweep of the full manifest and its connected-account provisioning.
- Reducing the two daily schedules to manual dispatch once the weekly batch has run on
  schedule.
